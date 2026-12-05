import type { TranslationFn } from "@necord/localization";
import { ButtonBuilder, ButtonStyle } from "discord.js";

/** Builds localized Rock, Paper, and Scissors buttons for an RPS Match. */
export function createRollButtons(t: TranslationFn) {
	const rockButton = new ButtonBuilder()
		.setCustomId("rockBtn")
		.setLabel(t("components.roll.rock"))
		.setStyle(ButtonStyle.Primary);

	const paperButton = new ButtonBuilder()
		.setCustomId("paperBtn")
		.setLabel(t("components.roll.paper"))
		.setStyle(ButtonStyle.Primary);

	const scissorButton = new ButtonBuilder()
		.setCustomId("scissorBtn")
		.setLabel(t("components.roll.scissors"))
		.setStyle(ButtonStyle.Primary);

	return { rockButton, paperButton, scissorButton };
}
