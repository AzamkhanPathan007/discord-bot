import { Injectable } from "@nestjs/common";
import { KyselyService } from "../database/kysely.service.js";
import type { ProfessionName } from "../database/kysely.types.js";
import { MAX_STAMINA } from "./economy-math.js";

const STARTING_COINS = 100;
const STARTING_WORKSHOP_TIER = 1;
const ALL_PROFESSIONS: ReadonlyArray<ProfessionName> = [
	"MINING",
	"FORAGING",
	"SMITHING",
	"ARTIFICING",
];

@Injectable()
export class UserRegistrationService {
	public constructor(private readonly kysely: KyselyService) {}

	/** Idempotently registers a User with starting Coins, Stamina, 4 Professions, and Tier 1 Workshop. */
	public async ensureUserRegistered(discordUserId: string): Promise<void> {
		const existing = await this.kysely.db
			.selectFrom("users")
			.select("discord_user_id")
			.where("discord_user_id", "=", discordUserId)
			.executeTakeFirst();

		if (existing) {
			return;
		}

		const now = new Date();
		await this.kysely.transaction(async (trx) => {
			await trx
				.insertInto("users")
				.ignore()
				.values({
					discord_user_id: discordUserId,
					global_coins: STARTING_COINS,
					stamina: MAX_STAMINA,
					stamina_updated_at: now,
				})
				.execute();

			await Promise.all([
				trx
					.insertInto("user_professions")
					.ignore()
					.values(
						ALL_PROFESSIONS.map((profession) => ({
							user_id: discordUserId,
							profession,
							level: 1,
							xp: 0,
						})),
					)
					.execute(),
				trx
					.insertInto("workshops")
					.ignore()
					.values({
						user_id: discordUserId,
						workshop_tier: STARTING_WORKSHOP_TIER,
						last_claimed_at: now,
					})
					.execute(),
			]);
		});
	}
}
