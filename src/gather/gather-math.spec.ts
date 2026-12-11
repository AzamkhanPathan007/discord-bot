import { describe, expect, it } from "@jest/globals";
import {
	computeGatherQuantity,
	computeNextToolDurability,
	pickWeightedLoot,
} from "./gather-math.js";

describe("gather-math", () => {
	describe("computeGatherQuantity", () => {
		it("multiplies base quantity by vein, party, and tool multipliers and floors with minimum 1", () => {
			expect(computeGatherQuantity(3, 2, 1, 1.25)).toBe(7);
			expect(computeGatherQuantity(1, 1, 1, 1)).toBe(1);
			expect(computeGatherQuantity(1, 0.5, 1, 1)).toBe(1);
		});
	});

	describe("computeNextToolDurability", () => {
		it("decrements active tool durability when greater than 1", () => {
			expect(computeNextToolDurability(2, 10, 20)).toEqual({
				quantity: 2,
				toolDurability: 9,
				broke: false,
			});
		});

		it("rolls over to next stacked tool when active durability reaches 0", () => {
			expect(computeNextToolDurability(2, 1, 20)).toEqual({
				quantity: 1,
				toolDurability: 20,
				broke: true,
			});
		});

		it("removes the last tool when quantity is 1 and durability reaches 0", () => {
			expect(computeNextToolDurability(1, 1, 20)).toEqual({
				quantity: 0,
				toolDurability: null,
				broke: true,
			});
		});
	});

	describe("pickWeightedLoot", () => {
		it("selects an entry proportional to weight and rolls quantity between min and max", () => {
			const entries = [
				{ itemId: "copper_ore", minQty: 2, maxQty: 4, weight: 70 },
				{ itemId: "coal", minQty: 1, maxQty: 3, weight: 30 },
			];

			const first = pickWeightedLoot(entries, () => 0.1);
			expect(first).toEqual({ itemId: "copper_ore", baseQty: 2 });

			const second = pickWeightedLoot(entries, () => 0.85);
			expect(second).toEqual({ itemId: "coal", baseQty: 3 });
		});
	});
});
