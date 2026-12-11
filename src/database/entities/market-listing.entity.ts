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
import type { MarketListingStatus } from "../kysely.types.js";
import { ItemEntity } from "./item.entity.js";
import { UserEntity } from "./user.entity.js";

@Entity({ name: "market_listings" })
@Index("idx_market_listings_book", ["status", "item_id", "unit_price"])
@Index("idx_market_listings_expiry", ["status", "expires_at"])
export class MarketListingEntity {
	@PrimaryGeneratedColumn({ type: "bigint", unsigned: true })
	public id!: string;

	@Column({ type: "varchar", length: 24 })
	public seller_id!: string;

	@Column({ type: "varchar", length: 64 })
	public item_id!: string;

	@Column({ type: "int", unsigned: true })
	public qty!: number;

	@Column({ type: "bigint", unsigned: true })
	public unit_price!: string;

	@Column({
		type: "enum",
		enum: ["OPEN", "SOLD", "CANCELLED", "EXPIRED"],
		default: "OPEN",
	})
	public status!: MarketListingStatus;

	@Column({ type: "datetime", precision: 3 })
	public expires_at!: Date;

	@CreateDateColumn({ type: "datetime", precision: 3 })
	public created_at!: Date;

	@ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "seller_id", referencedColumnName: "discord_user_id" })
	public seller!: Relation<UserEntity>;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT" })
	@JoinColumn({ name: "item_id", referencedColumnName: "id" })
	public item!: Relation<ItemEntity>;
}
