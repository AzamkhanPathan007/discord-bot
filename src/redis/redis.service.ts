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
	public constructor(message = "Redis is temporarily unavailable.") {
		super(message);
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

	private assertReady(): void {
		if (!this.client.isReady) {
			throw new RedisUnavailableError();
		}
	}

	public async getCooldownRemainingSeconds(key: string): Promise<number> {
		this.assertReady();
		try {
			const ttl = await this.client.ttl(`${REDIS_PREFIX}${key}`);
			return Math.max(ttl, 0);
		} catch {
			throw new RedisUnavailableError();
		}
	}

	public async setCooldown(key: string, ttlSeconds: number): Promise<void> {
		this.assertReady();
		try {
			await this.client.set(`${REDIS_PREFIX}${key}`, "1", { EX: ttlSeconds });
		} catch {
			throw new RedisUnavailableError();
		}
	}

	public async acquireLock(key: string, ttlMs: number): Promise<string | null> {
		this.assertReady();
		const token = randomUUID();
		try {
			const result = await this.client.set(`${REDIS_PREFIX}${key}`, token, {
				NX: true,
				PX: ttlMs,
			});
			return result === "OK" ? token : null;
		} catch {
			throw new RedisUnavailableError();
		}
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
		this.assertReady();
		const fullKey = `${REDIS_PREFIX}${key}`;
		try {
			await this.client.sAdd(fullKey, hostUserId);
			await this.client.expire(fullKey, ttlSeconds);
		} catch {
			throw new RedisUnavailableError();
		}
	}

	public async joinLobby(
		key: string,
		userId: string,
		maxMembers: number,
	): Promise<LobbyJoinResult> {
		this.assertReady();
		try {
			const code = Number(
				await this.client.eval(JOIN_LOBBY_LUA, {
					keys: [`${REDIS_PREFIX}${key}`],
					arguments: [userId, String(maxMembers)],
				}),
			);
			if (code === 1) return "JOINED";
			if (code === 0) return "ALREADY_JOINED";
			if (code === -2) return "FULL";
			return "EXPIRED";
		} catch {
			throw new RedisUnavailableError();
		}
	}

	public async getLobbyMembers(key: string): Promise<string[]> {
		this.assertReady();
		try {
			return await this.client.sMembers(`${REDIS_PREFIX}${key}`);
		} catch {
			throw new RedisUnavailableError();
		}
	}
}
