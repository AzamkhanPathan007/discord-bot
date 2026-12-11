export const enUsLocale = {
	"errors.redisUnavailable":
		"Embervale's fast state service is temporarily unavailable. Please try again in a moment.",
	"errors.notOwner": "Only the User who opened this menu can interact with it.",
	"errors.generic": "Something went wrong while processing your request.",
} as const satisfies Record<string, string>;

export type TranslationKey = keyof typeof enUsLocale;
export type LocaleDictionary = Record<TranslationKey, string>;
