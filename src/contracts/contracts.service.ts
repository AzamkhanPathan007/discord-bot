import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { KyselyService } from "../database/kysely.service.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";
import { RedisService } from "../redis/redis.service.js";
import {
	computeContractShareCoins,
	isBlueprintEligible,
} from "./contracts-math.js";

export const MAX_ACTIVE_CONTRACTS = 2;
export const CONTRACT_DURATION_MS = 72 * 3_600_000;
export const CONTRACT_ROTATION_LOCK_TTL_MS = 10_000;

interface ContractTemplate {
	title: string;
	targetItemId: string;
	targetQty: number;
	rewardCoinPool: number;
	rewardBlueprintItemId: string;
}

const CONTRACT_TEMPLATES: ReadonlyArray<ContractTemplate> = [
	{
		title: "Royal Foundry: 5,000 Steel Ingots",
		targetItemId: "steel_ingot",
		targetQty: 5_000,
		rewardCoinPool: 50_000,
		rewardBlueprintItemId: "bp_steel_pickaxe",
	},
	{
		title: "Apothecary Guild: 2,000 Arcane Essence",
		targetItemId: "arcane_essence",
		targetQty: 2_000,
		rewardCoinPool: 40_000,
		rewardBlueprintItemId: "bp_sunfire_elixir",
	},
	{
		title: "Frontier Rails: 3,000 Copper Ingots",
		targetItemId: "copper_ingot",
		targetQty: 3_000,
		rewardCoinPool: 25_000,
		rewardBlueprintItemId: "bp_steel_pickaxe",
	},
	{
		title: "Sunlit Conservatory: 4,000 Sunleaf",
		targetItemId: "sunleaf",
		targetQty: 4_000,
		rewardCoinPool: 20_000,
		rewardBlueprintItemId: "bp_sunfire_elixir",
	},
];

export interface ActiveContractView {
	id: string;
	title: string;
	targetItemName: string;
	targetQty: number;
	currentQty: number;
	rewardCoinPool: number;
	rewardBlueprintName: string | null;
	endsAt: Date;
}

export interface ContractsViewResult {
	activeContracts: ActiveContractView[];
	unclaimedCount: number;
}

export type ContributeContractResult =
	| {
			ok: true;
			contractTitle: string;
			acceptedQty: number;
			currentQty: number;
			targetQty: number;
			completedNow: boolean;
	  }
	| {
			ok: false;
			reason: "NOT_FOUND" | "NOT_ACTIVE" | "EXPIRED" | "INSUFFICIENT_ITEMS";
	  };

export interface ClaimedContractSummary {
	title: string;
	coins: number;
	blueprintName: string | null;
}

@Injectable()
export class ContractsService implements OnApplicationBootstrap {
	private readonly logger = new Logger(ContractsService.name);

	public constructor(
		private readonly kysely: KyselyService,
		private readonly redis: RedisService,
		private readonly registration: UserRegistrationService,
	) {}

	public async onApplicationBootstrap(): Promise<void> {
		await this.rotateContracts();
	}

	@Cron(CronExpression.EVERY_5_MINUTES)
	public async rotateContracts(): Promise<void> {
		let token: string | null = null;
		try {
			token = await this.redis.acquireLock(
				"lock:cron:contracts",
				CONTRACT_ROTATION_LOCK_TTL_MS,
			);
		} catch (error) {
			this.logger.warn("Skipping contract rotation: Redis unavailable", error);
			return;
		}
		if (!token) {
			return;
		}

		try {
			const now = new Date();
			await this.kysely.transaction(async (trx) => {
				await trx
					.updateTable("coop_contracts")
					.set({ status: "EXPIRED" })
					.where("status", "=", "ACTIVE")
					.where("ends_at", "<=", now)
					.execute();

				const active = await trx
					.selectFrom("coop_contracts")
					.select(["target_item_id"])
					.where("status", "=", "ACTIVE")
					.execute();

				const needed = Math.max(0, MAX_ACTIVE_CONTRACTS - active.length);
				if (needed === 0) {
					return;
				}

				const activeItemIds = new Set(active.map((a) => a.target_item_id));
				const candidates = CONTRACT_TEMPLATES.filter(
					(t) => !activeItemIds.has(t.targetItemId),
				);
				const toInsert = (
					candidates.length >= needed ? candidates : CONTRACT_TEMPLATES
				).slice(0, needed);

				const endsAt = new Date(now.getTime() + CONTRACT_DURATION_MS);
				await trx
					.insertInto("coop_contracts")
					.values(
						toInsert.map((template) => ({
							title: template.title,
							target_item_id: template.targetItemId,
							target_qty: template.targetQty,
							current_qty: 0,
							reward_coin_pool: template.rewardCoinPool,
							reward_blueprint_item_id: template.rewardBlueprintItemId,
							status: "ACTIVE",
							ends_at: endsAt,
						})),
					)
					.execute();
			});
		} finally {
			await this.redis.releaseLock("lock:cron:contracts", token);
		}
	}

	public async searchActiveContracts(
		query: string,
	): Promise<Array<{ name: string; value: string }>> {
		const trimmed = query.trim().toLowerCase();
		const now = new Date();
		const rows = await this.kysely.db
			.selectFrom("coop_contracts")
			.select(["id", "title", "current_qty", "target_qty"])
			.where("status", "=", "ACTIVE")
			.where("ends_at", ">", now)
			.orderBy("id", "asc")
			.execute();

		return rows
			.filter((r) => !trimmed || r.title.toLowerCase().includes(trimmed))
			.slice(0, 25)
			.map((r) => ({
				name: `#${r.id} ${r.title} (${r.current_qty}/${r.target_qty})`,
				value: String(r.id),
			}));
	}

	public async viewContracts(userId: string): Promise<ContractsViewResult> {
		const now = new Date();
		const [activeRows, unclaimedRow] = await Promise.all([
			this.kysely.db
				.selectFrom("coop_contracts")
				.innerJoin(
					"items as target",
					"target.id",
					"coop_contracts.target_item_id",
				)
				.leftJoin(
					"items as bp",
					"bp.id",
					"coop_contracts.reward_blueprint_item_id",
				)
				.select([
					"coop_contracts.id",
					"coop_contracts.title",
					"target.name as target_item_name",
					"coop_contracts.target_qty",
					"coop_contracts.current_qty",
					"coop_contracts.reward_coin_pool",
					"bp.name as reward_blueprint_name",
					"coop_contracts.ends_at",
				])
				.where("coop_contracts.status", "=", "ACTIVE")
				.where("coop_contracts.ends_at", ">", now)
				.orderBy("coop_contracts.id", "asc")
				.execute(),
			this.kysely.db
				.selectFrom("contract_contributions")
				.innerJoin(
					"coop_contracts",
					"coop_contracts.id",
					"contract_contributions.contract_id",
				)
				.select((eb) => eb.fn.countAll<number>().as("cnt"))
				.where("contract_contributions.user_id", "=", userId)
				.where("contract_contributions.reward_claimed", "=", false)
				.where("coop_contracts.status", "=", "COMPLETED")
				.executeTakeFirstOrThrow(),
		]);

		return {
			activeContracts: activeRows.map((row) => ({
				id: String(row.id),
				title: row.title,
				targetItemName: row.target_item_name,
				targetQty: row.target_qty,
				currentQty: row.current_qty,
				rewardCoinPool: Number(row.reward_coin_pool),
				rewardBlueprintName: row.reward_blueprint_name,
				endsAt: row.ends_at,
			})),
			unclaimedCount: Number(unclaimedRow.cnt),
		};
	}

	public async contribute(
		userId: string,
		contractId: string,
		quantity: number,
	): Promise<ContributeContractResult> {
		if (!/^\d+$/.test(contractId)) {
			return { ok: false, reason: "NOT_FOUND" };
		}
		await this.registration.ensureUserRegistered(userId);

		return this.kysely.transaction(async (trx) => {
			const contract = await trx
				.selectFrom("coop_contracts")
				.selectAll()
				.where("id", "=", contractId)
				.forUpdate()
				.executeTakeFirst();

			if (!contract) {
				return { ok: false, reason: "NOT_FOUND" };
			}
			if (contract.status !== "ACTIVE") {
				return { ok: false, reason: "NOT_ACTIVE" };
			}
			if (contract.ends_at.getTime() <= Date.now()) {
				return { ok: false, reason: "EXPIRED" };
			}

			const remainingNeeded = Math.max(
				0,
				contract.target_qty - contract.current_qty,
			);
			const acceptedQty = Math.min(quantity, remainingNeeded);
			if (acceptedQty <= 0) {
				return { ok: false, reason: "NOT_ACTIVE" };
			}

			const invRow = await trx
				.selectFrom("user_inventory")
				.select(["quantity"])
				.where("user_id", "=", userId)
				.where("item_id", "=", contract.target_item_id)
				.forUpdate()
				.executeTakeFirst();

			if (!invRow || invRow.quantity < acceptedQty) {
				return { ok: false, reason: "INSUFFICIENT_ITEMS" };
			}

			const nextInvQty = invRow.quantity - acceptedQty;
			const nextContractQty = contract.current_qty + acceptedQty;
			const completedNow = nextContractQty >= contract.target_qty;

			await Promise.all([
				nextInvQty <= 0
					? trx
							.deleteFrom("user_inventory")
							.where("user_id", "=", userId)
							.where("item_id", "=", contract.target_item_id)
							.execute()
					: trx
							.updateTable("user_inventory")
							.set({ quantity: nextInvQty })
							.where("user_id", "=", userId)
							.where("item_id", "=", contract.target_item_id)
							.execute(),
				trx
					.updateTable("coop_contracts")
					.set({
						current_qty: nextContractQty,
						status: completedNow ? "COMPLETED" : "ACTIVE",
					})
					.where("id", "=", contractId)
					.execute(),
			]);

			const existingContrib = await trx
				.selectFrom("contract_contributions")
				.select(["contributed_qty"])
				.where("contract_id", "=", contractId)
				.where("user_id", "=", userId)
				.forUpdate()
				.executeTakeFirst();

			if (existingContrib) {
				await trx
					.updateTable("contract_contributions")
					.set({
						contributed_qty: existingContrib.contributed_qty + acceptedQty,
					})
					.where("contract_id", "=", contractId)
					.where("user_id", "=", userId)
					.execute();
			} else {
				await trx
					.insertInto("contract_contributions")
					.values({
						contract_id: contractId,
						user_id: userId,
						contributed_qty: acceptedQty,
						reward_claimed: false,
					})
					.execute();
			}

			return {
				ok: true,
				contractTitle: contract.title,
				acceptedQty,
				currentQty: nextContractQty,
				targetQty: contract.target_qty,
				completedNow,
			};
		});
	}

	public async claimAllRewards(
		userId: string,
	): Promise<ClaimedContractSummary[]> {
		await this.registration.ensureUserRegistered(userId);

		return this.kysely.transaction(async (trx) => {
			const user = await trx
				.selectFrom("users")
				.select(["global_coins"])
				.where("discord_user_id", "=", userId)
				.forUpdate()
				.executeTakeFirstOrThrow();

			const unclaimed = await trx
				.selectFrom("contract_contributions")
				.innerJoin(
					"coop_contracts",
					"coop_contracts.id",
					"contract_contributions.contract_id",
				)
				.leftJoin(
					"items as bp",
					"bp.id",
					"coop_contracts.reward_blueprint_item_id",
				)
				.select([
					"coop_contracts.id as contract_id",
					"coop_contracts.title",
					"coop_contracts.target_qty",
					"coop_contracts.reward_coin_pool",
					"coop_contracts.reward_blueprint_item_id",
					"bp.name as blueprint_name",
					"contract_contributions.contributed_qty",
				])
				.where("contract_contributions.user_id", "=", userId)
				.where("contract_contributions.reward_claimed", "=", false)
				.where("coop_contracts.status", "=", "COMPLETED")
				.forUpdate()
				.execute();

			if (unclaimed.length === 0) {
				return [];
			}

			let totalCoins = 0;
			const summaries: ClaimedContractSummary[] = [];

			for (const row of unclaimed) {
				const topThree = await trx
					.selectFrom("contract_contributions")
					.select(["user_id"])
					.where("contract_id", "=", row.contract_id)
					.orderBy("contributed_qty", "desc")
					.orderBy("user_id", "asc")
					.limit(3)
					.execute();

				const coins = computeContractShareCoins(
					row.contributed_qty,
					row.target_qty,
					Number(row.reward_coin_pool),
				);
				totalCoins += coins;

				const getsBlueprint =
					Boolean(row.reward_blueprint_item_id) &&
					isBlueprintEligible(
						userId,
						row.contributed_qty,
						row.target_qty,
						topThree.map((t) => t.user_id),
					);

				await trx
					.updateTable("contract_contributions")
					.set({ reward_claimed: true })
					.where("contract_id", "=", row.contract_id)
					.where("user_id", "=", userId)
					.execute();

				if (getsBlueprint && row.reward_blueprint_item_id) {
					const existingBp = await trx
						.selectFrom("user_inventory")
						.select(["quantity"])
						.where("user_id", "=", userId)
						.where("item_id", "=", row.reward_blueprint_item_id)
						.forUpdate()
						.executeTakeFirst();

					if (existingBp) {
						await trx
							.updateTable("user_inventory")
							.set({ quantity: existingBp.quantity + 1 })
							.where("user_id", "=", userId)
							.where("item_id", "=", row.reward_blueprint_item_id)
							.execute();
					} else {
						await trx
							.insertInto("user_inventory")
							.values({
								user_id: userId,
								item_id: row.reward_blueprint_item_id,
								quantity: 1,
								tool_durability: null,
							})
							.execute();
					}
				}

				summaries.push({
					title: row.title,
					coins,
					blueprintName: getsBlueprint ? row.blueprint_name : null,
				});
			}

			await trx
				.updateTable("users")
				.set({ global_coins: Number(user.global_coins) + totalCoins })
				.where("discord_user_id", "=", userId)
				.execute();

			return summaries;
		});
	}
}
