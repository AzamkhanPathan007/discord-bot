import { ConfigService } from "@nestjs/config";
import type { IEnvironmentVariables } from "../../shared/interface/environment.interface.js";
import { validateEnvironment } from "../../shared/interface/environment.interface.js";
import { KyselyService } from "../kysely.service.js";
import { CatalogSeederService } from "./catalog.seeder.js";

try {
	process.loadEnvFile?.();
} catch {
	// .env may not exist when env vars are injected directly
}

const env = validateEnvironment(process.env);
const configService = new ConfigService<IEnvironmentVariables, true>(env);
const kysely = new KyselyService(configService);
const seeder = new CatalogSeederService(kysely, configService);

try {
	await seeder.seedAll();
	console.log("Embervale catalog seed completed.");
} finally {
	await kysely.onModuleDestroy();
}
