import type { MigrationInterface, QueryRunner } from "typeorm";

export class InitEmbervaleSchema1765000000000 implements MigrationInterface {
	public name = "InitEmbervaleSchema1765000000000";

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE items (
				id VARCHAR(64) NOT NULL,
				name VARCHAR(100) NOT NULL,
				type ENUM('MATERIAL', 'TOOL', 'CONSUMABLE', 'BLUEPRINT') NOT NULL,
				tier TINYINT UNSIGNED NOT NULL,
				max_durability INT UNSIGNED NULL,
				yield_multiplier DECIMAL(4, 2) NOT NULL DEFAULT 1.00,
				stamina_restore SMALLINT UNSIGNED NOT NULL DEFAULT 0,
				base_value BIGINT UNSIGNED NOT NULL DEFAULT 0,
				PRIMARY KEY (id)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE users (
				discord_user_id VARCHAR(24) NOT NULL,
				global_coins BIGINT UNSIGNED NOT NULL DEFAULT 100,
				stamina SMALLINT UNSIGNED NOT NULL DEFAULT 100,
				stamina_updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
				created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
				updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
				PRIMARY KEY (discord_user_id)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE user_professions (
				user_id VARCHAR(24) NOT NULL,
				profession ENUM('MINING', 'FORAGING', 'SMITHING', 'ARTIFICING') NOT NULL,
				level TINYINT UNSIGNED NOT NULL DEFAULT 1,
				xp BIGINT UNSIGNED NOT NULL DEFAULT 0,
				PRIMARY KEY (user_id, profession),
				CONSTRAINT fk_user_professions_user FOREIGN KEY (user_id) REFERENCES users (discord_user_id) ON DELETE CASCADE
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE user_inventory (
				user_id VARCHAR(24) NOT NULL,
				item_id VARCHAR(64) NOT NULL,
				quantity INT UNSIGNED NOT NULL DEFAULT 0,
				tool_durability INT UNSIGNED NULL,
				PRIMARY KEY (user_id, item_id),
				CONSTRAINT fk_user_inventory_user FOREIGN KEY (user_id) REFERENCES users (discord_user_id) ON DELETE CASCADE,
				CONSTRAINT fk_user_inventory_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE RESTRICT
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE user_unlocked_blueprints (
				user_id VARCHAR(24) NOT NULL,
				blueprint_item_id VARCHAR(64) NOT NULL,
				unlocked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
				PRIMARY KEY (user_id, blueprint_item_id),
				CONSTRAINT fk_user_blueprints_user FOREIGN KEY (user_id) REFERENCES users (discord_user_id) ON DELETE CASCADE,
				CONSTRAINT fk_user_blueprints_item FOREIGN KEY (blueprint_item_id) REFERENCES items (id) ON DELETE RESTRICT
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE recipes (
				id VARCHAR(64) NOT NULL,
				name VARCHAR(100) NOT NULL,
				profession ENUM('SMITHING', 'ARTIFICING') NOT NULL,
				required_level TINYINT UNSIGNED NOT NULL DEFAULT 1,
				coin_fee BIGINT UNSIGNED NOT NULL DEFAULT 0,
				craft_duration_seconds INT UNSIGNED NOT NULL DEFAULT 0,
				output_item_id VARCHAR(64) NOT NULL,
				output_qty INT UNSIGNED NOT NULL DEFAULT 1,
				requires_blueprint_id VARCHAR(64) NULL,
				PRIMARY KEY (id),
				CONSTRAINT fk_recipes_output_item FOREIGN KEY (output_item_id) REFERENCES items (id) ON DELETE RESTRICT,
				CONSTRAINT fk_recipes_blueprint FOREIGN KEY (requires_blueprint_id) REFERENCES items (id) ON DELETE RESTRICT
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE recipe_ingredients (
				recipe_id VARCHAR(64) NOT NULL,
				item_id VARCHAR(64) NOT NULL,
				quantity INT UNSIGNED NOT NULL,
				PRIMARY KEY (recipe_id, item_id),
				CONSTRAINT fk_recipe_ingredients_recipe FOREIGN KEY (recipe_id) REFERENCES recipes (id) ON DELETE CASCADE,
				CONSTRAINT fk_recipe_ingredients_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE RESTRICT
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE loot_entries (
				id INT UNSIGNED NOT NULL AUTO_INCREMENT,
				profession ENUM('MINING', 'FORAGING') NOT NULL,
				min_level TINYINT UNSIGNED NOT NULL DEFAULT 1,
				mode ENUM('SOLO', 'COOP') NOT NULL,
				item_id VARCHAR(64) NOT NULL,
				min_qty INT UNSIGNED NOT NULL,
				max_qty INT UNSIGNED NOT NULL,
				weight INT UNSIGNED NOT NULL,
				PRIMARY KEY (id),
				UNIQUE KEY uq_loot_entries_spec (profession, min_level, mode, item_id),
				CONSTRAINT fk_loot_entries_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE RESTRICT
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE crafting_queue (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				user_id VARCHAR(24) NOT NULL,
				recipe_id VARCHAR(64) NOT NULL,
				quantity INT UNSIGNED NOT NULL,
				status ENUM('IN_PROGRESS', 'DONE', 'CLAIMED') NOT NULL DEFAULT 'IN_PROGRESS',
				completes_at DATETIME(3) NOT NULL,
				created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
				PRIMARY KEY (id),
				KEY idx_crafting_queue_user_status (user_id, status),
				CONSTRAINT fk_crafting_queue_user FOREIGN KEY (user_id) REFERENCES users (discord_user_id) ON DELETE CASCADE,
				CONSTRAINT fk_crafting_queue_recipe FOREIGN KEY (recipe_id) REFERENCES recipes (id) ON DELETE RESTRICT
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE workshops (
				user_id VARCHAR(24) NOT NULL,
				workshop_tier TINYINT UNSIGNED NOT NULL DEFAULT 1,
				last_claimed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
				PRIMARY KEY (user_id),
				CONSTRAINT fk_workshops_user FOREIGN KEY (user_id) REFERENCES users (discord_user_id) ON DELETE CASCADE
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE market_listings (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				seller_id VARCHAR(24) NOT NULL,
				item_id VARCHAR(64) NOT NULL,
				qty INT UNSIGNED NOT NULL,
				unit_price BIGINT UNSIGNED NOT NULL,
				status ENUM('OPEN', 'SOLD', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'OPEN',
				expires_at DATETIME(3) NOT NULL,
				created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
				PRIMARY KEY (id),
				KEY idx_market_listings_book (status, item_id, unit_price),
				KEY idx_market_listings_expiry (status, expires_at),
				CONSTRAINT fk_market_listings_seller FOREIGN KEY (seller_id) REFERENCES users (discord_user_id) ON DELETE CASCADE,
				CONSTRAINT fk_market_listings_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE RESTRICT
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE coop_contracts (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				title VARCHAR(120) NOT NULL,
				target_item_id VARCHAR(64) NOT NULL,
				target_qty INT UNSIGNED NOT NULL,
				current_qty INT UNSIGNED NOT NULL DEFAULT 0,
				reward_coin_pool BIGINT UNSIGNED NOT NULL,
				reward_blueprint_item_id VARCHAR(64) NULL,
				status ENUM('ACTIVE', 'COMPLETED', 'EXPIRED') NOT NULL DEFAULT 'ACTIVE',
				ends_at DATETIME(3) NOT NULL,
				created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
				PRIMARY KEY (id),
				KEY idx_coop_contracts_status_ends (status, ends_at),
				CONSTRAINT fk_coop_contracts_item FOREIGN KEY (target_item_id) REFERENCES items (id) ON DELETE RESTRICT,
				CONSTRAINT fk_coop_contracts_blueprint FOREIGN KEY (reward_blueprint_item_id) REFERENCES items (id) ON DELETE RESTRICT
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);

		await queryRunner.query(`
			CREATE TABLE contract_contributions (
				contract_id BIGINT UNSIGNED NOT NULL,
				user_id VARCHAR(24) NOT NULL,
				contributed_qty INT UNSIGNED NOT NULL DEFAULT 0,
				reward_claimed BOOLEAN NOT NULL DEFAULT FALSE,
				PRIMARY KEY (contract_id, user_id),
				CONSTRAINT fk_contract_contributions_contract FOREIGN KEY (contract_id) REFERENCES coop_contracts (id) ON DELETE CASCADE,
				CONSTRAINT fk_contract_contributions_user FOREIGN KEY (user_id) REFERENCES users (discord_user_id) ON DELETE CASCADE
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query("DROP TABLE IF EXISTS contract_contributions");
		await queryRunner.query("DROP TABLE IF EXISTS coop_contracts");
		await queryRunner.query("DROP TABLE IF EXISTS market_listings");
		await queryRunner.query("DROP TABLE IF EXISTS workshops");
		await queryRunner.query("DROP TABLE IF EXISTS crafting_queue");
		await queryRunner.query("DROP TABLE IF EXISTS loot_entries");
		await queryRunner.query("DROP TABLE IF EXISTS recipe_ingredients");
		await queryRunner.query("DROP TABLE IF EXISTS recipes");
		await queryRunner.query("DROP TABLE IF EXISTS user_unlocked_blueprints");
		await queryRunner.query("DROP TABLE IF EXISTS user_inventory");
		await queryRunner.query("DROP TABLE IF EXISTS user_professions");
		await queryRunner.query("DROP TABLE IF EXISTS users");
		await queryRunner.query("DROP TABLE IF EXISTS items");
	}
}
