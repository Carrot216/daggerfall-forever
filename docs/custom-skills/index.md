# Custom Skills Framework & New Schools

Daggerfall Forever introduces the **Custom Skills Framework (CSF)** — an extensible dual-key skill and magic-school architecture that lets both built-in DFF systems and external JS/JSON mods add brand-new skills, armor masteries, Spellmaker effects, vendor spells, and alternative casting rules without touching vanilla skill indices (`0..34`) or breaking existing saves.

---

## 1. How the Custom Skills Framework Works

### Dual-Key Architecture & Save Safety
* **Vanilla Skills (`0..34`):** Remain untouched in `entity.skills[]` and `entity.skillUses[]` for 100% compatibility with classic saves and formulas.
* **Custom Skills (`"modId:slug"`):** Stored separately in `entity.customSkills[id] = { value, uses, recentlyRaised }`. Built-in DFF skills use the `dff:` namespace (e.g., `dff:light_armor`, `dff:chronomancy`, `dff:conjuration`, `dff:alchemy`), while mods use their own `modId` (e.g., `blood-magic:hemomancy`).
* **Full Engine Integration:** Registered custom skills automatically participate in:
  * **Character Creation:** Selectable in Primary, Major, Minor, and Miscellaneous skill pools (when `chargen: true`).
  * **Advancement & Master Skills:** Classic and Oblivion-style leveling, `levelUpSkillSum`, guild training (`trainSkill`), and Master Skills (`100 → 200`).
  * **Guilds, Enchanting & Loot:** Guild trainers (`trainers`), Guild rank progression (`guildRankSkills`), `EnhancesSkill` enchanting (`enchantable: true`), and procedural loot affixes (`lootPool: true`).
* **Save-Integrity Guarantees (Disabling Mid-Playthrough):**
  * **Dormant Progress Retention:** Disabling a custom skill or unloading a mod preserves your character's `entity.customSkills` values/uses, `career` slot references, and known spells. Re-enabling the system or mod restores everything seamlessly.
  * **Clean UI & 0-Gold Skill Swap:** Inactive custom skills display cleanly (e.g. `Hemomancy (Inactive)` in the Pause skills list) instead of raw IDs, and Guild Trainers offer a **0-gold Skill Swap** for orphaned career skill slots.
  * **Strict Active-Effect Cleanup:** On save load (and live toggle/unload), active HUD buffs/debuffs belonging to unloaded mods or disabled Chronomancy/Conjuration are cleanly stripped so no broken chips remain.
  * **Safe Cast Refusal:** Attempting to ready a spell whose custom/mod effects are all unloaded refuses cleanly (`This spell requires an inactive mod.`) without spending Magicka or Health.

---

## 2. Settings, Toggles & Mod Status

| System | Where It Lives | Default | How to Toggle |
| :--- | :--- | :---: | :--- |
| **Armor Skills** (`Light`, `Medium`, `Heavy`) | Built-in CSF (`dffArmorSkills`) | **Off** | **Settings → DFF → Custom Skills** *(live-toggleable)* |
| **Chronomancy** (`dff:chronomancy`) | Built-in CSF (`dffChronomancy`) | **Off** | **Settings → DFF → Custom Skills** *(live-toggleable)* |
| **Conjuration** (`dff:conjuration`) | Built-in CSF (`dffConjuration`) | **On** | **Settings → DFF → Custom Skills** *(live-toggleable)* |
| **Expanded Lore Spell Effects** | 6 Classic Schools (`dffExpandedSpells`) | **On** | **Settings → DFF → Custom Skills** *(live-toggleable)* |
| **Spell Tomes** | Collectible Spell Scrolls/Tomes (`dffSpellTomes`) | **On** | **Settings → DFF → Custom Skills** *(live-toggleable)* |
| **Skill Books** | Scholarly Study (`dffSkillBooks`) | **Balanced** | **Settings → DFF → Custom Skills** *(live-toggleable)* |
| **Skill Book Hints** | Tooltip/Shelf Discipline Tags (`dffSkillBookHints`) | **Show Skill & Tier** | **Settings → DFF → Custom Skills** *(live-toggleable)* |
| **Effect-Based Alchemy** | 4-Effect Mixing & Weapon Poisons (`skyrimAlchemy`) | **On** | **Settings → DFF → Alchemy** *(live-toggleable)* |
| **Alchemy Progression** | Built-in `dff:alchemy` vs `Herbalism + Provisioning` (`alchemyProgression`) | **Alchemy Skill (CSF)** | **Settings → DFF → Alchemy** *(live-toggleable)* |
| **Blood Magic / Hemomancy** (`blood-magic:hemomancy`) | **Bundled External Mod** (`mods/examples/blood-magic/`) | **Disabled** | **Main Menu → Mods** (`Blood Magic` + **⚙ Settings**) |

> [!NOTE]
> **Blood Magic is a pure external mod**, not a hardcoded engine toggle. It is built 100% with DFF's [Mod API v2](/modding/getting-started) (`api.skills`, `api.spells.registerEffect`, `api.modifiers.castPayment`, `api.effects`, `api.entities.classify`) and automatically seeded into `<userData>/Mods/blood-magic/`. See the [Blood Magic Mod Walkthrough](/modding/examples#14-blood-magic-custom-skill-magic-school-showcase-disabled-by-default) for how it is structured under the hood.

---

## 3. Built-In Armor Skills (3 Skills)

When **Armor Skills** (`dffArmorSkills`) is enabled under **Settings → DFF → Custom Skills**, three armor proficiency skills become active across Chargen, Character Sheet, Guild Trainers, Enchanting, and Loot:

| Skill | ID | Armor Material | Governing Stat | Trainers | Guild Rank Skill |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Light Armor** | `dff:light_armor` | Leather | Agility | Thieves Guild, Dark Brotherhood | Thieves Guild |
| **Medium Armor** | `dff:medium_armor` | Chain | Endurance | Fighters Guild, Temple of Kynareth | Fighters Guild |
| **Heavy Armor** | `dff:heavy_armor` | Plate | Strength | Fighters Guild, Temple of Stendarr | Fighters Guild |

### Scaling Formula & Mechanics
* **Per-Piece Armor Rating Bonus:** Each equipped non-shield armor piece matching the skill's material class gains:
  $$\text{bonus} = \max\Big(\lfloor \text{effSkill} / 25 \rfloor,\; \text{round}(\text{baseAR} \times \text{effSkill} \times 0.005)\Big)$$
  * Grants **+0.5% AR per effective skill point** (`+50%` at `100`, up to `+70%` at `200` / effective `140`), with a minimum floor of **+1 AR per 25 skill points**.
  * Shields are excluded and never gain Armor Skill bonuses.
* **Hit-Based Training:** Taking a damaging hit tallies the Armor Skill matching the piece protecting the struck body part (or all worn weight classes when a hit has no body-part tag).
* **Item Card Readout:** Inspecting armor pieces displays a live **Skill Bonus** line (`+X (+Y%) · active | on equip | class restricted | broken`).

---

## 4. Chronomancy (`dff:chronomancy`)

**Chronomancy** is a built-in opt-in magic school (`dffChronomancy`, OFF by default under **Settings → DFF → Custom Skills**) focused on manipulating time, speed, and local temporal anchors.

* **Governing Attribute:** Willpower (`wil`)
* **Trainers:** Mages Guild, Temple of Akatosh *(Guild Rank Skill: Mages Guild)*
* **Spell Sources:** Spellmaker (`Chronomancy` group), Mages Guild & Temple spell vendors, and console command `give_chrono_spells [force]`
* **Chain Spell Form (`rangeType: 5`):** Chronomancy introduces **Chain** spells that arc across nearby foes, scaling magnitude and duration down per hop.

### Chronomancy Spellmaker Effects (`6`)

| Effect Key | Name | Target | Supports | Mechanics |
| :--- | :--- | :--- | :--- | :--- |
| `57,255` | **Temporal Haste** | All | Duration, Magnitude | Accelerates target: up to `+35` Speed, `+25` Agility, `+35%` run speed, and `+45%` cast speed. Endable via right-click HUD chip. |
| `58,255` | **Temporal Dilation** | Other | Duration, Chance | Slows foes to `0.45x` AI time scale, `-25` Speed, `-20` Agility, and `-30%` cast rate. |
| `59,255` | **Temporal Stasis** | Other | Duration, Chance | Freezes the target outside time (paralyzed for blows, movement, and casting). Respects `Free Action` immunity. |
| `60,255` | **Rewind Flesh** | Self | — | Restores Health and Fatigue to their recorded state **5 seconds ago** (never lowers HP/FP, never restores Magicka) and purges fresh poison, paralysis, and `chronoStasis`. |
| `61,255` | **Echo Step** | Self | — | 1st cast plants a 25-second 3D temporal anchor; 2nd cast warps you back to the anchor and heals **50%** of HP lost since placement. |
| `62,255` | **Shift the Hour** | Self | — | Advances local world time forward by **6 hours** offline. |

### Ready-Made Chronomancy Spells (`8`)

| Index | Spell Name | Range | Effects & Role |
| :---: | :--- | :--- | :--- |
| `-2201` | **Haste of Akatosh** | Self | Temporal Haste (`25–40` magnitude) — movement, agility, and cast-rate buff. |
| `-2202` | **Temporal Dilation** | Chain | Temporal Dilation (`45%+` chance) — arcs slow across grouped enemies. |
| `-2203` | **Temporal Stasis** | Target at Range | Temporal Stasis (`40%+` chance) — hard single-target time freeze. |
| `-2204` | **Rewind Flesh** | Self | Rewind Flesh — emergency 5-second HP/Fatigue rewind + poison/paralysis purge. |
| `-2205` | **Entropy** | Chain | Hybrid finisher: `Damage Health` + `Continuous Damage Health` + `Drain Endurance`, arcing between foes. |
| `-2206` | **Echo Step** | Self | Echo Step — place anchor on 1st cast, snap back & recover 50% lost HP on 2nd cast. |
| `-2207` | **Shift the Hour** | Self | Shift the Hour — advances the clock by 6 hours offline. |
| `-2208` | **Chrono Ward** | Self | Defensive combo: `Shield` (`25–45`+ pool) + `Spell Reflection` (`35%+` chance). |

---

## 5. Conjuration (`dff:conjuration`)

**Conjuration** is a built-in magic school (`dffConjuration`, **ON** by default under **Settings → DFF → Custom Skills**) focused on calling weightless planar arms, Bound Arrows, and allied Oblivion/Atronach/Spirit entities with active combat synergies.

* **Governing Attribute:** Intelligence (`int`)
* **Trainers:** Mages Guild, Temple of Julianos *(Guild Rank Skill: Mages Guild)*
* **Spell Sources:** Spellmaker (`Conjuration` group), Mages Guild & Temple spell vendors, and console commands `give_conjuration_spells [force]` (`conjure_spells`) / `conjure_status`

### Bound Weapons & Bound Arrows
* **Weightless, Unbreakable & Glowing:** Conjured weapons (`0 kg`, `0` gold, `edge2` Oblivion glow) cannot break and automatically equip and unsheathe into your hand without swap delay.
* **Smart Gear Snapshotting:** Casting a Bound Weapon snapshots any displaced Right/Left-hand weapon or shield (`prevRightUid` / `prevLeftUid`) and automatically restores your real gear when the spell expires, is dismissed, or is loaded from a save.
* **Material Scaling & Planar Overcharge:** Bound Weapons scale in material tier with Conjuration skill (**Silver** `0–19`, **Dwarven** `20–39`, **Mithril** `40–59`, **Ebony** `60–79`, **Daedric** `80+`). Above `100`, **Planar Overcharge** grants up to **+20 Hit** and **+12 Damage** at `200`.
* **Bound Arrows & Planar Volley:** Conjuring Bound Arrows (`65,255`) creates weightless planar arrows and empowers bow shots with **Planar Volley** — adding magic bonus damage and bypassing creature material immunities.

### Allied Summons & Active Synergies
* **8 Summonable Allies (`63,0..7`):** Calls an allied *Imp*, *Spriggan*, *Fire Atronach*, *Ice Atronach*, *Iron Atronach*, *Daedroth*, *Daedra Seducer*, or *Daedra Lord*. Summon HP and damage scale with Conjuration (`1.0x` at `0`, `1.5x` at `100`, `2.0x` at `200`).
* **Simultaneous Summon Cap:** Up to **1** active summon at `0–69`, **2** at `70–99`, **3** at `100–199`, and **4** at `200+` skill. Exceeding the cap automatically dismisses the oldest active summon.
* **Planar Mark:** Striking an enemy with a Bound Weapon or Planar Volley bow shot applies a `6`-second **Planar Mark**, focusing your active summons onto that target for **+25% summon damage**, healing active summons for **4% max HP** (throttled), and extending summon duration by `+1m` every 3rd tethered hit.
* **Void Swap (`66,0`):** Trades positions with your active summon, grants a brief protective ward, and unleashes a shockwave that taunts nearby enemies onto the summon.
* **Sever the Pact (`66,1`):** Detonates active summons for elemental AoE damage and refunds Magicka (`40%` of remaining time, `6–120` SP); if no summons are active, dismisses your active Bound Weapon for `+10` SP; also unleashes a **2x Banish** planar shockwave against nearby Daedra, Atronachs, Spirits, and Undead.

### Conjuration Spellmaker Effects (`23`)

| Effect Key | Name | Target | Supports | Mechanics |
| :--- | :--- | :--- | :--- | :--- |
| `64,0` | **Bound Dagger** | Self | Duration | Conjures a 1H Bound Dagger into your Right Hand. |
| `64,1` | **Bound Blade** | Self | Duration | Conjures a 1H Bound Longsword into your Right Hand. |
| `64,2` | **Bound Katana** | Self | Duration | Conjures a 1H Bound Katana into your Right Hand. |
| `64,3` | **Bound Battleaxe** | Self | Duration | Conjures a 1H Bound Battleaxe into your Right Hand. |
| `64,4` | **Bound Warhammer** | Self | Duration | Conjures a 2H Bound Warhammer. |
| `64,5` | **Bound Staff** | Self | Duration | Conjures a 2H Bound Staff. |
| `64,6` | **Bound Short Bow** | Self | Duration | Conjures a 2H Bound Short Bow. |
| `64,7` | **Bound Long Bow** | Self | Duration | Conjures a 2H Bound Long Bow. |
| `64,8` | **Bound Claymore** | Self | Duration | Conjures a 2H Bound Claymore. |
| `64,9` | **Bound Dai-Katana** | Self | Duration | Conjures a 2H Bound Dai-Katana. |
| `64,10` | **Bound War Axe** | Self | Duration | Conjures a 2H Bound War Axe. |
| `64,11` | **Bound Mace** | Self | Duration | Conjures a 1H Bound Mace into your Right Hand. |
| `65,255` | **Bound Arrows** | Self | Duration, Magnitude | Conjures weightless planar arrows (`12–99`) + Planar Volley buff. |
| `63,0` | **Summon Imp** | Self | Duration | Calls a Conjured Imp (`45` base HP, shock). |
| `63,1` | **Summon Spriggan** | Self | Duration | Calls a Conjured Spriggan (`75` base HP, magic). |
| `63,2` | **Summon Fire Atronach** | Self | Duration | Calls a Fire Atronach (`120` base HP, fire). |
| `63,3` | **Summon Ice Atronach** | Self | Duration | Calls an Ice Atronach (`185` base HP, frost). |
| `63,4` | **Summon Iron Atronach** | Self | Duration | Calls an Iron Atronach (`240` base HP, magic). |
| `63,5` | **Summon Daedroth** | Self | Duration | Calls a Conjured Daedroth (`225` base HP, shock). |
| `63,6` | **Summon Daedra Seducer** | Self | Duration | Calls a Daedra Seducer (`250` base HP, magic). |
| `63,7` | **Summon Daedra Lord** | Self | Duration | Calls a Daedra Lord (`360` base HP, fire). |
| `66,0` | **Void Swap** | Self | — | Swaps places with your summon, grants ward, and taunts nearby foes. |
| `66,1` | **Sever the Pact** | All | Magnitude | Detonates summons for AoE + SP refund, dismisses bound weapon, or banishes Daedra/Undead. |

### Ready-Made Conjuration Spells (`12`)

| Index | Spell Name | Effects & Role |
| :---: | :--- | :--- |
| `-2301` | **Bound Dagger** | Conjures a weightless Bound Dagger (`64,0`). |
| `-2302` | **Bound Blade** | Conjures a weightless Bound Longsword (`64,1`). |
| `-2303` | **Bound Battleaxe** | Conjures a weightless Bound Battleaxe (`64,3`). |
| `-2304` | **Bound Bow** | Conjures a Bound Long Bow (`64,7`) + Bound Arrows (`65,255`). |
| `-2305` | **Bound Quiver** | Conjures a larger stack of Bound Arrows (`65,255`) + Planar Volley. |
| `-2306` | **Conjure Imp** | Summons an allied Imp (`63,0`). |
| `-2307` | **Conjure Fire Atronach** | Summons an allied Fire Atronach (`63,2`). |
| `-2308` | **Conjure Ice Atronach** | Summons an allied Ice Atronach (`63,3`). |
| `-2309` | **Conjure Daedroth** | Summons an allied Daedroth (`63,5`). |
| `-2310` | **Conjure Daedra Lord** | Summons an allied Daedra Lord (`63,7`). |
| `-2311` | **Void Swap** | Position swap with active summon + brief ward + shockwave taunt (`66,0`). |
| `-2312` | **Sever the Pact** | Detonates active summons for AoE + SP refund, dismisses bound weapon, or banishes Daedra/Undead (`66,1`). |

---

## 6. Blood Magic / Hemomancy (`blood-magic:hemomancy`)

**Blood Magic** is an opt-in **external mod** (`mods/examples/blood-magic/`, disabled by default in **Main Menu → Mods**) that adds the **Hemomancy** school — trading vitality for arcane power, punishing wounded or bleeding foes, and hardening blood into living armor.

* **Governing Attribute:** Endurance (`end`)
* **Trainers & Guild Rank Skills:** Mages Guild, Dark Brotherhood
* **Spell Sources:** Spellmaker (`Blood Magic` group), Mages Guild & Dark Brotherhood / Temple vendors, optional starter spell (`grantStarterSpell`), and console commands `bloodspells` / `bloodstatus`

### Blood-Casting Rules
* **Health-Funded Casting:** Blood Magic spells pay part (`50%–75%`) or all (`Bloodletting`) of their cost in **Health** instead of Magicka, bypassing shields.
* **Non-Lethal Guard:** Blood-casting never kills the caster directly — if paying the HP cost would drop you to `0 HP` or below, the cast is denied (`Your blood is too thin to pay that price.`).
* **Skill Discount:** Higher Blood Magic skill reduces the HP cost by up to **45%** (`max(0.55, 1 - skill * 0.004)`), further scaled by the `hpCostScale` MCM setting.
* **Living vs. Non-Living:** Hemomancy damage/bleed effects deal full damage to living creatures and reduced damage (`nonLivingMult`, default `0.5x`) to Undead and Constructs.

### Blood Magic Spellmaker Effects (`6`)

| Effect Key | Name | Target | Supports | Mechanics & Synergies |
| :--- | :--- | :--- | :--- | :--- |
| `blood-magic:hemorrhage` | **Hemorrhage** | Other | Duration, Magnitude | Bleeding DoT (`bleed`, `dot` tags). Deals **+40% execute damage** per round when the target is below `50%` HP. |
| `blood-magic:crimson_siphon` | **Crimson Siphon** | Other | Duration, Magnitude | Life-drain DoT (`siphon`, `dot` tags). Heals the caster for **50% of actual damage dealt** (overflow restores Fatigue). |
| `blood-magic:blood_boil` | **Blood Boil** | Other | Magnitude | Direct burst (`burst` tag). Deals **+60% finisher damage** if the target has any `bleed` or `siphon` effect or is below `35%` HP. |
| `blood-magic:sanguine_pact` | **Sanguine Pact** | Self | Duration, Magnitude | Endable buff: grants up to **+40% Spell Power** and **+20 Spell Pierce**, and automatically pays Magicka shortfalls for **any** spell using Health. |
| `blood-magic:coagulate` | **Coagulate** | Self | Duration, Magnitude | Endable shield pool: purges active `bleed` and `poison`, then creates a blood shield up to **1.5x stronger** at low HP. |
| `blood-magic:blood_ritual` | **Blood Ritual** | Self | Magnitude | Converts sacrificed Health into Magicka (`0.85–1.15x`, capped `<= 1.15` to prevent infinite loops) and Fatigue (`1.2x`). |

### Blood Magic Spells (`8`)

| Index | Spell Name | Range | Cost Split | Effects & Role |
| :---: | :--- | :--- | :--- | :--- |
| `9201` | **Bloodletting** | Self | `100%` HP (`0` SP) | `Blood Ritual` — emergency Health-to-Magicka/Fatigue conversion. |
| `9202` | **Crimson Lash** | Target at Range | `60%` HP / `40%` SP | `Hemorrhage` — primary bleed primer with `<50%` HP execute scaling. |
| `9203` | **Veinburst** | Target at Range | `60%` HP / `40%` SP | `Blood Boil` — fast burst finisher (`+60%` vs bleeding/siphoned/`<35%` HP foes). |
| `9204` | **Sanguine Chain** | Chain | `50%` HP / `50%` SP | `Crimson Siphon` — arcs across enemies, draining HP each round back to the caster. |
| `9205` | **Crimson Aegis** | Self | `50%` HP / `50%` SP | `Coagulate` — cures bleed & poison and raises a low-HP-scaled blood shield. |
| `9206` | **Pact of the Crimson Vein** | Self | `50%` HP / `50%` SP | `Sanguine Pact` — Spell Power/Pierce buff + Health fallback for empty Magicka. |
| `9207` | **Exsanguinate** | Area at Range | `50%` HP / `50%` SP | AoE debuff: `Hemorrhage` + vanilla `Drain Endurance` + vanilla `Drain Strength`. |
| `9208` | **Heartrend Nova** | Area Around Caster | `75%` HP / `25%` SP | Close-range nova: `Blood Boil` burst + `Crimson Siphon` DoT around the caster. |

### Blood Magic Mini-MCM Settings (`Main Menu → Mods` or `Pause → System → Mods` → Blood Magic → ⚙ Settings)

| Setting Key | Type | Range | Default | Effect |
| :--- | :--- | :---: | :---: | :--- |
| `hpCostScale` | Number | `0.5 – 2.0` (step `0.25`) | `1` | Multiplies all Blood Magic HP casting costs. |
| `nonLivingMult` | Number | `0 – 1.0` (step `0.25`) | `0.5` | Damage multiplier for Hemomancy effects against Undead and Constructs (`0` = immune). |
| `pactHpRatio` | Number | `0.5 – 2.0` (step `0.25`) | `1` | Health-per-missing-SP ratio while **Sanguine Pact** is active. |
| `grantStarterSpell` | Boolean | `true / false` | `false` | Automatically grants **Bloodletting** (`9201`) when initializing the mod. |

---

## 7. Expanded Lore Spell Effects (All 6 Classic Schools)

**Expanded Lore Spell Effects** (`dffExpandedSpells`, **ON** by default under **Settings → DFF → Custom Skills**) enriches all 6 classic magic schools with **16 new lore-faithful effects** (20 Spellmaker keys) and **24 ready-made spells** sold by Mages Guilds and Temples (or granted for testing via `give_expanded_spells [force]`):

* **Destruction:** `Weakness to Element / Magic` (Fire, Frost, Shock, Poison, Magic), `Elemental Weapon` (with matching 2D/3D weapon glow), and `Marked for Death` (armor sunder & physical vulnerability).
* **Alteration:** `Mage Armor` (*Oakflesh* / *Ebonyflesh*), `Feather` (carry weight relief), and `Climate Ward` (*Hearth's Embrace* — Climates & Calories cold/heat/dry/fatigue protection).
* **Thaumaturgy:** `Elemental Cloak` (*Flame Cloak* / *Frost Cloak* — resistance + melee aura retaliation) and `Arcane Surge` (cast speed, spell power, and spell pierce).
* **Mysticism:** `Force Push` (*Telekinetic Wave* — knockback + stagger) and `Arcane Harvest` (Magicka restored on killing a marked target).
* **Restoration:** `Turn Undead`, `Fortify Skill` (4 non-magic disciplines: Martial, Stealth, Speech, Athletics), `Fortify Magicka`, and `Purge Afflictions`.
* **Illusion:** `Night Eye` (darkness vision without a revealing light), `Sanctuary` (physical damage mitigation + Agility), and `Demoralize` (living-foe fear).

---

## 8. Spell Tomes & Multi-Field Spell Search

### Collectible Spell Tomes (`dffSpellTomes`, **ON** by default)
* **Mystery Tomes & Intelligence Rolls:** Spell Tomes drop across Tamriel — most frequently from mages and spellcasters, as well as dungeon loot piles, containers, and mini-dungeons. Each tome remains a mystery until first studied, picking an eligible spell from `SPELLS.STD`, enabled DFF spell packs, and active mod spells (strictly excluding Necromancy, curse, and internal spells).
* **Risk & Persistence:** Studying resolves an **Intelligence roll** (`5%–100%`) scaled against the spell's SP cost. Success teaches the spell and consumes the tome; already-known spells leave the tome intact; failure locks the tome to that spell (preventing rerolls) and deducts `34` durability (~3 attempts before crumbling). Disabling `dffSpellTomes` stops new drops while keeping existing tomes and learned spells save-safe.

### Instant Spellbook & Spell Shop Search
* Both your **Spellbook** (Enhanced, Enhanced Plus, Grimoire, and Classic `/` or `Ctrl+F`) and **Guild / Temple Spell Shops** feature live multi-field search matching spell names, effect names, magic schools, target types, and elements simultaneously.

---

## 9. Skill Books (Scholarly Study — All 40 Skills)

**Skill Books** (`dffSkillBooks`, default **Balanced** under **Settings → DFF → Custom Skills**) adds scholarly progression across all **35 classic skills** and **5 built-in CSF skills** (`Conjuration`, `Light/Medium/Heavy Armor`, `Chronomancy`), introducing **76 new manuals** alongside classic/port books:

* **Three Tiers & Hybrid Gains:** Each skill spans **Tier I Primer** (up to `45`), **Tier II Treatise** (up to `75`), and **Tier III Master Codex** (up to `95`). Studying a unique book once grants practical insight (or direct points for the 9 Languages) plus a permanent learning-speed bonus (`+5%/book` below `100`, `+2%/book` for `100–200` overcap, `+15%/book` for Languages) that carries excess insight across rests.
* **Comprehension Gates & Study Discounts:** Higher tiers require matching Intelligence or skill thresholds, consume `1–3` hours and Fatigue (discounted in owned homes, libraries/guilds/temples, and when completing lore series), and block study while poisoned or near enemies.
* **Settings:** Choose `Balanced (Insight + Rate)`, `Passive Rate Only`, `Classic Study Only`, or `Off` (`dffSkillBooks`), and toggle `Show Skill & Tier` vs. `Hide Until Opened` (`dffSkillBookHints`) for shelves and shops.

---

## 10. Built-In Alchemy Skill (`dff:alchemy`) & Effect-Based Alchemy

**Effect-Based Alchemy** (`skyrimAlchemy`, **ON** by default under **Settings → DFF → Alchemy**) upgrades potion making into an effect-discovery and mixing loop with timed weapon poisons and optional dual progression:

* **Built-In Alchemy Skill (`dff:alchemy`):**
  * **Governing Attribute:** Intelligence (`int`) · **Category:** `misc` · **Chargen:** `true` · **Starting Value:** `5`
  * **Trainers & Guild Rank Skill:** Mages Guild (`MagesGuild`) · **Enchantable:** `true`
  * **Dual Progression (`alchemyProgression`):** Choose between **Alchemy Skill (CSF)** *(default)* and **Professions (Herbalism + Provisioning)** under **Settings → DFF → Alchemy**. In Professions mode, **Herbalism** governs Reagent Inspect depth, reagent conservation (`0% → 25%`), and purity bonuses (`+0% → +20%`), while **Provisioning** governs brewing potency and Potent brew odds.
* **78 Reagents × 4 Discoverable Effects:** Every classic ingredient (`0..77`) has 4 lore-aligned effects drawn from 35 core `effects.js` entries. Mix 2–3 reagents (`+25%` triple-reagent concentration bonus), inspect reagents to reveal hidden slots, or study recipe scrolls (`learnFromRecipeScroll`). The Alchemy screen's live search filters reagents by both ingredient names and already-discovered effect names.
* **Scaling, Potent Brews & Purity:** Potency scales quadratically (`0.65x` at `0` → `1.75x` at `50` → `3.50x` at `100`, plus overcap `> 100`), Potent brew chance scales progressively (`0% → 28%` + station/Distiller bonuses), and rank `75+` **Purity** filters unwanted side effects.
* **Timed Weapon Poisons & Dual Wield:** Negative-polarity mixes craft timed weapon/bow coatings (`45–105s` + Brewer/Potent bonuses, excluding Hand Wraps and firearms). Coating honors `Tactical Consumables` (`1.3s` in combat), auto-selects or prompts in Dual Wield, freezes during Tactical Pause (`F1`), evaporates on Rest/Fast Travel, and shows a live HUD status chip.
* **Console & Modding:** Use `alch <give|reveal|reset|stats|prof <provisioning|herbalism> <0..100>>` for QA, and add custom ingredients (`ingredients.json` with runtime `iconTint`) or `alchemyEffects.json` via Mod API v2.
