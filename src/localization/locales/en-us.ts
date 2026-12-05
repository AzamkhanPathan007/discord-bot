export const enUsLocale = {
	"commands.roll.name": "roll",
	"commands.roll.description": "Command to start the Rock, Paper, Scissors!",
	"commands.roll.prompt": "Please Select a options you have 15secs!",
	"commands.roll.win":
		"You chose {{userChoice}}, I chose {{botChoice}}. You win!",
	"commands.roll.loss":
		"You chose {{userChoice}}, I chose {{botChoice}}. You lose!",
	"commands.roll.draw":
		"You chose {{userChoice}}, I chose {{botChoice}}. It's a draw!",
	"commands.roll.notYourMatch":
		"Only the Discord Member who started this RPS Match can pick!",
	"commands.roll.timeout": "Time up you didn't selected anything for 15secs!",
	"components.roll.rock": "Rock",
	"components.roll.paper": "Paper",
	"components.roll.scissors": "Scissors",
} as const satisfies Record<string, string>;

export type TranslationKey = keyof typeof enUsLocale;
export type LocaleDictionary = Record<TranslationKey, string>;
