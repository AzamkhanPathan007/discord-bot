import { describe, expect, it } from "@jest/globals";
import {
	DefaultLocalizationAdapter,
	type TranslationFn,
} from "@necord/localization";
import { ButtonStyle, ComponentType, TextInputStyle } from "discord.js";
import { locales } from "../../localization/locales/index.js";
import { createRollButtons } from "./buttons.js";
import { favColorInput, favHobbiesDescription } from "./inputs.js";
import { createRollActionRow } from "./rows.js";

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

describe("shared Discord UI components", () => {
	it("configures rock, paper, and scissors buttons with localized labels and primary style", () => {
		const { rockButton, paperButton, scissorButton } = createRollButtons(
			createTranslator(),
		);

		expect(rockButton.toJSON()).toMatchObject({
			custom_id: "rockBtn",
			label: "Rock",
			style: ButtonStyle.Primary,
		});
		expect(paperButton.toJSON()).toMatchObject({
			custom_id: "paperBtn",
			label: "Paper",
			style: ButtonStyle.Primary,
		});
		expect(scissorButton.toJSON()).toMatchObject({
			custom_id: "scissorBtn",
			label: "Scissors",
			style: ButtonStyle.Primary,
		});
	});

	it("configures text inputs with expected IDs, labels, and styles", () => {
		expect(favColorInput.toJSON()).toMatchObject({
			custom_id: "my_color",
			label: "My Favourite Color",
			style: TextInputStyle.Short,
			type: ComponentType.TextInput,
		});
		expect(favHobbiesDescription.toJSON()).toMatchObject({
			custom_id: "my_hobbies_desc",
			label: "My Favourite Hobbies",
			style: TextInputStyle.Paragraph,
			type: ComponentType.TextInput,
		});
	});

	it("builds roll action row with localized rock, paper, and scissors buttons in order", () => {
		const json = createRollActionRow(createTranslator()).toJSON();
		expect(json.components).toHaveLength(3);
		expect(
			json.components.map((c) => ({
				custom_id: "custom_id" in c ? c.custom_id : undefined,
				label: "label" in c ? c.label : undefined,
				style: "style" in c ? c.style : undefined,
			})),
		).toEqual([
			{ custom_id: "rockBtn", label: "Rock", style: ButtonStyle.Primary },
			{ custom_id: "paperBtn", label: "Paper", style: ButtonStyle.Primary },
			{
				custom_id: "scissorBtn",
				label: "Scissors",
				style: ButtonStyle.Primary,
			},
		]);
	});
});
