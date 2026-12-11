import { Global, Module } from "@nestjs/common";
import { UserRegistrationService } from "./user-registration.service.js";

@Global()
@Module({
	providers: [UserRegistrationService],
	exports: [UserRegistrationService],
})
export class EconomyModule {}
