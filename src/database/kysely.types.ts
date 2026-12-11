import type { Generated } from "kysely";

export type ProfessionName = "MINING" | "FORAGING" | "SMITHING" | "ARTIFICING";
export type GatheringProfession = "MINING" | "FORAGING";
export type CraftingProfession = "SMITHING" | "ARTIFICING";
export type ItemType = "MATERIAL" | "TOOL" | "CONSUMABLE" | "BLUEPRINT";
export type GatherMode = "SOLO" | "COOP";
export type CraftQueueStatus = "IN_PROGRESS" | "DONE" | "CLAIMED";
export type MarketListingStatus = "OPEN" | "SOLD" | "CANCELLED" | "EXPIRED";
export type CoopContractStatus = "ACTIVE" | "COMPLETED" | "EXPIRED";

export interface ItemsTable {
	id: string;
	name: string;
	type: ItemType;
	tier: number;
	max_durability: number | null;
	yield_multiplier: string;
	stamina_restore: number;
	base_value: number | string;
}

export interface UsersTable {
	discord_user_id: string;
	global_coins: number | string;
	stamina: number;
	stamina_updated_at: Date;
	created_at: Generated<Date>;
	updated_at: Generated<Date>;
}

export interface UserProfessionsTable {
	user_id: string;
	profession: ProfessionName;
	level: number;
	xp: number | string;
}

export interface UserInventoryTable {
	user_id: string;
	item_id: string;
	quantity: number;
	tool_durability: number | null;
}

export interface UserUnlockedBlueprintsTable {
	user_id: string;
	blueprint_item_id: string;
	unlocked_at: Generated<Date>;
}

export interface RecipesTable {
	id: string;
	name: string;
	profession: CraftingProfession;
	required_level: number;
	coin_fee: number | string;
	craft_duration_seconds: number;
	output_item_id: string;
	output_qty: number;
	requires_blueprint_id: string | null;
}

export interface RecipeIngredientsTable {
	recipe_id: string;
	item_id: string;
	quantity: number;
}

export interface LootEntriesTable {
	id: Generated<number>;
	profession: GatheringProfession;
	min_level: number;
	mode: GatherMode;
	item_id: string;
	min_qty: number;
	max_qty: number;
	weight: number;
}

export interface CraftingQueueTable {
	id: Generated<number | string>;
	user_id: string;
	recipe_id: string;
	quantity: number;
	status: CraftQueueStatus;
	completes_at: Date;
	created_at: Generated<Date>;
}

export interface WorkshopsTable {
	user_id: string;
	workshop_tier: number;
	last_claimed_at: Date;
}

export interface MarketListingsTable {
	id: Generated<number | string>;
	seller_id: string;
	item_id: string;
	qty: number;
	unit_price: number | string;
	status: MarketListingStatus;
	expires_at: Date;
	created_at: Generated<Date>;
}

export interface CoopContractsTable {
	id: Generated<number | string>;
	title: string;
	target_item_id: string;
	target_qty: number;
	current_qty: number;
	reward_coin_pool: number | string;
	reward_blueprint_item_id: string | null;
	status: CoopContractStatus;
	ends_at: Date;
	created_at: Generated<Date>;
}

export interface ContractContributionsTable {
	contract_id: number | string;
	user_id: string;
	contributed_qty: number;
	reward_claimed: boolean;
}

export interface EmbervaleDatabase {
	items: ItemsTable;
	users: UsersTable;
	user_professions: UserProfessionsTable;
	user_inventory: UserInventoryTable;
	user_unlocked_blueprints: UserUnlockedBlueprintsTable;
	recipes: RecipesTable;
	recipe_ingredients: RecipeIngredientsTable;
	loot_entries: LootEntriesTable;
	crafting_queue: CraftingQueueTable;
	workshops: WorkshopsTable;
	market_listings: MarketListingsTable;
	coop_contracts: CoopContractsTable;
	contract_contributions: ContractContributionsTable;
}
