import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import type { IEnvironmentVariables } from "../shared/interface/environment.interface.js";
import { KyselyService } from "./kysely.service.js";
import { CatalogSeederService } from "./seed/catalog.seeder.js";

@Global()
@Module({
	imports: [
		TypeOrmModule.forRootAsync({
			inject: [ConfigService],
			useFactory: (
				configService: ConfigService<IEnvironmentVariables, true>,
			) => ({
				type: "mysql",
				host: configService.get("MYSQL_HOST", { infer: true }),
				port: configService.get("MYSQL_PORT", { infer: true }),
				username: configService.get("MYSQL_USER", { infer: true }),
				password: configService.get("MYSQL_PASSWORD", { infer: true }),
				database: configService.get("MYSQL_DATABASE", { infer: true }),
				charset: "utf8mb4",
				autoLoadEntities: true,
				synchronize: false,
			}),
		}),
	],
	providers: [KyselyService, CatalogSeederService],
	exports: [TypeOrmModule, KyselyService, CatalogSeederService],
})
export class DatabaseModule {}
