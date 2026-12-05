export type NodeEnvironment = "development" | "production" | "test";

export interface IEnvironmentVariables {
	NODE_ENV: NodeEnvironment;
	DISCORD_TOKEN: string;
	DISCORD_DEVELOPMENT_GUILD_ID?: string;
}

function readNonEmptyString(
	config: Record<string, unknown>,
	key: string,
): string | undefined {
	const value = config[key];
	return typeof value === "string" && value.trim().length > 0
		? value.trim()
		: undefined;
}

/** Validates required startup environment variables before Nest boots. */
export function validateEnvironment(
	config: Record<string, unknown>,
): IEnvironmentVariables {
	const rawNodeEnv = readNonEmptyString(config, "NODE_ENV") ?? "development";
	if (
		rawNodeEnv !== "development" &&
		rawNodeEnv !== "production" &&
		rawNodeEnv !== "test"
	) {
		throw new Error(
			`Invalid NODE_ENV "${rawNodeEnv}": expected "development", "production", or "test".`,
		);
	}

	const discordToken = readNonEmptyString(config, "DISCORD_TOKEN");
	if (!discordToken) {
		throw new Error("Missing required environment variable DISCORD_TOKEN.");
	}

	const devGuildId = readNonEmptyString(config, "DISCORD_DEVELOPMENT_GUILD_ID");
	if (rawNodeEnv !== "production" && !devGuildId) {
		throw new Error(
			"Missing required environment variable DISCORD_DEVELOPMENT_GUILD_ID for non-production mode.",
		);
	}

	return {
		NODE_ENV: rawNodeEnv,
		DISCORD_TOKEN: discordToken,
		DISCORD_DEVELOPMENT_GUILD_ID: devGuildId,
	};
}
