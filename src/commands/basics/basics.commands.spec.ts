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
			user: { id: "user-1" },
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

	it("replies with roll prompt, enabled components, and attaches a max:1 collector to the reply message", async () => {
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
			content: "Please Select a options you have 15secs!",
			components: [expect.anything()],
			withResponse: true,
		});
		const replyPayload = (
			reply.mock.calls[0] as unknown as [
				{
					components: Array<{
						toJSON: () => {
							components: Array<{
								custom_id?: string;
								label?: string;
								disabled?: boolean;
							}>;
						};
					}>;
				},
			]
		)[0];
		expect(
			replyPayload.components[0].toJSON().components.map((c) => ({
				custom_id: c.custom_id,
				label: c.label,
				disabled: c.disabled ?? false,
			})),
		).toEqual([
			{ custom_id: "rockBtn", label: "Rock", disabled: false },
			{ custom_id: "paperBtn", label: "Paper", disabled: false },
			{ custom_id: "scissorBtn", label: "Scissors", disabled: false },
		]);
		expect(createMessageComponentCollector).toHaveBeenCalledWith(
			expect.objectContaining({
				componentType: ComponentType.Button,
				max: 1,
				time: 15000,
			}),
		);
	});

	it("falls back to en-US when resolving an unsupported locale", async () => {
		const { interaction, reply } = createMockInteraction();

		await commands.onRoll([interaction as never], createTranslator("fr"));

		expect(reply).toHaveBeenCalledWith({
			content: "Please Select a options you have 15secs!",
			components: [expect.anything()],
			withResponse: true,
		});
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

	it.each([
		// Math.random -> 0.0 => Rock (index 0), 0.4 => Paper (index 1), 0.8 => Scissors (index 2)
		["rockBtn", 0.8, "You chose Rock, I chose Scissors. You win!"],
		["paperBtn", 0.0, "You chose Paper, I chose Rock. You win!"],
		["scissorBtn", 0.4, "You chose Scissors, I chose Paper. You win!"],
		["rockBtn", 0.4, "You chose Rock, I chose Paper. You lose!"],
		["paperBtn", 0.8, "You chose Paper, I chose Scissors. You lose!"],
		["scissorBtn", 0.0, "You chose Scissors, I chose Rock. You lose!"],
		["rockBtn", 0.0, "You chose Rock, I chose Rock. It's a draw!"],
	])(
		"updates reply with outcome and disabled buttons when %s is collected (random=%s)",
		async (customId, randomValue, expectedContent) => {
			const randomSpy = jest.spyOn(Math, "random").mockReturnValue(randomValue);
			try {
				const { interaction, collector } = createMockInteraction();
				await commands.onRoll([interaction as never], createTranslator());

				const update = jest
					.fn<(...args: unknown[]) => Promise<void>>()
					.mockResolvedValue(undefined);
				collector.emit("collect", { customId, update });
				await flushPromises();

				expect(update).toHaveBeenCalledWith({
					content: expectedContent,
					components: [expect.anything()],
				});
				const updatePayload = (
					update.mock.calls[0] as unknown as [
						{
							components: Array<{
								toJSON: () => {
									components: Array<{ disabled?: boolean }>;
								};
							}>;
						},
					]
				)[0];
				expect(
					updatePayload.components[0]
						.toJSON()
						.components.every((c) => c.disabled === true),
				).toBe(true);
			} finally {
				randomSpy.mockRestore();
			}
		},
	);

	it("ignores unknown button customIds on collect", async () => {
		const { interaction, collector } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		const update = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);

		collector.emit("collect", { customId: "unknownBtn", update });
		await flushPromises();

		expect(update).not.toHaveBeenCalled();
	});

	it("replies ephemerally when a non-caller clicks an RPS button (ignore)", async () => {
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

	it("edits reply with timeout message and disabled buttons when collector ends with zero selections", async () => {
		const { interaction, collector, edit } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		collector.emit("end", { size: 0 });
		await flushPromises();

		expect(edit).toHaveBeenCalledWith({
			content: "Time up you didn't selected anything for 15secs!",
			components: [expect.anything()],
		});
		const editPayload = (
			edit.mock.calls[0] as unknown as [
				{
					components: Array<{
						toJSON: () => {
							components: Array<{ disabled?: boolean }>;
						};
					}>;
				},
			]
		)[0];
		expect(
			editPayload.components[0]
				.toJSON()
				.components.every((c) => c.disabled === true),
		).toBe(true);
	});

	it("does not edit reply on end when a selection was collected", async () => {
		const { interaction, collector, edit } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		collector.emit("end", { size: 1 });
		await flushPromises();

		expect(edit).not.toHaveBeenCalled();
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
