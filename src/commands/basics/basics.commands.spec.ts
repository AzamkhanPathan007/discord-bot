import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { ComponentType, MessageFlags } from "discord.js";
import { rollModalRow } from "../../shared/components/rows.js";
import { BasicsCommands } from "./basics.commands.js";
import { UserAuditService } from "./basics.service.js";

describe("BasicsCommands", () => {
	let commands: BasicsCommands;

	beforeEach(async () => {
		const moduleRef = await Test.createTestingModule({
			providers: [
				BasicsCommands,
				{
					provide: UserAuditService,
					useValue: { saveUserAudit: jest.fn() },
				},
			],
		}).compile();

		commands = moduleRef.get(BasicsCommands);
	});

	function createMockInteraction(withChannel = true) {
		const collector = new EventEmitter();
		const createMessageComponentCollector = jest
			.fn()
			.mockReturnValue(collector);
		const reply = jest.fn<() => Promise<string>>().mockResolvedValue("replied");
		const followUp = jest
			.fn<() => Promise<string>>()
			.mockResolvedValue("followed-up");

		const interaction = {
			user: { id: "user-1" },
			channel: withChannel ? { createMessageComponentCollector } : null,
			reply,
			followUp,
		};

		return {
			interaction,
			collector,
			createMessageComponentCollector,
			reply,
			followUp,
		};
	}

	it("replies with roll prompt and components", async () => {
		const { interaction, reply, createMessageComponentCollector } =
			createMockInteraction();

		const result = await commands.onRoll([interaction as never]);

		expect(result).toBe("replied");
		expect(reply).toHaveBeenCalledWith({
			content: "Please Select a options you have 15secs!",
			components: [rollModalRow],
		});
		expect(createMessageComponentCollector).toHaveBeenCalledWith(
			expect.objectContaining({
				componentType: ComponentType.Button,
				time: 15000,
			}),
		);
	});

	it("handles missing channel gracefully", async () => {
		const { interaction, reply } = createMockInteraction(false);

		const result = await commands.onRoll([interaction as never]);

		expect(result).toBe("replied");
		expect(reply).toHaveBeenCalledTimes(1);
	});

	it("filters button interactions to the command invoker", async () => {
		const { interaction, createMessageComponentCollector } =
			createMockInteraction();

		await commands.onRoll([interaction as never]);

		const options = createMessageComponentCollector.mock.calls[0][0] as {
			filter: (i: { user: { id: string } }) => boolean;
		};
		expect(options.filter({ user: { id: "user-1" } })).toBe(true);
		expect(options.filter({ user: { id: "other-user" } })).toBe(false);
	});

	it.each([
		["paperBtn", "You selected Paper"],
		["scissorBtn", "You selected Scissors"],
		["rockBtn", "You selected Rock"],
	])(
		"replies ephemerally when %s is collected",
		async (customId, expectedContent) => {
			const { interaction, collector } = createMockInteraction();
			await commands.onRoll([interaction as never]);

			const buttonInteraction = {
				customId,
				reply: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
			};

			collector.emit("collect", buttonInteraction);
			await new Promise((resolve) => setImmediate(resolve));

			expect(buttonInteraction.reply).toHaveBeenCalledWith({
				content: expectedContent,
				flags: MessageFlags.Ephemeral,
			});
		},
	);

	it("ignores unknown button customIds on collect", async () => {
		const { interaction, collector } = createMockInteraction();
		await commands.onRoll([interaction as never]);

		const buttonInteraction = {
			customId: "unknownBtn",
			reply: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
		};

		collector.emit("collect", buttonInteraction);
		await new Promise((resolve) => setImmediate(resolve));

		expect(buttonInteraction.reply).not.toHaveBeenCalled();
	});

	it("sends timeout followUp when collector ends with zero selections", async () => {
		const { interaction, collector, followUp } = createMockInteraction();
		await commands.onRoll([interaction as never]);

		collector.emit("end", { size: 0 });
		await new Promise((resolve) => setImmediate(resolve));

		expect(followUp).toHaveBeenCalledWith({
			content: "Time up you didn't selected anything for 15secs!",
		});
	});

	it("does not send timeout followUp when at least one selection was collected", async () => {
		const { interaction, collector, followUp } = createMockInteraction();
		await commands.onRoll([interaction as never]);

		collector.emit("end", { size: 1 });
		await new Promise((resolve) => setImmediate(resolve));

		expect(followUp).not.toHaveBeenCalled();
	});
});
