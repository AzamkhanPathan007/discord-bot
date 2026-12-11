import { Module } from "@nestjs/common";
import { ContractsCommands } from "./contracts.commands.js";
import { ContractAutocompleteInterceptor } from "./contracts.interceptor.js";
import { ContractsService } from "./contracts.service.js";

@Module({
	providers: [
		ContractsService,
		ContractAutocompleteInterceptor,
		ContractsCommands,
	],
	exports: [ContractsService],
})
export class ContractsModule {}
