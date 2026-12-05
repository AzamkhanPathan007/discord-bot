import { DataSource, type DataSourceOptions } from "typeorm";
import {
	databasePath,
	migrationsPath,
} from "./src/shared/constant/path.constants.js";

export const dataSourceOptions: DataSourceOptions = {
	type: "better-sqlite3",
	database: databasePath,
	entities: [],
	synchronize: false,
	migrationsTableName: "migrations",
	migrations: [migrationsPath],
	extra: {
		journalMode: "WAL",
		synchronous: "NORMAL",
	},
};

export default new DataSource(dataSourceOptions);
