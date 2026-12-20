import { Module } from "@nestjs/common";
import { CraftCommands } from "./craft.commands.js";
import { CraftRecipeAutocompleteInterceptor } from "./craft.interceptor.js";
import { CraftService } from "./craft.service.js";
import { WorkshopService } from "./workshop.service.js";

@Module({
	providers: [
		CraftService,
		WorkshopService,
		CraftRecipeAutocompleteInterceptor,
		CraftCommands,
	],
	exports: [CraftService, WorkshopService],
})
export class CraftModule {}
