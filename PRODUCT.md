# Product

<!-- impeccable:product-schema 1 -->

## Platform

discord

## Users

- **Users**: Players registered in **Embervale** interacting across Discord servers with a persistent global **Coins** balance, **Stamina**, **Professions**, **Workshops**, **Market Listings**, and **Co-Op Contracts**.

## Product Purpose

**Embervale** is a NestJS 12 + Necord (`discord.js`) cross-server Discord currency, gathering, crafting, market, and co-op contract game backed by MySQL (TypeORM + Kysely) and Redis.

## Positioning

Fast, atomic, cross-server Discord gameplay with Redis-backed cooldowns/lobbies/locks, ACID MySQL transactions, stateless button/select interactions, and `en-US` localization.

## Operating Context

- Primary runtime: Discord guild channels via global slash commands (`/gather`, `/craft`, `/market`, `/contracts`, `/inventory`), message-scoped collectors, and stateless buttons/select menus.

## Capabilities and Constraints

- **Domain terminology**: Follow `GLOSSARY.md` (**User**, **Coins**, **Stamina**, **Profession**, **Item**, **Material**, **Tool**, **Consumable**, **Blueprint**, **Recipe**, **Vein Board**, **Expedition**, **Workshop**, **Market Listing**, **Co-Op Contract**).
- **Discord Embed constraints**: Native Discord `EmbedBuilder` payloads use fixed layout slots and up to 5 `ActionRow`s.
- **Localization**: `en-US` only.

## Evidence on Hand

- Implemented NestJS + Necord modules in `src/database/`, `src/redis/`, `src/economy/`, `src/gather/`, `src/craft/`, `src/market/`, and `src/contracts/`.
- Domain definitions in `GLOSSARY.md` and player guide in `docs/GAME_GUIDE.md`.

## Product Principles

1. **Preserve canonical domain language**: Use `GLOSSARY.md` terms consistently across copy and UI.
2. **Fail-closed fast state**: Protect market trades, lobbies, and cooldowns with Redis locks and atomic MySQL transactions.
3. **Clear state transitions**: Always communicate cooldowns, timers (`<t:unix:R>`), and caller-only interaction rules unambiguously.
