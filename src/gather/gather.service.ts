import { Injectable } from "@nestjs/common";
import type { Transaction } from "kysely";
import { KyselyService } from "../database/kysely.service.js";
import type {
	EmbervaleDatabase,
	GatheringProfession,
	GatherMode,
} from "../database/kysely.types.js";
import {
	applyProfessionXp,
	computeLazyStamina,
} from "../economy/economy-math.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";
import { type LobbyJoinResult, RedisService } from "../redis/redis.service.js";
import {
	computeGatherQuantity,
	computeNextToolDurability,
	pickWeightedLoot,
} from "./gather-math.js";

export const SOLO_STAMINA_COST = 10;
export const COOP_STAMINA_COST = 15;
export const GATHER_COOLDOWN_SECONDS = 30;
export const EXPEDITION_LOBBY_TTL_SECONDS = 25;
export const EXPEDITION_MAX_MEMBERS = 4;
export const SOLO_XP_MISS = 15;
export const SOLO_XP_HIT = 20;
export const COOP_BASE_XP = 25;
export const COOP_EXTRA_MEMBER_XP = 5;

const PROFESSION_TOOL_IDS: Record<
	GatheringProfession,
	ReadonlyArray<string>
> = {
	MINING: ["steel_pickaxe", "copper_pickaxe"],
	FORAGING: ["steel_sickle", "copper_sickle"],
};

export type PrepareGatherResult =
	| { ok: true; staminaRemaining: number }
	| { ok: false; reason: "COOLDOWN"; remainingSeconds: number }
	| { ok: false; reason: "LOW_STAMINA"; stamina: number };

export interface GatherLootResult {
	userId: string;
	itemId: string;
	itemName: string;
	quantity: number;
	xpGained: number;
	previousLevel: number;
	newLevel: number;
	toolName: string | null;
	toolBroke: boolean;
}

export type JoinExpeditionResult =
	| { ok: true; memberCount: number }
	| { ok: false; reason: Exclude<LobbyJoinResult, "JOINED"> }
	| { ok: false; reason: "COOLDOWN"; remainingSeconds: number }
	| { ok: false; reason: "LOW_STAMINA"; stamina: number };

export interface ExpeditionResolution {
	partySize: number;
	partyMultiplier: number;
	rareTableUnlocked: boolean;
	results: GatherLootResult[];
}

@Injectable()
export class GatherService {
	public constructor(
		private readonly kysely: KyselyService,
		private readonly redis: RedisService,
		private readonly registration: UserRegistrationService,
	) {}

	public async prepareGather(
		userId: string,
		staminaCost: number,
	): Promise<PrepareGatherResult> {
		await this.registration.ensureUserRegistered(userId);

		const lockKey = `lock:gather:${userId}`;
		const lockToken = await this.redis.acquireLock(lockKey, 5000);
		if (!lockToken) {
			return { ok: false, reason: "COOLDOWN", remainingSeconds: 1 };
		}

		try {
			const cooldownKey = `cd:gather:${userId}`;
			const remainingSeconds =
				await this.redis.getCooldownRemainingSeconds(cooldownKey);
			if (remainingSeconds > 0) {
				return { ok: false, reason: "COOLDOWN", remainingSeconds };
			}

			const now = new Date();
			const staminaResult = await this.kysely.transaction(async (trx) => {
				const user = await trx
					.selectFrom("users")
					.select(["stamina", "stamina_updated_at"])
					.where("discord_user_id", "=", userId)
					.forUpdate()
					.executeTakeFirstOrThrow();

				const regen = computeLazyStamina(
					user.stamina,
					user.stamina_updated_at,
					now,
				);

				const hasEnough = regen.stamina >= staminaCost;
				const nextStamina = hasEnough
					? regen.stamina - staminaCost
					: regen.stamina;

				await trx
					.updateTable("users")
					.set({
						stamina: nextStamina,
						stamina_updated_at: regen.updatedAt,
					})
					.where("discord_user_id", "=", userId)
					.execute();

				return hasEnough
					? { ok: true as const, staminaRemaining: nextStamina }
					: { ok: false as const, stamina: nextStamina };
			});

			if (!staminaResult.ok) {
				return {
					ok: false,
					reason: "LOW_STAMINA",
					stamina: staminaResult.stamina,
				};
			}

			await this.redis.setCooldown(cooldownKey, GATHER_COOLDOWN_SECONDS);
			return { ok: true, staminaRemaining: staminaResult.staminaRemaining };
		} finally {
			await this.redis.releaseLock(lockKey, lockToken);
		}
	}

	public async createExpeditionLobby(
		messageId: string,
		hostUserId: string,
	): Promise<void> {
		await this.redis.createLobby(
			`lobby:${messageId}`,
			hostUserId,
			EXPEDITION_LOBBY_TTL_SECONDS,
		);
	}

	public async joinExpeditionLobby(
		messageId: string,
		userId: string,
	): Promise<JoinExpeditionResult> {
		const lobbyKey = `lobby:${messageId}`;
		const joinStatus = await this.redis.joinLobby(
			lobbyKey,
			userId,
			EXPEDITION_MAX_MEMBERS,
		);
		if (joinStatus !== "JOINED") {
			return { ok: false, reason: joinStatus };
		}

		let prep: PrepareGatherResult;
		try {
			prep = await this.prepareGather(userId, COOP_STAMINA_COST);
		} catch (error) {
			await this.redis.removeFromLobby(lobbyKey, userId);
			throw error;
		}
		if (!prep.ok) {
			await this.redis.removeFromLobby(lobbyKey, userId);
			return prep;
		}

		const members = await this.redis.getLobbyMembers(lobbyKey);
		return { ok: true, memberCount: members.length };
	}

	public async resolveExpedition(
		messageId: string,
		profession: GatheringProfession,
		fallbackHostId: string,
	): Promise<ExpeditionResolution> {
		const members = await this.redis.getLobbyMembers(`lobby:${messageId}`);
		const party = members.length > 0 ? [...members].sort() : [fallbackHostId];
		const partySize = party.length;
		const partyMultiplier = 1 + 0.25 * (partySize - 1);
		const mode: GatherMode = partySize >= 2 ? "COOP" : "SOLO";
		const xpGained = COOP_BASE_XP + COOP_EXTRA_MEMBER_XP * (partySize - 1);

		const results = await this.kysely.transaction(async (trx) => {
			const settled: GatherLootResult[] = [];
			for (const memberId of party) {
				settled.push(
					await this.commitMemberGather(trx, memberId, profession, {
						mode,
						veinMultiplier: 1,
						partyMultiplier,
						xpGained,
					}),
				);
			}
			return settled;
		});

		return {
			partySize,
			partyMultiplier,
			rareTableUnlocked: partySize >= 2,
			results,
		};
	}

	public async commitSoloGatherLoot(
		userId: string,
		profession: GatheringProfession,
		hitGlowingNode: boolean,
	): Promise<GatherLootResult> {
		return this.kysely.transaction((trx) =>
			this.commitMemberGather(trx, userId, profession, {
				mode: "SOLO",
				veinMultiplier: hitGlowingNode ? 2 : 1,
				partyMultiplier: 1,
				xpGained: hitGlowingNode ? SOLO_XP_HIT : SOLO_XP_MISS,
			}),
		);
	}

	private async commitMemberGather(
		trx: Transaction<EmbervaleDatabase>,
		userId: string,
		profession: GatheringProfession,
		options: {
			mode: GatherMode;
			veinMultiplier: number;
			partyMultiplier: number;
			xpGained: number;
		},
	): Promise<GatherLootResult> {
		const profRow = await trx
			.selectFrom("user_professions")
			.select(["level", "xp"])
			.where("user_id", "=", userId)
			.where("profession", "=", profession)
			.forUpdate()
			.executeTakeFirstOrThrow();

		const allowedToolIds = PROFESSION_TOOL_IDS[profession];
		const [lootEntries, ownedTools] = await Promise.all([
			trx
				.selectFrom("loot_entries")
				.select(["item_id", "min_qty", "max_qty", "weight"])
				.where("profession", "=", profession)
				.where("mode", "=", options.mode)
				.where("min_level", "<=", profRow.level)
				.execute(),
			trx
				.selectFrom("user_inventory")
				.innerJoin("items", "items.id", "user_inventory.item_id")
				.select([
					"user_inventory.item_id",
					"user_inventory.quantity",
					"user_inventory.tool_durability",
					"items.name",
					"items.tier",
					"items.max_durability",
					"items.yield_multiplier",
				])
				.where("user_inventory.user_id", "=", userId)
				.where("user_inventory.item_id", "in", [...allowedToolIds])
				.where("user_inventory.quantity", ">", 0)
				.orderBy("items.tier", "desc")
				.forUpdate()
				.execute(),
		]);

		const activeTool = ownedTools[0] ?? null;
		const toolMultiplier = activeTool ? Number(activeTool.yield_multiplier) : 1;

		const rolled = pickWeightedLoot(
			lootEntries.map((entry) => ({
				itemId: entry.item_id,
				minQty: entry.min_qty,
				maxQty: entry.max_qty,
				weight: entry.weight,
			})),
		);

		const finalQty = computeGatherQuantity(
			rolled.baseQty,
			options.veinMultiplier,
			options.partyMultiplier,
			toolMultiplier,
		);

		const [itemInfo] = await Promise.all([
			trx
				.selectFrom("items")
				.select(["name"])
				.where("id", "=", rolled.itemId)
				.executeTakeFirstOrThrow(),
			this.upsertInventoryItem(trx, userId, rolled.itemId, finalQty),
		]);

		const toolBroke = activeTool
			? await this.consumeActiveTool(trx, userId, activeTool)
			: false;

		const nextProf = applyProfessionXp(
			profRow.level,
			Number(profRow.xp),
			options.xpGained,
		);

		await trx
			.updateTable("user_professions")
			.set({
				level: nextProf.level,
				xp: nextProf.xp,
			})
			.where("user_id", "=", userId)
			.where("profession", "=", profession)
			.execute();

		return {
			userId,
			itemId: rolled.itemId,
			itemName: itemInfo.name,
			quantity: finalQty,
			xpGained: options.xpGained,
			previousLevel: profRow.level,
			newLevel: nextProf.level,
			toolName: activeTool ? activeTool.name : null,
			toolBroke,
		};
	}

	private async upsertInventoryItem(
		trx: Transaction<EmbervaleDatabase>,
		userId: string,
		itemId: string,
		quantity: number,
	): Promise<void> {
		const existing = await trx
			.selectFrom("user_inventory")
			.select(["quantity"])
			.where("user_id", "=", userId)
			.where("item_id", "=", itemId)
			.forUpdate()
			.executeTakeFirst();

		if (existing) {
			await trx
				.updateTable("user_inventory")
				.set({ quantity: existing.quantity + quantity })
				.where("user_id", "=", userId)
				.where("item_id", "=", itemId)
				.execute();
			return;
		}

		await trx
			.insertInto("user_inventory")
			.values({
				user_id: userId,
				item_id: itemId,
				quantity,
				tool_durability: null,
			})
			.execute();
	}

	private async consumeActiveTool(
		trx: Transaction<EmbervaleDatabase>,
		userId: string,
		activeTool: {
			item_id: string;
			quantity: number;
			tool_durability: number | null;
			max_durability: number | null;
		},
	): Promise<boolean> {
		if (activeTool.max_durability === null) {
			return false;
		}

		const currentDurability =
			activeTool.tool_durability ?? activeTool.max_durability;
		const nextDurability = computeNextToolDurability(
			activeTool.quantity,
			currentDurability,
			activeTool.max_durability,
		);

		if (nextDurability.quantity === 0) {
			await trx
				.deleteFrom("user_inventory")
				.where("user_id", "=", userId)
				.where("item_id", "=", activeTool.item_id)
				.execute();
		} else {
			await trx
				.updateTable("user_inventory")
				.set({
					quantity: nextDurability.quantity,
					tool_durability: nextDurability.toolDurability,
				})
				.where("user_id", "=", userId)
				.where("item_id", "=", activeTool.item_id)
				.execute();
		}

		return nextDurability.broke;
	}
}
