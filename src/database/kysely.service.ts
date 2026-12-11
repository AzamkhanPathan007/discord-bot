import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Kysely, MysqlDialect, type Transaction } from "kysely";
import { createPool, type Pool } from "mysql2";
import type { IEnvironmentVariables } from "../shared/interface/environment.interface.js";
import type { EmbervaleDatabase } from "./kysely.types.js";

const DEADLOCK_ERRNO = 1213;
const MAX_DEADLOCK_ATTEMPTS = 3;

function isDeadlockError(error: unknown): boolean {
	if (typeof error !== "object" || error === null) {
		return false;
	}
	const errno = "errno" in error ? error.errno : undefined;
	const code = "code" in error ? error.code : undefined;
	return errno === DEADLOCK_ERRNO || code === "ER_LOCK_DEADLOCK";
}

@Injectable()
export class KyselyService implements OnModuleDestroy {
	public readonly db: Kysely<EmbervaleDatabase>;
	private readonly pool: Pool;

	public constructor(
		configService: ConfigService<IEnvironmentVariables, true>,
	) {
		this.pool = createPool({
			host: configService.get("MYSQL_HOST", { infer: true }),
			port: configService.get("MYSQL_PORT", { infer: true }),
			user: configService.get("MYSQL_USER", { infer: true }),
			password: configService.get("MYSQL_PASSWORD", { infer: true }),
			database: configService.get("MYSQL_DATABASE", { infer: true }),
			charset: "utf8mb4",
			waitForConnections: true,
			connectionLimit: 10,
		});

		this.db = new Kysely<EmbervaleDatabase>({
			dialect: new MysqlDialect({
				pool: this.pool,
			}),
		});
	}

	/** Runs an ACID transaction and retries up to 3 times on MySQL ER_LOCK_DEADLOCK (1213). */
	public async transaction<T>(
		fn: (trx: Transaction<EmbervaleDatabase>) => Promise<T>,
	): Promise<T> {
		let lastError: unknown;
		for (let attempt = 1; attempt <= MAX_DEADLOCK_ATTEMPTS; attempt++) {
			try {
				return await this.db.transaction().execute(fn);
			} catch (error) {
				lastError = error;
				if (!isDeadlockError(error) || attempt === MAX_DEADLOCK_ATTEMPTS) {
					throw error;
				}
			}
		}
		throw lastError;
	}

	public async onModuleDestroy(): Promise<void> {
		await this.db.destroy();
	}
}
