/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
	packageManager: "npm",
	testRunner: "jest",
	testRunnerNodeArgs: ["--experimental-vm-modules"],
	coverageAnalysis: "perTest",
	mutate: [
		"src/**/*.ts",
		"!src/**/*.spec.ts",
		"!src/main.ts",
		"!src/schemas/**/*.ts",
		"!src/**/*.module.ts",
		"!src/shared/constant/**/*.ts",
		"!src/shared/interface/**/*.ts",
	],
	thresholds: {
		high: 85,
		low: 70,
		break: 70,
	},
};
