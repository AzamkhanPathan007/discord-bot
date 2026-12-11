import {
	Column,
	Entity,
	JoinColumn,
	ManyToOne,
	PrimaryColumn,
	type Relation,
} from "typeorm";
import { ItemEntity } from "./item.entity.js";
import { RecipeEntity } from "./recipe.entity.js";

@Entity({ name: "recipe_ingredients" })
export class RecipeIngredientEntity {
	@PrimaryColumn({ type: "varchar", length: 64 })
	public recipe_id!: string;

	@PrimaryColumn({ type: "varchar", length: 64 })
	public item_id!: string;

	@Column({ type: "int", unsigned: true })
	public quantity!: number;

	@ManyToOne(() => RecipeEntity, { onDelete: "CASCADE" })
	@JoinColumn({ name: "recipe_id", referencedColumnName: "id" })
	public recipe!: Relation<RecipeEntity>;

	@ManyToOne(() => ItemEntity, { onDelete: "RESTRICT" })
	@JoinColumn({ name: "item_id", referencedColumnName: "id" })
	public item!: Relation<ItemEntity>;
}
