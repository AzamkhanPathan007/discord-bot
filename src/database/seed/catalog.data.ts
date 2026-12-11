import type {
	CraftingProfession,
	GatheringProfession,
	GatherMode,
	ItemType,
} from "../kysely.types.js";

export interface SeedItem {
	id: string;
	name: string;
	type: ItemType;
	tier: number;
	max_durability: number | null;
	yield_multiplier: string;
	stamina_restore: number;
	base_value: number;
}

export interface SeedRecipe {
	id: string;
	name: string;
	profession: CraftingProfession;
	required_level: number;
	coin_fee: number;
	craft_duration_seconds: number;
	output_item_id: string;
	output_qty: number;
	requires_blueprint_id: string | null;
	ingredients: ReadonlyArray<{ item_id: string; quantity: number }>;
}

export interface SeedLootEntry {
	profession: GatheringProfession;
	min_level: number;
	mode: GatherMode;
	item_id: string;
	min_qty: number;
	max_qty: number;
	weight: number;
}

export const SEED_ITEMS: ReadonlyArray<SeedItem> = [
	// Mining Materials
	{
		id: "copper_ore",
		name: "Copper Ore",
		type: "MATERIAL",
		tier: 1,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 10,
	},
	{
		id: "coal",
		name: "Coal",
		type: "MATERIAL",
		tier: 1,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 12,
	},
	{
		id: "iron_ore",
		name: "Iron Ore",
		type: "MATERIAL",
		tier: 2,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 25,
	},
	{
		id: "ember_quartz",
		name: "Ember Quartz",
		type: "MATERIAL",
		tier: 3,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 80,
	},
	// Foraging Materials
	{
		id: "sunleaf",
		name: "Sunleaf",
		type: "MATERIAL",
		tier: 1,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 10,
	},
	{
		id: "dewcap_mushroom",
		name: "Dewcap Mushroom",
		type: "MATERIAL",
		tier: 1,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 14,
	},
	{
		id: "moonmoss",
		name: "Moonmoss",
		type: "MATERIAL",
		tier: 2,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 28,
	},
	{
		id: "aether_bloom",
		name: "Aether Bloom",
		type: "MATERIAL",
		tier: 3,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 85,
	},
	// Refined Materials
	{
		id: "copper_ingot",
		name: "Copper Ingot",
		type: "MATERIAL",
		tier: 1,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 35,
	},
	{
		id: "steel_ingot",
		name: "Steel Ingot",
		type: "MATERIAL",
		tier: 2,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 90,
	},
	{
		id: "arcane_essence",
		name: "Arcane Essence",
		type: "MATERIAL",
		tier: 2,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 75,
	},
	// Tools
	{
		id: "copper_pickaxe",
		name: "Copper Pickaxe",
		type: "TOOL",
		tier: 1,
		max_durability: 20,
		yield_multiplier: "1.25",
		stamina_restore: 0,
		base_value: 120,
	},
	{
		id: "steel_pickaxe",
		name: "Steel Pickaxe",
		type: "TOOL",
		tier: 2,
		max_durability: 35,
		yield_multiplier: "1.50",
		stamina_restore: 0,
		base_value: 350,
	},
	{
		id: "copper_sickle",
		name: "Copper Sickle",
		type: "TOOL",
		tier: 1,
		max_durability: 20,
		yield_multiplier: "1.25",
		stamina_restore: 0,
		base_value: 120,
	},
	{
		id: "steel_sickle",
		name: "Steel Sickle",
		type: "TOOL",
		tier: 2,
		max_durability: 35,
		yield_multiplier: "1.50",
		stamina_restore: 0,
		base_value: 350,
	},
	// Consumables
	{
		id: "herbal_tonic",
		name: "Herbal Stamina Tonic",
		type: "CONSUMABLE",
		tier: 1,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 25,
		base_value: 45,
	},
	{
		id: "sunfire_elixir",
		name: "Sunfire Elixir",
		type: "CONSUMABLE",
		tier: 2,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 60,
		base_value: 160,
	},
	// Blueprints
	{
		id: "bp_steel_pickaxe",
		name: "Blueprint: Steel Pickaxe",
		type: "BLUEPRINT",
		tier: 2,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 500,
	},
	{
		id: "bp_sunfire_elixir",
		name: "Blueprint: Sunfire Elixir",
		type: "BLUEPRINT",
		tier: 2,
		max_durability: null,
		yield_multiplier: "1.00",
		stamina_restore: 0,
		base_value: 500,
	},
];

export const SEED_RECIPES: ReadonlyArray<SeedRecipe> = [
	{
		id: "smelt_copper_ingot",
		name: "Copper Ingot",
		profession: "SMITHING",
		required_level: 1,
		coin_fee: 10,
		craft_duration_seconds: 0,
		output_item_id: "copper_ingot",
		output_qty: 1,
		requires_blueprint_id: null,
		ingredients: [
			{ item_id: "copper_ore", quantity: 2 },
			{ item_id: "coal", quantity: 1 },
		],
	},
	{
		id: "forge_copper_pickaxe",
		name: "Copper Pickaxe",
		profession: "SMITHING",
		required_level: 1,
		coin_fee: 25,
		craft_duration_seconds: 0,
		output_item_id: "copper_pickaxe",
		output_qty: 1,
		requires_blueprint_id: null,
		ingredients: [{ item_id: "copper_ingot", quantity: 3 }],
	},
	{
		id: "forge_copper_sickle",
		name: "Copper Sickle",
		profession: "SMITHING",
		required_level: 1,
		coin_fee: 25,
		craft_duration_seconds: 0,
		output_item_id: "copper_sickle",
		output_qty: 1,
		requires_blueprint_id: null,
		ingredients: [{ item_id: "copper_ingot", quantity: 3 }],
	},
	{
		id: "smelt_steel_ingot",
		name: "Steel Ingot",
		profession: "SMITHING",
		required_level: 3,
		coin_fee: 30,
		craft_duration_seconds: 60,
		output_item_id: "steel_ingot",
		output_qty: 1,
		requires_blueprint_id: null,
		ingredients: [
			{ item_id: "iron_ore", quantity: 2 },
			{ item_id: "coal", quantity: 2 },
		],
	},
	{
		id: "forge_steel_pickaxe",
		name: "Steel Pickaxe",
		profession: "SMITHING",
		required_level: 5,
		coin_fee: 100,
		craft_duration_seconds: 180,
		output_item_id: "steel_pickaxe",
		output_qty: 1,
		requires_blueprint_id: "bp_steel_pickaxe",
		ingredients: [
			{ item_id: "steel_ingot", quantity: 3 },
			{ item_id: "ember_quartz", quantity: 1 },
		],
	},
	{
		id: "brew_herbal_tonic",
		name: "Herbal Stamina Tonic",
		profession: "ARTIFICING",
		required_level: 1,
		coin_fee: 10,
		craft_duration_seconds: 0,
		output_item_id: "herbal_tonic",
		output_qty: 1,
		requires_blueprint_id: null,
		ingredients: [
			{ item_id: "sunleaf", quantity: 2 },
			{ item_id: "dewcap_mushroom", quantity: 1 },
		],
	},
	{
		id: "distill_arcane_essence",
		name: "Arcane Essence",
		profession: "ARTIFICING",
		required_level: 3,
		coin_fee: 25,
		craft_duration_seconds: 60,
		output_item_id: "arcane_essence",
		output_qty: 1,
		requires_blueprint_id: null,
		ingredients: [
			{ item_id: "moonmoss", quantity: 2 },
			{ item_id: "dewcap_mushroom", quantity: 2 },
		],
	},
	{
		id: "brew_sunfire_elixir",
		name: "Sunfire Elixir",
		profession: "ARTIFICING",
		required_level: 5,
		coin_fee: 80,
		craft_duration_seconds: 120,
		output_item_id: "sunfire_elixir",
		output_qty: 1,
		requires_blueprint_id: "bp_sunfire_elixir",
		ingredients: [
			{ item_id: "arcane_essence", quantity: 1 },
			{ item_id: "aether_bloom", quantity: 1 },
		],
	},
];

export const SEED_LOOT_ENTRIES: ReadonlyArray<SeedLootEntry> = [
	// Mining SOLO
	{
		profession: "MINING",
		min_level: 1,
		mode: "SOLO",
		item_id: "copper_ore",
		min_qty: 2,
		max_qty: 4,
		weight: 60,
	},
	{
		profession: "MINING",
		min_level: 1,
		mode: "SOLO",
		item_id: "coal",
		min_qty: 1,
		max_qty: 3,
		weight: 40,
	},
	{
		profession: "MINING",
		min_level: 3,
		mode: "SOLO",
		item_id: "iron_ore",
		min_qty: 1,
		max_qty: 3,
		weight: 30,
	},
	// Mining COOP (includes rare Blueprint)
	{
		profession: "MINING",
		min_level: 1,
		mode: "COOP",
		item_id: "copper_ore",
		min_qty: 3,
		max_qty: 6,
		weight: 45,
	},
	{
		profession: "MINING",
		min_level: 1,
		mode: "COOP",
		item_id: "iron_ore",
		min_qty: 2,
		max_qty: 4,
		weight: 35,
	},
	{
		profession: "MINING",
		min_level: 1,
		mode: "COOP",
		item_id: "ember_quartz",
		min_qty: 1,
		max_qty: 2,
		weight: 15,
	},
	{
		profession: "MINING",
		min_level: 1,
		mode: "COOP",
		item_id: "bp_steel_pickaxe",
		min_qty: 1,
		max_qty: 1,
		weight: 5,
	},
	// Foraging SOLO
	{
		profession: "FORAGING",
		min_level: 1,
		mode: "SOLO",
		item_id: "sunleaf",
		min_qty: 2,
		max_qty: 4,
		weight: 60,
	},
	{
		profession: "FORAGING",
		min_level: 1,
		mode: "SOLO",
		item_id: "dewcap_mushroom",
		min_qty: 1,
		max_qty: 3,
		weight: 40,
	},
	{
		profession: "FORAGING",
		min_level: 3,
		mode: "SOLO",
		item_id: "moonmoss",
		min_qty: 1,
		max_qty: 3,
		weight: 30,
	},
	// Foraging COOP (includes rare Blueprint)
	{
		profession: "FORAGING",
		min_level: 1,
		mode: "COOP",
		item_id: "sunleaf",
		min_qty: 3,
		max_qty: 6,
		weight: 45,
	},
	{
		profession: "FORAGING",
		min_level: 1,
		mode: "COOP",
		item_id: "moonmoss",
		min_qty: 2,
		max_qty: 4,
		weight: 35,
	},
	{
		profession: "FORAGING",
		min_level: 1,
		mode: "COOP",
		item_id: "aether_bloom",
		min_qty: 1,
		max_qty: 2,
		weight: 15,
	},
	{
		profession: "FORAGING",
		min_level: 1,
		mode: "COOP",
		item_id: "bp_sunfire_elixir",
		min_qty: 1,
		max_qty: 1,
		weight: 5,
	},
];
