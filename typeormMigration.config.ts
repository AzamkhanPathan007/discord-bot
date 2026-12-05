import { DataSource, type DataSourceOptions } from "typeorm";
import { UserAuditEntity } from "./src/schemas/userAudit.js";
import {
	databasePath,
	migrationsPath,
} from "./src/shared/constant/path.constants.js";

export const dataSourceOptions: DataSourceOptions = {
	type: "better-sqlite3",
	database: databasePath,
	entities: [UserAuditEntity],
	synchronize: false,
	migrationsTableName: "migrations",
	migrations: [migrationsPath],
	extra: {
		journalMode: "WAL",
		synchronous: "NORMAL",
	},
};

export default new DataSource(dataSourceOptions);
