import { afterEach, describe, expect, it, jest } from "@jest/globals";
import type { ArgumentsHost } from "@nestjs/common";
import { Logger } from "@nestjs/common";
import { MessageFlags } from "discord.js";
import { GlobalExceptionFilter } from "./globalException.filter.js";

function createMockHost(args: unknown[] = []): ArgumentsHost {
	return {
		getArgs: () => args,
	} as unknown as ArgumentsHost;
}

describe("GlobalExceptionFilter", () => {
	afterEach(() => {
		jest.restoreAllMocks();
	});

	it("logs Error name, message, and stack trace", async () => {
		const errorSpy = jest
			.spyOn(Logger.prototype, "error")
			.mockImplementation(() => undefined);
		const filter = new GlobalExceptionFilter();
		const error = new TypeError("Invalid payload");

		await filter.catch(error, createMockHost());

		expect(errorSpy).toHaveBeenCalledWith(
			"Unhandled TypeError: Invalid payload",
			error.stack,
		);
	});

	it("logs non-Error thrown values safely without throwing", async () => {
		const errorSpy = jest
			.spyOn(Logger.prototype, "error")
			.mockImplementation(() => undefined);
		const filter = new GlobalExceptionFilter();

		await filter.catch("boom", createMockHost());

		expect(errorSpy).toHaveBeenCalledWith(
			"Unhandled non-Error exception: boom",
		);
	});

	it("replies ephemerally to an unreplied Discord interaction", async () => {
		jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
		const reply = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);
		const followUp = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);
		const filter = new GlobalExceptionFilter();

		await filter.catch(
			new Error("fail"),
			createMockHost([
				{
					isRepliable: () => true,
					replied: false,
					deferred: false,
					reply,
					followUp,
				},
			]),
		);

		expect(reply).toHaveBeenCalledWith({
			content: "Something went wrong while processing that command.",
			flags: MessageFlags.Ephemeral,
		});
		expect(followUp).not.toHaveBeenCalled();
	});

	it("uses followUp when the Discord interaction was already replied or deferred", async () => {
		jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
		const reply = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);
		const followUp = jest
			.fn<(...args: unknown[]) => Promise<void>>()
			.mockResolvedValue(undefined);
		const filter = new GlobalExceptionFilter();

		await filter.catch(
			new Error("fail"),
			createMockHost([
				{
					isRepliable: () => true,
					replied: false,
					deferred: true,
					reply,
					followUp,
				},
			]),
		);

		expect(followUp).toHaveBeenCalledWith({
			content: "Something went wrong while processing that command.",
			flags: MessageFlags.Ephemeral,
		});
		expect(reply).not.toHaveBeenCalled();
	});

	it("logs a warning if sending the fallback reply fails", async () => {
		jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
		const warnSpy = jest
			.spyOn(Logger.prototype, "warn")
			.mockImplementation(() => undefined);
		const filter = new GlobalExceptionFilter();

		await filter.catch(
			new Error("fail"),
			createMockHost([
				{
					isRepliable: () => true,
					replied: false,
					deferred: false,
					reply: jest
						.fn<() => Promise<void>>()
						.mockRejectedValue(new Error("Unknown Interaction")),
					followUp: jest.fn(),
				},
			]),
		);

		expect(warnSpy).toHaveBeenCalledWith(
			"Failed to send error fallback to Discord Member",
			expect.any(Error),
		);
	});
});
