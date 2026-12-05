import { TextInputBuilder } from "@discordjs/builders";
import { ComponentType, TextInputStyle } from "discord.js";

export const favColorInput = new TextInputBuilder({
	custom_id: "my_color",
	label: "My Favourite Color",
	style: TextInputStyle.Short,
	type: ComponentType.TextInput,
});

export const favHobbiesDescription = new TextInputBuilder({
	custom_id: "my_hobbies_desc",
	label: "My Favourite Hobbies",
	style: TextInputStyle.Paragraph,
	type: ComponentType.TextInput,
});
