import { Injectable } from "@nestjs/common";
import {
	ActionRowBuilder,
	EmbedBuilder,
	MessageFlags,
	StringSelectMenuBuilder,
} from "discord.js";
import {
	Context,
	Options,
	SelectedStrings,
	SlashCommand,
	type SlashCommandContext,
	StringSelect,
	type StringSelectContext,
} from "necord";
import {
	HELP_TOPICS,
	HELP_TOPICS_BY_KEY,
	type HelpTopicKey,
} from "./help.data.js";
import { HelpDto } from "./help.dto.js";

function parseHelpTopic(raw: string | undefined): HelpTopicKey {
	if (raw && HELP_TOPICS_BY_KEY.has(raw as HelpTopicKey)) {
		return raw as HelpTopicKey;
	}
	return "overview";
}

function buildHelpPayload(topicKey: HelpTopicKey) {
	const page = HELP_TOPICS_BY_KEY.get(topicKey) ?? HELP_TOPICS[0];

	const embed = new EmbedBuilder()
		.setTitle(page.title)
		.setDescription(page.description)
		.addFields([...page.fields])
		.setColor(page.color)
		.setFooter({ text: "Use the menu below to switch guide sections" });

	const selectRow =
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId("help:topic")
				.setPlaceholder("Jump to another guide section...")
				.addOptions(
					HELP_TOPICS.map((topic) => ({
						label: topic.label,
						value: topic.key,
						description: topic.shortDescription,
						emoji: topic.emoji,
						default: topic.key === page.key,
					})),
				),
		);

	return {
		embeds: [embed],
		components: [selectRow],
	};
}

@Injectable()
export class HelpCommands {
	@SlashCommand({
		name: "help",
		description:
			"View the complete Embervale player guide and command reference.",
	})
	public async onHelp(
		@Context() context: SlashCommandContext,
		@Options() dto: HelpDto,
	): Promise<void> {
		const [interaction] = context;
		const topic = parseHelpTopic(dto.topic);

		await interaction.reply({
			...buildHelpPayload(topic),
			flags: MessageFlags.Ephemeral,
		});
	}

	@StringSelect("help:topic")
	public async onSelectTopic(
		@Context() context: StringSelectContext,
		@SelectedStrings() selected: string[],
	): Promise<void> {
		const [interaction] = context;
		const topic = parseHelpTopic(selected[0]);

		await interaction.update(buildHelpPayload(topic));
	}
}
