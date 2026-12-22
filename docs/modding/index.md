# Modding System Overview

Daggerfall Forever (DFF) includes a **native JavaScript & JSON modding system (Mod API v2.3)** designed for speed, safety, and zero setup overhead. Unlike legacy Unity-based `.dfmod` C# assemblies, native DFF mods require **no compiler**, **no Unity SDK**, and **no binary patching**.

---

## What Native DFF Mods Can Do

Native mods live in `<userData>/Mods/<modId>/` in the packaged desktop app (or `mods/` in source checkouts) and are built from plain JSON files and standard ES JavaScript (`plugin.js`). On desktop launch, the **14 bundled mods** are automatically seeded into `<userData>/Mods/` and unmodified bundled mods are automatically updated when the client updates (preserving any local user edits and third-party mods):

* **Data-Driven JSON Overrides & Content (`data` in `manifest.json`):**
  * `combat` (`combat.json`) - Tune armor-class fatigue multipliers (`heavyArmorFatigueMultiplier`, `mediumArmorFatigueMultiplier`, `lightArmorFatigueMultiplier`).
  * `potions` (`potions.json`) - Add or override alchemy potion recipes (ingredients, effect IDs, price, texture record, magnitude/chance settings).
  * `ingredients` (`ingredients.json`) - Register custom alchemy ingredients (`index >= 9000`) with 4 discoverable effects, shop stocking (`shops`, `stockCount`), `powerMult`, and runtime `iconTint` texture derivation.
  * `alchemyEffects` (`alchemyEffects.json`) - Define custom alchemy effects for effect-based mixing.
  * `materials` (`materials.json`) - Customize weapon/armor material scaling (`Iron` through `Daedric`: damage, swing speed, undead/werecreature multipliers, strength requirements).
  * `quality` (`quality.json`) - Define craftsmanship quality tiers (e.g., `crude` to `masterwork`) with damage, armor, condition, price, and spawn weight modifiers.
  * `items` (`items.json`) - Register new custom item templates (`index >= 9000`) with localized names, Info lore, weight, price, and icons.
  * `spells` (`spells.json`) - Add or patch standard spells in `SPELLS.STD` with localized names, custom schools (`customSchool`), `castMeta`, and classic or namespaced string effect records (`"modId:slug"`).
  * `legendaries` (`legendaries.json`) - Register new legendary items with affixes, enchantments, lore, and legendary powers.
  * `animations` (`animations.json`) - Register `.kf` animation sources and group overrides (`thirdPerson`, `firstPerson`, or `both`) without writing JavaScript.
  * `audio` (`audio.json`) - Override classic `DAGGER.SND` clips (one-shots and loops, with randomized variants and priority) without writing JavaScript.
  * `music` (`music.json`) - Override classic song names (`GDAY___D`, etc.) or streaming music categories (`explore`, `battle`, `dungeon`, `tavern`, `interior`, `title`, `death`, `triumph`) with zero-RAM `<audio>` streaming.
  * `textures` (`textures.json`) - Auto-scan DFU-named `.png`/`.webp` directories or declare explicit texture overrides and custom stand-in icon archives (`archive >= 40000`).
  * `models` (`models.json`) - Replace flat billboards with static `.nif` 3D props (works with or without Morrowind data) and register non-destructive ARCH3D model aliases.
* **Scripted Plugins (`entry: "plugin.js"`):**
  * Subscribe to gameplay events (`worldTick`, `secondTick`, `magicRound`, `combatAttackResolved`, `combat:enemyKill`, `playerCast`, `spellLanded`, `playerKill`, `playerStruck`, `itemTaken`, `player:crouchChanged`, `player:sneakChanged`, `player:interactionModeChanged`, `dialogue:npcSpoke`, `dialogue:closed`, `music:trackChanged`, `perk:unlocked`, `mod:*`, etc.) via `api.events` and emit mod-namespaced `mod:*` events.
  * **Inter-Mod Framework Core (`api.mods`):** Declare `dependencies` / `optionalDependencies` (deterministic Kahn topological sort with version checks, cycle isolation, and cascading failure guards), share read-only asset folders via opt-in `manifest.sharedAssets`, and expose/consume mod services via `registerService` / `getService`.
  * Register live gameplay **Modifiers** (`castSpeed`, `spellPower`, `spellCost`, `spellFreeCast`, `spellPierce`, `castPayment`, `swingPace`, `weaponBlow`, `blowTaken`, `absorption`, `entityFold`, `enemyLoot`, `tabledLoot`, `containerLoot`, `preventRest`) via `api.modifiers`.
  * Register full **Custom Skills & Magic Schools** (`api.skills.register`) integrated with Chargen, Master Skills (`100–200`), Guild Trainers & Ranks, Enchanting, and Loot affixes, plus **Custom Spellmaker & Runtime Effects** (`api.spells.registerEffect`), programmatic vendor spells (`api.spells.registerOffered`), tag-based effect queries/curing (`api.effects`), and target classification (`api.entities.classify`).
  * Read and modify player vitals, stats, skills, gold, inventory, and interaction modes (`steal`, `grab`, `info`, `talk`) via `api.player`.
  * Query world state (time, night/day, interior/exterior, biome, weather, season) via `api.world`.
  * Display HUD notifications, mid-screen banners, **live HUD Status Chips** with hover tooltips (`api.ui.setStatusChip`), **custom Mod Manager panels** inside **Main Menu / Pause → System → Mods** (`api.ui.registerPanel`), and 26-language translations (`api.ui.t`).
  * Register custom **Use handlers** (`api.items.onUse`), grant items/legendaries/spells (`api.items.give`, `api.spells.grant`), and read or list mod-local files (`api.files.read`, `api.files.readJson`, `api.files.readBytes`, `api.files.list`).
  * **Animation SDK (`api.animations`):** Parse `.kf` files (`parseKf`), register sources (`registerSource`), override native groups (`setOverride`), and play layered overlays (`full` / `upper` / `lower` via `playOverlay`) on the local player rig.
  * **Audio, Music, Textures & 3D Models (`api.audio`, `api.textures`, `api.models`):** Priority-chained `DAGGER.SND` clip/loop overrides with LRU-64 cache, reusable custom sounds (`registerSound`/`playCustom`/`play3dCustom`), `play3dBuffer` (HRTF), streaming category music overrides, DFU-named texture overrides with ground `TexArray` parity and stand-in icon archives (`>= 40000`), static `.nif` flat-to-3D props (works with or without Morrowind data), and non-destructive ARCH3D mesh/alias layers.
  * **Loopback Local Services (`api.net.fetchLocal`):** Connect from the desktop app strictly to `127.0.0.1` ports (`1024..65535`) explicitly declared in `manifest.json` (`localPorts`, badged in the Mod Manager).
  * Register and unlock **Dynamic Perks** via `api.perks` (enabled perk mods auto-load when opening **Main Menu → Mods** and appear in both the Mod Manager's **All Perks Added by Mods** summary and the in-game **Pause → Stats → Perks** / **Growth** screens).
  * Declare **Mini-MCM Settings** in `manifest.json` (`settings`) and react live via `api.settings.get` / `onChange` in both **Main Menu → Mods** and **Pause → System → Mods** (`⚙ Settings`).
  * Register custom **Console Commands** via `api.console.register`.
  * Persist mod-specific data safely per save via `api.storage` (`Safe-Save` isolation under `modData[modId]`).
* **Autonomous 26-Language Localization (`locales`):**
  * Bundle a `locales.json` alongside your mod covering any or all of DFF's 26 supported languages without touching engine CSV files.
* **Safe-Save, Diagnostics & Hot-Rescan:**
  * Runtime exceptions inside a mod (or missing/unreadable `entry` files) are caught, isolated, and shown as a red `Script error:` banner directly on that mod's card in the Mod Manager without crashing the game loop.
  * Removing or disabling a mod unregisters its skills, effects, modifiers, HUD chips, vendor spells, and active mod HUD effects on save load/cleanup while preserving dormant skill progress and spells cleanly.
  * Enable/disable mods, reorder load order, and click **Rescan** in **Main Menu → Mods** to reload JSON or `plugin.js` immediately without restarting. During gameplay, **Pause → System → Mods** keeps **⚙ Settings** (Mini-MCM) live while locking enable/disable, load-order, and **Rescan** controls read-only to protect active saves and effects.

---

## Can Native Mods Replace Textures and Sounds?

**Yes (as of Mod API v2.3) — native JS/JSON mods (`mods/`) can replace textures, `DAGGER.SND` clips, music tracks/categories, static `.nif` 3D props, and ARCH3D model meshes/aliases directly.**

* **Native Mods (`mods/`):** Use `data.audio`/`api.audio` (priority-chained clip/loop overrides, cached custom SFX, HRTF `play3dBuffer`, streaming music), `data.textures`/`api.textures` (DFU-named `.png`/`.webp` overrides, ground `TexArray` parity, custom stand-in icon archives `>= 40000`), and `data.models`/`api.models` (static `.nif` props and non-destructive ARCH3D meshes/aliases).
* **Replacement Packs (User-Attached Loose Packs & `.dfmod` Texture Bundles):** Remain fully supported and keep highest priority above native mods when **Replace Game Artwork** is enabled:
  * **Textures (Loose `.png` & Texture-Only `.dfmod` Bundles):** *Vanilla Enhanced - Base*, *Sands of the Alik'r*, and *Snowfall* ship enabled by default. Players can also attach loose DFU-named `.png` folders (`003_5-0.png`, etc.) or compatible `.dfmod` texture bundles (uncompressed/LZ4 UnityFS only — LZMA bundles are rejected). Only `Albedo`/`Mask` textures, terrain `TexArray`s, billboard/paperdoll XML metadata, paperdoll `.IMG`/`.CIF` art, talk portraits, and weapon `.CIF` frames are read; C# scripts, normal/height/emission maps, 3D meshes, HUD/menu packages, cinematics, and audio inside `.dfmod` bundles are ignored.
    * *Note on load order & large packs (e.g., DREAM):* `.dfmod` load order is alphabetical by filename (later wins). To use packs like *DREAM 90s* without built-in packs overriding them, manually switch off *Vanilla Enhanced - Base*, *Sands of the Alik'r*, and *Snowfall* in Replacement Packs, attach only the texture/sprite modules (not Music/Sound/Cinematics/HUD/Models), and keep **Texture detail** capped (256–512 px) to avoid browser memory limits.
  * **Music (Loose Packs):** Full support for loose DFU music packs (`song_*.ogg` or `GDAY___D.ogg`, plus `.mp3`, `.m4a`, `.flac`, `.wav`) replacing built-in `MIDI.BSA` tracks. `.dfmod` music bundles are not supported.
  * **Sounds (Limited Loose `.wav` Overrides):** Currently supports only two ambient clips from `StreamingAssets/Sound`: `AmbientCrickets.wav` and `AmbientDistantHowl.wav`. General SFX packs and `.dfmod` sound bundles are not supported.

---

## Next Steps

* **[How to Start Modding](/modding/getting-started)** - Folder structure, `manifest.json` (`settings`, `locales`, `data`), and full Sandbox API v2 reference.
* **[Example Mods](/modding/examples)** - Detailed walkthrough of all 14 bundled mods in `mods/examples/`.
