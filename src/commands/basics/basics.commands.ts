import {
	CurrentTranslate,
	localizationMapByKey,
	type TranslationFn,
} from "@necord/localization";
import { Injectable, UseFilters } from "@nestjs/common";
import { ComponentType, MessageFlags } from "discord.js";
import type { SlashCommandContext } from "necord";
import { Context, SlashCommand } from "necord";
import { GlobalExceptionFilter } from "../../filters/globalException.filter.js";
import type { TranslationKey } from "../../localization/locales/index.js";
import { createRollActionRow } from "../../shared/components/rows.js";
import { UserAuditService } from "./basics.service.js";

const ROLL_BUTTON_LABEL_KEYS: Record<string, TranslationKey> = {
	paperBtn: "components.roll.paper",
	scissorBtn: "components.roll.scissors",
	rockBtn: "components.roll.rock",
};

@UseFilters(GlobalExceptionFilter)
@Injectable()
export class BasicsCommands {
	constructor(readonly _userAuditService: UserAuditService) {}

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
		const buttonCollector =
			interaction.channel?.createMessageComponentCollector({
				componentType: ComponentType.Button,
				filter: (buttonInteraction) => {
					return buttonInteraction.user.id === interaction.user.id;
				},
				time: 15000,
			});

		buttonCollector?.on("collect", async (collectorInteraction) => {
			const labelKey = ROLL_BUTTON_LABEL_KEYS[collectorInteraction.customId];
			if (labelKey) {
				await collectorInteraction.reply({
					content: t("commands.roll.selected", { choice: t(labelKey) }),
					flags: MessageFlags.Ephemeral,
				});
			}
		});

		buttonCollector?.on("end", async (collected) => {
			if (collected.size === 0)
				await interaction.followUp({
					content: t("commands.roll.timeout"),
				});
		});

		return await interaction.reply({
			content: t("commands.roll.prompt"),
			components: [createRollActionRow(t)],
		});
	}
}
