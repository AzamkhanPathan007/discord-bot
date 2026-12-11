import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { IEnvironmentVariables } from "../../shared/interface/environment.interface.js";
import { KyselyService } from "../kysely.service.js";
import { SEED_ITEMS, SEED_LOOT_ENTRIES, SEED_RECIPES } from "./catalog.data.js";

@Injectable()
export class CatalogSeederService implements OnApplicationBootstrap {
	private readonly logger = new Logger(CatalogSeederService.name);

	public constructor(
		private readonly kysely: KyselyService,
		private readonly configService: ConfigService<IEnvironmentVariables, true>,
	) {}

	public async onApplicationBootstrap(): Promise<void> {
		const nodeEnv = this.configService.get("NODE_ENV", { infer: true });
		if (nodeEnv === "test") {
			return;
		}
		await this.seedAll();
	}

	/** Idempotently upserts static catalog tables without touching user data. */
	public async seedAll(): Promise<void> {
		await this.kysely.transaction(async (trx) => {
			for (const item of SEED_ITEMS) {
				await trx
					.insertInto("items")
					.values(item)
					.onDuplicateKeyUpdate({
						name: item.name,
						type: item.type,
						tier: item.tier,
						max_durability: item.max_durability,
						yield_multiplier: item.yield_multiplier,
						stamina_restore: item.stamina_restore,
						base_value: item.base_value,
					})
					.execute();
			}

			for (const recipe of SEED_RECIPES) {
				await trx
					.insertInto("recipes")
					.values({
						id: recipe.id,
						name: recipe.name,
						profession: recipe.profession,
						required_level: recipe.required_level,
						coin_fee: recipe.coin_fee,
						craft_duration_seconds: recipe.craft_duration_seconds,
						output_item_id: recipe.output_item_id,
						output_qty: recipe.output_qty,
						requires_blueprint_id: recipe.requires_blueprint_id,
					})
					.onDuplicateKeyUpdate({
						name: recipe.name,
						profession: recipe.profession,
						required_level: recipe.required_level,
						coin_fee: recipe.coin_fee,
						craft_duration_seconds: recipe.craft_duration_seconds,
						output_item_id: recipe.output_item_id,
						output_qty: recipe.output_qty,
						requires_blueprint_id: recipe.requires_blueprint_id,
					})
					.execute();

				await trx
					.deleteFrom("recipe_ingredients")
					.where("recipe_id", "=", recipe.id)
					.execute();

				if (recipe.ingredients.length > 0) {
					await trx
						.insertInto("recipe_ingredients")
						.values(
							recipe.ingredients.map((ingredient) => ({
								recipe_id: recipe.id,
								item_id: ingredient.item_id,
								quantity: ingredient.quantity,
							})),
						)
						.execute();
				}
			}

			for (const entry of SEED_LOOT_ENTRIES) {
				await trx
					.insertInto("loot_entries")
					.values(entry)
					.onDuplicateKeyUpdate({
						min_qty: entry.min_qty,
						max_qty: entry.max_qty,
						weight: entry.weight,
					})
					.execute();
			}
		});

		this.logger.log(
			`Catalog seeded: ${SEED_ITEMS.length} items, ${SEED_RECIPES.length} recipes, ${SEED_LOOT_ENTRIES.length} loot entries.`,
		);
	}
}
