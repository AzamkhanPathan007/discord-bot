import {
	DefaultLocalizationAdapter,
	GuildResolver,
	NecordLocalizationModule,
} from "@necord/localization";
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_FILTER } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { IntentsBitField } from "discord.js";
import { NecordModule } from "necord";
import { AppService } from "./app.service.js";
import { BasicsModule } from "./commands/basics/basics.module.js";
import { GlobalExceptionFilter } from "./filters/globalException.filter.js";
import { locales } from "./localization/locales/index.js";
import { UserAuditEntity } from "./schemas/userAudit.js";
import { getNodeEnvironment } from "./shared/constant/app.constants.js";
import { databasePath } from "./shared/constant/path.constants.js";
import type { IEnvironmentVariables } from "./shared/interface/environment.interface.js";

@Module({
	imports: [
		ConfigModule.forRoot({ isGlobal: true }),
		NecordModule.forRootAsync({
			inject: [ConfigService],
			useFactory: (configService: ConfigService<IEnvironmentVariables>) => {
				const isNotProduction =
					configService.getOrThrow("NODE_ENV") !==
					getNodeEnvironment().PRODUCTION;
				return {
					token: configService.getOrThrow("DISCORD_TOKEN"),
					intents: [IntentsBitField.Flags.Guilds],
					...(isNotProduction && {
						development: [
							configService.getOrThrow("DISCORD_DEVELOPMENT_GUILD_ID"),
						],
					}),
				};
			},
		}),
		NecordLocalizationModule.forRoot({
			resolvers: GuildResolver,
			adapter: new DefaultLocalizationAdapter({
				fallbackLocale: "en-US",
				locales,
			}),
		}),
		TypeOrmModule.forRoot({
			type: "better-sqlite3",
			database: databasePath,
			entities: [UserAuditEntity],
			synchronize: true,
			extra: {
				journalMode: "WAL",
				synchronous: "NORMAL",
			},
		}),
		BasicsModule,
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
