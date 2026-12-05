# Keep Jest with `@swc/jest` in ESM Mode Instead of Vitest

We kept Jest (`@swc/jest`) with `--experimental-vm-modules` and replaced `ts-node` with `tsx` for TypeORM CLI rather than switching the test runner to Vitest or relying on Node 26 native type stripping. NestJS and TypeORM depend on `experimentalDecorators` and `emitDecoratorMetadata` (which Node native type stripping rejects), and keeping Jest + SWC avoids rewriting the test harness while maintaining ESM compatibility across unit, E2E, and Stryker mutation tests.

## Considered Options

- **Vitest**: ESM-native, but rejected to stay on the existing Jest + SWC compiler pipeline.
- **Node 26 native type stripping**: Rejected for TypeORM CLI because it does not support legacy parameter/class decorators or decorator metadata.
