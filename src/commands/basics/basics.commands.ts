import {
	CurrentTranslate,
	localizationMapByKey,
	type TranslationFn,
} from "@necord/localization";
import { Injectable, Logger, UseFilters } from "@nestjs/common";
import { ComponentType, MessageFlags } from "discord.js";
import type { SlashCommandContext } from "necord";
import { Context, SlashCommand } from "necord";
import { GlobalExceptionFilter } from "../../filters/globalException.filter.js";
import type { TranslationKey } from "../../localization/locales/index.js";
import { createRollActionRow } from "../../shared/components/rows.js";

type RpsMove = "rock" | "paper" | "scissors";

const RPS_MOVES: readonly RpsMove[] = ["rock", "paper", "scissors"];

const CUSTOM_ID_TO_MOVE: Record<string, RpsMove> = {
	rockBtn: "rock",
	paperBtn: "paper",
	scissorBtn: "scissors",
};

const MOVE_LABEL_KEYS: Record<RpsMove, TranslationKey> = {
	rock: "components.roll.rock",
	paper: "components.roll.paper",
	scissors: "components.roll.scissors",
};

const BEATS: Record<RpsMove, RpsMove> = {
	rock: "scissors",
	paper: "rock",
	scissors: "paper",
};

function resolveOutcomeKey(
	userMove: RpsMove,
	botMove: RpsMove,
): TranslationKey {
	if (userMove === botMove) return "commands.roll.draw";
	return BEATS[userMove] === botMove
		? "commands.roll.win"
		: "commands.roll.loss";
}

@UseFilters(GlobalExceptionFilter)
@Injectable()
export class BasicsCommands {
	private readonly logger = new Logger(BasicsCommands.name);

	@SlashCommand({
		name: "roll",
		description: "Command to start the Rock, Paper, Scissors!",
		nameLocalizations: localizationMapByKey("commands.roll.name"),
		descriptionLocalizations: localizationMapByKey("commands.roll.description"),
	})
	public async onRoll(
		@Context() context: SlashCommandContext,
		@CurrentTranslate() t: TranslationFn,
	) {
		const [interaction] = context;
		const response = await interaction.reply({
			content: t("commands.roll.prompt"),
			components: [createRollActionRow(t)],
			withResponse: true,
		});

		const replyMessage = response.resource?.message;
		const buttonCollector = replyMessage?.createMessageComponentCollector({
			componentType: ComponentType.Button,
			filter: (buttonInteraction) =>
				buttonInteraction.user.id === interaction.user.id,
			max: 1,
			time: 15000,
		});

		buttonCollector?.on("collect", async (collectorInteraction) => {
			const userMove = CUSTOM_ID_TO_MOVE[collectorInteraction.customId];
			if (!userMove) return;

			const botMove = RPS_MOVES[Math.floor(Math.random() * RPS_MOVES.length)];
			const outcomeKey = resolveOutcomeKey(userMove, botMove);

			await collectorInteraction.update({
				content: t(outcomeKey, {
					userChoice: t(MOVE_LABEL_KEYS[userMove]),
					botChoice: t(MOVE_LABEL_KEYS[botMove]),
				}),
				components: [createRollActionRow(t, true)],
			});
		});

		buttonCollector?.on("ignore", async (ignoredInteraction) => {
			await ignoredInteraction.reply({
				content: t("commands.roll.notYourMatch"),
				flags: MessageFlags.Ephemeral,
			});
		});

		buttonCollector?.on("end", async (collected) => {
			if (collected.size === 0) {
				try {
					await replyMessage?.edit({
						content: t("commands.roll.timeout"),
						components: [createRollActionRow(t, true)],
					});
				} catch (error) {
					this.logger.warn("Failed to edit RPS Match reply on timeout", error);
				}
			}
		});

		return response;
	}
}
