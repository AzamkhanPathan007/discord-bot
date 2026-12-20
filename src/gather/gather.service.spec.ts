import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	jest,
} from "@jest/globals";
import { KyselyService } from "../database/kysely.service.js";
import type {
	GatheringProfession,
	GatherMode,
} from "../database/kysely.types.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";
import { RedisService } from "../redis/redis.service.js";
import {
	COOP_STAMINA_COST,
	GatherService,
	SOLO_STAMINA_COST,
} from "./gather.service.js";

type Row = Record<string, unknown>;

interface FakeDbState {
	users: Row[];
	user_professions: Row[];
	items: Row[];
	loot_entries: Row[];
	user_inventory: Row[];
	toolLockOrders: string[];
}

function createInitialState(): FakeDbState {
	return {
		users: [
			{
				discord_user_id: "user-1",
				stamina: 50,
				stamina_updated_at: new Date("2026-12-20T12:00:00.000Z"),
			},
			{
				discord_user_id: "user-2",
				stamina: 50,
				stamina_updated_at: new Date("2026-12-20T12:00:00.000Z"),
			},
		],
		user_professions: [
			{ user_id: "user-1", profession: "MINING", level: 1, xp: 0 },
			{ user_id: "user-2", profession: "MINING", level: 1, xp: 0 },
		],
		items: [
			{
				id: "copper_ore",
				name: "Copper Ore",
				type: "MATERIAL",
				tier: 1,
				max_durability: null,
				yield_multiplier: 1,
			},
			{
				id: "copper_pickaxe",
				name: "Copper Pickaxe",
				type: "TOOL",
				tier: 1,
				max_durability: 10,
				yield_multiplier: 1.5,
			},
			{
				id: "steel_pickaxe",
				name: "Steel Pickaxe",
				type: "TOOL",
				tier: 2,
				max_durability: 20,
				yield_multiplier: 2,
			},
		],
		loot_entries: [
			{
				profession: "MINING" as GatheringProfession,
				mode: "SOLO" as GatherMode,
				min_level: 1,
				item_id: "copper_ore",
				min_qty: 2,
				max_qty: 2,
				weight: 100,
			},
			{
				profession: "MINING" as GatheringProfession,
				mode: "COOP" as GatherMode,
				min_level: 1,
				item_id: "copper_ore",
				min_qty: 4,
				max_qty: 4,
				weight: 100,
			},
		],
		user_inventory: [],
		toolLockOrders: [],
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
			items: state.items,
			loot_entries: state.loot_entries,
			user_inventory: state.user_inventory,
		};
		const table = map[name];
		if (!table) throw new Error(`Unknown table: ${name}`);
		return table;
	};

	const makeSelect = (tableName: string) => {
		let rows: Row[] = getTable(tableName).map((r) => ({ ...r }));
		const preds: Array<(r: Row) => boolean> = [];
		const orders: Array<{ key: string; dir: "asc" | "desc" }> = [];
		let locked = false;
		let hasJoin = false;

		const run = (): Row[] => {
			let result = rows.filter((r) => preds.every((p) => p(r)));
			for (let i = orders.length - 1; i >= 0; i -= 1) {
				const ord = orders[i];
				if (!ord) continue;
				result = [...result].sort((a, b) => {
					const av = getField(a, ord.key);
					const bv = getField(b, ord.key);
					let cmp = 0;
					if (typeof av === "number" && typeof bv === "number") {
						cmp = av - bv;
					} else {
						cmp = String(av).localeCompare(String(bv));
					}
					return ord.dir === "asc" ? cmp : -cmp;
				});
			}
			if (locked && tableName === "user_inventory" && hasJoin) {
				for (const r of result) {
					state.toolLockOrders.push(String(getField(r, "item_id")));
				}
			}
			return result;
		};

		const builder = {
			innerJoin(joinTable: string, leftKey: string, rightKey: string) {
				hasJoin = true;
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
								if (!(k in merged)) merged[k] = v;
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
			where(col: string, op: string, val: unknown) {
				preds.push((r) => {
					const actual = getField(r, col);
					if (op === "=") return actual === val;
					if (op === "in") return Array.isArray(val) && val.includes(actual);
					if (op === "<=") return Number(actual) <= Number(val);
					if (op === ">") return Number(actual) > Number(val);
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
				if (!row) throw new Error(`No row found in ${tableName}`);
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
					if (preds.every((p) => p(r))) Object.assign(r, patch);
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

describe("GatherService (characterization)", () => {
	let state: FakeDbState;
	let redis: {
		acquireLock: jest.Mock<RedisService["acquireLock"]>;
		releaseLock: jest.Mock<RedisService["releaseLock"]>;
		getCooldownRemainingSeconds: jest.Mock<
			RedisService["getCooldownRemainingSeconds"]
		>;
		setCooldown: jest.Mock<RedisService["setCooldown"]>;
		createLobby: jest.Mock<RedisService["createLobby"]>;
		joinLobby: jest.Mock<RedisService["joinLobby"]>;
		removeFromLobby: jest.Mock<RedisService["removeFromLobby"]>;
		getLobbyMembers: jest.Mock<RedisService["getLobbyMembers"]>;
	};
	let registration: {
		ensureUserRegistered: jest.Mock<(userId: string) => Promise<void>>;
	};
	let service: GatherService;

	beforeEach(() => {
		jest.useFakeTimers();
		jest.setSystemTime(new Date("2026-12-20T12:00:00.000Z"));
		state = createInitialState();
		redis = {
			acquireLock: jest
				.fn<RedisService["acquireLock"]>()
				.mockResolvedValue("tok-1"),
			releaseLock: jest
				.fn<RedisService["releaseLock"]>()
				.mockResolvedValue(undefined),
			getCooldownRemainingSeconds: jest
				.fn<RedisService["getCooldownRemainingSeconds"]>()
				.mockResolvedValue(0),
			setCooldown: jest
				.fn<RedisService["setCooldown"]>()
				.mockResolvedValue(undefined),
			createLobby: jest
				.fn<RedisService["createLobby"]>()
				.mockResolvedValue(undefined),
			joinLobby: jest
				.fn<RedisService["joinLobby"]>()
				.mockResolvedValue("JOINED"),
			removeFromLobby: jest
				.fn<RedisService["removeFromLobby"]>()
				.mockResolvedValue(undefined),
			getLobbyMembers: jest
				.fn<RedisService["getLobbyMembers"]>()
				.mockResolvedValue([]),
		};
		registration = {
			ensureUserRegistered: jest
				.fn<(userId: string) => Promise<void>>()
				.mockResolvedValue(undefined),
		};
		service = new GatherService(
			createFakeKysely(state),
			redis as unknown as RedisService,
			registration as unknown as UserRegistrationService,
		);
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	describe("prepareGather", () => {
		it("returns COOLDOWN when lock cannot be acquired or cooldown is active", async () => {
			redis.acquireLock.mockResolvedValueOnce(null);
			expect(await service.prepareGather("user-1", SOLO_STAMINA_COST)).toEqual({
				ok: false,
				reason: "COOLDOWN",
				remainingSeconds: 1,
			});

			redis.getCooldownRemainingSeconds.mockResolvedValueOnce(12);
			expect(await service.prepareGather("user-1", SOLO_STAMINA_COST)).toEqual({
				ok: false,
				reason: "COOLDOWN",
				remainingSeconds: 12,
			});
			expect(redis.releaseLock).toHaveBeenCalledTimes(1);
		});

		it("returns LOW_STAMINA without setting cooldown when stamina is insufficient", async () => {
			const user = state.users[0];
			if (!user) throw new Error("Missing user");
			user.stamina = 5;

			const res = await service.prepareGather("user-1", SOLO_STAMINA_COST);
			expect(res).toEqual({ ok: false, reason: "LOW_STAMINA", stamina: 5 });
			expect(redis.setCooldown).not.toHaveBeenCalled();
			expect(redis.releaseLock).toHaveBeenCalledTimes(1);
		});

		it("deducts stamina after lazy regen, sets cooldown, and releases lock", async () => {
			const user = state.users[0];
			if (!user) throw new Error("Missing user");
			user.stamina = 8;
			user.stamina_updated_at = new Date("2026-12-20T11:55:00.000Z");

			const res = await service.prepareGather("user-1", SOLO_STAMINA_COST);
			expect(res).toEqual({ ok: true, staminaRemaining: 3 });
			expect(user.stamina).toBe(3);
			expect(redis.setCooldown).toHaveBeenCalledWith("cd:gather:user-1", 30);
			expect(redis.releaseLock).toHaveBeenCalledTimes(1);
		});
	});

	describe("joinExpeditionLobby", () => {
		it("removes member from lobby if prepareGather fails", async () => {
			const user = state.users[0];
			if (!user) throw new Error("Missing user");
			user.stamina = 0;

			const res = await service.joinExpeditionLobby("msg-1", "user-1");
			expect(res).toEqual({ ok: false, reason: "LOW_STAMINA", stamina: 0 });
			expect(redis.removeFromLobby).toHaveBeenCalledWith(
				"lobby:msg-1",
				"user-1",
			);
		});

		it("returns member count when join and stamina check succeed", async () => {
			redis.getLobbyMembers.mockResolvedValue(["user-1", "user-2"]);
			const res = await service.joinExpeditionLobby("msg-1", "user-2");
			expect(res).toEqual({ ok: true, memberCount: 2 });
			expect(redis.setCooldown).toHaveBeenCalledWith("cd:gather:user-2", 30);
			expect(state.users[1]?.stamina).toBe(50 - COOP_STAMINA_COST);
		});
	});

	describe("commitSoloGatherLoot", () => {
		it("grants vein-doubled loot, picks highest-tier tool, and consumes durability", async () => {
			state.user_inventory.push(
				{
					user_id: "user-1",
					item_id: "copper_pickaxe",
					quantity: 1,
					tool_durability: 5,
				},
				{
					user_id: "user-1",
					item_id: "steel_pickaxe",
					quantity: 1,
					tool_durability: 1,
				},
			);
			jest.spyOn(Math, "random").mockReturnValue(0);

			const res = await service.commitSoloGatherLoot("user-1", "MINING", true);
			// baseQty=2 * vein=2 * party=1 * steel_pickaxe=2 = 8
			expect(res).toEqual({
				userId: "user-1",
				itemId: "copper_ore",
				itemName: "Copper Ore",
				quantity: 8,
				xpGained: 20,
				previousLevel: 1,
				newLevel: 1,
				toolName: "Steel Pickaxe",
				toolBroke: true,
			});
			expect(state.toolLockOrders).toEqual(["copper_pickaxe", "steel_pickaxe"]);
			expect(
				state.user_inventory.find((r) => r.item_id === "copper_ore")?.quantity,
			).toBe(8);
			expect(
				state.user_inventory.find((r) => r.item_id === "steel_pickaxe"),
			).toBeUndefined();
		});
	});

	describe("resolveExpedition", () => {
		it("resolves party in sorted order with co-op scaling and rare table unlocked for 2+ users", async () => {
			redis.getLobbyMembers.mockResolvedValue(["user-2", "user-1"]);
			jest.spyOn(Math, "random").mockReturnValue(0);

			const res = await service.resolveExpedition("msg-1", "MINING", "user-1");
			expect(res.partySize).toBe(2);
			expect(res.partyMultiplier).toBe(1.25);
			expect(res.rareTableUnlocked).toBe(true);
			expect(res.results.map((r) => r.userId)).toEqual(["user-1", "user-2"]);
			// baseQty=4 * vein=1 * party=1.25 * tool=1 = 5
			expect(res.results[0]?.quantity).toBe(5);
			expect(res.results[0]?.xpGained).toBe(30);
		});

		it("falls back to host with SOLO mode when lobby is empty", async () => {
			redis.getLobbyMembers.mockResolvedValue([]);
			jest.spyOn(Math, "random").mockReturnValue(0);

			const res = await service.resolveExpedition("msg-1", "MINING", "user-1");
			expect(res.partySize).toBe(1);
			expect(res.partyMultiplier).toBe(1);
			expect(res.rareTableUnlocked).toBe(false);
			expect(res.results[0]?.userId).toBe("user-1");
			expect(res.results[0]?.quantity).toBe(2);
			expect(res.results[0]?.xpGained).toBe(25);
		});
	});
});
