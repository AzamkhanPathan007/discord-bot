import { IntegerOption, StringOption } from "necord";
import type { ItemType } from "../database/kysely.types.js";

export class MarketBrowseDto {
	@StringOption({
		name: "item",
		description: "Filter by specific Item",
		required: false,
		autocomplete: true,
	})
	public item?: string;

	@StringOption({
		name: "type",
		description: "Filter by Item type",
		required: false,
		choices: [
			{ name: "Material", value: "MATERIAL" },
			{ name: "Tool", value: "TOOL" },
			{ name: "Consumable", value: "CONSUMABLE" },
			{ name: "Blueprint", value: "BLUEPRINT" },
		],
	})
	public type?: ItemType;

	@IntegerOption({
		name: "page",
		description: "Page number (default: 1)",
		required: false,
		min_value: 1,
	})
	public page?: number;
}

export class MarketListDto {
	@StringOption({
		name: "item",
		description: "Item to list for sale",
		required: true,
		autocomplete: true,
	})
	public item!: string;

	@IntegerOption({
		name: "quantity",
		description: "Quantity to sell",
		required: true,
		min_value: 1,
	})
	public quantity!: number;

	@IntegerOption({
		name: "unit_price",
		description: "Price in Coins per unit (min 1)",
		required: true,
		min_value: 1,
	})
	public unit_price!: number;
}

export class MarketListingIdDto {
	@IntegerOption({
		name: "listing_id",
		description: "Market Listing ID",
		required: true,
		min_value: 1,
	})
	public listing_id!: number;
}
