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
	process.env.DISCORD_TOKEN = "test-discord-token";
	process.env.DISCORD_DEVELOPMENT_GUILD_ID = "123456789012345678";
	process.env.MYSQL_HOST = process.env.MYSQL_HOST ?? "127.0.0.1";
	process.env.MYSQL_PORT = process.env.MYSQL_PORT ?? "3306";
	process.env.MYSQL_USER = process.env.MYSQL_USER ?? "root";
	process.env.MYSQL_PASSWORD = process.env.MYSQL_PASSWORD ?? "azam@123";
	process.env.MYSQL_DATABASE = process.env.MYSQL_DATABASE ?? "embervale";
	process.env.REDIS_HOST = process.env.REDIS_HOST ?? "127.0.0.1";
	process.env.REDIS_PORT = process.env.REDIS_PORT ?? "6379";
}

setTestEnv();

const { AppModule } = await import("../src/app.module.js");
const { AppService } = await import("../src/app.service.js");
const { KyselyService } = await import("../src/database/kysely.service.js");
const { RedisService } = await import("../src/redis/redis.service.js");
const { UserRegistrationService } = await import(
	"../src/economy/user-registration.service.js"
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
});
