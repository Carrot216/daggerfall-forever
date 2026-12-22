# Settings Added Outside the DFF Tab

While major frameworks (**Races & Character** / [Racial Overhaul](/racial-overhaul/), **Custom Skills** — **Conjuration** (`On`), **Expanded Lore Spell Effects** (`On`), **Spell Tomes** (`On`), **Skill Books** (`Balanced`), **Skill Book Hints** (`Show Skill & Tier`), **Armor Skills** & **Chronomancy** (`Off`) — **Parley & Languages** (`Parley & Pacified Interactions`: `On`, `Active Pacify`: `3 Attempts`, `Spriggan Calms Beasts`: `On`, `Recruit Pacified Creatures`: `On`, `Monster Companions in Towns`: `Wait Outside Gates`), **Alchemy** (`Effect-Based Alchemy`: `On`, `Alchemy Progression`: `Alchemy Skill (CSF)` / `Professions (Herbalism + Provisioning)`), **Offline Guilds** (`Guild Chapters & Notice Boards`: `On`, `Chapter Season Length`: `1 month (4 weeks)`) — see [Custom Skills & Magic Schools](/custom-skills/), **Living Tamriel (Beta)**, **Dark Arts & Necromancy (Beta)**, **Apotheosis: Path of CHIM**, and **[Mini-Dungeons](/mini-dungeons/)**) live under the bottom **DFF** tab in the Enhanced Settings menu (while **Blood Magic** is toggled separately as an external mod under **Main Menu → Mods** with its own Mini-MCM **⚙ Settings**), many DFF features and granular toggles are placed directly in their natural vanilla/DFO categories or the Profile / Look selector.

---

## Graphics

### Graphics › Lighting & brightness

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Colored ambient occlusion** | `feat:colored-ao` (`coloredAo`) | `On` | Multi-bounce colored ambient occlusion keeping corners rich in color and softening darkening on sunlit surfaces and glowing windows. |
| **Enhanced character lighting** | `feat:character-shading` (`characterShading`) | `On` | Adds sky/ground trilight ambient, subtle rim lighting, and armor specular highlights to 3D characters and first-person weapons. |
| **Player light shadows** | `feat:player-light-shadows` (`playerLightShadows`) | `Medium (256)` | 3-tier selector (`Off` \| `Medium (256)` \| `High (512)`). Dynamic shadows cast from your torch, lantern, and Light spell. |
| **Surface micro-detail** | `feat:surface-detail` (`surfaceDetail`) | `On` | Procedural near-camera micro-bump, roughness/cavity, dry sun Fresnel, and winter snow sparkle. |
| **AgX filmic grading** | `feat:filmic-grading` (`filmicGrading`) | `On` | Uses AgX filmic tonemapping for natural fire/magic roll-off and subtle shadow/highlight split-toning. |
| **Dual-Kawase bloom** | `feat:dual-kawase-bloom` (`dualKawaseBloom`) | `On` | Multi-scale bloom pyramid with a tight core and wide soft halo around torches, windows, and spells. |
| **Sun contact shadows** | `feat:sun-contact-shadows` (`sunContactShadows`) | `Off` | Adds crisp short-range screen-space contact shadows under feet, stairs, trim, and props in sunlight. |

### Graphics › Sky, water & weather

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Atmospheric fog** | `feat:atmospheric-fog` (`atmosphericFog`) | `Full` | 3-tier selector (`Full` \| `Sun glow only` \| `Off`). Warm sun glow in distant haze and gentle mist in low valleys and near water. |
| **Water caustics** | `feat:water-caustics` (`waterCaustics`) | `On` | Projects shimmering sunlight patterns onto shallow riverbeds, ponds, and underwater terrain. |

### Graphics › Plants, wind & wildlife

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Foliage backlighting** | `feat:foliage-backlight` (`foliageBacklight`) | `On` | Lets sunlight shine softly through grass blades and tree foliage when looking toward the sun. |

### Graphics › Post effects

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **FXAA edge smoothing** | `feat:fxaa` (`fxaa`) | `Off` | Smooths jagged silhouettes and thin geometry edges on the Enhanced lane (automatically bypassed in Retro Mode). |
| **FidelityFX CAS sharpening** | `feat:cas-sharpening` (`casSharpening`) | `Off` | Contrast-adaptive sharpening at native resolution and when using Render Scale below `100%` (automatically bypassed in Retro Mode). |

---

## Gameplay › Character & survival

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Firmament (Offline)** | `port:offlineFirmament` (`offlineFirmament`) | `On` | Enables the Firmament constellation passive tree and Renown leveling offline. |
| **Professions & Gathering (Offline)** | `port:offlineProfessions` (`offlineProfessions`) | `On` | Enables offline gathering nodes (mining, herbs, logging, hunting, fishing) and crafting professions. |
| **Starfall (Offline)** | `port:offlineStarfall` (`offlineStarfall`) | `Normal` | 4-tier selector (`Off` \| `Rare` \| `Normal` \| `Frequent`). Controls offline fallen star encounters, coven defenses, and Morwen's questline. |
| **Climates & Calories** | `feat:mod-climates-calories` (`survival`, `survivalTempHud`, `survivalNoWildRoughRest`) | `Veteran` (`Temp HUD: On`, `No wild sleep: Off`) | 6-tier selector (`Off` \| `Boons` \| `Casual` \| `Standard` \| `Veteran` \| `Hard`) with sub-toggles for HUD temperature plate and disallowing wilderness rough sleep without a tent or lit campfire. |
| **Online-Style Respawn** | `feat:offline-respawn` (`offlineRespawn`) | `On` | On death, wakes you at the nearest safe location with `50%` HP, `-10%` carried gold, and `+4–24` hours passed instead of ending the game. |
| **Revenants** | `feat:revenant-mode` (`revenantMode`) | `Per save` | 3-tier selector (`Per save` \| `Across saves` \| `Off`). Choose whether fallen elites and champions that slay or escape you are kept per save, mirrored across saves for that character, or turned off. |

---

## Combat › Enemies

See [Combat Balance & Difficulty](/balance/) for full formulas, preset tables, and regional tier breakdowns.

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Difficulty Preset** | `preset:difficulty` | `Balanced DFF` | One-click selector (`Classic DFU` \| `Balanced DFF` \| `Veteran` \| `Hardcore` \| `Custom`) coordinating all 7 combat balance rows. |
| **Combat Lethality** | `feat:combat-lethality` (`combatLethality`) | `Classic (1.0x)` | 5-tier selector (`Easy` 0.5x dmg / 0.5x HP \| `Classic` \| `Sharp` 1.25x dmg / 1.05x HP \| `Lethal` 1.45x / 1.10x \| `Brutal` 1.75x / 1.20x) for newly spawned foes. |
| **Regional Risk Zones** | `feat:regional-risk-zones` (`regionalRiskZones`) | `Standard` | 3-tier selector (`Off (Uniform)` \| `Standard` \| `Harsh`) scaling enemy HP/damage, elite odds, and level floors across 4 region tiers (`I Heartland` to `IV Perilous`). |
| **Hero Threat Scaling** | `feat:hero-threat-scaling` (`heroThreatMode`) | `Early (Lv.5+)` | 3-tier selector (`Off (Vanilla)` \| `Classic (Lv.10+)` \| `Early (Lv.5+)`) scaling foes against high-level/Renown heroes. |
| **Tactical Stagger & Tells** | `feat:tactical-stagger` (`tacticalStagger`) | `Tactical (Lv.5+, Hard)` | 2-tier selector (`Classic (Lv.10+, Soft)` \| `Tactical (Lv.5+, Hard)`) enabling Lv.5+ telegraphed blows, hard player stagger interrupts, and iron knockdowns. |
| **Tactical Enemy Packs** | `feat:tactical-packs` (`tacticalPacks`) | `On` | Composes camps, forts, checkpoints, Nemesis squads, and skirmishes with mixed tanks, archers, casters, and commanders. |
| **Reflexes** | `port:reflexes` (`playerEntity.reflexes`) | `Average (2)` | 5-tier selector (`Very High` `0` to `Very Low` `4`). Adjusts enemy attack speed, telegraphed wind-up (`0.88x`–`1.12x`), cooldown (`0.84x`–`1.16x`), and skill advancement rate mid-playthrough. |
| **Morrowind Bestiary** | `feat:dff-mw-bestiary` (`dffMwBestiary`) | `On` | Adds 29 classic Elder Scrolls creatures across dungeons, Tamriel biomes, mini-dungeons, and world events with tinted 2D sprites and native 3D models. |
| **Bestiary Mode** | `feat:dff-bestiary-mode` (`dffBestiaryMode`) | `Knowledge` | 2-tier selector (`Knowledge` \| `Full Data`). Reveals creature stats, resistances, and spells progressively via field study, or shows every dossier immediately. |
| **Bestiary Mastery Bonus** | `feat:dff-bestiary-mastery-bonus` (`dffBestiaryMasteryBonus`) | `On` | Grants `+5%` damage and `+5%` pacification chance against species studied to Tier 4 Mastery through combat or pacification. |

---

## Combat › Rules & armour

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Active block & parry** | `feat:active-block` (`activeBlock`) | `On` | Hold `BlockParry` (`Mouse2`) to block melee blows with Fatigue across equipment-tiered shield pips, tap right before impact to **Parry** (stagger + **Riposte** counter window), or press Attack while blocking to **Shove**. |
| **Modern mouse combat** | `feat:modern-mouse-combat` (`modernMouseCombat`) | `Off` | Optional control scheme: `LMB` swings (and casts readied spells), `RMB` blocks & parries, `E` interacts. Independent of Combat feel presets. |
| **Real-time combat consumables** | `feat:tactical-consumables` (`tacticalConsumables`) | `Off` | In combat, potions, food, water, and bandages close the inventory and take `1.3s` to use in real time with lowered hands, `0.55x` on-foot speed, and locked attacks/blocks/spells. Special bottles, Elder Scrolls Relics, quest items, and out-of-combat usage stay instant. Independent of Difficulty presets. |
| **Tactical spellcasting** | `feat:tactical-spellcasting` (`tacticalSpellcasting`) | `Standard` | Player-only 4-mode casting pace selector (`Classic DFU` \| `Standard` \| `Tactical (Light)` \| `Tactical (Hard)`). Tactical modes require holding the cast button while a HUD progress bar fills, with cast time scaled by spell school, canonical governing attribute, base spell cost, and cast-speed bonuses, plus movement slowdown (`0.80x` / `0.60x`) and clean CC/block/UI interrupts. Enemies are unaffected. |

---

## Combat › Weapons in hand

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Smooth weapon animation** | `feat:smooth-weapon-anim` (`smoothWeaponAnim`, `smoothWeaponStrength`, `smoothWeaponStart`, `smoothWeaponBlur`, `smoothWeaponEdges`) | `On` (`Normal`, `Smooth start: On`, `Motion blur: Subtle`, `Extend edges: On`) | Smoothly slides 2D first-person weapons between swing frames while preserving classic hit timing. Sub-settings control interpolation strength (`Subtle` \| `Normal` \| `Full`), Soft Start, Motion Blur (`Off` \| `Subtle` \| `Strong`), and dynamic screen-edge extension. |

---

## Combat › With Morrowind data

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Player Character (First Person)** | `feat:mw-player-fp` (`mwPlayerFp`) | `2D` | 2-tier selector (`2D` \| `3D`). Switches between classic 2D sprites and 3D Morrowind arms/weapons in 1st person (falls back to `2D` without Morrowind data). |
| **Player Character (Third Person)** | `feat:mw-player-tp` (`mwPlayerTp`) | `2D` | 2-tier selector (`2D` \| `3D`). Switches between your Profile 2D look and 3D Morrowind body in 3rd person (falls back to your 2D look without Morrowind data). |
| **Inventory Player Figure** | `feat:mw-inventory-body` (`mwInventoryBody`) | `Follow Third Person` | 3-tier selector (`Follow Third Person` \| `Always 3D` \| `Always Paperdoll`). Independently controls the inventory paperdoll vs. 3D model. |
| **Morrowind Item Icons** | `feat:mw-item-icons` (`mwItemIcons`) | `Off` | 4-tier selector (`Off` \| `3D Gear` \| `3D All` \| `2D Painted`). Renders inventory and quickslot items as classic sprites, 3D Morrowind gear meshes, 3D meshes for all mapped items, or Morrowind's painted 2D icons. |
| **Morrowind Artifact Models** | `feat:mw-artifact-models` (`mwArtifactModels`) | `On` | Uses unique Morrowind 3D models and icons for 44 iconic Elder Scrolls artifacts in hands, on body, in inventory, and on wall mounts. |
| **Morrowind 3D Props** | `feat:mw-props-3d` (`mwProps3d`) | `Near (32)` | 3-tier selector (`Off` \| `Near (32)` \| `Full (64)`). Renders nearby barrels, sacks, baskets, urns, lanterns, and skulls as static 3D meshes without altering collisions or loot. |
| **Morrowind Library** | `feat:mw-books` (`mwBooks`) | `All Tamriel` | 3-tier selector (`Off` \| `Morrowind Only` \| `All Tamriel`). Adds 300+ illustrated Morrowind lore & skill books to bookstores, bookshelves, and loot. |
| **Morrowind Regional Gear Sets** | `feat:mw-gear-sets` (`mwGearSets`) | `Regional` | 3-tier selector (`Off` \| `Regional` \| `All Tamriel`). Adds 16 regional Morrowind, Imperial, and Nordic armor styles and 6 weapon families to shops, guards, NPCs, and enemies. |
| **Morrowind Spell Bolt Lights** | `feat:mw-spell-lights` (`mwSpellLights`) | `On` | Flying spell bolts cast colored dynamic light onto nearby walls and floors (up to 4 nearest bolts). |
| **Morrowind Foes** | `feat:mw-foe-bodies` (`mwFoeBodies`) | `Off` | 3-tier selector (`Off` \| `Near` [up to 24] \| `All` [up to 48]). Enables Morrowind 3D bodies for monsters/hostiles independently of peaceful townsfolk (`mw-npc-bodies`). |

---

## Combat › Seeing & bleeding

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Combat feel preset** | `preset:combat-feel` | `Vermintide` | One-click selector (`Classic DFU` \| `Subtle` \| `Vermintide` \| `Custom`) coordinating all 12 combat feel, audio, blood, hitstop, indicator, and active-block rows (leaves `Modern mouse combat` untouched). |
| **Impact recoil & camera shake** | `feat:combat-feel` (`combatFeel`) | `Modern` | 3-tier selector (`Off` \| `Subtle` \| `Modern`). Directional camera and weapon impact springs, swing roll, FOV punch, and hit shake on melee blows. |
| **Melee sparks & crit flash** | `feat:combat-sparks` (`combatSparks`) | `On` | Steel, armor-clang, parry-burst, and wall sparks plus white-gold enemy flash on criticals, backstabs, and kills. |
| **Combat hitmarker** | `feat:combat-hitmarker` (`combatHitmarker`) | `On` | Crosshair hit ticks colored by outcome (`white` hit, `gold` crit, `red` kill, `grey` armor). |
| **Impact audio layers** | `feat:combat-audio` (`combatAudio`) | `On` | Layered metallic clangs, heavy thumps, critical chimes, and kill audio cues on melee strikes. |
| **Hitstop & micro slow-mo** | `feat:combat-hitstop` (`combatHitstop`) | `Full` | 3-tier selector (`Off` \| `Hitstop only` \| `Full`). Brief impact freeze on heavy/crit/cleave/kill blows plus rare short slow-motion on finishing/elite kills & backstabs (camera look stays at full speed). |
| **Directional damage arcs** | `feat:combat-damage-arcs` (`combatDamageArcs`) | `On` | Brief crimson edge arcs indicating which direction an enemy struck you from. |
| **Rear attack audio warning** | `feat:combat-backstab-whoosh` (`combatBackstabWhoosh`) | `On` | Sharp 3D whoosh sound warning when an enemy swings at you from outside your field of view. |
| **Directional camera blood** | `feat:combat-blood-lens` (`combatBloodLens`) | `Vermintide` | 3-tier selector (`Off` \| `Subtle` \| `Vermintide`). Directional enemy blood droplets on outer screen edges from close-range melee hits and kills (never blocks crosshair, skips bloodless foes). |
| **Low-HP crimson edge pulse** | `feat:combat-lowhp-pulse` (`combatLowHpPulse`) | `On` | Subtle pulsing crimson vignette around outer screen edges when Health drops below `28%`. |
| **Killstreak callouts** | `feat:combat-killstreak` (`combatKillstreak`) | `On` | Escalating kill chime pitch and `Double Kill` / `Triple Kill` / `Rampage!` callouts for rapid melee kills. |
| **Classic enemy attack indicator** | `feat:combat-parry-glint` (`combatParryGlint`) | `Off` | 3-tier selector (`Off` \| `Outline` \| `Overhead dot`). Marks ordinary melee wind-ups aimed at you while leaving Enhanced AI special telegraphs untouched. |

---

## World › Towns & people

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Player Housing (Offline)** | `port:offlineHousing` (`offlineHousing`) | `On` | Enables buying/selling DFO-style houses at the front door with chest storage, decor, and exterior customization; `Off` restores classic DFU bank housing. |
| **Unified Bank** | `port:unifiedBank` (`unifiedBank`) | `On` | Unifies bank accounts across all 71 regions into a single global Empire bank account (syncs live if toggled mid-game). |
| **24/7 City Infrastructure** | `port:city247` (`city247`) | `On` | Keeps city gates, shops, guild halls, banks, and libraries open 24/7. |

---

## Interface › HUD

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Status bars display** | `port:hudVitalsMode` (`hudVitalsMode`) | `Percentage` | 3-tier selector (`Percentage` \| `Current / Max` \| `Combo`) for Health, Magicka, and Fatigue on the enhanced HUD. |
| **HUD Clock** | `feat:dff-hud-clock` (`dffHudClock`) | `On` | Shows a compact in-game time readout with a day/night icon on the HUD, full Tamriel date tooltip on free-cursor hover, and drag repositioning in HUD Layout (`Alt+U`). |
| **Enemy Effect Icons** | `feat:dff-foe-effect-icons` (`dffFoeEffectIcons`) | `On` | Shows active spell, bleed, poison, stagger, and boss status icons with hover tooltips beneath the target enemy health bar. |
| **Hotbar bars** | `feat:dff-hotbar-bars` (`hotbarBars`) | `2 bars` | 4-tier selector (`1 bar` \| `2 bars` \| `3 bars` \| `4 bars`). Controls how many 10-slot hotbars are available (switch with `CapsLock` or `-` / `=`). |
| **Multi-hotbar layout** | `feat:dff-hotbar-layout` (`hotbarLayout`) | `2 rows stacked` | 2-tier selector (`2 rows stacked` \| `1 row (paged)`). Shows two hotbars stacked above vitals or one active bar with page tabs. |
| **Second hotbar modifier** | `feat:dff-hotbar-chord` (`hotbarChord`) | `Alt + 1..0` | 2-tier selector (`Alt + 1..0` \| `Shift + 1..0`). Modifier held with `1..0` to trigger the second hotbar directly without switching bars. |
| **Renown bar** | `port:showRenownBar` (`showRenownBar`) | `Off` | Shows or hides the Renown level and progress bar beneath the HUD vitals. |

---

## Audio › With Morrowind audio

| Setting | Key / Pref | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Morrowind Music** | `feat:mw-music` (`mwMusic`) | `Everywhere` | 3-tier selector (`Off` \| `Morrowind` \| `Everywhere`). Streams the Morrowind soundtrack for exploration, combat, and special moments. |
| **Morrowind Creature Sounds** | `feat:mw-creature-sounds` (`mwCreatureSounds`) | `On` | Replaces matching monster roars, growls, and attack sounds with Morrowind creature audio. |
| **Morrowind Spell & UI SFX** | `feat:mw-sfx` (`mwSfx`) | `On` | Replaces spell casts, impacts, book, gold, door, and item sounds with Morrowind sound effects. |
| **Morrowind NPC & Combat Voices** | `feat:mw-voices` (`mwVoices`) | `On` | Replaces enemy combat cries and adds racial NPC greetings and Ordinator voices. |

---

## Profile / Look Window (`skinCard.js`)

| Setting | Key / Mod Setting | Default | Effect |
| :--- | :--- | :---: | :--- |
| **Look → Paperdoll** | `eye-of-the-beholder` → `Graphics.Paperdoll` | `Off` | Added alongside `Skins` and `Layered Gearing (WIP)` in the top-right Profile / Look card. Draws the player on foot in 3rd person as a static cropped 2D character-sheet paperdoll when Third Person is `2D` (or falling back without Morrowind data). |

---

## Notable Default Changes to Existing Settings

* **Graphics & Performance Defaults:** `grass: 0.5` (`50%`), `cloudQuality: 'lo'` (`Low`), and `livingQuarantine: 2` (`Mid`), while keeping `renderScale: 100%`, `steadyShadows`, `surfaceDetail`, and `dualKawaseBloom` enabled by default.
* **UI & Intro:** `shopHidden: true` (online shop hidden), `plusTheme: 'iron'`, `textFont: 'sans'`, `skipStartVideo: true`.
* **Survival:** `survival: 'veteran'` is the default Climates & Calories tier (stern survival with Survival Boons, soft rust, and non-fatal cold/thirst HP harm).
* **Decorator:** `0.25m` grid snapping starts ON by default in both interiors and exterior yards.
* **Travel Options:** `FirstPersonTravel: true` and `FirstPersonTravelFollowsRoads: true`.
* **Removed:** `feat:event-board` was removed from `Interface › Messages & prompts`.
