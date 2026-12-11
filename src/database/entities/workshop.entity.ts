import {
	Column,
	Entity,
	JoinColumn,
	OneToOne,
	PrimaryColumn,
	type Relation,
} from "typeorm";
import { UserEntity } from "./user.entity.js";

@Entity({ name: "workshops" })
export class WorkshopEntity {
	@PrimaryColumn({ type: "varchar", length: 24 })
	public user_id!: string;

	@Column({ type: "tinyint", unsigned: true, default: 1 })
	public workshop_tier!: number;

	@Column({
		type: "datetime",
		precision: 3,
		default: () => "CURRENT_TIMESTAMP(3)",
	})
	public last_claimed_at!: Date;

	@OneToOne(() => UserEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "user_id", referencedColumnName: "discord_user_id" })
	public user!: Relation<UserEntity>;
}
