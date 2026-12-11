import { Module } from "@nestjs/common";
import { CraftModule } from "../craft/craft.module.js";
import { InventoryCommands } from "./inventory.commands.js";
import { InventoryService } from "./inventory.service.js";

@Module({
	imports: [CraftModule],
	providers: [InventoryService, InventoryCommands],
	exports: [InventoryService],
})
export class InventoryModule {}
