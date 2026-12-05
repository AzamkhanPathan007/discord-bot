# Coding Standards

Non-obvious project conventions and parser constraints not enforced automatically by Biome or TypeScript:

## Necord `@Context()` Parameter Destructuring

Do not array-destructure directly inside a `@Context()` parameter (`@Context() [client]: ContextOf<...>`). `@stryker-mutator/instrumenter` uses `@babel/parser` with `decorators-legacy`, which throws `BABEL_PARSE_ERROR` on decorated destructuring patterns.

Accept the context tuple as a named parameter and destructure inside the method body:

```ts
public onReady(@Context() context: ContextOf<"clientReady">) {
	const [client] = context;
}
```

## NestJS DI Value Imports

Keep constructor-injected services and providers as value `import` statements (never `import type`). With `verbatimModuleSyntax: true` and `emitDecoratorMetadata: true`, `import type` erases runtime metadata and breaks NestJS dependency injection. (`style.useImportType` is disabled in `biome.json` for this reason.)
