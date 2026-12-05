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
import { DataSource } from "typeorm";

jest.unstable_mockModule("../src/shared/constant/path.constants.js", () => ({
	databasePath: ":memory:",
	logsPath: ":memory:",
}));

const { AppModule } = await import("../src/app.module.js");
const { AppService } = await import("../src/app.service.js");
const { BasicsCommands } = await import(
	"../src/commands/basics/basics.commands.js"
);
const { UserAuditService } = await import(
	"../src/commands/basics/basics.service.js"
);
const { UserAuditEntity } = await import("../src/schemas/userAudit.js");

describe("AppModule (e2e)", () => {
	let app: INestApplication;
	const originalEnv = { ...process.env };

	beforeEach(async () => {
		process.env.NODE_ENV = "development";
		process.env.DISCORD_TOKEN = "test-discord-token";
		process.env.DISCORD_DEVELOPMENT_GUILD_ID = "123456789012345678";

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

	it("boots AppModule with all providers wired", () => {
		expect(app.get(AppService)).toBeInstanceOf(AppService);
		expect(app.get(BasicsCommands)).toBeInstanceOf(BasicsCommands);
		expect(app.get(UserAuditService)).toBeInstanceOf(UserAuditService);
	});

	it("persists UserAuditEntity via UserAuditService using in-memory SQLite", async () => {
		const userAuditService = app.get(UserAuditService);
		const dataSource = app.get(DataSource);

		const saved = await userAuditService.saveUserAudit({
			userId: "user-123",
		});

		expect(saved.id).toBeDefined();
		expect(saved.userId).toBe("user-123");

		const persisted = await dataSource
			.getRepository(UserAuditEntity)
			.findOneBy({ id: saved.id });
		expect(persisted).not.toBeNull();
		expect(persisted?.userId).toBe("user-123");
	});
});
