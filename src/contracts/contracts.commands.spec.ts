import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { MessageFlags } from "discord.js";
import { ContractsCommands } from "./contracts.commands.js";
import { ContractAutocompleteInterceptor } from "./contracts.interceptor.js";
import { ContractsService } from "./contracts.service.js";

describe("ContractsCommands", () => {
	let commands: ContractsCommands;
	let mockContractsService: {
		searchActiveContracts: jest.Mock<ContractsService["searchActiveContracts"]>;
		viewContracts: jest.Mock<ContractsService["viewContracts"]>;
		contribute: jest.Mock<ContractsService["contribute"]>;
		claimAllRewards: jest.Mock<ContractsService["claimAllRewards"]>;
	};

	beforeEach(async () => {
		mockContractsService = {
			searchActiveContracts:
				jest.fn<ContractsService["searchActiveContracts"]>(),
			viewContracts: jest.fn<ContractsService["viewContracts"]>(),
			contribute: jest.fn<ContractsService["contribute"]>(),
			claimAllRewards: jest.fn<ContractsService["claimAllRewards"]>(),
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				ContractsCommands,
				ContractAutocompleteInterceptor,
				{
					provide: ContractsService,
					useValue: mockContractsService,
				},
			],
		}).compile();

		commands = moduleRef.get(ContractsCommands);
	});

	it("displays active contracts and unclaimed reward count in /contracts view", async () => {
		mockContractsService.viewContracts.mockResolvedValue({
			activeContracts: [
				{
					id: "1",
					title: "Royal Foundry: 5,000 Steel Ingots",
					targetItemName: "Steel Ingot",
					targetQty: 5000,
					currentQty: 1250,
					rewardCoinPool: 50000,
					rewardBlueprintName: "Blueprint: Steel Pickaxe",
					endsAt: new Date("2026-12-14T00:00:00.000Z"),
				},
			],
			unclaimedCount: 1,
		});
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		await commands.onView([{ user: { id: "user-1" }, reply } as never]);

		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({ embeds: [expect.anything()] }),
		);
	});

	it("handles /contracts contribute clamped completion and errors", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		mockContractsService.contribute.mockResolvedValueOnce({
			ok: false,
			reason: "INSUFFICIENT_ITEMS",
		});
		await commands.onContribute([{ user: { id: "user-1" }, reply } as never], {
			contract_id: "1",
			quantity: 100,
		});
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);

		mockContractsService.contribute.mockResolvedValueOnce({
			ok: true,
			contractTitle: "Royal Foundry: 5,000 Steel Ingots",
			acceptedQty: 50,
			currentQty: 5000,
			targetQty: 5000,
			completedNow: true,
		});
		await commands.onContribute([{ user: { id: "user-1" }, reply } as never], {
			contract_id: "1",
			quantity: 200,
		});
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({ embeds: [expect.anything()] }),
		);
	});

	it("handles /contracts claim when empty vs rewarded", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		mockContractsService.claimAllRewards.mockResolvedValueOnce([]);
		await commands.onClaim([{ user: { id: "user-1" }, reply } as never]);
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);

		mockContractsService.claimAllRewards.mockResolvedValueOnce([
			{
				title: "Royal Foundry: 5,000 Steel Ingots",
				coins: 5000,
				blueprintName: "Blueprint: Steel Pickaxe",
			},
		]);
		await commands.onClaim([{ user: { id: "user-1" }, reply } as never]);
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({ embeds: [expect.anything()] }),
		);
	});
});
