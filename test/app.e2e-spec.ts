import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	jest,
} from "@jest/globals";
import type { INestApplication } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import { Client } from "discord.js";

const originalEnv = { ...process.env };

function setTestEnv() {
	process.env.NODE_ENV = "test";
	process.env.DISCORD_TOKEN = process.env.DISCORD_TOKEN ?? "test-discord-token";
	process.env.DISCORD_DEVELOPMENT_GUILD_ID =
		process.env.DISCORD_DEVELOPMENT_GUILD_ID ?? "123456789012345678";
}

setTestEnv();

const { AppModule } = await import("../src/app.module.js");
const { AppService } = await import("../src/app.service.js");
const { KyselyService } = await import("../src/database/kysely.service.js");
const { RedisService } = await import("../src/redis/redis.service.js");
const { UserRegistrationService } = await import(
	"../src/economy/user-registration.service.js"
);
const { CraftService } = await import("../src/craft/craft.service.js");
const { MarketService } = await import("../src/market/market.service.js");
const { ContractsService } = await import(
	"../src/contracts/contracts.service.js"
);
const { GatherService } = await import("../src/gather/gather.service.js");
const { InventoryService } = await import(
	"../src/inventory/inventory.service.js"
);

describe("AppModule (e2e)", () => {
	let app: INestApplication;

	beforeEach(async () => {
		setTestEnv();

		const mockClient = {
			login: jest
				.fn<() => Promise<string>>()
				.mockResolvedValue("test-discord-token"),
			destroy: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
			on: jest.fn().mockReturnThis(),
			once: jest.fn().mockReturnThis(),
			off: jest.fn().mockReturnThis(),
			removeListener: jest.fn().mockReturnThis(),
			isReady: jest.fn<() => boolean>().mockReturnValue(false),
			user: { username: "test-bot" },
			application: {
				commands: {
					set: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([]),
				},
			},
			guilds: {
				fetch: jest.fn(),
			},
		};

		const moduleFixture: TestingModule = await Test.createTestingModule({
			imports: [AppModule],
		})
			.overrideProvider(Client)
			.useValue(mockClient)
			.compile();

		app = moduleFixture.createNestApplication();
		await app.init();
	});

	afterEach(async () => {
		if (app) {
			await app.close();
		}
		process.env = { ...originalEnv };
	});

	it("boots AppModule with MySQL, Kysely, Redis, and Economy providers wired", () => {
		expect(app.get(AppService)).toBeInstanceOf(AppService);
		expect(app.get(KyselyService)).toBeInstanceOf(KyselyService);
		expect(app.get(RedisService)).toBeInstanceOf(RedisService);
		expect(app.get(UserRegistrationService)).toBeInstanceOf(
			UserRegistrationService,
		);
	});

	it("idempotently auto-registers a User with starting Coins, Stamina, 4 Professions, and Tier 1 Workshop", async () => {
		const registration = app.get(UserRegistrationService);
		const kysely = app.get(KyselyService);
		const testUserId = "e2e_reg_999000111";

		try {
			await registration.ensureUserRegistered(testUserId);
			await registration.ensureUserRegistered(testUserId);

			const user = await kysely.db
				.selectFrom("users")
				.selectAll()
				.where("discord_user_id", "=", testUserId)
				.executeTakeFirstOrThrow();
			const professions = await kysely.db
				.selectFrom("user_professions")
				.selectAll()
				.where("user_id", "=", testUserId)
				.execute();
			const workshop = await kysely.db
				.selectFrom("workshops")
				.selectAll()
				.where("user_id", "=", testUserId)
				.executeTakeFirstOrThrow();

			expect(Number(user.global_coins)).toBe(100);
			expect(user.stamina).toBe(100);
			expect(professions).toHaveLength(4);
			expect(
				professions.every((p) => p.level === 1 && Number(p.xp) === 0),
			).toBe(true);
			expect(workshop.workshop_tier).toBe(1);
		} finally {
			await kysely.db
				.deleteFrom("users")
				.where("discord_user_id", "=", testUserId)
				.execute();
		}
	});

	it("collects Workshop passive Coins and Tier-1 Materials up to 24h cap", async () => {
		const registration = app.get(UserRegistrationService);
		const craftService = app.get(CraftService);
		const kysely = app.get(KyselyService);
		const testUserId = "e2e_ws_999000222";

		try {
			await registration.ensureUserRegistered(testUserId);
			const threeHoursAgo = new Date(Date.now() - 3 * 3_600_000);
			await kysely.db
				.updateTable("workshops")
				.set({ last_claimed_at: threeHoursAgo })
				.where("user_id", "=", testUserId)
				.execute();

			const result = await craftService.collectWorkshop(testUserId);
			expect(result.coinsCollected).toBe(45);
			const totalMaterials = result.materialsCollected.reduce(
				(sum, m) => sum + m.quantity,
				0,
			);
			expect(totalMaterials).toBe(1);
		} finally {
			await kysely.db
				.deleteFrom("users")
				.where("discord_user_id", "=", testUserId)
				.execute();
		}
	});

	it("settles a Market Listing with Redis lock contention check and 5% tax sink", async () => {
		const registration = app.get(UserRegistrationService);
		const marketService = app.get(MarketService);
		const redis = app.get(RedisService);
		const kysely = app.get(KyselyService);
		const sellerId = "e2e_mkt_seller_1";
		const buyerId = "e2e_mkt_buyer_2";

		try {
			await Promise.all([
				registration.ensureUserRegistered(sellerId),
				registration.ensureUserRegistered(buyerId),
			]);
			await kysely.db
				.insertInto("user_inventory")
				.values({
					user_id: sellerId,
					item_id: "copper_ore",
					quantity: 5,
					tool_durability: null,
				})
				.execute();

			const created = await marketService.createListing(
				sellerId,
				"copper_ore",
				5,
				20,
			);
			expect(created.ok).toBe(true);
			if (!created.ok) return;

			const heldToken = await redis.acquireLock(
				`lock:market:${created.listingId}`,
				5000,
			);
			expect(heldToken).not.toBeNull();
			const contended = await marketService.buyListing(
				buyerId,
				created.listingId,
			);
			expect(contended).toEqual({ ok: false, reason: "LOCKED" });
			if (heldToken) {
				await redis.releaseLock(`lock:market:${created.listingId}`, heldToken);
			}

			const settled = await marketService.buyListing(
				buyerId,
				created.listingId,
			);
			expect(settled).toEqual({
				ok: true,
				listingId: created.listingId,
				itemName: "Copper Ore",
				qty: 5,
				totalPrice: 100,
				tax: 5,
				sellerPayout: 95,
			});
		} finally {
			await kysely.db
				.deleteFrom("users")
				.where("discord_user_id", "in", [sellerId, buyerId])
				.execute();
		}
	});

	it("clamps Co-Op Contract contributions at 100% and pays proportional Coins + Blueprint", async () => {
		const registration = app.get(UserRegistrationService);
		const contractsService = app.get(ContractsService);
		const kysely = app.get(KyselyService);
		const userId = "e2e_contract_user_1";
		let insertedContractId: string | null = null;

		try {
			await registration.ensureUserRegistered(userId);
			const endsAt = new Date(Date.now() + 3_600_000);
			const inserted = await kysely.db
				.insertInto("coop_contracts")
				.values({
					title: "E2E Contract Test",
					target_item_id: "copper_ore",
					target_qty: 10,
					current_qty: 0,
					reward_coin_pool: 1000,
					reward_blueprint_item_id: "bp_steel_pickaxe",
					status: "ACTIVE",
					ends_at: endsAt,
				})
				.executeTakeFirstOrThrow();
			insertedContractId = String(inserted.insertId);

			await kysely.db
				.insertInto("user_inventory")
				.values({
					user_id: userId,
					item_id: "copper_ore",
					quantity: 25,
					tool_durability: null,
				})
				.execute();

			const contrib = await contractsService.contribute(
				userId,
				insertedContractId,
				25,
			);
			expect(contrib).toEqual({
				ok: true,
				contractTitle: "E2E Contract Test",
				acceptedQty: 10,
				currentQty: 10,
				targetQty: 10,
				completedNow: true,
			});

			const claimed = await contractsService.claimAllRewards(userId);
			expect(claimed).toEqual([
				{
					title: "E2E Contract Test",
					coins: 1000,
					blueprintName: "Blueprint: Steel Pickaxe",
				},
			]);
		} finally {
			if (insertedContractId) {
				await kysely.db
					.deleteFrom("coop_contracts")
					.where("id", "=", insertedContractId)
					.execute();
			}
			await kysely.db
				.deleteFrom("users")
				.where("discord_user_id", "=", userId)
				.execute();
		}
	});

	it("enforces max-4 Co-Op Expedition lobby in Redis and resolves 2+ party payouts", async () => {
		const registration = app.get(UserRegistrationService);
		const gatherService = app.get(GatherService);
		const kysely = app.get(KyselyService);
		const lobbyMsgId = `e2e_lobby_${Date.now()}`;
		const memberIds = [
			"e2e_coop_1",
			"e2e_coop_2",
			"e2e_coop_3",
			"e2e_coop_4",
			"e2e_coop_5",
		];

		try {
			await Promise.all(
				memberIds.map((id) => registration.ensureUserRegistered(id)),
			);
			const hostPrep = await gatherService.prepareGather(memberIds[0], 15);
			expect(hostPrep.ok).toBe(true);
			await gatherService.createExpeditionLobby(lobbyMsgId, memberIds[0]);

			const joinResults = await Promise.all([
				gatherService.joinExpeditionLobby(lobbyMsgId, memberIds[1]),
				gatherService.joinExpeditionLobby(lobbyMsgId, memberIds[2]),
				gatherService.joinExpeditionLobby(lobbyMsgId, memberIds[3]),
				gatherService.joinExpeditionLobby(lobbyMsgId, memberIds[4]),
			]);

			const joinedCount = joinResults.filter((r) => r.ok).length;
			const fullCount = joinResults.filter(
				(r) => !r.ok && r.reason === "FULL",
			).length;
			expect(joinedCount).toBe(3);
			expect(fullCount).toBe(1);

			const resolution = await gatherService.resolveExpedition(
				lobbyMsgId,
				"MINING",
				memberIds[0],
			);
			expect(resolution.partySize).toBe(4);
			expect(resolution.partyMultiplier).toBe(1.75);
			expect(resolution.rareTableUnlocked).toBe(true);
			expect(resolution.results).toHaveLength(4);
			expect(resolution.results.every((r) => r.xpGained === 40)).toBe(true);
		} finally {
			await kysely.db
				.deleteFrom("users")
				.where("discord_user_id", "in", memberIds)
				.execute();
		}
	});

	it("learns Blueprints, upgrades Workshop, and atomically claims all ready crafts", async () => {
		const registration = app.get(UserRegistrationService);
		const inventoryService = app.get(InventoryService);
		const craftService = app.get(CraftService);
		const kysely = app.get(KyselyService);
		const userId = "e2e_inv_user_1";

		try {
			await registration.ensureUserRegistered(userId);
			await Promise.all([
				kysely.db
					.updateTable("users")
					.set({ global_coins: 1200 })
					.where("discord_user_id", "=", userId)
					.execute(),
				kysely.db
					.insertInto("user_inventory")
					.values({
						user_id: userId,
						item_id: "bp_steel_pickaxe",
						quantity: 1,
						tool_durability: null,
					})
					.execute(),
				kysely.db
					.insertInto("crafting_queue")
					.values({
						user_id: userId,
						recipe_id: "smelt_steel_ingot",
						quantity: 2,
						status: "IN_PROGRESS",
						completes_at: new Date(Date.now() - 1000),
					})
					.execute(),
			]);

			const learned = await inventoryService.useOrLearnItem(
				userId,
				"bp_steel_pickaxe",
			);
			expect(learned).toEqual({
				ok: true,
				kind: "BLUEPRINT",
				itemName: "Blueprint: Steel Pickaxe",
			});

			const upgraded = await inventoryService.upgradeWorkshop(userId);
			expect(upgraded).toEqual({ ok: true, newTier: 2, coinsSpent: 1000 });

			const claimed = await craftService.claimAllReady(userId);
			expect(claimed).toHaveLength(1);
			expect(claimed[0]?.outputQty).toBe(2);
		} finally {
			await kysely.db
				.deleteFrom("users")
				.where("discord_user_id", "=", userId)
				.execute();
		}
	});
});
