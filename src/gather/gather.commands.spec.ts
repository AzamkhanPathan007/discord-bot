import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { ButtonStyle, MessageFlags } from "discord.js";
import { RedisUnavailableError } from "../redis/redis.service.js";
import { GatherCommands, VEIN_BOARD_SIZE } from "./gather.commands.js";
import { GatherService, type SoloGatherLootResult } from "./gather.service.js";

function flushPromises() {
	return new Promise((resolve) => setImmediate(resolve));
}

describe("GatherCommands", () => {
	let commands: GatherCommands;
	let mockGatherService: {
		prepareSoloGather: jest.Mock<GatherService["prepareSoloGather"]>;
		commitSoloGatherLoot: jest.Mock<GatherService["commitSoloGatherLoot"]>;
	};

	beforeEach(async () => {
		mockGatherService = {
			prepareSoloGather: jest.fn<GatherService["prepareSoloGather"]>(),
			commitSoloGatherLoot: jest.fn<GatherService["commitSoloGatherLoot"]>(),
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				GatherCommands,
				{
					provide: GatherService,
					useValue: mockGatherService,
				},
			],
		}).compile();

		commands = moduleRef.get(GatherCommands);
	});

	function createMockInteraction() {
		const collector = new EventEmitter();
		let collectorFilter: ((btn: unknown) => boolean) | undefined;
		const createMessageComponentCollector = jest.fn(
			(opts: { filter?: (btn: unknown) => boolean }) => {
				collectorFilter = opts.filter;
				return collector;
			},
		);
		const edit = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);
		const message = {
			createMessageComponentCollector,
			edit,
		};
		const replyResponse = {
			resource: { message },
		};
		const reply = jest
			.fn<(...args: unknown[]) => Promise<typeof replyResponse>>()
			.mockResolvedValue(replyResponse);

		const interaction = {
			user: { id: "user-1" },
			reply,
		};

		return {
			interaction,
			collector,
			reply,
			edit,
			getFilter: () => collectorFilter,
		};
	}

	it("fails closed with an ephemeral reply when Redis is unavailable", async () => {
		mockGatherService.prepareSoloGather.mockRejectedValue(
			new RedisUnavailableError(),
		);
		const { interaction, reply } = createMockInteraction();

		await commands.onGather([interaction as never], { profession: "MINING" });

		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({
				flags: MessageFlags.Ephemeral,
			}),
		);
	});

	it("rejects ephemerally when the User is on gather cooldown or low stamina", async () => {
		mockGatherService.prepareSoloGather.mockResolvedValue({
			ok: false,
			reason: "COOLDOWN",
			remainingSeconds: 18,
		});
		const { interaction, reply } = createMockInteraction();

		await commands.onGather([interaction as never], { profession: "MINING" });

		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("18s"),
				flags: MessageFlags.Ephemeral,
			}),
		);
	});

	it("renders a 3x3 Vein Board with 1 glowing node, awards 2x on hit, and disables buttons", async () => {
		mockGatherService.prepareSoloGather.mockResolvedValue({
			ok: true,
			staminaRemaining: 90,
		});
		const lootResult: SoloGatherLootResult = {
			itemId: "copper_ore",
			itemName: "Copper Ore",
			quantity: 6,
			xpGained: 20,
			previousLevel: 1,
			newLevel: 1,
			toolName: null,
			toolBroke: false,
		};
		mockGatherService.commitSoloGatherLoot.mockResolvedValue(lootResult);

		const { interaction, collector, reply } = createMockInteraction();
		await commands.onGather([interaction as never], { profession: "MINING" });

		const replyPayload = reply.mock.calls[0]?.[0] as {
			components: Array<{
				toJSON(): { components: Array<{ style: number; custom_id: string }> };
			}>;
		};
		const allButtons = replyPayload.components.flatMap(
			(row) => row.toJSON().components,
		);
		expect(allButtons).toHaveLength(VEIN_BOARD_SIZE);

		const glowingButtons = allButtons.filter(
			(b) => b.style === ButtonStyle.Success,
		);
		expect(glowingButtons).toHaveLength(1);

		const update = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);
		collector.emit("collect", {
			customId: glowingButtons[0].custom_id,
			user: { id: "user-1" },
			update,
		});
		await flushPromises();

		expect(mockGatherService.commitSoloGatherLoot).toHaveBeenCalledWith(
			"user-1",
			"MINING",
			true,
		);
		expect(update).toHaveBeenCalledTimes(1);
		const updatePayload = update.mock.calls[0]?.[0] as {
			components: Array<{
				toJSON(): { components: Array<{ disabled?: boolean }> };
			}>;
		};
		const disabledStates = updatePayload.components
			.flatMap((r) => r.toJSON().components)
			.map((b) => b.disabled);
		expect(disabledStates.every((d) => d === true)).toBe(true);
	});

	it("commits 1x loot and disables buttons when the 10s Vein Board times out", async () => {
		mockGatherService.prepareSoloGather.mockResolvedValue({
			ok: true,
			staminaRemaining: 90,
		});
		mockGatherService.commitSoloGatherLoot.mockResolvedValue({
			itemId: "sunleaf",
			itemName: "Sunleaf",
			quantity: 2,
			xpGained: 15,
			previousLevel: 1,
			newLevel: 1,
			toolName: null,
			toolBroke: false,
		});

		const { interaction, collector, edit } = createMockInteraction();
		await commands.onGather([interaction as never], {
			profession: "FORAGING",
		});

		collector.emit("end", new Map(), "time");
		await flushPromises();

		expect(mockGatherService.commitSoloGatherLoot).toHaveBeenCalledWith(
			"user-1",
			"FORAGING",
			false,
		);
		expect(edit).toHaveBeenCalledTimes(1);
	});

	it("blocks non-caller button clicks ephemerally", async () => {
		mockGatherService.prepareSoloGather.mockResolvedValue({
			ok: true,
			staminaRemaining: 90,
		});
		const { interaction, getFilter } = createMockInteraction();
		await commands.onGather([interaction as never], { profession: "MINING" });

		const otherReply = jest.fn();
		const allowed = getFilter()?.({
			user: { id: "other-user" },
			reply: otherReply,
		});
		expect(allowed).toBe(false);
		expect(otherReply).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);
	});
});
