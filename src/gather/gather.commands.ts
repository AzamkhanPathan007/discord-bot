import { Injectable, Logger } from "@nestjs/common";
import {
	ActionRowBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	ComponentType,
	EmbedBuilder,
	MessageFlags,
} from "discord.js";
import {
	Context,
	Options,
	SlashCommand,
	type SlashCommandContext,
} from "necord";
import type { GatheringProfession } from "../database/kysely.types.js";
import { RedisUnavailableError } from "../redis/redis.service.js";
import { GatherDto } from "./gather.dto.js";
import { GatherService, type SoloGatherLootResult } from "./gather.service.js";

export const VEIN_BOARD_SIZE = 9;
export const VEIN_BOARD_TIMEOUT_MS = 10_000;

type VeinOutcome = "hit" | "miss" | "timeout";

export function buildVeinBoardRows(
	profession: GatheringProfession,
	glowingIndex: number,
	disabled: boolean,
): ActionRowBuilder<ButtonBuilder>[] {
	const dullEmoji = profession === "MINING" ? "🪨" : "🌿";
	const rows: ActionRowBuilder<ButtonBuilder>[] = [];

	for (let rowIdx = 0; rowIdx < 3; rowIdx++) {
		const row = new ActionRowBuilder<ButtonBuilder>();
		for (let colIdx = 0; colIdx < 3; colIdx++) {
			const idx = rowIdx * 3 + colIdx;
			const isGlowing = idx === glowingIndex;
			row.addComponents(
				new ButtonBuilder()
					.setCustomId(`gather:vein:${idx}`)
					.setEmoji(isGlowing ? "✨" : dullEmoji)
					.setStyle(isGlowing ? ButtonStyle.Success : ButtonStyle.Secondary)
					.setDisabled(disabled),
			);
		}
		rows.push(row);
	}

	return rows;
}

function buildResultEmbed(
	profession: GatheringProfession,
	loot: SoloGatherLootResult,
	outcome: VeinOutcome,
): EmbedBuilder {
	const titleByOutcome: Record<VeinOutcome, string> = {
		hit: `✨ Glowing ${profession === "MINING" ? "Vein" : "Grove"} Struck! (2x Yield)`,
		miss: "🪨 Standard Node Gathered (1x Yield)",
		timeout: "⏱️ Vein Board Timed Out (1x Yield)",
	};

	const lines = [
		`**Loot**: +${loot.quantity}x **${loot.itemName}**`,
		`**XP**: +${loot.xpGained} ${profession} XP${loot.newLevel > loot.previousLevel ? ` 🎉 **Level Up! Lv ${loot.newLevel}**` : ""}`,
	];

	if (loot.toolName) {
		lines.push(
			`**Tool**: ${loot.toolName}${loot.toolBroke ? " *(durability depleted!)*" : ""}`,
		);
	}

	return new EmbedBuilder()
		.setTitle(titleByOutcome[outcome])
		.setDescription(lines.join("\n"))
		.setColor(outcome === "hit" ? 0x2ecc71 : 0x95a5a6);
}

@Injectable()
export class GatherCommands {
	private readonly logger = new Logger(GatherCommands.name);

	public constructor(private readonly gatherService: GatherService) {}

	@SlashCommand({
		name: "gather",
		description: "Gather Materials via a Solo Vein Board or Co-Op Expedition.",
	})
	public async onGather(
		@Context() context: SlashCommandContext,
		@Options() dto: GatherDto,
	): Promise<void> {
		const [interaction] = context;
		const mode = dto.mode ?? "SOLO";

		if (mode === "COOP") {
			await interaction.reply({
				content: "Co-Op Expeditions are coming soon! Try Solo mode for now.",
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		let prep: Awaited<ReturnType<GatherService["prepareSoloGather"]>>;
		try {
			prep = await this.gatherService.prepareSoloGather(interaction.user.id);
		} catch (error) {
			if (error instanceof RedisUnavailableError) {
				await interaction.reply({
					content:
						"Embervale's fast state service is temporarily unavailable. Please try again in a moment.",
					flags: MessageFlags.Ephemeral,
				});
				return;
			}
			throw error;
		}

		if (!prep.ok) {
			const message =
				prep.reason === "COOLDOWN"
					? `⏳ You are on gather cooldown! Try again in **${prep.remainingSeconds}s**.`
					: `⚡ Not enough **Stamina** (${prep.stamina}/100). Solo gathering costs **10 Stamina**.`;
			await interaction.reply({
				content: message,
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const glowingIndex = Math.floor(Math.random() * VEIN_BOARD_SIZE);
		const deadlineTs = Math.floor((Date.now() + VEIN_BOARD_TIMEOUT_MS) / 1000);

		const promptEmbed = new EmbedBuilder()
			.setTitle(
				dto.profession === "MINING"
					? "⛏️ Solo Mining Vein Board"
					: "🌿 Solo Foraging Grove Board",
			)
			.setDescription(
				`Strike the **✨ glowing node** for **2x yield** before <t:${deadlineTs}:R>!\nRemaining Stamina: **${prep.staminaRemaining}/100**`,
			)
			.setColor(0xf1c40f);

		const replyResponse = await interaction.reply({
			embeds: [promptEmbed],
			components: buildVeinBoardRows(dto.profession, glowingIndex, false),
			withResponse: true,
		});

		const message = replyResponse.resource?.message;
		if (!message) {
			return;
		}

		const collector = message.createMessageComponentCollector({
			componentType: ComponentType.Button,
			time: VEIN_BOARD_TIMEOUT_MS,
			max: 1,
			filter: (btnInteraction: ButtonInteraction) => {
				if (btnInteraction.user.id !== interaction.user.id) {
					void btnInteraction.reply({
						content: "Only the User who started this Vein Board can click!",
						flags: MessageFlags.Ephemeral,
					});
					return false;
				}
				return true;
			},
		});

		const resolveOutcome = async (
			outcome: VeinOutcome,
			btnInteraction?: ButtonInteraction,
		): Promise<void> => {
			try {
				const loot = await this.gatherService.commitSoloGatherLoot(
					interaction.user.id,
					dto.profession,
					outcome === "hit",
				);
				const payload = {
					embeds: [buildResultEmbed(dto.profession, loot, outcome)],
					components: buildVeinBoardRows(dto.profession, glowingIndex, true),
				};
				if (btnInteraction) {
					await btnInteraction.update(payload);
				} else {
					await message.edit(payload);
				}
			} catch (error) {
				this.logger.error("Failed to resolve Vein Board outcome", error);
			}
		};

		collector.on("collect", (btnInteraction: ButtonInteraction) => {
			const rawIndex = btnInteraction.customId.split(":")[2];
			const clickedIndex = Number(rawIndex);
			const outcome: VeinOutcome =
				Number.isInteger(clickedIndex) && clickedIndex === glowingIndex
					? "hit"
					: "miss";
			void resolveOutcome(outcome, btnInteraction);
		});

		collector.on("end", (_collected, reason) => {
			if (reason === "limit") {
				return;
			}
			void resolveOutcome("timeout");
		});
	}
}
