import { describe, expect, it } from "@jest/globals";
import {
	applyProfessionXp,
	computeLazyStamina,
	computeMarketTax,
	computeWorkshopAccrual,
	xpRequiredForLevel,
} from "./economy-math.js";

describe("economy-math", () => {
	describe("computeLazyStamina", () => {
		it("regenerates +1 stamina per full minute up to cap 100 and preserves sub-minute remainder", () => {
			const start = new Date("2026-12-01T10:00:00.000Z");
			const now = new Date("2026-12-01T10:12:30.000Z");

			const result = computeLazyStamina(50, start, now);

			expect(result.stamina).toBe(62);
			expect(result.updatedAt.toISOString()).toBe("2026-12-01T10:12:00.000Z");
		});

		it("caps stamina at 100 and advances updatedAt to now when already full", () => {
			const start = new Date("2026-12-01T10:00:00.000Z");
			const now = new Date("2026-12-01T13:00:00.000Z");

			const result = computeLazyStamina(80, start, now);

			expect(result.stamina).toBe(100);
			expect(result.updatedAt.toISOString()).toBe("2026-12-01T13:00:00.000Z");
		});
	});

	describe("xpRequiredForLevel & applyProfessionXp", () => {
		it("computes polynomial XP curve 100 * level^1.5", () => {
			expect(xpRequiredForLevel(1)).toBe(100);
			expect(xpRequiredForLevel(4)).toBe(800);
		});

		it("levels up across thresholds and caps at level 50", () => {
			const lv1Result = applyProfessionXp(1, 90, 25);
			expect(lv1Result).toEqual({ level: 2, xp: 15 });

			const lv50Result = applyProfessionXp(50, 0, 500);
			expect(lv50Result).toEqual({ level: 50, xp: 0 });
		});
	});

	describe("computeMarketTax", () => {
		it("floors 5% tax and returns 0 below 20 Coins", () => {
			expect(computeMarketTax(19)).toBe(0);
			expect(computeMarketTax(20)).toBe(1);
			expect(computeMarketTax(155)).toBe(7);
		});
	});

	describe("computeWorkshopAccrual", () => {
		it("computes Coins/hr and Tier-1 Materials/2h capped at 24 hours", () => {
			const lastClaimed = new Date("2026-12-01T00:00:00.000Z");
			const after5h = new Date("2026-12-01T05:00:00.000Z");
			expect(computeWorkshopAccrual(2, lastClaimed, after5h)).toEqual({
				coins: 150,
				materialRolls: 4,
			});

			const after40h = new Date("2026-12-02T16:00:00.000Z");
			expect(computeWorkshopAccrual(2, lastClaimed, after40h)).toEqual({
				coins: 720,
				materialRolls: 24,
			});
		});
	});
});
