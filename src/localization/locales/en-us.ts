export const enUsLocale = {
	"commands.roll.name": "roll",
	"commands.roll.description": "Command to start the Rock, Paper, Scissors!",
	"commands.roll.notYourMatch":
		"Only the Discord Member who started this RPS Match can pick!",
	"embeds.roll.title": "Rock, Paper, Scissors",
	"embeds.roll.prompt": "Choose your move below! Ends <t:{{timestamp}}:R>.",
	"embeds.roll.promptFooter":
		"Only you can click these buttons • {{seconds}}s window",
	"embeds.roll.outcome.win": "🏆 You Win!",
	"embeds.roll.outcome.loss": "💀 You Lose!",
	"embeds.roll.outcome.draw": "🤝 It's a Draw!",
	"embeds.roll.yourMove": "Your Move",
	"embeds.roll.botMove": "Bot Move",
	"embeds.roll.completedFooter": "RPS Match completed",
	"embeds.roll.timeoutTitle": "⏱️ Time's Up!",
	"embeds.roll.timeoutDescription":
		"You didn't pick a move within {{seconds}} seconds.",
	"embeds.roll.expiredFooter": "RPS Match expired",
	"components.roll.rock": "Rock",
	"components.roll.paper": "Paper",
	"components.roll.scissors": "Scissors",
} as const satisfies Record<string, string>;

export type TranslationKey = keyof typeof enUsLocale;
export type LocaleDictionary = Record<TranslationKey, string>;
