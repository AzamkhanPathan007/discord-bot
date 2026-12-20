import { Injectable } from "@nestjs/common";
import type { Transaction } from "kysely";
import { grantInventoryItem } from "../database/inventory-grant.js";
import { KyselyService } from "../database/kysely.service.js";
import type {
	CraftingProfession,
	EmbervaleDatabase,
} from "../database/kysely.types.js";
import { applyProfessionXp } from "../economy/economy-math.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";
import {
	INSTANT_CRAFT_XP,
	isValidCraftQuantity,
	MAX_CRAFT_QUANTITY,
	QUEUED_CRAFT_XP,
	validateCraftStart,
} from "./craft-rules.js";

export { INSTANT_CRAFT_XP, MAX_CRAFT_QUANTITY, QUEUED_CRAFT_XP };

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
		if (!isValidCraftQuantity(quantity)) {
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

			const currentCoins = Number(user.global_coins);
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
			const validation = validateCraftStart({
				recipe: {
					profession: recipe.profession,
					requiredLevel: recipe.required_level,
					requiresBlueprintId: recipe.requires_blueprint_id,
					coinFee: Number(recipe.coin_fee),
					craftDurationSeconds: recipe.craft_duration_seconds,
				},
				quantity,
				professionLevel: profRow.level,
				hasBlueprint: Boolean(blueprintRow),
				currentCoins,
				workshopTier: workshop.workshop_tier,
				activeQueueCount: activeQueueRows.length,
				ingredients: ingredients.map((ing) => ({
					itemId: ing.item_id,
					name: ing.name,
					quantityPerCraft: ing.quantity,
					ownedQuantity: qtyByItem.get(ing.item_id) ?? 0,
				})),
			});
			if (!validation.ok) {
				return validation;
			}
			const { totalFee } = validation;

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
					grantInventoryItem(trx, userId, outputItem, totalOutputQty),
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
			grantInventoryItem(trx, userId, outputItem, totalOutputQty),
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
}
