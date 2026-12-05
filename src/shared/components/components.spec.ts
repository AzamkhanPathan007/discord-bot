import { describe, expect, it } from "@jest/globals";
import { ButtonStyle, ComponentType, TextInputStyle } from "discord.js";
import { paperButton, rockButton, scissorBtn } from "./buttons.js";
import { favColorInput, favHobbiesDescription } from "./inputs.js";
import { rollModalRow } from "./rows.js";

describe("shared Discord UI components", () => {
	it("configures rock, paper, and scissors buttons with primary style", () => {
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
		expect(scissorBtn.toJSON()).toMatchObject({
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

	it("builds rollModalRow with rock, paper, and scissors buttons in order", () => {
		const json = rollModalRow.toJSON();
		expect(json.components).toHaveLength(3);
		expect(json.components.map((c) => "custom_id" in c && c.custom_id)).toEqual(
			["rockBtn", "paperBtn", "scissorBtn"],
		);
	});
});
