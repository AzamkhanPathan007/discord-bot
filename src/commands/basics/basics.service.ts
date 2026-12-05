import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import type { DeepPartial, Repository } from "typeorm";
import { UserAuditEntity } from "../../schemas/userAudit.js";

@Injectable()
export class UserAuditService {
	constructor(
    @InjectRepository(UserAuditEntity)
    private readonly userAuditRepo: Repository<UserAuditEntity>,
  ) {}

	saveUserAudit(payload: DeepPartial<UserAuditEntity>) {
		return this.userAuditRepo.save(payload);
	}
}
