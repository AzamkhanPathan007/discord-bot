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

## Thermo-Nuclear Code Quality Standards

All changes and reviews are held to the `.agents/skills/thermo-nuclear-code-quality-review/SKILL.md` bar (`/thermo-nuclear-code-quality-review`):

- **Structural simplification ("code judo")**: Delete complexity rather than rearranging it; collapse unnecessary layers, modes, conditionals, and indirection.
- **File size**: Do not push a file from under 1,000 lines to over 1,000 lines without a compelling structural reason; decompose into focused modules first.
- **No spaghetti growth**: Reject ad-hoc conditionals, one-off booleans/flags, or special cases bolted onto unrelated flows; model state explicitly instead.
- **Direct, boring code**: Flag thin wrappers, identity abstractions, pass-through helpers, and magical generic mechanisms that add indirection without clarity.
- **Clean type & boundary contracts**: Question unnecessary `any`, `unknown`, casts, optionality, or silent fallbacks; make invariants explicit at the boundary.
- **Canonical layer & helper reuse**: Keep feature logic out of shared paths, avoid duplicating existing helpers, and place code in the module/layer that owns the concept.
- **Parallel & atomic orchestration**: Run independent async work in parallel and keep related state updates atomic.
