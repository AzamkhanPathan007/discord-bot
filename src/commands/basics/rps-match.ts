import type { TranslationFn } from "@necord/localization";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MessageFlags,
} from "discord.js";
import type { TranslationKey } from "../../localization/locales/index.js";

export type RpsMove = "rock" | "paper" | "scissors";
export type RpsOutcome = "win" | "loss" | "draw";

export interface RpsMatchMember {
	id: string;
	displayName?: string | null;
	username?: string | null;
	displayAvatarURL?: () => string;
}

export interface RpsMatchOptions {
	member: RpsMatchMember;
	t: TranslationFn;
	now?: () => number;
	rng?: () => number;
}

export interface RpsMessagePayload {
	embeds: EmbedBuilder[];
	components: ActionRowBuilder<ButtonBuilder>[];
}

interface MoveDefinition {
	move: RpsMove;
	customId: string;
	emoji: string;
	labelKey: TranslationKey;
	beats: RpsMove;
}

interface EmbedAuthor {
	name: string;
	iconURL?: string;
}

const MOVES: readonly MoveDefinition[] = [
	{
		move: "rock",
		customId: "rockBtn",
		emoji: "🪨",
		labelKey: "components.roll.rock",
		beats: "scissors",
	},
	{
		move: "paper",
		customId: "paperBtn",
		emoji: "📄",
		labelKey: "components.roll.paper",
		beats: "rock",
	},
	{
		move: "scissors",
		customId: "scissorBtn",
		emoji: "✂️",
		labelKey: "components.roll.scissors",
		beats: "paper",
	},
];

const OUTCOME_COLORS: Record<RpsOutcome, number> = {
	win: 0x57f287,
	loss: 0xed4245,
	draw: 0xfee75c,
};

const OUTCOME_TITLE_KEYS: Record<RpsOutcome, TranslationKey> = {
	win: "embeds.roll.outcome.win",
	loss: "embeds.roll.outcome.loss",
	draw: "embeds.roll.outcome.draw",
};

const OUTCOME_BUTTON_STYLES: Record<RpsOutcome, ButtonStyle> = {
	win: ButtonStyle.Success,
	loss: ButtonStyle.Danger,
	draw: ButtonStyle.Primary,
};

const PROMPT_COLOR = 0x5865f2;
const TIMEOUT_COLOR = 0x99aab5;

function buildAuthor(member: RpsMatchMember): EmbedAuthor {
	const name = member.displayName ?? member.username ?? "Discord Member";
	const iconURL =
		typeof member.displayAvatarURL === "function"
			? member.displayAvatarURL()
			: undefined;
	return iconURL ? { name, iconURL } : { name };
}

/**
 * Encapsulates a single-round RPS Match lifecycle and its Discord UI payloads
 * for a Discord Member.
 */
export class RpsMatch {
	public static readonly DURATION_MS = 15000;
	public readonly durationMs = RpsMatch.DURATION_MS;
	private readonly durationSeconds = Math.floor(this.durationMs / 1000);

	private readonly ownerId: string;
	private readonly author: EmbedAuthor;
	private readonly t: TranslationFn;
	private readonly expiresAtUnix: number;
	private readonly rng: () => number;

	public constructor({
		member,
		t,
		now = Date.now,
		rng = Math.random,
	}: RpsMatchOptions) {
		this.ownerId = member.id;
		this.author = buildAuthor(member);
		this.t = t;
		this.expiresAtUnix = Math.floor((now() + this.durationMs) / 1000);
		this.rng = rng;
	}

	/** Returns true if the given Discord Member ID started this RPS Match. */
	public isOwner(memberId: string): boolean {
		return memberId === this.ownerId;
	}

	/** Builds the initial prompt embed and enabled move buttons. */
	public start(): RpsMessagePayload {
		const embed = new EmbedBuilder()
			.setColor(PROMPT_COLOR)
			.setAuthor(this.author)
			.setTitle(this.translate("embeds.roll.title"))
			.setDescription(
				this.translate("embeds.roll.prompt", {
					timestamp: String(this.expiresAtUnix),
				}),
			)
			.setFooter({
				text: this.translate("embeds.roll.promptFooter", {
					seconds: String(this.durationSeconds),
				}),
			});

		return {
			embeds: [embed],
			components: [this.buildActionRow({ disabled: false })],
		};
	}

	/**
	 * Resolves a button selection against a random bot move and returns the
	 * updated outcome payload, or null if the customId is not a valid move.
	 */
	public resolve(customId: string): RpsMessagePayload | null {
		const userEntry = MOVES.find((entry) => entry.customId === customId);
		if (!userEntry) return null;

		const botEntry = MOVES[Math.floor(this.rng() * MOVES.length)];
		const outcome: RpsOutcome =
			userEntry.move === botEntry.move
				? "draw"
				: userEntry.beats === botEntry.move
					? "win"
					: "loss";

		const embed = new EmbedBuilder()
			.setColor(OUTCOME_COLORS[outcome])
			.setAuthor(this.author)
			.setTitle(this.translate(OUTCOME_TITLE_KEYS[outcome]))
			.addFields(
				{
					name: this.translate("embeds.roll.yourMove"),
					value: this.formatMove(userEntry),
					inline: true,
				},
				{
					name: this.translate("embeds.roll.botMove"),
					value: this.formatMove(botEntry),
					inline: true,
				},
			)
			.setFooter({ text: this.translate("embeds.roll.completedFooter") });

		return {
			embeds: [embed],
			components: [
				this.buildActionRow({
					disabled: true,
					selectedMove: userEntry.move,
					outcome,
				}),
			],
		};
	}

	/** Builds the ephemeral warning when another Discord Member clicks a button. */
	public ignore(): { content: string; flags: MessageFlags.Ephemeral } {
		return {
			content: this.translate("commands.roll.notYourMatch"),
			flags: MessageFlags.Ephemeral,
		};
	}

	/** Builds the expired embed and disabled buttons when the timer runs out. */
	public timeout(): RpsMessagePayload {
		const embed = new EmbedBuilder()
			.setColor(TIMEOUT_COLOR)
			.setAuthor(this.author)
			.setTitle(this.translate("embeds.roll.timeoutTitle"))
			.setDescription(
				this.translate("embeds.roll.timeoutDescription", {
					seconds: String(this.durationSeconds),
				}),
			)
			.setFooter({ text: this.translate("embeds.roll.expiredFooter") });

		return {
			embeds: [embed],
			components: [this.buildActionRow({ disabled: true })],
		};
	}

	private translate(
		key: TranslationKey,
		params?: Record<string, string>,
	): string {
		return params ? this.t(key, params) : this.t(key);
	}

	private formatMove(entry: MoveDefinition): string {
		return `${entry.emoji} ${this.translate(entry.labelKey)}`;
	}

	private buildActionRow(options: {
		disabled: boolean;
		selectedMove?: RpsMove;
		outcome?: RpsOutcome;
	}): ActionRowBuilder<ButtonBuilder> {
		const buttons = MOVES.map((entry) => {
			let style = ButtonStyle.Primary;
			if (options.selectedMove) {
				style =
					options.selectedMove === entry.move && options.outcome
						? OUTCOME_BUTTON_STYLES[options.outcome]
						: ButtonStyle.Secondary;
			}

			return new ButtonBuilder()
				.setCustomId(entry.customId)
				.setLabel(this.translate(entry.labelKey))
				.setEmoji(entry.emoji)
				.setStyle(style)
				.setDisabled(options.disabled);
		});

		return new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
	}
}
