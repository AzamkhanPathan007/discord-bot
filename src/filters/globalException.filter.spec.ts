import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { Logger } from "@nestjs/common";
import { GlobalExceptionFilter } from "./globalException.filter.js";

describe("GlobalExceptionFilter", () => {
	afterEach(() => {
		jest.restoreAllMocks();
	});

	it("logs exception name and stack trace", () => {
		const errorSpy = jest
			.spyOn(Logger.prototype, "error")
			.mockImplementation(() => undefined);
		const filter = new GlobalExceptionFilter();
		const error = new TypeError("Invalid payload");

		filter.catch(error);

		expect(errorSpy).toHaveBeenCalledWith(
			"An unknown Error occurred ==> TypeError\n",
			error.stack,
		);
	});
});
