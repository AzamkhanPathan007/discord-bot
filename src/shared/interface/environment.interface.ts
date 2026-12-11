export type NodeEnvironment = "local" | "development" | "production" | "test";

export interface IEnvironmentVariables {
	NODE_ENV: NodeEnvironment;
	DISCORD_TOKEN: string;
	DISCORD_DEVELOPMENT_GUILD_ID?: string;
	MYSQL_HOST: string;
	MYSQL_PORT: number;
	MYSQL_USER: string;
	MYSQL_PASSWORD: string;
	MYSQL_DATABASE: string;
	REDIS_HOST: string;
	REDIS_PORT: number;
	REDIS_PASSWORD?: string;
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

function readRequiredString(
	config: Record<string, unknown>,
	key: string,
): string {
	const value = readNonEmptyString(config, key);
	if (!value) {
		throw new Error(`Missing required environment variable ${key}.`);
	}
	return value;
}

function readPort(config: Record<string, unknown>, key: string): number {
	const raw = readRequiredString(config, key);
	const port = Number(raw);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(
			`Invalid port environment variable ${key}="${raw}": expected integer 1..65535.`,
		);
	}
	return port;
}

/** Validates required startup environment variables before Nest boots. */
export function validateEnvironment(
	config: Record<string, unknown>,
): IEnvironmentVariables {
	const rawNodeEnv = readNonEmptyString(config, "NODE_ENV") ?? "development";
	if (
		rawNodeEnv !== "local" &&
		rawNodeEnv !== "development" &&
		rawNodeEnv !== "production" &&
		rawNodeEnv !== "test"
	) {
		throw new Error(
			`Invalid NODE_ENV "${rawNodeEnv}": expected "local", "development", "production", or "test".`,
		);
	}

	const discordToken = readRequiredString(config, "DISCORD_TOKEN");
	const devGuildId = readNonEmptyString(config, "DISCORD_DEVELOPMENT_GUILD_ID");
	if (rawNodeEnv !== "production" && !devGuildId) {
		throw new Error(
			"Missing required environment variable DISCORD_DEVELOPMENT_GUILD_ID for non-production mode.",
		);
	}

	const rawMysqlPassword = config.MYSQL_PASSWORD;
	if (typeof rawMysqlPassword !== "string") {
		throw new Error("Missing required environment variable MYSQL_PASSWORD.");
	}

	return {
		NODE_ENV: rawNodeEnv,
		DISCORD_TOKEN: discordToken,
		DISCORD_DEVELOPMENT_GUILD_ID: devGuildId,
		MYSQL_HOST: readRequiredString(config, "MYSQL_HOST"),
		MYSQL_PORT: readPort(config, "MYSQL_PORT"),
		MYSQL_USER: readRequiredString(config, "MYSQL_USER"),
		MYSQL_PASSWORD: rawMysqlPassword,
		MYSQL_DATABASE: readRequiredString(config, "MYSQL_DATABASE"),
		REDIS_HOST: readRequiredString(config, "REDIS_HOST"),
		REDIS_PORT: readPort(config, "REDIS_PORT"),
		REDIS_PASSWORD: readNonEmptyString(config, "REDIS_PASSWORD"),
	};
}
