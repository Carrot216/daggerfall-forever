// @ts-check
// DFF NATIVE MOD PLUGIN LOADER
//
// Initializes scripted native plugins (plugin.js) from active mods.
// Passes isolated `api` context to mod's `init(api)` function.

import { getActiveMods, getModDependencies, readModFile } from './modRegistry.js';
import {
  createModApi,
  unregisterModPerks,
  cleanupModResources,
  addModCleanup,
  pruneUnloadedModEffects,
  refreshModPlayerState,
} from './modPluginApi.js';
import { removeModListeners } from './modEventBus.js';
import { unregisterPerk } from '../perks/perkRegistry.js';

/** @type {Set<string>} */
const _loadedPluginIds = new Set();

/** @type {Set<string>} */
const _loadingPluginIds = new Set();

/** @type {Set<string>} */
const _failedPluginIds = new Set();

let _loadGeneration = 0;

/** @type {Map<string, Function>} */
const _virtualInitHandlers = new Map();

/** @type {Map<string, string>} */
const _pluginErrors = new Map();

/** @type {Set<{ onBegin?: () => void, onEnd?: () => void }>} */
const _reloadHooks = new Set();

/**
 * Register batch hooks called before and after `reloadActiveModPlugins()` so
 * asset registries can defer cache sweeps until reload finishes.
 * @param {{ onBegin?: () => void, onEnd?: () => void }} hook
 * @returns {() => void}
 */
export function registerModReloadHook(hook) {
  if (!hook || typeof hook !== 'object') return () => {};
  _reloadHooks.add(hook);
  return () => _reloadHooks.delete(hook);
}

function cleanupModPartialState(modId, opts = undefined) {
  removeModListeners(modId);
  unregisterPerk(modId);
  unregisterModPerks(modId);
  cleanupModResources(modId, opts);
}

/**
 * Return current plugin load generation counter (increments on every unload/reload).
 * @returns {number}
 */
export function getPluginLoadGeneration() {
  return _loadGeneration;
}

/**
 * Return true if any active scripted mod has not yet been loaded, started loading, or failed.
 * @returns {boolean}
 */
export function hasPendingActivePlugins() {
  const activeMods = getActiveMods();
  for (const mod of activeMods) {
    const hasScript = Boolean(mod.manifest?.entry || _virtualInitHandlers.has(mod.id));
    if (!hasScript) continue;
    if (!_loadedPluginIds.has(mod.id) && !_loadingPluginIds.has(mod.id) && !_failedPluginIds.has(mod.id)) {
      return true;
    }
  }
  return false;
}

/**
 * Get the last runtime/load error message for a mod plugin, if any.
 * @param {string} modId
 * @returns {string|null}
 */
export function getPluginError(modId) {
  return _pluginErrors.get(modId) || null;
}

/**
 * Get a map of all mod plugin runtime/load errors keyed by modId.
 * @returns {Record<string, string>}
 */
export function getAllPluginErrors() {
  return Object.fromEntries(_pluginErrors);
}

/**
 * Register a virtual script handler for unit tests or web demos.
 * @param {string} modId
 * @param {Function} initFn
 */
export function registerVirtualPluginHandler(modId, initFn) {
  _virtualInitHandlers.set(modId, initFn);
}

/**
 * Load and execute all active scripted mod plugins.
 */
export async function loadActiveModPlugins() {
  const gen = _loadGeneration;
  const activeMods = getActiveMods();
  let loadedAny = false;

  for (const mod of activeMods) {
    if (gen !== _loadGeneration) return;
    if (_loadedPluginIds.has(mod.id) || _loadingPluginIds.has(mod.id) || _failedPluginIds.has(mod.id)) continue;

    // Cascade skip if any required dependency failed plugin initialization
    const failedReqDep = getModDependencies(mod.id).find((d) => !d.optional && _failedPluginIds.has(d.id));
    if (failedReqDep) {
      const msg = `Required dependency '${failedReqDep.id}' failed to initialize`;
      _failedPluginIds.add(mod.id);
      _pluginErrors.set(mod.id, msg);
      console.warn(`[ModPluginLoader] Skipping '${mod.id}': ${msg}`);
      continue;
    }

    const entryFile = mod.manifest?.entry;
    const virtualHandler = _virtualInitHandlers.get(mod.id);

    if (!entryFile && !virtualHandler) continue;

    const api = createModApi(mod.id);

    // 1. Virtual handler (tests)
    if (virtualHandler) {
      _loadingPluginIds.add(mod.id);
      try {
        const cleanup = await virtualHandler(api);
        if (gen !== _loadGeneration) {
          if (typeof cleanup === 'function') {
            try { cleanup(); } catch {}
          }
          cleanupModPartialState(mod.id);
          return;
        }
        if (typeof cleanup === 'function') addModCleanup(mod.id, cleanup);
        _loadedPluginIds.add(mod.id);
        _pluginErrors.delete(mod.id);
        loadedAny = true;
      } catch (err) {
        cleanupModPartialState(mod.id);
        _failedPluginIds.add(mod.id);
        const msg = err?.message ? String(err.message) : String(err);
        _pluginErrors.set(mod.id, msg);
        console.error(`[ModPluginLoader] Error initializing virtual plugin '${mod.id}':`, err);
      } finally {
        _loadingPluginIds.delete(mod.id);
      }
      continue;
    }

    // 2. File-backed plugin
    if (entryFile) {
      const code = readModFile(mod.id, entryFile);
      if (!code) {
        const msg = `Entry file '${entryFile}' not found or empty`;
        _failedPluginIds.add(mod.id);
        _pluginErrors.set(mod.id, msg);
        console.warn(`[ModPluginLoader] Could not read entry file '${entryFile}' for mod '${mod.id}'`);
        continue;
      }

      _loadingPluginIds.add(mod.id);
      try {
        // Strip ES module syntax if present (default & named exports)
        let executableCode = code
          .replace(/^\s*export\s+default\s+(async\s+)?function\s*\(/gm, '$1function init(')
          .replace(/^\s*export\s+default\s+(async\s+)?function\s+/gm, '$1function ')
          .replace(/^\s*export\s+(async\s+)?function\s+/gm, '$1function ')
          .replace(/^\s*export\s+(const|let|var|class)\s+/gm, '$1 ')
          .replace(/^\s*export\s+default\s+/gm, '')
          .replace(/^\s*export\s*\{[\s\S]*?\}\s*;?\s*$/gm, '');

        // Execute plugin function safely passing api
        const runner = new Function('api', `
          "use strict";
          ${executableCode}
          if (typeof init === 'function') {
            return init(api);
          }
        `);
        const cleanup = await runner(api);
        if (gen !== _loadGeneration) {
          if (typeof cleanup === 'function') {
            try { cleanup(); } catch {}
          }
          cleanupModPartialState(mod.id);
          return;
        }
        if (typeof cleanup === 'function') addModCleanup(mod.id, cleanup);
        _loadedPluginIds.add(mod.id);
        _pluginErrors.delete(mod.id);
        loadedAny = true;
      } catch (err) {
        cleanupModPartialState(mod.id);
        _failedPluginIds.add(mod.id);
        const msg = err?.message ? String(err.message) : String(err);
        _pluginErrors.set(mod.id, msg);
        console.error(`[ModPluginLoader] Error executing plugin '${mod.id}':`, err);
      } finally {
        _loadingPluginIds.delete(mod.id);
      }
    }
  }

  if (loadedAny && gen === _loadGeneration) {
    refreshModPlayerState();
  }
}

/**
 * Unload all running plugins and detach their event bus listeners and registered perks.
 * @param {{ preserveActiveEffects?: boolean }} [opts]
 */
export function unloadModPlugins(opts = undefined) {
  _loadGeneration++;
  for (const modId of _loadedPluginIds) {
    cleanupModPartialState(modId, opts);
  }
  for (const modId of _failedPluginIds) {
    cleanupModPartialState(modId, opts);
  }
  _loadedPluginIds.clear();
  _failedPluginIds.clear();
  _pluginErrors.clear();
}

/**
 * Reload all active scripted plugins cleanly while preserving active custom effects
 * belonging to mods that remain enabled.
 */
export async function reloadActiveModPlugins() {
  for (const hook of _reloadHooks) {
    try { hook.onBegin?.(); } catch (err) { console.warn('[ModPluginLoader] Reload onBegin hook error:', err); }
  }
  try {
    unloadModPlugins({ preserveActiveEffects: true });
    const gen = _loadGeneration;
    await loadActiveModPlugins();
    if (gen !== _loadGeneration) return;
    pruneUnloadedModEffects();
    refreshModPlayerState();
  } finally {
    for (const hook of _reloadHooks) {
      try { hook.onEnd?.(); } catch (err) { console.warn('[ModPluginLoader] Reload onEnd hook error:', err); }
    }
  }
}

/**
 * Reset plugin loader state (for testing).
 */
export function _resetModPluginLoader() {
  unloadModPlugins();
  _virtualInitHandlers.clear();
}

