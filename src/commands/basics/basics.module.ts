import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UserAuditEntity } from "../../schemas/userAudit.js";
import { BasicsCommands } from "./basics.commands.js";
import { UserAuditService } from "./basics.service.js";

@Module({
	imports: [TypeOrmModule.forFeature([UserAuditEntity])],
	providers: [BasicsCommands, UserAuditService],
	exports: [UserAuditService],
})
export class BasicsModule {}
