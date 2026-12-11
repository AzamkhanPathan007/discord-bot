import {
	Column,
	Entity,
	JoinColumn,
	ManyToOne,
	PrimaryColumn,
	type Relation,
} from "typeorm";
import type { CraftingProfession } from "../kysely.types.js";
import { ItemEntity } from "./item.entity.js";

@Entity({ name: "recipes" })
export class RecipeEntity {
	@PrimaryColumn({ type: "varchar", length: 64 })
	public id!: string;

	@Column({ type: "varchar", length: 100 })
	public name!: string;

	@Column({ type: "enum", enum: ["SMITHING", "ARTIFICING"] })
	public profession!: CraftingProfession;

	@Column({ type: "tinyint", unsigned: true, default: 1 })
	public required_level!: number;

	@Column({ type: "bigint", unsigned: true, default: "0" })
	public coin_fee!: string;

	@Column({ type: "int", unsigned: true, default: 0 })
	public craft_duration_seconds!: number;

	@Column({ type: "varchar", length: 64 })
	public output_item_id!: string;

	@Column({ type: "int", unsigned: true, default: 1 })
	public output_qty!: number;

	@Column({ type: "varchar", length: 64, nullable: true })
	public requires_blueprint_id!: string | null;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT" })
	@JoinColumn({ name: "output_item_id", referencedColumnName: "id" })
	public outputItem!: Relation<ItemEntity>;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT", nullable: true })
	@JoinColumn({ name: "requires_blueprint_id", referencedColumnName: "id" })
	public requiresBlueprint!: Relation<ItemEntity> | null;
}
