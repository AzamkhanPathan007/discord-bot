import { IntegerOption, StringOption } from "necord";

export class ContractContributeDto {
	@StringOption({
		name: "contract_id",
		description: "Active Co-Op Contract to contribute to",
		required: true,
		autocomplete: true,
	})
	public contract_id!: string;

	@IntegerOption({
		name: "quantity",
		description: "Quantity of the required Material to donate",
		required: true,
		min_value: 1,
	})
	public quantity!: number;
}
