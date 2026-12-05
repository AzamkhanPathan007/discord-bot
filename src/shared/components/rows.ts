import type { TranslationFn } from "@necord/localization";
import { ActionRowBuilder, type ButtonBuilder } from "discord.js";
import { createRollButtons, type RollButtonsOptions } from "./buttons.js";

/** Builds an ActionRow containing localized Rock, Paper, and Scissors buttons. */
export function createRollActionRow(
	t: TranslationFn,
	options: boolean | RollButtonsOptions = false,
) {
	const { rockButton, paperButton, scissorButton } = createRollButtons(
		t,
		options,
	);
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		rockButton,
		paperButton,
		scissorButton,
	);
}
