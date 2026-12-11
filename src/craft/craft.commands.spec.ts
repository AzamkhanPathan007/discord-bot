import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { MessageFlags } from "discord.js";
import { CraftCommands } from "./craft.commands.js";
import { CraftRecipeAutocompleteInterceptor } from "./craft.interceptor.js";
import { CraftService } from "./craft.service.js";

describe("CraftCommands", () => {
	let commands: CraftCommands;
	let mockCraftService: {
		searchRecipes: jest.Mock<CraftService["searchRecipes"]>;
		startCraft: jest.Mock<CraftService["startCraft"]>;
		claimCraft: jest.Mock<CraftService["claimCraft"]>;
	};

	beforeEach(async () => {
		mockCraftService = {
			searchRecipes: jest.fn<CraftService["searchRecipes"]>(),
			startCraft: jest.fn<CraftService["startCraft"]>(),
			claimCraft: jest.fn<CraftService["claimCraft"]>(),
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				CraftCommands,
				CraftRecipeAutocompleteInterceptor,
				{
					provide: CraftService,
					useValue: mockCraftService,
				},
			],
		}).compile();

		commands = moduleRef.get(CraftCommands);
	});

	it("replies with instant craft embed for Tier 1 recipes", async () => {
		mockCraftService.startCraft.mockResolvedValue({
			ok: true,
			instant: true,
			recipeName: "Copper Ingot",
			outputItemName: "Copper Ingot",
			outputQty: 2,
			xpGained: 30,
			profession: "SMITHING",
			previousLevel: 1,
			newLevel: 1,
		});
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		await commands.onCraft([{ user: { id: "user-1" }, reply } as never], {
			recipe: "smelt_copper_ingot",
			quantity: 2,
		});

		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({
				embeds: [expect.anything()],
			}),
		);
		const payload = reply.mock.calls[0]?.[0] as { components?: unknown };
		expect(payload.components).toBeUndefined();
	});

	it("attaches a stateless craft:claim:<queueId> button for queued Tier 2+ recipes", async () => {
		const completesAt = new Date("2026-12-11T14:00:00.000Z");
		mockCraftService.startCraft.mockResolvedValue({
			ok: true,
			instant: false,
			queueId: "42",
			recipeName: "Steel Ingot",
			outputItemName: "Steel Ingot",
			outputQty: 1,
			completesAt,
		});
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		await commands.onCraft([{ user: { id: "user-1" }, reply } as never], {
			recipe: "smelt_steel_ingot",
		});

		const payload = reply.mock.calls[0]?.[0] as {
			components: Array<{
				toJSON(): { components: Array<{ custom_id: string }> };
			}>;
		};
		expect(payload.components[0]?.toJSON().components[0]?.custom_id).toBe(
			"craft:claim:42",
		);
	});

	it("replies ephemerally on validation failures", async () => {
		mockCraftService.startCraft.mockResolvedValue({
			ok: false,
			reason: "BLUEPRINT_LOCKED",
			detail: "You haven't learned the required Blueprint.",
		});
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		await commands.onCraft([{ user: { id: "user-1" }, reply } as never], {
			recipe: "forge_steel_pickaxe",
		});

		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);
	});

	it("handles craft:claim button for not-owner, not-ready, and ready states", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();
		const update = jest.fn<(...args: unknown[]) => Promise<void>>();

		mockCraftService.claimCraft.mockResolvedValueOnce({
			ok: false,
			reason: "NOT_OWNER",
		});
		await commands.onClaimCraft(
			[{ user: { id: "other" }, reply, update } as never],
			"42",
		);
		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);

		mockCraftService.claimCraft.mockResolvedValueOnce({
			ok: false,
			reason: "NOT_READY",
			completesAt: new Date("2026-12-11T14:00:00.000Z"),
		});
		await commands.onClaimCraft(
			[{ user: { id: "user-1" }, reply, update } as never],
			"42",
		);
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("<t:"),
				flags: MessageFlags.Ephemeral,
			}),
		);

		mockCraftService.claimCraft.mockResolvedValueOnce({
			ok: true,
			outputItemName: "Steel Ingot",
			outputQty: 1,
			xpGained: 25,
			profession: "SMITHING",
			previousLevel: 3,
			newLevel: 3,
		});
		await commands.onClaimCraft(
			[{ user: { id: "user-1" }, reply, update } as never],
			"42",
		);
		expect(update).toHaveBeenCalledTimes(1);
		const updatePayload = update.mock.calls[0]?.[0] as {
			components: Array<{
				toJSON(): { components: Array<{ disabled?: boolean }> };
			}>;
		};
		expect(updatePayload.components[0]?.toJSON().components[0]?.disabled).toBe(
			true,
		);
	});
});
