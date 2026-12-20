import { Injectable, UseInterceptors } from "@nestjs/common";
import { EmbedBuilder, MessageFlags } from "discord.js";
import {
	Context,
	createCommandGroupDecorator,
	Options,
	type SlashCommandContext,
	Subcommand,
} from "necord";
import { ContractContributeDto } from "./contracts.dto.js";
import { ContractAutocompleteInterceptor } from "./contracts.interceptor.js";
import { ContractsService } from "./contracts.service.js";
import { BLUEPRINT_SHARE_THRESHOLD } from "./contracts-math.js";

const ContractsCommandGroup = createCommandGroupDecorator({
	name: "contracts",
	description: "Global Co-Op Contracts and community milestone payouts.",
});

const CONTRIBUTE_ERROR_MESSAGES = new Map<string, string>([
	["NOT_FOUND", "Co-Op Contract not found."],
	["NOT_ACTIVE", "This Co-Op Contract is no longer active."],
	["EXPIRED", "This Co-Op Contract has expired."],
	[
		"INSUFFICIENT_ITEMS",
		"You do not have enough of that Material to contribute.",
	],
]);

@Injectable()
@ContractsCommandGroup()
export class ContractsCommands {
	public constructor(private readonly contractsService: ContractsService) {}

	@Subcommand({
		name: "view",
		description: "View active global Co-Op Contracts and unclaimed rewards.",
	})
	public async onView(@Context() context: SlashCommandContext): Promise<void> {
		const [interaction] = context;
		const result = await this.contractsService.viewContracts(
			interaction.user.id,
		);

		const description =
			result.activeContracts.length === 0
				? "*No active Co-Op Contracts right now. Check back shortly!*"
				: result.activeContracts
						.map((contract) => {
							const pct = Math.min(
								100,
								Math.floor((contract.currentQty / contract.targetQty) * 100),
							);
							const endsUnix = Math.floor(contract.endsAt.getTime() / 1000);
							const bpText = contract.rewardBlueprintName
								? ` + **${contract.rewardBlueprintName}** (>=${Math.round(BLUEPRINT_SHARE_THRESHOLD * 100)}% or Top 3)`
								: "";
							return `**#${contract.id} — ${contract.title}**\nProgress: **${contract.currentQty}/${contract.targetQty}** (${pct}%) • Target: **${contract.targetItemName}**\nPool: **${contract.rewardCoinPool} Coins**${bpText}\nEnds <t:${endsUnix}:R>`;
						})
						.join("\n\n");

		const embed = new EmbedBuilder()
			.setTitle("📜 Global Co-Op Contracts")
			.setDescription(description)
			.setColor(0x9b59b6);

		if (result.unclaimedCount > 0) {
			embed.setFooter({
				text: `You have ${result.unclaimedCount} completed contract(s) ready to /contracts claim!`,
			});
		}

		await interaction.reply({ embeds: [embed] });
	}

	@UseInterceptors(ContractAutocompleteInterceptor)
	@Subcommand({
		name: "contribute",
		description: "Donate Materials toward an active global Co-Op Contract.",
	})
	public async onContribute(
		@Context() context: SlashCommandContext,
		@Options() dto: ContractContributeDto,
	): Promise<void> {
		const [interaction] = context;
		const result = await this.contractsService.contribute(
			interaction.user.id,
			dto.contract_id,
			dto.quantity,
		);

		if (!result.ok) {
			await interaction.reply({
				content:
					CONTRIBUTE_ERROR_MESSAGES.get(result.reason) ??
					"Unable to contribute to that Co-Op Contract.",
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const embed = new EmbedBuilder()
			.setTitle(
				`🤝 Contributed ${result.acceptedQty}x to ${result.contractTitle}`,
			)
			.setDescription(
				`Progress: **${result.currentQty}/${result.targetQty}**${result.completedNow ? "\n🎉 **Milestone Reached (100%)! Use `/contracts claim` to collect your rewards!**" : ""}`,
			)
			.setColor(result.completedNow ? 0x2ecc71 : 0x3498db);

		await interaction.reply({ embeds: [embed] });
	}

	@Subcommand({
		name: "claim",
		description:
			"Claim proportional Coins and Blueprints from completed Co-Op Contracts.",
	})
	public async onClaim(@Context() context: SlashCommandContext): Promise<void> {
		const [interaction] = context;
		const claimed = await this.contractsService.claimAllRewards(
			interaction.user.id,
		);

		if (claimed.length === 0) {
			await interaction.reply({
				content:
					"You have no unclaimed rewards from completed Co-Op Contracts.",
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const lines = claimed.map(
			(c) =>
				`• **${c.title}**: +**${c.coins} Coins**${c.blueprintName ? ` + **${c.blueprintName}**` : ""}`,
		);
		const embed = new EmbedBuilder()
			.setTitle("🏆 Co-Op Contract Rewards Claimed")
			.setDescription(lines.join("\n"))
			.setColor(0x2ecc71);

		await interaction.reply({ embeds: [embed] });
	}
}
