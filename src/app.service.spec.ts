import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	jest,
} from "@jest/globals";
import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AppService } from "./app.service.js";

describe("AppService", () => {
	let service: AppService;

	beforeEach(async () => {
		const moduleRef = await Test.createTestingModule({
			providers: [AppService],
		}).compile();

		service = moduleRef.get(AppService);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it("logs bot username on clientReady", () => {
		const logSpy = jest
			.spyOn(Logger.prototype, "log")
			.mockImplementation(() => undefined);

		service.onReady([{ user: { username: "MyBot" } } as never]);

		expect(logSpy).toHaveBeenCalledWith("Bot logged in as MyBot");
	});

	it("logs warnings on warn event", () => {
		const warnSpy = jest
			.spyOn(Logger.prototype, "warn")
			.mockImplementation(() => undefined);

		service.onWarn(["Rate limit approaching"]);

		expect(warnSpy).toHaveBeenCalledWith("Rate limit approaching");
	});

	it("logs errors on error event", () => {
		const errorSpy = jest
			.spyOn(Logger.prototype, "error")
			.mockImplementation(() => undefined);
		const err = new Error("Gateway disconnect");

		service.onError([err]);

		expect(errorSpy).toHaveBeenCalledWith(err);
	});
});
