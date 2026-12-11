import { join } from "node:path";
import { DataSource, type DataSourceOptions } from "typeorm";

try {
	process.loadEnvFile?.();
} catch {
	// .env may not exist in CI or when env vars are injected directly
}

export const dataSourceOptions: DataSourceOptions = {
	type: "mysql",
	host: process.env.MYSQL_HOST ?? "127.0.0.1",
	port: Number(process.env.MYSQL_PORT ?? 3306),
	username: process.env.MYSQL_USER ?? "root",
	password: process.env.MYSQL_PASSWORD ?? "",
	database: process.env.MYSQL_DATABASE ?? "embervale",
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
