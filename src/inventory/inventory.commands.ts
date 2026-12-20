import { Injectable } from "@nestjs/common";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MessageFlags,
	StringSelectMenuBuilder,
} from "discord.js";
import {
	Button,
	type ButtonContext,
	ComponentParam,
	Context,
	Options,
	SelectedStrings,
	SlashCommand,
	type SlashCommandContext,
	StringSelect,
	type StringSelectContext,
} from "necord";
import { CraftService } from "../craft/craft.service.js";
import { WorkshopService } from "../craft/workshop.service.js";
import { MAX_STAMINA } from "../economy/economy-math.js";
import { InventoryDto } from "./inventory.dto.js";
import { InventoryService, MAX_WORKSHOP_TIER } from "./inventory.service.js";

export type InventoryTab = "overview" | "materials" | "tools" | "use" | "queue";

const TAB_LABELS: Array<{ key: InventoryTab; label: string }> = [
	{ key: "overview", label: "Overview" },
	{ key: "materials", label: "Materials" },
	{ key: "tools", label: "Tools" },
	{ key: "use", label: "Use / Learn" },
	{ key: "queue", label: "Queue" },
];

function parseInventoryTab(raw: string): InventoryTab {
	const found = TAB_LABELS.find((t) => t.key === raw);
	return found ? found.key : "overview";
}

function buildTabRow(
	ownerId: string,
	activeTab: InventoryTab,
): ActionRowBuilder<ButtonBuilder> {
	const row = new ActionRowBuilder<ButtonBuilder>();
	for (const tab of TAB_LABELS) {
		row.addComponents(
			new ButtonBuilder()
				.setCustomId(`inv:tab:${ownerId}:${tab.key}:1`)
				.setLabel(tab.label)
				.setStyle(
					tab.key === activeTab ? ButtonStyle.Primary : ButtonStyle.Secondary,
				)
				.setDisabled(tab.key === activeTab),
		);
	}
	return row;
}

@Injectable()
export class InventoryCommands {
	public constructor(
		private readonly inventoryService: InventoryService,
		private readonly craftService: CraftService,
		private readonly workshopService: WorkshopService,
	) {}

	@SlashCommand({
		name: "inventory",
		description:
			"View your Coins, Stamina, Tools, Materials, Workshop, and Crafting Queue.",
	})
	public async onInventory(
		@Context() context: SlashCommandContext,
		@Options() dto: InventoryDto,
	): Promise<void> {
		const [interaction] = context;
		const target = dto.user ?? interaction.user;
		const isOwner = target.id === interaction.user.id;

		const payload = await this.renderTab(
			target.id,
			target.displayName,
			"overview",
			1,
			isOwner,
		);
		await interaction.reply(payload);
	}

	@Button("inv:tab/:ownerId/:tab/:page")
	public async onTabButton(
		@Context() context: ButtonContext,
		@ComponentParam("ownerId") ownerId: string,
		@ComponentParam("tab") tabRaw: string,
		@ComponentParam("page") pageRaw: string,
	): Promise<void> {
		const [interaction] = context;
		if (!(await this.ensureOwner(interaction, ownerId))) {
			return;
		}
		const tab = parseInventoryTab(tabRaw);
		const page = Math.max(1, Number(pageRaw) || 1);

		const payload = await this.renderTab(
			ownerId,
			interaction.user.displayName,
			tab,
			page,
			true,
		);
		await interaction.update(payload);
	}

	@StringSelect("inv:use/:ownerId")
	public async onUseOrLearnSelect(
		@Context() context: StringSelectContext,
		@ComponentParam("ownerId") ownerId: string,
		@SelectedStrings() selected: string[],
	): Promise<void> {
		const [interaction] = context;
		if (!(await this.ensureOwner(interaction, ownerId))) {
			return;
		}
		const itemId = selected[0];
		if (!itemId) {
			return;
		}

		const result = await this.inventoryService.useOrLearnItem(ownerId, itemId);
		if (!result.ok) {
			const msgByReason: Record<typeof result.reason, string> = {
				NOT_FOUND: "Item not found.",
				NOT_OWNED: "You no longer own this Item.",
				NOT_USABLE: "This Item cannot be used or learned here.",
				ALREADY_UNLOCKED: "You have already learned this Blueprint!",
			};
			await interaction.reply({
				content: msgByReason[result.reason],
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const notice =
			result.kind === "BLUEPRINT"
				? `📘 Learned **${result.itemName}**! Its **Recipe** is now unlocked in \`/craft\`.`
				: `🧪 Used **${result.itemName}**! **Stamina**: **${result.stamina}/${MAX_STAMINA}**.`;

		const payload = await this.renderTab(
			ownerId,
			interaction.user.displayName,
			"use",
			1,
			true,
		);
		await interaction.update(payload);
		await interaction.followUp({
			content: notice,
			flags: MessageFlags.Ephemeral,
		});
	}

	@Button("inv:workshop/collect/:ownerId")
	public async onCollectWorkshop(
		@Context() context: ButtonContext,
		@ComponentParam("ownerId") ownerId: string,
	): Promise<void> {
		const [interaction] = context;
		if (!(await this.ensureOwner(interaction, ownerId))) {
			return;
		}

		const collected = await this.workshopService.collectWorkshop(ownerId);
		const payload = await this.renderTab(
			ownerId,
			interaction.user.displayName,
			"overview",
			1,
			true,
		);
		await interaction.update(payload);

		const matText =
			collected.materialsCollected.length > 0
				? ` + ${collected.materialsCollected.map((m) => `${m.quantity}x ${m.name}`).join(", ")}`
				: "";
		await interaction.followUp({
			content:
				collected.coinsCollected > 0 || collected.materialsCollected.length > 0
					? `🏭 Collected **${collected.coinsCollected} Coins**${matText} from your Tier ${collected.workshopTier} **Workshop**!`
					: "🏭 Nothing ready to collect yet — check back after an hour!",
			flags: MessageFlags.Ephemeral,
		});
	}

	@Button("inv:workshop/upgrade/:ownerId")
	public async onUpgradeWorkshop(
		@Context() context: ButtonContext,
		@ComponentParam("ownerId") ownerId: string,
	): Promise<void> {
		const [interaction] = context;
		if (!(await this.ensureOwner(interaction, ownerId))) {
			return;
		}

		const result = await this.inventoryService.upgradeWorkshop(ownerId);
		if (!result.ok) {
			await interaction.reply({
				content:
					result.reason === "MAX_TIER"
						? `Your **Workshop** is already at max Tier ${MAX_WORKSHOP_TIER}!`
						: `Need **${result.needed} Coins** to upgrade your **Workshop**.`,
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const payload = await this.renderTab(
			ownerId,
			interaction.user.displayName,
			"overview",
			1,
			true,
		);
		await interaction.update(payload);
		await interaction.followUp({
			content: `⬆️ Upgraded **Workshop** to **Tier ${result.newTier}** for **${result.coinsSpent} Coins**!`,
			flags: MessageFlags.Ephemeral,
		});
	}

	@Button("inv:craft/claim_all/:ownerId")
	public async onClaimAllReady(
		@Context() context: ButtonContext,
		@ComponentParam("ownerId") ownerId: string,
	): Promise<void> {
		const [interaction] = context;
		if (!(await this.ensureOwner(interaction, ownerId))) {
			return;
		}

		const claimed = await this.craftService.claimAllReady(ownerId);
		const payload = await this.renderTab(
			ownerId,
			interaction.user.displayName,
			"overview",
			1,
			true,
		);
		await interaction.update(payload);

		await interaction.followUp({
			content:
				claimed.length > 0
					? `📦 Claimed **${claimed.length}** finished craft(s): ${claimed.map((c) => `${c.outputQty}x ${c.outputItemName}`).join(", ")}`
					: "No finished crafts are ready to claim yet.",
			flags: MessageFlags.Ephemeral,
		});
	}

	private async ensureOwner(
		interaction: {
			user: { id: string };
			reply(options: {
				content: string;
				flags: MessageFlags.Ephemeral;
			}): Promise<unknown>;
		},
		ownerId: string,
	): Promise<boolean> {
		if (interaction.user.id === ownerId) {
			return true;
		}
		await interaction.reply({
			content: "Only the User who opened this dashboard can interact with it.",
			flags: MessageFlags.Ephemeral,
		});
		return false;
	}

	private async renderTab(
		userId: string,
		displayName: string,
		tab: InventoryTab,
		page: number,
		interactive: boolean,
	) {
		const components: Array<
			| ActionRowBuilder<ButtonBuilder>
			| ActionRowBuilder<StringSelectMenuBuilder>
		> = interactive ? [buildTabRow(userId, tab)] : [];

		if (tab === "overview") {
			const ov = await this.inventoryService.getOverview(userId);
			const nextUnix = ov.nextStaminaAt
				? Math.floor(ov.nextStaminaAt.getTime() / 1000)
				: null;
			const profLines = ov.professions
				.map(
					(p) =>
						`• **${p.profession}**: Lv ${p.level} (${p.xp}/${p.nextLevelXp} XP)`,
				)
				.join("\n");

			const embed = new EmbedBuilder()
				.setTitle(`🎒 ${displayName}'s Embervale Dashboard`)
				.setDescription(
					[
						`**Coins**: **${ov.coins}**`,
						`**Stamina**: **${ov.stamina}/${MAX_STAMINA}**${nextUnix ? ` (next +1 <t:${nextUnix}:R>)` : " *(Full)*"}`,
						`**Workshop**: Tier **${ov.workshopTier}/${MAX_WORKSHOP_TIER}** • Pending: **${ov.pendingWorkshopCoins} Coins**, **${ov.pendingWorkshopMaterials} Materials**`,
						`**Crafting Queue**: **${ov.readyCraftCount}** ready to claim`,
						"",
						"**Professions**",
						profLines,
					].join("\n"),
				)
				.setColor(0xf1c40f);

			if (interactive) {
				const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
					new ButtonBuilder()
						.setCustomId(`inv:workshop/collect:${userId}`)
						.setLabel("Collect Workshop")
						.setEmoji("🏭")
						.setStyle(ButtonStyle.Success)
						.setDisabled(
							ov.pendingWorkshopCoins === 0 &&
								ov.pendingWorkshopMaterials === 0,
						),
					new ButtonBuilder()
						.setCustomId(`inv:workshop/upgrade:${userId}`)
						.setLabel(
							ov.nextUpgradeCost
								? `Upgrade (${ov.nextUpgradeCost} Coins)`
								: "Max Tier",
						)
						.setEmoji("⬆️")
						.setStyle(ButtonStyle.Primary)
						.setDisabled(
							ov.nextUpgradeCost === null || ov.coins < ov.nextUpgradeCost,
						),
					new ButtonBuilder()
						.setCustomId(`inv:craft/claim_all:${userId}`)
						.setLabel(`Claim All Ready (${ov.readyCraftCount})`)
						.setEmoji("📦")
						.setStyle(ButtonStyle.Secondary)
						.setDisabled(ov.readyCraftCount === 0),
				);
				components.push(actionRow);
			}

			return { embeds: [embed], components };
		}

		if (tab === "materials") {
			const mat = await this.inventoryService.getMaterialsPage(userId, page);
			const desc =
				mat.items.length === 0
					? "*No Materials in your inventory yet.*"
					: mat.items
							.map(
								(i) => `• **${i.name}** (Tier ${i.tier}): **${i.quantity}x**`,
							)
							.join("\n");
			const embed = new EmbedBuilder()
				.setTitle(`🧱 ${displayName}'s Materials`)
				.setDescription(desc)
				.setFooter({ text: `Page ${mat.page} / ${mat.totalPages}` })
				.setColor(0x95a5a6);

			if (interactive) {
				components.push(
					new ActionRowBuilder<ButtonBuilder>().addComponents(
						new ButtonBuilder()
							.setCustomId(
								`inv:tab:${userId}:materials:${Math.max(1, mat.page - 1)}`,
							)
							.setLabel("Prev")
							.setStyle(ButtonStyle.Secondary)
							.setDisabled(mat.page <= 1),
						new ButtonBuilder()
							.setCustomId(
								`inv:tab:${userId}:materials:${Math.min(mat.totalPages, mat.page + 1)}`,
							)
							.setLabel("Next")
							.setStyle(ButtonStyle.Secondary)
							.setDisabled(mat.page >= mat.totalPages),
					),
				);
			}
			return { embeds: [embed], components };
		}

		if (tab === "tools") {
			const tools = await this.inventoryService.getTools(userId);
			const desc =
				tools.length === 0
					? "*No Tools owned yet. Craft one with `/craft`!*"
					: tools
							.map(
								(t) =>
									`• **${t.name}** (x${t.quantity}) — Active Durability: **${t.toolDurability}/${t.maxDurability}** • Yield: **${t.yieldMultiplier}x**`,
							)
							.join("\n");
			const embed = new EmbedBuilder()
				.setTitle(`⛏️ ${displayName}'s Tools`)
				.setDescription(desc)
				.setColor(0xe67e22);
			return { embeds: [embed], components };
		}

		if (tab === "use") {
			const usables =
				await this.inventoryService.getUsablesAndBlueprints(userId);
			const desc =
				usables.length === 0
					? "*No Consumables or Blueprints in your inventory.*"
					: usables
							.map((u) =>
								u.type === "BLUEPRINT"
									? `• 📘 **${u.name}** (x${u.quantity})${u.alreadyUnlocked ? " *(Already Learned)*" : " *(Ready to Learn)*"}`
									: `• 🧪 **${u.name}** (x${u.quantity}) — Restores **+${u.staminaRestore} Stamina**`,
							)
							.join("\n");
			const embed = new EmbedBuilder()
				.setTitle(`🧪 ${displayName}'s Consumables & Blueprints`)
				.setDescription(desc)
				.setColor(0x9b59b6);

			const selectable = usables.filter((u) => !u.alreadyUnlocked).slice(0, 25);
			if (interactive && selectable.length > 0) {
				components.push(
					new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
						new StringSelectMenuBuilder()
							.setCustomId(`inv:use:${userId}`)
							.setPlaceholder("Select a Consumable or Blueprint to use/learn")
							.addOptions(
								selectable.map((u) => ({
									label: u.name,
									value: u.id,
									description:
										u.type === "BLUEPRINT"
											? "Learn Blueprint permanently"
											: `Restore +${u.staminaRestore} Stamina`,
								})),
							),
					),
				);
			}
			return { embeds: [embed], components };
		}

		const queue = await this.inventoryService.getCraftingQueue(userId);
		const desc =
			queue.length === 0
				? "*Your Crafting Queue is empty.*"
				: queue
						.map((q) => {
							const unix = Math.floor(q.completesAt.getTime() / 1000);
							return `• **#${q.id}** — ${q.outputQty}x **${q.outputItemName}** (${q.isReady ? "✅ **Ready!**" : `Ready <t:${unix}:R>`})`;
						})
						.join("\n");
		const embed = new EmbedBuilder()
			.setTitle(`⏳ ${displayName}'s Crafting Queue`)
			.setDescription(desc)
			.setColor(0x3498db);

		if (interactive && queue.some((q) => q.isReady)) {
			components.push(
				new ActionRowBuilder<ButtonBuilder>().addComponents(
					new ButtonBuilder()
						.setCustomId(`inv:craft/claim_all:${userId}`)
						.setLabel("Claim All Ready")
						.setEmoji("📦")
						.setStyle(ButtonStyle.Success),
				),
			);
		}
		return { embeds: [embed], components };
	}
}
