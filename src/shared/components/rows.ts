import { ActionRowBuilder, type ButtonBuilder } from "discord.js";
import { paperButton, rockButton, scissorBtn } from "./buttons.js";

export const rollModalRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
	rockButton,
	paperButton,
	scissorBtn,
);
