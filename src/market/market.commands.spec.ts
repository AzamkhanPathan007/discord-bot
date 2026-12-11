import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { MessageFlags } from "discord.js";
import { RedisUnavailableError } from "../redis/redis.service.js";
import { MarketCommands } from "./market.commands.js";
import { MarketItemAutocompleteInterceptor } from "./market.interceptor.js";
import { MarketService } from "./market.service.js";

describe("MarketCommands", () => {
	let commands: MarketCommands;
	let mockMarketService: {
		searchItems: jest.Mock<MarketService["searchItems"]>;
		browseListings: jest.Mock<MarketService["browseListings"]>;
		createListing: jest.Mock<MarketService["createListing"]>;
		buyListing: jest.Mock<MarketService["buyListing"]>;
		cancelListing: jest.Mock<MarketService["cancelListing"]>;
	};

	beforeEach(async () => {
		mockMarketService = {
			searchItems: jest.fn<MarketService["searchItems"]>(),
			browseListings: jest.fn<MarketService["browseListings"]>(),
			createListing: jest.fn<MarketService["createListing"]>(),
			buyListing: jest.fn<MarketService["buyListing"]>(),
			cancelListing: jest.fn<MarketService["cancelListing"]>(),
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				MarketCommands,
				MarketItemAutocompleteInterceptor,
				{
					provide: MarketService,
					useValue: mockMarketService,
				},
			],
		}).compile();

		commands = moduleRef.get(MarketCommands);
	});

	it("renders /market browse with stateless market:buy and market:page buttons", async () => {
		mockMarketService.browseListings.mockResolvedValue({
			listings: [
				{
					id: "7",
					sellerId: "seller-1",
					itemId: "copper_ore",
					itemName: "Copper Ore",
					itemType: "MATERIAL",
					qty: 5,
					unitPrice: 12,
					expiresAt: new Date("2026-12-13T00:00:00.000Z"),
				},
			],
			page: 1,
			totalPages: 2,
		});
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		await commands.onBrowse([{ user: { id: "buyer-1" }, reply } as never], {});

		const payload = reply.mock.calls[0]?.[0] as {
			components: Array<{
				toJSON(): { components: Array<{ custom_id: string }> };
			}>;
		};
		expect(payload.components[0]?.toJSON().components[0]?.custom_id).toBe(
			"market:buy:7",
		);
		expect(payload.components[1]?.toJSON().components[1]?.custom_id).toBe(
			"market:page:2:all:all",
		);
	});

	it("fails closed ephemerally on RedisUnavailableError during market buy", async () => {
		mockMarketService.buyListing.mockRejectedValue(new RedisUnavailableError());
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		await commands.onBuyButton(
			[{ user: { id: "buyer-1" }, reply } as never],
			"7",
		);

		expect(reply).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);
	});

	it("handles lock contention, self-buy, and atomic trade receipt on market buy", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		mockMarketService.buyListing.mockResolvedValueOnce({
			ok: false,
			reason: "LOCKED",
		});
		await commands.onBuyButton(
			[{ user: { id: "buyer-1" }, reply } as never],
			"7",
		);
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("currently being purchased"),
				flags: MessageFlags.Ephemeral,
			}),
		);

		mockMarketService.buyListing.mockResolvedValueOnce({
			ok: false,
			reason: "SELF_BUY",
		});
		await commands.onBuy([{ user: { id: "seller-1" }, reply } as never], {
			listing_id: 7,
		});
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);

		mockMarketService.buyListing.mockResolvedValueOnce({
			ok: true,
			listingId: "7",
			itemName: "Copper Ore",
			qty: 5,
			totalPrice: 60,
			tax: 3,
			sellerPayout: 57,
		});
		await commands.onBuyButton(
			[{ user: { id: "buyer-1" }, reply } as never],
			"7",
		);
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({ embeds: [expect.anything()] }),
		);
	});

	it("handles /market list errors and /market cancel", async () => {
		const reply = jest.fn<(...args: unknown[]) => Promise<void>>();

		mockMarketService.createListing.mockResolvedValueOnce({
			ok: false,
			reason: "DAMAGED_TOOL",
		});
		await commands.onList([{ user: { id: "user-1" }, reply } as never], {
			item: "copper_pickaxe",
			quantity: 1,
			unit_price: 50,
		});
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral }),
		);

		mockMarketService.cancelListing.mockResolvedValueOnce({
			ok: true,
			listingId: "7",
			itemName: "Copper Ore",
			qty: 5,
		});
		await commands.onCancel([{ user: { id: "user-1" }, reply } as never], {
			listing_id: 7,
		});
		expect(reply).toHaveBeenLastCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("Cancelled Listing"),
				flags: MessageFlags.Ephemeral,
			}),
		);
	});
});
