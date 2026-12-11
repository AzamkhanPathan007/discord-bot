export const BLUEPRINT_SHARE_THRESHOLD = 0.05;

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
