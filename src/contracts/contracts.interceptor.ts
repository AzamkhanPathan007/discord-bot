import { Injectable } from "@nestjs/common";
import type { AutocompleteInteraction } from "discord.js";
import { AutocompleteInterceptor } from "necord";
import { ContractsService } from "./contracts.service.js";

@Injectable()
export class ContractAutocompleteInterceptor extends AutocompleteInterceptor {
	public constructor(private readonly contractsService: ContractsService) {
		super();
	}

	public async transformOptions(
		interaction: AutocompleteInteraction,
	): Promise<void> {
		const focused = interaction.options.getFocused(true);
		if (focused.name !== "contract_id") {
			return;
		}
		const choices = await this.contractsService.searchActiveContracts(
			String(focused.value),
		);
		await interaction.respond(choices);
	}
}
