import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import {
	DefaultLocalizationAdapter,
	type TranslationFn,
} from "@necord/localization";
import { Test } from "@nestjs/testing";
import { ComponentType, MessageFlags } from "discord.js";
import { locales } from "../../localization/locales/index.js";
import { BasicsCommands } from "./basics.commands.js";

describe("BasicsCommands", () => {
	let commands: BasicsCommands;

	beforeEach(async () => {
		const moduleRef = await Test.createTestingModule({
			providers: [BasicsCommands],
		}).compile();

		commands = moduleRef.get(BasicsCommands);
	});

	function flushPromises() {
		return new Promise((resolve) => setImmediate(resolve));
	}

	function createTranslator(locale = "en-US"): TranslationFn {
		const adapter = new DefaultLocalizationAdapter({
			fallbackLocale: "en-US",
			locales,
		});
		return (key: string, ...args: unknown[]) =>
			adapter.getTranslation(
				key,
				locale,
				args[0] as Record<string, string> | undefined,
			);
	}

	function createMockInteraction(withMessage = true) {
		const collector = new EventEmitter();
		const createMessageComponentCollector = jest
			.fn()
			.mockReturnValue(collector);
		const edit = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);
		const message = {
			createMessageComponentCollector,
			edit,
		};
		const replyResponse = {
			resource: {
				message: withMessage ? message : null,
			},
		};
		const reply = jest
			.fn<(...args: unknown[]) => Promise<typeof replyResponse>>()
			.mockResolvedValue(replyResponse);

		const interaction = {
			user: {
				id: "user-1",
				displayName: "AZA",
				displayAvatarURL: () => "https://cdn.example.com/avatar.png",
			},
			reply,
		};

		return {
			interaction,
			collector,
			createMessageComponentCollector,
			reply,
			edit,
			replyResponse,
		};
	}

	it("replies with RpsMatch prompt and attaches a max:1 button collector", async () => {
		const {
			interaction,
			reply,
			createMessageComponentCollector,
			replyResponse,
		} = createMockInteraction();

		const result = await commands.onRoll(
			[interaction as never],
			createTranslator(),
		);

		expect(result).toBe(replyResponse);
		expect(reply).toHaveBeenCalledWith({
			embeds: [expect.anything()],
			components: [expect.anything()],
			withResponse: true,
		});
		expect(createMessageComponentCollector).toHaveBeenCalledWith(
			expect.objectContaining({
				componentType: ComponentType.Button,
				max: 1,
				time: 15000,
			}),
		);
	});

	it("handles missing reply message reference gracefully", async () => {
		const { interaction, reply, replyResponse } = createMockInteraction(false);

		const result = await commands.onRoll(
			[interaction as never],
			createTranslator(),
		);

		expect(result).toBe(replyResponse);
		expect(reply).toHaveBeenCalledTimes(1);
	});

	it("filters button interactions to the command invoker", async () => {
		const { interaction, createMessageComponentCollector } =
			createMockInteraction();

		await commands.onRoll([interaction as never], createTranslator());

		const options = createMessageComponentCollector.mock.calls[0][0] as {
			filter: (i: { user: { id: string } }) => boolean;
		};
		expect(options.filter({ user: { id: "user-1" } })).toBe(true);
		expect(options.filter({ user: { id: "other-user" } })).toBe(false);
	});

	it("updates interaction on valid move collect and skips unknown customIds", async () => {
		const { interaction, collector } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		const update = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);

		collector.emit("collect", { customId: "unknownBtn", update });
		await flushPromises();
		expect(update).not.toHaveBeenCalled();

		collector.emit("collect", { customId: "rockBtn", update });
		await flushPromises();
		expect(update).toHaveBeenCalledWith({
			embeds: [expect.anything()],
			components: [expect.anything()],
		});
	});

	it("replies ephemerally on ignore", async () => {
		const { interaction, collector } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		const nonCallerReply = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);
		collector.emit("ignore", { reply: nonCallerReply });
		await flushPromises();

		expect(nonCallerReply).toHaveBeenCalledWith({
			content: "Only the Discord Member who started this RPS Match can pick!",
			flags: MessageFlags.Ephemeral,
		});
	});

	it("edits reply on timeout when no move was collected, and skips when collected", async () => {
		const { interaction, collector, edit } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		collector.emit("end", { size: 1 });
		await flushPromises();
		expect(edit).not.toHaveBeenCalled();

		collector.emit("end", { size: 0 });
		await flushPromises();
		expect(edit).toHaveBeenCalledWith({
			embeds: [expect.anything()],
			components: [expect.anything()],
		});
	});

	it("handles deleted reply message gracefully when timeout edit rejects", async () => {
		const { interaction, collector, edit } = createMockInteraction();
		edit.mockRejectedValueOnce(new Error("Unknown Message"));
		await commands.onRoll([interaction as never], createTranslator());

		collector.emit("end", { size: 0 });
		await flushPromises();

		expect(edit).toHaveBeenCalledTimes(1);
	});
});
