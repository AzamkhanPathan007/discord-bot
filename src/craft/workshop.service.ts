import { Injectable } from "@nestjs/common";
import { grantInventoryItem } from "../database/inventory-grant.js";
import { KyselyService } from "../database/kysely.service.js";
import { computeWorkshopAccrual } from "../economy/economy-math.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";

const TIER_1_WORKSHOP_MATERIALS = [
	"copper_ore",
	"coal",
	"sunleaf",
	"dewcap_mushroom",
] as const;

export interface WorkshopCollectResult {
	coinsCollected: number;
	materialsCollected: Array<{ itemId: string; name: string; quantity: number }>;
	workshopTier: number;
}

@Injectable()
export class WorkshopService {
	public constructor(
		private readonly kysely: KyselyService,
		private readonly registration: UserRegistrationService,
	) {}

	public async collectWorkshop(userId: string): Promise<WorkshopCollectResult> {
		await this.registration.ensureUserRegistered(userId);
		const now = new Date();

		return this.kysely.transaction(async (trx) => {
			// Canonical lock order: users -> workshops -> user_inventory (sorted by item_id)
			const user = await trx
				.selectFrom("users")
				.select(["global_coins"])
				.where("discord_user_id", "=", userId)
				.forUpdate()
				.executeTakeFirstOrThrow();

			const workshop = await trx
				.selectFrom("workshops")
				.select(["workshop_tier", "last_claimed_at"])
				.where("user_id", "=", userId)
				.forUpdate()
				.executeTakeFirstOrThrow();

			const accrual = computeWorkshopAccrual(
				workshop.workshop_tier,
				workshop.last_claimed_at,
				now,
			);

			if (accrual.coins === 0 && accrual.materialRolls === 0) {
				return {
					coinsCollected: 0,
					materialsCollected: [],
					workshopTier: workshop.workshop_tier,
				};
			}

			const countsByItem = new Map<string, number>();
			for (let i = 0; i < accrual.materialRolls; i++) {
				const itemId =
					TIER_1_WORKSHOP_MATERIALS[
						Math.floor(Math.random() * TIER_1_WORKSHOP_MATERIALS.length)
					];
				countsByItem.set(itemId, (countsByItem.get(itemId) ?? 0) + 1);
			}

			const rolledIds = [...countsByItem.keys()].sort();
			const itemRows =
				rolledIds.length > 0
					? await trx
							.selectFrom("items")
							.select(["id", "name", "type", "max_durability"])
							.where("id", "in", rolledIds)
							.orderBy("id", "asc")
							.execute()
					: [];

			await Promise.all([
				trx
					.updateTable("users")
					.set({ global_coins: Number(user.global_coins) + accrual.coins })
					.where("discord_user_id", "=", userId)
					.execute(),
				trx
					.updateTable("workshops")
					.set({ last_claimed_at: now })
					.where("user_id", "=", userId)
					.execute(),
			]);

			// Grant inventory items sequentially in sorted item_id order to prevent row-lock deadlocks.
			for (const item of itemRows) {
				await grantInventoryItem(
					trx,
					userId,
					item,
					countsByItem.get(item.id) ?? 0,
				);
			}

			return {
				coinsCollected: accrual.coins,
				materialsCollected: itemRows.map((item) => ({
					itemId: item.id,
					name: item.name,
					quantity: countsByItem.get(item.id) ?? 0,
				})),
				workshopTier: workshop.workshop_tier,
			};
		});
	}
}
