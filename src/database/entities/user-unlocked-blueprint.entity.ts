import {
	CreateDateColumn,
	Entity,
	JoinColumn,
	ManyToOne,
	PrimaryColumn,
	type Relation,
} from "typeorm";
import { ItemEntity } from "./item.entity.js";
import { UserEntity } from "./user.entity.js";

@Entity({ name: "user_unlocked_blueprints" })
export class UserUnlockedBlueprintEntity {
	@PrimaryColumn({ type: "varchar", length: 24 })
	public user_id!: string;

	@PrimaryColumn({ type: "varchar", length: 64 })
	public blueprint_item_id!: string;

	@CreateDateColumn({ type: "datetime", precision: 3 })
	public unlocked_at!: Date;

	@ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "user_id", referencedColumnName: "discord_user_id" })
	public user!: Relation<UserEntity>;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT" })
	@JoinColumn({ name: "blueprint_item_id", referencedColumnName: "id" })
	public blueprintItem!: Relation<ItemEntity>;
}
