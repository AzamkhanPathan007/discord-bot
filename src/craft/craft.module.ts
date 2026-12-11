import { Module } from "@nestjs/common";
import { CraftCommands } from "./craft.commands.js";
import { CraftRecipeAutocompleteInterceptor } from "./craft.interceptor.js";
import { CraftService } from "./craft.service.js";

@Module({
	providers: [CraftService, CraftRecipeAutocompleteInterceptor, CraftCommands],
	exports: [CraftService],
})
export class CraftModule {}
