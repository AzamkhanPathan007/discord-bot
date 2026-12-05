import { ButtonBuilder, ButtonStyle } from "discord.js";

export const rockButton = new ButtonBuilder()
	.setCustomId("rockBtn")
	.setLabel("Rock")
	.setStyle(ButtonStyle.Primary);

export const paperButton = new ButtonBuilder()
	.setCustomId("paperBtn")
	.setLabel("Paper")
	.setStyle(ButtonStyle.Primary);

export const scissorBtn = new ButtonBuilder()
	.setCustomId("scissorBtn")
	.setLabel("Scissors")
	.setStyle(ButtonStyle.Primary);
