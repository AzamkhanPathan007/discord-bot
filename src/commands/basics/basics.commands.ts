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
import {
	createRollOutcomeEmbed,
	createRollPromptEmbed,
	createRollTimeoutEmbed,
	type RollEmbedAuthor,
	type RpsMove,
	type RpsOutcome,
} from "../../shared/components/embeds.js";
import { createRollActionRow } from "../../shared/components/rows.js";

const MATCH_DURATION_MS = 15000;

const RPS_MOVES: readonly RpsMove[] = ["rock", "paper", "scissors"];

const CUSTOM_ID_TO_MOVE: Record<string, RpsMove> = {
	rockBtn: "rock",
	paperBtn: "paper",
	scissorBtn: "scissors",
};

const MOVE_META: Record<RpsMove, { emoji: string; labelKey: TranslationKey }> =
	{
		rock: { emoji: "🪨", labelKey: "components.roll.rock" },
		paper: { emoji: "📄", labelKey: "components.roll.paper" },
		scissors: { emoji: "✂️", labelKey: "components.roll.scissors" },
	};

const BEATS: Record<RpsMove, RpsMove> = {
	rock: "scissors",
	paper: "rock",
	scissors: "paper",
};

function resolveOutcome(userMove: RpsMove, botMove: RpsMove): RpsOutcome {
	if (userMove === botMove) return "draw";
	return BEATS[userMove] === botMove ? "win" : "loss";
}

function formatMoveDisplay(t: TranslationFn, move: RpsMove): string {
	const { emoji, labelKey } = MOVE_META[move];
	return `${emoji} ${t(labelKey)}`;
}

function buildAuthor(interaction: SlashCommandContext[0]): RollEmbedAuthor {
	const name =
		interaction.user.displayName ??
		interaction.user.username ??
		"Discord Member";
	const iconURL =
		typeof interaction.user.displayAvatarURL === "function"
			? interaction.user.displayAvatarURL()
			: undefined;
	return iconURL ? { name, iconURL } : { name };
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
		const author = buildAuthor(interaction);
		const expiresAtUnix = Math.floor((Date.now() + MATCH_DURATION_MS) / 1000);

		const response = await interaction.reply({
			embeds: [createRollPromptEmbed(t, author, expiresAtUnix)],
			components: [createRollActionRow(t)],
			withResponse: true,
		});

		const replyMessage = response.resource?.message;
		const buttonCollector = replyMessage?.createMessageComponentCollector({
			componentType: ComponentType.Button,
			filter: (buttonInteraction) =>
				buttonInteraction.user.id === interaction.user.id,
			max: 1,
			time: MATCH_DURATION_MS,
		});

		buttonCollector?.on("collect", async (collectorInteraction) => {
			const userMove = CUSTOM_ID_TO_MOVE[collectorInteraction.customId];
			if (!userMove) return;

			const botMove = RPS_MOVES[Math.floor(Math.random() * RPS_MOVES.length)];
			const outcome = resolveOutcome(userMove, botMove);

			await collectorInteraction.update({
				embeds: [
					createRollOutcomeEmbed(
						t,
						author,
						outcome,
						formatMoveDisplay(t, userMove),
						formatMoveDisplay(t, botMove),
					),
				],
				components: [
					createRollActionRow(t, {
						disabled: true,
						selectedMove: userMove,
						outcome,
					}),
				],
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
						embeds: [createRollTimeoutEmbed(t, author)],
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
