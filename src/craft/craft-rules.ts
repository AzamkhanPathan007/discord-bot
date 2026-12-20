import type { CraftingProfession } from "../database/kysely.types.js";

export const MAX_CRAFT_QUANTITY = 25;
export const INSTANT_CRAFT_XP = 15;
export const QUEUED_CRAFT_XP = 25;
export const BASE_CRAFT_QUEUE_SLOTS = 2;

export function maxQueueSlots(workshopTier: number): number {
	return BASE_CRAFT_QUEUE_SLOTS + workshopTier;
}

export function isValidCraftQuantity(quantity: number): boolean {
	return (
		Number.isInteger(quantity) &&
		quantity >= 1 &&
		quantity <= MAX_CRAFT_QUANTITY
	);
}

export type CraftStartFailureReason =
	| "LEVEL_TOO_LOW"
	| "BLUEPRINT_LOCKED"
	| "INSUFFICIENT_COINS"
	| "INSUFFICIENT_MATERIALS"
	| "QUEUE_FULL";

export interface CraftStartValidationInput {
	recipe: {
		profession: CraftingProfession;
		requiredLevel: number;
		requiresBlueprintId: string | null;
		coinFee: number;
		craftDurationSeconds: number;
	};
	quantity: number;
	professionLevel: number;
	hasBlueprint: boolean;
	currentCoins: number;
	workshopTier: number;
	activeQueueCount: number;
	ingredients: ReadonlyArray<{
		itemId: string;
		name: string;
		quantityPerCraft: number;
		ownedQuantity: number;
	}>;
}

export type CraftStartValidationResult =
	| { ok: true; totalFee: number }
	| { ok: false; reason: CraftStartFailureReason; detail: string };

export function validateCraftStart(
	input: CraftStartValidationInput,
): CraftStartValidationResult {
	const { recipe, quantity } = input;

	if (input.professionLevel < recipe.requiredLevel) {
		return {
			ok: false,
			reason: "LEVEL_TOO_LOW",
			detail: `Requires **${recipe.profession} Lv ${recipe.requiredLevel}** (you are Lv ${input.professionLevel}).`,
		};
	}

	if (recipe.requiresBlueprintId && !input.hasBlueprint) {
		return {
			ok: false,
			reason: "BLUEPRINT_LOCKED",
			detail:
				"You haven't learned the required **Blueprint** for this Recipe yet.",
		};
	}

	const totalFee = recipe.coinFee * quantity;
	if (input.currentCoins < totalFee) {
		return {
			ok: false,
			reason: "INSUFFICIENT_COINS",
			detail: `Need **${totalFee} Coins** (you have **${input.currentCoins}**).`,
		};
	}

	const maxSlots = maxQueueSlots(input.workshopTier);
	if (recipe.craftDurationSeconds > 0 && input.activeQueueCount >= maxSlots) {
		return {
			ok: false,
			reason: "QUEUE_FULL",
			detail: `Crafting queue full (**${input.activeQueueCount}/${maxSlots}** slots). Upgrade your **Workshop** or claim finished crafts.`,
		};
	}

	const missing: string[] = [];
	for (const ing of input.ingredients) {
		const needed = ing.quantityPerCraft * quantity;
		if (ing.ownedQuantity < needed) {
			missing.push(`${ing.name} (${ing.ownedQuantity}/${needed})`);
		}
	}
	if (missing.length > 0) {
		return {
			ok: false,
			reason: "INSUFFICIENT_MATERIALS",
			detail: `Missing **Materials**: ${missing.join(", ")}`,
		};
	}

	return { ok: true, totalFee };
}
