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
import type { CraftQueueStatus } from "../kysely.types.js";
import { RecipeEntity } from "./recipe.entity.js";
import { UserEntity } from "./user.entity.js";

@Entity({ name: "crafting_queue" })
@Index("idx_crafting_queue_user_status", ["user_id", "status"])
export class CraftingQueueEntity {
	@PrimaryGeneratedColumn({ type: "bigint", unsigned: true })
	public id!: string;

	@Column({ type: "varchar", length: 24 })
	public user_id!: string;

	@Column({ type: "varchar", length: 64 })
	public recipe_id!: string;

	@Column({ type: "int", unsigned: true })
	public quantity!: number;

	@Column({
		type: "enum",
		enum: ["IN_PROGRESS", "DONE", "CLAIMED"],
		default: "IN_PROGRESS",
	})
	public status!: CraftQueueStatus;

	@Column({ type: "datetime", precision: 3 })
	public completes_at!: Date;

	@CreateDateColumn({ type: "datetime", precision: 3 })
	public created_at!: Date;

	@ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "user_id", referencedColumnName: "discord_user_id" })
	public user!: Relation<UserEntity>;

	@ManyToOne(() => RecipeEntity, { onDelete: "RESTRICT" })
	@JoinColumn({ name: "recipe_id", referencedColumnName: "id" })
	public recipe!: Relation<RecipeEntity>;
}
