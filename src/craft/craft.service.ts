import { Injectable } from "@nestjs/common";
import type { Transaction } from "kysely";
import { KyselyService } from "../database/kysely.service.js";
import type {
	CraftingProfession,
	EmbervaleDatabase,
} from "../database/kysely.types.js";
import {
	applyProfessionXp,
	computeWorkshopAccrual,
} from "../economy/economy-math.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";

export const MAX_CRAFT_QUANTITY = 25;
export const INSTANT_CRAFT_XP = 15;
export const QUEUED_CRAFT_XP = 25;

const TIER_1_WORKSHOP_MATERIALS = [
	"copper_ore",
	"coal",
	"sunleaf",
	"dewcap_mushroom",
] as const;

export interface CraftRewardSummary {
	outputItemName: string;
	outputQty: number;
	xpGained: number;
	profession: CraftingProfession;
	previousLevel: number;
	newLevel: number;
}

export type StartCraftResult =
	| ({
			ok: true;
			instant: true;
			recipeName: string;
	  } & CraftRewardSummary)
	| {
			ok: true;
			instant: false;
			queueId: string;
			recipeName: string;
			outputItemName: string;
			outputQty: number;
			completesAt: Date;
	  }
	| {
			ok: false;
			reason:
				| "RECIPE_NOT_FOUND"
				| "INVALID_QUANTITY"
				| "LEVEL_TOO_LOW"
				| "BLUEPRINT_LOCKED"
				| "INSUFFICIENT_COINS"
				| "INSUFFICIENT_MATERIALS"
				| "QUEUE_FULL";
			detail?: string;
	  };

export type ClaimCraftResult =
	| ({ ok: true } & CraftRewardSummary)
	| {
			ok: false;
			reason: "NOT_FOUND" | "NOT_OWNER" | "ALREADY_CLAIMED" | "NOT_READY";
			completesAt?: Date;
	  };

export interface WorkshopCollectResult {
	coinsCollected: number;
	materialsCollected: Array<{ itemId: string; name: string; quantity: number }>;
	workshopTier: number;
}

@Injectable()
export class CraftService {
	public constructor(
		private readonly kysely: KyselyService,
		private readonly registration: UserRegistrationService,
	) {}

	public async searchRecipes(
		query: string,
	): Promise<Array<{ name: string; value: string }>> {
		const trimmed = query.trim().toLowerCase();
		const rows = await this.kysely.db
			.selectFrom("recipes")
			.select(["id", "name", "profession", "required_level"])
			.orderBy("required_level", "asc")
			.orderBy("name", "asc")
			.execute();

		return rows
			.filter(
				(r) =>
					!trimmed ||
					r.name.toLowerCase().includes(trimmed) ||
					r.profession.toLowerCase().includes(trimmed),
			)
			.slice(0, 25)
			.map((r) => ({
				name: `${r.name} (${r.profession} Lv ${r.required_level})`,
				value: r.id,
			}));
	}

	public async startCraft(
		userId: string,
		recipeId: string,
		quantity: number,
	): Promise<StartCraftResult> {
		if (
			!Number.isInteger(quantity) ||
			quantity < 1 ||
			quantity > MAX_CRAFT_QUANTITY
		) {
			return { ok: false, reason: "INVALID_QUANTITY" };
		}

		await this.registration.ensureUserRegistered(userId);

		return this.kysely.transaction(async (trx) => {
			const [recipe, ingredients] = await Promise.all([
				trx
					.selectFrom("recipes")
					.selectAll()
					.where("id", "=", recipeId)
					.executeTakeFirst(),
				trx
					.selectFrom("recipe_ingredients")
					.innerJoin("items", "items.id", "recipe_ingredients.item_id")
					.select([
						"recipe_ingredients.item_id",
						"recipe_ingredients.quantity",
						"items.name",
					])
					.where("recipe_ingredients.recipe_id", "=", recipeId)
					.orderBy("recipe_ingredients.item_id", "asc")
					.execute(),
			]);

			if (!recipe) {
				return { ok: false, reason: "RECIPE_NOT_FOUND" };
			}

			// Canonical lock order: users -> user_inventory (sorted by item_id)
			const user = await trx
				.selectFrom("users")
				.select(["global_coins"])
				.where("discord_user_id", "=", userId)
				.forUpdate()
				.executeTakeFirstOrThrow();

			const [profRow, workshop, activeQueueRows, blueprintRow] =
				await Promise.all([
					trx
						.selectFrom("user_professions")
						.select(["level", "xp"])
						.where("user_id", "=", userId)
						.where("profession", "=", recipe.profession)
						.forUpdate()
						.executeTakeFirstOrThrow(),
					trx
						.selectFrom("workshops")
						.select(["workshop_tier"])
						.where("user_id", "=", userId)
						.executeTakeFirstOrThrow(),
					trx
						.selectFrom("crafting_queue")
						.select(["id"])
						.where("user_id", "=", userId)
						.where("status", "=", "IN_PROGRESS")
						.execute(),
					recipe.requires_blueprint_id
						? trx
								.selectFrom("user_unlocked_blueprints")
								.select(["blueprint_item_id"])
								.where("user_id", "=", userId)
								.where("blueprint_item_id", "=", recipe.requires_blueprint_id)
								.executeTakeFirst()
						: Promise.resolve(undefined),
				]);

			if (profRow.level < recipe.required_level) {
				return {
					ok: false,
					reason: "LEVEL_TOO_LOW",
					detail: `Requires **${recipe.profession} Lv ${recipe.required_level}** (you are Lv ${profRow.level}).`,
				};
			}

			if (recipe.requires_blueprint_id && !blueprintRow) {
				return {
					ok: false,
					reason: "BLUEPRINT_LOCKED",
					detail:
						"You haven't learned the required **Blueprint** for this Recipe yet.",
				};
			}

			const totalFee = Number(recipe.coin_fee) * quantity;
			const currentCoins = Number(user.global_coins);
			if (currentCoins < totalFee) {
				return {
					ok: false,
					reason: "INSUFFICIENT_COINS",
					detail: `Need **${totalFee} Coins** (you have **${currentCoins}**).`,
				};
			}

			const maxSlots = 2 + workshop.workshop_tier;
			if (
				recipe.craft_duration_seconds > 0 &&
				activeQueueRows.length >= maxSlots
			) {
				return {
					ok: false,
					reason: "QUEUE_FULL",
					detail: `Crafting queue full (**${activeQueueRows.length}/${maxSlots}** slots). Upgrade your **Workshop** or claim finished crafts.`,
				};
			}

			const ingredientIds = ingredients.map((i) => i.item_id);
			const inventoryRows =
				ingredientIds.length > 0
					? await trx
							.selectFrom("user_inventory")
							.select(["item_id", "quantity"])
							.where("user_id", "=", userId)
							.where("item_id", "in", ingredientIds)
							.orderBy("item_id", "asc")
							.forUpdate()
							.execute()
					: [];

			const qtyByItem = new Map(
				inventoryRows.map((row) => [row.item_id, row.quantity]),
			);
			const missing: string[] = [];
			for (const ing of ingredients) {
				const needed = ing.quantity * quantity;
				const owned = qtyByItem.get(ing.item_id) ?? 0;
				if (owned < needed) {
					missing.push(`${ing.name} (${owned}/${needed})`);
				}
			}
			if (missing.length > 0) {
				return {
					ok: false,
					reason: "INSUFFICIENT_MATERIALS",
					detail: `Missing **Materials**: ${missing.join(", ")}`,
				};
			}

			await Promise.all([
				trx
					.updateTable("users")
					.set({ global_coins: currentCoins - totalFee })
					.where("discord_user_id", "=", userId)
					.execute(),
				...ingredients.map((ing) => {
					const remaining =
						(qtyByItem.get(ing.item_id) ?? 0) - ing.quantity * quantity;
					if (remaining <= 0) {
						return trx
							.deleteFrom("user_inventory")
							.where("user_id", "=", userId)
							.where("item_id", "=", ing.item_id)
							.execute();
					}
					return trx
						.updateTable("user_inventory")
						.set({ quantity: remaining })
						.where("user_id", "=", userId)
						.where("item_id", "=", ing.item_id)
						.execute();
				}),
			]);

			const totalOutputQty = recipe.output_qty * quantity;
			const outputItem = await trx
				.selectFrom("items")
				.select(["id", "name", "type", "max_durability"])
				.where("id", "=", recipe.output_item_id)
				.executeTakeFirstOrThrow();

			if (recipe.craft_duration_seconds === 0) {
				const xpGained = INSTANT_CRAFT_XP * quantity;
				const nextProf = applyProfessionXp(
					profRow.level,
					Number(profRow.xp),
					xpGained,
				);

				await Promise.all([
					this.grantOutputItem(trx, userId, outputItem, totalOutputQty),
					trx
						.updateTable("user_professions")
						.set({ level: nextProf.level, xp: nextProf.xp })
						.where("user_id", "=", userId)
						.where("profession", "=", recipe.profession)
						.execute(),
				]);

				return {
					ok: true,
					instant: true,
					recipeName: recipe.name,
					outputItemName: outputItem.name,
					outputQty: totalOutputQty,
					xpGained,
					profession: recipe.profession,
					previousLevel: profRow.level,
					newLevel: nextProf.level,
				};
			}

			const completesAt = new Date(
				Date.now() + recipe.craft_duration_seconds * quantity * 1000,
			);
			const inserted = await trx
				.insertInto("crafting_queue")
				.values({
					user_id: userId,
					recipe_id: recipe.id,
					quantity,
					status: "IN_PROGRESS",
					completes_at: completesAt,
				})
				.executeTakeFirstOrThrow();

			return {
				ok: true,
				instant: false,
				queueId: String(inserted.insertId),
				recipeName: recipe.name,
				outputItemName: outputItem.name,
				outputQty: totalOutputQty,
				completesAt,
			};
		});
	}

	public async claimCraft(
		userId: string,
		queueId: string,
	): Promise<ClaimCraftResult> {
		return this.kysely.transaction(async (trx) => {
			const queueRow = await trx
				.selectFrom("crafting_queue")
				.selectAll()
				.where("id", "=", queueId)
				.forUpdate()
				.executeTakeFirst();

			if (!queueRow) {
				return { ok: false, reason: "NOT_FOUND" };
			}
			if (queueRow.user_id !== userId) {
				return { ok: false, reason: "NOT_OWNER" };
			}
			if (queueRow.status === "CLAIMED") {
				return { ok: false, reason: "ALREADY_CLAIMED" };
			}
			if (queueRow.completes_at.getTime() > Date.now()) {
				return {
					ok: false,
					reason: "NOT_READY",
					completesAt: queueRow.completes_at,
				};
			}

			const reward = await this.claimQueueRowInTrx(trx, userId, queueRow);
			return { ok: true, ...reward };
		});
	}

	public async claimAllReady(userId: string): Promise<CraftRewardSummary[]> {
		const now = new Date();
		return this.kysely.transaction(async (trx) => {
			const readyRows = await trx
				.selectFrom("crafting_queue")
				.selectAll()
				.where("user_id", "=", userId)
				.where("status", "=", "IN_PROGRESS")
				.where("completes_at", "<=", now)
				.orderBy("id", "asc")
				.forUpdate()
				.execute();

			const claimed: CraftRewardSummary[] = [];
			for (const row of readyRows) {
				claimed.push(await this.claimQueueRowInTrx(trx, userId, row));
			}
			return claimed;
		});
	}

	private async claimQueueRowInTrx(
		trx: Transaction<EmbervaleDatabase>,
		userId: string,
		queueRow: {
			id: number | string;
			recipe_id: string;
			quantity: number;
		},
	): Promise<CraftRewardSummary> {
		const recipe = await trx
			.selectFrom("recipes")
			.selectAll()
			.where("id", "=", queueRow.recipe_id)
			.executeTakeFirstOrThrow();

		const [outputItem, profRow] = await Promise.all([
			trx
				.selectFrom("items")
				.select(["id", "name", "type", "max_durability"])
				.where("id", "=", recipe.output_item_id)
				.executeTakeFirstOrThrow(),
			trx
				.selectFrom("user_professions")
				.select(["level", "xp"])
				.where("user_id", "=", userId)
				.where("profession", "=", recipe.profession)
				.forUpdate()
				.executeTakeFirstOrThrow(),
		]);

		const totalOutputQty = recipe.output_qty * queueRow.quantity;
		const xpGained = QUEUED_CRAFT_XP * queueRow.quantity;
		const nextProf = applyProfessionXp(
			profRow.level,
			Number(profRow.xp),
			xpGained,
		);

		await Promise.all([
			trx
				.updateTable("crafting_queue")
				.set({ status: "CLAIMED" })
				.where("id", "=", queueRow.id)
				.execute(),
			this.grantOutputItem(trx, userId, outputItem, totalOutputQty),
			trx
				.updateTable("user_professions")
				.set({ level: nextProf.level, xp: nextProf.xp })
				.where("user_id", "=", userId)
				.where("profession", "=", recipe.profession)
				.execute(),
		]);

		return {
			outputItemName: outputItem.name,
			outputQty: totalOutputQty,
			xpGained,
			profession: recipe.profession,
			previousLevel: profRow.level,
			newLevel: nextProf.level,
		};
	}

	public async collectWorkshop(userId: string): Promise<WorkshopCollectResult> {
		await this.registration.ensureUserRegistered(userId);
		const now = new Date();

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
					.select(["workshop_tier", "last_claimed_at"])
					.where("user_id", "=", userId)
					.forUpdate()
					.executeTakeFirstOrThrow(),
			]);

			const accrual = computeWorkshopAccrual(
				workshop.workshop_tier,
				workshop.last_claimed_at,
				now,
			);

			if (accrual.coins === 0 && accrual.materialRolls === 0) {
				return {
					coinsCollected: 0,
					materialsCollected: [],
					workshopTier: workshop.workshop_tier,
				};
			}

			const countsByItem = new Map<string, number>();
			for (let i = 0; i < accrual.materialRolls; i++) {
				const itemId =
					TIER_1_WORKSHOP_MATERIALS[
						Math.floor(Math.random() * TIER_1_WORKSHOP_MATERIALS.length)
					];
				countsByItem.set(itemId, (countsByItem.get(itemId) ?? 0) + 1);
			}

			const rolledIds = [...countsByItem.keys()].sort();
			const itemRows =
				rolledIds.length > 0
					? await trx
							.selectFrom("items")
							.select(["id", "name", "type", "max_durability"])
							.where("id", "in", rolledIds)
							.execute()
					: [];

			await Promise.all([
				trx
					.updateTable("users")
					.set({ global_coins: Number(user.global_coins) + accrual.coins })
					.where("discord_user_id", "=", userId)
					.execute(),
				trx
					.updateTable("workshops")
					.set({ last_claimed_at: now })
					.where("user_id", "=", userId)
					.execute(),
				...itemRows.map((item) =>
					this.grantOutputItem(
						trx,
						userId,
						item,
						countsByItem.get(item.id) ?? 0,
					),
				),
			]);

			return {
				coinsCollected: accrual.coins,
				materialsCollected: itemRows.map((item) => ({
					itemId: item.id,
					name: item.name,
					quantity: countsByItem.get(item.id) ?? 0,
				})),
				workshopTier: workshop.workshop_tier,
			};
		});
	}

	private async grantOutputItem(
		trx: Transaction<EmbervaleDatabase>,
		userId: string,
		item: { id: string; type: string; max_durability: number | null },
		quantity: number,
	): Promise<void> {
		if (quantity <= 0) {
			return;
		}
		const existing = await trx
			.selectFrom("user_inventory")
			.select(["quantity", "tool_durability"])
			.where("user_id", "=", userId)
			.where("item_id", "=", item.id)
			.forUpdate()
			.executeTakeFirst();

		if (existing) {
			await trx
				.updateTable("user_inventory")
				.set({
					quantity: existing.quantity + quantity,
					tool_durability:
						existing.tool_durability ??
						(item.type === "TOOL" ? item.max_durability : null),
				})
				.where("user_id", "=", userId)
				.where("item_id", "=", item.id)
				.execute();
			return;
		}

		await trx
			.insertInto("user_inventory")
			.values({
				user_id: userId,
				item_id: item.id,
				quantity,
				tool_durability: item.type === "TOOL" ? item.max_durability : null,
			})
			.execute();
	}
}
