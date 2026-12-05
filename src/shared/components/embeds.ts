import type { TranslationFn } from "@necord/localization";
import { EmbedBuilder } from "discord.js";

export type RpsMove = "rock" | "paper" | "scissors";
export type RpsOutcome = "win" | "loss" | "draw";

const OUTCOME_COLORS: Record<RpsOutcome, number> = {
	win: 0x57f287,
	loss: 0xed4245,
	draw: 0xfee75c,
};

const PROMPT_COLOR = 0x5865f2;
const TIMEOUT_COLOR = 0x99aab5;

export interface RollEmbedAuthor {
	name: string;
	iconURL?: string;
}

/** Builds the active RPS Match prompt embed with a live relative countdown. */
export function createRollPromptEmbed(
	t: TranslationFn,
	author: RollEmbedAuthor,
	expiresAtUnix: number,
) {
	return new EmbedBuilder()
		.setColor(PROMPT_COLOR)
		.setAuthor(author)
		.setTitle(t("embeds.roll.title"))
		.setDescription(
			t("embeds.roll.prompt", { timestamp: String(expiresAtUnix) }),
		)
		.setFooter({ text: t("embeds.roll.promptFooter") });
}

/** Builds the resolved RPS Match result embed comparing the member and bot moves. */
export function createRollOutcomeEmbed(
	t: TranslationFn,
	author: RollEmbedAuthor,
	outcome: RpsOutcome,
	userMoveDisplay: string,
	botMoveDisplay: string,
) {
	return new EmbedBuilder()
		.setColor(OUTCOME_COLORS[outcome])
		.setAuthor(author)
		.setTitle(t(`embeds.roll.outcome.${outcome}`))
		.addFields(
			{ name: t("embeds.roll.yourMove"), value: userMoveDisplay, inline: true },
			{ name: t("embeds.roll.botMove"), value: botMoveDisplay, inline: true },
		)
		.setFooter({ text: t("embeds.roll.completedFooter") });
}

/** Builds the expired RPS Match embed shown when the 15-second timer runs out. */
export function createRollTimeoutEmbed(
	t: TranslationFn,
	author: RollEmbedAuthor,
) {
	return new EmbedBuilder()
		.setColor(TIMEOUT_COLOR)
		.setAuthor(author)
		.setTitle(t("embeds.roll.timeoutTitle"))
		.setDescription(t("embeds.roll.timeoutDescription"))
		.setFooter({ text: t("embeds.roll.expiredFooter") });
}
