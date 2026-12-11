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
