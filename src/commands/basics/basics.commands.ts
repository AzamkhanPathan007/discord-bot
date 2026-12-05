import { Injectable, UseFilters } from "@nestjs/common";
import { ComponentType, MessageFlags } from "discord.js";
import type { SlashCommandContext } from "necord";
import { Context, SlashCommand } from "necord";
import { GlobalExceptionFilter } from "../../filters/globalException.filter.js";
import { rollModalRow } from "../../shared/components/rows.js";
import type { UserAuditService } from "./basics.service.js";

@UseFilters(GlobalExceptionFilter)
@Injectable()
export class BasicsCommands {
	constructor(private readonly userAuditService: UserAuditService) {}

	@SlashCommand({
    name: 'roll',
    description: 'Command to start the Rock, Paper, Scissors!',
  })
  public async onRoll(@Context() [interaction]: SlashCommandContext) {
    const buttonCollector =
      interaction.channel?.createMessageComponentCollector({
        componentType: ComponentType.Button,
        filter: (buttonInteraction) => {
          return buttonInteraction.user.id === interaction.user.id;
        },
        time: 15000,
      });

    buttonCollector?.on('collect', async (collectorInteraction) => {
      if (collectorInteraction.customId === 'paperBtn')
        await collectorInteraction.reply({
          content: 'You selected Paper',
          flags: MessageFlags.Ephemeral,
        });
      if (collectorInteraction.customId === 'scissorBtn')
        await collectorInteraction.reply({
          content: 'You selected Scissors',
          flags: MessageFlags.Ephemeral,
        });
      if (collectorInteraction.customId === 'rockBtn')
        await collectorInteraction.reply({
          content: 'You selected Rock',
          flags: MessageFlags.Ephemeral,
        });
    });

    buttonCollector?.on('end', async (collected) => {
      if (collected.size === 0)
        await interaction.followUp({
          content: "Time up you didn't selected anything for 15secs!",
        });
    });

    return await interaction.reply({
      content: 'Please Select a options you have 15secs!',
      components: [rollModalRow],
    });
  }
}
