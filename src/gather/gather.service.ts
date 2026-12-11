import { Injectable } from "@nestjs/common";
import { KyselyService } from "../database/kysely.service.js";
import type { GatheringProfession } from "../database/kysely.types.js";
import {
	applyProfessionXp,
	computeLazyStamina,
} from "../economy/economy-math.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";
import { RedisService } from "../redis/redis.service.js";
import {
	computeGatherQuantity,
	computeNextToolDurability,
	pickWeightedLoot,
} from "./gather-math.js";

export const SOLO_STAMINA_COST = 10;
export const GATHER_COOLDOWN_SECONDS = 30;
export const SOLO_XP_MISS = 15;
export const SOLO_XP_HIT = 20;

const PROFESSION_TOOL_IDS: Record<
	GatheringProfession,
	ReadonlyArray<string>
> = {
	MINING: ["steel_pickaxe", "copper_pickaxe"],
	FORAGING: ["steel_sickle", "copper_sickle"],
};

export type PrepareSoloGatherResult =
	| { ok: true; staminaRemaining: number }
	| { ok: false; reason: "COOLDOWN"; remainingSeconds: number }
	| { ok: false; reason: "LOW_STAMINA"; stamina: number };

export interface SoloGatherLootResult {
	itemId: string;
	itemName: string;
	quantity: number;
	xpGained: number;
	previousLevel: number;
	newLevel: number;
	toolName: string | null;
	toolBroke: boolean;
}

@Injectable()
export class GatherService {
	public constructor(
		private readonly kysely: KyselyService,
		private readonly redis: RedisService,
		private readonly registration: UserRegistrationService,
	) {}

	public async prepareSoloGather(
		userId: string,
	): Promise<PrepareSoloGatherResult> {
		await this.registration.ensureUserRegistered(userId);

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

			if (regen.stamina < SOLO_STAMINA_COST) {
				await trx
					.updateTable("users")
					.set({
						stamina: regen.stamina,
						stamina_updated_at: regen.updatedAt,
					})
					.where("discord_user_id", "=", userId)
					.execute();
				return { ok: false as const, stamina: regen.stamina };
			}

			const nextStamina = regen.stamina - SOLO_STAMINA_COST;
			await trx
				.updateTable("users")
				.set({
					stamina: nextStamina,
					stamina_updated_at: regen.updatedAt,
				})
				.where("discord_user_id", "=", userId)
				.execute();

			return { ok: true as const, staminaRemaining: nextStamina };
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
	}

	public async commitSoloGatherLoot(
		userId: string,
		profession: GatheringProfession,
		hitGlowingNode: boolean,
	): Promise<SoloGatherLootResult> {
		return this.kysely.transaction(async (trx) => {
			const profRow = await trx
				.selectFrom("user_professions")
				.select(["level", "xp"])
				.where("user_id", "=", userId)
				.where("profession", "=", profession)
				.forUpdate()
				.executeTakeFirstOrThrow();

			const lootEntries = await trx
				.selectFrom("loot_entries")
				.select(["item_id", "min_qty", "max_qty", "weight"])
				.where("profession", "=", profession)
				.where("mode", "=", "SOLO")
				.where("min_level", "<=", profRow.level)
				.execute();

			const allowedToolIds = PROFESSION_TOOL_IDS[profession];
			const ownedTools = await trx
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
				.execute();

			const activeTool = ownedTools[0] ?? null;
			const toolMultiplier = activeTool
				? Number(activeTool.yield_multiplier)
				: 1;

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
				hitGlowingNode ? 2 : 1,
				1,
				toolMultiplier,
			);

			const itemInfo = await trx
				.selectFrom("items")
				.select(["name"])
				.where("id", "=", rolled.itemId)
				.executeTakeFirstOrThrow();

			const existingItem = await trx
				.selectFrom("user_inventory")
				.select(["quantity"])
				.where("user_id", "=", userId)
				.where("item_id", "=", rolled.itemId)
				.forUpdate()
				.executeTakeFirst();

			if (existingItem) {
				await trx
					.updateTable("user_inventory")
					.set({ quantity: existingItem.quantity + finalQty })
					.where("user_id", "=", userId)
					.where("item_id", "=", rolled.itemId)
					.execute();
			} else {
				await trx
					.insertInto("user_inventory")
					.values({
						user_id: userId,
						item_id: rolled.itemId,
						quantity: finalQty,
						tool_durability: null,
					})
					.execute();
			}

			let toolBroke = false;
			if (activeTool && activeTool.max_durability !== null) {
				const currentDurability =
					activeTool.tool_durability ?? activeTool.max_durability;
				const nextDurability = computeNextToolDurability(
					activeTool.quantity,
					currentDurability,
					activeTool.max_durability,
				);
				toolBroke = nextDurability.broke;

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
			}

			const xpGained = hitGlowingNode ? SOLO_XP_HIT : SOLO_XP_MISS;
			const nextProf = applyProfessionXp(
				profRow.level,
				Number(profRow.xp),
				xpGained,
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
				itemId: rolled.itemId,
				itemName: itemInfo.name,
				quantity: finalQty,
				xpGained,
				previousLevel: profRow.level,
				newLevel: nextProf.level,
				toolName: activeTool ? activeTool.name : null,
				toolBroke,
			};
		});
	}
}
