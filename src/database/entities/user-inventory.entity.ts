import {
	Column,
	Entity,
	JoinColumn,
	ManyToOne,
	PrimaryColumn,
	type Relation,
} from "typeorm";
import { ItemEntity } from "./item.entity.js";
import { UserEntity } from "./user.entity.js";

@Entity({ name: "user_inventory" })
export class UserInventoryEntity {
	@PrimaryColumn({ type: "varchar", length: 24 })
	public user_id!: string;

	@PrimaryColumn({ type: "varchar", length: 64 })
	public item_id!: string;

	@Column({ type: "int", unsigned: true, default: 0 })
	public quantity!: number;

	@Column({ type: "int", unsigned: true, nullable: true })
	public tool_durability!: number | null;

	@ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "user_id", referencedColumnName: "discord_user_id" })
	public user!: Relation<UserEntity>;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT" })
	@JoinColumn({ name: "item_id", referencedColumnName: "id" })
	public item!: Relation<ItemEntity>;
}
