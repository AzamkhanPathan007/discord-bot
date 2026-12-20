export const BLUEPRINT_SHARE_THRESHOLD = 0.05;
export const MAX_ACTIVE_CONTRACTS = 2;
export const CONTRACT_DURATION_MS = 72 * 3_600_000;

export interface ContractTemplate {
	title: string;
	targetItemId: string;
	targetQty: number;
	rewardCoinPool: number;
	rewardBlueprintItemId: string;
}

export const CONTRACT_TEMPLATES: ReadonlyArray<ContractTemplate> = [
	{
		title: "Royal Foundry: 5,000 Steel Ingots",
		targetItemId: "steel_ingot",
		targetQty: 5_000,
		rewardCoinPool: 50_000,
		rewardBlueprintItemId: "bp_steel_pickaxe",
	},
	{
		title: "Apothecary Guild: 2,000 Arcane Essence",
		targetItemId: "arcane_essence",
		targetQty: 2_000,
		rewardCoinPool: 40_000,
		rewardBlueprintItemId: "bp_sunfire_elixir",
	},
	{
		title: "Frontier Rails: 3,000 Copper Ingots",
		targetItemId: "copper_ingot",
		targetQty: 3_000,
		rewardCoinPool: 25_000,
		rewardBlueprintItemId: "bp_steel_pickaxe",
	},
	{
		title: "Sunlit Conservatory: 4,000 Sunleaf",
		targetItemId: "sunleaf",
		targetQty: 4_000,
		rewardCoinPool: 20_000,
		rewardBlueprintItemId: "bp_sunfire_elixir",
	},
];

export function selectRotationTemplates(
	activeTargetItemIds: ReadonlySet<string>,
	needed: number,
): ContractTemplate[] {
	if (needed <= 0) {
		return [];
	}
	const candidates = CONTRACT_TEMPLATES.filter(
		(t) => !activeTargetItemIds.has(t.targetItemId),
	);
	return (candidates.length >= needed ? candidates : CONTRACT_TEMPLATES).slice(
		0,
		needed,
	);
}

export function computeAcceptedContribution(
	requestedQty: number,
	currentQty: number,
	targetQty: number,
): number {
	const remainingNeeded = Math.max(0, targetQty - currentQty);
	return Math.min(requestedQty, remainingNeeded);
}

export function computeContractShareCoins(
	contributedQty: number,
	targetQty: number,
	rewardCoinPool: number,
): number {
	if (contributedQty <= 0 || targetQty <= 0 || rewardCoinPool <= 0) {
		return 0;
	}
	return Math.max(1, Math.floor(rewardCoinPool * (contributedQty / targetQty)));
}

export function isBlueprintEligible(
	userId: string,
	contributedQty: number,
	targetQty: number,
	topThreeUserIds: ReadonlyArray<string>,
): boolean {
	if (contributedQty <= 0 || targetQty <= 0) {
		return false;
	}
	return (
		contributedQty / targetQty >= BLUEPRINT_SHARE_THRESHOLD ||
		topThreeUserIds.includes(userId)
	);
}
