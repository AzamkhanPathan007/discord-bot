import { describe, expect, it } from "@jest/globals";
import {
	DefaultLocalizationAdapter,
	type TranslationFn,
} from "@necord/localization";
import { ButtonStyle, MessageFlags } from "discord.js";
import { locales } from "../../localization/locales/index.js";
import { RpsMatch, type RpsMessagePayload } from "./rps-match.js";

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

function getButtons(payload: RpsMessagePayload) {
	return payload.components[0].toJSON().components as Array<{
		custom_id?: string;
		label?: string;
		disabled?: boolean;
		style?: ButtonStyle;
		emoji?: { name?: string };
	}>;
}

function getEmbed(payload: RpsMessagePayload) {
	return payload.embeds[0].toJSON();
}

describe("RpsMatch", () => {
	const defaultMember = {
		id: "member-1",
		displayName: "AZA",
		displayAvatarURL: () => "https://cdn.example.com/avatar.png",
	};

	it("exposes a 15-second duration", () => {
		const match = new RpsMatch({
			member: defaultMember,
			t: createTranslator(),
		});

		expect(match.durationMs).toBe(15000);
	});

	it("builds the prompt embed with deterministic expiry timestamp and enabled primary buttons", () => {
		const match = new RpsMatch({
			member: defaultMember,
			t: createTranslator(),
			now: () => 1_700_000_000_000,
		});

		const payload = match.start();

		expect(getEmbed(payload)).toMatchObject({
			title: "Rock, Paper, Scissors",
			description: "Choose your move below! Ends <t:1700000015:R>.",
			color: 0x5865f2,
			author: {
				name: "AZA",
				icon_url: "https://cdn.example.com/avatar.png",
			},
			footer: { text: "Only you can click these buttons • 15s window" },
		});
		expect(
			getButtons(payload).map((c) => ({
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
	});

	it("falls back to username and then Discord Member when displayName or avatar is absent", () => {
		const usernameMatch = new RpsMatch({
			member: { id: "member-2", username: "fallback-user" },
			t: createTranslator(),
		});
		expect(getEmbed(usernameMatch.start()).author).toEqual({
			name: "fallback-user",
		});

		const anonymousMatch = new RpsMatch({
			member: { id: "member-3" },
			t: createTranslator(),
		});
		expect(getEmbed(anonymousMatch.start()).author).toEqual({
			name: "Discord Member",
		});
	});

	it("falls back to en-US when resolving an unsupported locale", () => {
		const match = new RpsMatch({
			member: defaultMember,
			t: createTranslator("fr"),
		});

		expect(getEmbed(match.start()).title).toBe("Rock, Paper, Scissors");
	});

	it("checks Discord Member ownership via isOwner", () => {
		const match = new RpsMatch({
			member: defaultMember,
			t: createTranslator(),
		});

		expect(match.isOwner("member-1")).toBe(true);
		expect(match.isOwner("other-member")).toBe(false);
	});

	it.each([
		// rng -> 0.0 => Rock (0), 0.4 => Paper (1), 0.8 => Scissors (2)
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
		"resolves %s with rng=%s to %s",
		(customId, rngValue, expectedTitle, expectedColor, expectedUserMove, expectedBotMove, expectedSelectedStyle) => {
			const match = new RpsMatch({
				member: defaultMember,
				t: createTranslator(),
				rng: () => rngValue,
			});

			const payload = match.resolve(customId);
			expect(payload).not.toBeNull();
			if (!payload) return;

			expect(getEmbed(payload)).toMatchObject({
				title: expectedTitle,
				color: expectedColor,
				fields: [
					{ name: "Your Move", value: expectedUserMove, inline: true },
					{ name: "Bot Move", value: expectedBotMove, inline: true },
				],
				footer: { text: "RPS Match completed" },
			});

			const buttons = getButtons(payload);
			expect(buttons.every((c) => c.disabled === true)).toBe(true);
			expect(buttons.find((c) => c.custom_id === customId)?.style).toBe(
				expectedSelectedStyle,
			);
			expect(
				buttons
					.filter((c) => c.custom_id !== customId)
					.every((c) => c.style === ButtonStyle.Secondary),
			).toBe(true);
		},
	);

	it("returns null when resolving an unknown customId", () => {
		const match = new RpsMatch({
			member: defaultMember,
			t: createTranslator(),
		});

		expect(match.resolve("unknownBtn")).toBeNull();
	});

	it("builds an ephemeral warning payload for non-owner clicks", () => {
		const match = new RpsMatch({
			member: defaultMember,
			t: createTranslator(),
		});

		expect(match.ignore()).toEqual({
			content: "Only the Discord Member who started this RPS Match can pick!",
			flags: MessageFlags.Ephemeral,
		});
	});

	it("builds the timeout embed and disables all buttons", () => {
		const match = new RpsMatch({
			member: defaultMember,
			t: createTranslator(),
		});

		const payload = match.timeout();

		expect(getEmbed(payload)).toMatchObject({
			title: "⏱️ Time's Up!",
			description: "You didn't pick a move within 15 seconds.",
			color: 0x99aab5,
			footer: { text: "RPS Match expired" },
		});
		expect(getButtons(payload).every((c) => c.disabled === true)).toBe(true);
	});
});
