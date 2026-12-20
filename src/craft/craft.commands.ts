import { Injectable, UseInterceptors } from "@nestjs/common";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MessageFlags,
} from "discord.js";
import {
	Button,
	type ButtonContext,
	ComponentParam,
	Context,
	Options,
	SlashCommand,
	type SlashCommandContext,
} from "necord";
import { CraftDto } from "./craft.dto.js";
import { CraftRecipeAutocompleteInterceptor } from "./craft.interceptor.js";
import { type CraftRewardSummary, CraftService } from "./craft.service.js";
import { MAX_CRAFT_QUANTITY } from "./craft-rules.js";

const CRAFT_ERROR_MESSAGES = new Map<string, string>([
	["RECIPE_NOT_FOUND", "That Recipe does not exist."],
	["INVALID_QUANTITY", `Quantity must be between 1 and ${MAX_CRAFT_QUANTITY}.`],
]);

function formatXpLine(result: CraftRewardSummary): string {
	const levelUp =
		result.newLevel > result.previousLevel
			? ` 🎉 **Level Up! Lv ${result.newLevel}**`
			: "";
	return `**XP**: +${result.xpGained} ${result.profession} XP${levelUp}`;
}

@Injectable()
export class CraftCommands {
	public constructor(private readonly craftService: CraftService) {}

	@UseInterceptors(CraftRecipeAutocompleteInterceptor)
	@SlashCommand({
		name: "craft",
		description:
			"Craft Items from seeded Recipes using Smithing or Artificing.",
	})
	public async onCraft(
		@Context() context: SlashCommandContext,
		@Options() dto: CraftDto,
	): Promise<void> {
		const [interaction] = context;
		const quantity = dto.quantity ?? 1;
		const result = await this.craftService.startCraft(
			interaction.user.id,
			dto.recipe,
			quantity,
		);

		if (!result.ok) {
			const message =
				result.detail ??
				CRAFT_ERROR_MESSAGES.get(result.reason) ??
				"Unable to craft that Recipe.";
			await interaction.reply({
				content: message,
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		if (result.instant) {
			const embed = new EmbedBuilder()
				.setTitle(`⚒️ Crafted ${result.outputQty}x ${result.outputItemName}`)
				.setDescription(
					`**Recipe**: ${result.recipeName}\n${formatXpLine(result)}`,
				)
				.setColor(0x2ecc71);

			await interaction.reply({ embeds: [embed] });
			return;
		}

		const readyUnix = Math.floor(result.completesAt.getTime() / 1000);
		const embed = new EmbedBuilder()
			.setTitle(
				`⏳ Crafting Queued: ${result.outputQty}x ${result.outputItemName}`,
			)
			.setDescription(
				`**Recipe**: ${result.recipeName}\n**Ready**: <t:${readyUnix}:R> (<t:${readyUnix}:T>)\nClick **Claim Item** once ready.`,
			)
			.setColor(0x3498db);

		const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(`craft:claim:${result.queueId}`)
				.setLabel("Claim Item")
				.setEmoji("📦")
				.setStyle(ButtonStyle.Primary),
		);

		await interaction.reply({ embeds: [embed], components: [row] });
	}

	@Button("craft:claim/:queueId")
	public async onClaimCraft(
		@Context() context: ButtonContext,
		@ComponentParam("queueId") queueId: string,
	): Promise<void> {
		const [interaction] = context;
		const result = await this.craftService.claimCraft(
			interaction.user.id,
			queueId,
		);

		if (!result.ok) {
			if (result.reason === "NOT_OWNER") {
				await interaction.reply({
					content: "Only the User who queued this craft can claim it!",
					flags: MessageFlags.Ephemeral,
				});
				return;
			}
			if (result.reason === "NOT_READY" && result.completesAt) {
				const readyUnix = Math.floor(result.completesAt.getTime() / 1000);
				await interaction.reply({
					content: `⏳ Still crafting! Ready <t:${readyUnix}:R>.`,
					flags: MessageFlags.Ephemeral,
				});
				return;
			}
			await interaction.reply({
				content:
					result.reason === "ALREADY_CLAIMED"
						? "This craft has already been claimed."
						: "Craft queue entry not found.",
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const embed = new EmbedBuilder()
			.setTitle(`✅ Claimed ${result.outputQty}x ${result.outputItemName}`)
			.setDescription(formatXpLine(result))
			.setColor(0x2ecc71);

		const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(`craft:claim:${queueId}`)
				.setLabel("Claimed")
				.setEmoji("✅")
				.setStyle(ButtonStyle.Success)
				.setDisabled(true),
		);

		await interaction.update({ embeds: [embed], components: [disabledRow] });
	}
}
