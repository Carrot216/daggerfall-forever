# Daggerfall Forever — Feature & Design Changelog (vs. Upstream DFO)

> **Purpose:** Living high-level registry of every completed, cohesive feature, gameplay mechanic, and systemic improvement added or intentionally changed in **Daggerfall Forever (DFF)** since forking from upstream DFO (`748b4e66`, 2026-11-02).
> **Rules:** Record only completed, cohesive feature/system blocks (no intermediate bugfixes or drafts). Update this file whenever a new feature, mechanic, or intentional design change lands on `main`. Always consult this document (alongside `docs/` and `git log`) before modifying gameplay code or triaging failing tests so intentional DFF mechanics are never reverted to satisfy upstream DFO tests.

---

## 1. Rebranding, Fork Identity & Offline Isolation
- **Essence & Intent:** Transform DFO from an MMO-oriented, monetized web/desktop game into a pure, free, open-source, offline-first single-player desktop RPG while keeping original online code dormant behind flags rather than destructively deleted.
- **What Changed:**
  - Full rebrand to **Daggerfall Forever** across UI, web surfaces, text brand mark, launcher, and metadata (`dev.chuz13.daggerfallforever` appId, isolated `userData`, separate `Daggerfall Forever Dev` folder for unpackaged dev runs, custom Infinity icon, GitHub auto-updater targeting `Chuz13/daggerfall-forever`).
  - Permanent deactivation of monetization and live-service/MMO tails via `FORK_FLAGS`: Aura Armory (`ENABLE_ARMORY`), cash shop/Aurum (`ENABLE_SHOP`), remote accounts (`ENABLE_ACCOUNT`), online play (`ENABLE_ONLINE_PLAY`), cloud saves (`ENABLE_CLOUD_SAVES`), seasonal live events (`ENABLE_SEASONAL_EVENTS`), and online resale caps (`ENABLE_ONLINE_SALE_CAP`).
  - Removed live-service/MMO clutter from offline UI: Patreon/Ko-fi donation plaques, Event Board HUD, online relay/server menus, Trade/LFG chat toggles, peer context menus, PvP banners, Villainy meter, Party/Guild waypoints, tavern casino chips (gold-only card games), and physical world notice boards (preserving bounty boards).
- **Key Modules:** `src/config/forkFlags.js`, `app/main.cjs`, `app/afterPack.cjs`, `app/lib/autoUpdate.cjs`, `app/launcher/`, `src/ui/enhanced/landing.js`, `src/ui/enhanced/enhancedMenu.js`.

---

## 2. Online DFO Systems Adapted for Offline Single-Player
- **Essence & Intent:** Retain the strongest world/progression systems built for DFO and make them work seamlessly, persistently, and modularly in offline single-player.
- **What Changed:**
  - **Offline Player Housing & Shipyards:** Front-door house purchasing/selling across all towns and hamlets, chest storage, interior/yard decorating (`0.25m` **Grid Snapping ON by default**), exterior look painting, NPC suppression, Project Legacy heir inheritance, and offline ship ownership.
  - **Offline Firmament & Renown:** Full Firmament constellation passive tree persisted in `modData.firmament`, uncapped Renown progression, `1.5x` `OFFLINE_RENOWN_BOOST` to compensate for missing group/raid bonuses, and `500g` respec.
  - **Offline Professions & Gathering:** Mining, herbalism, logging, hunting, fishing, crafting, and Materials Bag persisted locally in `modData.professions`.
  - **Offline Starfall & Morwen Questline (`QLTF01–04`):** Solo-tuned falling-star encounters (`Off` / `Rare` / `Normal` / `Frequent`) with pause-safe dual-clock pacing, violet omens, search rings, 4-wave + Master combat (`1.5x` HP), Heart-Stars, Starfall Glass & Starspun Weave (`70%` unfound Codex bias) spoils, and Morwen's 4-part questline awarding **Starwarden**.
  - **Offline Relic Loot & Sigil Broker:** Offline access to relic drops, Panoply sets, and clickable coven Sigil Broker.
  - **Unified Empire Bank:** Optional, reversible mid-game toggle unifying regional bank accounts across all 71 regions.
  - **24/7 City Infrastructure:** Optional toggle keeping city gates, shops, guilds, banks, and libraries open 24/7.
  - **Offline Online-Style Respawn:** Optional alternative to classic reload/permadeath: wake at nearest temple/city/graveyard/dungeon door at `50%` HP, `-10%` carried gold, `+4–24` in-game hours.
  - **Revenants & Dragon Mount Offline:** Revenant missions tied to in-game time (raids disabled offline), plus Dwarven Dragon mount & shoulder shock cannons unlocked offline.
- **Key Modules:** `src/systems/offlineHomes.js`, `src/systems/offlineFirmament.js`, `src/systems/offlineProfessions.js`, `src/systems/offlineStarfall.js`, `src/systems/offlineStarfallLoot.js`, `src/systems/offlineRelicLoot.js`, `src/systems/sigil/offlineBroker.js`, `src/systems/banking.js`, `src/systems/buildingLocks.js`, `src/systems/deathRespawn.js`, `src/systems/dragon/staffDragon.js`.

---

## 3. Apotheosis: Path of CHIM (Stages 0–4.4 Complete)
- **Essence & Intent:** Permanent end-game ascension arc guiding a legendary mortal into Ascended Godhood, Faith economy, reality-warping decrees, a 16-deity 71-region Pantheon 4X, Living Religion, and a multi-stage Endgame victory.
- **What Changed:**
  - **Stage 0 (Fate Weight & Entry Paths):** `16 / 24` Fate Weight triggers across 3 categories (`CHIM & Mind`, `Blood & Crucible`, `Dominion & World`), unlocking two mutually exclusive paths: **13-Artifact Sacrifice** (`source: 'artifacts'`) or **Mantella Usurpation** inside `S0000016` (`source: 'mantella'`). Protected main quest `_APOTHEO` in QuestMachine.
  - **Stage 1 (Path of CHIM Trial & Godhood):** Global Dragon Break temporal storm, 13-wave Direnni Tower exterior siege culminating in 3-phase **Aspect of the Tower**, Direnni Tower interior hard-mode (`1.6x` HP / `1.3x` dmg, forced traits) & **Zero Stone**, **Clockwork Orrery** mirror duel vs. **Shadow of the Agent** (`5.2x` HP, `70%` anti-abuse resist on >100 skills), and **Ascension Conduit**. Ascended Gods gain `+500` Max HP/Magicka/Fatigue, `noInstakill` protections, and **Immortal Divine Rebirth** (`150` Faith).
  - **Stage 2 (Faith, 4 Portfolios, Champions & Scroll of Aurbis):** Faith economy (cap `1,000` + sanctuary bonuses, `-15/day` Mythic Decay on idle days), 4 Divine Portfolios (**War**, **Magic**, **Shadows**, **Order**) with passives, witness alignments, and Faith-scaled 24h **Divine Champions** (Ranks I–V + Allied Pantheon `+1` bonus Champion + 4 unique Portfolio Champion auras). **Scroll of Aurbis** (`14` Quick Miracles + decree console, full refund on error, no cheat chaining).
  - **Stage 3 (Pantheon 4X, Sanctuaries, Shrines & Wars):** 16 Aedra/Daedra across all **71 regions**, daily AI geopolitical turns, diplomacy (Offering, Pact, Alliance, Sow Discord, Holy War, Truce, Ignite War/Enforce Peace), **Underground Sanctuaries** (Tiers I–III, Missionary/Militant/Oracle branches, 33 altar statues, free temple services, break-in/consecration), **4 Regional Edicts**, **Roadside Shrines** (Road Blessing HUD buff, desecration, Pilgrim Petitions), **Temple Sieges**, and **Inter-Deity Religious Wars** / wilderness war skirmishes.
  - **Stage 4 (Living Religion, Champion Wars, Dominion Map & Endgame Finale):**
    - *4.1 Living Religion:* Townsfolk preaching (`Tell Me About → Preach Your Faith`), witness-scaled miracle influence shifts, **Apostasy** stacks cleansed via Sanctum Communion.
    - *4.2 Champion War:* Hostile deity Champion Hunts, Judgment (execute/spare with portal despawn), identified hunt relics, and Allied Siege Champions.
    - *4.3 Dominion Map Overlay:* Cached offscreen Iliac Bay (`0..61`) + Outer Tamriel (`62..70`) Dominion / Your Cult heatmap (`G` key) and swatches on Held Travel Map.
    - *4.4 Endgame Finale:* Coalition opposition, `36 / 56 / 71` region 4X dominance milestones, 3-trial Avatar Gauntlet, **Sovereign Weapon** card/reforge & map legend/corpse-drop polish, and complete **Pax Amaranth** victory state.
- **Key Modules:** `src/systems/apotheosis/` (`apotheosisCore.js`, `apotheosisQuest.js`, `apotheosisStage2.js`, `apotheosisStage3.js`, `apotheosisStage34.js`, `apotheosisCult.js`, `apotheosisLive.js`, `apotheosisChampionFate.js`, `apotheosisEndgame.js`), `src/scenes/apotheosisCultHost.js`, `src/ui/apotheosisPane.js`, `src/ui/apotheosisCultSection.js`, `src/ui/apotheosisMapOverlay.js`.

---

## 4. Living Tamriel (Emergent World Simulation, All 71 Regions)
- **Essence & Intent:** Make Tamriel feel alive and reactive across all 71 regions with tiny save footprints (`< 2 KB` scalar state), bridging directly into vanilla `regionConditions` and canonical reputation stores without shadow state.
- **What Changed:**
  - **71-Region Crisis & Prosperity Engine:** Bridges daily ticks to vanilla `REGION_FLAGS` (`0..25`), macro crises (`WAR`, `PLAGUE`, `FAMINE`, `CIVIL_STRIFE`), dynamic regional tension (`5–100`), and **Dynamic Settlement Prosperity** (`-5..+5`, shifting effective shop quality `1..20`).
  - **42-Event Crisis Matrix & Undead Horde Invasions:** 42 encounters across 12 categories + crisis-independent **Undead Horde** invasions, climate/level-gated attackers, 12 thematic prop sets (including destructible props and solid tent colliders `41606`/`41607`), 4-stance choices with typed skill rolls (5 graded outcomes), and 10 ambient NPC pleas (4 crisis + 6 peacetime).
  - **Deferred Event Rewards & Pausing Completion Notices:** Combat and naval choices promise rewards up front (`Reward upon victory`) and grant gold, reputation, crisis impact, prosperity shifts, and horde reagents only when the conflict is resolved (`URBAN_SKIRMISH`, `WAR_SKIRMISH`, `UNDEAD_HORDE`, `NAVAL_SQUADRON`, `NEMESIS_AMBUSH`, `BANDIT_HOLDUP`, `BANDIT_CAMP` contracts), displaying a pausing `messageBox` summary (with a `400ms` anti-accidental-dismiss guard after a `0.75s` post-combat delay). Leaving the encounter forfeits pending rewards, and naval neutrality gives no free salvage gold.
  - **Urban Skirmishes, Quarantine Gates, Checkpoints & Travel Interruptions:** Contained street skirmishes (`SkirmishLaw` vs `SkirmishRebels`), plague quarantine gates, military road checkpoints (standing exemptions, baggage inspections, 24h transit passes), and **Travel Interruptions** (**trips `< 180` min intentionally exempt**, scaling by length/camping/pace/tension/Luck across 5 land event types + sea weather).
  - **Bandit Holdups & Underworld Kin Recognition:** Road/wild/night-town ambushes in a safe **360° ambush ring**, 7-branch resolution (Surrender, Fight, Streetwise, Intimidate, Bribe, 1v1 Duel, Arcane Flash/Escape), and Underworld/Thieves Guild kin (`>= 20`) & Kingpin tribute (`>= 95`).
  - **Adventurer Simulation, Road Trade & Naval Squadrons:** 71-region virtual adventurer pool (`30`/region, Lv `45` legend retirement, `fallenRemains` in boss chests, quest-dungeon immunity), 3D road/camp duels, multi-day companion contracts (`1/3/7d`, max `14d`), Road Intel HUD buff chip, adaptive traveling merchants/roadside fencing, and Come Sail Away 3D **Naval Squadrons**.
  - **Surrender/Yield, 3-Tier Nemesis, RCF & Bounty Forts:** Ransom/yield flow, 6 persistent Nemesis archetypes across 3 scaling tiers, **Reputation Consequences Framework (RCF)** (prices, fencing, house/shipyard/temple/tavern refusals, **Mages Guild Soul Gem standing gate**, jury bias, 16 rumors), and rebalanced Bounty Boards with crisis **Fort Assault** contracts.
- **Key Modules:** `src/systems/living/` (`regionState.js`, `crisisRegistry.js`, `skirmishReputation.js`, `settlementProsperity.js`, `travelDirector.js`, `banditHoldup.js`, `adventurerSim.js`, `travelingMerchant.js`, `livingWorldSpawner.js`, `undeadHorde.js`, `nemesisHost.js`, `tacticalPacks.js`, `livingConfig.js`), `src/systems/reputationConsequences.js`, `src/systems/bountyForts.js`.

---

## 5. Dark Arts, Necromancy & Lichdom (Phases 1–5 Complete)
- **Essence & Intent:** Full playable Dark Arts progression path from initiate Necromancer to immortal Lich and Ancient Lich (Archlich), deeply integrated with corpses, Spell Maker, city law, survival, and pause UI.
- **What Changed:**
  - **Grimoire of the Worm (`#585`, `MiscItems`) & Progression:** Drops from Liches (`25%`) / Ancient Liches (`50%`). Reading sets `NecroGrimoireRead`, grants **8 core spells**, unlocks the **Elixir of Unlife** potion recipe, unlocks **8 craftable necromancy effects** in the Spell Maker, enables corpse harvesting (`Skinning Knife`/`Dagger`/`Tanto`, Mysticism-scaled creature reagent drops, `Search-first` corpse menu order with harvest fingers removed), and unlocks the **Pause → Lichdom** progression tab.
  - **Lich & Archlich Mantles:** Brew/drink `Elixir of Unlife` (Lv `20+`, Mysticism/INT/WIL `100+`, mortal vessel) → **Lich** (`+25` INT/WIL, `-30` PER, `+100` HP, `+250` MP, `+5` MP/round, Silver+ weapon immunity, `50%` arrow mitigation, survival/climate immunity, **30-day cemetery reconstitution immortality**, and innate spells `Paralyzing Touch`, `Dark Flight`, and `Mortal Disguise`). Cast **Arch-Lichdom** (`52,255`, `craftable: false` ritual, Lv `30+`, Mysticism `200+`, INT/WIL `115+`) → **Ancient Lich** (`+50` INT/WIL, `+250` HP, `+500` MP, `+15` MP/round, Mithril+ immunity, `80%` arrow mitigation, `Finger of Death`). `Lichdom (50,255)` and `Arch-Lichdom (52,255)` are non-craftable ritual bundles in the effect registry.
  - **Spells, Minion Control & Social Law:** `Animate Dead` (humanoid-only corpses or abstract mode), `Mass Animate Dead`, `Corpse Explosion` (Poison AoE), `Life Tap`, `Bone Armor` (HUD shield counter), `Control Undead`, `Mortal Disguise` (broken on necromantic casts), `Suture Cadaver` (`3–5` corpses → Flesh Colossus). Stat-scaled/fixed Minion Control Pool, optional Magicka Upkeep/Rebellion, **Undead Command Nexus** & rebindable Numpad hotkeys, Necromantic Taint (`0–100`), settlement law / witnessed harvest Assault crime, and physical 3D **Arkay Witch-Hunter** ambushes.
- **Key Modules:** `src/systems/necromancy/` (`necroGrimoire.js`, `necromanticSpells.js`, `lichdomStatus.js`, `minionController.js`, `corpseRegistry.js`, `necroDropTable.js`, `necroLaw.js`), `src/systems/spell/spellEffects.js`, `src/ui/enhanced/lichdomPane.js`.

---

## 6. Combat Balance & Modular Difficulty Overhaul (Balance Blocks 1–7)
- **Essence & Intent:** Replace mid/late-game damage-sponge or trivialized fights with lethal, tactical, modularly configurable single-player combat.
- **What Changed:**
  - **4 Difficulty Presets:** `Classic DFU`, `Balanced DFF` *(default)*, `Veteran`, `Hardcore` — wiring 7 live settings together under `Combat › Enemies`.
  - **Combat Lethality (`Easy` `0.5x` .. `Brutal` `1.75x` dmg):** Raises enemy lethality with modest HP scaling and automatic Direnni Tower attenuation above `Classic`.
  - **Hero Threat Scaling (`Early Lv.5+` default):** Smoothly scales wilderness/dungeon foes starting at Level 5 instead of waiting until Level 10.
  - **Regional Risk Zones (4 Tiers across 71 Regions):** `Heartland`, `Frontier`, `Wilds`, `Perilous` (`Standard` default / `Harsh` / `Off`), shown on Travel Map tooltips and Bounty Boards.
  - **Tactical Stagger, Lv.5+ Tells & Live Reflexes:** Telegraphed blows start at Lv.5+; hard player stagger (`0.45s` action lock, `0.55s` slow, `+15%` vuln for `1.0s`, `4.5s` anti-stunlock guard, iron knockdowns); **rebalanced enemy poise & stagger** (`0.9s / 0.8s / 0.65s / 0.5s`, `1.1x` stagger dmg, `1.12x` overreach); live post-chargen **Reflexes** toggle scaling windups/cooldowns.
  - **Tactical Enemy Packs & `BOSS_TRAITS`:** Mixed humanoid/monster combat roles across camps, checkpoints, skirmishes, and forts; 11 revamped `BOSS_TRAITS` with independent Wilderness & Dungeon Mob Trait tiers.
  - **AoE Friendly Fire, Wager Sparring, Witnessed Crimes & Stat Overcap:** Live toggles for AoE self-damage and ally-damage (without aggro); defeated wager-sparring duelists cleanly clear DoTs, kneel, get a `5s` grace window, and respect sparring self-defense / anti-re-aggro protections; violent crimes are witness-gated (`witnesses.js`, skipping dead/disabled/victim witnesses); gear/sets/passives/edicts support **Stat & Skill Overcap (`>100`)**.
  - **Real-Time Combat Consumables (`feat:tactical-consumables`, `Off` by default):** Independent toggle under `Combat › Rules & armour`. In combat (`areEnemiesNearby` / duel / 3s harm tail), standard potions, food, water, and RRI bandages close the inventory, lower first-person hands, slow on-foot movement (`0.55x`), lock swings/blocks/spells, and commit after `1.3s` of unpaused time (hard commitment; cancelled without consuming on stagger/knockdown/paralysis or re-opening inventory). `Elixir of Unlife`, ES Relics, quest items, and out-of-combat usage stay instant; includes zero-art HUD progress bar, procedural pixel glyphs, completion edge tint, audio/camera cues, and `addpotion` / `tactical_drink` QA console commands.
  - **Tactical Spellcasting (`feat:tactical-spellcasting`, `Standard` by default):** Player-only 4-mode casting pace selector under `Combat › Rules & armour` (`Classic DFU`, `Standard`, `Tactical (Light)`, `Tactical (Hard)`), leaving enemies unaffected. In tactical modes (always active, in or out of combat), casting requires holding the cast button while a zero-art HUD progress bar and procedural elemental glyph fill under the crosshair, with dynamic cast time scaled by dominant spell school, canonical governing attribute (`SKILL_GOVERNING_STAT` / `governingStatForCustomSkill`), `baseSp` spell cost, and `registerCastSpeedMod` bonuses, plus movement slowdown (`0.80x` Light / `0.60x` Hard), `CasterOnly` arming (free/item casts stay instant), and clean interrupts on stagger/knockdown/paralysis/silence/climbing/UI/Active Block (zero SP spent, no damage pushback), plus live `tcast`/`tactical_cast` tuning commands.
- **Key Modules:** `src/systems/difficultyPresets.js`, `src/systems/combatLethality.js`, `src/systems/heroThreat.js`, `src/systems/regionRisk.js`, `src/combat/blowEffects.js`, `src/ai/tells.js`, `src/systems/living/tacticalPacks.js`, `src/systems/bossTraits.js`, `src/combat/aoeFriendlyFire.js`, `src/systems/sparSurrender.js`, `src/systems/witnesses.js`, `src/systems/statMods.js`, `src/combat/tacticalConsume.js`, `src/combat/tacticalCast.js`.

---

## 7. Racial Overhaul (All 8 Playable Races)
- **Essence & Intent:** Give every playable race a distinct combat identity and lore-faithful passives while remaining 100% live-toggleable (`On` by default) and safe to switch mid-playthrough.
- **What Changed:**
  - DPS-homogenized level-scaled favored weapon Hit & Damage bonuses for 6 races (applied in both classic formulas and PCAAO).
  - Updated elemental/status profiles and signature passives across all 8 races (Breton magic resist/absorption/school discount, Redguard fatigue mastery, Nord frost/shock + `<35%` HP berserk, Dark Elf `+50%` fire + **Spellsword Resonance**, High Elf paralysis immunity + spell power/speed, Wood Elf stealth/ambush + **Green Pact**, Khajiit fall reduction + automatic **Night Vision**, Argonian poison immunity + swim speed + **Hist Regen**).
  - Proportional `ON ↔ OFF` vital rescaling (`keepFraction`), compound template compatibility (Vampire/Lycanthrope), 8-race UI summaries across 26 locales, Test Room 8-Race Quick Start, and `raceaudit` console command.
- **Key Modules:** `src/systems/racialOverhaul.js`, `src/systems/racialOverhaulData.js`.

---

## 8. Procedural Mini-Locations / Mini-Dungeons (21 Sites)
- **Essence & Intent:** Populate wilderness and ocean travel across all 71 regions with bite-sized, climate-aware ephemeral encounters without bloating saves.
- **What Changed:**
  - 21 built-in Blueprint v1 locations: 9 Overworld ruins/camps, 10 Underground caves/cellars/crypts/vaults, and 2 watertight procedural Sea Islands.
  - Ephemeral pixel discovery (`24h` cooldown, `280m` linger radius, active-only save persistence), `250m` first-person travel interrupt, `200m` spotting / `50m` map reveal, cohesive faction groups with **Leader Minibosses**, locked Man-Made strongboxes vs. unlocked Natural loot piles, 3-tier loot, 5 live settings, JSON `md_export`/`md_import`, and standalone `mini-dungeon-viewer.html`.
- **Key Modules:** `src/systems/miniDungeons/`, `src/scenes/miniDungeons/miniDungeonHost.js`, `src/tools/miniDungeonViewer.js`, `mini-dungeon-viewer.html`.

---

## 9. Tamriel-Wide Lore Geography & Full Offline Parity (All 71 Regions)
- **Essence & Intent:** Ensure the 9 outer Tamriel provinces (`62..70`) are first-class playable territory matching the 62 Iliac Bay regions (`0..61`) in every offline mechanic.
- **What Changed:**
  - Relocated 32 continental cities and 3 mountain spines to lore-accurate Elder Scrolls positions; reshaped Auridon's coast and smoothed Vvardenfell/Summerset/Auridon island rings on the intro map.
  - Added curved-road `Follow Paths` outside the Bay, real on-map province dungeons for adventurers, province-specific tavern menus/breakfasts, harbours, and live ARENA2 paperdoll context backgrounds across all 71 regions.
- **Key Modules:** `src/world/tamriel/tamrielGeography.js`, `src/ui/introTamriel.js`, `src/world/travelPaths.js`, `src/systems/living/provinceDungeonPool.js`, `src/ui/tavernMenu.js`.

---

## 10. Visual Overhaul (Stages 1–4) & Performance Engineering
- **Essence & Intent:** Modernize lighting, atmosphere, and post-processing natively in the custom WebGL2 renderer (all live-toggleable under `Graphics`) while keeping boot, save-load, and frame times fast and stutter-free.
- **What Changed:**
  - **Stages 1–4 Visuals:** Colored multi-bounce AO, enhanced 3D character/weapon lighting, sunlit atmospheric & height fog (`_heightFog`, `_sunFogDir`, `_sunFogColor`), underwater water caustics (`uCausticTime`), per-batch foliage backlighting (`uFoliageBacklight`), dynamic player light shadows (`Off` / `Medium 256` / `High 512`), near-camera surface micro-detail & winter snow sparkle, AgX filmic grading, **Dual-Kawase Bloom** (adds 3 `RGBA16F` pyramid targets `bloomK1`/`bloomK1Up`/`bloomK2` → 9 `RGBA16F` targets total in `airPass.js`), and optional Stage 4 post-FX (`FXAA`, `FidelityFX CAS`, sun contact shadows).
  - **Dynamic Snow & WebGL2 Verification:** Fixed `snowTerrainFs` (`camVec`/`sdDist`/`wetV`) and added real WebGL2 `tools/shaderCompileProbe.mjs` verifying 38/38 shaders compile and link cleanly.
  - **Fast Offline Boot & Frame Perf Pass:** Parallelized offline startup/continue loading (`offlineLoadFast.js`, kill-switch `?fastboot=off`), IndexedDB Deep Waters rects cache (`deepWatersRectsCache.js`), plus multi-phase GPU shader guards, GL sync elimination, reverb impulse caching, and zero-GC CPU hot-path optimizations.
- **Key Modules:** `src/render/enhancedLighting.js`, `src/render/renderer.js`, `src/render/airPass.js`, `src/render/shadowPass.js`, `src/render/retroPass.js`, `src/render/fogGlsl.js`, `src/render/snowfallGlsl.js`, `src/systems/save/offlineLoadFast.js`, `src/world/deepWater/deepWatersRectsCache.js`, `tools/shaderCompileProbe.mjs`.

---

## 11. Granular Morrowind Visuals, 2D Weapon Smoothing & Paperdoll Modes
- **Essence & Intent:** Let players mix-and-match classic 2D and Morrowind 3D visuals independently for every surface, while modernizing 2D first-person weapon motion.
- **What Changed:**
  - **Granular Morrowind Toggles:** Split DFO's unified switch into independent controls for First-Person Player (`2D`/`3D`), Third-Person Player (`2D`/`3D`), Inventory Player Figure (`Follow Third Person`/`Always 3D`/`Always Paperdoll`), Morrowind Item Icons, Morrowind Foes (`Off`/`Near`/`All`), and Morrowind NPCs.
  - **Third-Person Paperdoll & Cape Sync:** Added `Paperdoll` option to Profile/Look (draws cropped live character-sheet paperdoll in 3rd person on foot) and synced the cape visibility toggle to the 2D inventory paperdoll.
  - **Smooth 2D Weapon Animation & Widget Polish:** Clean-room 2D weapon smoothing (`Subtle`/`Normal`/`Full`), motion blur (`Off`/`Subtle`/`Strong`), dynamic screen-edge extension (`extendEdges.js`), Weapon Widget `DoubleScaleTextures`/`Inertia` idle cut-edge fixes, Diverse Weapons preset enabled by default, and 5 `w_` filename alias fixes.
- **Key Modules:** `src/systems/features.js`, `src/ui/settings/settingsMap.js`, `src/ui/skinCard.js`, `src/ui/paperDoll.js`, `src/combat/weapon/smoothWeaponAnim.js`, `src/combat/weapon/extendEdges.js`, `src/combat/weapon/weaponWidget.js`, `src/combat/weapon/diverseWeaponsAssets.js`.

---

## 12. Survival, Rest, Travel, Controls & UI/UX QoL
- **Essence & Intent:** Smooth out classic Daggerfall friction with modern controls, transparent feedback, and toggleable immersion defaults.
- **What Changed:**
  - **Controls & Input:** Modern **WASD** default keybinding layout (updating QuickLoad/action defaults), **`HoldFreeMouse`** hold-to-free cursor binding, rebindable Necromancy minion commands, and live in-game Debug Console keybind.
  - **Climates & Calories Expansion:** 6 tiers (`Off`, `Boons`, `Casual`, `Standard`, **`Veteran` default**, `Hard`), 5 tavern drink buff categories (`3h`), optional `No wilderness sleep without camp`, Inn fast-travel need/boon alignment, travel Wild Beasts / Weather Hazard choices, live **Penalties** section in Character Sheet & Stats Card, and HUD Boon summaries across 26 locales.
  - **Rest & Travel QoL:** Rest Window `2h` Short Rest (key `4`), live current-time clock readout, **pre-filled max Loiter hours** (instead of `"0"`), First-Person + Follow Roads enabled by default, and **`Shift + FollowPaths`** straight-ahead accelerated travel.
  - **NWN-Style Combat & Event Log:** Dedicated `Log` tab in Pause menu + **Combat Log** modal on Death Screen (400 entries, 12 encounters, CRPG roll breakdowns, filters, search, copy across 26 locales).
  - **Death Screen, Cinematics, Legacy & HUD Polish:** Enhanced Death Screen **Load last save** with dynamic QuickLoad keybind; New-Game 3 classic `.VID` intro cinematics with overlay hiding; Project Legacy **`Dynasty`** non-permadeath model (`tollShare = 0`); Save Card effective `maxHealth` & non-clipping slot layout; Character Creation hover tooltips with difficulty costs; optional **Renown bar** (hidden by default); Vitals display modes (`combo`, etc.); High-contrast vermilion Town Quest markers; Additional spell icons (J. W. Bjerk); Unlimited desktop screenshots; Enlarged Pause window with scroll preservation.
  - **Overworld Building Labels:** Clickable, color-coded floating labels in Overworld view over known town buildings (plus `map_revealbuildings`), player-owned homes, active quest buildings, city gates, and town landmarks across all 71 regions, with priority-based 2D overlap de-cluttering, door-targeted `OW-TOWN-WALK` click-to-travel, hover highlight, and an Overworld `MAP FILTERS` `Buildings` toggle.
- **Key Modules:** `src/systems/controlsConfig.js`, `src/systems/survival/`, `src/ui/restWindow.js`, `src/systems/gameLog.js`, `src/ui/gameLogPane.js`, `src/ui/enhanced/enhancedDeath.js`, `src/ui/videoPlayer.js`, `src/systems/legacy/family.js`, `src/ui/saveTile.js`, `src/ui/enhanced/enhancedStyle.js`, `src/ui/inkMap.js`, `src/systems/travel/overworldBuildings.js`.

---

## 13. Items, Economy & Character Progression Additions
- **Essence & Intent:** Enrich single-player builds, crafting, and loot progression while preserving vanilla item factories and Item Law.
- **What Changed:**
  - **Portable Mortar and Pestle (`#586`, `MiscItems`):** Stocked by General Stores & Alchemists; opens free portable Alchemy anywhere.
  - **Hand Wraps (`#563`, `Weapons`):** Unarmed enchantable weapon stocked by WeaponSmiths and random weapon rolls (keeps fist art/skill while carrying enchantments and weapon glow).
  - **Legendary Starflight Infinite Arrow (`#564`, `Weapons`):** Unlimited bow ammunition item.
  - **Lockpick Dual-Group Compatibility:** Accepts lockpicks in both `UselessItems2` and `MiscItems`.
  - **Item Quality & Weapons Reforged:** 5 craftsmanship tiers (`Crude`–`Masterwork`) with shop quality weighting (`items-quality`), plus full material balance framework (`weapons-reforged`) displayed in weapon tooltips.
  - **Dynamic Perks System:** Perks button & Growth screen supporting condition-checked and unlockable mod perks (`heroic-feats`, `duelists-flow`).
- **Key Modules:** `src/systems/mortarAndPestle.js`, `src/systems/handWraps.js`, `src/systems/infiniteArrow.js`, `src/systems/lockpick/lockpickItem.js`, `src/systems/shopStock.js`, `src/systems/item/itemLaw.js`, `src/systems/mods/perkRegistry.js`.

---

## 14. Native Modding System (Mod API v2) & Replacement Packs
- **Essence & Intent:** Provide fast, zero-compiler native JS/JSON modding with Save-Safe isolation alongside clear, honest support for loose/DFU texture and music Replacement Packs.
- **What Changed:**
  - **Mod API v2 (`mods/`):** Data-driven JSON overrides (`combat`, `potions`, `materials`, `quality`, `items`, `spells`, `legendaries`), sandboxed `plugin.js` API (`events`, `modifiers` including `castPayment`, `skills`, `effects`, `entities.classify`, `player`, `world`, `ui` status chips/l10n, `items`, `spells`, `perks`, `settings` Mini-MCM, `console`, `storage` Safe-Save, `audio`), autonomous 26-language `locales.json`, automatic perk-plugin loading on **Main Menu → Mods** open, **Pause → System → Mods** live Mini-MCM pane (with structural enable/reorder/Rescan locked read-only mid-game), live **Rescan**, error isolation cards in Mod Manager, and **14 bundled example mods** (including `blood-magic`) auto-seeded/updated in packaged desktop builds.
  - **Replacement Packs UI:** Local texture packs (loose `.png` + uncompressed/LZ4 `.dfmod` texture bundles, with Vanilla Enhanced/Alik'r/Snowfall defaults), loose music packs (`.ogg`/`.mp3`/`.m4a`/`.flac`/`.wav`), and limited loose ambient `.wav` overrides.
- **Key Modules:** `src/systems/mods/` (`modRegistry.js`, `modPluginApi.js`, `modDataSync.js`, `perkRegistry.js`), `src/ui/enhanced/enhancedModsPane.js`, `mods/`.

---

## 15. Developer Tools, Diagnostics, Console & Quality Infrastructure
- **Essence & Intent:** Give developers and testers deterministic QA tooling, fast offline verification, and full documentation.
- **What Changed:**
  - **In-Game Debug Console (80+ Commands):** Classic DFU + DFF commands covering spawning, time/calendar, weather, crises, Living Tamriel, Necromancy, Apotheosis (`apo`, `spellsword`), Visual Overhaul (`gfx`), Balance (`difficulty`, `lethality`, `risk`, `reflexes`, `stagger`, `testtrait`), Races (`raceaudit`), Mini-Dungeons (`md_*`), Relics (`relic`), and diagnostics (`dumpall`).
  - **Telemetry & Probes:** Automatic session, combat, encounter, Living Tamriel, and timeline loggers with 5-file rotation; Ascension (`test:god`, `test:ascension`) and 8-Race Quick Start Test Room presets; `npm run test:offline` (`offlineStressProbe.mjs`, `worldBootProbe.mjs`, 32 offline suites); `tools/shaderCompileProbe.mjs`; VitePress docs portal (`docs/`).
- **Key Modules:** `src/systems/consoleCommands.js`, `src/systems/diagnostics/`, `src/scenes/testRoom.js`, `tools/testOffline.mjs`, `tools/shaderCompileProbe.mjs`, `docs/`.

---

## 16. Vermintide-Inspired Combat Feel, Active Block & Granular Presets
- **Essence & Intent:** Modernize melee combat into a visceral, responsive, Vermintide-inspired experience with tactile hit feedback, active defense, and full modular customization — without altering DFU hit/damage math or forcing players away from classic controls.
- **What Changed:**
  - **Tactile Impact Feel (`combatFeel.js`):** Weapon-weight-scaled directional camera/viewmodel springs, subtle swing roll, brief FOV punch, and camera shake; single-impulse cleave aggregation across multi-target hits; Weapon Widget / Diverse Weapons compatibility (attenuates duplicate recoil and wall-clang SFX); procedural steel, armor-clang, parry-burst, and wall sparks (`spellImpactFx.js`); white-gold crit/backstab/kill enemy flash (`hitFlash.js`); Vermintide-style X hitmarker colored by outcome (white hit, gold crit, red kill, grey armor); and layered metallic/thump/chime audio cues.
  - **Hitstop, Slow-Mo & Situational Awareness:** Brief impact freeze on heavy/crit/cleave/kill hits (`combatHitstop`), rare short slow-motion on finishing/elite kills & backstabs (with `5s` cooldown and full-speed camera look, disabled paused/online/accelerated), directional crimson damage edge arcs (`combatDamageArcs`), and sharp 3D rear-attack whoosh audio warnings (`combatBackstabWhoosh`).
  - **Active Block, Timed Parry, Shove & Riposte (`activeBlock.js`, `blockStance.js`):** Hold `BlockParry` (`Mouse2` by default, unbinding unused `PartyPing` offline) to block melee blows using Fatigue with equipment-tiered stamina shield pips (buckler, round, heavy shield, 2H, 1H); tap just before impact to trigger a timed **Parry** (staggering foes, refunding stamina, and arming a **Riposte** guaranteed-crit counter window); press Attack while blocking to **Shove** foes in a frontal cone; plus 1P/3P 3D Morrowind IK poses (upright forward shield, Skyrim-style dual-wield X-guard, 1H/2H diagonal guards), 2D Shield Widget & classic sprite guard animations, and an optional **`Modern mouse combat`** toggle (`LMB` swing/cast, `RMB` block/parry, `E` interact).
  - **Camera Blood, Low-HP Pulse, Killstreaks & Classic Attack Indicator:** Directional outer-edge enemy blood droplets (`combatBloodLens`, skipping bloodless foes), pulsing crimson vignette below `28%` HP (`combatLowHpPulse`), escalating kill pitch + `Double Kill / Triple Kill / Rampage!` callouts (`combatKillstreak`), and a 3-tier **`Classic enemy attack indicator`** (`off` | `outline` | `icon` overhead grey dot) scoped strictly to classic/ordinary wind-ups aimed at the local player while leaving Enhanced AI special telegraphs untouched.
  - **Unified Preset & 12 Granular Settings (`combatFeelPresets.js`):** One-click **`Combat feel preset`** (`Classic DFU` | `Subtle` | `Vermintide` | `Custom`) under `Combat › Seeing & bleeding` coordinating all 12 combat-update settings (keeping `Modern mouse combat` independent), backed by `combat_preset` and `combat_test` QA console commands across all 26 locales.
- **Key Modules:** `src/combat/combatFeel.js`, `src/combat/activeBlock.js`, `src/combat/blockStance.js`, `src/systems/combatFeelPresets.js`, `src/render/spellImpactFx.js`, `src/systems/consoleCommands.js`.

---

## 17. Elder Scrolls Artifacts — Waves 1–3 (Full 67-Relic Catalog)
- **Essence & Intent:** Port all 67 audited Elder Scrolls artifacts (13 utility relics + 54 weapons/shields/armor/clothing/jewelry) into Daggerfall Forever without new art assets, without breaking `MAGIC.DEF` (0..22), Apotheosis Stage 0, Diverse Weapons 1P, or `itemLaw.js` invariants.
- **What Changed:**
  - **Dedicated Relic Schema & Derived Art (`esRelicsData.js`, `esRelicsArt.js`, `esRelics.js`):** Added `esArtifact` to `ITEM_FIELDS` (`itemFields.js`), custom utility templates `590..599, 700..702` (`Totem of Claw and Fang` moved from `#600` to `#702` to avoid `BAG_TEMPLATE` collision; *Wave 1:* `King Orgnum's Coffer`, `Bittercup`, `The White Phial`, `Everflow Ewer`, `Lamp of the Satakalaam`, `Flask of Lillandril`, `Zenithar's Blessed Awl`, `Coffer of Restoration`; *Wave 2:* `Folium Discognitum`, `Mysterium Xarxes`, `Totem of Claw and Fang`, `Eye of Baan Dar`; *Wave 3:* `Everflame Torch`), and 54 equipment relics across all 3 waves (*Wave 3:* `Broadsword of the Moon Reiver`, `Dawnfang & Duskfang` with diagonal `splitTint`, `Dagger of Symmachus`, `Cleaver of St. Felms`, `Spear of Bitter Mercy`, `Stendarr's Hammer` at `85 kg`, `Shadowrend`, `Dwarven Black Bow of Fate`, `Ruin's Edge`, `Glass Bow of the Stag Prince`, `Staff of Sheogorath`, `Hrormir's Icestaff`, `Staff of Worms`, `Darksun Shield`, `Shield of Ysgramor`, `Bloodworm Helm`, `Mantle of Woe`, `Gambolpuddy`, `Rourken Steamguards`, `Esoteric Environment Greaves`, `Spellturn Cloak`, `Vampiric Ring`, `Ring of the Pale Order`, `Torc of Tonal Constancy`, `Amulet of Shadows`, `Velothi Ur-Mage's Amulet`) with runtime-tinted ARENA2 icons (`ES_RELICS_ARCHIVE = 38390`) and `modSaveData` persistence.
  - **3 Minimal Surgical Engine Hooks (`🟡`):**
    1. `Everflame Torch` (`itemKinds.js` `isLightSource` + `playerTorch.js` eternal-flame condition guard + `+15` warmth fold).
    2. `Staff of Worms` / `Bloodworm Helm` (`enchantments.js` `-47` custom `Animate Dead` spell record + `enchantmentCatalogue.js` pricing/name + `registerSpellCostMod` `-25%` Necromancy/Mysticism cost).
    3. `Rourken Steamguards` (`activeBlock.js` `registerBlockParryListener` for `25` steam counter-damage & `+20` Fatigue on Timed Parry when Active Block is ON, plus safe `-12%` damage & `+10` Fatigue fallback when `activeBlockOn()` is OFF).
  - **HUD Buff Cards, Blinding Overlay, Acquisition & QA:** Wired full localized Status Widget buff cards (`esRelicHudChips` -> `enhancedHud.js`) for all timed/dynamic relic effects, Morrowind-style MR-scaled screen darkening for `Boots of Blinding Speed` (`hud.js`), immediate `computeEntityMods` refresh on inventory transfers (`itemTransfer.js`), **Codex 67** tracking, staff scaling polish, **Ascension shattering** support in Apotheosis Stage 0, live `esrelic stats` + `esrelic give wave1|wave2|wave3|all` + `sessionLogger.js` telemetry, thematic drops across all dungeon types in `offlineRelicLoot.js`, `undeadHorde.js`, `miniDungeonLoot.js`, `registerTakeListener`, the Coven **Daedric Reliquary** exchange (`offlineBroker.js`, `brokerWindow.js`), and full 26-language localization across all `locales/*/Port_Strings.csv`.
- **Key Modules:** `src/systems/esRelics/` (`esRelicsData.js`, `esRelicsArt.js`, `esRelicsStore.js`, `esRelics.js`), `src/combat/activeBlock.js`, `src/systems/enchantments.js`, `src/systems/enchantmentCatalogue.js`, `src/systems/item/itemKinds.js`, `src/systems/playerTorch.js`, `src/systems/item/itemLaw.js`, `src/systems/item/itemInfo.js`, `src/systems/item/itemTransfer.js`, `src/systems/sigil/offlineBroker.js`, `src/systems/offlineRelicLoot.js`, `src/ui/enhanced/enhancedHud.js`, `src/ui/hud/hud.js`, `src/systems/consoleCommands.js`.

---

## 18. Custom Skills Framework (CSF), Opt-In Armor Skills, Chain Spells & Chronomancy
- **Essence & Intent:** Provide a save-safe dual-key skill architecture alongside opt-in Armor Skills, the Chain spell form, and the Chronomancy school without altering vanilla skill indices (`0..34`).
- **What Changed:**
  - **Custom Skills Framework (`skillRegistry.js`):** Dual-key storage (`0..34` untouched; custom `"modId:slug"` skills in `entity.customSkills` with `dff:` namespace for built-ins), full integration across Character Creation (`chargen: true`), advancement & Master Skills (`100 → 200`), guild trainers & rank skills, `EnhancesSkill` enchanting, loot affixes, and classic pagination; Save-Integrity guarantees (dormant progress retention on disable/unload, `0-gold Skill Swap` at guild trainers, strict active-effect cleanup on load/unload, safe cast refusal for inactive-mod spells).
  - **Opt-In Armor Skills (`dffArmorSkills`, `Off` by default under `Settings → DFF → Custom Skills`):** `Light Armor` (`dff:light_armor`, Leather/AGI), `Medium Armor` (`dff:medium_armor`, Chain/END), and `Heavy Armor` (`dff:heavy_armor`, Plate/STR); per-piece non-shield AR scaling `max(floor(effSkill / 25), round(baseAR * effSkill * 0.005))` (`+0.5%/pt`, `+1 AR` per 25 skill floor), RRI `item.material` & `struckPart` hit training, and live `Skill Bonus` readout in item cards, inventory, trade, and quickLoot.
  - **Chain Spell Form (`rangeType: 5`, `chainSpell.js`):** Arcing multi-target spells with per-hop magnitude/duration decay, 3D arc VFX (`spellImpactFx.js`), Spellmaker/Spellbook/Hotbar UI support, and 4 new vendor spells.
  - **Opt-In Chronomancy School (`dffChronomancy`, `Off` by default under `Settings → DFF → Custom Skills`):** Willpower-governed (`dff:chronomancy`, Mages Guild & Temple of Akatosh), 6 Spellmaker effects (`57..62,255`: `Temporal Haste`, `Temporal Dilation`, `Temporal Stasis`, `Rewind Flesh`, `Echo Step` with 3D anchor beacon, `Shift the Hour`), 8 ready-made spells (`-2201..-2208`), `give_chrono_spells` console command, and Playwright `tools/chronoProbe.mjs`.
- **Key Modules:** `src/systems/skills/skillRegistry.js`, `src/systems/skills/builtinArmorSkills.js`, `src/systems/skills/builtinChronomancy.js`, `src/systems/skills.js`, `src/systems/spell/chainSpell.js`, `src/scenes/hostMagic.js`, `tools/chronoProbe.mjs`.

---

## 19. Universal Custom Magic API & Blood Magic (Hemomancy) Mod
- **Essence & Intent:** Enable external JS/JSON mods to define complete custom magic schools, custom Spellmaker effects, and alternative casting payment rules natively through Mod API v2, demonstrated end-to-end by the bundled **Blood Magic** showcase mod.
- **What Changed:**
  - **Universal Custom Magic / Mod Magic API (`modPluginApi.js`, `castPayment.js`, `effectKeys.js`):** Extended Mod API v2 with `api.skills`, `api.spells.registerEffect`, `api.modifiers.castPayment`, `api.effects`, and `api.entities.classify` (living/undead/construct), wired cleanly into `hostMagic.js`, `effects.js`, `spellMaker.js`, `spellcost.js`, Spellbook UI, HUD status tooltips, and save-integrity cleanup.
  - **Blood Magic / Hemomancy Bundled External Mod (`mods/examples/blood-magic/`, disabled by default in `Main Menu → Mods`):** Pure Mod API v2 external mod adding `blood-magic:hemomancy` (Endurance, Mages Guild & Dark Brotherhood), Health-funded casting with non-lethal guard and up to `45%` skill HP-cost discount, 6 Spellmaker effects (`Hemorrhage`, `Crimson Siphon`, `Blood Boil`, `Sanguine Pact`, `Coagulate`, `Blood Ritual`), 8 spells (`9201..9208`), 26-locale `locales.json`, Mini-MCM settings (`hpCostScale`, `nonLivingMult` allowing explicit `0` for full undead/construct immunity, `pactHpRatio`, `grantStarterSpell`), `bloodspells`/`bloodstatus` console commands, and Playwright `tools/bloodMagicProbe.mjs`.
- **Key Modules:** `src/systems/mods/modPluginApi.js`, `src/systems/mods/modDataSync.js`, `src/systems/spell/castPayment.js`, `src/systems/spell/effectKeys.js`, `src/systems/effects.js`, `src/scenes/hostMagic.js`, `mods/examples/blood-magic/`, `tools/bloodMagicProbe.mjs`.

---

## 20. Expanded Lore Spell Effects (All 6 Classic Schools)
- **Essence & Intent:** Enrich every classic Daggerfall Forever magic school and hybrid build with 16 lore-faithful Elder Scrolls spell effects using existing art, VFX, and canonical engine modifier/hook seams with zero shadow state.
- **What Changed:**
  - **16 Effects (20 Spell Maker Keys) & 24 Ready-Made Spells (`-47101..-47124`)** sold by Mages Guilds and Temples (`dffExpandedSpells` toggle under `Settings → DFF → Custom Skills`, ON by default, save-safe, plus `give_expanded_spells` console command):
    - *Destruction:* `Weakness to Element/Magic`, `Elemental Weapon`, `Marked for Death` (armor sunder + physical vulnerability).
    - *Alteration:* `Mage Armor` (`Oakflesh`/`Ebonyflesh`), `Feather` (carry weight), `Climate Ward` (`Hearth's Embrace` — Climates & Calories cold/heat/dry/fatigue protection).
    - *Thaumaturgy:* `Elemental Cloak` (`Flame`/`Frost Cloak` — resistance + melee retaliation), `Arcane Surge` (cast speed, spell power, spell pierce).
    - *Mysticism:* `Force Push` (`Telekinetic Wave` — knockback + stagger), `Arcane Harvest` (Magicka restore on marked kill).
    - *Restoration:* `Turn Undead`, `Fortify Skill` (4 non-magic disciplines: Martial, Stealth, Speech, Athletics), `Fortify Magicka`, `Purge Afflictions`.
    - *Illusion:* `Night Eye` (darkness vision without revealing light), `Sanctuary` (physical damage mitigation + Agility), `Demoralize` (living-foe fear).
- **Key Modules:** `src/systems/spell/builtinExpandedSpells.js`, `src/systems/racialOverhaul.js`, `src/scenes/worldModes.js`, `src/systems/features.js`, `src/ui/settings/settingsMap.js`, `src/systems/consoleCommands.js`.

---

## 21. Built-In Conjuration Magic School (`dff:conjuration`)
- **Essence & Intent:** Add an Intelligence-governed built-in Conjuration school (ON by default under `Options › DFF › Custom Skills`, `dffConjuration`) on top of the Custom Skills Framework, blending Skyrim/Morrowind Bound Weapons, Bound Arrows, and Daedric/Atronach summons with active tactical synergies.
- **What Changed:**
  - **Bound Weapons & Bound Arrows (`64,0..11`, `65,255`):** Weightless, unbreakable, Oblivion-glowing (`edge2`) weapons (with 1H & 2H Spell Maker effects across weapon skills) scaling from Silver to Daedric (with `100+` **Planar Overcharge**), instant auto-equip and unsheathe without swap delay, smart 1H/2H+shield snapshotting with automatic restoration on expiry or dismissal (including across save/load), plus **Bound Bow** / **Bound Quiver** arrows with **Planar Volley** immunity piercing.
  - **Allied Summons & Tactical Spells (`63,0..7`, `66,0..1`):** 8 summonable Daedra/Atronach/Spirit forms via `createCrewAshore` (`1` at `0–69`, `2` at `70–99`, `3` at `100–199`, `4` at `200+`, auto-replacing oldest on cap), **Planar Mark** (Bound Weapon/Volley hits focus summons onto the marked foe for `+25%` damage and heal active summons), **Void Swap** (position swap + brief ward + shockwave taunt), **Sever the Pact** (elemental summon detonation + Magicka refund, bound-weapon dismissal, or `2x` Banish vs Daedra/Undead), 12 vendor spells in Mages Guild & Temples, HUD chips, `conjure_spells` / `conjure_status` console commands, and full 26-language localization.
- **Key Modules:** `src/systems/skills/builtinConjuration.js`, `src/systems/effects.js`, `src/scenes/hostMagic.js`, `src/scenes/world.js`, `src/combat/formulas.js`, `src/systems/save/save.js`, `src/systems/createItem.js`, `src/systems/features.js`, `src/ui/settings/settingsMap.js`.

---

## 22. Morrowind Bestiary (29 New Creatures & Ancient Lich 3D Upgrade)
- **Essence & Intent:** Expand the Tamriel-wide monster roster by 29 classic Elder Scrolls creatures (`IDs 300..328`) using native Morrowind/Tribunal/Bloodmoon 3D `CREA` rigs paired with runtime-tinted ARENA2/DEX 2D sprite fallbacks (zero new PNG art shipped), plus visually distinguish `Ancient Lich (33)` in 3D via `lich_barilzar`.
- **What Changed:**
  - **29 Curated Creatures (`300..328`):** Includes `Clannfear`, `Golden Saint`, `Bonelord`, `Dwarven Spectre`, `Draugr Lord`, `Bonewolf`, `Plague Wolf`, `Snow Bear`, `Plague Bear`, `Centurion Spider`, `Goblin Officer`, `Goblin Warchief`, `Wild Durzog`, `War Durzog`, `Udyrfrykte`, `Hircine's Aspects (Strength/Speed/Guile)`, `Hunger`, `Riekling`, `Verminous/Hulking Fabricant`, `Imperfect`, `Kagouti`, `Shalk`, `Corprus Stalker`, `Ash Zombie`, `Ash Ghoul`, and `Ascended Sleeper` — with Morrowind-calibrated stats, resists, spellbooks, `OnHit` effects, skeletal/ghost tags, and 26-language localization.
  - **Toggleable Spawn Integration (`feat:dff-mw-bestiary`, ON by default under `Combat › Enemies`):** Integrates non-destructively into dungeons (`0..18`), Iliac Bay wilderness (`20..37`), all 71-region Tamriel biomes (`100+`), Procedural Mini-Dungeons, Living Tamriel (`Undead Horde`, `Crisis` attackers, `Tactical Packs`), and Debug Console (`spawn`/`spawnfoe`/`spawnlist`), while leaving classic QBN quest tables and underwater table `19` untouched.
- **Key Modules:** `src/systems/mwBestiary/` (`mwBestiaryData.js`, `mwBestiaryArt.js`, `mwBestiarySpawns.js`, `mwBestiaryInstall.js`), `src/characters/creatureBodies.js`, `src/characters/encounterTableDoor.js`, `src/scenes/shared.js`, `src/systems/miniDungeons/miniDungeonEncounters.js`, `src/systems/living/undeadHorde.js`, `src/systems/living/crisisRegistry.js`, `src/systems/consoleCommands.js`.

---

## 23. Spell Tomes & Multi-Field Spellbook / Spell Shop Search
- **Essence & Intent:** Add collectible, single-use arcane Spell Tomes across Tamriel (rewarding Intelligence builds and mage hunting without bypassing Necromancy's dedicated Grimoire progression) alongside instant multi-field search in both the player's Spellbook and Guild Spell Shops.
- **What Changed:**
  - **Spell Tomes (`#587`, `MiscItems`, `spellTome.js`):** Minted with random verified `TEXTURE.209` book sprites (`0..4`). Remains a mystery tome until first study; on use, selects a random eligible spell from `SPELLS.STD`, enabled DFF spell packs, and active mod spells (strictly excluding all necromancy spells including `Mortal Disguise`, `!`-internal spells, curse spells, and path signatures). Resolves a non-binary **Intelligence roll** (`5..100%`) scaled against the spell's canonical SP cost: success teaches the spell and destroys the tome; already-known spells leave the tome intact; failed rolls latch the spell identity (`tomeSpellIndex`/`tomeSpellName`, preventing rerolls) and deduct `34` durability (~3 attempts before crumbling). Drops Tamriel-wide across enemies (with high `25%`/`16%` rates on mages and casters vs `2%` standard), dungeon piles, house containers, and mini-dungeons (`feat:dff-spell-tomes` / `dffSpellTomes` under `Settings › DFF › Custom Skills`, ON by default; turning OFF stops new drops while keeping existing tomes and learned spells save-safe), with `spelltome` / `give_tome` / `addtome` QA console commands and Event Log entries.
  - **Spellbook & Spell Shop Search (`spellSearch.js`):** Live whitespace-tokenized AND search matching localized/canonical spell names, effect names, magic schools, target types, and elements across Enhanced, Enhanced Plus, GrimoireUI, Classic Spellbook (`/` or `Ctrl+F`), and Mages Guild / Temple Spell Shops (`buyMode` / `spellShop`), preserving canonical spell indices for Delete, Rename, Swap, and Buy.
- **Key Modules:** `src/systems/spell/spellTome.js`, `src/systems/spell/spellSearch.js`, `src/systems/item/itemFields.js`, `src/systems/item/itemLaw.js`, `src/systems/containerLoot.js`, `src/systems/miniDungeons/miniDungeonLoot.js`, `src/systems/consoleCommands.js`, `src/ui/enhanced/enhancedSpellbook.js`, `src/ui/spellbookWindow.js`, `src/ui/enhanced/enhancedPort.js`, `src/ui/enhanced/enhancedPorts.js`.

---

## 24. Enemy Effect Icons, Tactical Pause, Unit Inspect & Progressive Bestiary
- **Essence & Intent:** Let players inspect live buffs, debuffs, statuses, and boss affixes directly on enemy units, pause combat tactically with a free cursor to hover tooltips and pick 3D targets, and discover Tamriel's ~140 creature species through progressive field research rather than opaque stat sheets (with an optional `Full Data` mode).
- **What Changed:**
  - **Enemy Effect Icons (`feat:dff-foe-effect-icons`, ON by default):** Displays active spell bundles, bleed, poison, disease, stagger, pacification, boss wrathful state, and avatar Aegis beneath `.hud-foe` alongside hoverable boss trait badges and third-person tooltips (`statusTips.js`).
  - **Tactical Pause (`TacticalPause` = `F1`, rebindable + gamepad):** Pauses world simulation/AI/clocks, freezes camera look, unlocks the cursor, keeps the HUD interactive for hovering player/foe chips, and allows LMB 3D unit pinning and RMB / double-click / HUD button Unit Inspection across all four scene hosts.
  - **Unit Inspect (`InspectTarget` = `F6`, rebindable + gamepad) & Progressive Bestiary (`Bestiary` Pause tab):** Raycasts crosshair up to 45m (falling back to pinned target or the Pause `Bestiary` tab). Always shows live active effects and statuses; gates species stats across Tiers 0–4 (`common: [1,3,6,12]`, `uncommon: [1,2,5,9]`, `rare: [1,2,3,5]`) via sightings, kills, pacification, Soul Trap, and corpse harvest/skinning, with Tamriel-wide 71-region sightings and optional `+5%` Tier 4 Mastery combat & pacification bonus (`feat:dff-bestiary-mastery-bonus`, `feat:dff-bestiary-mode`, `bestiary` console command, 26-language localization).
- **Key Modules:** `src/systems/bestiary/` (`bestiaryStore.js`, `bestiaryCatalog.js`), `src/ui/bestiary/` (`bestiaryCard.js`, `inspectModal.js`, `bestiaryPane.js`), `src/ui/hud/` (`enemyEffectsView.js`, `hudFoeTarget.js`, `statusTips.js`), `src/player/tacticalPause.js`, `src/scenes/bestiaryInspectHost.js`, `src/ui/enhanced/` (`enhancedHud.js`, `enhancedMenu.js`, `enhancedStyle.js`).

---

## 25. Parley & Tongues — Pacified Interactions & Companion Recruiting (Stages 1–3 Complete)
- **Essence & Intent:** Transform classic language skills and Personality into a full, save-safe roleplay pillar across all 4 scene hosts — supporting active talk-down on `Interact` (safe with Modern Mouse Combat), rich species-specific parley options, and optional companion recruiting without altering vanilla `formulas.js` or `COMPANION_SLOTS`.
- **What Changed:**
  - **Active Pacify & Ephemeral Parley (`parleyCore.js`):** Pressing `Interact` in `Grab`/`Talk` within `10m` performs an instant non-blocking talk-down attempt (capped at `3` / `1` / `Off`, `3.5s` cooldown), factoring sheathed weapon, `Comprehend Languages`, Bestiary Tier 4, wounded intelligent foes, Bosmer Green Pact, and Lich affinity. Optional `Spriggan` extension calms land beasts (`feat:dff-parley-beasts`). Quest foes, bosses, elites, arena fighters, guards, and special actors are strictly excluded.
  - **Roleplay Menu, Curated Barter, Tribute & 7 Species Services (`parleyServices.js`, `parleyDialog.js`):** Interacting with any pacified creature opens a `≤ 6`-option `ChoiceWindow` with live Rapport (`0–100%`) and transparent `%` odds: Converse & Bestiary Study, Offer Gift, Negotiate Safe Passage (calming kin within `12m`), Dungeon Guidance (`exitDoors` / unclaimed loot / quest targets) & World Rumors, Curated Field Barter (real inventory transfer with `equipSlot` cleanup), Intimidate/Demand Tribute, and 7 archetype services (*Sylvan Blessing*, *Orc Field Sharpen & Mend*, *Daedra Dark Pact*, *Giant Thunderous Roar*, *Humanoid Insider Tip*, *Beast Keen Scent*, *Undead Dark Lore*).
  - **Persistent Companions (`parleyParty.js`, `parleyAshore`, `companionRoster.js`):** Independent slot pool capped by live Personality (`1–4`) and governing language skill (`35/65/95 → 1–3`), persisted strictly in `modData['dff.parley']` (`v: 1`) with `ITEM-WALK` pack repair, stances (`Follow/Wait/Defensive/Aggressive`), pack storage, KO recovery (`6h`), soft leveling (capped at player level), fast-travel and teleport following, monster gate/interior waiting rules with clear `Waiting outside` status and notices in `companionRoster.js`, hardened food/barter/revenant pacify edge cases, automatic item rescue on dismiss or Hot-Toggle OFF, and *Language Skills Overhaul* attribution (`credits.js`, `README.md`).
  - **5 Live Settings (`Settings › DFF › Parley & Languages`):** `feat:dff-parley`, `feat:dff-parley-active`, `feat:dff-parley-beasts`, `feat:dff-parley-recruiting`, `feat:dff-parley-town-monsters`, plus `parley` QA console command and 26-language localization.
- **Key Modules:** `src/systems/parley/` (`parleyConfig.js`, `parleyCore.js`, `parleyServices.js`, `parleyParty.js`, `parleyDialog.js`), `src/player/mobileEnemyActivate.js`, `src/scenes/world.js`, `src/scenes/worldModes.js`, `src/scenes/exteriorFoes.js`, `src/scenes/dungeonContext.js`, `src/ui/companionRoster.js`, `src/systems/save/save.js`.

---

## 26. Skill Books (Scholarly Study — All 35 Classic + 5 CSF Skills)
- **Essence & Intent:** Reward reading and book hunting across Tamriel with anti-hoarding, lore-authentic skill progression across all 35 classic skills and 5 built-in CSF skills (`Conjuration`, `Light/Medium/Heavy Armor`, `Chronomancy`) while preserving `Master Skills (100–200)` real-use rules and existing book/bookshelf invariants.
- **What Changed:**
  - **Hybrid Progression (`skillBooks.js`, `skillBooksData.js`, `skillBookRate.js`):** Each skill has 3 tiers (**Tier I Primer** up to `45`, **Tier II Treatise** up to `75`, **Tier III Master Codex** up to `95`), combining classic/port books with 76 compact UTF-8 manuals (`430..505`). Studying a unique book once grants practical insight (or direct points for the 9 Languages) plus a permanent learning-speed bonus (`+5%/book` below `100`, `+2%/book` overcap `100–200`, `+15%/book` for Languages) that carries excess insight across rests (`pendingBookInsight`).
  - **Anti-Exploit & World Integration:** Enforces `INT >= minInt || skill >= minSkill` comprehension gates, time (`1–3h`) and fatigue costs (discounted in owned homes, libraries/guilds/temples, and by completing lore series), nearby-enemy/poison blocks, weekly-seeded guild/temple/public library shelves, shop quality tiers, and Regional Risk III–IV / boss Tier III loot drops.
  - **UI, Settings & QA:** Deliberate `Study` ribbon in both `enhancedBook.js` and `bookReader.js`, inventory/shop cards, skill sheet bibliographies, `Event Log` entries, `feat:dff-skill-books` (`Balanced`, `Passive Only`, `Classic Study`, `Off`) & `feat:dff-skill-book-hints` under `DFF › Custom Skills`, `skillbooks` console command, and 26-language localization.
- **Key Modules:** `src/systems/skillBooksData.js`, `src/systems/skillBookRate.js`, `src/systems/skillBooks.js`, `src/systems/books.js`, `src/systems/skills.js`, `src/systems/advancement.js`, `src/systems/save/save.js`, `src/ui/bookDoor.js`, `src/ui/bookReader.js`, `src/ui/enhanced/enhancedInventory.js`, `src/ui/enhanced/enhancedMenu.js`.

---

## 27. Effect-Based Alchemy, Timed Weapon Poisons & Mod Alchemy API
- **Essence & Intent:** Upgrade alchemy into a Skyrim-style effect discovery and mixing loop (`feat:skyrim-alchemy`, ON by default under `DFF › Alchemy`) with timed weapon poisons, Dual Wield support, and full Mod API v2 extensibility, while preserving all 20 classic recipes, `Elixir of Unlife`, and online `POTION-DOOR`.
- **What Changed:**
  - **78 Reagents × 4 Discoverable Effects & Dual Progression (`builtinAlchemy.js`, `alchemyEffects.js`, `alchemyIngredients.js`, `alchemyStore.js`, `alchemyEngine.js`):** Every classic ingredient (`0..77`) has 4 lore-aligned effects from 35 always-on core `effects.js` entries (independent of `dffExpandedSpells`). Supports `feat:alchemy-progression` (`Alchemy Skill (CSF)` default `dff:alchemy` or `Professions (Herbalism + Provisioning)` split where `Herbalism` governs `Inspect` depth, up to `25%` reagent conservation, and `+0..20%` purity bonus while `Provisioning` governs brewing), quadratic potency scaling (`0.65x → 3.50x`), `+25%` triple-reagent concentration bonus, progressive `Potent` chance (`0% → 28%` + station/Distiller/Herbalism), dynamic `chanceBase` scaling on Paralyze/Silence/Spell Absorption, recipe-scroll study (`learnFromRecipeScroll`), `Purity` side-effect filtering at rank `75+`, and anti-exploit pricing (`<= 650g`).
  - **Timed Weapon Poisons & Dual Wield (`weaponPoison.js`, `tacticalConsume.js`, `useItem.js`, `hostMagic.js`):** Negative-polarity mixes produce timed weapon/bow coatings (`45..105s` + `Brewer` + `Potent`, excluding Hand Wraps & firearms, compatible with `boundConjured`), honoring `Tactical Consumables` (`1.3s` in combat, pre-checked), Dual Wield smart auto-selection on hotbar / `chooseTarget` in inventory, `WeakMap` Per-Target ICD (`2.5s` burst, `10s` Paralyze), canonical undead/construct/Morrowind Bestiary immunities, pause freeze (`F1`), Rest/Travel evaporation, and HUD status chip.
  - **Mod API v2 & Offline Professions Fix (`modDataSync.js`, `alchemyArt.js`, `shopStock.js`, `localProfDoor.js`):** Added `data.ingredients`, `data.alchemyEffects`, and `iconTint` runtime texture derivation (`ALCHEMY_ART_ARCHIVE = 38391`) with zero-PRNG-drift shop stocking and save-safe mod disabling, showcased in `mods/examples/apothecary-elixirs/` (`9301..9303` + tinted bottles); fixed `localProfDoor.brew()` to apply real `brewCount` and `potentChance`.
  - **UI, Locales & QA:** Added 3-column Skyrim Alchemy view & `Recipes (8)` switcher in `enhancedPorts.js`, inventory card effect/coating readouts in `enhancedInventory.js`, `alch` console command, and genuine translations across all 26 `locales/*/Port_Strings.csv` files.
- **Key Modules:** `src/systems/alchemy/` (`alchemyEffects.js`, `alchemyIngredients.js`, `alchemyArt.js`, `alchemyStore.js`, `alchemyEngine.js`, `weaponPoison.js`), `src/systems/potions.js`, `src/systems/useItem.js`, `src/combat/tacticalConsume.js`, `src/scenes/hostMagic.js`, `src/scenes/potionMakerHost.js`, `src/ui/potionMakerWindow.js`, `src/ui/enhanced/enhancedPorts.js`, `src/ui/enhanced/enhancedInventory.js`, `src/ui/enhanced/enhancedHud.js`, `src/systems/mods/modDataSync.js`, `mods/examples/apothecary-elixirs/`.

---

## 28. Comprehensive UI & HUD QoL Overhaul
- **Essence & Intent:** Eliminate everyday friction across inventory, shops, alchemy, journal/quests, hotbar, and the gameplay HUD with zero-bloat, spoiler-safe, signature-guarded improvements.
- **What Changed:**
  - **Spoiler-Safe Pack Search, Mini-Dropdowns & Multi-Mode Sort (`itemSearch.js`, `packSort.js`, `enhancedInventory.js`):** Added live cross-tab search across all 9 inventory pages (matching visible names, revealed materials, rarity, identified magic powers, alchemy effects/coatings, and `quest`/`junk`/`locked`/`broken`/`unidentified` tags with strict anti-spoiler guards for unidentified items), Rarity and Material mini-dropdowns, in-place `virtualRows` refill with focus/caret preservation, and a 6-mode sort selector (`Default`, `Value`, `Weight`, `Gold/kg`, `Condition`, `Name`) keeping quest items first and quickslots stable.
  - **Trade Counter Search & Bulk Service (`enhancedTrade.js`):** Added cross-tab pack search and shop shelf search without altering staged transaction costs, plus one-click `Repair all (N)` and `Identify all (N)` buttons mirroring `Sell junk (N)`.
  - **Alchemy Effect Search (`enhancedPorts.js`):** Extended Skyrim Alchemy reagent filtering to match already-discovered effect names alongside reagent names.
  - **Enhanced HUD & Hotbar Overhaul (`enhancedHud.js`, `enhancedHotbar.js`, `hudStatus.js`, `statusTips.js`, `hudLayout.js`):** Wired `arrowCountLabel` onto the Enhanced HUD (shown only when holding an unsheathed bow), added a movable in-game HUD Clock (`feat:dff-hud-clock`, ON by default under `Interface › HUD` with day/night glyph and Tamriel date tooltip), added reactive Status Widget warning chips for `Heavy`/`Overloaded` (`>=85%`/`>=100%`) carry weight and `Worn`/`Broken` (`<=25%`/`0%`) equipped gear, and added spell cast cost badges (`SP`/`HP`), unaffordable dim (`.hb-short`), and rich hover tooltips (`hotbarSlotTip`) to the hotbar.
  - **Chronicle & Pause Quests Search + Unified Hotkeys (`enhancedChronicle.js`, `enhancedMenu.js`):** Added search bars across Chronicle (`Quests`, `Notes`, `Messages`, `People`) and `Pause › Quests`, with unified `Ctrl+F`/`/` focus (including non-US / Cyrillic keyboard layout support via physical `Slash`/`KeyF` fallback) and progressive `Esc` clear-before-close across all searchable windows and 26-language localization.
- **Key Modules:** `src/systems/item/itemSearch.js`, `src/ui/packSort.js`, `src/ui/enhanced/enhancedInventory.js`, `src/ui/enhanced/enhancedTrade.js`, `src/ui/enhanced/enhancedPorts.js`, `src/ui/enhanced/enhancedHud.js`, `src/ui/enhanced/enhancedHotbar.js`, `src/ui/hud/hudStatus.js`, `src/ui/hud/statusTips.js`, `src/ui/hud/hudLayout.js`, `src/ui/enhanced/enhancedChronicle.js`, `src/ui/enhanced/enhancedMenu.js`, `src/systems/features.js`, `src/ui/settings/settingsMap.js`.

---

## 29. Native Modding API v2.x (Binary Files, Animation SDK, Mod Panels, Dialogue & Local Audio Services) + Native 3P Swimming
- **Essence & Intent:** Replace brittle bundle-scraping and DOM-injection workarounds with stable, sandboxed Mod API v2.x primitives for `.kf` animations, binary mod assets, custom Mod Manager panels, NPC dialogue events, ephemeral voice playback, and strictly `127.0.0.1` local services, while enabling native 3rd-person swimming animations in core Daggerfall Forever.
- **What Changed:**
  - **Hardened Binary & File Listing (`api.files.readBytes`, `api.files.list`):** Added symlink-safe `realpathSync` containment and prefix-collision protection in `modsStorage.cjs`, `16 MB` per-file cap, and sandboxed binary/list access in `modRegistry.js` and `modPluginApi.js`.
  - **Native 3rd-Person Swimming Animations (`mwFirstPerson.js`, `fpArm.js`):** Activated `idleswim` and `swimwalk*`/`swimrun*`/`swimturn*` locomotion for third-person biped players with automatic fallback to land locomotion for custom skeletons lacking swim clips, preserving upper-body attacks, spells, and carried lights.
  - **Official Animation SDK (`modAnimationRegistry.js`, `api.animations`, `data.animations`):** Added `parseKf`, priority-arbitrated `registerSource` / `setOverride` (plus `{ all: true }` cross-mod inspection), multi-layer `playOverlay` (`full` / `upper` / `lower`), rig-rebuild survival, initial `fpArm` pose sync, skeleton `trackBinding` validation, and zero-JS `manifest.json` `data.animations` packs scoped strictly to the local player's `fpArm`.
  - **Safe Mod Manager UI Panels (`api.ui.registerPanel`):** Enabled active mods to mount custom panels inside `Pause / Main Menu → System → Mods` with guaranteed `unmount` teardown on rerenders/tab switches/close/unload, error isolation (`menu.mods.panelError` across 26 locales), and online-mode locking.
  - **Dialogue, Ephemeral Audio & Loopback Services (`townTalk.js`, `audio.js`, `modLocalFetch.cjs`):** Added canonical `dialogue:npcSpoke` (with `npcName`, `npcRace` with isolated static NPC race, `npcGender`, `npcSeed`) and `dialogue:closed` mod events; added leak-free ephemeral `audio.playBuffer` / `api.audio.playBuffer` with channel interruption (`stopChannel`); and added desktop-only, `127.0.0.1`-locked `api.net.fetchLocal` gated by `manifest.localPorts` (`1024..65535`, no redirects, transparency badge in Mod Manager).
- **Key Modules:** `app/lib/modsStorage.cjs`, `app/lib/modLocalFetch.cjs`, `app/main.cjs`, `app/preload.cjs`, `src/systems/mods/modRegistry.js`, `src/systems/mods/modAnimationRegistry.js`, `src/systems/mods/modDataSync.js`, `src/systems/mods/modPluginApi.js`, `src/combat/fpArm.js`, `src/formats/morrowind/mwFirstPerson.js`, `src/scenes/townTalk.js`, `src/systems/audio.js`, `src/ui/enhanced/enhancedModsPane.js`, `src/ui/enhanced/enhancedMenu.js`.
