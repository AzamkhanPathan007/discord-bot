import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import {
	DefaultLocalizationAdapter,
	type TranslationFn,
} from "@necord/localization";
import { Test } from "@nestjs/testing";
import { ButtonStyle, ComponentType, MessageFlags } from "discord.js";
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

	function getButtonComponents(mockFn: jest.Mock) {
		const payload = (
			mockFn.mock.calls[0] as unknown as [
				{
					components: Array<{
						toJSON: () => {
							components: Array<{
								custom_id?: string;
								label?: string;
								disabled?: boolean;
								style?: ButtonStyle;
								emoji?: { name?: string };
							}>;
						};
					}>;
				},
			]
		)[0];
		return payload.components[0].toJSON().components;
	}

	function getFirstEmbed(mockFn: jest.Mock) {
		const payload = (
			mockFn.mock.calls[0] as unknown as [
				{
					embeds: Array<{
						toJSON: () => {
							title?: string;
							description?: string;
							color?: number;
							author?: { name?: string; icon_url?: string };
							fields?: Array<{ name: string; value: string; inline?: boolean }>;
							footer?: { text?: string };
						};
					}>;
				},
			]
		)[0];
		return payload.embeds[0].toJSON();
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
			embeds: [expect.anything()],
			components: [expect.anything()],
			withResponse: true,
		});
		expect(getFirstEmbed(reply)).toMatchObject({
			title: "Rock, Paper, Scissors",
			color: 0x5865f2,
			author: {
				name: "AZA",
				icon_url: "https://cdn.example.com/avatar.png",
			},
			footer: { text: "Only you can click these buttons • 15s window" },
		});
		expect(getFirstEmbed(reply).description).toMatch(
			/^Choose your move below! Ends <t:\d+:R>\.$/,
		);
		expect(
			getButtonComponents(reply).map((c) => ({
				custom_id: c.custom_id,
				label: c.label,
				emoji: c.emoji?.name,
				style: c.style,
				disabled: c.disabled ?? false,
			})),
		).toEqual([
			{
				custom_id: "rockBtn",
				label: "Rock",
				emoji: "🪨",
				style: ButtonStyle.Primary,
				disabled: false,
			},
			{
				custom_id: "paperBtn",
				label: "Paper",
				emoji: "📄",
				style: ButtonStyle.Primary,
				disabled: false,
			},
			{
				custom_id: "scissorBtn",
				label: "Scissors",
				emoji: "✂️",
				style: ButtonStyle.Primary,
				disabled: false,
			},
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
			embeds: [expect.anything()],
			components: [expect.anything()],
			withResponse: true,
		});
		expect(getFirstEmbed(reply).title).toBe("Rock, Paper, Scissors");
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
		[
			"rockBtn",
			0.8,
			"🏆 You Win!",
			0x57f287,
			"🪨 Rock",
			"✂️ Scissors",
			ButtonStyle.Success,
		],
		[
			"paperBtn",
			0.0,
			"🏆 You Win!",
			0x57f287,
			"📄 Paper",
			"🪨 Rock",
			ButtonStyle.Success,
		],
		[
			"scissorBtn",
			0.4,
			"🏆 You Win!",
			0x57f287,
			"✂️ Scissors",
			"📄 Paper",
			ButtonStyle.Success,
		],
		[
			"rockBtn",
			0.4,
			"💀 You Lose!",
			0xed4245,
			"🪨 Rock",
			"📄 Paper",
			ButtonStyle.Danger,
		],
		[
			"paperBtn",
			0.8,
			"💀 You Lose!",
			0xed4245,
			"📄 Paper",
			"✂️ Scissors",
			ButtonStyle.Danger,
		],
		[
			"scissorBtn",
			0.0,
			"💀 You Lose!",
			0xed4245,
			"✂️ Scissors",
			"🪨 Rock",
			ButtonStyle.Danger,
		],
		[
			"rockBtn",
			0.0,
			"🤝 It's a Draw!",
			0xfee75c,
			"🪨 Rock",
			"🪨 Rock",
			ButtonStyle.Primary,
		],
	])(
		"updates reply with outcome embed and highlighted disabled buttons when %s is collected (random=%s)",
		async (customId, randomValue, expectedTitle, expectedColor, expectedUserMove, expectedBotMove, expectedSelectedStyle) => {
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
					embeds: [expect.anything()],
					components: [expect.anything()],
				});
				expect(getFirstEmbed(update)).toMatchObject({
					title: expectedTitle,
					color: expectedColor,
					fields: [
						{ name: "Your Move", value: expectedUserMove, inline: true },
						{ name: "Bot Move", value: expectedBotMove, inline: true },
					],
					footer: { text: "RPS Match completed" },
				});
				const buttons = getButtonComponents(update);
				expect(buttons.every((c) => c.disabled === true)).toBe(true);
				const selectedButton = buttons.find((c) => c.custom_id === customId);
				const otherButtons = buttons.filter((c) => c.custom_id !== customId);
				expect(selectedButton?.style).toBe(expectedSelectedStyle);
				expect(
					otherButtons.every((c) => c.style === ButtonStyle.Secondary),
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
			embeds: [expect.anything()],
			components: [expect.anything()],
		});
		expect(getFirstEmbed(edit)).toMatchObject({
			title: "⏱️ Time's Up!",
			description: "You didn't pick a move within 15 seconds.",
			color: 0x99aab5,
			footer: { text: "RPS Match expired" },
		});
		expect(getButtonComponents(edit).every((c) => c.disabled === true)).toBe(
			true,
		);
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
