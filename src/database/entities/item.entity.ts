import { Column, Entity, PrimaryColumn } from "typeorm";
import type { ItemType } from "../kysely.types.js";

@Entity({ name: "items" })
export class ItemEntity {
	@PrimaryColumn({ type: "varchar", length: 64 })
	public id!: string;

	@Column({ type: "varchar", length: 100 })
	public name!: string;

	@Column({
		type: "enum",
		enum: ["MATERIAL", "TOOL", "CONSUMABLE", "BLUEPRINT"],
	})
	public type!: ItemType;

	@Column({ type: "tinyint", unsigned: true })
	public tier!: number;

	@Column({ type: "int", unsigned: true, nullable: true })
	public max_durability!: number | null;

	@Column({ type: "decimal", precision: 4, scale: 2, default: "1.00" })
	public yield_multiplier!: string;

	@Column({ type: "smallint", unsigned: true, default: 0 })
	public stamina_restore!: number;

	@Column({ type: "bigint", unsigned: true, default: "0" })
	public base_value!: string;
}
