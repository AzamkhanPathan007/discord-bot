import { describe, expect, it } from "@jest/globals";
import { ComponentType, TextInputStyle } from "discord.js";
import { favColorInput, favHobbiesDescription } from "./inputs.js";

describe("shared Discord UI components", () => {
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
});
