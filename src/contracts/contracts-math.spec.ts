import { describe, expect, it } from "@jest/globals";
import {
	computeContractShareCoins,
	isBlueprintEligible,
} from "./contracts-math.js";

describe("contracts-math", () => {
	describe("computeContractShareCoins", () => {
		it("computes proportional floored Coins share with minimum 1", () => {
			expect(computeContractShareCoins(500, 5000, 10000)).toBe(1000);
			expect(computeContractShareCoins(1, 5000, 100)).toBe(1);
		});
	});

	describe("isBlueprintEligible", () => {
		it("grants blueprint to >= 5% contributors or top 3 contributors", () => {
			expect(isBlueprintEligible("u1", 250, 5000, ["u2", "u3", "u4"])).toBe(
				true,
			);
			expect(isBlueprintEligible("u3", 10, 5000, ["u2", "u3", "u4"])).toBe(
				true,
			);
			expect(isBlueprintEligible("u5", 10, 5000, ["u2", "u3", "u4"])).toBe(
				false,
			);
		});
	});
});
