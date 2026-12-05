import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { UserAuditEntity } from "../../schemas/userAudit.js";
import { UserAuditService } from "./basics.service.js";

describe("UserAuditService", () => {
	let service: UserAuditService;
	const mockRepo = {
		save: jest.fn<(payload: unknown) => Promise<UserAuditEntity>>(),
	};

	beforeEach(async () => {
		mockRepo.save.mockReset();

		const moduleRef = await Test.createTestingModule({
			providers: [
				UserAuditService,
				{
					provide: getRepositoryToken(UserAuditEntity),
					useValue: mockRepo,
				},
			],
		}).compile();

		service = moduleRef.get(UserAuditService);
	});

	it("delegates saveUserAudit to repository.save and returns the saved entity", async () => {
		const savedEntity: UserAuditEntity = { id: 1, userId: "discord-42" };
		mockRepo.save.mockResolvedValue(savedEntity);

		const result = await service.saveUserAudit({ userId: "discord-42" });

		expect(mockRepo.save).toHaveBeenCalledWith({ userId: "discord-42" });
		expect(result).toEqual(savedEntity);
	});
});
