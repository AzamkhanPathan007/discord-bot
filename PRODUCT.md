# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Discord Members**: Players interacting with `/roll` (**RPS Match**) and viewing game outcomes or stats, both inside Discord channels and via companion web views outside Discord.

## Product Purpose

A NestJS + Necord (`discord.js`) Discord bot providing localized, interactive guild commands (currently `/roll` **RPS Match**), with companion web UIs (such as embed previews or game/stats views) to design and extend the experience outside Discord.

## Positioning

Fast, localized Discord interactions with strict lifecycle state management (reply-scoped collectors, disabled post-match controls, non-caller guardrails) and clear visual hierarchy.

## Operating Context

- Primary runtime: Discord guild channels via slash commands, embeds, and button `ActionRow`s.
- Companion UI / preview surface: Browser-based web views or embed builders/mockups outside Discord.

## Capabilities and Constraints

- **Domain terminology**: Follow `GLOSSARY.md` (**Discord Member**, **RPS Match**).
- **Discord Embed constraints**: Native Discord `EmbedBuilder` payloads use Discord's fixed layout slots (author, title, description, inline/block fields, footer, thumbnail/image, accent color bar, and up to 5 `ActionRow`s) rather than custom HTML/CSS.
- **Companion web stack**: Undecided (no web frontend framework or server routes exist in the repo yet).

## Evidence on Hand

- Implemented NestJS + Necord command flow in `src/commands/basics/basics.commands.ts`, localized button components in `src/shared/components/`, and `en-US` translations in `src/localization/locales/en-us.ts`.
- Domain definitions in `GLOSSARY.md`.
- No `DESIGN.md` or web frontend exists yet.

## Product Principles

1. **Preserve canonical domain language**: Use **Discord Member** and **RPS Match** consistently across copy and UI.
2. **Respect platform boundaries**: Design Discord embeds within Discord's native component/embed grammar, and use web surfaces for rich interactive previews or out-of-Discord stats/games.
3. **Clear state transitions**: Always communicate active, resolved, unauthorized, and timed-out states unambiguously.
