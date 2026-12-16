# How to Start Modding

Creating a native DFF mod requires only a text editor. In the packaged desktop app, mods live in `<userData>/Mods/<modId>/` (and the **14 bundled examples** are seeded there automatically on launch without overwriting existing folders); in source checkouts, they reside under `mods/` (for example, `mods/my-first-mod/`).

---

## 1. Folder Structure

A minimal mod contains a `manifest.json` and any combination of JSON data files, a `locales.json` translation dictionary, and a `plugin.js` script:

```text
mods/
└── my-first-mod/
    ├── manifest.json
    ├── locales.json     # optional 26-language dictionary
    ├── items.json       # optional custom item templates (index >= 9000)
    ├── combat.json      # optional combat multiplier overrides
    └── plugin.js        # optional scripted plugin
```

---

## 2. The Mod Manifest (`manifest.json`)

Every mod must declare a `manifest.json` at its root:

```json
{
  "id": "my-first-mod",
  "name": "My First Mod",
  "version": "1.0.0",
  "author": "YourName",
  "description": "Short summary shown in the Mod Manager.",
  "enabled": true,
  "locales": "locales.json",
  "data": {
    "combat": "combat.json",
    "items": "items.json"
  },
  "settings": [
    {
      "key": "bonusPct",
      "type": "number",
      "label": "Bonus %",
      "labelKey": "mfm.cfg.bonusPct",
      "min": 5,
      "max": 50,
      "step": 5,
      "default": 15
    },
    {
      "key": "showChip",
      "type": "boolean",
      "label": "Show HUD Status Chip",
      "default": true
    }
  ],
  "entry": "plugin.js"
}
```

| Field | Required | Description |
| :--- | :---: | :--- |
| `id` | Yes | Unique lowercase identifier (used for load order, `modData[id]` save storage, and settings keys). |
| `name` | Yes | Display name in the in-game Mod Manager. |
| `version` | No | Semantic version string (e.g. `"1.0.0"`). |
| `author` | No | Author name or handle. |
| `description` | No | Summary displayed in the Mod Manager. |
| `enabled` | No | Default enabled state (`true` or `false`). |
| `locales` | No | Relative path to an autonomous `locales.json` mapping language codes (`en`, `ru`, `de`, `ja`, etc.) to `{ key: text }`. |
| `data` | No | Map of data categories (`combat`, `potions`, `ingredients`, `alchemyEffects`, `materials`, `quality`, `items`, `spells`, `legendaries`, `animations`) to relative JSON paths. |
| `settings` | No | Array of Mini-MCM setting schemas (`boolean`, `number`, `select`) rendered under **⚙ Settings** in the Mod Manager. |
| `localPorts` | No | Array of desktop-only `127.0.0.1` ports (`1024..65535`) authorized for `api.net.fetchLocal`, badged in the Mod Manager. |
| `entry` | No | Relative path to the JS plugin entrypoint (e.g. `"plugin.js"`). |

### Data Categories (`manifest.json → data`)
* `combat` — `{ heavyArmorFatigueMultiplier, mediumArmorFatigueMultiplier, lightArmorFatigueMultiplier }`
* `potions` — Array of alchemy recipe definitions.
* `ingredients` — Array of custom alchemy ingredient definitions (`index >= 9000`, `effects` array of 4 effect keys, `shops`, `stockCount`, `powerMult`, and optional `iconTint` for runtime texture tinting).
* `alchemyEffects` — Array of custom alchemy effect definitions for effect-based mixing.
* `materials` — Material weapon/armor scaling overrides (`Iron`..`Daedric`).
* `quality` — Craftsmanship tiers (`crude`..`masterwork`).
* `items` — Array of custom item templates. **Custom `index` must be an integer `>= 9000`** (indices `< 9000` are reserved for vanilla and built-in DFF items and will be skipped). Supports `nameKey` and `loreKey`.
* `spells` — Array of `SpellRecords.json`-compatible spell definitions merged into `SPELLS.STD` and offered by spell vendors (`vendorGroups`, e.g. `["MagesGuild"]` or `["Temples"]`). Supports `nameKey`, `customSchool`, `castMeta`, `tags`, Chain targeting (`rangeType: 5`), and namespaced custom effects (`{ "type": -1, "subType": -1, "key": "modId:slug", ... }`). Spells registered via `data.spells` or `api.spells.registerOffered` are automatically tagged `modSpell: true`.
* `legendaries` — Array of legendary item records (`id`, `name`, `group`, `templates`, `affixes`, `enchantment?`, `power?`, `lore?`). Supports `nameKey`, `loreKey`, and `power.nameKey`/`briefKey`/`textKey`.
* `animations` — `.kf` animation sources and group overrides for `thirdPerson`, `firstPerson`, or `both` without JavaScript.

### Mini-MCM Settings Schema (`manifest.json → settings`)
Each entry in `settings` supports:
* `key` (string, required), `type` (`"boolean" | "number" | "select"`), `default`
* `label` / `labelKey`, `description` / `descriptionKey`
* For `number`: `min`, `max`, `step` (values are clamped and snapped automatically)
* For `select`: `options: [{ value, label, labelKey? }]`

---

## 3. Managing, Debugging & Testing In-Game

1. **Main Menu → Mods:** Enable or disable mods, adjust **load order** (later mods override earlier JSON keys), click **Rescan** after editing JSON or `plugin.js` on disk, inspect auto-loaded perks in **All Perks Added by Mods**, and tweak **⚙ Settings**.
2. **Pause → System → Mods (In-Game):** Tweak **⚙ Settings** (Mini-MCM) live mid-session and inspect active perks and diagnostics. Enabling, disabling, reordering, and **Rescan** are locked read-only during gameplay to protect active saves and effects.
3. **Runtime Error Diagnostics:** If `plugin.js` throws during load/execution or its `entry` file cannot be read, the error is isolated (the game continues running) and displayed as a red `Script error: ...` banner directly on that mod's card.

---

## 4. Scripted Plugin Entrypoint (`plugin.js`)

A scripted mod defines `init(api)` (`export default function init(api)`, `export default async function init(api)`, `export function init(api)`, or `function init(api)`). Named `export const` / `export function` helpers are also supported.

Optionally, `init(api)` can **return a `cleanup()` function** (or call `api.onCleanup(fn)`) to tear down custom listeners/timers when the mod is disabled or rescanned:

```javascript
export default function init(api) {
  api.events.on('combat:enemyKill', () => {
    api.player.restoreFatigue(10);
    api.ui.notify('Victory restores your stamina!');
  });

  return function cleanup() {
    // Optional custom teardown on disable/rescan
  };
}
```

---

## 5. Sandbox API v2 Reference (`api`)

### `api.events`
* `api.events.on(eventName, handler)` — Subscribe to engine events. Returns an unsubscribe function.
* `api.events.off(eventName, handler)` — Unsubscribe a handler.
* **Available events:**
  * Tick & time: `worldTick`, `secondTick`, `magicRound`
  * Combat: `combatAttackResolved`, `combat:enemyKill`, `weaponWallClank`, `playerCast`, `spellLanded`, `playerKill`, `playerStruck`
  * Inventory & movement: `itemTaken`, `player:crouchChanged`, `player:sneakChanged`, `player:interactionModeChanged`
  * Dialogue: `dialogue:npcSpoke` (`{ kind, question, answer, npcName, npcRace, npcGender, npcSeed, isStatic, regionIndex, timestamp }`), `dialogue:closed`
  * Skills & Perks: `skillRaised`, `perk:unlocked`

### `api.modifiers`
All registered modifiers are tracked per mod and **automatically removed** when the mod is disabled or unloaded:
* `api.modifiers.entityFold(name, fn)` — Fold stats/attributes onto an entity.
* `api.modifiers.weaponBlow(name, fn)` / `api.modifiers.blowTaken(name, fn)` — Adjust outgoing/incoming melee damage.
* `api.modifiers.swingPace(name, fn)` — Weapon swing speed multiplier (e.g. `1.15`).
* `api.modifiers.spellCost(name, fn)` / `api.modifiers.spellFreeCast(name, fn)` — Adjust spell magicka cost or grant free casts.
* `api.modifiers.castPayment(name, fn)` — Override or split spell casting costs across resources (`{ magicka, health, fatigue, label, denyText }`) before ready/cast; supports non-lethal HP guards and automatic refunds.
* `api.modifiers.spellPower(name, fn)` / `api.modifiers.spellPierce(name, fn)` / `api.modifiers.castSpeed(name, fn)` — Boost spell damage/magnitude, resistance pierce, and cast speed.
* `api.modifiers.absorption(name, fn)` — Spell absorption chance bonus.
* `api.modifiers.enemyLoot(name, fn)` / `api.modifiers.tabledLoot(name, fn)` / `api.modifiers.containerLoot(name, fn)` — Inject extra loot drops.
* `api.modifiers.preventRest(name, fn, message)` — Conditionally block resting with a custom message.

### `api.player`
* `api.player.getEntity()` — Active player entity reference.
* `api.player.getVitals()` — `{ health, maxHealth, fatigue, maxFatigue, rawFatigue, rawMaxFatigue, magicka, maxMagicka }`.
* `api.player.heal(amount)` / `api.player.damageHealth(amount)`
* `api.player.restoreFatigue(amount)` / `api.player.damageFatigue(amount)` (auto-scaled to engine fatigue multiplier and clamped to cap)
* `api.player.restoreMagicka(amount)` / `api.player.damageMagicka(amount)`
* `api.player.hasEffect(effectKey)` — Check active effects/resistances (e.g. `'resistFrost'`).
* `api.player.getStat(statName)` / `api.player.getSkill(skillId)` / `api.player.getEquipped()`
* `api.player.getGold()` / `api.player.addGold(amount)` / `api.player.giveItem(item)`
* `api.player.getInteractionMode()` / `api.player.setInteractionMode(mode, { notify? })` (`'steal'`, `'grab'`, `'info'`, `'talk'`)
* `api.player.isCrouching()` / `api.player.isSneaking()` / `api.player.isRunning()` / `api.player.getMovementState()`

### `api.world`
* `api.world.getGameMinutes()` / `api.world.isNight()` / `api.world.isInterior()`
* `api.world.getCurrentBiome()` / `api.world.getWeather()` / `api.world.isRaining()` / `api.world.isSnowing()` / `api.world.getSeason()`

### `api.ui`
* `api.ui.notify(text)` — Standard HUD popup message.
* `api.ui.showMidScreen(message, durationSeconds = 1.5)` — Prominent mid-screen banner.
* `api.ui.t(key, fallbackEn, vars)` — Translate a key across the 26-language text core (reads your mod's `locales.json` first).
* `api.ui.setStatusChip(chipId, { name, kind?, glyph?, foot?, blink?, meta?, lines?, tipFoot? })` — Render a live HUD status chip with hover tooltip. `kind`: `'buff' | 'debuff' | 'set' | 'warn' | 'danger'`.
* `api.ui.clearStatusChip(chipId)` — Remove a HUD status chip (also auto-cleared on mod unload).
* `api.ui.registerPanel({ id, label?, labelKey?, mount, unmount? })` — Register a custom panel inside **Main Menu / Pause → System → Mods** (disabled in online sessions, with guaranteed teardown on close/rerender/unload and error isolation).

### `api.audio`
* `api.audio.play(clipName, volume = 0.7)` — Play a built-in `SOUND` clip safely.
* `api.audio.playBuffer(bytes, { volume?, pitch?, channel?, interrupt? })` — Ephemerally decode and play audio bytes (e.g. WAV/TTS) without retaining buffers in memory; supports channel interruption and returns `{ ok, duration, stop }`.
* `api.audio.stopChannel(channel = 'default')` — Stop active ephemeral playback and cancel in-flight decodes on a mod-scoped channel.

### `api.console`
* `api.console.register(name, description, usage, fn)` — Register a console command (auto-unregistered on mod unload).

### `api.settings`
* `api.settings.get(key)` / `api.settings.set(key, value)` / `api.settings.getAll()`
* `api.settings.onChange(keyOrFn, maybeFn)` — Subscribe to live Mini-MCM changes (`onChange(fn)` or `onChange('myKey', fn)`).

### `api.skills` (Custom Skills Framework)
Skills registered via `api.skills.register` are owned by `modId` and automatically cleaned up on disable/unload while keeping `entity.customSkills` progress save-safe:
* `api.skills.register(def)` — Register a custom skill (`id`, `name`, `getName?`, `description?`, `category` `'magic' | 'weapon' | 'armor' | 'language' | 'misc'`, `primaryAttribute?`, `advancementMultiplier?`, `chargen?`, `trainers?`, `guildRankSkills?`, `enchantable?`, `lootPool?`, `startingValue?`).
* `api.skills.unregister(id)` / `getDef(id)` / `isActive(id)` / `getAll(opts?)`
* `api.skills.getValue(id)` / `getPermanentValue(id)` / `tally(id, amount = 1)`
* `api.skills.registerLanguage(id, fn)` — Register a custom enemy language resolver for pacification checks.
* `api.skills.registerEffectCost(effectKey, { skill, duration?, chance?, magnitude? })` — Bind a classic `"type,subType"` or custom effect key to a custom skill's cost scaling.

### `api.items` & `api.spells`
* `api.items.onUse(templateIndex, fn)` — Register a custom **Use** handler (`fn(item, collection, ctx)` where `ctx.consume()` decrements/removes the used item).
* `api.items.give(templateIndex, { count?, group? })` — Mint and give a template-backed item to the player.
* `api.items.giveLegendary(legendaryId, { templateIndex?, group?, material? })` — Mint and give a legendary item to the player.
* `api.spells.get(spellIndex)` / `api.spells.has(spellIndex)` / `api.spells.grant(spellIndexOrObj)`
* `api.spells.registerEffect(def)` — Register a custom Spellmaker + runtime effect (`id` auto-namespaced to `modId:id`, `school`, `group`/`getGroup`, `subgroup`/`getSubgroup`, `supports` `['duration', 'chance', 'magnitude']`, `targetMode` `'self' | 'other' | 'all'`, `magicOnly`, `hostile`, `beneficial`, `isShieldPool`, `endable`, `stackMode` `'renew' | 'replace' | 'stack'`, `tags`, `cost`, `descriptionLines`, `statusTip`, and lifecycle hooks `onApply`, `onTick`, `onExpire`). Automatically registers cost, Spellmaker entry, runtime, HUD tooltips, and save/hot-disable cleanup.
* `api.spells.registerOffered(spellDef)` — Programmatically offer a mod spell at guild/temple spell vendors (auto-cleaned on disable).

### `api.effects` & `api.entities`
* `api.effects.has(entity, keyOrKind)` / `get(entity, keyOrKind)` — Inspect active effects on any entity.
* `api.effects.hasTag(entity, tag)` / `findByTag(entity, tag)` — Query active effects by tag (ideal for cross-spell or cross-mod combos, e.g. `'bleed'`, `'siphon'`).
* `api.effects.remove(entity, keyOrKind)` / `removeByTag(entity, tag)` / `cure(entity, kind)` — Remove or cure active effects (`cure(entity, 'bleed')` clears both native bleed and `'bleed'`-tagged custom effects).
* `api.effects.apply(target, effectKey, opts?)` — Apply a registered custom effect directly from a script.
* `api.entities.classify(entity)` — Returns `{ isPlayer, isUndead, isWerecreature, isDaedra, isConstruct, isLiving, group, hp, maxHp, hpPct }` for target-aware scaling.

### `api.files`
* `api.files.read(relPath)` — Read a UTF-8 file strictly inside this mod's folder (`..` and absolute paths are blocked).
* `api.files.readJson(relPath)` — Read and parse a JSON file strictly inside this mod's folder.
* `api.files.readBytes(relPath)` — Read a binary file strictly inside this mod's folder as a `Uint8Array` (symlink-safe, capped at 16 MB).
* `api.files.list(subDir = '')` — List sorted relative POSIX file paths inside this mod's folder.

### `api.animations` (Animation SDK & `data.animations`)
* `api.animations.parseKf(bytes, name?)` — Parse raw `.kf` bytes into `{ ok, name, keys, groups, groupSet, trackMap }`.
* `api.animations.registerSource(sourceId, bytesOrParsed, { target?, priority? })` / `unregisterSource(sourceId)` / `listSources({ all? })` — Register `.kf` animation sources (`target`: `'thirdPerson' | 'firstPerson' | 'both'`; pass `{ all: true }` to inspect sources across all enabled mods).
* `api.animations.setOverride({ nativeGroup, sourceId, group, target?, priority? })` / `clearOverride(nativeGroup, { target? })` / `getOverrides({ all? })` — Override native player animation groups on the local `fpArm` rig (auto-cleaned on unload; pass `{ all: true }` to inspect active overrides across all mods).
* `api.animations.playOverlay({ sourceId, group, target?, layer?, looping?, priority?, speed? })` / `stopOverlay(overlayId)` — Play layered overlays (`layer`: `'full' | 'upper' | 'lower'`).
* `api.animations.getState()` / `getNativeGroups(target?)` — Read-only snapshot of the local player's rig state and available native groups.
* **Data-driven `animations.json`:** Set `"data": { "animations": "animations.json" }` in `manifest.json` with `{ "sources": [{ "id": "pack", "file": "anims/pack.kf", "target": "thirdPerson" }], "overrides": [{ "nativeGroup": "walkforward", "source": "pack", "group": "walkforward", "target": "thirdPerson" }] }` to apply `.kf` overrides with zero JavaScript.

### `api.net` (Desktop Loopback Services)
* `api.net.fetchLocal(port, path, { method?, headers?, body?, timeoutMs? })` — Desktop-only, strictly `127.0.0.1` HTTP bridge (`GET`/`POST` only, no DNS, no redirects, 25 MB response cap, disabled in online sessions). Requires `"localPorts": [5000]` (`1024..65535`) in `manifest.json`, shown as a `Localhost :5000` badge in the Mod Manager.

### `api.perks` & `api.storage` & `api.onCleanup`
* `api.perks.register({ id, name, desc, icon?, check? })` / `has(id)` / `unlock(id)` / `getAll()`
* `api.storage.get(key, defaultValue = null)` / `set(key, value)` — Isolated per-save persistence under `modData[modId]`.
* `api.onCleanup(fn)` — Register a custom teardown callback invoked on disable/unload/Rescan.

---

## 6. Building a Custom Skill & Magic School (CSF)

With `api.skills`, `api.spells.registerEffect`, `api.modifiers.castPayment`, `api.effects`, and `api.entities.classify`, mods can add complete new magic schools, weapon/armor masteries, custom languages, tag-based combo spells, and alternative casting resources (Health, Fatigue, or hybrid costs) without editing any engine files.

* **Idempotent & Save-Safe:** Keep effect IDs (`modId:slug`) and skill IDs (`modId:skill`) stable across releases. When a player disables your mod, DFF preserves dormant `entity.customSkills` and `modSpell` entries, formats inactive skills cleanly in UI (`Skill (Inactive)`), offers a 0-gold Guild Skill Swap for orphaned career slots, strips unloaded mod effects on load/disable, and refuses casts of disabled-mod spells without spending resources.
* **Reference Implementation:** See [Custom Skills & Magic Schools](/custom-skills/) and the [Blood Magic Mod Walkthrough](/modding/examples#14-blood-magic-custom-skill-magic-school-showcase-disabled-by-default) (`mods/examples/blood-magic/`).
