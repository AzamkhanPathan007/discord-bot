import { StringOption } from "necord";
import type {
	GatheringProfession,
	GatherMode,
} from "../database/kysely.types.js";

export class GatherDto {
	@StringOption({
		name: "profession",
		description: "Which gathering Profession to use",
		required: true,
		choices: [
			{ name: "Mining", value: "MINING" },
			{ name: "Foraging", value: "FORAGING" },
		],
	})
	public profession!: GatheringProfession;

	@StringOption({
		name: "mode",
		description: "Solo Vein Board or Co-Op Expedition (default: Solo)",
		required: false,
		choices: [
			{ name: "Solo (Vein Board)", value: "SOLO" },
			{ name: "Co-Op (Expedition)", value: "COOP" },
		],
	})
	public mode?: GatherMode;
}
