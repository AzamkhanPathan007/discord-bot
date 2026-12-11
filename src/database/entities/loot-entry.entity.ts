import {
	Column,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	type Relation,
} from "typeorm";
import type { GatheringProfession, GatherMode } from "../kysely.types.js";
import { ItemEntity } from "./item.entity.js";

@Entity({ name: "loot_entries" })
@Index("uq_loot_entries_spec", ["profession", "min_level", "mode", "item_id"], {
	unique: true,
})
export class LootEntryEntity {
	@PrimaryGeneratedColumn({ type: "int", unsigned: true })
	public id!: number;

	@Column({ type: "enum", enum: ["MINING", "FORAGING"] })
	public profession!: GatheringProfession;

	@Column({ type: "tinyint", unsigned: true, default: 1 })
	public min_level!: number;

	@Column({ type: "enum", enum: ["SOLO", "COOP"] })
	public mode!: GatherMode;

	@Column({ type: "varchar", length: 64 })
	public item_id!: string;

	@Column({ type: "int", unsigned: true })
	public min_qty!: number;

	@Column({ type: "int", unsigned: true })
	public max_qty!: number;

	@Column({ type: "int", unsigned: true })
	public weight!: number;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT" })
	@JoinColumn({ name: "item_id", referencedColumnName: "id" })
	public item!: Relation<ItemEntity>;
}
