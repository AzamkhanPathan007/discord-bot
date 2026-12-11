import {
	Column,
	CreateDateColumn,
	Entity,
	PrimaryColumn,
	UpdateDateColumn,
} from "typeorm";

@Entity({ name: "users" })
export class UserEntity {
	@PrimaryColumn({ type: "varchar", length: 24 })
	public discord_user_id!: string;

	@Column({ type: "bigint", unsigned: true, default: "100" })
	public global_coins!: string;

	@Column({ type: "smallint", unsigned: true, default: 100 })
	public stamina!: number;

	@Column({
		type: "datetime",
		precision: 3,
		default: () => "CURRENT_TIMESTAMP(3)",
	})
	public stamina_updated_at!: Date;

	@CreateDateColumn({ type: "datetime", precision: 3 })
	public created_at!: Date;

	@UpdateDateColumn({ type: "datetime", precision: 3 })
	public updated_at!: Date;
}
