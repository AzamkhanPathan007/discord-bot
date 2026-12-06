# Embervale Stack Compatibility Research (NestJS 12 + TypeScript 6 + ESM)

> Resolves [Wayfinder research ticket #23](https://github.com/AzamkhanPathan007/discord-bot/issues/23).

## Repo Baseline

From [package.json](../../package.json) and [tsconfig.json](../../tsconfig.json):

- **Runtime & Module System**: `"type": "module"` (native ESM), `@types/node: ^26.6.11`
- **TypeScript**: `typescript: ^6.0.2` with `"module": "nodenext"`, `"moduleResolution": "nodenext"`, `"verbatimModuleSyntax": true`, `"emitDecoratorMetadata": true`, `"experimentalDecorators": true`
- **Framework**: `@nestjs/common` / `@nestjs/core` `^12.6.3`, `@nestjs/typeorm: ^12.0.3`, `typeorm: ^1.1.4`

---

## 1. Redis Ecosystem: NestJS Ecosystem vs. Direct Client (`redis` vs. `ioredis`)

### NestJS's Own Redis Ecosystem

1. **`@nestjs/cache-manager` (`12.0.5`) + `@keyv/redis` (`6.1.0`)**:
   - Both publish native ESM (`"type": "module"` with `exports` maps); `@nestjs/cache-manager@12.0.5` supports `@nestjs/common` / `@nestjs/core` `^12.0.0` (Node `^20.19.0 || ^22.12.0 || >=24.0.0`), and `@keyv/redis@6.1.0` wraps `@redis/client@^6.2.1` (Node `>= 22.19.0`).
   - **Why it does not fit locks/cooldowns**: `Cache` (`CACHE_MANAGER`) is a generic key-value cache abstraction (`get`/`set`/`del`) that JSON-serializes values and does **not** expose atomic `SET key value PX ttl NX` or Lua `EVAL` script execution through its standard interface. Using it for distributed locks requires reaching into `@keyv/redis`'s internal client anyway, while paying unnecessary Keyv/JSON abstraction overhead. (Also note: Keyv requires attaching an explicit `'error'` listener to avoid unhandled rejections on disconnect.)
2. **`@nestjs/microservices` Redis Transport (`Transport.REDIS`)**:
   - Uses `ioredis` exclusively for Redis Pub/Sub event/message transport, not general-purpose key-value commands, distributed locks, or TTL cooldowns.

### Direct Redis Client Comparison (`redis` vs. `ioredis`)

| Criterion | `redis` (`node-redis` `6.4.0`) | `ioredis` (`6.1.1`) |
| --- | --- | --- |
| **Maintainer** | Redis Ltd. (official) | Community / open source |
| **Package format (`package.json`)** | `main: ./dist/index.js`, `types: ./dist/index.d.ts`, Node `>= 20.0.0` | `main: ./built/index.js`, `types: ./built/index.d.ts` (no `type` or `exports` field), Node `>= 20.0.0` |
| **TS 6 `nodenext` + `verbatimModuleSyntax`** | Clean named exports (`import { createClient, type RedisClientType } from 'redis'`) with no default-import interop issues | Default import (`import Redis from 'ioredis'`) can fail under `nodenext` with `This expression is not constructable`; requires named `import { Redis } from 'ioredis'` |
| **Connection lifecycle** | Explicit `await client.connect()` / `await client.quit()` (maps cleanly to NestJS `OnModuleInit` / `OnModuleDestroy`) | Connects implicitly on `new Redis()` |
| **Atomic `SET ... PX ... NX`** | `await client.set(key, token, { NX: true, PX: ttlMs })` → `'OK' \| null` | `await redis.set(key, token, 'PX', ttlMs, 'NX')` → `'OK' \| null` |
| **Lua `EVAL` unlock** | `await client.eval(script, { keys: [key], arguments: [token] })` | `await redis.eval(script, 1, key, token)` (or `defineCommand`) |
| **Ecosystem alignment** | Listed in `typeorm@1.1.4` `peerDependencies` (`^5.0.0 \|\| ^6.0.0`); shares `@redis/client` v6 with `@keyv/redis` | Used by `@nestjs/microservices` `Transport.REDIS` |

### Decision: `redis` (`node-redis` `^6.4.0`) in a Dedicated NestJS `RedisModule`

- Install `redis` (`^6.4.0`) and wrap a single managed `RedisClientType` in a global NestJS `RedisModule` / `RedisService` implementing `OnModuleInit` (`await client.connect()` + `'error'` listener) and `OnModuleDestroy` (`await client.quit()`).
- Use `client.set(key, token, { NX: true, PX: ttlMs })` for distributed locks and TTL cooldowns, and `client.eval(luaScript, { keys: [key], arguments: [token] })` for atomic token-checked lock release.
- Keep `RedisService` as a value import in constructor-injected consumers per [CODING_STANDARDS.md](../../CODING_STANDARDS.md) (`verbatimModuleSyntax: true` + `emitDecoratorMetadata: true`).

---

## 2. MySQL Driver: `mysql2` with `typeorm` (`^1.1.4`) & `@nestjs/typeorm` (`^12.0.3`)

- **Official TypeORM 1.x support**: TypeORM 1.0+ dropped the legacy `mysql` package and standardized on `mysql2` as its MySQL/MariaDB driver. `typeorm@1.1.4` (already in `package.json`) explicitly declares `"mysql2": "^3.15.3"` in `peerDependencies`.
- **`mysql2` (`3.26.1`)**: Satisfies `^3.15.3`, supports Node `>= 8.0`, ships built-in TypeScript declarations (`typings/mysql/index`), and provides an explicit `exports` map in `package.json` for `.` and `./promise`.
- **`@nestjs/typeorm` (`12.0.3`)**: Already in `package.json`; ships native ESM (`"type": "module"` + `exports`) and declares peer dependencies `@nestjs/common: ^10..^12`, `@nestjs/core: ^10..^12`, and `typeorm: ^0.3.0 || ^1.0.0-dev`.
- **TypeScript 6 (`nodenext` + `verbatimModuleSyntax`) & ESM caveats**:
  1. **Circular entity relations**: Wrap bidirectional TypeORM entity relation properties with `Relation<T>` (`import type { Relation } from 'typeorm'`) to prevent Node.js ESM `ReferenceError: Cannot access class before initialization`.
  2. **Explicit `.js` extensions**: Relative imports between local TypeScript files (entities, migrations) must use `.js` extensions under `module: "nodenext"`.
  3. **TypeORM 1.0 security default**: TypeORM 1.0+ enables `stringifyObjects: true` by default on MySQL connections.
  4. **Direct `mysql2` imports** (if ever needed outside TypeORM): Use `import mysql from 'mysql2/promise'` (or `import * as mysql from 'mysql2/promise'`) and `import type { ... } from 'mysql2/promise'` to satisfy `verbatimModuleSyntax: true`.

---

## 3. Task Scheduling: `@nestjs/schedule`

- **Version & NestJS 12 alignment**: `@nestjs/schedule@12.0.4` aligns its major version with NestJS 12 (`peerDependencies`: `@nestjs/common: "^11.0.0 || ^12.0.0"`, `@nestjs/core: "^11.0.0 || ^12.0.0"`, `dependencies`: `cron: "4.4.0"`).
- **ESM & TypeScript 6 compatibility**: Published as pure ESM (`"type": "module"`, `"exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } }`, `"engines": { "node": ">=20.19.0" }`), matching this repo's `package.json` and `tsconfig.json`.
- **Usage rule**: Import `ScheduleModule.forRoot()` **once in the root `AppModule` only**; importing it in feature modules duplicates scheduled task executions.

---

## Primary Sources

- NestJS Caching (`@nestjs/cache-manager` & `@keyv/redis`): https://docs.nestjs.com/techniques/caching
- NestJS Microservices Redis Transport: https://docs.nestjs.com/microservices/redis
- NestJS Task Scheduling (`@nestjs/schedule`): https://docs.nestjs.com/techniques/task-scheduling
- NestJS v12 Migration Guide: https://docs.nestjs.com/migration-guide
- TypeORM MySQL Driver & ESM Guides: https://typeorm.io/docs/drivers/mysql and https://typeorm.io/docs/guides/esm
- npm package registries (`npm view`): `@nestjs/schedule@12.0.4`, `@nestjs/cache-manager@12.0.5`, `@keyv/redis@6.1.0`, `@nestjs/typeorm@12.0.3`, `typeorm@1.1.4`, `mysql2@3.26.1`, `redis@6.4.0`, `ioredis@6.1.1`
- `node-redis` (`redis`) repository & docs: https://github.com/redis/node-redis
- `ioredis` repository & `nodenext` type resolution: https://github.com/redis/ioredis
- `mysql2` repository: https://github.com/sidorares/mysql2
