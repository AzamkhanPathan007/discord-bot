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
import { MAX_STAMINA } from "../economy/economy-math.js";
import { RedisUnavailableError } from "../redis/redis.service.js";
import { GatherDto } from "./gather.dto.js";
import {
	COOP_STAMINA_COST,
	EXPEDITION_MAX_MEMBERS,
	type GatherLootResult,
	GatherService,
	SOLO_STAMINA_COST,
} from "./gather.service.js";

export const VEIN_BOARD_SIZE = 9;
export const VEIN_BOARD_TIMEOUT_MS = 10_000;
export const EXPEDITION_LOBBY_TIMEOUT_MS = 20_000;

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

function buildCoopLobbyRow(disabled: boolean): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId("gather:coop:join")
			.setLabel("Join Expedition")
			.setEmoji("🧭")
			.setStyle(ButtonStyle.Primary)
			.setDisabled(disabled),
	);
}

function buildResultEmbed(
	profession: GatheringProfession,
	loot: GatherLootResult,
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
		const staminaCost = mode === "COOP" ? COOP_STAMINA_COST : SOLO_STAMINA_COST;

		let prep: Awaited<ReturnType<GatherService["prepareGather"]>>;
		try {
			prep = await this.gatherService.prepareGather(
				interaction.user.id,
				staminaCost,
			);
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
					: `⚡ Not enough **Stamina** (${prep.stamina}/${MAX_STAMINA}). This mode costs **${staminaCost} Stamina**.`;
			await interaction.reply({
				content: message,
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		if (mode === "COOP") {
			await this.runCoopExpedition(interaction, dto.profession);
			return;
		}

		await this.runSoloVeinBoard(
			interaction,
			dto.profession,
			prep.staminaRemaining,
		);
	}

	private async runSoloVeinBoard(
		interaction: SlashCommandContext[0],
		profession: GatheringProfession,
		staminaRemaining: number,
	): Promise<void> {
		const glowingIndex = Math.floor(Math.random() * VEIN_BOARD_SIZE);
		const deadlineTs = Math.floor((Date.now() + VEIN_BOARD_TIMEOUT_MS) / 1000);

		const promptEmbed = new EmbedBuilder()
			.setTitle(
				profession === "MINING"
					? "⛏️ Solo Mining Vein Board"
					: "🌿 Solo Foraging Grove Board",
			)
			.setDescription(
				`Strike the **✨ glowing node** for **2x yield** before <t:${deadlineTs}:R>!\nRemaining Stamina: **${staminaRemaining}/${MAX_STAMINA}**`,
			)
			.setColor(0xf1c40f);

		const replyResponse = await interaction.reply({
			embeds: [promptEmbed],
			components: buildVeinBoardRows(profession, glowingIndex, false),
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
					profession,
					outcome === "hit",
				);
				const payload = {
					embeds: [buildResultEmbed(profession, loot, outcome)],
					components: buildVeinBoardRows(profession, glowingIndex, true),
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
			const clickedIndex = Number(btnInteraction.customId.split(":")[2]);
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

	private async runCoopExpedition(
		interaction: SlashCommandContext[0],
		profession: GatheringProfession,
	): Promise<void> {
		const deadlineTs = Math.floor(
			(Date.now() + EXPEDITION_LOBBY_TIMEOUT_MS) / 1000,
		);
		const lobbyEmbed = new EmbedBuilder()
			.setTitle(
				`🧭 Co-Op ${profession} Expedition Lobby (1/${EXPEDITION_MAX_MEMBERS})`,
			)
			.setDescription(
				`Host: <@${interaction.user.id}>\nClick **Join Expedition** within <t:${deadlineTs}:R> (**${COOP_STAMINA_COST} Stamina**).\n• **+25% yield** per extra party member\n• **2+ Users** unlock **Rare Blueprint Drops**!`,
			)
			.setColor(0x3498db);

		const replyResponse = await interaction.reply({
			embeds: [lobbyEmbed],
			components: [buildCoopLobbyRow(false)],
			withResponse: true,
		});

		const message = replyResponse.resource?.message;
		if (!message) {
			return;
		}

		try {
			await this.gatherService.createExpeditionLobby(
				message.id,
				interaction.user.id,
			);
		} catch (error) {
			if (error instanceof RedisUnavailableError) {
				await message.edit({
					content:
						"Embervale's fast state service is temporarily unavailable. Expedition cancelled.",
					embeds: [],
					components: [buildCoopLobbyRow(true)],
				});
				return;
			}
			throw error;
		}

		const collector = message.createMessageComponentCollector({
			componentType: ComponentType.Button,
			time: EXPEDITION_LOBBY_TIMEOUT_MS,
		});

		collector.on("collect", async (btnInteraction: ButtonInteraction) => {
			try {
				const joinResult = await this.gatherService.joinExpeditionLobby(
					message.id,
					btnInteraction.user.id,
				);
				if (!joinResult.ok) {
					const errorByReason: Record<
						Extract<
							Awaited<ReturnType<GatherService["joinExpeditionLobby"]>>,
							{ ok: false }
						>["reason"],
						string
					> = {
						ALREADY_JOINED: "You are already in this Expedition!",
						FULL: `This Expedition lobby is full (${EXPEDITION_MAX_MEMBERS}/${EXPEDITION_MAX_MEMBERS})!`,
						EXPIRED: "This Expedition lobby has closed.",
						COOLDOWN: "⏳ You are on gather cooldown!",
						LOW_STAMINA: `⚡ You need **${COOP_STAMINA_COST} Stamina** to join an Expedition.`,
					};
					await btnInteraction.reply({
						content: errorByReason[joinResult.reason],
						flags: MessageFlags.Ephemeral,
					});
					return;
				}

				await btnInteraction.reply({
					content: `✅ Joined the Expedition! (**${joinResult.memberCount}/${EXPEDITION_MAX_MEMBERS}**)`,
					flags: MessageFlags.Ephemeral,
				});
			} catch (error) {
				if (error instanceof RedisUnavailableError) {
					await btnInteraction.reply({
						content:
							"Embervale's fast state service is temporarily unavailable.",
						flags: MessageFlags.Ephemeral,
					});
					return;
				}
				this.logger.error("Error handling Expedition join", error);
			}
		});

		collector.on("end", async () => {
			try {
				const resolution = await this.gatherService.resolveExpedition(
					message.id,
					profession,
					interaction.user.id,
				);
				const lines = resolution.results.map(
					(r) =>
						`• <@${r.userId}>: +**${r.quantity}x ${r.itemName}** (+${r.xpGained} XP)`,
				);
				const resultEmbed = new EmbedBuilder()
					.setTitle(
						`🧭 ${profession} Expedition Complete (${resolution.partySize} User${resolution.partySize > 1 ? "s" : ""} • ${resolution.partyMultiplier}x)`,
					)
					.setDescription(
						`${resolution.rareTableUnlocked ? "✨ **Rare Co-Op Drop Table Unlocked!**\n" : "*Solo fallback (1.0x normal drops)*\n"}${lines.join("\n")}`,
					)
					.setColor(resolution.rareTableUnlocked ? 0x2ecc71 : 0x95a5a6);

				await message.edit({
					embeds: [resultEmbed],
					components: [buildCoopLobbyRow(true)],
				});
			} catch (error) {
				this.logger.error("Failed to resolve Expedition", error);
			}
		});
	}
}
