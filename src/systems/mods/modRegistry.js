// DFF NATIVE MOD REGISTRY & LOADER
//
// Discovers, validates, and manages active native mods (Data-driven & Plugins).
// Connects to Electron's daggerShell.mods bridge on desktop, or virtual mock registry in web/tests.
// Adheres strictly to .agentrules (zero unhandled exceptions, surgical integration, no bloat).

import { FORK_FLAGS } from '../../config/forkFlags.js';
import { appStorage } from '../appStorage.js';

/**
 * @typedef {Object} ModManifest
 * @property {string} id - Unique identifier (e.g. "steel-and-sinew")
 * @property {string} name - Human readable display name
 * @property {string} [version] - Semantic version string
 * @property {string} [author] - Author name or handle
 * @property {string} [description] - Description of features
 * @property {boolean} [enabled] - Default enabled flag in manifest
 * @property {Record<string, string>} [data] - Map of data category to relative JSON path (e.g. { combat: "combat.json" })
 * @property {string} [entry] - Relative path to plugin entrypoint (e.g. "plugin.js")
 * @property {string} [locales] - Relative path to mod localization JSON (e.g. "locales.json")
 */

/**
 * @typedef {Object} LoadedMod
 * @property {string} id
 * @property {ModManifest} manifest
 * @property {string} folder
 * @property {boolean} enabled
 * @property {boolean} isVirtual
 * @property {string|null} [error]
 * @property {Map<string, string>} [files] - Virtual or cached file contents
 */

/** @type {Map<string, LoadedMod>} */
const _mods = new Map();
/** @type {Map<string, string>} */
const _depErrors = new Map();
let _initialized = false;

// Mock registry for headless unit tests or pure web fallback
/** @type {Map<string, { manifest: ModManifest, files: Record<string, string> }>} */
const _virtualRegistry = new Map();

/**
 * Register a virtual mod (primarily for tests, mock runs, and web demos).
 * @param {ModManifest} manifest
 * @param {Record<string, string>} [files]
 */
export function registerVirtualMod(manifest, files = {}) {
  if (!manifest?.id) throw new Error('[ModRegistry] Virtual mod must provide manifest.id');
  _virtualRegistry.set(manifest.id, {
    manifest,
    files,
  });
  if (_initialized) {
    discoverMods();
  }
}

/**
 * Clear virtual mods registry (for test teardowns).
 */
export function clearVirtualMods() {
  _virtualRegistry.clear();
  if (_initialized) {
    discoverMods();
  }
}

/** @type {string[]|null} */
let _inMemoryLoadOrder = null;
const _inMemoryModToggles = new Map();
/** @type {Map<string, Map<string, any>>} */
const _inMemoryModSettings = new Map();

/**
 * Storage key for user mod toggle preference.
 * @param {string} modId
 */
const modPrefKey = (modId) => `dagger.mods.${modId}.enabled`;
const modSettingKey = (modId, key) => `dagger.mods.${modId}.setting.${key}`;
const MOD_LOAD_ORDER_KEY = 'dagger.mods.loadOrder';

function readModStorage(key) {
  try {
    const store = appStorage();
    const val = store?.getItem(key);
    if (val !== null && val !== undefined) return val;
    // One-way fallback migration for desktop profiles that stored mod prefs in localStorage before DA1 seam adoption.
    const fallback = typeof localStorage !== 'undefined' ? localStorage : null;
    if (fallback && fallback !== store) {
      const legacy = fallback.getItem(key);
      if (legacy !== null && legacy !== undefined) {
        try {
          store?.setItem(key, legacy);
        } catch {
          // ignore migration write failure
        }
        return legacy;
      }
    }
  } catch {
    // storage unavailable
  }
  return null;
}

function writeModStorage(key, value) {
  try {
    appStorage()?.setItem(key, value);
  } catch {
    // storage unavailable
  }
}

/**
 * Get user configured mod load order (array of mod IDs).
 * @returns {string[]}
 */
export function getModLoadOrder() {
  if (_inMemoryLoadOrder !== null) return [..._inMemoryLoadOrder];
  try {
    const val = readModStorage(MOD_LOAD_ORDER_KEY);
    if (val) {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) {
        _inMemoryLoadOrder = parsed;
        return parsed;
      }
    }
  } catch {
    // storage unavailable
  }
  return [];
}

/**
 * Set and persist user mod load order.
 * @param {string[]} orderArray
 */
export function setModLoadOrder(orderArray) {
  if (!Array.isArray(orderArray)) return;
  _inMemoryLoadOrder = [...orderArray];
  writeModStorage(MOD_LOAD_ORDER_KEY, JSON.stringify(orderArray));
}

/**
 * Sort a list of mods according to saved load order.
 * @param {LoadedMod[]} modList
 * @returns {LoadedMod[]}
 */
function sortModsByLoadOrder(modList) {
  const order = getModLoadOrder();
  if (order.length === 0) return modList;

  const orderMap = new Map(order.map((id, index) => [id, index]));
  return [...modList].sort((a, b) => {
    const idxA = orderMap.has(a.id) ? orderMap.get(a.id) : 999999;
    const idxB = orderMap.has(b.id) ? orderMap.get(b.id) : 999999;
    return idxA - idxB;
  });
}

/**
 * Get saved user preference for mod enabled state, or default from manifest.
 * @param {string} modId
 * @param {boolean} defaultState
 * @returns {boolean}
 */
function isModUserEnabled(modId, defaultState = true) {
  if (_inMemoryModToggles.has(modId)) {
    return !!_inMemoryModToggles.get(modId);
  }
  const val = readModStorage(modPrefKey(modId));
  if (val !== null) return val === 'true';
  return defaultState;
}

/**
 * Save user preference for mod enabled state.
 * @param {string} modId
 * @param {boolean} enabled
 */
export function setModEnabled(modId, enabled) {
  _inMemoryModToggles.set(modId, !!enabled);
  const mod = _mods.get(modId);
  if (mod) {
    mod.enabled = !!enabled;
  }
  writeModStorage(modPrefKey(modId), String(!!enabled));
}

/**
 * Read a file belonging to a mod (either from desktop disk via preload or from virtual files).
 * @param {string} modId
 * @param {string} relPath
 * @returns {string|null}
 */
export function readModFile(modId, relPath) {
  const mod = _mods.get(modId);
  if (!mod || typeof relPath !== 'string') return null;

  if (mod.isVirtual) {
    const val = mod.files?.get(relPath);
    if (val == null) return null;
    if (typeof val === 'string') return val;
    if (val instanceof Uint8Array || val instanceof ArrayBuffer) {
      const view = val instanceof Uint8Array ? val : new Uint8Array(val);
      return new TextDecoder().decode(view);
    }
    return null;
  }

  // Desktop electron bridge
  if (typeof window !== 'undefined' && window.daggerShell?.mods?.readFile) {
    try {
      return window.daggerShell.mods.readFile(mod.folder, relPath);
    } catch (e) {
      console.error(`[ModRegistry] Failed to read mod file ${modId}/${relPath}:`, e);
      return null;
    }
  }

  return null;
}

/**
 * Read a binary file belonging to a mod as a Uint8Array.
 * @param {string} modId
 * @param {string} relPath
 * @returns {Uint8Array|null}
 */
export function readModFileBytes(modId, relPath) {
  const mod = _mods.get(modId);
  if (!mod || typeof relPath !== 'string') return null;

  const clean = relPath.replace(/\\/g, '/').trim();
  if (!clean || clean.startsWith('/') || clean.split('/').includes('..')) return null;

  if (mod.isVirtual) {
    const val = mod.files?.get(clean);
    if (val == null) return null;
    if (val instanceof Uint8Array) return new Uint8Array(val);
    if (val instanceof ArrayBuffer) return new Uint8Array(val.slice(0));
    if (typeof val === 'string') return new TextEncoder().encode(val);
    return null;
  }

  if (typeof window !== 'undefined' && window.daggerShell?.mods?.readFileBytes) {
    try {
      const bytes = window.daggerShell.mods.readFileBytes(mod.folder, clean);
      if (!bytes) return null;
      return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    } catch (e) {
      console.error(`[ModRegistry] Failed to read mod bytes ${modId}/${clean}:`, e);
      return null;
    }
  }

  return null;
}

/**
 * List relative POSIX file paths inside a mod's directory (or optional subdirectory).
 * @param {string} modId
 * @param {string} [subDir='']
 * @returns {string[]}
 */
export function listModFiles(modId, subDir = '') {
  const mod = _mods.get(modId);
  if (!mod) return [];

  const rawSub = typeof subDir === 'string' ? subDir.replace(/\\/g, '/').trim() : '';
  if (rawSub.startsWith('/') || rawSub.split('/').includes('..')) return [];
  const cleanSub = rawSub.replace(/^\/+|\/+$/g, '');

  if (mod.isVirtual) {
    const keys = Array.from(mod.files?.keys() ?? []);
    const filtered = cleanSub
      ? keys.filter((k) => k === cleanSub || k.startsWith(cleanSub + '/'))
      : keys;
    return filtered.sort();
  }

  if (typeof window !== 'undefined' && window.daggerShell?.mods?.listFiles) {
    try {
      const list = window.daggerShell.mods.listFiles(mod.folder, cleanSub);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      console.error(`[ModRegistry] Failed to list mod files ${modId}/${cleanSub}:`, e);
      return [];
    }
  }

  return [];
}

/**
 * Scan and discover all available mods (from disk or virtual registry).
 * Does not throw; records errors in mod record.
 */
export function discoverMods() {
  _mods.clear();
  _initialized = true;

  if (!FORK_FLAGS.ENABLE_MODS) {
    return [];
  }

  // 1. Scan desktop disk mods if running inside Electron shell
  if (typeof window !== 'undefined' && window.daggerShell?.mods?.list) {
    try {
      const scanned = window.daggerShell.mods.list();
      for (const item of scanned) {
        if (!item || !item.id) continue;
        if (item.error) {
          _mods.set(item.id, {
            id: item.id,
            folder: item.folder,
            manifest: item.manifest || { id: item.id, name: item.id },
            enabled: false,
            isVirtual: false,
            error: item.error,
          });
          continue;
        }

        const defaultEnabled = item.manifest?.enabled !== false;
        const enabled = isModUserEnabled(item.id, defaultEnabled);

        _mods.set(item.id, {
          id: item.id,
          folder: item.folder,
          manifest: item.manifest,
          enabled,
          isVirtual: false,
        });
      }
    } catch (e) {
      console.error('[ModRegistry] Error scanning desktop mods:', e);
    }
  }

  // 2. Add virtual mods (mock registry / test fixtures)
  for (const [id, entry] of _virtualRegistry) {
    const defaultEnabled = entry.manifest.enabled !== false;
    const enabled = isModUserEnabled(id, defaultEnabled);
    const filesMap = new Map(Object.entries(entry.files || {}));

    _mods.set(id, {
      id,
      folder: id,
      manifest: entry.manifest,
      enabled,
      isVirtual: true,
      files: filesMap,
    });
  }

  return getDiscoveredMods();
}

/**
 * Return whether mod discovery has run at least once.
 * @returns {boolean}
 */
export function isModsInitialized() {
  return Boolean(_initialized);
}

/**
 * Return all discovered mods.
 * @returns {LoadedMod[]}
 */
export function getDiscoveredMods() {
  if (!_initialized) discoverMods();
  return sortModsByLoadOrder(Array.from(_mods.values()));
}

/**
 * Tolerant numeric semver comparison (major.minor.patch).
 * Strips leading `v` and `-prerelease` / `+build` suffixes. Never throws.
 * @param {string|undefined|null} a
 * @param {string|undefined|null} b
 * @returns {-1|0|1}
 */
export function compareSemver(a, b) {
  const parse = (raw) => {
    const clean = String(raw ?? '')
      .trim()
      .replace(/^v/i, '')
      .split(/[-+]/)[0];
    if (!clean) return [0, 0, 0];
    const parts = clean.split('.').map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

/**
 * Normalize optional `manifest.dependencies` and `manifest.optionalDependencies`.
 * @param {ModManifest|Record<string, any>|null|undefined} manifest
 * @returns {Array<{ id: string, minVersion: string|null, optional: boolean }>}
 */
export function normalizeDependencies(manifest) {
  if (!manifest || typeof manifest !== 'object') return [];
  /** @type {Map<string, { id: string, minVersion: string|null, optional: boolean }>} */
  const byId = new Map();

  const rawDeps = Array.isArray(/** @type {any} */ (manifest).dependencies)
    ? /** @type {any[]} */ (/** @type {any} */ (manifest).dependencies)
    : [];
  for (const entry of rawDeps) {
    if (typeof entry === 'string') {
      const id = entry.trim();
      if (!id) continue;
      byId.set(id, { id, minVersion: null, optional: false });
    } else if (entry && typeof entry === 'object' && typeof entry.id === 'string') {
      const id = entry.id.trim();
      if (!id) continue;
      const minVersion =
        typeof entry.minVersion === 'string' && entry.minVersion.trim()
          ? entry.minVersion.trim()
          : null;
      byId.set(id, { id, minVersion, optional: Boolean(entry.optional) });
    }
  }

  const rawOpt = Array.isArray(/** @type {any} */ (manifest).optionalDependencies)
    ? /** @type {any[]} */ (/** @type {any} */ (manifest).optionalDependencies)
    : [];
  for (const entry of rawOpt) {
    if (typeof entry !== 'string') continue;
    const id = entry.trim();
    if (!id || byId.has(id)) continue;
    byId.set(id, { id, minVersion: null, optional: true });
  }

  return Array.from(byId.values());
}

/**
 * Normalize optional `manifest.sharedAssets`.
 * @param {ModManifest|Record<string, any>|null|undefined} manifest
 * @returns {{ enabled: boolean, allowAll: boolean, allow: string[], dirs: string[]|null }}
 */
export function normalizeSharedAssets(manifest) {
  const raw = /** @type {any} */ (manifest)?.sharedAssets;
  if (!raw) return { enabled: false, allowAll: false, allow: [], dirs: null };
  if (raw === true) return { enabled: true, allowAll: true, allow: [], dirs: null };
  if (Array.isArray(raw)) {
    const allow = raw.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
    return { enabled: allow.length > 0, allowAll: false, allow, dirs: null };
  }
  if (typeof raw === 'object') {
    const allowAll = raw.allow === true;
    const allow = Array.isArray(raw.allow)
      ? raw.allow.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean)
      : [];
    let dirs = null;
    if (Array.isArray(raw.dirs)) {
      const cleaned = [];
      for (const d of raw.dirs) {
        if (typeof d !== 'string') continue;
        const norm = d.replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '');
        if (!norm || norm.split('/').includes('..')) continue;
        cleaned.push(norm);
      }
      if (cleaned.length > 0) dirs = cleaned;
    }
    return { enabled: allowAll || allow.length > 0, allowAll, allow, dirs };
  }
  return { enabled: false, allowAll: false, allow: [], dirs: null };
}

/**
 * Deep-clone plain JSON-safe values safely without leaking internal references.
 * @param {any} value
 * @returns {any}
 */
function cloneSnapshotValue(value) {
  try {
    return structuredClone(value);
  } catch {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch {
      return null;
    }
  }
}

/**
 * Get normalized dependencies for a discovered mod.
 * @param {string} modId
 */
export function getModDependencies(modId) {
  if (!_initialized) discoverMods();
  const mod = _mods.get(modId);
  return mod ? normalizeDependencies(mod.manifest) : [];
}

/**
 * Get the last dependency validation error for a mod, if any.
 * @param {string} modId
 * @returns {string|null}
 */
export function getModDependencyError(modId) {
  if (!_initialized) discoverMods();
  return _depErrors.get(modId) ?? null;
}

/**
 * Get all dependency validation errors keyed by modId.
 * @returns {Record<string, string>}
 */
export function getAllModDependencyErrors() {
  if (!_initialized) discoverMods();
  return Object.fromEntries(_depErrors);
}

/**
 * Sort enabled, error-free mods respecting required/optional dependencies using
 * deterministic Kahn's topological sort with user load-order tie-breaking.
 * Fast-paths when no mod declares dependencies.
 * @param {LoadedMod[]} allMods
 * @returns {LoadedMod[]}
 */
function resolveActiveModsOrder(allMods) {
  const candidates = sortModsByLoadOrder(allMods.filter((m) => m.enabled && !m.error));
  _depErrors.clear();

  const depMap = new Map();
  let hasAnyDeps = false;
  for (const mod of candidates) {
    const deps = normalizeDependencies(mod.manifest);
    depMap.set(mod.id, deps);
    if (deps.length > 0) hasAnyDeps = true;
  }

  // Fast-path: zero dependencies declared across all active mods
  if (!hasAnyDeps) return candidates;

  /** @type {Map<string, LoadedMod>} */
  const eligible = new Map(candidates.map((m) => [m.id, m]));
  /** @type {Map<string, number>} */
  const userRank = new Map(candidates.map((m, idx) => [m.id, idx]));

  // Fixed-point disqualification for missing/disabled/version-mismatched required deps
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, mod] of [...eligible.entries()]) {
      const deps = depMap.get(id) || [];
      for (const dep of deps) {
        if (dep.optional) continue;
        if (dep.id === id) {
          eligible.delete(id);
          _depErrors.set(id, `Circular dependency involving: ${id}`);
          changed = true;
          break;
        }
        const target = eligible.get(dep.id);
        if (!target) {
          eligible.delete(id);
          const existingErr = _depErrors.get(dep.id);
          _depErrors.set(
            id,
            existingErr
              ? `Missing or disabled dependency: ${dep.id} (${existingErr})`
              : `Missing or disabled dependency: ${dep.id}`,
          );
          changed = true;
          break;
        }
        if (dep.minVersion && compareSemver(target.manifest?.version, dep.minVersion) < 0) {
          eligible.delete(id);
          const found = target.manifest?.version ?? '0.0.0';
          _depErrors.set(id, `Requires ${dep.id} >= ${dep.minVersion} (found ${found})`);
          changed = true;
          break;
        }
      }
    }
  }

  // Build directed graph (dep -> dependent) over eligible mods
  /** @type {Map<string, number>} */
  const inDegree = new Map();
  /** @type {Map<string, Set<string>>} */
  const outgoing = new Map();
  for (const id of eligible.keys()) {
    inDegree.set(id, 0);
    outgoing.set(id, new Set());
  }

  for (const id of eligible.keys()) {
    const deps = depMap.get(id) || [];
    for (const dep of deps) {
      if (dep.id === id) continue;
      if (!eligible.has(dep.id)) continue;
      const edges = outgoing.get(dep.id);
      if (edges && !edges.has(id)) {
        edges.add(id);
        inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
      }
    }
  }

  // Kahn's topological sort picking lowest userRank among available zero-indegree nodes
  /** @type {string[]} */
  const available = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) available.push(id);
  }
  const sortAvailable = () => available.sort((a, b) => (userRank.get(a) ?? 999999) - (userRank.get(b) ?? 999999));
  sortAvailable();

  /** @type {LoadedMod[]} */
  const result = [];
  while (available.length > 0) {
    const nextId = available.shift();
    if (!nextId) break;
    const nextMod = eligible.get(nextId);
    if (nextMod) result.push(nextMod);

    const edges = outgoing.get(nextId);
    if (edges) {
      let pushed = false;
      for (const targetId of edges) {
        const nextDeg = (inDegree.get(targetId) ?? 0) - 1;
        inDegree.set(targetId, nextDeg);
        if (nextDeg === 0) {
          available.push(targetId);
          pushed = true;
        }
      }
      if (pushed) sortAvailable();
    }
  }

  // Exclude only nodes trapped in cycles; unaffected mods still load normally
  if (result.length < eligible.size) {
    const doneIds = new Set(result.map((m) => m.id));
    const cyclicIds = Array.from(eligible.keys()).filter((id) => !doneIds.has(id));
    const summary = cyclicIds.join(', ');
    for (const id of cyclicIds) {
      _depErrors.set(id, `Circular dependency involving: ${summary}`);
    }
  }

  return result;
}

/**
 * Return active (enabled, error-free, dependency-valid) mods in topological load order.
 * @returns {LoadedMod[]}
 */
export function getActiveMods() {
  if (!_initialized) discoverMods();
  return resolveActiveModsOrder(Array.from(_mods.values()));
}

/**
 * Check whether `requesterModId` is permitted to read shared assets from `targetModId`.
 * Both mods must be active and `targetModId` must explicitly opt in via `manifest.sharedAssets`.
 * @param {string} requesterModId
 * @param {string} targetModId
 * @param {string} [relPath='']
 * @returns {boolean}
 */
export function canModReadSharedAssets(requesterModId, targetModId, relPath = '') {
  if (!requesterModId || !targetModId || typeof relPath !== 'string') return false;
  const active = getActiveMods();
  const activeSet = new Set(active.map((m) => m.id));
  if (!activeSet.has(requesterModId) || !activeSet.has(targetModId)) return false;

  const target = _mods.get(targetModId);
  if (!target) return false;
  const cfg = normalizeSharedAssets(target.manifest);
  if (!cfg.enabled) return false;
  if (!cfg.allowAll && !cfg.allow.includes(requesterModId)) return false;

  const rawPath = relPath.replace(/\\/g, '/').trim();
  if (rawPath.includes('..') || rawPath.startsWith('/')) return false;
  const clean = rawPath.replace(/^\/+|\/+$/g, '');

  if (cfg.dirs && cfg.dirs.length > 0 && clean.length > 0) {
    return cfg.dirs.some((d) => clean === d || clean.startsWith(d + '/'));
  }
  return true;
}

/**
 * List files in another active mod's explicitly shared asset directories.
 * @param {string} requesterModId
 * @param {string} targetModId
 * @param {string} [subDir='']
 * @returns {string[]}
 */
export function listSharedModFiles(requesterModId, targetModId, subDir = '') {
  if (!canModReadSharedAssets(requesterModId, targetModId, subDir)) return [];
  const target = _mods.get(targetModId);
  if (!target) return [];
  const cfg = normalizeSharedAssets(target.manifest);
  const files = listModFiles(targetModId, subDir);
  if (!cfg.dirs || cfg.dirs.length === 0) return files;
  return files.filter((f) => cfg.dirs.some((d) => f === d || f.startsWith(d + '/')));
}

/**
 * Read a UTF-8 file from another active mod's explicitly shared assets.
 * @param {string} requesterModId
 * @param {string} targetModId
 * @param {string} relPath
 * @returns {string|null}
 */
export function readSharedModFile(requesterModId, targetModId, relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  if (!canModReadSharedAssets(requesterModId, targetModId, relPath)) return null;
  return readModFile(targetModId, relPath.replace(/\\/g, '/').trim());
}

/**
 * Read a binary file from another active mod's explicitly shared assets.
 * @param {string} requesterModId
 * @param {string} targetModId
 * @param {string} relPath
 * @returns {Uint8Array|null}
 */
export function readSharedModFileBytes(requesterModId, targetModId, relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  if (!canModReadSharedAssets(requesterModId, targetModId, relPath)) return null;
  return readModFileBytes(targetModId, relPath.replace(/\\/g, '/').trim());
}

/**
 * Build a read-only, detached metadata snapshot for a mod.
 * @param {string} modId
 * @returns {Record<string, any>|null}
 */
export function getModSnapshot(modId) {
  if (!_initialized) discoverMods();
  const mod = _mods.get(modId);
  if (!mod) return null;
  const activeList = resolveActiveModsOrder(Array.from(_mods.values()));
  const loadOrderIndex = activeList.findIndex((m) => m.id === modId);
  const deps = normalizeDependencies(mod.manifest);
  const shared = normalizeSharedAssets(mod.manifest);
  const manifestCopy = cloneSnapshotValue(mod.manifest || { id: mod.id, name: mod.id });
  return Object.freeze({
    id: mod.id,
    name: mod.manifest?.name || mod.id,
    version: mod.manifest?.version || '',
    author: mod.manifest?.author || '',
    description: mod.manifest?.description || '',
    enabled: Boolean(mod.enabled),
    active: loadOrderIndex >= 0,
    loadOrderIndex,
    dependencies: Object.freeze(deps.map((d) => Object.freeze({ ...d }))),
    sharedAssets: Object.freeze({
      enabled: shared.enabled,
      allowAll: shared.allowAll,
      allow: Object.freeze([...shared.allow]),
      dirs: shared.dirs ? Object.freeze([...shared.dirs]) : null,
    }),
    dependencyError: _depErrors.get(modId) ?? null,
    manifest: manifestCopy ? Object.freeze(manifestCopy) : null,
  });
}

/**
 * List read-only metadata snapshots for active (or all discovered) mods.
 * @param {{ includeDisabled?: boolean }} [opts]
 * @returns {Array<Record<string, any>>}
 */
export function listModSnapshots({ includeDisabled = false } = {}) {
  if (!_initialized) discoverMods();
  const list = includeDisabled ? getDiscoveredMods() : getActiveMods();
  return list.map((m) => getModSnapshot(m.id)).filter(Boolean);
}

/**
 * Get a specific loaded mod by ID.
 * @param {string} modId
 * @returns {LoadedMod|undefined}
 */
export function getMod(modId) {
  if (!_initialized) discoverMods();
  return _mods.get(modId);
}

/**
 * Coerce and clamp a raw setting value according to its manifest schema entry.
 * @param {Record<string, any>} schema
 * @param {any} raw
 */
function coerceModSetting(schema, raw) {
  if (!schema) return raw;
  if (raw === undefined || raw === null) return schema.default;

  if (schema.type === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true' || raw === '1' || raw === 1) return true;
    if (raw === 'false' || raw === '0' || raw === 0) return false;
    return Boolean(schema.default);
  }

  if (schema.type === 'number') {
    let n = Number(raw);
    if (!Number.isFinite(n)) n = Number(schema.default) || 0;
    const min = Number(schema.min);
    const max = Number(schema.max);
    if (Number.isFinite(min)) n = Math.max(min, n);
    if (Number.isFinite(max)) n = Math.min(max, n);
    const step = Number(schema.step);
    if (Number.isFinite(step) && step > 0) {
      const base = Number.isFinite(min) ? min : 0;
      n = Math.round((n - base) / step) * step + base;
      if (Number.isFinite(min)) n = Math.max(min, n);
      if (Number.isFinite(max)) n = Math.min(max, n);
      n = Number(n.toFixed(6));
    }
    return n;
  }

  if (schema.type === 'select') {
    const opts = Array.isArray(schema.options) ? schema.options : [];
    for (const opt of opts) {
      const optVal = opt && typeof opt === 'object' ? opt.value : opt;
      if (optVal === raw || String(optVal) === String(raw)) {
        return optVal;
      }
    }
    return schema.default;
  }

  return raw;
}

/**
 * Get the declared settings schema array from a mod's manifest.
 * @param {string} modId
 * @returns {Array<Record<string, any>>}
 */
export function getModSettingsSchema(modId) {
  const mod = getMod(modId);
  const raw = mod?.manifest?.settings;
  return Array.isArray(raw) ? raw : [];
}

/**
 * Read a mod setting value (falling back to manifest default, coerced by schema).
 * @param {string} modId
 * @param {string} key
 * @returns {any}
 */
export function getModSetting(modId, key) {
  const schema = getModSettingsSchema(modId).find((s) => s && s.key === key) || null;
  let stored;
  const memMap = _inMemoryModSettings.get(modId);
  if (memMap && memMap.has(key)) {
    stored = memMap.get(key);
  } else {
    const raw = readModStorage(modSettingKey(modId, key));
    if (raw !== undefined && raw !== null) {
      stored = raw;
      if (!memMap) {
        _inMemoryModSettings.set(modId, new Map([[key, raw]]));
      } else {
        memMap.set(key, raw);
      }
    }
  }
  if (stored === undefined) stored = schema?.default;
  return schema ? coerceModSetting(schema, stored) : stored;
}

/**
 * Persist a mod setting value (coerced/clamped if schema entry exists).
 * @param {string} modId
 * @param {string} key
 * @param {any} value
 * @returns {any}
 */
export function setModSetting(modId, key, value) {
  const schema = getModSettingsSchema(modId).find((s) => s && s.key === key) || null;
  const finalVal = schema ? coerceModSetting(schema, value) : value;
  let memMap = _inMemoryModSettings.get(modId);
  if (!memMap) {
    memMap = new Map();
    _inMemoryModSettings.set(modId, memMap);
  }
  memMap.set(key, finalVal);
  writeModStorage(modSettingKey(modId, key), String(finalVal));
  return finalVal;
}

/**
 * Reset all declared settings of a mod back to their manifest defaults.
 * @param {string} modId
 * @returns {Record<string, any>}
 */
export function resetModSettings(modId) {
  const out = {};
  for (const schema of getModSettingsSchema(modId)) {
    if (!schema?.key) continue;
    out[schema.key] = setModSetting(modId, schema.key, schema.default);
  }
  return out;
}

/**
 * Reset all registry state (for testing).
 */
export function _resetModRegistry() {
  _mods.clear();
  _depErrors.clear();
  _initialized = false;
  _virtualRegistry.clear();
  _inMemoryLoadOrder = null;
  _inMemoryModToggles.clear();
  _inMemoryModSettings.clear();
}

