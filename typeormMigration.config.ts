import { join } from "node:path";
import { DataSource, type DataSourceOptions } from "typeorm";

export const dataSourceOptions: DataSourceOptions = {
	type: "better-sqlite3",
	database: join(import.meta.dirname, "database", "test.db"),
	entities: [],
	synchronize: false,
	migrationsTableName: "migrations",
	migrations: [join(import.meta.dirname, "database", "migrations/*{.ts,.js}")],
	extra: {
		journalMode: "WAL",
		synchronous: "NORMAL",
	},
};

export default new DataSource(dataSourceOptions);
