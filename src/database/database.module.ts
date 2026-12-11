import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import type { IEnvironmentVariables } from "../shared/interface/environment.interface.js";
import { ContractContributionEntity } from "./entities/contract-contribution.entity.js";
import { CoopContractEntity } from "./entities/coop-contract.entity.js";
import { CraftingQueueEntity } from "./entities/crafting-queue.entity.js";
import { ItemEntity } from "./entities/item.entity.js";
import { LootEntryEntity } from "./entities/loot-entry.entity.js";
import { MarketListingEntity } from "./entities/market-listing.entity.js";
import { RecipeEntity } from "./entities/recipe.entity.js";
import { RecipeIngredientEntity } from "./entities/recipe-ingredient.entity.js";
import { UserEntity } from "./entities/user.entity.js";
import { UserInventoryEntity } from "./entities/user-inventory.entity.js";
import { UserProfessionEntity } from "./entities/user-profession.entity.js";
import { UserUnlockedBlueprintEntity } from "./entities/user-unlocked-blueprint.entity.js";
import { WorkshopEntity } from "./entities/workshop.entity.js";
import { KyselyService } from "./kysely.service.js";
import { CatalogSeederService } from "./seed/catalog.seeder.js";

const ENTITIES = [
	ItemEntity,
	UserEntity,
	UserProfessionEntity,
	UserInventoryEntity,
	UserUnlockedBlueprintEntity,
	RecipeEntity,
	RecipeIngredientEntity,
	LootEntryEntity,
	CraftingQueueEntity,
	WorkshopEntity,
	MarketListingEntity,
	CoopContractEntity,
	ContractContributionEntity,
];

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
		TypeOrmModule.forFeature(ENTITIES),
	],
	providers: [KyselyService, CatalogSeederService],
	exports: [TypeOrmModule, KyselyService, CatalogSeederService],
})
export class DatabaseModule {}
