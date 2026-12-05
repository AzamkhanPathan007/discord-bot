# Pin TypeScript 6.0.2 and Obey Necord Peer Dependencies

We pinned TypeScript to `^6.0.2` (rather than `7.0.2`) and treated `necord` as the governing parent package for `discord.js` and `@nestjs/*` major versions. `@nestjs/schematics@12.0.17` requires `typescript@^6.0.0` in its peer dependencies, TypeScript `7.0.2` drops the JS programmatic Compiler API, and obeying `necord@7.1.1` prevents peer-dependency mismatches across NestJS 12 and `discord.js` 14.

## Considered Options

- **TypeScript 7.0.2 with `--legacy-peer-deps`**: Rejected because it conflicts with `@nestjs/schematics@12.0.17` peer requirements and removes the JS Compiler API.
