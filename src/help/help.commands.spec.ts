import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { MessageFlags } from "discord.js";
import { HelpCommands } from "./help.commands.js";
import { HELP_TOPICS } from "./help.data.js";

describe("HelpCommands", () => {
	let commands: HelpCommands;

	beforeEach(async () => {
		const moduleRef = await Test.createTestingModule({
			providers: [HelpCommands],
		}).compile();

		commands = moduleRef.get(HelpCommands);
	});

	it("replies ephemerally with Overview guide and 6-topic select menu by default", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();
		await commands.onHelp([{ reply } as never], {});

		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({
				flags: MessageFlags.Ephemeral,
				embeds: [expect.anything()],
				components: [expect.anything()],
			}),
		);

		const payload = reply.mock.calls[0]?.[0] as {
			embeds: Array<{ toJSON(): { title?: string } }>;
			components: Array<{
				toJSON(): {
					components: Array<{ custom_id: string; options: unknown[] }>;
				};
			}>;
		};
		expect(payload.embeds[0]?.toJSON().title).toContain("How to Play");
		const select = payload.components[0]?.toJSON().components[0];
		expect(select?.custom_id).toBe("help:topic");
		expect(select?.options).toHaveLength(HELP_TOPICS.length);
	});

	it("renders a specific command topic and switches topics via select menu", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();
		await commands.onHelp([{ reply } as never], { topic: "market" });

		const replyPayload = reply.mock.calls[0]?.[0] as {
			embeds: Array<{ toJSON(): { title?: string } }>;
		};
		expect(replyPayload.embeds[0]?.toJSON().title).toContain("/market");

		const update = jest.fn<(...args: unknown[]) => Promise<void>>();
		await commands.onSelectTopic([{ update } as never], ["contracts"]);
		const updatePayload = update.mock.calls[0]?.[0] as {
			embeds: Array<{ toJSON(): { title?: string } }>;
		};
		expect(updatePayload.embeds[0]?.toJSON().title).toContain("/contracts");
	});

	it("keeps all guide pages free of technical jargon", () => {
		const forbidden = ["Redis", "MySQL", "Kysely", "TypeORM", "Lua", "ACID"];
		for (const topic of HELP_TOPICS) {
			const text = [
				topic.title,
				topic.description,
				...topic.fields.flatMap((f) => [f.name, f.value]),
			].join(" ");
			for (const word of forbidden) {
				expect(text).not.toContain(word);
			}
		}
	});
});
