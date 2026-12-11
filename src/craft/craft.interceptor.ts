import { Injectable } from "@nestjs/common";
import type { AutocompleteInteraction } from "discord.js";
import { AutocompleteInterceptor } from "necord";
import { CraftService } from "./craft.service.js";

@Injectable()
export class CraftRecipeAutocompleteInterceptor extends AutocompleteInterceptor {
	public constructor(private readonly craftService: CraftService) {
		super();
	}

	public async transformOptions(
		interaction: AutocompleteInteraction,
	): Promise<void> {
		const focused = interaction.options.getFocused(true);
		if (focused.name !== "recipe") {
			return;
		}
		const choices = await this.craftService.searchRecipes(
			String(focused.value),
		);
		await interaction.respond(choices);
	}
}
