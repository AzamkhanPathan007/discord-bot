import {
	Column,
	Entity,
	JoinColumn,
	ManyToOne,
	PrimaryColumn,
	type Relation,
} from "typeorm";
import type { ProfessionName } from "../kysely.types.js";
import { UserEntity } from "./user.entity.js";

@Entity({ name: "user_professions" })
export class UserProfessionEntity {
	@PrimaryColumn({ type: "varchar", length: 24 })
	public user_id!: string;

	@PrimaryColumn({
		type: "enum",
		enum: ["MINING", "FORAGING", "SMITHING", "ARTIFICING"],
	})
	public profession!: ProfessionName;

	@Column({ type: "tinyint", unsigned: true, default: 1 })
	public level!: number;

	@Column({ type: "bigint", unsigned: true, default: "0" })
	public xp!: string;

	@ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "user_id", referencedColumnName: "discord_user_id" })
	public user!: Relation<UserEntity>;
}
