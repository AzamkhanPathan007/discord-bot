import {
	Column,
	Entity,
	JoinColumn,
	ManyToOne,
	PrimaryColumn,
	type Relation,
} from "typeorm";
import { CoopContractEntity } from "./coop-contract.entity.js";
import { UserEntity } from "./user.entity.js";

@Entity({ name: "contract_contributions" })
export class ContractContributionEntity {
	@PrimaryColumn({ type: "bigint", unsigned: true })
	public contract_id!: string;

	@PrimaryColumn({ type: "varchar", length: 24 })
	public user_id!: string;

	@Column({ type: "int", unsigned: true, default: 0 })
	public contributed_qty!: number;

	@Column({ type: "boolean", default: false })
	public reward_claimed!: boolean;

	@ManyToOne(() => CoopContractEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "contract_id", referencedColumnName: "id" })
	public contract!: Relation<CoopContractEntity>;

	@ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "user_id", referencedColumnName: "discord_user_id" })
	public user!: Relation<UserEntity>;
}
