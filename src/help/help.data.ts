export type HelpTopicKey =
	| "overview"
	| "gather"
	| "craft"
	| "market"
	| "contracts"
	| "inventory";

export interface HelpTopicPage {
	key: HelpTopicKey;
	label: string;
	emoji: string;
	shortDescription: string;
	title: string;
	color: number;
	description: string;
	fields: ReadonlyArray<{ name: string; value: string }>;
}

export const HELP_TOPICS: ReadonlyArray<HelpTopicPage> = [
	{
		key: "overview",
		label: "How to Play (Overview)",
		emoji: "📖",
		shortDescription: "Getting started, Coins, Stamina, and the core game loop",
		title: "📖 Welcome to Embervale — How to Play",
		color: 0xf1c40f,
		description:
			"Embervale is a cross-server currency and crafting adventure! Your **Coins**, **Stamina**, **Professions**, **Items**, and **Workshop** travel with you across every server.",
		fields: [
			{
				name: "🌱 Starting Out",
				value:
					"Just run any command to join automatically with **100 Coins**, **100/100 Stamina**, **Level 1** in all 4 **Professions** (**Mining**, **Foraging**, **Smithing**, **Artificing**), and a **Tier 1 Workshop**.",
			},
			{
				name: "⚡ Stamina & Cooldowns",
				value:
					"**Stamina** regenerates **+1 every minute** (up to 100). You can also drink **Consumable** tonics from `/inventory` to refill it faster!",
			},
			{
				name: "🔄 Core Game Loop",
				value:
					"1. `/gather` — Collect raw **Materials** & rare **Blueprints**\n2. `/craft` — Turn **Materials** into **Tools**, ingots & tonics\n3. `/market` — Buy & sell **Items** with other **Users**\n4. `/contracts` — Team up on global goals for **Coins** & **Blueprints**\n5. `/inventory` — Manage your **Workshop**, **Tools**, and **Queue**",
			},
		],
	},
	{
		key: "gather",
		label: "/gather — Mining & Foraging",
		emoji: "⛏️",
		shortDescription: "Solo 10s Vein Board and 4-User Co-Op Expeditions",
		title: "⛏️ /gather — Gathering Materials & Blueprints",
		color: 0x2ecc71,
		description:
			"Collect raw ores, coal, herbs, and rare **Blueprints**! Has a **30-second cooldown** between runs.",
		fields: [
			{
				name: "📋 Command Options (2)",
				value:
					"• `profession` *(required)*: **Mining** or **Foraging**\n• `mode` *(optional, default: Solo)*: **Solo (Vein Board)** or **Co-Op (Expedition)**",
			},
			{
				name: "✨ Solo Mode — Vein Board (10 Stamina)",
				value:
					"A 3×3 grid appears for **10 seconds**. Click the **✨ glowing node** for **2x loot** and **20 XP**! Missing or running out of time still gives **1x loot** and **15 XP**.",
			},
			{
				name: "🧭 Co-Op Mode — Expedition (15 Stamina)",
				value:
					"Opens a **20-second party lobby** for up to **4 Users**. Earn **+25% loot** per extra teammate (up to **1.75x**) and **25 + 5/extra XP**. With **2+ Users**, rare **Blueprint** drops unlock!",
			},
			{
				name: "🛠️ Tools",
				value:
					"Your best **Tool** (like a Copper or Steel Pickaxe/Sickle) is used automatically for bonus loot, using **1 durability** per run.",
			},
		],
	},
	{
		key: "craft",
		label: "/craft — Smithing & Artificing",
		emoji: "⚒️",
		shortDescription: "Instant Tier 1 crafting and timed Crafting Queue",
		title: "⚒️ /craft — Crafting Items & Recipes",
		color: 0x3498db,
		description:
			"Turn your gathered **Materials** and **Coins** into refined ingots, **Tools**, and **Stamina** tonics.",
		fields: [
			{
				name: "📋 Command Options (2)",
				value:
					"• `recipe` *(required, type to search)*: Pick any **Recipe**\n• `quantity` *(optional, 1–25, default: 1)*: How many to craft",
			},
			{
				name: "⏱️ Instant vs. Timed Queue",
				value:
					"• **Tier 1 Recipes** craft **instantly**.\n• **Tier 2+ Recipes** enter your **Crafting Queue** (up to **2 + Workshop Tier** active slots). Click **Claim Item** once the timer finishes!",
			},
			{
				name: "📘 Blueprints",
				value:
					"Advanced **Recipes** require learning a **Blueprint** first in `/inventory` → **Use / Learn**.",
			},
		],
	},
	{
		key: "market",
		label: "/market — Global Order Book",
		emoji: "⚖️",
		shortDescription: "Browse, list, buy, and cancel Market Listings",
		title: "⚖️ /market — Trading with Other Users",
		color: 0xe67e22,
		description:
			"Buy and sell **Materials**, **Tools**, **Consumables**, and **Blueprints** across all servers!",
		fields: [
			{
				name: "📋 Subcommands (4)",
				value:
					"• `/market browse` — Options: `item` *(optional)*, `type` *(optional)*, `page` *(optional)*\n• `/market list` — Options: `item` *(required)*, `quantity` *(required)*, `unit_price` *(required)*\n• `/market buy` — Option: `listing_id` *(required)*\n• `/market cancel` — Option: `listing_id` *(required)*",
			},
			{
				name: "📜 Market Rules",
				value:
					"• You can have up to **10 open listings** at once, each lasting **48 hours**.\n• **Tools** must be at full durability to list.\n• A **5% Coins fee** is deducted on every sale.\n• Unsold expired listings automatically return your **Items**.",
			},
		],
	},
	{
		key: "contracts",
		label: "/contracts — Co-Op Milestones",
		emoji: "📜",
		shortDescription: "Global community goals and proportional rewards",
		title: "📜 /contracts — Global Co-Op Contracts",
		color: 0x9b59b6,
		description:
			"Work together with **Users** everywhere to complete **2 active 72-hour community goals**!",
		fields: [
			{
				name: "📋 Subcommands (3)",
				value:
					"• `/contracts view` — See active goals, progress, and unclaimed rewards\n• `/contracts contribute` — Options: `contract_id` *(required)*, `quantity` *(required)*\n• `/contracts claim` — Collect your **Coins** & **Blueprints** from finished goals",
			},
			{
				name: "🏆 Rewards",
				value:
					"• Donations stop automatically at **100%** so you never over-donate.\n• Once complete, claim your proportional share of the **Coins** pool.\n• Contribute **5% or more** (or finish in the **Top 3**) to also win a rare **Blueprint**!",
			},
		],
	},
	{
		key: "inventory",
		label: "/inventory — Unified Dashboard",
		emoji: "🎒",
		shortDescription: "Coins, Stamina, Tools, Workshop & Queue controls",
		title: "🎒 /inventory — Your Dashboard & Workshop",
		color: 0x1abc9c,
		description:
			"Your all-in-one hub to check progress, manage your **Workshop**, use tonics, and learn **Blueprints**.",
		fields: [
			{
				name: "📋 Command Options (1)",
				value:
					"• `user` *(optional)*: Inspect another **User**'s profile in read-only mode",
			},
			{
				name: "🗂️ 5 Dashboard Tabs",
				value:
					"• **Overview**: **Coins**, **Stamina**, **Professions**, **Workshop**, and ready crafts\n• **Materials**: Paginated list (10 per page)\n• **Tools**: Active durability and bonus yield\n• **Use / Learn**: Dropdown to drink **Stamina** tonics or learn **Blueprints**\n• **Queue**: Active craft timers",
			},
			{
				name: "🏭 Workshop Quick Actions",
				value:
					"• **Collect Workshop**: Claim **15 × Tier Coins/hr** + **Tier-1 Materials** every 2h (24h cap)\n• **Upgrade Workshop**: Upgrade Tiers **1 → 5** (1,000 / 3,500 / 10,000 / 25,000 **Coins**)\n• **Claim All Ready**: Collect all finished crafts at once",
			},
		],
	},
];

export const HELP_TOPICS_BY_KEY = new Map<HelpTopicKey, HelpTopicPage>(
	HELP_TOPICS.map((page) => [page.key, page]),
);
