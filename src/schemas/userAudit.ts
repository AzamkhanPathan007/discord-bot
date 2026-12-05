import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity("user_audit")
export class UserAuditEntity {
	@PrimaryGeneratedColumn("increment")
	id!: number;

	@Column("varchar", { nullable: true })
	userId!: string | null;
}
