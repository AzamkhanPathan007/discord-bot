import { enUsLocale, type LocaleDictionary } from "./en-us.js";

export const locales: Record<string, LocaleDictionary> = {
	"en-US": enUsLocale,
};

export type { LocaleDictionary, TranslationKey } from "./en-us.js";
