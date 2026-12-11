import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import type { Transaction } from "kysely";
import { KyselyService } from "../database/kysely.service.js";
import type { EmbervaleDatabase, ItemType } from "../database/kysely.types.js";
import { computeMarketTax } from "../economy/economy-math.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";
import { RedisService } from "../redis/redis.service.js";

export const MAX_ACTIVE_LISTINGS_PER_USER = 10;
export const LISTING_DURATION_MS = 48 * 3_600_000;
export const MARKET_PAGE_SIZE = 5;
export const MARKET_LOCK_TTL_MS = 5_000;
export const MARKET_EXPIRY_BATCH_SIZE = 100;

export interface MarketListingView {
	id: string;
	sellerId: string;
	itemId: string;
	itemName: string;
	itemType: ItemType;
	qty: number;
	unitPrice: number;
	expiresAt: Date;
}

export interface MarketBrowseResult {
	listings: MarketListingView[];
	page: number;
	totalPages: number;
}

export type CreateListingResult =
	| {
			ok: true;
			listingId: string;
			itemName: string;
			qty: number;
			unitPrice: number;
			expiresAt: Date;
	  }
	| {
			ok: false;
			reason:
				| "ITEM_NOT_FOUND"
				| "TOO_MANY_LISTINGS"
				| "INSUFFICIENT_ITEMS"
				| "DAMAGED_TOOL";
	  };

export type BuyListingResult =
	| {
			ok: true;
			listingId: string;
			itemName: string;
			qty: number;
			totalPrice: number;
			tax: number;
			sellerPayout: number;
	  }
	| {
			ok: false;
			reason:
				| "LOCKED"
				| "NOT_FOUND"
				| "NOT_OPEN"
				| "EXPIRED"
				| "SELF_BUY"
				| "INSUFFICIENT_COINS";
	  };

export type CancelListingResult =
	| { ok: true; listingId: string; itemName: string; qty: number }
	| { ok: false; reason: "LOCKED" | "NOT_FOUND" | "NOT_SELLER" | "NOT_OPEN" };

@Injectable()
export class MarketService {
	private readonly logger = new Logger(MarketService.name);

	public constructor(
		private readonly kysely: KyselyService,
		private readonly redis: RedisService,
		private readonly registration: UserRegistrationService,
	) {}

	public async searchItems(
		query: string,
	): Promise<Array<{ name: string; value: string }>> {
		const trimmed = query.trim().toLowerCase();
		const items = await this.kysely.db
			.selectFrom("items")
			.select(["id", "name", "type"])
			.orderBy("name", "asc")
			.execute();

		return items
			.filter((item) => !trimmed || item.name.toLowerCase().includes(trimmed))
			.slice(0, 25)
			.map((item) => ({
				name: `${item.name} (${item.type})`,
				value: item.id,
			}));
	}

	public async browseListings(filters: {
		itemId?: string;
		type?: ItemType;
		page?: number;
	}): Promise<MarketBrowseResult> {
		const page = Math.max(1, filters.page ?? 1);
		const now = new Date();

		let baseQuery = this.kysely.db
			.selectFrom("market_listings")
			.innerJoin("items", "items.id", "market_listings.item_id")
			.where("market_listings.status", "=", "OPEN")
			.where("market_listings.expires_at", ">", now);

		if (filters.itemId) {
			baseQuery = baseQuery.where(
				"market_listings.item_id",
				"=",
				filters.itemId,
			);
		}
		if (filters.type) {
			baseQuery = baseQuery.where("items.type", "=", filters.type);
		}

		const countRow = await baseQuery
			.select((eb) => eb.fn.countAll<number>().as("total"))
			.executeTakeFirstOrThrow();

		const totalPages = Math.max(
			1,
			Math.ceil(Number(countRow.total) / MARKET_PAGE_SIZE),
		);
		const clampedPage = Math.min(page, totalPages);

		const rows = await baseQuery
			.select([
				"market_listings.id",
				"market_listings.seller_id",
				"market_listings.item_id",
				"market_listings.qty",
				"market_listings.unit_price",
				"market_listings.expires_at",
				"items.name as item_name",
				"items.type as item_type",
			])
			.orderBy("market_listings.unit_price", "asc")
			.orderBy("market_listings.created_at", "asc")
			.limit(MARKET_PAGE_SIZE)
			.offset((clampedPage - 1) * MARKET_PAGE_SIZE)
			.execute();

		return {
			listings: rows.map((row) => ({
				id: String(row.id),
				sellerId: row.seller_id,
				itemId: row.item_id,
				itemName: row.item_name,
				itemType: row.item_type,
				qty: row.qty,
				unitPrice: Number(row.unit_price),
				expiresAt: row.expires_at,
			})),
			page: clampedPage,
			totalPages,
		};
	}

	public async createListing(
		userId: string,
		itemId: string,
		qty: number,
		unitPrice: number,
	): Promise<CreateListingResult> {
		await this.registration.ensureUserRegistered(userId);
		const now = new Date();
		const expiresAt = new Date(now.getTime() + LISTING_DURATION_MS);

		return this.kysely.transaction(async (trx) => {
			await trx
				.selectFrom("users")
				.select(["discord_user_id"])
				.where("discord_user_id", "=", userId)
				.forUpdate()
				.executeTakeFirstOrThrow();

			const [item, openCountRow, invRow] = await Promise.all([
				trx
					.selectFrom("items")
					.select(["id", "name", "type", "max_durability"])
					.where("id", "=", itemId)
					.executeTakeFirst(),
				trx
					.selectFrom("market_listings")
					.select((eb) => eb.fn.countAll<number>().as("cnt"))
					.where("seller_id", "=", userId)
					.where("status", "=", "OPEN")
					.executeTakeFirstOrThrow(),
				trx
					.selectFrom("user_inventory")
					.select(["quantity", "tool_durability"])
					.where("user_id", "=", userId)
					.where("item_id", "=", itemId)
					.forUpdate()
					.executeTakeFirst(),
			]);

			if (!item) {
				return { ok: false, reason: "ITEM_NOT_FOUND" };
			}
			if (Number(openCountRow.cnt) >= MAX_ACTIVE_LISTINGS_PER_USER) {
				return { ok: false, reason: "TOO_MANY_LISTINGS" };
			}
			if (!invRow || invRow.quantity < qty) {
				return { ok: false, reason: "INSUFFICIENT_ITEMS" };
			}

			if (
				item.type === "TOOL" &&
				invRow.quantity === qty &&
				invRow.tool_durability !== null &&
				item.max_durability !== null &&
				invRow.tool_durability < item.max_durability
			) {
				return { ok: false, reason: "DAMAGED_TOOL" };
			}

			const remaining = invRow.quantity - qty;
			if (remaining <= 0) {
				await trx
					.deleteFrom("user_inventory")
					.where("user_id", "=", userId)
					.where("item_id", "=", itemId)
					.execute();
			} else {
				await trx
					.updateTable("user_inventory")
					.set({ quantity: remaining })
					.where("user_id", "=", userId)
					.where("item_id", "=", itemId)
					.execute();
			}

			const inserted = await trx
				.insertInto("market_listings")
				.values({
					seller_id: userId,
					item_id: itemId,
					qty,
					unit_price: unitPrice,
					status: "OPEN",
					expires_at: expiresAt,
				})
				.executeTakeFirstOrThrow();

			return {
				ok: true,
				listingId: String(inserted.insertId),
				itemName: item.name,
				qty,
				unitPrice,
				expiresAt,
			};
		});
	}

	public async buyListing(
		buyerId: string,
		listingId: string,
	): Promise<BuyListingResult> {
		await this.registration.ensureUserRegistered(buyerId);
		const lockKey = `lock:market:${listingId}`;
		const token = await this.redis.acquireLock(lockKey, MARKET_LOCK_TTL_MS);
		if (!token) {
			return { ok: false, reason: "LOCKED" };
		}

		try {
			return await this.kysely.transaction(async (trx) => {
				const listing = await trx
					.selectFrom("market_listings")
					.selectAll()
					.where("id", "=", listingId)
					.forUpdate()
					.executeTakeFirst();

				if (!listing) {
					return { ok: false, reason: "NOT_FOUND" };
				}
				if (listing.status !== "OPEN") {
					return { ok: false, reason: "NOT_OPEN" };
				}
				if (listing.expires_at.getTime() <= Date.now()) {
					return { ok: false, reason: "EXPIRED" };
				}
				if (listing.seller_id === buyerId) {
					return { ok: false, reason: "SELF_BUY" };
				}

				const sortedUserIds = [buyerId, listing.seller_id].sort();
				const userRows = await trx
					.selectFrom("users")
					.select(["discord_user_id", "global_coins"])
					.where("discord_user_id", "in", sortedUserIds)
					.orderBy("discord_user_id", "asc")
					.forUpdate()
					.execute();

				const buyer = userRows.find((u) => u.discord_user_id === buyerId);
				const seller = userRows.find(
					(u) => u.discord_user_id === listing.seller_id,
				);
				if (!buyer || !seller) {
					return { ok: false, reason: "NOT_FOUND" };
				}

				const totalPrice = listing.qty * Number(listing.unit_price);
				const buyerCoins = Number(buyer.global_coins);
				if (buyerCoins < totalPrice) {
					return { ok: false, reason: "INSUFFICIENT_COINS" };
				}

				const tax = computeMarketTax(totalPrice);
				const sellerPayout = totalPrice - tax;

				const item = await trx
					.selectFrom("items")
					.select(["id", "name", "type", "max_durability"])
					.where("id", "=", listing.item_id)
					.executeTakeFirstOrThrow();

				await Promise.all([
					trx
						.updateTable("users")
						.set({ global_coins: buyerCoins - totalPrice })
						.where("discord_user_id", "=", buyerId)
						.execute(),
					trx
						.updateTable("users")
						.set({ global_coins: Number(seller.global_coins) + sellerPayout })
						.where("discord_user_id", "=", listing.seller_id)
						.execute(),
					trx
						.updateTable("market_listings")
						.set({ status: "SOLD" })
						.where("id", "=", listingId)
						.execute(),
					this.returnItemsToInventory(trx, buyerId, item, listing.qty),
				]);

				return {
					ok: true,
					listingId,
					itemName: item.name,
					qty: listing.qty,
					totalPrice,
					tax,
					sellerPayout,
				};
			});
		} finally {
			await this.redis.releaseLock(lockKey, token);
		}
	}

	public async cancelListing(
		userId: string,
		listingId: string,
	): Promise<CancelListingResult> {
		const lockKey = `lock:market:${listingId}`;
		const token = await this.redis.acquireLock(lockKey, MARKET_LOCK_TTL_MS);
		if (!token) {
			return { ok: false, reason: "LOCKED" };
		}

		try {
			return await this.kysely.transaction(async (trx) => {
				const listing = await trx
					.selectFrom("market_listings")
					.selectAll()
					.where("id", "=", listingId)
					.forUpdate()
					.executeTakeFirst();

				if (!listing) {
					return { ok: false, reason: "NOT_FOUND" };
				}
				if (listing.seller_id !== userId) {
					return { ok: false, reason: "NOT_SELLER" };
				}
				if (listing.status !== "OPEN") {
					return { ok: false, reason: "NOT_OPEN" };
				}

				const item = await trx
					.selectFrom("items")
					.select(["id", "name", "type", "max_durability"])
					.where("id", "=", listing.item_id)
					.executeTakeFirstOrThrow();

				await Promise.all([
					trx
						.updateTable("market_listings")
						.set({ status: "CANCELLED" })
						.where("id", "=", listingId)
						.execute(),
					this.returnItemsToInventory(trx, userId, item, listing.qty),
				]);

				return {
					ok: true,
					listingId,
					itemName: item.name,
					qty: listing.qty,
				};
			});
		} finally {
			await this.redis.releaseLock(lockKey, token);
		}
	}

	@Cron(CronExpression.EVERY_5_MINUTES)
	public async expireStaleListings(): Promise<number> {
		const now = new Date();
		const staleRows = await this.kysely.db
			.selectFrom("market_listings")
			.select(["id"])
			.where("status", "=", "OPEN")
			.where("expires_at", "<=", now)
			.limit(MARKET_EXPIRY_BATCH_SIZE)
			.execute();

		let expiredCount = 0;
		for (const row of staleRows) {
			const listingId = String(row.id);
			const lockKey = `lock:market:${listingId}`;
			let token: string | null = null;
			try {
				token = await this.redis.acquireLock(lockKey, MARKET_LOCK_TTL_MS);
			} catch (error) {
				this.logger.warn(
					"Skipping market expiry batch due to Redis unavailability",
					error,
				);
				break;
			}
			if (!token) {
				continue;
			}

			try {
				const didExpire = await this.kysely.transaction(async (trx) => {
					const listing = await trx
						.selectFrom("market_listings")
						.selectAll()
						.where("id", "=", listingId)
						.forUpdate()
						.executeTakeFirst();

					if (
						listing?.status !== "OPEN" ||
						listing.expires_at.getTime() > Date.now()
					) {
						return false;
					}

					const item = await trx
						.selectFrom("items")
						.select(["id", "type", "max_durability"])
						.where("id", "=", listing.item_id)
						.executeTakeFirstOrThrow();

					await Promise.all([
						trx
							.updateTable("market_listings")
							.set({ status: "EXPIRED" })
							.where("id", "=", listingId)
							.execute(),
						this.returnItemsToInventory(
							trx,
							listing.seller_id,
							item,
							listing.qty,
						),
					]);
					return true;
				});
				if (didExpire) {
					expiredCount++;
				}
			} finally {
				await this.redis.releaseLock(lockKey, token);
			}
		}

		if (expiredCount > 0) {
			this.logger.log(`Expired ${expiredCount} stale market listings.`);
		}
		return expiredCount;
	}

	private async returnItemsToInventory(
		trx: Transaction<EmbervaleDatabase>,
		userId: string,
		item: { id: string; type: string; max_durability: number | null },
		qty: number,
	): Promise<void> {
		const existing = await trx
			.selectFrom("user_inventory")
			.select(["quantity", "tool_durability"])
			.where("user_id", "=", userId)
			.where("item_id", "=", item.id)
			.forUpdate()
			.executeTakeFirst();

		if (existing) {
			await trx
				.updateTable("user_inventory")
				.set({
					quantity: existing.quantity + qty,
					tool_durability:
						existing.tool_durability ??
						(item.type === "TOOL" ? item.max_durability : null),
				})
				.where("user_id", "=", userId)
				.where("item_id", "=", item.id)
				.execute();
			return;
		}

		await trx
			.insertInto("user_inventory")
			.values({
				user_id: userId,
				item_id: item.id,
				quantity: qty,
				tool_durability: item.type === "TOOL" ? item.max_durability : null,
			})
			.execute();
	}
}
