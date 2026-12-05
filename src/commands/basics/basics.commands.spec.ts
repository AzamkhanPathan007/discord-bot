import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import {
	DefaultLocalizationAdapter,
	type TranslationFn,
} from "@necord/localization";
import { Test } from "@nestjs/testing";
import { ComponentType, MessageFlags } from "discord.js";
import { locales } from "../../localization/locales/index.js";
import { BasicsCommands } from "./basics.commands.js";
import { UserAuditService } from "./basics.service.js";

describe("BasicsCommands", () => {
	let commands: BasicsCommands;

	beforeEach(async () => {
		const moduleRef = await Test.createTestingModule({
			providers: [
				BasicsCommands,
				{
					provide: UserAuditService,
					useValue: { saveUserAudit: jest.fn() },
				},
			],
		}).compile();

		commands = moduleRef.get(BasicsCommands);
	});

	function flushPromises() {
		return new Promise((resolve) => setImmediate(resolve));
	}

	function createTranslator(locale = "en-US"): TranslationFn {
		const adapter = new DefaultLocalizationAdapter({
			fallbackLocale: "en-US",
			locales,
		});
		return (key: string, ...args: unknown[]) =>
			adapter.getTranslation(
				key,
				locale,
				args[0] as Record<string, string> | undefined,
			);
	}

	function createMockInteraction(withChannel = true) {
		const collector = new EventEmitter();
		const createMessageComponentCollector = jest
			.fn()
			.mockReturnValue(collector);
		const reply = jest.fn<() => Promise<string>>().mockResolvedValue("replied");
		const followUp = jest
			.fn<() => Promise<string>>()
			.mockResolvedValue("followed-up");

		const interaction = {
			user: { id: "user-1" },
			channel: withChannel ? { createMessageComponentCollector } : null,
			reply,
			followUp,
		};

		return {
			interaction,
			collector,
			createMessageComponentCollector,
			reply,
			followUp,
		};
	}

	it("replies with roll prompt and components", async () => {
		const { interaction, reply, createMessageComponentCollector } =
			createMockInteraction();

		const result = await commands.onRoll(
			[interaction as never],
			createTranslator(),
		);

		expect(result).toBe("replied");
		expect(reply).toHaveBeenCalledWith({
			content: "Please Select a options you have 15secs!",
			components: [expect.anything()],
		});
		const replyPayload = (
			reply.mock.calls[0] as unknown as [
				{
					components: Array<{
						toJSON: () => {
							components: Array<{ custom_id?: string; label?: string }>;
						};
					}>;
				},
			]
		)[0];
		expect(
			replyPayload.components[0].toJSON().components.map((c) => ({
				custom_id: c.custom_id,
				label: c.label,
			})),
		).toEqual([
			{ custom_id: "rockBtn", label: "Rock" },
			{ custom_id: "paperBtn", label: "Paper" },
			{ custom_id: "scissorBtn", label: "Scissors" },
		]);
		expect(createMessageComponentCollector).toHaveBeenCalledWith(
			expect.objectContaining({
				componentType: ComponentType.Button,
				time: 15000,
			}),
		);
	});

	it("falls back to en-US when resolving an unsupported locale", async () => {
		const { interaction, reply } = createMockInteraction();

		await commands.onRoll([interaction as never], createTranslator("fr"));

		expect(reply).toHaveBeenCalledWith({
			content: "Please Select a options you have 15secs!",
			components: [expect.anything()],
		});
	});

	it("handles missing channel gracefully", async () => {
		const { interaction, reply } = createMockInteraction(false);

		const result = await commands.onRoll(
			[interaction as never],
			createTranslator(),
		);

		expect(result).toBe("replied");
		expect(reply).toHaveBeenCalledTimes(1);
	});

	it("filters button interactions to the command invoker", async () => {
		const { interaction, createMessageComponentCollector } =
			createMockInteraction();

		await commands.onRoll([interaction as never], createTranslator());

		const options = createMessageComponentCollector.mock.calls[0][0] as {
			filter: (i: { user: { id: string } }) => boolean;
		};
		expect(options.filter({ user: { id: "user-1" } })).toBe(true);
		expect(options.filter({ user: { id: "other-user" } })).toBe(false);
	});

	it.each([
		["paperBtn", "You selected Paper"],
		["scissorBtn", "You selected Scissors"],
		["rockBtn", "You selected Rock"],
	])(
		"replies ephemerally when %s is collected",
		async (customId, expectedContent) => {
			const { interaction, collector } = createMockInteraction();
			await commands.onRoll([interaction as never], createTranslator());

			const buttonInteraction = {
				customId,
				reply: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
			};

			collector.emit("collect", buttonInteraction);
			await new Promise((resolve) => setImmediate(resolve));

			expect(buttonInteraction.reply).toHaveBeenCalledWith({
				content: expectedContent,
				flags: MessageFlags.Ephemeral,
			});
		},
	);

	it("ignores unknown button customIds on collect", async () => {
		const { interaction, collector } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		const buttonInteraction = {
			customId: "unknownBtn",
			reply: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
		};

		collector.emit("collect", buttonInteraction);
		await flushPromises();

		expect(buttonInteraction.reply).not.toHaveBeenCalled();
	});

	it("sends timeout followUp when collector ends with zero selections", async () => {
		const { interaction, collector, followUp } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		collector.emit("end", { size: 0 });
		await flushPromises();

		expect(followUp).toHaveBeenCalledWith({
			content: "Time up you didn't selected anything for 15secs!",
		});
	});

	it("does not send timeout followUp when at least one selection was collected", async () => {
		const { interaction, collector, followUp } = createMockInteraction();
		await commands.onRoll([interaction as never], createTranslator());

		collector.emit("end", { size: 1 });
		await flushPromises();

		expect(followUp).not.toHaveBeenCalled();
	});
});
