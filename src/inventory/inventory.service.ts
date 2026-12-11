import { Injectable } from "@nestjs/common";
import type { Transaction } from "kysely";
import { KyselyService } from "../database/kysely.service.js";
import type {
	EmbervaleDatabase,
	ProfessionName,
} from "../database/kysely.types.js";
import {
	computeLazyStamina,
	computeWorkshopAccrual,
	MAX_STAMINA,
	STAMINA_REGEN_MS,
	xpRequiredForLevel,
} from "../economy/economy-math.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";

export const MATERIALS_PAGE_SIZE = 10;
export const MAX_WORKSHOP_TIER = 5;

export const WORKSHOP_UPGRADE_COSTS: Record<number, number> = {
	2: 1_000,
	3: 3_500,
	4: 10_000,
	5: 25_000,
};

export interface InventoryOverview {
	coins: number;
	stamina: number;
	nextStaminaAt: Date | null;
	professions: Array<{
		profession: ProfessionName;
		level: number;
		xp: number;
		nextLevelXp: number;
	}>;
	workshopTier: number;
	pendingWorkshopCoins: number;
	pendingWorkshopMaterials: number;
	nextUpgradeCost: number | null;
	readyCraftCount: number;
}

export interface MaterialsPageResult {
	items: Array<{ id: string; name: string; tier: number; quantity: number }>;
	page: number;
	totalPages: number;
}

export interface ToolInventoryItem {
	id: string;
	name: string;
	quantity: number;
	toolDurability: number;
	maxDurability: number;
	yieldMultiplier: string;
}

export interface UsableOrBlueprintItem {
	id: string;
	name: string;
	type: "CONSUMABLE" | "BLUEPRINT";
	quantity: number;
	staminaRestore: number;
	alreadyUnlocked: boolean;
}

export interface QueueInventoryItem {
	id: string;
	recipeName: string;
	outputItemName: string;
	outputQty: number;
	completesAt: Date;
	isReady: boolean;
}

export type UseOrLearnResult =
	| { ok: true; kind: "CONSUMABLE"; itemName: string; stamina: number }
	| { ok: true; kind: "BLUEPRINT"; itemName: string }
	| {
			ok: false;
			reason: "NOT_FOUND" | "NOT_OWNED" | "NOT_USABLE" | "ALREADY_UNLOCKED";
	  };

export type UpgradeWorkshopResult =
	| { ok: true; newTier: number; coinsSpent: number }
	| { ok: false; reason: "MAX_TIER" | "INSUFFICIENT_COINS"; needed?: number };

@Injectable()
export class InventoryService {
	public constructor(
		private readonly kysely: KyselyService,
		private readonly registration: UserRegistrationService,
	) {}

	public async getOverview(userId: string): Promise<InventoryOverview> {
		await this.registration.ensureUserRegistered(userId);
		const now = new Date();

		const [user, professions, workshop, readyRow] = await Promise.all([
			this.kysely.db
				.selectFrom("users")
				.select(["global_coins", "stamina", "stamina_updated_at"])
				.where("discord_user_id", "=", userId)
				.executeTakeFirstOrThrow(),
			this.kysely.db
				.selectFrom("user_professions")
				.select(["profession", "level", "xp"])
				.where("user_id", "=", userId)
				.orderBy("profession", "asc")
				.execute(),
			this.kysely.db
				.selectFrom("workshops")
				.select(["workshop_tier", "last_claimed_at"])
				.where("user_id", "=", userId)
				.executeTakeFirstOrThrow(),
			this.kysely.db
				.selectFrom("crafting_queue")
				.select((eb) => eb.fn.countAll<number>().as("cnt"))
				.where("user_id", "=", userId)
				.where("status", "=", "IN_PROGRESS")
				.where("completes_at", "<=", now)
				.executeTakeFirstOrThrow(),
		]);

		const regen = computeLazyStamina(
			user.stamina,
			user.stamina_updated_at,
			now,
		);
		const nextStaminaAt =
			regen.stamina < MAX_STAMINA
				? new Date(regen.updatedAt.getTime() + STAMINA_REGEN_MS)
				: null;

		const accrual = computeWorkshopAccrual(
			workshop.workshop_tier,
			workshop.last_claimed_at,
			now,
		);

		return {
			coins: Number(user.global_coins),
			stamina: regen.stamina,
			nextStaminaAt,
			professions: professions.map((p) => ({
				profession: p.profession,
				level: p.level,
				xp: Number(p.xp),
				nextLevelXp: xpRequiredForLevel(p.level),
			})),
			workshopTier: workshop.workshop_tier,
			pendingWorkshopCoins: accrual.coins,
			pendingWorkshopMaterials: accrual.materialRolls,
			nextUpgradeCost:
				workshop.workshop_tier < MAX_WORKSHOP_TIER
					? (WORKSHOP_UPGRADE_COSTS[workshop.workshop_tier + 1] ?? null)
					: null,
			readyCraftCount: Number(readyRow.cnt),
		};
	}

	public async getMaterialsPage(
		userId: string,
		page: number,
	): Promise<MaterialsPageResult> {
		await this.registration.ensureUserRegistered(userId);
		const safePage = Math.max(1, page);

		const baseQuery = this.kysely.db
			.selectFrom("user_inventory")
			.innerJoin("items", "items.id", "user_inventory.item_id")
			.where("user_inventory.user_id", "=", userId)
			.where("items.type", "=", "MATERIAL")
			.where("user_inventory.quantity", ">", 0);

		const countRow = await baseQuery
			.select((eb) => eb.fn.countAll<number>().as("total"))
			.executeTakeFirstOrThrow();

		const totalPages = Math.max(
			1,
			Math.ceil(Number(countRow.total) / MATERIALS_PAGE_SIZE),
		);
		const clampedPage = Math.min(safePage, totalPages);

		const rows = await baseQuery
			.select([
				"items.id",
				"items.name",
				"items.tier",
				"user_inventory.quantity",
			])
			.orderBy("items.tier", "desc")
			.orderBy("items.name", "asc")
			.limit(MATERIALS_PAGE_SIZE)
			.offset((clampedPage - 1) * MATERIALS_PAGE_SIZE)
			.execute();

		return { items: rows, page: clampedPage, totalPages };
	}

	public async getTools(userId: string): Promise<ToolInventoryItem[]> {
		await this.registration.ensureUserRegistered(userId);
		const rows = await this.kysely.db
			.selectFrom("user_inventory")
			.innerJoin("items", "items.id", "user_inventory.item_id")
			.select([
				"items.id",
				"items.name",
				"user_inventory.quantity",
				"user_inventory.tool_durability",
				"items.max_durability",
				"items.yield_multiplier",
			])
			.where("user_inventory.user_id", "=", userId)
			.where("items.type", "=", "TOOL")
			.where("user_inventory.quantity", ">", 0)
			.orderBy("items.tier", "desc")
			.execute();

		return rows.map((row) => ({
			id: row.id,
			name: row.name,
			quantity: row.quantity,
			toolDurability: row.tool_durability ?? row.max_durability ?? 0,
			maxDurability: row.max_durability ?? 0,
			yieldMultiplier: row.yield_multiplier,
		}));
	}

	public async getUsablesAndBlueprints(
		userId: string,
	): Promise<UsableOrBlueprintItem[]> {
		await this.registration.ensureUserRegistered(userId);
		const [rows, unlockedRows] = await Promise.all([
			this.kysely.db
				.selectFrom("user_inventory")
				.innerJoin("items", "items.id", "user_inventory.item_id")
				.select([
					"items.id",
					"items.name",
					"items.type",
					"user_inventory.quantity",
					"items.stamina_restore",
				])
				.where("user_inventory.user_id", "=", userId)
				.where("items.type", "in", ["CONSUMABLE", "BLUEPRINT"])
				.where("user_inventory.quantity", ">", 0)
				.orderBy("items.type", "asc")
				.orderBy("items.name", "asc")
				.execute(),
			this.kysely.db
				.selectFrom("user_unlocked_blueprints")
				.select(["blueprint_item_id"])
				.where("user_id", "=", userId)
				.execute(),
		]);

		const unlockedSet = new Set(unlockedRows.map((u) => u.blueprint_item_id));
		return rows.map((row) => ({
			id: row.id,
			name: row.name,
			type: row.type === "BLUEPRINT" ? "BLUEPRINT" : "CONSUMABLE",
			quantity: row.quantity,
			staminaRestore: row.stamina_restore,
			alreadyUnlocked: unlockedSet.has(row.id),
		}));
	}

	public async getCraftingQueue(userId: string): Promise<QueueInventoryItem[]> {
		await this.registration.ensureUserRegistered(userId);
		const now = Date.now();
		const rows = await this.kysely.db
			.selectFrom("crafting_queue")
			.innerJoin("recipes", "recipes.id", "crafting_queue.recipe_id")
			.innerJoin("items", "items.id", "recipes.output_item_id")
			.select([
				"crafting_queue.id",
				"recipes.name as recipe_name",
				"items.name as output_item_name",
				"recipes.output_qty",
				"crafting_queue.quantity",
				"crafting_queue.completes_at",
			])
			.where("crafting_queue.user_id", "=", userId)
			.where("crafting_queue.status", "=", "IN_PROGRESS")
			.orderBy("crafting_queue.completes_at", "asc")
			.execute();

		return rows.map((row) => ({
			id: String(row.id),
			recipeName: row.recipe_name,
			outputItemName: row.output_item_name,
			outputQty: row.output_qty * row.quantity,
			completesAt: row.completes_at,
			isReady: row.completes_at.getTime() <= now,
		}));
	}

	public async useOrLearnItem(
		userId: string,
		itemId: string,
	): Promise<UseOrLearnResult> {
		await this.registration.ensureUserRegistered(userId);
		const now = new Date();

		return this.kysely.transaction(async (trx) => {
			const [item, invRow, user] = await Promise.all([
				trx
					.selectFrom("items")
					.select(["id", "name", "type", "stamina_restore"])
					.where("id", "=", itemId)
					.executeTakeFirst(),
				trx
					.selectFrom("user_inventory")
					.select(["quantity"])
					.where("user_id", "=", userId)
					.where("item_id", "=", itemId)
					.forUpdate()
					.executeTakeFirst(),
				trx
					.selectFrom("users")
					.select(["stamina", "stamina_updated_at"])
					.where("discord_user_id", "=", userId)
					.forUpdate()
					.executeTakeFirstOrThrow(),
			]);

			if (!item) {
				return { ok: false, reason: "NOT_FOUND" };
			}
			if (!invRow || invRow.quantity < 1) {
				return { ok: false, reason: "NOT_OWNED" };
			}
			if (item.type !== "CONSUMABLE" && item.type !== "BLUEPRINT") {
				return { ok: false, reason: "NOT_USABLE" };
			}

			if (item.type === "BLUEPRINT") {
				const already = await trx
					.selectFrom("user_unlocked_blueprints")
					.select(["blueprint_item_id"])
					.where("user_id", "=", userId)
					.where("blueprint_item_id", "=", item.id)
					.executeTakeFirst();
				if (already) {
					return { ok: false, reason: "ALREADY_UNLOCKED" };
				}

				await Promise.all([
					trx
						.insertInto("user_unlocked_blueprints")
						.values({ user_id: userId, blueprint_item_id: item.id })
						.execute(),
					this.decrementInventory(trx, userId, item.id, invRow.quantity),
				]);

				return { ok: true, kind: "BLUEPRINT", itemName: item.name };
			}

			const regen = computeLazyStamina(
				user.stamina,
				user.stamina_updated_at,
				now,
			);
			const nextStamina = Math.min(
				MAX_STAMINA,
				regen.stamina + item.stamina_restore,
			);

			await Promise.all([
				trx
					.updateTable("users")
					.set({ stamina: nextStamina, stamina_updated_at: regen.updatedAt })
					.where("discord_user_id", "=", userId)
					.execute(),
				this.decrementInventory(trx, userId, item.id, invRow.quantity),
			]);

			return {
				ok: true,
				kind: "CONSUMABLE",
				itemName: item.name,
				stamina: nextStamina,
			};
		});
	}

	public async upgradeWorkshop(userId: string): Promise<UpgradeWorkshopResult> {
		await this.registration.ensureUserRegistered(userId);

		return this.kysely.transaction(async (trx) => {
			const [user, workshop] = await Promise.all([
				trx
					.selectFrom("users")
					.select(["global_coins"])
					.where("discord_user_id", "=", userId)
					.forUpdate()
					.executeTakeFirstOrThrow(),
				trx
					.selectFrom("workshops")
					.select(["workshop_tier"])
					.where("user_id", "=", userId)
					.forUpdate()
					.executeTakeFirstOrThrow(),
			]);

			if (workshop.workshop_tier >= MAX_WORKSHOP_TIER) {
				return { ok: false, reason: "MAX_TIER" };
			}

			const nextTier = workshop.workshop_tier + 1;
			const cost = WORKSHOP_UPGRADE_COSTS[nextTier];
			const currentCoins = Number(user.global_coins);
			if (currentCoins < cost) {
				return { ok: false, reason: "INSUFFICIENT_COINS", needed: cost };
			}

			await Promise.all([
				trx
					.updateTable("users")
					.set({ global_coins: currentCoins - cost })
					.where("discord_user_id", "=", userId)
					.execute(),
				trx
					.updateTable("workshops")
					.set({ workshop_tier: nextTier })
					.where("user_id", "=", userId)
					.execute(),
			]);

			return { ok: true, newTier: nextTier, coinsSpent: cost };
		});
	}

	private async decrementInventory(
		trx: Transaction<EmbervaleDatabase>,
		userId: string,
		itemId: string,
		currentQty: number,
	): Promise<void> {
		if (currentQty <= 1) {
			await trx
				.deleteFrom("user_inventory")
				.where("user_id", "=", userId)
				.where("item_id", "=", itemId)
				.execute();
			return;
		}
		await trx
			.updateTable("user_inventory")
			.set({ quantity: currentQty - 1 })
			.where("user_id", "=", userId)
			.where("item_id", "=", itemId)
			.execute();
	}
}
