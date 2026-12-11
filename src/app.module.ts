import {
	DefaultLocalizationAdapter,
	GuildResolver,
	NecordLocalizationModule,
} from "@necord/localization";
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_FILTER } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { IntentsBitField } from "discord.js";
import { NecordModule } from "necord";
import { AppService } from "./app.service.js";
import { ContractsModule } from "./contracts/contracts.module.js";
import { CraftModule } from "./craft/craft.module.js";
import { DatabaseModule } from "./database/database.module.js";
import { EconomyModule } from "./economy/economy.module.js";
import { GlobalExceptionFilter } from "./filters/globalException.filter.js";
import { GatherModule } from "./gather/gather.module.js";
import { HelpModule } from "./help/help.module.js";
import { InventoryModule } from "./inventory/inventory.module.js";
import { locales } from "./localization/locales/index.js";
import { MarketModule } from "./market/market.module.js";
import { RedisModule } from "./redis/redis.module.js";
import {
	type IEnvironmentVariables,
	validateEnvironment,
} from "./shared/interface/environment.interface.js";

@Module({
	imports: [
		ConfigModule.forRoot({
			isGlobal: true,
			validate: validateEnvironment,
		}),
		ScheduleModule.forRoot(),
		DatabaseModule,
		RedisModule,
		EconomyModule,
		GatherModule,
		CraftModule,
		MarketModule,
		ContractsModule,
		InventoryModule,
		HelpModule,
		NecordModule.forRootAsync({
			inject: [ConfigService],
			useFactory: (
				configService: ConfigService<IEnvironmentVariables, true>,
			) => {
				const devGuildId = configService.get("DISCORD_DEVELOPMENT_GUILD_ID", {
					infer: true,
				});
				const isProduction =
					configService.get("NODE_ENV", { infer: true }) === "production";
				return {
					token: configService.get("DISCORD_TOKEN", { infer: true }),
					intents: [IntentsBitField.Flags.Guilds],
					...(!isProduction && devGuildId && { development: [devGuildId] }),
				};
			},
		}),
		NecordLocalizationModule.forRootAsync({
			useFactory: () => ({
				resolvers: GuildResolver,
				adapter: new DefaultLocalizationAdapter({
					fallbackLocale: "en-US",
					locales,
				}),
			}),
		}),
	],
	providers: [
		{
			provide: APP_FILTER,
			useClass: GlobalExceptionFilter,
		},
		AppService,
	],
})
export class AppModule {}
