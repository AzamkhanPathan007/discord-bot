import type { TranslationFn } from "@necord/localization";
import { ButtonBuilder, ButtonStyle } from "discord.js";
import type { RpsMove, RpsOutcome } from "./embeds.js";

const OUTCOME_BUTTON_STYLES: Record<RpsOutcome, ButtonStyle> = {
	win: ButtonStyle.Success,
	loss: ButtonStyle.Danger,
	draw: ButtonStyle.Primary,
};

export interface RollButtonsOptions {
	disabled?: boolean;
	selectedMove?: RpsMove;
	outcome?: RpsOutcome;
}

function resolveButtonStyle(
	move: RpsMove,
	{ selectedMove, outcome }: RollButtonsOptions,
): ButtonStyle {
	if (!selectedMove) return ButtonStyle.Primary;
	if (selectedMove === move && outcome) return OUTCOME_BUTTON_STYLES[outcome];
	return ButtonStyle.Secondary;
}

/** Builds localized Rock, Paper, and Scissors buttons for an RPS Match. */
export function createRollButtons(
	t: TranslationFn,
	options: boolean | RollButtonsOptions = false,
) {
	const resolvedOptions: RollButtonsOptions =
		typeof options === "boolean" ? { disabled: options } : options;
	const disabled = resolvedOptions.disabled ?? false;

	const rockButton = new ButtonBuilder()
		.setCustomId("rockBtn")
		.setLabel(t("components.roll.rock"))
		.setEmoji("🪨")
		.setStyle(resolveButtonStyle("rock", resolvedOptions))
		.setDisabled(disabled);

	const paperButton = new ButtonBuilder()
		.setCustomId("paperBtn")
		.setLabel(t("components.roll.paper"))
		.setEmoji("📄")
		.setStyle(resolveButtonStyle("paper", resolvedOptions))
		.setDisabled(disabled);

	const scissorButton = new ButtonBuilder()
		.setCustomId("scissorBtn")
		.setLabel(t("components.roll.scissors"))
		.setEmoji("✂️")
		.setStyle(resolveButtonStyle("scissors", resolvedOptions))
		.setDisabled(disabled);

	return { rockButton, paperButton, scissorButton };
}
