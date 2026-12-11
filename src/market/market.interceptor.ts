import { Injectable } from "@nestjs/common";
import type { AutocompleteInteraction } from "discord.js";
import { AutocompleteInterceptor } from "necord";
import { MarketService } from "./market.service.js";

@Injectable()
export class MarketItemAutocompleteInterceptor extends AutocompleteInterceptor {
	public constructor(private readonly marketService: MarketService) {
		super();
	}

	public async transformOptions(
		interaction: AutocompleteInteraction,
	): Promise<void> {
		const focused = interaction.options.getFocused(true);
		if (focused.name !== "item") {
			return;
		}
		const choices = await this.marketService.searchItems(String(focused.value));
		await interaction.respond(choices);
	}
}
