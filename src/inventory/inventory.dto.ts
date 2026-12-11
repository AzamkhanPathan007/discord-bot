import type { User } from "discord.js";
import { UserOption } from "necord";

export class InventoryDto {
	@UserOption({
		name: "user",
		description: "Inspect another User's inventory (read-only)",
		required: false,
	})
	public user?: User;
}
