import { randomUUID } from "node:crypto";
import {
	Injectable,
	Logger,
	type OnModuleDestroy,
	type OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createClient, type RedisClientType } from "redis";
import type { IEnvironmentVariables } from "../shared/interface/environment.interface.js";

export const REDIS_PREFIX = "embervale:";

export class RedisUnavailableError extends Error {
	public constructor(
		message = "Redis is temporarily unavailable.",
		options?: ErrorOptions,
	) {
		super(message, options);
		this.name = "RedisUnavailableError";
	}
}

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
	return redis.call("DEL", KEYS[1])
end
return 0
`;

const JOIN_LOBBY_LUA = `
if redis.call("EXISTS", KEYS[1]) == 0 then
	return -1
end
if redis.call("SISMEMBER", KEYS[1], ARGV[1]) == 1 then
	return 0
end
if redis.call("SCARD", KEYS[1]) >= tonumber(ARGV[2]) then
	return -2
end
redis.call("SADD", KEYS[1], ARGV[1])
return 1
`;

export type LobbyJoinResult = "JOINED" | "ALREADY_JOINED" | "EXPIRED" | "FULL";

const LOBBY_JOIN_CODES = new Map<number, LobbyJoinResult>([
	[1, "JOINED"],
	[0, "ALREADY_JOINED"],
	[-2, "FULL"],
]);

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
	private readonly logger = new Logger(RedisService.name);
	private readonly client: RedisClientType;

	public constructor(
		configService: ConfigService<IEnvironmentVariables, true>,
	) {
		const host = configService.get("REDIS_HOST", { infer: true });
		const port = configService.get("REDIS_PORT", { infer: true });
		const password = configService.get("REDIS_PASSWORD", { infer: true });

		this.client = createClient({
			socket: { host, port },
			...(password ? { password } : {}),
		});

		this.client.on("error", (error: unknown) => {
			this.logger.error("Redis client error", error);
		});
	}

	public async onModuleInit(): Promise<void> {
		try {
			await this.client.connect();
		} catch (error) {
			this.logger.warn(
				"Initial Redis connection failed; will fail-closed",
				error,
			);
		}
	}

	public async onModuleDestroy(): Promise<void> {
		if (this.client.isOpen) {
			await this.client.quit();
		}
	}

	private async executeWithPrefix<T>(
		key: string,
		operation: (fullKey: string) => Promise<T>,
	): Promise<T> {
		if (!this.client.isReady) {
			throw new RedisUnavailableError();
		}
		try {
			return await operation(`${REDIS_PREFIX}${key}`);
		} catch (error) {
			throw new RedisUnavailableError("Redis operation failed.", {
				cause: error,
			});
		}
	}

	public async getCooldownRemainingSeconds(key: string): Promise<number> {
		return this.executeWithPrefix(key, async (fullKey) => {
			const ttl = await this.client.ttl(fullKey);
			return Math.max(ttl, 0);
		});
	}

	public async setCooldown(key: string, ttlSeconds: number): Promise<void> {
		await this.executeWithPrefix(key, async (fullKey) => {
			await this.client.set(fullKey, "1", { EX: ttlSeconds });
		});
	}

	public async acquireLock(key: string, ttlMs: number): Promise<string | null> {
		const token = randomUUID();
		return this.executeWithPrefix(key, async (fullKey) => {
			const result = await this.client.set(fullKey, token, {
				NX: true,
				PX: ttlMs,
			});
			return result === "OK" ? token : null;
		});
	}

	public async releaseLock(key: string, token: string): Promise<void> {
		if (!this.client.isReady) {
			return;
		}
		try {
			await this.client.eval(RELEASE_LOCK_LUA, {
				keys: [`${REDIS_PREFIX}${key}`],
				arguments: [token],
			});
		} catch (error) {
			this.logger.warn(`Failed to release Redis lock ${key}`, error);
		}
	}

	public async createLobby(
		key: string,
		hostUserId: string,
		ttlSeconds: number,
	): Promise<void> {
		await this.executeWithPrefix(key, async (fullKey) => {
			await this.client
				.multi()
				.sAdd(fullKey, hostUserId)
				.expire(fullKey, ttlSeconds)
				.exec();
		});
	}

	public async joinLobby(
		key: string,
		userId: string,
		maxMembers: number,
	): Promise<LobbyJoinResult> {
		return this.executeWithPrefix(key, async (fullKey) => {
			const code = Number(
				await this.client.eval(JOIN_LOBBY_LUA, {
					keys: [fullKey],
					arguments: [userId, String(maxMembers)],
				}),
			);
			return LOBBY_JOIN_CODES.get(code) ?? "EXPIRED";
		});
	}

	public async getLobbyMembers(key: string): Promise<string[]> {
		return this.executeWithPrefix(key, async (fullKey) =>
			this.client.sMembers(fullKey),
		);
	}

	public async removeFromLobby(key: string, userId: string): Promise<void> {
		if (!this.client.isReady) {
			return;
		}
		try {
			await this.client.sRem(`${REDIS_PREFIX}${key}`, userId);
		} catch (error) {
			this.logger.warn(`Failed to remove ${userId} from lobby ${key}`, error);
		}
	}
}
