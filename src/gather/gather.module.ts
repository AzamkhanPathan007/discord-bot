import { Module } from "@nestjs/common";
import { GatherCommands } from "./gather.commands.js";
import { GatherService } from "./gather.service.js";

@Module({
	providers: [GatherService, GatherCommands],
	exports: [GatherService],
})
export class GatherModule {}
