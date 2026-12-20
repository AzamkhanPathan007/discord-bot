import type { Transaction } from "kysely";
import type { EmbervaleDatabase } from "../database/kysely.types.js";

export interface GrantableItem {
	id: string;
	type: string;
	max_durability: number | null;
}

/** Upserts an Item into a User's inventory inside an active transaction, initializing Tool durability when needed. */
export async function grantInventoryItem(
	trx: Transaction<EmbervaleDatabase>,
	userId: string,
	item: GrantableItem,
	quantity: number,
): Promise<void> {
	if (quantity <= 0) {
		return;
	}
	const existing = await trx
		.selectFrom("user_inventory")
		.select(["quantity", "tool_durability"])
		.where("user_id", "=", userId)
		.where("item_id", "=", item.id)
		.forUpdate()
		.executeTakeFirst();

	if (existing) {
		await trx
			.updateTable("user_inventory")
			.set({
				quantity: existing.quantity + quantity,
				tool_durability:
					existing.tool_durability ??
					(item.type === "TOOL" ? item.max_durability : null),
			})
			.where("user_id", "=", userId)
			.where("item_id", "=", item.id)
			.execute();
		return;
	}

	await trx
		.insertInto("user_inventory")
		.values({
			user_id: userId,
			item_id: item.id,
			quantity,
			tool_durability: item.type === "TOOL" ? item.max_durability : null,
		})
		.execute();
}
