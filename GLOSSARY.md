# Embervale

A cross-server Discord currency, gathering, crafting, market, and co-op contract game built with NestJS and Necord.

## Language

**User**:
A Discord user registered in Embervale with a cross-server **Coins** balance, **Stamina**, **Professions**, and inventory.
_Avoid_: Player, member, account, Discord Member

**Coins**:
The single cross-server currency earned and spent by a **User** across gathering, crafting, **Market Listings**, and **Co-Op Contracts**.
_Avoid_: Gold, money, cash, balance

**Stamina**:
The regenerating action resource spent by a **User** to start a solo **Vein Board** or join a co-op **Expedition**.
_Avoid_: Energy, AP

**Profession**:
One of the four specialization tracks (**Mining**, **Foraging**, **Smithing**, **Artificing**) in which a **User** earns XP and levels to unlock higher-tier zones and **Recipes**.
_Avoid_: Skill, job, class

**Item**:
Any **Material**, **Tool**, **Consumable**, or **Blueprint** held in a **User**'s inventory.
_Avoid_: Object, asset, loot

**Material**:
A stackable raw or refined **Item** gathered from the world or crafted for use in **Recipes** and **Co-Op Contracts**.
_Avoid_: Resource, mat, ingredient

**Tool**:
An equippable gathering **Item** with durability that boosts a **User**'s yield during a **Vein Board** or **Expedition**.
_Avoid_: Gear, weapon, equipment

**Consumable**:
A stackable **Item** used by a **User** to restore **Stamina** or apply a temporary gathering or crafting bonus.
_Avoid_: Potion, food, buff

**Blueprint**:
A rare **Item** earned from **Expeditions** or **Co-Op Contracts** that permanently unlocks a gated **Recipe** when learned by a **User**, or can be traded before use.
_Avoid_: Schematic, plan, scroll

**Recipe**:
A **Profession**-gated crafting formula that converts **Materials** and **Coins** into a target **Item**.
_Avoid_: Formula, craftable

**Vein Board**:
A 10-second solo gathering encounter where a **User** strikes a glowing node for bonus **Material** yield.
_Avoid_: Minigame, grid, solo gather

**Expedition**:
A co-op gathering run with a 20-second lobby for up to four **Users** that grants party scaling bonuses and rare **Blueprint** drops.
_Avoid_: Raid, party run, dungeon

**Workshop**:
A **User**'s upgradeable passive production station that generates **Materials** or **Coins** over time between claims.
_Avoid_: Factory, idle generator

**Market Listing**:
A fixed-price sell offer created by a **User** on the global order book, subject to a 5% **Coins** tax sink on settlement.
_Avoid_: Order, auction, offer

**Co-Op Contract**:
A global bulk-delivery milestone where **Users** contribute **Materials** for a proportional **Coins** and **Blueprint** payout upon completion.
_Avoid_: Quest, bounty, global goal
