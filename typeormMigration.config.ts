import { join } from "node:path";
import { DataSource, type DataSourceOptions } from "typeorm";
import { validateEnvironment } from "./src/shared/interface/environment.interface.js";

try {
	process.loadEnvFile?.();
} catch {
	// .env may not exist when env vars are injected directly
}

const env = validateEnvironment(process.env);

export const dataSourceOptions: DataSourceOptions = {
	type: "mysql",
	host: env.MYSQL_HOST,
	port: env.MYSQL_PORT,
	username: env.MYSQL_USER,
	password: env.MYSQL_PASSWORD,
	database: env.MYSQL_DATABASE,
	charset: "utf8mb4",
	entities: [
		join(
			import.meta.dirname,
			"src",
			"database",
			"entities",
			"*.entity{.ts,.js}",
		),
	],
	synchronize: false,
	migrationsTableName: "migrations",
	migrations: [join(import.meta.dirname, "database", "migrations/*{.ts,.js}")],
};

export default new DataSource(dataSourceOptions);
