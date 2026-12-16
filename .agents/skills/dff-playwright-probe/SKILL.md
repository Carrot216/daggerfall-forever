---
name: dff-playwright-probe
description: Canonical Playwright E2E harness, presets, dynamic hotkey helpers, and authoring rules for Daggerfall Forever live-world probes.
---

# Playwright Live-World Probes (`tools/lib/liveE2e.mjs`)

Follow these rules whenever creating or updating a Playwright probe in Daggerfall Forever.

## 1. Authorization Gate (Rule 4)
- **NEVER run Playwright** (`node tools/*Probe.mjs`, `tools/screenshot.mjs`, or headless Chromium) without an explicit direct command from the lead.

## 2. Mandatory Base Harness (`tools/lib/liveE2e.mjs`)
- **NEVER copy-paste** Vite server startup, `ARENA2_PATH` detection, Chromium WebGL2 launch chains, or raw `/play/?world&...` URL strings into new probes.
- Always import from `tools/lib/liveE2e.mjs`:
  - `startLiveSession()` — auto-detects `ARENA2_PATH` via `app/lib/arena2Detect.cjs`, picks a free ephemeral port (`port: 0`), or reuses an already running dev server when `PLAY_URL=http://127.0.0.1:5173` is set.
  - `session.openPreset(preset, opts)` — opens a clean context, seeds `localStorage['dagger.ui.v1']`, navigates to the preset URL, waits for world readiness, and clears any leftover dialogs.
  - `createCheckLedger()` — use `ledger.checkOrDiag(page, label, ok, detail, { session })` so any failed assertion automatically dumps a screenshot + state diagnostics.

## 3. Scene Presets
| Preset | Environment | `quietWorld` default | Use when |
| :--- | :--- | :--- | :--- |
| `sandbox` | Quiet exterior (`Daggerfall/Arkbridge`, `nofoes`, `grass=off`) | `true` | Most feature, spell, item, UI, save/load, and console tests |
| `dungeon` | Privateer's Hold (`nofoes`, `grass=off`) | `false` | Dungeon-host HUD, pause, lighting, and wall-interaction checks |
| `dungeon-live` | Privateer's Hold with live foes | `false` | Dungeon combat, AI, and enemy-targeting checks |
| `testroom` | Test Room (`test=nord-warrior`, `nofoes`) | `true` | High-level gear, races, or Apotheosis/Godhood presets (`params: { test: 'god' }`) |
| `interior` | Standalone building interior (`MAGEAA00.RMB:0`) | `false` | Interior-host rendering, lighting, and NPC checks |

`openPreset` options:
- `params`: query overrides (`{ nofoes: false, test: 'god', region: 'Wayrest', loc: 'Wayrest' }`).
- `prefs`: extra `uiPrefs` keys merged into `localStorage['dagger.ui.v1']` before boot.
- `quietWorld`: override whether Living Tamriel / Starfall / ambientLife / weatherEvents are muted.
- `tgm`: pass `true` to enable god mode via `execConsole(page, 'tgm')` right after boot.

## 4. Clean Pre-Seeded Profile
- Every `openPage` / `openPreset` call injects `CLEAN_PROBE_PREFS` (`tutorialPopups: false`, `skipStartVideo: true`, `languageOffered: true`, `skin: 'enhanced'`) via `context.addInitScript` once per context (guarded by `sessionStorage.__dff_probe_seeded` so in-test pref changes survive reloads).
- When `quietWorld: true`, `QUIET_WORLD_PREFS` also mutes `offlineStarfall`, `living*`, `ambientLife`, and `weatherEvents`.

## 5. Dynamic Hotkeys (Never Hardcode Keys)
- **NEVER hardcode** `'F1'`, `'F5'`, `'F6'`, `'F9'`, etc. for game actions.
- Always use `await pressAction(page, '<ActionName>')` (or `probe.pressAction('<ActionName>')`), which resolves live Daggerfall Forever keybinds from `src/ui/input.js` + `src/systems/inputActions.js` (`codeForAction(bindings(), action)`), blurs active inputs, and handles keyboard combos and mouse buttons.
- Common canonical action names:
  `QuickSave`, `QuickLoad`, `TacticalPause`, `InspectTarget`, `Inventory`, `CharacterSheet`, `CastSpell`, `Rest`, `TravelMap`, `AutoMap`, `Interact`, `Escape`.
- Note: The debug console (`src/ui/debugConsole.js`) intercepts `Backquote` directly in capture phase. Use `execConsole(page, 'cmd1; cmd2')` for fast setup, and `runDebugConsoleCommand(page, cmd)` only when specifically testing the console DOM UI.

## 6. Auto-Diagnostics on Failure
- Wrap probe bodies in `try / catch` and call `await captureFailureDiag(page, 'unhandled', { session })` in `catch` (or `await probe.diag('step')`), plus `await ledger.checkOrDiag(page, label, ok, detail, { session })` for assertions.
- This logs `[FAIL DIAG: ...]` with `url`, `frame`, `activeElement`, `overlayOpen`, `pauseOpen`, `tacticalPaused`, visible `noticeText` / `dlgText`, `player` vitals/pos, recent `pageErrors` / `consoleErrors`, and `fail_<slug>.png` (when `SHOTS=...` is set).

## 7. Minimal Probe Template
```js
import { isMain } from './lib/isMain.mjs';
import { createCheckLedger, startLiveSession } from './lib/liveE2e.mjs';

export async function runMyProbe() {
  const ledger = createCheckLedger();
  const session = await startLiveSession();
  try {
    const probe = await session.openPreset('sandbox', { tgm: true });
    await probe.execConsole('set_level 15; addgold 500');
    await probe.pressAction('TacticalPause', { waitFrameCount: 2 });
    await ledger.checkOrDiag(probe.page, 'example check', true, 'ok', { session });
    const res = ledger.summary();
    if (res.failed > 0) process.exitCode = 1;
    return res;
  } finally {
    await session.close();
  }
}

if (isMain(import.meta.url)) {
  runMyProbe().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
```
