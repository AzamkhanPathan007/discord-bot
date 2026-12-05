import { join } from "node:path";

export const databasePath = join(
	import.meta.dirname,
	"..",
	"..",
	"..",
	"database",
	"test.db",
);

export const migrationsPath = join(
	import.meta.dirname,
	"..",
	"..",
	"..",
	"database",
	"migrations/*{.ts,.js}",
);
