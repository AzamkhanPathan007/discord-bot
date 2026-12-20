import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	jest,
} from "@jest/globals";
import { KyselyService } from "../database/kysely.service.js";
import type { CraftingProfession } from "../database/kysely.types.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";
import { CraftService } from "./craft.service.js";
import { WorkshopService } from "./workshop.service.js";

type Row = Record<string, unknown>;

interface FakeDbState {
	users: Row[];
	user_professions: Row[];
	workshops: Row[];
	items: Row[];
	recipes: Row[];
	recipe_ingredients: Row[];
	user_inventory: Row[];
	user_unlocked_blueprints: Row[];
	crafting_queue: Row[];
	nextQueueId: number;
	lockedInventoryIds: string[];
}

function createInitialState(): FakeDbState {
	return {
		users: [{ discord_user_id: "user-1", global_coins: 500 }],
		user_professions: [
			{ user_id: "user-1", profession: "SMITHING", level: 3, xp: 50 },
			{ user_id: "user-1", profession: "ARTIFICING", level: 1, xp: 0 },
		],
		workshops: [
			{
				user_id: "user-1",
				workshop_tier: 1,
				last_claimed_at: new Date("2026-12-20T10:00:00.000Z"),
			},
		],
		items: [
			{
				id: "copper_ore",
				name: "Copper Ore",
				type: "MATERIAL",
				max_durability: null,
			},
			{
				id: "coal",
				name: "Coal",
				type: "MATERIAL",
				max_durability: null,
			},
			{
				id: "sunleaf",
				name: "Sunleaf",
				type: "MATERIAL",
				max_durability: null,
			},
			{
				id: "dewcap_mushroom",
				name: "Dewcap Mushroom",
				type: "MATERIAL",
				max_durability: null,
			},
			{
				id: "copper_ingot",
				name: "Copper Ingot",
				type: "MATERIAL",
				max_durability: null,
			},
			{
				id: "steel_ingot",
				name: "Steel Ingot",
				type: "MATERIAL",
				max_durability: null,
			},
			{
				id: "steel_pickaxe",
				name: "Steel Pickaxe",
				type: "TOOL",
				max_durability: 100,
			},
		],
		recipes: [
			{
				id: "smelt_copper_ingot",
				name: "Copper Ingot",
				profession: "SMITHING" as CraftingProfession,
				required_level: 1,
				output_item_id: "copper_ingot",
				output_qty: 1,
				coin_fee: 10,
				craft_duration_seconds: 0,
				requires_blueprint_id: null,
			},
			{
				id: "smelt_steel_ingot",
				name: "Steel Ingot",
				profession: "SMITHING" as CraftingProfession,
				required_level: 2,
				output_item_id: "steel_ingot",
				output_qty: 1,
				coin_fee: 25,
				craft_duration_seconds: 60,
				requires_blueprint_id: null,
			},
			{
				id: "forge_steel_pickaxe",
				name: "Steel Pickaxe",
				profession: "SMITHING" as CraftingProfession,
				required_level: 3,
				output_item_id: "steel_pickaxe",
				output_qty: 1,
				coin_fee: 50,
				craft_duration_seconds: 120,
				requires_blueprint_id: "bp_steel_pickaxe",
			},
			{
				id: "high_tier_rune",
				name: "Arcane Rune",
				profession: "ARTIFICING" as CraftingProfession,
				required_level: 5,
				output_item_id: "copper_ingot",
				output_qty: 1,
				coin_fee: 0,
				craft_duration_seconds: 0,
				requires_blueprint_id: null,
			},
		],
		recipe_ingredients: [
			{
				recipe_id: "smelt_copper_ingot",
				item_id: "copper_ore",
				quantity: 2,
			},
			{
				recipe_id: "smelt_steel_ingot",
				item_id: "copper_ore",
				quantity: 2,
			},
			{
				recipe_id: "smelt_steel_ingot",
				item_id: "coal",
				quantity: 1,
			},
			{
				recipe_id: "forge_steel_pickaxe",
				item_id: "steel_ingot",
				quantity: 2,
			},
		],
		user_inventory: [
			{
				user_id: "user-1",
				item_id: "copper_ore",
				quantity: 10,
				tool_durability: null,
			},
			{
				user_id: "user-1",
				item_id: "coal",
				quantity: 5,
				tool_durability: null,
			},
		],
		user_unlocked_blueprints: [],
		crafting_queue: [],
		nextQueueId: 1,
		lockedInventoryIds: [],
	};
}

function getField(row: Row, key: string): unknown {
	const bare = key.includes(".") ? (key.split(".")[1] ?? key) : key;
	return row[key] ?? row[bare];
}

function createFakeKysely(state: FakeDbState): KyselyService {
	const getTable = (name: string): Row[] => {
		const map: Record<string, Row[]> = {
			users: state.users,
			user_professions: state.user_professions,
			workshops: state.workshops,
			items: state.items,
			recipes: state.recipes,
			recipe_ingredients: state.recipe_ingredients,
			user_inventory: state.user_inventory,
			user_unlocked_blueprints: state.user_unlocked_blueprints,
			crafting_queue: state.crafting_queue,
		};
		const table = map[name];
		if (!table) {
			throw new Error(`Unknown table: ${name}`);
		}
		return table;
	};

	const makeSelect = (tableName: string) => {
		let rows: Row[] = getTable(tableName).map((r) => ({ ...r }));
		const preds: Array<(r: Row) => boolean> = [];
		const orders: Array<{ key: string; dir: "asc" | "desc" }> = [];
		let locked = false;
		const lockedEqItemIds: string[] = [];

		const run = (): Row[] => {
			let result = rows.filter((r) => preds.every((p) => p(r)));
			for (let i = orders.length - 1; i >= 0; i -= 1) {
				const ord = orders[i];
				if (!ord) continue;
				result = [...result].sort((a, b) => {
					const av = getField(a, ord.key);
					const bv = getField(b, ord.key);
					let cmp = 0;
					if (av instanceof Date && bv instanceof Date) {
						cmp = av.getTime() - bv.getTime();
					} else if (typeof av === "number" && typeof bv === "number") {
						cmp = av - bv;
					} else {
						cmp = String(av).localeCompare(String(bv));
					}
					return ord.dir === "asc" ? cmp : -cmp;
				});
			}
			if (locked && tableName === "user_inventory") {
				if (lockedEqItemIds.length > 0) {
					state.lockedInventoryIds.push(...lockedEqItemIds);
				} else {
					for (const r of result) {
						state.lockedInventoryIds.push(String(r.item_id));
					}
				}
			}
			return result;
		};

		const builder = {
			innerJoin(joinTable: string, leftKey: string, rightKey: string) {
				const rightRows = getTable(joinTable);
				const joined: Row[] = [];
				for (const left of rows) {
					for (const right of rightRows) {
						if (getField(left, rightKey) === getField(right, leftKey)) {
							const merged: Row = { ...left };
							for (const [k, v] of Object.entries(left)) {
								merged[`${tableName}.${k}`] = v;
							}
							for (const [k, v] of Object.entries(right)) {
								merged[`${joinTable}.${k}`] = v;
								if (!(k in merged)) {
									merged[k] = v;
								}
							}
							joined.push(merged);
						}
					}
				}
				rows = joined;
				return builder;
			},
			select(_cols: unknown) {
				return builder;
			},
			selectAll() {
				return builder;
			},
			where(col: string, op: string, val: unknown) {
				if (tableName === "user_inventory" && col === "item_id" && op === "=") {
					lockedEqItemIds.push(String(val));
				}
				preds.push((r) => {
					const actual = getField(r, col);
					if (op === "=") return actual === val;
					if (op === "in") return Array.isArray(val) && val.includes(actual);
					if (op === "<=") {
						const a =
							actual instanceof Date ? actual.getTime() : Number(actual);
						const b = val instanceof Date ? val.getTime() : Number(val);
						return a <= b;
					}
					throw new Error(`Unsupported operator: ${op}`);
				});
				return builder;
			},
			orderBy(key: string, dir: "asc" | "desc" = "asc") {
				orders.push({ key, dir });
				return builder;
			},
			forUpdate() {
				locked = true;
				return builder;
			},
			async execute() {
				return run();
			},
			async executeTakeFirst() {
				return run()[0];
			},
			async executeTakeFirstOrThrow() {
				const row = run()[0];
				if (!row) {
					throw new Error(`No row found in ${tableName}`);
				}
				return row;
			},
		};
		return builder;
	};

	const makeUpdate = (tableName: string) => {
		let patch: Row = {};
		const preds: Array<(r: Row) => boolean> = [];
		const builder = {
			set(values: Row) {
				patch = values;
				return builder;
			},
			where(col: string, op: string, val: unknown) {
				preds.push((r) => (op === "=" ? r[col] === val : false));
				return builder;
			},
			async execute() {
				for (const r of getTable(tableName)) {
					if (preds.every((p) => p(r))) {
						Object.assign(r, patch);
					}
				}
				return [];
			},
		};
		return builder;
	};

	const makeDelete = (tableName: string) => {
		const preds: Array<(r: Row) => boolean> = [];
		const builder = {
			where(col: string, op: string, val: unknown) {
				preds.push((r) => (op === "=" ? r[col] === val : false));
				return builder;
			},
			async execute() {
				const table = getTable(tableName);
				const kept = table.filter((r) => !preds.every((p) => p(r)));
				table.splice(0, table.length, ...kept);
				return [];
			},
		};
		return builder;
	};

	const makeInsert = (tableName: string) => {
		let rowToInsert: Row = {};
		const builder = {
			values(vals: Row) {
				rowToInsert = { ...vals };
				return builder;
			},
			async execute() {
				getTable(tableName).push(rowToInsert);
				return [];
			},
			async executeTakeFirstOrThrow() {
				const id =
					tableName === "crafting_queue" ? String(state.nextQueueId++) : "1";
				getTable(tableName).push({ id, ...rowToInsert });
				return { insertId: BigInt(id) };
			},
		};
		return builder;
	};

	const db = {
		selectFrom: makeSelect,
		updateTable: makeUpdate,
		deleteFrom: makeDelete,
		insertInto: makeInsert,
	};

	return {
		db,
		async transaction<T>(fn: (trx: typeof db) => Promise<T>): Promise<T> {
			return fn(db);
		},
	} as unknown as KyselyService;
}

describe("CraftService (characterization)", () => {
	let state: FakeDbState;
	let registration: {
		ensureUserRegistered: jest.Mock<(userId: string) => Promise<void>>;
	};
	let service: CraftService;
	let workshopService: WorkshopService;

	beforeEach(() => {
		jest.useFakeTimers();
		jest.setSystemTime(new Date("2026-12-20T12:00:00.000Z"));
		state = createInitialState();
		registration = {
			ensureUserRegistered: jest
				.fn<(userId: string) => Promise<void>>()
				.mockResolvedValue(undefined),
		};
		const kysely = createFakeKysely(state);
		const reg = registration as unknown as UserRegistrationService;
		service = new CraftService(kysely, reg);
		workshopService = new WorkshopService(kysely, reg);
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	describe("searchRecipes", () => {
		it("filters by name or profession case-insensitively and sorts by level then name", async () => {
			const all = await service.searchRecipes("");
			expect(all.map((c) => c.value)).toEqual([
				"smelt_copper_ingot",
				"smelt_steel_ingot",
				"forge_steel_pickaxe",
				"high_tier_rune",
			]);

			const byProfession = await service.searchRecipes("  ARTIFICING ");
			expect(byProfession).toEqual([
				{ name: "Arcane Rune (ARTIFICING Lv 5)", value: "high_tier_rune" },
			]);

			const byName = await service.searchRecipes("steel");
			expect(byName.map((c) => c.value)).toEqual([
				"smelt_steel_ingot",
				"forge_steel_pickaxe",
			]);
		});
	});

	describe("startCraft", () => {
		it("rejects invalid quantities before touching registration or DB", async () => {
			for (const bad of [0, -1, 1.5, 26]) {
				const res = await service.startCraft(
					"user-1",
					"smelt_copper_ingot",
					bad,
				);
				expect(res).toEqual({ ok: false, reason: "INVALID_QUANTITY" });
			}
			expect(registration.ensureUserRegistered).not.toHaveBeenCalled();
		});

		it("rejects unknown recipes, low level, locked blueprints, insufficient coins, full queue, and missing materials", async () => {
			expect(await service.startCraft("user-1", "missing", 1)).toEqual({
				ok: false,
				reason: "RECIPE_NOT_FOUND",
			});

			const lowLvl = await service.startCraft("user-1", "high_tier_rune", 1);
			expect(lowLvl).toMatchObject({
				ok: false,
				reason: "LEVEL_TOO_LOW",
				detail: "Requires **ARTIFICING Lv 5** (you are Lv 1).",
			});

			const lockedBp = await service.startCraft(
				"user-1",
				"forge_steel_pickaxe",
				1,
			);
			expect(lockedBp).toMatchObject({
				ok: false,
				reason: "BLUEPRINT_LOCKED",
			});

			const userRow = state.users[0];
			if (!userRow) throw new Error("Missing seeded user");
			userRow.global_coins = 5;
			const noCoins = await service.startCraft(
				"user-1",
				"smelt_copper_ingot",
				1,
			);
			expect(noCoins).toMatchObject({
				ok: false,
				reason: "INSUFFICIENT_COINS",
				detail: "Need **10 Coins** (you have **5**).",
			});
			userRow.global_coins = 500;

			state.crafting_queue.push(
				{ id: "10", user_id: "user-1", status: "IN_PROGRESS" },
				{ id: "11", user_id: "user-1", status: "IN_PROGRESS" },
				{ id: "12", user_id: "user-1", status: "IN_PROGRESS" },
			);
			const fullQueue = await service.startCraft(
				"user-1",
				"smelt_steel_ingot",
				1,
			);
			expect(fullQueue).toMatchObject({
				ok: false,
				reason: "QUEUE_FULL",
			});
			state.crafting_queue.length = 0;

			const copperRow = state.user_inventory[0];
			if (!copperRow) throw new Error("Missing copper_ore");
			copperRow.quantity = 1;
			const noMats = await service.startCraft(
				"user-1",
				"smelt_copper_ingot",
				1,
			);
			expect(noMats).toMatchObject({
				ok: false,
				reason: "INSUFFICIENT_MATERIALS",
				detail: "Missing **Materials**: Copper Ore (1/2)",
			});
		});

		it("completes instant crafts, deletes depleted ingredient rows, grants output and XP", async () => {
			const copperRow = state.user_inventory[0];
			if (!copperRow) throw new Error("Missing copper_ore");
			copperRow.quantity = 4;
			const res = await service.startCraft("user-1", "smelt_copper_ingot", 2);

			expect(res).toEqual({
				ok: true,
				instant: true,
				recipeName: "Copper Ingot",
				outputItemName: "Copper Ingot",
				outputQty: 2,
				xpGained: 30,
				profession: "SMITHING",
				previousLevel: 3,
				newLevel: 3,
			});
			expect(state.users[0]?.global_coins).toBe(480);
			expect(
				state.user_inventory.find((r) => r.item_id === "copper_ore"),
			).toBeUndefined();
			expect(
				state.user_inventory.find((r) => r.item_id === "copper_ingot"),
			).toMatchObject({ quantity: 2, tool_durability: null });
			expect(
				state.user_professions.find((r) => r.profession === "SMITHING"),
			).toMatchObject({ level: 3, xp: 80 });
		});

		it("queues timed crafts, deducts inputs immediately, and returns completesAt", async () => {
			const res = await service.startCraft("user-1", "smelt_steel_ingot", 2);
			const expectedAt = new Date("2026-12-20T12:02:00.000Z");

			expect(res).toEqual({
				ok: true,
				instant: false,
				queueId: "1",
				recipeName: "Steel Ingot",
				outputItemName: "Steel Ingot",
				outputQty: 2,
				completesAt: expectedAt,
			});
			expect(state.users[0]?.global_coins).toBe(450);
			expect(
				state.user_inventory.find((r) => r.item_id === "copper_ore")?.quantity,
			).toBe(6);
			expect(
				state.user_inventory.find((r) => r.item_id === "coal")?.quantity,
			).toBe(3);
			expect(state.crafting_queue).toHaveLength(1);
			expect(state.crafting_queue[0]).toMatchObject({
				user_id: "user-1",
				recipe_id: "smelt_steel_ingot",
				quantity: 2,
				status: "IN_PROGRESS",
				completes_at: expectedAt,
			});
		});
	});

	describe("claimCraft & claimAllReady", () => {
		it("enforces ownership, claimed status, and readiness before granting output and tool durability", async () => {
			expect(await service.claimCraft("user-1", "999")).toEqual({
				ok: false,
				reason: "NOT_FOUND",
			});

			const completesAt = new Date("2026-12-20T12:05:00.000Z");
			state.crafting_queue.push({
				id: "1",
				user_id: "user-1",
				recipe_id: "forge_steel_pickaxe",
				quantity: 1,
				status: "IN_PROGRESS",
				completes_at: completesAt,
			});

			expect(await service.claimCraft("other", "1")).toEqual({
				ok: false,
				reason: "NOT_OWNER",
			});
			expect(await service.claimCraft("user-1", "1")).toEqual({
				ok: false,
				reason: "NOT_READY",
				completesAt,
			});

			jest.setSystemTime(new Date("2026-12-20T12:05:00.000Z"));
			const claimed = await service.claimCraft("user-1", "1");
			expect(claimed).toEqual({
				ok: true,
				outputItemName: "Steel Pickaxe",
				outputQty: 1,
				xpGained: 25,
				profession: "SMITHING",
				previousLevel: 3,
				newLevel: 3,
			});
			expect(
				state.user_inventory.find((r) => r.item_id === "steel_pickaxe"),
			).toMatchObject({ quantity: 1, tool_durability: 100 });
			expect(await service.claimCraft("user-1", "1")).toEqual({
				ok: false,
				reason: "ALREADY_CLAIMED",
			});
		});

		it("claims all ready crafts for the user in ascending id order", async () => {
			state.crafting_queue.push(
				{
					id: "2",
					user_id: "user-1",
					recipe_id: "smelt_steel_ingot",
					quantity: 2,
					status: "IN_PROGRESS",
					completes_at: new Date("2026-12-20T11:59:00.000Z"),
				},
				{
					id: "3",
					user_id: "user-1",
					recipe_id: "smelt_steel_ingot",
					quantity: 1,
					status: "IN_PROGRESS",
					completes_at: new Date("2026-12-20T13:00:00.000Z"),
				},
				{
					id: "1",
					user_id: "user-1",
					recipe_id: "forge_steel_pickaxe",
					quantity: 1,
					status: "IN_PROGRESS",
					completes_at: new Date("2026-12-20T11:00:00.000Z"),
				},
			);

			const claimed = await service.claimAllReady("user-1");
			expect(claimed).toHaveLength(2);
			expect(claimed.map((c) => c.outputItemName)).toEqual([
				"Steel Pickaxe",
				"Steel Ingot",
			]);
			expect(state.crafting_queue.find((q) => q.id === "3")?.status).toBe(
				"IN_PROGRESS",
			);
		});
	});

	describe("WorkshopService.collectWorkshop", () => {
		it("returns empty result without updating last_claimed_at when nothing has accrued", async () => {
			const workshop = state.workshops[0];
			if (!workshop) throw new Error("Missing seeded workshop");
			workshop.last_claimed_at = new Date("2026-12-20T11:30:00.000Z");
			const res = await workshopService.collectWorkshop("user-1");
			expect(res).toEqual({
				coinsCollected: 0,
				materialsCollected: [],
				workshopTier: 1,
			});
			expect(workshop.last_claimed_at).toEqual(
				new Date("2026-12-20T11:30:00.000Z"),
			);
		});

		it("accrues coins and deterministically rolled materials in sorted item_id lock order", async () => {
			// 4 hours elapsed at Tier 1 -> 60 coins, 2 material rolls
			const workshop = state.workshops[0];
			if (!workshop) throw new Error("Missing seeded workshop");
			workshop.last_claimed_at = new Date("2026-12-20T08:00:00.000Z");
			jest
				.spyOn(Math, "random")
				.mockReturnValueOnce(0.8) // dewcap_mushroom
				.mockReturnValueOnce(0.3); // coal

			const res = await workshopService.collectWorkshop("user-1");
			expect(res).toEqual({
				coinsCollected: 60,
				materialsCollected: [
					{ itemId: "coal", name: "Coal", quantity: 1 },
					{ itemId: "dewcap_mushroom", name: "Dewcap Mushroom", quantity: 1 },
				],
				workshopTier: 1,
			});
			expect(state.lockedInventoryIds).toEqual(["coal", "dewcap_mushroom"]);
			expect(state.users[0]?.global_coins).toBe(560);
			expect(workshop.last_claimed_at).toEqual(
				new Date("2026-12-20T12:00:00.000Z"),
			);
			expect(
				state.user_inventory.find((r) => r.item_id === "coal")?.quantity,
			).toBe(6);
			expect(
				state.user_inventory.find((r) => r.item_id === "dewcap_mushroom")
					?.quantity,
			).toBe(1);
		});
	});
});
