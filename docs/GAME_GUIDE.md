# Embervale Player Guide

Welcome to **Embervale** — a cross-server Discord currency, gathering, crafting, trading, and co-op milestone game. Your **Coins**, **Stamina**, **Professions**, **Items**, and **Workshops** follow you across every Discord server where the bot is active!

---

## Getting Started

- **Auto-Registration**: Run any game command to register automatically with:
  - **100 Coins**
  - **100 / 100 Stamina** (regenerates **+1 Stamina per minute** up to 100)
  - **Level 1 (0 XP)** in all 4 **Professions**: **Mining**, **Foraging**, **Smithing**, and **Artificing**
  - **Tier 1 Workshop**

---

## Commands & Gameplay Loops

### 1. `/gather` — Mining & Foraging

- **Solo Vein Board** (`/gather profession:Mining|Foraging`):
  - Costs **10 Stamina** and triggers a **30s cooldown**.
  - Click the **✨ glowing node** on the 3×3 board within **10 seconds** for **2x yield** and **20 XP** (missing or timing out still grants **1x yield** and **15 XP**).
  - Your highest-tier owned **Tool** (e.g., Copper/Steel Pickaxe or Sickle) is used automatically, boosting yield and consuming `1` durability per run.
- **Co-Op Expedition** (`/gather profession:... mode:Co-Op`):
  - Costs **15 Stamina** and opens a **20-second party lobby** for up to **4 Users**.
  - Grants **+25% yield per extra party member** (`1.0x` to `1.75x`) and unlocks rare **Blueprint** drops when **2+ Users** join!

### 2. `/craft` — Smithing & Artificing

- Run `/craft recipe:<name> [quantity:1..25]` using autocomplete to pick a **Recipe**.
- **Tier 1 Recipes** (e.g., Copper Ingot, Copper Tools, Herbal Stamina Tonic) craft **instantly**.
- **Tier 2+ Recipes** (e.g., Steel Ingot, Steel Pickaxe, Sunfire Elixir) enter your timed **Crafting Queue** (`2 + workshop_tier` slots). Click **Claim Item** once the `<t:unix:R>` timer finishes!
- Some advanced **Recipes** require learning a **Blueprint** first via `/inventory`.

### 3. `/market` — Global Order Book

- `/market browse [item] [type] [page]`: Browse open **Market Listings** sorted by lowest unit price, with 1-click **Buy** buttons.
- `/market list item:<name> quantity:<qty> unit_price:<coins>`: Escrow **Items** for **48 hours** (max `10` active listings; **Tools** must be full durability).
- `/market buy listing_id:<id>`: Atomically purchase a listing. A **5% Coins tax sink** is deducted from the total price.
- `/market cancel listing_id:<id>`: Cancel your open listing and reclaim escrowed **Items**.

### 4. `/contracts` — Global Co-Op Milestones

- `/contracts view`: View the **2 active 72-hour global Co-Op Contracts** and any unclaimed completed rewards.
- `/contracts contribute contract_id:<id> quantity:<qty>`: Donate **Materials** toward the community goal (automatically clamped at 100%).
- `/contracts claim`: Once a contract hits 100%, collect your proportional **Coins** share — plus a rare **Blueprint** if you contributed **>= 5%** or placed in the **Top 3**!

### 5. `/inventory` — Unified Dashboard

- Run `/inventory [user]` to inspect your (or another **User**'s read-only) progression across 5 tabs:
  - **Overview**: **Coins**, **Stamina**, **Profession** levels, **Workshop** passive income (`Collect Workshop` / `Upgrade Workshop`), and ready crafts (`Claim All Ready`).
  - **Materials**, **Tools** (with durability), **Use / Learn** (drink **Stamina** tonics or learn **Blueprints**), and **Queue**.
