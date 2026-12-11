import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	type Relation,
} from "typeorm";
import type { CoopContractStatus } from "../kysely.types.js";
import { ItemEntity } from "./item.entity.js";

@Entity({ name: "coop_contracts" })
@Index("idx_coop_contracts_status_ends", ["status", "ends_at"])
export class CoopContractEntity {
	@PrimaryGeneratedColumn({ type: "bigint", unsigned: true })
	public id!: string;

	@Column({ type: "varchar", length: 120 })
	public title!: string;

	@Column({ type: "varchar", length: 64 })
	public target_item_id!: string;

	@Column({ type: "int", unsigned: true })
	public target_qty!: number;

	@Column({ type: "int", unsigned: true, default: 0 })
	public current_qty!: number;

	@Column({ type: "bigint", unsigned: true })
	public reward_coin_pool!: string;

	@Column({ type: "varchar", length: 64, nullable: true })
	public reward_blueprint_item_id!: string | null;

	@Column({
		type: "enum",
		enum: ["ACTIVE", "COMPLETED", "EXPIRED"],
		default: "ACTIVE",
	})
	public status!: CoopContractStatus;

	@Column({ type: "datetime", precision: 3 })
	public ends_at!: Date;

	@CreateDateColumn({ type: "datetime", precision: 3 })
	public created_at!: Date;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT" })
	@JoinColumn({ name: "target_item_id", referencedColumnName: "id" })
	public targetItem!: Relation<ItemEntity>;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT", nullable: true })
	@JoinColumn({ name: "reward_blueprint_item_id", referencedColumnName: "id" })
	public rewardBlueprintItem!: Relation<ItemEntity> | null;
}
