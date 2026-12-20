import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { MessageFlags } from "discord.js";
import { CraftService } from "../craft/craft.service.js";
import { WorkshopService } from "../craft/workshop.service.js";
import { InventoryCommands } from "./inventory.commands.js";
import {
	type InventoryOverview,
	InventoryService,
} from "./inventory.service.js";

const SAMPLE_OVERVIEW: InventoryOverview = {
	coins: 1500,
	stamina: 85,
	nextStaminaAt: new Date("2026-12-11T14:00:00.000Z"),
	professions: [
		{ profession: "MINING", level: 2, xp: 40, nextLevelXp: 282 },
		{ profession: "FORAGING", level: 1, xp: 0, nextLevelXp: 100 },
		{ profession: "SMITHING", level: 1, xp: 0, nextLevelXp: 100 },
		{ profession: "ARTIFICING", level: 1, xp: 0, nextLevelXp: 100 },
	],
	workshopTier: 1,
	pendingWorkshopCoins: 30,
	pendingWorkshopMaterials: 1,
	nextUpgradeCost: 1000,
	readyCraftCount: 1,
};

describe("InventoryCommands", () => {
	let commands: InventoryCommands;
	let mockInventoryService: {
		getOverview: jest.Mock<InventoryService["getOverview"]>;
		getMaterialsPage: jest.Mock<InventoryService["getMaterialsPage"]>;
		getTools: jest.Mock<InventoryService["getTools"]>;
		getUsablesAndBlueprints: jest.Mock<
			InventoryService["getUsablesAndBlueprints"]
		>;
		getCraftingQueue: jest.Mock<InventoryService["getCraftingQueue"]>;
		useOrLearnItem: jest.Mock<InventoryService["useOrLearnItem"]>;
		upgradeWorkshop: jest.Mock<InventoryService["upgradeWorkshop"]>;
	};
	let mockCraftService: {
		claimAllReady: jest.Mock<CraftService["claimAllReady"]>;
	};
	let mockWorkshopService: {
		collectWorkshop: jest.Mock<WorkshopService["collectWorkshop"]>;
	};

	beforeEach(async () => {
		mockInventoryService = {
			getOverview: jest
				.fn<InventoryService["getOverview"]>()
				.mockResolvedValue(SAMPLE_OVERVIEW),
			getMaterialsPage: jest.fn<InventoryService["getMaterialsPage"]>(),
			getTools: jest.fn<InventoryService["getTools"]>(),
			getUsablesAndBlueprints:
				jest.fn<InventoryService["getUsablesAndBlueprints"]>(),
			getCraftingQueue: jest.fn<InventoryService["getCraftingQueue"]>(),
			useOrLearnItem: jest.fn<InventoryService["useOrLearnItem"]>(),
			upgradeWorkshop: jest.fn<InventoryService["upgradeWorkshop"]>(),
		};
		mockCraftService = {
			claimAllReady: jest.fn<CraftService["claimAllReady"]>(),
		};
		mockWorkshopService = {
			collectWorkshop: jest.fn<WorkshopService["collectWorkshop"]>(),
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				InventoryCommands,
				{ provide: InventoryService, useValue: mockInventoryService },
				{ provide: CraftService, useValue: mockCraftService },
				{ provide: WorkshopService, useValue: mockWorkshopService },
			],
		}).compile();

		commands = moduleRef.get(InventoryCommands);
	});

	it("renders Overview with 5 tabs and quick-action buttons for the caller", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();
		await commands.onInventory(
			[
				{
					user: { id: "user-1", displayName: "Azam" },
					reply,
				} as never,
			],
			{},
		);

		const payload = reply.mock.calls[0]?.[0] as {
			components: Array<{ toJSON(): { components: unknown[] } }>;
		};
		expect(payload.components).toHaveLength(2);
		expect(payload.components[0]?.toJSON().components).toHaveLength(5);
		expect(payload.components[1]?.toJSON().components).toHaveLength(3);
	});

	it("renders read-only Overview without components when inspecting another User", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();
		await commands.onInventory(
			[
				{
					user: { id: "viewer-1", displayName: "Viewer" },
					reply,
				} as never,
			],
			{ user: { id: "target-2", displayName: "Target" } as never },
		);

		const payload = reply.mock.calls[0]?.[0] as { components: unknown[] };
		expect(payload.components).toHaveLength(0);
		expect(mockInventoryService.getOverview).toHaveBeenCalledWith("target-2");
	});

	it("rejects non-owner clicks ephemerally", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();
		await commands.onTabButton(
			[{ user: { id: "intruder", displayName: "X" }, reply } as never],
			"owner-1",
			"materials",
			"1",
		);

		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);
	});

	it("navigates Materials tab and handles Use/Learn select menu", async () => {
		mockInventoryService.getMaterialsPage.mockResolvedValue({
			items: [{ id: "copper_ore", name: "Copper Ore", tier: 1, quantity: 12 }],
			page: 1,
			totalPages: 1,
		});
		const update = jest.fn<(...args: unknown[]) => Promise<void>>();
		await commands.onTabButton(
			[{ user: { id: "user-1", displayName: "Azam" }, update } as never],
			"user-1",
			"materials",
			"1",
		);
		expect(update).toHaveBeenCalledTimes(1);

		mockInventoryService.useOrLearnItem.mockResolvedValue({
			ok: true,
			kind: "BLUEPRINT",
			itemName: "Blueprint: Steel Pickaxe",
		});
		mockInventoryService.getUsablesAndBlueprints.mockResolvedValue([]);
		const followUp = jest.fn<(...args: unknown[]) => Promise<void>>();
		await commands.onUseOrLearnSelect(
			[
				{
					user: { id: "user-1", displayName: "Azam" },
					update,
					followUp,
				} as never,
			],
			"user-1",
			["bp_steel_pickaxe"],
		);
		expect(followUp).toHaveBeenCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("Learned"),
				flags: MessageFlags.Ephemeral,
			}),
		);
	});

	it("handles Collect Workshop, Upgrade Workshop, and Claim All Ready buttons", async () => {
		const update = jest.fn<(...args: unknown[]) => Promise<void>>();
		const followUp = jest.fn<(...args: unknown[]) => Promise<void>>();
		const ctx = [
			{
				user: { id: "user-1", displayName: "Azam" },
				update,
				followUp,
			} as never,
		] as const;

		mockWorkshopService.collectWorkshop.mockResolvedValue({
			coinsCollected: 30,
			materialsCollected: [{ itemId: "coal", name: "Coal", quantity: 1 }],
			workshopTier: 1,
		});
		await commands.onCollectWorkshop([...ctx], "user-1");
		expect(followUp).toHaveBeenLastCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("30 Coins"),
				flags: MessageFlags.Ephemeral,
			}),
		);

		mockInventoryService.upgradeWorkshop.mockResolvedValue({
			ok: true,
			newTier: 2,
			coinsSpent: 1000,
		});
		await commands.onUpgradeWorkshop([...ctx], "user-1");
		expect(followUp).toHaveBeenLastCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("Tier 2"),
				flags: MessageFlags.Ephemeral,
			}),
		);

		mockCraftService.claimAllReady.mockResolvedValue([
			{
				outputItemName: "Steel Ingot",
				outputQty: 2,
				xpGained: 50,
				profession: "SMITHING",
				previousLevel: 3,
				newLevel: 3,
			},
		]);
		await commands.onClaimAllReady([...ctx], "user-1");
		expect(followUp).toHaveBeenLastCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("Steel Ingot"),
				flags: MessageFlags.Ephemeral,
			}),
		);
	});
});
