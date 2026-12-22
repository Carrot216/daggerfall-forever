---
name: dff-settings-contract
description: Mandatory checklist and contract for adding or modifying any in-game setting, preference, toggle, slider, or menu row in Daggerfall Forever (features.js, uiPrefs.js, settingsMap.js, enhancedMenu.js, locales).
---

# In-Game Settings Contract (Mandatory Checklist)

Follow every rule below whenever adding, renaming, or modifying an in-game setting or menu row in Daggerfall Forever.

## 1. Never Touch DFU's INI Store
- `src/systems/settings/settings.js` is strictly pinned to DFU's 171 vanilla keys (`test/ui/settings/settingsUI.test.js`).
- Every new DFF setting MUST live in `prefs`.

## 2. Default to `feat:<id>` (Canonical Path: 2 Source Files + Locales)
1. **Declare in `FEATURES` (`src/systems/features.js`)**:
   - Add an entry with `control: { store: 'prefs', key, initial, online: 'player', tiers? }`.
   - The default is automatically picked up by `uiPrefs.js` via `FEATURE_PREF_DEFAULTS` (do NOT duplicate it manually in `PREF_DEFAULTS`).
   - The row renders automatically in both the main menu and the in-game pause menu with search, `Changed` indicator, and `Restore defaults`.
2. **Multi-tier options & live L10N getters**:
   - ALWAYS use the `tier(value, () => t(...))` helper (never `{ value, label }` objects), and ensure `initial` matches one of the tier values.
   - Define `title`, `note`, `effect`, and tier labels as getters calling `t(...)` so live language switching works.
3. **Register `'feat:<id>'` in `CATEGORIES` (`src/ui/settings/settingsMap.js`)**:
   - Place it under the appropriate tab and section — the menu renders ONLY items present in `settingsMap.js`.
   - Any new tab/section titles must use `() => t(...)`.

## 3. Use `port:<key>` Only for Custom Controls
Use `port:<key>` only for `stepRow` sliders, action buttons, direct entity state (such as `playerEntity`), or non-`FEATURES` UI rows:
1. Add the default to `PREF_DEFAULTS` (`src/systems/uiPrefs.js`) if pref-backed.
2. Build the row in the appropriate `portRows*` builder in `src/ui/enhanced/enhancedMenu.js` wired into `portPool({ pause })`.
3. Ensure `row.dataset.opt = '<id>'` (and `row.dataset.pref = '<prefKey>'` for pref-backed rows) is set (`prefRow`, `stepRow`, and `choiceRow` set these automatically; custom DOM rows must set them explicitly or `portPool()` will silently drop the row).
4. For in-game settings, do NOT hide the row behind `if (!pause)` and do NOT set `row.dataset.live = '0'`, or it will disappear from the in-game ESC pause menu.
5. **Register `'port:<id>'` in `CATEGORIES` (`src/ui/settings/settingsMap.js`)**.

## 4. Live Runtime Reads
- Gameplay code must read `getPref('<key>')` dynamically (or subscribe via `addPrefListener`) — never cache `getPref(...)` once at module load for in-game toggles.

## 5. Localization & Branding Hygiene
- Add all new `t(...)` keys minimally across all 26 `locales/<lang>/Port_Strings.csv` files.
- Append new keys directly to raw EOF only (never sort or rewrite existing `Port_Strings.csv` rows) and verify `git diff --shortstat locales/` shows only the intended added lines (`0 deletions`).
- Mind `BR5` in `test/ui/brand.test.js`: avoid bare `"Daggerfall"` in player-facing notes/labels where `"Daggerfall Forever"` or neutral phrasing is required.

## 6. Mandatory Verification (Definition of Done)
1. Run `node --test test/systems/org2_options.test.js` (verifies `checkFeatures(FEATURES)` and strict bijection with `settingsMap.js` for all DFU keys, `FEATURES`, and `portPool()` rows).
2. Run `npm run gates` (covers `org2_options.test.js` + `brand.test.js` BR1/BR5).
3. In the feature's unit test, assert:
   - `whereIs('feat:<id>' | 'port:<id>')` returns the expected `tab.id` and `section.id`;
   - `checkFeature(entry)` returns `[]` (for `feat:*`) or `portPool({ pause: true }).has('<id>') === true` (for in-game `port:*`);
   - toggling via `setPref` changes the actual runtime behavior.

