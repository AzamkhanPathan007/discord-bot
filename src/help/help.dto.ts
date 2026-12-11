import { StringOption } from "necord";
import type { HelpTopicKey } from "./help.data.js";

export class HelpDto {
	@StringOption({
		name: "topic",
		description: "Choose a guide section (default: How to Play)",
		required: false,
		choices: [
			{ name: "How to Play (Overview)", value: "overview" },
			{ name: "/gather — Mining & Foraging", value: "gather" },
			{ name: "/craft — Crafting & Recipes", value: "craft" },
			{ name: "/market — Global Market", value: "market" },
			{ name: "/contracts — Co-Op Contracts", value: "contracts" },
			{ name: "/inventory — Dashboard & Workshop", value: "inventory" },
		],
	})
	public topic?: HelpTopicKey;
}
