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
	createCommandGroupDecorator,
	Options,
	type SlashCommandContext,
	Subcommand,
} from "necord";
import type { ItemType } from "../database/kysely.types.js";
import { RedisUnavailableError } from "../redis/redis.service.js";
import {
	MarketBrowseDto,
	MarketListDto,
	MarketListingIdDto,
} from "./market.dto.js";
import { MarketItemAutocompleteInterceptor } from "./market.interceptor.js";
import {
	type BuyListingResult,
	type MarketBrowseResult,
	MarketService,
} from "./market.service.js";

const VALID_ITEM_TYPES = new Set<ItemType>([
	"MATERIAL",
	"TOOL",
	"CONSUMABLE",
	"BLUEPRINT",
]);

function parseItemType(raw: string): ItemType | undefined {
	return VALID_ITEM_TYPES.has(raw as ItemType) ? (raw as ItemType) : undefined;
}

const MarketCommandGroup = createCommandGroupDecorator({
	name: "market",
	description: "Global Player Order Book for buying and selling Items.",
});

const BUY_ERROR_MESSAGES = new Map<string, string>([
	[
		"LOCKED",
		"This Market Listing is currently being purchased — try again in a moment.",
	],
	["NOT_FOUND", "Market Listing not found."],
	["NOT_OPEN", "This Market Listing is no longer open."],
	["EXPIRED", "This Market Listing has expired."],
	[
		"SELF_BUY",
		"You cannot buy your own Market Listing. Use `/market cancel` instead.",
	],
	[
		"INSUFFICIENT_COINS",
		"You do not have enough **Coins** to buy this Market Listing.",
	],
]);

const CREATE_ERROR_MESSAGES = new Map<string, string>([
	["ITEM_NOT_FOUND", "Item not found."],
	[
		"TOO_MANY_LISTINGS",
		"You already have the maximum of 10 OPEN Market Listings.",
	],
	[
		"INSUFFICIENT_ITEMS",
		"You do not have enough of that Item in your inventory.",
	],
	["DAMAGED_TOOL", "Only full-durability Tools can be listed on the Market."],
]);

function buildBrowsePayload(
	result: MarketBrowseResult,
	itemFilter?: string,
	typeFilter?: ItemType,
) {
	const description =
		result.listings.length === 0
			? "*No open Market Listings match your filter.*"
			: result.listings
					.map((l) => {
						const expUnix = Math.floor(l.expiresAt.getTime() / 1000);
						const total = l.qty * l.unitPrice;
						return `**#${l.id}** — ${l.qty}x **${l.itemName}** @ **${l.unitPrice}** Coins/ea (Total: **${total}**) • Ends <t:${expUnix}:R>`;
					})
					.join("\n");

	const embed = new EmbedBuilder()
		.setTitle("⚖️ Embervale Global Market")
		.setDescription(description)
		.setFooter({ text: `Page ${result.page} / ${result.totalPages}` })
		.setColor(0xe67e22);

	const components: ActionRowBuilder<ButtonBuilder>[] = [];
	if (result.listings.length > 0) {
		const buyRow = new ActionRowBuilder<ButtonBuilder>();
		for (const listing of result.listings) {
			buyRow.addComponents(
				new ButtonBuilder()
					.setCustomId(`market:buy:${listing.id}`)
					.setLabel(`Buy #${listing.id}`)
					.setStyle(ButtonStyle.Success),
			);
		}
		components.push(buyRow);
	}

	const typeKey = typeFilter ?? "all";
	const itemKey = itemFilter ?? "all";
	const navRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(
				`market:page:${Math.max(1, result.page - 1)}:${typeKey}:${itemKey}`,
			)
			.setLabel("Prev")
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(result.page <= 1),
		new ButtonBuilder()
			.setCustomId(
				`market:page:${Math.min(result.totalPages, result.page + 1)}:${typeKey}:${itemKey}`,
			)
			.setLabel("Next")
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(result.page >= result.totalPages),
	);
	components.push(navRow);

	return { embeds: [embed], components };
}

function buildTradeReceiptEmbed(
	result: Extract<BuyListingResult, { ok: true }>,
): EmbedBuilder {
	return new EmbedBuilder()
		.setTitle(`🧾 Trade Receipt — Listing #${result.listingId}`)
		.setDescription(
			`Purchased **${result.qty}x ${result.itemName}** for **${result.totalPrice} Coins**.\n*(5% Market Tax Sink: **${result.tax} Coins** • Seller Payout: **${result.sellerPayout} Coins**)*`,
		)
		.setColor(0x2ecc71);
}

@Injectable()
@MarketCommandGroup()
export class MarketCommands {
	public constructor(private readonly marketService: MarketService) {}

	@UseInterceptors(MarketItemAutocompleteInterceptor)
	@Subcommand({
		name: "browse",
		description: "Browse open Market Listings sorted by lowest unit price.",
	})
	public async onBrowse(
		@Context() context: SlashCommandContext,
		@Options() dto: MarketBrowseDto,
	): Promise<void> {
		const [interaction] = context;
		const result = await this.marketService.browseListings({
			itemId: dto.item,
			type: dto.type,
			page: dto.page,
		});
		await interaction.reply(buildBrowsePayload(result, dto.item, dto.type));
	}

	@UseInterceptors(MarketItemAutocompleteInterceptor)
	@Subcommand({
		name: "list",
		description: "List Items from your inventory on the global Market.",
	})
	public async onList(
		@Context() context: SlashCommandContext,
		@Options() dto: MarketListDto,
	): Promise<void> {
		const [interaction] = context;
		const result = await this.marketService.createListing(
			interaction.user.id,
			dto.item,
			dto.quantity,
			dto.unit_price,
		);

		if (!result.ok) {
			await interaction.reply({
				content:
					CREATE_ERROR_MESSAGES.get(result.reason) ??
					"Unable to create listing.",
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const expUnix = Math.floor(result.expiresAt.getTime() / 1000);
		const embed = new EmbedBuilder()
			.setTitle(`📢 Listed #${result.listingId} on Global Market`)
			.setDescription(
				`Escrowed **${result.qty}x ${result.itemName}** at **${result.unitPrice} Coins/ea** (Total: **${result.qty * result.unitPrice} Coins**).\nExpires <t:${expUnix}:R>.`,
			)
			.setColor(0x3498db);

		await interaction.reply({ embeds: [embed] });
	}

	@Subcommand({
		name: "buy",
		description: "Buy an open Market Listing by its ID.",
	})
	public async onBuy(
		@Context() context: SlashCommandContext,
		@Options() dto: MarketListingIdDto,
	): Promise<void> {
		const [interaction] = context;
		await this.handleBuy(interaction, String(dto.listing_id));
	}

	@Subcommand({
		name: "cancel",
		description: "Cancel one of your open Market Listings and reclaim Items.",
	})
	public async onCancel(
		@Context() context: SlashCommandContext,
		@Options() dto: MarketListingIdDto,
	): Promise<void> {
		const [interaction] = context;
		try {
			const result = await this.marketService.cancelListing(
				interaction.user.id,
				String(dto.listing_id),
			);
			if (!result.ok) {
				await interaction.reply({
					content:
						result.reason === "NOT_SELLER"
							? "You can only cancel your own Market Listings."
							: (BUY_ERROR_MESSAGES.get(result.reason) ??
								"Unable to cancel listing."),
					flags: MessageFlags.Ephemeral,
				});
				return;
			}
			await interaction.reply({
				content: `✅ Cancelled Listing **#${result.listingId}** and returned **${result.qty}x ${result.itemName}** to your inventory.`,
				flags: MessageFlags.Ephemeral,
			});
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
	}

	@Button("market:buy/:listingId")
	public async onBuyButton(
		@Context() context: ButtonContext,
		@ComponentParam("listingId") listingId: string,
	): Promise<void> {
		const [interaction] = context;
		await this.handleBuy(interaction, listingId);
	}

	@Button("market:page/:page/:type/:itemId")
	public async onPageButton(
		@Context() context: ButtonContext,
		@ComponentParam("page") pageStr: string,
		@ComponentParam("type") typeStr: string,
		@ComponentParam("itemId") itemStr: string,
	): Promise<void> {
		const [interaction] = context;
		const itemId = itemStr === "all" ? undefined : itemStr;
		const type = typeStr === "all" ? undefined : parseItemType(typeStr);
		const page = Math.max(1, Number(pageStr) || 1);

		const result = await this.marketService.browseListings({
			itemId,
			type,
			page,
		});
		await interaction.update(buildBrowsePayload(result, itemId, type));
	}

	private async handleBuy(
		interaction: {
			user: { id: string };
			reply(options: Record<string, unknown>): Promise<unknown>;
		},
		listingId: string,
	): Promise<void> {
		try {
			const result = await this.marketService.buyListing(
				interaction.user.id,
				listingId,
			);
			if (!result.ok) {
				await interaction.reply({
					content:
						BUY_ERROR_MESSAGES.get(result.reason) ?? "Unable to buy listing.",
					flags: MessageFlags.Ephemeral,
				});
				return;
			}
			await interaction.reply({ embeds: [buildTradeReceiptEmbed(result)] });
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
	}
}
