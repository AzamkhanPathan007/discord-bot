import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	jest,
} from "@jest/globals";
import { KyselyService } from "../database/kysely.service.js";
import { UserRegistrationService } from "../economy/user-registration.service.js";
import { RedisService } from "../redis/redis.service.js";
import { ContractsService } from "./contracts.service.js";

type Row = Record<string, unknown>;

interface FakeDbState {
	users: Row[];
	items: Row[];
	coop_contracts: Row[];
	contract_contributions: Row[];
	user_inventory: Row[];
	nextContractId: number;
	blueprintLockOrders: string[];
}

function createInitialState(): FakeDbState {
	return {
		users: [
			{ discord_user_id: "user-1", global_coins: 100 },
			{ discord_user_id: "user-2", global_coins: 100 },
		],
		items: [
			{ id: "steel_ingot", name: "Steel Ingot", type: "MATERIAL" },
			{ id: "arcane_essence", name: "Arcane Essence", type: "MATERIAL" },
			{ id: "copper_ingot", name: "Copper Ingot", type: "MATERIAL" },
			{ id: "sunleaf", name: "Sunleaf", type: "MATERIAL" },
			{
				id: "bp_steel_pickaxe",
				name: "Blueprint: Steel Pickaxe",
				type: "BLUEPRINT",
			},
			{
				id: "bp_sunfire_elixir",
				name: "Blueprint: Sunfire Elixir",
				type: "BLUEPRINT",
			},
		],
		coop_contracts: [],
		contract_contributions: [],
		user_inventory: [
			{
				user_id: "user-1",
				item_id: "steel_ingot",
				quantity: 10,
				tool_durability: null,
			},
		],
		nextContractId: 1,
		blueprintLockOrders: [],
	};
}

function getField(row: Row, key: string): unknown {
	const bare = key.includes(".") ? (key.split(".")[1] ?? key) : key;
	return row[key] ?? row[bare];
}

function parseJoinTarget(spec: string): { table: string; alias: string } {
	const parts = spec.split(/\s+as\s+/i);
	const table = parts[0] ?? spec;
	const alias = parts[1] ?? table;
	return { table, alias };
}

function createFakeKysely(state: FakeDbState): KyselyService {
	const getTable = (name: string): Row[] => {
		const map: Record<string, Row[]> = {
			users: state.users,
			items: state.items,
			coop_contracts: state.coop_contracts,
			contract_contributions: state.contract_contributions,
			user_inventory: state.user_inventory,
		};
		const table = map[name];
		if (!table) throw new Error(`Unknown table: ${name}`);
		return table;
	};

	const makeSelect = (tableName: string) => {
		let rows: Row[] = getTable(tableName).map((r) => {
			const prefixed: Row = { ...r };
			for (const [k, v] of Object.entries(r)) {
				prefixed[`${tableName}.${k}`] = v;
			}
			return prefixed;
		});
		const preds: Array<(r: Row) => boolean> = [];
		const orders: Array<{ key: string; dir: "asc" | "desc" }> = [];
		let limitCount: number | null = null;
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
			if (limitCount !== null) {
				result = result.slice(0, limitCount);
			}
			if (locked && tableName === "user_inventory") {
				if (lockedEqItemIds.length > 0) {
					state.blueprintLockOrders.push(...lockedEqItemIds);
				}
			}
			return result;
		};

		const applyJoin = (
			joinSpec: string,
			leftKey: string,
			rightKey: string,
			isLeftJoin: boolean,
		) => {
			const { table, alias } = parseJoinTarget(joinSpec);
			const rightRows = getTable(table);
			const joined: Row[] = [];
			for (const left of rows) {
				const matches = rightRows.filter(
					(right) => getField(left, rightKey) === getField(right, leftKey),
				);
				if (matches.length > 0) {
					for (const right of matches) {
						const merged: Row = { ...left };
						for (const [k, v] of Object.entries(right)) {
							merged[`${alias}.${k}`] = v;
							if (!(k in merged)) merged[k] = v;
						}
						joined.push(merged);
					}
				} else if (isLeftJoin) {
					joined.push({ ...left });
				}
			}
			rows = joined;
		};

		const mapAliases = (cols: unknown, row: Row): Row => {
			if (!Array.isArray(cols)) return row;
			const mapped: Row = { ...row };
			for (const col of cols) {
				if (typeof col !== "string") continue;
				const match = /^(.+)\s+as\s+(.+)$/i.exec(col);
				if (match?.[1] && match[2]) {
					mapped[match[2]] = getField(row, match[1]);
				}
			}
			return mapped;
		};

		let selectedCols: unknown = null;

		const builder = {
			innerJoin(spec: string, leftKey: string, rightKey: string) {
				applyJoin(spec, leftKey, rightKey, false);
				return builder;
			},
			leftJoin(spec: string, leftKey: string, rightKey: string) {
				applyJoin(spec, leftKey, rightKey, true);
				return builder;
			},
			select(cols: unknown) {
				selectedCols = cols;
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
					if (op === ">") {
						const a =
							actual instanceof Date ? actual.getTime() : Number(actual);
						const b = val instanceof Date ? val.getTime() : Number(val);
						return a > b;
					}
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
			limit(n: number) {
				limitCount = n;
				return builder;
			},
			forUpdate() {
				locked = true;
				return builder;
			},
			async execute() {
				return run().map((r) => mapAliases(selectedCols, r));
			},
			async executeTakeFirst() {
				const row = run()[0];
				return row ? mapAliases(selectedCols, row) : undefined;
			},
			async executeTakeFirstOrThrow() {
				if (typeof selectedCols === "function") {
					return { cnt: run().length };
				}
				const row = run()[0];
				if (!row) throw new Error(`No row found in ${tableName}`);
				return mapAliases(selectedCols, row);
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
				preds.push((r) => {
					if (op === "=") return r[col] === val;
					if (op === "<=") {
						const a =
							r[col] instanceof Date
								? (r[col] as Date).getTime()
								: Number(r[col]);
						const b = val instanceof Date ? val.getTime() : Number(val);
						return a <= b;
					}
					return false;
				});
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
		let payload: Row | Row[] = [];
		const builder = {
			values(vals: Row | Row[]) {
				payload = vals;
				return builder;
			},
			async execute() {
				const list = Array.isArray(payload) ? payload : [payload];
				for (const row of list) {
					if (tableName === "coop_contracts") {
						getTable(tableName).push({
							id: String(state.nextContractId++),
							...row,
						});
					} else {
						getTable(tableName).push({ ...row });
					}
				}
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

describe("ContractsService (characterization)", () => {
	let state: FakeDbState;
	let redis: {
		acquireLock: jest.Mock<RedisService["acquireLock"]>;
		releaseLock: jest.Mock<RedisService["releaseLock"]>;
	};
	let registration: {
		ensureUserRegistered: jest.Mock<(userId: string) => Promise<void>>;
	};
	let service: ContractsService;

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
		};
		registration = {
			ensureUserRegistered: jest
				.fn<(userId: string) => Promise<void>>()
				.mockResolvedValue(undefined),
		};
		service = new ContractsService(
			createFakeKysely(state),
			redis as unknown as RedisService,
			registration as unknown as UserRegistrationService,
		);
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	describe("rotateContracts", () => {
		it("expires past-due contracts and fills up to MAX_ACTIVE_CONTRACTS from unused templates", async () => {
			state.coop_contracts.push(
				{
					id: "1",
					title: "Old",
					target_item_id: "steel_ingot",
					target_qty: 100,
					current_qty: 0,
					reward_coin_pool: 1000,
					reward_blueprint_item_id: "bp_steel_pickaxe",
					status: "ACTIVE",
					ends_at: new Date("2026-12-20T11:00:00.000Z"),
				},
				{
					id: "2",
					title: "Current Steel",
					target_item_id: "steel_ingot",
					target_qty: 5000,
					current_qty: 0,
					reward_coin_pool: 50000,
					reward_blueprint_item_id: "bp_steel_pickaxe",
					status: "ACTIVE",
					ends_at: new Date("2026-12-21T12:00:00.000Z"),
				},
			);

			await service.rotateContracts();
			expect(state.coop_contracts.find((c) => c.id === "1")?.status).toBe(
				"EXPIRED",
			);
			const active = state.coop_contracts.filter((c) => c.status === "ACTIVE");
			expect(active).toHaveLength(2);
			expect(active.map((c) => c.target_item_id)).toEqual([
				"steel_ingot",
				"arcane_essence",
			]);
			expect(redis.releaseLock).toHaveBeenCalledTimes(1);
		});
	});

	describe("viewContracts & searchActiveContracts", () => {
		it("lists active non-expired contracts and counts unclaimed completed contributions", async () => {
			state.coop_contracts.push(
				{
					id: "1",
					title: "Royal Foundry",
					target_item_id: "steel_ingot",
					target_qty: 100,
					current_qty: 20,
					reward_coin_pool: 1000,
					reward_blueprint_item_id: "bp_steel_pickaxe",
					status: "ACTIVE",
					ends_at: new Date("2026-12-21T12:00:00.000Z"),
				},
				{
					id: "2",
					title: "Done Contract",
					target_item_id: "sunleaf",
					target_qty: 50,
					current_qty: 50,
					reward_coin_pool: 500,
					reward_blueprint_item_id: "bp_sunfire_elixir",
					status: "COMPLETED",
					ends_at: new Date("2026-12-21T12:00:00.000Z"),
				},
			);
			state.contract_contributions.push({
				contract_id: "2",
				user_id: "user-1",
				contributed_qty: 50,
				reward_claimed: false,
			});

			const view = await service.viewContracts("user-1");
			expect(view.activeContracts).toHaveLength(1);
			expect(view.activeContracts[0]).toMatchObject({
				id: "1",
				targetItemName: "Steel Ingot",
				rewardBlueprintName: "Blueprint: Steel Pickaxe",
			});
			expect(view.unclaimedCount).toBe(1);

			const search = await service.searchActiveContracts("foundry");
			expect(search).toEqual([
				{ name: "#1 Royal Foundry (20/100)", value: "1" },
			]);
		});
	});

	describe("contribute", () => {
		it("validates contract id format, status, expiry, and owned inventory", async () => {
			expect(await service.contribute("user-1", "abc", 1)).toEqual({
				ok: false,
				reason: "NOT_FOUND",
			});
			expect(await service.contribute("user-1", "99", 1)).toEqual({
				ok: false,
				reason: "NOT_FOUND",
			});

			state.coop_contracts.push({
				id: "1",
				title: "Expired",
				target_item_id: "steel_ingot",
				target_qty: 100,
				current_qty: 0,
				reward_coin_pool: 1000,
				reward_blueprint_item_id: "bp_steel_pickaxe",
				status: "ACTIVE",
				ends_at: new Date("2026-12-20T12:00:00.000Z"),
			});
			expect(await service.contribute("user-1", "1", 5)).toEqual({
				ok: false,
				reason: "EXPIRED",
			});

			const contract = state.coop_contracts[0];
			if (!contract) throw new Error("Missing contract");
			contract.ends_at = new Date("2026-12-22T12:00:00.000Z");
			expect(await service.contribute("user-1", "1", 20)).toEqual({
				ok: false,
				reason: "INSUFFICIENT_ITEMS",
			});
		});

		it("clamps contribution to remaining needed, removes depleted inventory, and completes contract", async () => {
			state.coop_contracts.push({
				id: "1",
				title: "Steel Goal",
				target_item_id: "steel_ingot",
				target_qty: 100,
				current_qty: 90,
				reward_coin_pool: 1000,
				reward_blueprint_item_id: "bp_steel_pickaxe",
				status: "ACTIVE",
				ends_at: new Date("2026-12-22T12:00:00.000Z"),
			});

			const res = await service.contribute("user-1", "1", 50);
			expect(res).toEqual({
				ok: true,
				contractTitle: "Steel Goal",
				acceptedQty: 10,
				currentQty: 100,
				targetQty: 100,
				completedNow: true,
			});
			expect(state.coop_contracts[0]?.status).toBe("COMPLETED");
			expect(
				state.user_inventory.find((r) => r.item_id === "steel_ingot"),
			).toBeUndefined();
			expect(state.contract_contributions[0]).toMatchObject({
				contract_id: "1",
				user_id: "user-1",
				contributed_qty: 10,
				reward_claimed: false,
			});
		});
	});

	describe("claimAllRewards", () => {
		it("pays proportional coins and grants blueprints for eligible completed contracts", async () => {
			state.coop_contracts.push(
				{
					id: "1",
					title: "Steel Goal",
					target_item_id: "steel_ingot",
					target_qty: 100,
					current_qty: 100,
					reward_coin_pool: 1000,
					reward_blueprint_item_id: "bp_steel_pickaxe",
					status: "COMPLETED",
					ends_at: new Date("2026-12-22T12:00:00.000Z"),
				},
				{
					id: "2",
					title: "Sunleaf Goal",
					target_item_id: "sunleaf",
					target_qty: 100,
					current_qty: 100,
					reward_coin_pool: 2000,
					reward_blueprint_item_id: "bp_sunfire_elixir",
					status: "COMPLETED",
					ends_at: new Date("2026-12-22T12:00:00.000Z"),
				},
			);
			state.contract_contributions.push(
				{
					contract_id: "2",
					user_id: "user-1",
					contributed_qty: 10,
					reward_claimed: false,
				},
				{
					contract_id: "1",
					user_id: "user-1",
					contributed_qty: 20,
					reward_claimed: false,
				},
			);

			const claimed = await service.claimAllRewards("user-1");
			expect(claimed).toEqual([
				{
					title: "Steel Goal",
					coins: 200,
					blueprintName: "Blueprint: Steel Pickaxe",
				},
				{
					title: "Sunleaf Goal",
					coins: 200,
					blueprintName: "Blueprint: Sunfire Elixir",
				},
			]);
			expect(state.blueprintLockOrders).toEqual([
				"bp_steel_pickaxe",
				"bp_sunfire_elixir",
			]);
			expect(state.users[0]?.global_coins).toBe(500);
			expect(
				state.user_inventory.find((r) => r.item_id === "bp_steel_pickaxe")
					?.quantity,
			).toBe(1);
			expect(
				state.user_inventory.find((r) => r.item_id === "bp_sunfire_elixir")
					?.quantity,
			).toBe(1);
		});
	});
});
