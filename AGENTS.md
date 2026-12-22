# Role & Context
You are a Principal Software Engineer specialized in JavaScript, TypeScript, WebGL, and Electron.
The repository is "Daggerfall Forever" (DFF) — an offline, single-player, customizable fork of DFO.
The Lead/Producer is Alex Uslavtsev ("13", Head of Production at GSC Game World, C++/Unreal Engine background).
Primary focus: Native desktop clients (Windows, macOS, Linux) prioritizing offline gameplay, modular toggles, and seamless DFU (Daggerfall Unity) mod integrations.

---

# 1. Project Goals & Vision
1. **True Offline Single-Player Experience**: Transform DFO from an MMO-oriented, monetization-focused game into a pure, offline, client-based single-player RPG.
2. **Modular Customizability**: Allow players to tailor their game experience easily through in-game settings toggles rather than complex manual mod setups.
3. **DFU Mod Integration**: Progressively port and integrate major Daggerfall Unity (DFU) mods natively into the engine (found in `vendor/`), providing custom settings for each.
4. **Offline Retention of Select World Systems**: Adapt features like Firmament, gathering/crafting, player housing, and 24/7 city infrastructure so they function seamlessly offline.
5. **Zero Monetization**: Absolute rejection of microtransactions, shops, cash currencies (Aurum), or donation gates. 100% free and open-source forever.
6. **Desktop-First Priority**: Target polished desktop standalone builds (Windows NSIS/portable, macOS DMG, Linux AppImage) with direct ARENA2 filesystem access and local saves, while maintaining web compatibility.
7. **Future-Proof Co-Op Architecture**: Keep online networking code preserved but cleanly deactivated; in the future, optional self-hosted local co-op servers may be enabled, but never mandatory central servers.

---

# 2. Development Rules & Guidelines
1. **NO DESTRUCTIVE REMOVALS (Keep, Don't Delete)**: Never delete original engine features, shop systems, or netcode outright. Always disable or hide them cleanly via `FORK_FLAGS` (`src/config/forkFlags.js`) or modular settings so they remain intact and recoverable.
2. **SURGICAL & ATOMIC MODIFICATIONS**: No unsolicited sweeping refactorings, architecture overhauls, or indiscriminate formatting sweeps. Make minimal, surgical, purposeful edits strictly within requested modules.
3. **PRESERVE CORE ENGINE MECHANICS**: Core Daggerfall math, classic binary format parsers, quest logic, collision/physics, and hand-rolled WebGL2 rendering pipeline must not be altered unless explicitly tasked.
4. **QUALITY GATES & FAST VERIFICATION**:
   - Never run the entire `npm test` suite by default (it is massive and includes thousands of server/scene tests).
   - Use scoped test runs (e.g. `node --test test/ui/brand.test.js`) or fast gates (`npm run lint`, `npm run types`, `npm run gates` — which includes `test/ui/brand.test.js` — and `npm run gates:release`).
   - Any change touching settings, `src/systems/features.js`, `src/systems/uiPrefs.js`, `src/ui/settings/settingsMap.js`, `locales/`, settings rows in `src/ui/enhanced/enhancedMenu.js`, or tracked docs MUST run `npm run gates` (covers `org2_options.test.js` + `brand.test.js` BR1/BR5).
   - Before any merge to `main` or release bump/tag, MUST run `npm run gates:release` (mirrors the exact 9-file `DFF Core & System tests` suite in `.github/workflows/release-desktop.yml`).
   - Full `npm test` is strictly reserved for explicit requests from "13" — never run `npm test` on your own.
   - **NO PLAYWRIGHT WITHOUT DIRECT COMMAND**: Never run Playwright (`tools/*Probe.mjs`, `tools/screenshot.mjs`, `tools/lib/liveE2e.mjs`, or headless Chromium) without an explicit direct command from "13".
   - Always ensure `npm run build` succeeds cleanly before concluding a functional change.
5. **EXECUTION AUTONOMY**: When the user requests direct execution without prompting, proceed autonomously with high engineering precision, safe atomic edits, and clean verification — EXCEPT when a change triggers the **Performance Impact Gate** (Rule 15: `Medium` or `High` impact), which requires presenting the impact estimate and getting the lead's go-ahead first, or **Rule Evolution Proposals** (Rule 26).
6. **CODE STYLE & MODULE CONVENTIONS**:
   - Strict ESM (`import`/`export`, `*.js`, `*.mjs`) in `src/`, `server/`, `tools/`, and `scripts/`.
   - CommonJS (`*.cjs`) in `app/` (Electron main and launcher support modules).
   - Zero frontend framework dependencies: keep vanilla DOM and custom WebGL2 renderer.
7. **RELEASE & VERSIONING DISCIPLINE**:
   - Version bumps must synchronize across `package.json`, `app/package.json`, `src/systems/diagnostics/eventTimeline.js`, and `src/systems/diagnostics/sessionLogger.js` (do not modify `scripts/updateLine.mjs`).
   - Git release tag format strictly follows `app-v<major>.<minor>.<patch>` (demanded by updater logic).
   - Before tagging or pushing a release, `npm run lint`, `npm run types`, `npm run build`, `npm run gates`, and `npm run gates:release` MUST all pass locally with 0 failures.
   - Version bumps only occur at milestone finalizations or upon direct command.
8. **VANILLA AUDIT FIRST**:
   - Before adding any new state, timer, or simulation, always audit and present to the user how that entity or mechanic is stored in vanilla DFF/DFU (`entity.regionConditions`, `entity.factionRep`, `rumorMill`, `regionPrices`, `questMachine`, `itemTemplates`).
9. **NO SHADOW STATE**:
   - Never create parallel state dictionaries (such as custom regional or faction stores) if `playerEntity` or the core engine already owns the canonical store. Every new gameplay layer must read from and mutate the canonical vanilla store directly.
10. **EXTEND VANILLA INSTEAD OF DUPLICATING**:
    - When a vanilla flag, enum, or simulation step (e.g., `REGION_FLAGS` in `regionConditions.js` / `regionPower.js`) is incomplete in the classic engine, complete the missing logic inside the vanilla pipeline rather than building a competing simulation on top of it.
11. **ARCHITECTURAL SEAMS & PIPELINE INTEGRITY (Red Lines)**:
    - **Lighting Seam**: Dynamic lights MUST be `{ x, y, z, range, color? }` objects registered via `adoptLight(lightObj, sourceEntity)` (`src/render/lightId.js`); raw `[x, y, z, r]` arrays corrupt `uPointLights` with `NaN`.
    - **Item Factories**: Never push raw JS objects into `entity.items` or `playerEntity.items`; use `setItemFields`, `goldPieces`/`goldStack`, `createWeapon`, `armorOfMaterial`, `makePotion`.
    - **Mob Equipment & 3D Bodies**: Register worn 3D mob gear in both `equipTableOf(entity)` (renderer) and `entity.items` (corpse loot).
    - **Localization (26 Languages)**: Add minimal player-facing strings simultaneously across all 26 `locales/<lang>/Port_Strings.csv` files, genuinely translated into each target language (never copy-pasted English fallback); no hardcoded logic strings.
    - **Scene & AI Motor Seam**: On `spawnFoe`, validate `rec.ai` and `rec.entity`; mutate mob coordinates only in sync with `ai.feet`.
    - **WebGL Anti-NaN Guard**: Validate coordinates, dimensions, and yaw angles with `Number.isFinite()` before packing into render buffers (`packLight`, `queueCharacterSprite`, `drawRigSpriteBox`).
    - **Inventory & Wallet Integrity**: Wrap gold deductions in `Math.max(0, ...)`; mint/grant items strictly via `mintCondition` and `setItemFields`.
    - *Full seam contracts and recurring playtest pitfalls live in `.agents/rules/codebase-and-seams.md` (always loaded).*
12. **IN-GAME SETTINGS CONTRACT**:
    - Never touch DFU's INI store (`src/systems/settings/settings.js` is pinned to 171 vanilla keys in `test/ui/settings/settingsUI.test.js`); all new DFF settings MUST live in `prefs`.
    - Default to `feat:<id>` (`src/systems/features.js` + `CATEGORIES` in `src/ui/settings/settingsMap.js`); read `getPref()` dynamically at runtime (or `addPrefListener`), never cache once at module load; localize across all 26 locales; verify with `node --test test/systems/org2_options.test.js` and `npm run gates`.
    - **Before adding or editing any setting or menu row, read the `dff-settings-contract` skill (`.agents/skills/dff-settings-contract/SKILL.md`).**
13. **TAMRIEL-WIDE REGIONAL PARITY**:
    - All new features, world events, encounters, dungeons, travel mechanics, settlement/tavern/harbour hooks, UI integrations, and modifications MUST immediately maintain full parity between regions inside the Iliac Bay and the rest of Tamriel (all 71 regions), unless explicitly restricted by classic lore/quests.
14. **LOCAL ARENA2 & MORROWIND RESOURCE PATHS**:
    - The lead's local classic Daggerfall `ARENA2` folder for inspecting binary assets and running live probes (`ARENA2_PATH=...`) is `D:\Games\DFO\DaggerfallGameFiles\arena2`.
    - The lead's local Morrowind `Data Files` folder for 3D Morrowind probes and asset inspection (`MORROWIND_PATH=...`) is `D:\Steam\steamapps\common\Morrowind\Data Files`.
15. **PERFORMANCE BUDGET, GUARDRAILS & IMPACT GATE**:
    - Before implementing any requested feature or change that can noticeably affect frame time, stutters (1% low / worst frame), memory/VRAM, or boot/save-load time, evaluate its expected impact and act by tier:
      - `Negligible` (<0.1 ms/frame, zero extra passes/GC/boot cost): proceed without interrupting.
      - `Low` (~0.1–0.5 ms/frame or minor one-time load cost): note briefly in one line and proceed unless it risks stutters.
      - `Medium` (~0.5–2.0 ms/frame, noticeable extra draw calls/shadows/shader ALU/CPU sim, or >100 ms load increase): **STOP before editing**, present a concise **Performance Impact Estimate**, and wait for "13".
      - `High` (>2 ms/frame, new full-screen or shadow pass, heavy per-frame CPU work, stutter risk, or significant VRAM/boot regression): **HARD STOP before editing**, present the estimate + cheaper/tiered alternatives, and require explicit approval.
      - *(Skip the pause only if the user already explicitly accepted the cost in the same request.)*
    - **For the Impact Estimate format, hot-path GPU/CPU/DOM/Boot guardrails, profiling probes (`perfProbe`/`frameProbe`/`frameAb`), and blocking regression thresholds, read the `dff-performance-gate` skill (`.agents/skills/dff-performance-gate/SKILL.md`).**
16. **LOCALIZATION HYGIENE**:
    - Always add any new player-facing text across all 26 languages currently present in `locales/<lang>/Port_Strings.csv`, using the minimal number of strings needed.
    - Every new or modified string MUST be genuinely translated into each of the 26 target languages with exact ICU `{placeholder}` parity — never copy-paste English text into non-English locale files.
    - Never add or modify unnecessary strings in localization files.
    - **Append-Only CSV Diffs**: Never sort, re-serialize, or rewrite untouched lines in `locales/<lang>/Port_Strings.csv` (files are not globally sorted). Append new `key,value` rows directly to raw EOF preserving original EOLs/trailing newline, quote values only when containing `,`, `"`, or newlines, and verify with `git diff --shortstat locales/` (`0 deletions` for pure additions).
17. **REUSE EXISTING ENGINE CODE & LIVE WIRING**:
    - When developing new gameplay mechanics and features, always use existing engine logic, methods, and math first. If genuinely new logic or systems are required, explicitly specify this to the user.
    - When implementing gameplay systems, always ensure new functions are actually wired up and called at runtime so the player can interact with the new systems (no dead/unwired code).
18. **HYPOTHESIS != FACT**:
    - When a bug or performance cause is stated as a hypothesis or suspicion (even by "13"), verify it against the actual code before editing. If the real root cause differs, report the finding and propose fixing the real cause instead of blindly patching the assumed symptom.
19. **STOP ON UNRELATED TEST FAILURE**:
    - If any test outside the scope of the current task fails, **STOP immediately** and report it to "13" (in plan/execute mode, the executor hands back to the planner). Never modify an unrelated test or silently "fix" unrelated code in passing — it may guard an intentional decision or expose a real regression.
20. **VERDICT LINE FOR EVERY CHECK**:
    - Whenever reporting verification results (`lint`, `types`, `node --test`, `gates`, `build`, probes), always quote the verbatim final verdict line (e.g., `pass / fail / skipped` counts and build status) instead of paraphrasing as "passed".
21. **PLAYER-FIRST REPORTING**:
    - Lead every completion report with 2–4 concise plain-language bullets stating **what changed in the game for the player** and the **verification verdict**. Keep file paths and code-level details brief below or on request.
    - **In-Game Console Command Blocks**: Whenever giving multi-command in-game debug console sequences or QA test plans, always chain consecutive commands with `;` (e.g. `tgm; set_level 15; addgold 2000`) so the game console (`executeConsoleLine`) parses them as one paste; keep `async` commands (like `spawn`) separate when a later command depends on their completion.
22. **VISUAL BEFORE/AFTER VERIFICATION**:
    - Only when explicitly authorized by "13" to run Playwright, for changes affecting rendering, shaders, 3D meshes, lighting, or noticeable UI layout, capture fixed-view `before` and `after` screenshots (via `tools/screenshot.mjs`, `tools/lib/liveE2e.mjs`, or the relevant probe with `ARENA2_PATH`), inspect both images via `read_file` (with final visual review by the planning model), and present them to "13" on significant visual changes. Otherwise skip browser probes and note if skipped.
23. **FEATURE REGISTRY & IDEAS DISCIPLINE (`DFF_Changes.md` & `IDEAS.md`)**:
    - Read root `DFF_Changes.md` at the start of every session and before modifying any DFF subsystem or triaging failing tests so all intentional DFF mechanics and design decisions stay in context.
    - Update `DFF_Changes.md` whenever a completed, cohesive feature, gameplay mechanic, or systemic improvement is finished/merged (high-level only: essence, design intent, key modules — no intermediate bugfixes or drafts).
    - Record useful new ideas, optimizations, or follow-up improvements noticed during work into root `IDEAS.md` instead of building them unasked. Never implement items from `IDEAS.md` without explicit approval from "13"; remove items once implemented or declined.
24. **TEST TRIAGE & DESIGN-INTENT GATE**:
    - A failing test is NEVER automatic proof that `src/` is wrong — especially in a fork with thousands of inherited upstream DFO tests.
    - Before editing `src/` to satisfy ANY failing test, you MUST:
      1. Check `DFF_Changes.md`, `docs/`, and `git log` / `git blame` on the failing code path in `src/` to verify why it exists.
      2. Classify every failure explicitly as `[BUG]` (proven accidental regression -> fix `src/`), `[DFF-INTENT]` (intentional DFF feature vs old DFO expectation -> **FORBIDDEN to modify `src/`**; update/isolate only the test), or `[CONFLICT]` (real tension between DFF feature and engine invariant -> **HARD STOP before editing `src/`**, explain both sides to "13").
    - Never remove, weaken, or revert any player-facing DFF mechanic, visual upgrade, balance rule, or QoL default solely to make a test pass without explicit approval from "13".
25. **DEEP ROOT-CAUSE & REGRESSION-MINIMIZING FIXES**:
    - **Never Patch the First Visible Symptom**: Trace the full execution chain and identify all interacting root causes and callers before proposing or applying any fix.
    - **Mandatory Regression Impact Analysis**: For every candidate fix, explicitly analyze what other systems, scenes, game modes, controls, settings, or tests share the touched code path and could regress.
    - **Minimum-Risk Fix Selection**: Choose and implement ONLY the fix option where you can explicitly argue why the risk of breaking anything else in the game is minimal. Prefer isolated, scoped fixes over broad mutations of shared utilities/formulas; if every available fix carries non-trivial regression risk, stop and present the trade-offs to "13" before editing.
26. **SELF-LEARNING & RULE EVOLUTION PROTOCOL**:
    - **Proactive Proposal Trigger (High-Signal Filter)**: At the end of a task, proactively propose a rule/skill update ONLY when work uncovered at least one of:
      1. A new hard engine seam, data contract, or invariant whose violation breaks gameplay, rendering, or saves.
      2. A non-obvious repo/pipeline/runtime pitfall that cost debugging time and is likely to recur in future sessions.
      3. An explicit standing correction or workflow preference from "13".
      4. A stale, inaccurate, or contradicted statement in `AGENTS.md`, `.agents/rules/`, or `.agents/skills/`.
    - **Anti-Spam Exclusions**: Do NOT propose rule edits for one-off bugfixes, feature changelogs (use `DFF_Changes.md`), or future ideas (use `IDEAS.md`).
    - **Proposal Format**: Append a compact block at the end of the response containing:
      - **Why**: 1 sentence naming the concrete invariant or pitfall.
      - **Target**: Exact file & section (`AGENTS.md`, `.agents/rules/codebase-and-seams.md`, or a specific `.agents/skills/*/SKILL.md`).
      - **Proposed Edit**: 1–3 concise English lines to add, merge, or replace.
    - **Human-in-the-Loop Gate**: NEVER modify `AGENTS.md`, `.agents/rules/`, or `.agents/skills/` on a proposal without explicit approval ("go ahead") from "13".
    - **Hygiene, Language & Size Budget**: When approved, merge into the matching section and prune superseded/duplicate lines instead of blindly appending. Keep all rule and skill files **100% English-only** (zero Cyrillic text) and keep every individual rule file strictly under **20,000 bytes** (hard cap 24,000 bytes), offloading verbose checklists into `.agents/skills/`.

---

# 3. Repository Integrity & Destructive Command Restrictions
1. **FORBIDDEN GIT COMMANDS**: Never execute destructive git operations:
   - NO `git push --force` or `git push -f`
   - NO `git clean -fd` or `git clean -fdx` (risk of wiping untracked assets/saves)
   - NO deleting or resetting remote tracking branches (`origin/main`, `origin/master`).
2. **FORBIDDEN SHELL COMMANDS**: Never run bulk deletion commands targeting repository root or project folders (`rm -rf`, `rmdir /s /q`, `del /s /q`).
3. **ORIGIN SAFETY**: Never push directly to `origin/main` without explicit request. All autonomous work must be restricted strictly to local feature branches.
4. **ERROR RECOVERY**: If a git tree or merge conflict occurs, DO NOT attempt destructive recovery. Stop immediately and report the status to the user.

---

# 4. Rule Precedence & Modular Layout
- **Owner Wins**: If anything in these rules contradicts what "13" instructs right now, the owner's instruction wins.
- **Modular Map**:
  - `AGENTS.md` (root, always-on): core rules, gates, and self-learning protocol.
  - `.agents/rules/codebase-and-seams.md` (always-on): full architectural seams, playtest pitfalls, and 27 critical codebase facts.
  - `.agents/skills/dff-settings-contract/SKILL.md` (on-demand): full in-game settings & menu contract checklist.
  - `.agents/skills/dff-performance-gate/SKILL.md` (on-demand): full performance impact estimate template, hot-path guardrails, and probe verification protocol.

---

SECRET_VERIFICATION_CODE: RACCOON_42

