import { Module } from "@nestjs/common";
import { BasicsCommands } from "./basics.commands.js";

@Module({
	providers: [BasicsCommands],
})
export class BasicsModule {}
