import type {
	GatheringProfession,
	GatherMode,
} from "../database/kysely.types.js";

export const SOLO_STAMINA_COST = 10;
export const COOP_STAMINA_COST = 15;
export const GATHER_COOLDOWN_SECONDS = 30;
export const EXPEDITION_LOBBY_TTL_SECONDS = 25;
export const EXPEDITION_MAX_MEMBERS = 4;
export const SOLO_XP_MISS = 15;
export const SOLO_XP_HIT = 20;
export const COOP_BASE_XP = 25;
export const COOP_EXTRA_MEMBER_XP = 5;

export const PROFESSION_TOOL_IDS: Record<
	GatheringProfession,
	ReadonlyArray<string>
> = {
	MINING: ["steel_pickaxe", "copper_pickaxe"],
	FORAGING: ["steel_sickle", "copper_sickle"],
};

export interface ExpeditionScaling {
	partySize: number;
	partyMultiplier: number;
	mode: GatherMode;
	rareTableUnlocked: boolean;
	xpGained: number;
}

export function computeExpeditionScaling(partySize: number): ExpeditionScaling {
	const size = Math.max(1, partySize);
	return {
		partySize: size,
		partyMultiplier: 1 + 0.25 * (size - 1),
		mode: size >= 2 ? "COOP" : "SOLO",
		rareTableUnlocked: size >= 2,
		xpGained: COOP_BASE_XP + COOP_EXTRA_MEMBER_XP * (size - 1),
	};
}

export function computeSoloGatherParams(hitGlowingNode: boolean): {
	mode: GatherMode;
	veinMultiplier: number;
	partyMultiplier: number;
	xpGained: number;
} {
	return {
		mode: "SOLO",
		veinMultiplier: hitGlowingNode ? 2 : 1,
		partyMultiplier: 1,
		xpGained: hitGlowingNode ? SOLO_XP_HIT : SOLO_XP_MISS,
	};
}

export interface WeightedLootEntry {
	itemId: string;
	minQty: number;
	maxQty: number;
	weight: number;
}

export function computeGatherQuantity(
	baseQty: number,
	veinMultiplier: number,
	partyMultiplier: number,
	toolMultiplier: number,
): number {
	return Math.max(
		1,
		Math.floor(baseQty * veinMultiplier * partyMultiplier * toolMultiplier),
	);
}

export function computeNextToolDurability(
	quantity: number,
	toolDurability: number,
	maxDurability: number,
): { quantity: number; toolDurability: number | null; broke: boolean } {
	if (toolDurability > 1) {
		return {
			quantity,
			toolDurability: toolDurability - 1,
			broke: false,
		};
	}

	const nextQuantity = Math.max(0, quantity - 1);
	return {
		quantity: nextQuantity,
		toolDurability: nextQuantity > 0 ? maxDurability : null,
		broke: true,
	};
}

export function pickWeightedLoot(
	entries: ReadonlyArray<WeightedLootEntry>,
	randomFn: () => number = Math.random,
): { itemId: string; baseQty: number } {
	if (entries.length === 0) {
		throw new Error("Cannot pick loot from an empty loot table.");
	}

	const totalWeight = entries.reduce((sum, entry) => sum + entry.weight, 0);
	let roll = randomFn() * totalWeight;
	let chosen = entries[entries.length - 1];

	for (const entry of entries) {
		roll -= entry.weight;
		if (roll < 0) {
			chosen = entry;
			break;
		}
	}

	const span = chosen.maxQty - chosen.minQty + 1;
	const baseQty = chosen.minQty + Math.floor(randomFn() * span);
	return { itemId: chosen.itemId, baseQty };
}
