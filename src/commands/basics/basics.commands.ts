import {
	CurrentTranslate,
	localizationMapByKey,
	type TranslationFn,
} from "@necord/localization";
import { Injectable, Logger, UseFilters } from "@nestjs/common";
import { ComponentType } from "discord.js";
import type { SlashCommandContext } from "necord";
import { Context, SlashCommand } from "necord";
import { GlobalExceptionFilter } from "../../filters/globalException.filter.js";
import { RpsMatch } from "./rps-match.js";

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
		const match = new RpsMatch({ member: interaction.user, t });

		const response = await interaction.reply({
			...match.start(),
			withResponse: true,
		});

		const replyMessage = response.resource?.message;
		const buttonCollector = replyMessage?.createMessageComponentCollector({
			componentType: ComponentType.Button,
			filter: (buttonInteraction) => match.isOwner(buttonInteraction.user.id),
			max: 1,
			time: match.durationMs,
		});

		buttonCollector?.on("collect", async (collectorInteraction) => {
			const payload = match.resolve(collectorInteraction.customId);
			if (payload) {
				await collectorInteraction.update(payload);
			}
		});

		buttonCollector?.on("ignore", async (ignoredInteraction) => {
			await ignoredInteraction.reply(match.ignore());
		});

		buttonCollector?.on("end", async (collected) => {
			if (collected.size === 0) {
				try {
					await replyMessage?.edit(match.timeout());
				} catch (error) {
					this.logger.warn("Failed to edit RPS Match reply on timeout", error);
				}
			}
		});

		return response;
	}
}
