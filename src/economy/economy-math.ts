export const MAX_STAMINA = 100;
export const STAMINA_REGEN_MS = 60_000;
export const MAX_PROFESSION_LEVEL = 50;
export const MARKET_TAX_RATE = 0.05;
export const WORKSHOP_MAX_HOURS = 24;
export const WORKSHOP_COINS_PER_HOUR_PER_TIER = 15;
export const WORKSHOP_MATERIAL_INTERVAL_HOURS = 2;

export function computeLazyStamina(
	currentStamina: number,
	updatedAt: Date,
	now: Date = new Date(),
): { stamina: number; updatedAt: Date } {
	if (currentStamina >= MAX_STAMINA) {
		return { stamina: MAX_STAMINA, updatedAt: now };
	}

	const elapsedMs = Math.max(0, now.getTime() - updatedAt.getTime());
	const regenerated = Math.floor(elapsedMs / STAMINA_REGEN_MS);
	if (regenerated <= 0) {
		return { stamina: currentStamina, updatedAt };
	}

	const nextStamina = Math.min(MAX_STAMINA, currentStamina + regenerated);
	const nextUpdatedAt =
		nextStamina >= MAX_STAMINA
			? now
			: new Date(updatedAt.getTime() + regenerated * STAMINA_REGEN_MS);

	return { stamina: nextStamina, updatedAt: nextUpdatedAt };
}

export function xpRequiredForLevel(level: number): number {
	return Math.floor(100 * level ** 1.5);
}

export function applyProfessionXp(
	level: number,
	xp: number,
	gainedXp: number,
): { level: number; xp: number } {
	if (level >= MAX_PROFESSION_LEVEL) {
		return { level: MAX_PROFESSION_LEVEL, xp: 0 };
	}

	let nextLevel = level;
	let nextXp = xp + gainedXp;

	while (nextLevel < MAX_PROFESSION_LEVEL) {
		const threshold = xpRequiredForLevel(nextLevel);
		if (nextXp < threshold) {
			break;
		}
		nextXp -= threshold;
		nextLevel += 1;
	}

	if (nextLevel >= MAX_PROFESSION_LEVEL) {
		return { level: MAX_PROFESSION_LEVEL, xp: 0 };
	}

	return { level: nextLevel, xp: nextXp };
}

export function computeMarketTax(totalPrice: number): number {
	return Math.floor(totalPrice * MARKET_TAX_RATE);
}

export function computeWorkshopAccrual(
	workshopTier: number,
	lastClaimedAt: Date,
	now: Date = new Date(),
): { coins: number; materialRolls: number } {
	const elapsedMs = Math.max(0, now.getTime() - lastClaimedAt.getTime());
	const cappedHours = Math.min(
		WORKSHOP_MAX_HOURS,
		Math.floor(elapsedMs / 3_600_000),
	);
	const coins = cappedHours * WORKSHOP_COINS_PER_HOUR_PER_TIER * workshopTier;
	const materialRolls =
		Math.floor(cappedHours / WORKSHOP_MATERIAL_INTERVAL_HOURS) * workshopTier;
	return { coins, materialRolls };
}
