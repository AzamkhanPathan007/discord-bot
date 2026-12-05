import type { TranslationFn } from "@necord/localization";
import { ActionRowBuilder, type ButtonBuilder } from "discord.js";
import { createRollButtons } from "./buttons.js";

/** Builds an ActionRow containing localized Rock, Paper, and Scissors buttons. */
export function createRollActionRow(t: TranslationFn, disabled = false) {
	const { rockButton, paperButton, scissorButton } = createRollButtons(
		t,
		disabled,
	);
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		rockButton,
		paperButton,
		scissorButton,
	);
}
