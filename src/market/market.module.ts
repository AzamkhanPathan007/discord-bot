import { Module } from "@nestjs/common";
import { MarketCommands } from "./market.commands.js";
import { MarketItemAutocompleteInterceptor } from "./market.interceptor.js";
import { MarketService } from "./market.service.js";

@Module({
	providers: [MarketService, MarketItemAutocompleteInterceptor, MarketCommands],
	exports: [MarketService],
})
export class MarketModule {}
