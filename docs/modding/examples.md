# Example Mods Walkthrough

Daggerfall Forever ships with **14 bundled mods** in `mods/examples/` (automatically seeded into `<userData>/Mods/` in the packaged desktop app, and auto-updated on client updates unless locally modified). Together they demonstrate JSON overrides, custom content (`items`, `spells`, `legendaries`), custom skills and Spellmaker magic schools, live modifiers, HUD status chips, Mini-MCM settings, and 26-language localization.

---

## 1. `steel-and-sinew` (JSON Combat Override)
* **Files:** `manifest.json`, `combat.json`
* **What it does:** Adjusts armor-weight fatigue drain so heavy armor is more exhausting while light armor is more agile.
* **How it works:** Declares `"data": { "combat": "combat.json" }` with no `plugin.js`. `modDataSync.js` merges its multipliers (`heavyArmorFatigueMultiplier: 1.25`, `mediumArmorFatigueMultiplier: 1.05`, `lightArmorFatigueMultiplier: 0.85`) into the combat fatigue pipeline.

---

## 2. `apothecary-elixirs` (JSON Potion Recipes & Custom Ingredients)
* **Files:** `manifest.json`, `potions.json`, `ingredients.json`
* **What it does:** Adds two new brewable potions (**Pure Vigor Elixir**, price `95`, magnitude `40–80`; **Frostward Cordial**, price `85`, `100%` base chance) plus three custom tinted alchemy ingredients stocked by Alchemists: **Moonshadow Blossom** (`#9301`), **Embercap Shroom** (`#9302`), and **Frostglass Salt** (`#9303`).
* **How it works:** Declares `"data": { "potions": "potions.json", "ingredients": "ingredients.json" }`. On sync, `overridePotionRecipes` registers the recipes and `modDataSync.js` registers the ingredients with runtime `iconTint` textures for Effect-Based Alchemy.

---

## 3. `desert-frost` (Environmental Hazard + MCM)
* **Files:** `manifest.json`, `plugin.js`
* **What it does:** Exposes outdoor adventurers in desert or mountain biomes at night to freezing winds that drain fatigue unless protected by frost resistance.
* **How it works:** Subscribes to `worldTick`, checks `api.world.isNight()`, `!api.world.isInterior()`, and `api.world.getCurrentBiome()`, and reads `frostFatigueDrain` and `enableAlerts` from `api.settings`.

---

## 4. `blood-tithe` (Unlockable Feat + MCM)
* **Files:** `manifest.json`, `plugin.js`
* **What it does:** Tracks melee kills; after reaching the kill milestone (default `5`), unlocks the **Blood-Tithe** perk, siphoning HP and Stamina on every subsequent kill.
* **How it works:** Uses `api.perks.register` / `unlock`, `combat:enemyKill`, `api.storage`, and configurable `healOnKill`, `fatigueOnKill`, and `milestoneKills` in `manifest.json → settings`.

---

## 5. `heroic-feats` (Condition-Checked Milestone Perks)
* **Files:** `manifest.json`, `plugin.js`
* **What it does:** Introduces 5 milestone feats (**Blade Mastery**, **Arcane Reservoir**, **Shadow Step**, **Iron Constitution**, **Treasure Hunter**) evaluated dynamically via `check: (entity) => boolean` predicates against player skills and level.

---

## 6. `duelists-flow` (Combo System + HUD Chip + MCM + 26 Locales)
* **Files:** `manifest.json`, `locales.json`, `plugin.js`
* **What it does:** Adds a rhythmic combat combo system. Consecutive landed hits build flow:
  * **x1+:** Displays a live **Duelist's Flow** HUD chip with remaining combo timer.
  * **x3 (Flow State):** `+12 FP`.
  * **x5 (Deadly Precision):** `+5 HP`, `+25 FP`.
  * **x7+ (odd streaks, Master Duelist):** `+10 HP`, `+35 FP`.
  * **x10 (Duelist's Trance):** Permanently unlocks **Duelist's Trance** (`+5%` hit chance, halved miss penalty) and keeps a passive `+5%` HUD chip active even after the combo decays.
* **Console & MCM:** Includes `flow_set <0..12>`, `flow_status`, 26-language `locales.json`, and MCM settings (`decaySeconds`, `tranceThreshold`, `showChip`).

---

## 7. `items-quality` (Quality Tiers + Material Rebalance)
* **Files:** `manifest.json`, `quality.json`, `materials.json`, `plugin.js`
* **What it does:** Adds 5 craftsmanship quality tiers (**Crude**, **Standard**, **Fine**, **Superior**, **Masterwork**) to weapons and armor alongside flattened material scaling.

---

## 8. `weapons-reforged` (Material JSON + On-Hit Script Effects)
* **Files:** `manifest.json`, `materials.json`, `plugin.js`
* **What it does:** Gives **Adamantium** (armor sunder), **Ebony** (fatigue siphon), and **Daedric** (cursed swing penalties) distinct combat identities on top of material stat rebalancing.

---

## 9. `arcane-overload` (Spellcasting Modifiers + HUD Chip + MCM)
* **Files:** `manifest.json`, `locales.json`, `plugin.js`
* **What it does:** Each spell cast builds **Arcane Overload** stacks (up to `maxStacks`, default `4`), increasing spell power and cast speed at higher magicka cost until max stacks make the next spell **FREE** (0 Magicka) before discharging.
* **How it works:** Combines `api.modifiers.castSpeed`, `spellPower`, `spellCost`, and `spellFreeCast` with `playerCast`, `secondTick` decay, a live HUD chip (`FREE` blinking state), 26-language `locales.json`, MCM settings (`maxStacks`, `powerPerStack`, `showChip`), and `overload_set` / `overload_status` console commands.

---

## 10. `stealth-auto-steal` (Interaction Mode Hook + MCM)
* **Files:** `manifest.json`, `locales.json`, `plugin.js`
* **What it does:** Automatically switches the interaction mode to `steal` when crouching or sneaking, displays an **Auto-Steal** HUD chip, and restores the previous mode when standing up—while respecting manual `F1–F4` player overrides.
* **How it works:** Uses `player:crouchChanged`, `player:sneakChanged`, `player:interactionModeChanged`, `api.player.setInteractionMode`, MCM toggles (`enabledOnCrouch`, `restoreMode`, `showChip`), and `autosteal_status`.

---

## 11. `wayfarers-kit` (Full Content Mod: Items, Spells, Legendaries + MCM)
* **Files:** `manifest.json`, `items.json`, `spells.json`, `legendaries.json`, `locales.json`, `plugin.js`
* **What it does:** End-to-end showcase of Stage 3 content APIs:
  * **Wayfarer's Tonic** (`items.json` template `9101`): Usable inventory item (`api.items.onUse`) that consumes 1 charge (`ctx.consume()`), heals HP & Fatigue, grants `+15%` swing pace via `api.modifiers.swingPace`, and displays a timed HUD chip.
  * **Wayfarer's Stride** (`spells.json` spell `9101`): Custom spell (Heal Fatigue + Fortify Speed) merged into `SPELLS.STD` and granted via `api.spells.grant`.
  * **Wayfarer's Signet** (`legendaries.json` `wayfarers-signet`): Custom legendary ring with affixes, lore, and *Endless Road* haste power.
* **Console & MCM:** Includes `wayfarer_give`, `wayfarer_status`, 26-language `locales.json`, and MCM settings (`tonicFatigue`, `tonicHeal`, `buffDuration`, `showChip`).

---

## 12. `magicka-regeneration` (Community Mod by Osmicnosap — Disabled by Default)
* **Files:** `manifest.json`, `locales.json`, `plugin.js`
* **Author:** **Osmicnosap** (upgraded for DFF Mod API v2; ships disabled by default so players can opt in from the Mods menu).
* **What it does:** Adds passive Magicka regeneration scaled exponentially by effective Willpower (`(1.019^Willpower - 1) * multiplier` MP/sec) and displays a live **Magicka Regen** HUD status chip when below full Magicka.
* **Console & MCM:** Includes `mregen_status`, `mregen_drain`, 26-language `locales.json`, and MCM settings (`multiplier` `0.25–3.0`, `showChip`).

---

## 13. `stamina-regeneration` (Community Mod by Osmicnosap — Disabled by Default)
* **Files:** `manifest.json`, `locales.json`, `plugin.js`
* **Author:** **Osmicnosap** (upgraded for DFF Mod API v2; ships disabled by default so players can opt in from the Mods menu).
* **What it does:** Adds continuous passive Fatigue regeneration (`regenPerSecond` FP/sec), with an option to pause regeneration while running, plus a live **Stamina Regen** HUD status chip.
* **Console & MCM:** Includes `sregen_status`, `sregen_drain`, 26-language `locales.json`, and MCM settings (`regenPerSecond` `0.5–10`, `pauseWhileRunning`, `showChip`).

---

## 14. `blood-magic` (Custom Skill & Magic School Showcase — Disabled by Default)
* **Files:** `manifest.json`, `locales.json`, `spells.json`, `plugin.js`
* **What it does:** Implements the complete **Blood Magic (Hemomancy)** school (`blood-magic:hemomancy`) as a 100% external mod with zero engine hardcodes — adding an Endurance-governed skill, 6 Spellmaker/runtime effects, 8 vendor spells (`9201`–`9208`), Health-funded blood casting, bleed/siphon/low-HP synergies, 4 Mini-MCM settings, and EN/RU locales.
* **How it works (Architecture Breakdown):**
  * **`api.skills.register`:** Registers `blood-magic:hemomancy` (`category: 'magic'`, `primaryAttribute: 'end'`, `chargen: true`, `trainers` & `guildRankSkills: ['MagesGuild', 'DarkBrotherhood']`, `enchantable: true`, `lootPool: true`).
  * **`api.spells.registerEffect`:** Registers 6 namespaced effects (`blood-magic:hemorrhage`, `crimson_siphon`, `blood_boil`, `sanguine_pact`, `coagulate`, `blood_ritual`) with custom `cost` formulas, `targetMode`, `tags` (`bleed`, `siphon`, `burst`, `shield`, `pact`, `ritual`), `isShieldPool`, `endable`, `statusTip`, and `onApply` / `onTick` hooks.
  * **`spells.json`:** Declares 8 spells referencing `"type": -1, "subType": -1, "key": "blood-magic:<slug>"`, `customSchool: "blood-magic:hemomancy"`, and `castMeta` (`hpOnly`, `baseHp`, `hpShare`), including **Sanguine Chain** (`rangeType: 5` Chain form) and **Exsanguinate** (hybrid custom bleed + vanilla Drain Endurance/Strength).
  * **`api.modifiers.castPayment` + `spellPower` + `spellPierce`:** Replaces or splits SP costs into Health (with a non-lethal `>= 1 HP` guard and up to `45%` skill discount), and lets **Sanguine Pact** fund Magicka shortfalls for *any* spell with HP.
  * **`api.effects.*` & `api.entities.classify`:** Powers `+40%` execute `<50%` HP, `+60%` primed finishers (`api.effects.hasTag(target, 'bleed')`), non-living damage scaling (`!cls.isLiving`), and `api.effects.cure(target, 'bleed')`.
  * **Console & MCM:** Registers `bloodspells` and `bloodstatus`, and reads `hpCostScale`, `nonLivingMult`, `pactHpRatio`, and `grantStarterSpell` from `manifest.json → settings`.
* **Full Spell & Effect Tables:** See [Custom Skills & Magic Schools → Blood Magic](/custom-skills/#_5-blood-magic-hemomancy-blood-magic-hemomancy).
