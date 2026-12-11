import { IntegerOption, StringOption } from "necord";

export class CraftDto {
	@StringOption({
		name: "recipe",
		description: "Recipe to craft",
		required: true,
		autocomplete: true,
	})
	public recipe!: string;

	@IntegerOption({
		name: "quantity",
		description: "Quantity to craft (1-25, default: 1)",
		required: false,
		min_value: 1,
		max_value: 25,
	})
	public quantity?: number;
}
