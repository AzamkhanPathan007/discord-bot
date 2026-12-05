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
import { AppModule } from "../src/app.module.js";
import { AppService } from "../src/app.service.js";
import { BasicsCommands } from "../src/commands/basics/basics.commands.js";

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
	});
});
