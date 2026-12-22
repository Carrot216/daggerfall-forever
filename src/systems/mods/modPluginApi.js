// @ts-check
// DFF NATIVE MOD PLUGIN API
//
// Safe sandbox facade provided to third-party plugin scripts (plugin.js).
// Gives plugins access to events, player state, HUD notifications, and
// save-game persistence through src/systems/modSaveData.js.

import { onModEvent, offModEvent, emitModEvent } from './modEventBus.js';
import { registerModSaveData } from '../modSaveData.js';
import { registerPerk, unregisterPerk, clearDynamicPerks, hasUnlockedPerk } from '../perks/perkRegistry.js';
import { hudText } from '../notify.js';
import { setMidScreenText } from '../../ui/midScreenText.js';
import { t } from '../textManager.js';
import { hurtPlayer, surfacePlayer } from '../../characters/playerEntity.js';
import { FATIGUE_MULTIPLIER, maxFatigue, liveStat } from '../statMods.js';
import {
  skillValue,
  permanentSkillValue,
  tallySkill,
  registerSkill,
  unregisterSkill,
  unregisterModSkills,
  getSkillDef,
  isSkillActive,
  getAllCustomSkills,
  registerSkillRaisedListener,
  ensureCustomSkillEntry,
} from '../skills.js';
import {
  bindModAudioRuntime,
  beginModAudioBatch,
  endModAudioBatch,
  registerModClipOverride,
  clearModClipOverride,
  registerModCustomSound,
  unregisterModCustomSound,
  playModCustomSound,
  play3dModCustomSound,
  registerModMusicCategory,
  clearModMusicCategory,
  clearModAudioForMod,
  setModMusicTrackObserver,
  _resetModAudioRegistry,
} from './modAudioRegistry.js';
import {
  registerModMusicTrack,
  unregisterModMusicTrack,
  clearModMusicTracksForMod,
  _resetModMusicTracks,
} from '../musicReplacement.js';
import {
  audio,
  decodableCopy,
  registerSoundInterceptor,
  unregisterSoundInterceptor,
  setLoopBufferOverride,
} from '../audio.js';
import {
  music,
  registerExternalMusicDelegate,
  unregisterExternalMusicDelegate,
  yieldExternalMusicExcept,
  setMusicTrackObserver,
} from '../music.js';
import {
  MOD_TEXTURE_ARCHIVE_MIN,
  textureEntry,
  textureKey,
  textureTierEpoch,
  beginModTextureBatch,
  endModTextureBatch,
  registerModTextures,
  unregisterModTexture,
  clearModTexturesForMod,
  modTextureCount,
  bundleBudgetBytes,
  bundleDecodedBytes,
  _resetModTextures,
} from '../textureReplacement.js';
import {
  beginModModelBatch,
  endModModelBatch,
  parseStaticNifBytes,
  registerModPropNif,
  unregisterModPropNif,
  setModPropMapping,
  clearModPropMapping,
  listModPropMappings,
  registerModMesh,
  unregisterModMesh,
  registerModAlias,
  unregisterModAlias,
  clearModModelsForMod,
  _resetModModelRegistry,
} from './modModelRegistry.js';
import { SOUND } from '../soundClips.js';
import { registerModReloadHook } from './modPluginLoader.js';
import { computeEntityMods, registerEntityFold, registerWeaponBlowMod, EMPTY_MODS } from '../entityMods.js';
import { registerBlowTakenMod } from '../blowTaken.js';
import { registerSwingPaceMod } from '../../characters/weaponStates.js';
import { registerSpellCostMod, registerSpellFreeCast, registerCustomEffectCost, unregisterCustomEffectCost } from '../spellcost.js';
import { registerSpellPowerMod, registerSpellPierceMod, registerSpellLandedListener } from '../spell/spellPower.js';
import { registerCastSpeedMod } from '../castSpeed.js';
import { registerAbsorptionChance } from '../absorption.js';
import { registerEnemyLootExtra, registerTabledLootHandler } from '../loot/loot.js';
import { registerContainerLootHandler } from '../containerLoot.js';
import { registerModPreventRestCondition, clearModPreventRestConditions } from '../rest/restSession.js';
import { registerPlayerCastListener } from '../playerCasts.js';
import { registerPlayerKillListener } from '../playerKills.js';
import { registerPlayerStruckListener, registerEnemyLanguage, unregisterEnemyLanguage } from '../../combat/formulas.js';
import { registerTakeListener, goldPiecesOf, addGoldPieces, addItem } from '../inventory.js';
import { getInteractionMode, setInteractionMode, interactionModeText, onInteractionModeChange } from '../../player/interactionMode.js';
import { onMotorStep } from '../../player/motor.js';
import { currentWeather, currentWeatherEnum } from '../weather/weatherSim.js';
import { dateFromClassicMinutes } from '../gameDate.js';
import {
  getMod,
  getModSetting,
  setModSetting,
  getModSettingsSchema,
  readModFile,
  readModFileBytes,
  listModFiles,
  getModSnapshot,
  listModSnapshots,
  canModReadSharedAssets,
  listSharedModFiles,
  readSharedModFile,
  readSharedModFileBytes,
} from './modRegistry.js';
import { registerItemUseHandler, itemUseHandler, setItemFields, mintCondition, templateByIndex } from '../item/itemTemplates.js';
import { legendaryById, applyRarity } from '../loot/lootRarity.js';
import {
  getModCustomItemMeta,
  getModSpellRecord,
  getModLegendaryRecord,
  registerRuntimeOfferedSpell,
  unregisterRuntimeOfferedSpells,
} from './modDataSync.js';
import { registerCustomSpellEffect, unregisterCustomSpellEffect } from '../spell/spellEffects.js';
import { isCustomStringEffectKey } from '../spell/effectKeys.js';
import { registerCastPaymentMod } from '../spell/castPayment.js';
import { spellRecordFromJson } from '../spell/standardSpells.js';
import {
  registerCustomEffectRuntime,
  unregisterCustomEffectRuntime,
  applyCustomEffectDirect,
  hasActiveEffect,
  cureAllOfKind,
  effectEntryLoaded,
} from '../effects.js';
import { registerEndableKind, unregisterEndableKind } from '../mysticism.js';
import { registerStatusTip, unregisterStatusTip } from '../../ui/hud/statusTips.js';
import { registerBeneficialEffectKey, unregisterBeneficialEffectKey } from '../allyCast.js';
import { clearBleed } from '../blowEffects.js';
import { ENEMY_GROUPS, enemyEntityGroup } from '../../combat/enemyGroups.js';
import {
  parseKfBytes,
  registerModAnimSource,
  unregisterModAnimSource,
  listModAnimSources,
  setModAnimOverride,
  clearModAnimOverride,
  getModAnimOverrides,
  playModAnimOverlay,
  stopModAnimOverlay,
  clearModAnimationsForMod,
  getModAnimRigState,
  _resetModAnimationRegistry,
} from './modAnimationRegistry.js';

/** @type {Map<string, Record<string, any>>} */
const _modStorageStore = new Map();

var _modSettingListeners;
function modSettingListeners() {
  return (_modSettingListeners ??= new Map());
}

/**
 * Notify a mod's registered `api.settings.onChange` listeners when a setting changes.
 * @param {string} modId
 * @param {string} key
 * @param {any} value
 */
export function notifyModSettingChanged(modId, key, value) {
  const listeners = modSettingListeners().get(modId);
  if (!listeners || listeners.size === 0) return;
  for (const entry of [...listeners]) {
    if (entry.key !== null && entry.key !== key) continue;
    try {
      entry.fn(value, key);
    } catch (err) {
      console.warn(`[ModPluginApi] Settings listener error for '${modId}.${key}':`, err?.message ?? err);
    }
  }
}

/** @type {Map<string, Map<string, { id: string, name: string, desc: string, icon?: string }>>} */
const _registeredPerks = new Map();

export function getModPerks(modId) {
  const perks = _registeredPerks.get(modId);
  return perks ? Array.from(perks.values()) : [];
}

export function unregisterModPerks(modId) {
  _registeredPerks.delete(modId);
}

export function getAllRegisteredPerks() {
  const all = [];
  for (const [modId, perks] of _registeredPerks.entries()) {
    for (const perk of perks.values()) {
      all.push({ modId, ...perk });
    }
  }
  return all;
}

/**
 * Safely resolve maximum fatigue for a player entity.
 * Works with live DFO playerEntity, derived stat objects, or simple test mocks with .maxFatigue.
 * @param {any} entity
 * @returns {number}
 */
export function getPlayerMaxFatigue(entity) {
  if (!entity) return 100;
  if (typeof entity.maxFatigue === 'number' && entity.maxFatigue > 0) {
    return entity.maxFatigue;
  }
  if (!entity.stats && (entity.fatigue ?? 0) <= 100) {
    return 100;
  }
  try {
    const calc = maxFatigue(entity);
    if (Number.isFinite(calc) && calc > 0) return calc;
  } catch {
    // liveStat lookup fallback
  }
  if (entity.stats) {
    const str = entity.stats?.strength ?? 50;
    const end = entity.stats?.endurance ?? 50;
    return (str + end) * FATIGUE_MULTIPLIER;
  }
  return 100;
}

/**
 * Global game state accessors wired by runtime scene hosts.
 */
let _playerRef = null;
let _worldRef = null;
let _skipActiveEffectCleanup = false;

/** @type {Map<string, Set<() => void>>} */
const _modCleanups = new Map();

/** @type {Map<string, { modId: string, serviceName: string, iface: any }>} */
const _modServices = new Map();

/** @type {Map<string, Map<string, any>>} */
const _modStatusChips = new Map();
let _modStatusChipsVersion = 0;

/** @type {Map<string, Map<string, { modId: string, id: string, label: string, labelKey: string|null, mount: Function, unmount: Function|null }>>} */
const _modPanels = new Map();
/** @type {((modId: string, panelId: string) => void) | null} */
let _onModPanelUnregistered = null;

/** @type {Map<string, Set<string>>} */
const _modAudioChannels = new Map();

/** @type {((req: any) => Promise<any>) | null} */
let _localFetchBridge = null;

/**
 * Injectable loopback fetch bridge for unit tests.
 * @param {((req: any) => Promise<any>) | null} fn
 */
export function _setModLocalFetchBridge(fn) {
  _localFetchBridge = typeof fn === 'function' ? fn : null;
}

export function getModPanels(modId) {
  const m = _modPanels.get(modId);
  return m ? Array.from(m.values()) : [];
}

export function setModPanelUnmountHook(fn) {
  _onModPanelUnregistered = typeof fn === 'function' ? fn : null;
}

/** @type {Set<string>} */
var _activeModCommands;
function activeModCommands() {
  return (_activeModCommands ??= new Set());
}

var _consoleBridge;
/** @type {Array<{ name: string, description: string, usage: string, fn: Function, cmdKey: string }>} */
var _pendingModCommands;
function pendingModCommands() {
  return (_pendingModCommands ??= []);
}

/**
 * Late-bind consoleCommands registry to avoid circular TDZ on bundled boot.
 * @param {{ registerCommand: Function, gateConsoleCommand?: Function }} bridge
 */
export function bindModConsoleBridge(bridge) {
  if (!bridge || typeof bridge.registerCommand !== 'function') return;
  _consoleBridge = bridge;
  const pending = pendingModCommands();
  const active = activeModCommands();
  while (pending.length > 0) {
    const entry = pending.shift();
    if (!entry || !active.has(entry.cmdKey)) continue;
    _consoleBridge.registerCommand(entry.name, entry.description, entry.usage, entry.fn);
    _consoleBridge.gateConsoleCommand?.(entry.name, () => active.has(entry.cmdKey));
  }
}

let _movementState = {
  crouching: false,
  sneaking: false,
  running: false,
  grounded: true,
  swimming: false,
  riding: false,
  levitating: false,
};
let _secondAccum = 0;
let _bridgesWired = false;
let _reloadHookWired = false;

export function addModCleanup(modId, fn) {
  let set = _modCleanups.get(modId);
  if (!set) {
    set = new Set();
    _modCleanups.set(modId, set);
  }
  set.add(fn);
}

/**
 * Update tracked movement state and emit crouch/sneak transition events.
 * @param {Partial<typeof _movementState>} nextState
 */
export function setModMovementState(nextState) {
  if (!nextState || typeof nextState !== 'object') return;
  const prevCrouching = _movementState.crouching;
  const prevSneaking = _movementState.sneaking;
  _movementState = {
    crouching: nextState.crouching !== undefined ? !!nextState.crouching : _movementState.crouching,
    sneaking: nextState.sneaking !== undefined ? !!nextState.sneaking : _movementState.sneaking,
    running: nextState.running !== undefined ? !!nextState.running : _movementState.running,
    grounded: nextState.grounded !== undefined ? !!nextState.grounded : _movementState.grounded,
    swimming: nextState.swimming !== undefined ? !!nextState.swimming : _movementState.swimming,
    riding: nextState.riding !== undefined ? !!nextState.riding : _movementState.riding,
    levitating: nextState.levitating !== undefined ? !!nextState.levitating : _movementState.levitating,
  };
  if (_movementState.crouching !== prevCrouching) {
    emitModEvent('player:crouchChanged', { crouching: _movementState.crouching, prev: prevCrouching });
  }
  if (_movementState.sneaking !== prevSneaking) {
    emitModEvent('player:sneakChanged', {
      sneaking: _movementState.sneaking,
      crouching: _movementState.crouching,
      prev: prevSneaking,
    });
  }
}

/**
 * Wire core engine listeners once (idempotent) to forward gameplay events onto modEventBus.
 */
// Bind audio/music runtime to modAudioRegistry synchronously once audio/music modules are loaded.
bindModAudioRuntime({
  audio,
  decodableCopy,
  registerSoundInterceptor,
  unregisterSoundInterceptor,
  setLoopBufferOverride,
  music,
  registerExternalMusicDelegate,
  unregisterExternalMusicDelegate,
  yieldExternalMusicExcept,
});

export function ensureModEngineBridges() {
  if (!_reloadHookWired) {
    _reloadHookWired = true;
    registerModReloadHook({
      onBegin: () => {
        beginModAudioBatch();
        beginModTextureBatch();
        beginModModelBatch();
      },
      onEnd: () => {
        endModAudioBatch();
        endModTextureBatch();
        endModModelBatch();
      },
    });
  }
  if (_bridgesWired) return;
  _bridgesWired = true;

  onInteractionModeChange((evt) => {
    emitModEvent('player:interactionModeChanged', evt);
  });

  onMotorStep((motor, dt) => {
    setModMovementState({
      crouching: !!motor?.crouching,
      sneaking: !!motor?.isSneaking,
      running: !!motor?.isRunning,
      grounded: !!motor?.grounded,
      swimming: !!motor?.isPlayerSwimming,
      riding: !!motor?.riding,
      levitating: !!motor?.levitating,
    });
    const clampedDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (clampedDt > 0) {
      _secondAccum += clampedDt;
      while (_secondAccum >= 1.0) {
        _secondAccum -= 1.0;
        emitModEvent('secondTick', { dt: 1 });
      }
    }
  });

  registerPlayerCastListener('__modBridge', (entity, spell, cost) => {
    emitModEvent('playerCast', { entity, spell, cost });
  });
  registerSpellLandedListener('__modBridge', (info) => {
    emitModEvent('spellLanded', info);
  });
  registerPlayerStruckListener('__modBridge', (attacker, target, damage) => {
    emitModEvent('playerStruck', { attacker, target, damage });
  });
  registerPlayerKillListener('__modBridge', (entity, info) => {
    emitModEvent('playerKill', { target: entity, ...info });
  });
  registerTakeListener('__modBridge', (item) => {
    emitModEvent('itemTaken', { item });
  });
  registerSkillRaisedListener('__modBridge', (entity, skillId, newValue) => {
    emitModEvent('skillRaised', { entity, skillId, newValue });
  });
  setMusicTrackObserver((info) => emitModEvent('music:trackChanged', info));
  setModMusicTrackObserver((info) => emitModEvent('music:trackChanged', info));
}

export function getModStatusChips() {
  const out = [];
  for (const [modId, map] of _modStatusChips.entries()) {
    for (const [chipId, def] of map.entries()) {
      out.push({
        key: `mod:${modId}:${chipId}`,
        modId,
        id: chipId,
        ...def,
      });
    }
  }
  return out;
}

export function getModStatusChipsVersion() {
  return _modStatusChipsVersion;
}

/**
 * Remove any active custom effects on `_playerRef` whose mod runtime is no longer loaded.
 */
export function pruneUnloadedModEffects() {
  if (!Array.isArray(_playerRef?.activeEffects)) return;
  _playerRef.activeEffects = _playerRef.activeEffects.filter((a) => effectEntryLoaded(a));
}

/**
 * Recompute entity modifiers and refresh HUD state for the live player entity.
 */
export function refreshModPlayerState() {
  if (!_playerRef) return;
  try {
    computeEntityMods(_playerRef);
    surfacePlayer?.();
  } catch {
    // ignore on partial test mocks
  }
}

/**
 * Clean up all modifiers, HUD chips, rest gates, and console commands registered by a mod.
 * @param {string} modId
 * @param {{ preserveActiveEffects?: boolean }} [opts]
 */
export function cleanupModResources(modId, { preserveActiveEffects = false } = {}) {
  modSettingListeners().delete(modId);
  unregisterModSkills(modId);
  unregisterRuntimeOfferedSpells(modId);
  clearModAnimationsForMod(modId, { origin: 'plugin' });
  clearModAudioForMod(modId, { origin: 'plugin' });
  clearModMusicTracksForMod(modId, { origin: 'plugin' });
  clearModTexturesForMod(modId, { origin: 'plugin' });
  clearModModelsForMod(modId, { origin: 'plugin' });
  for (const [svcKey, svc] of _modServices.entries()) {
    if (svc.modId === modId) _modServices.delete(svcKey);
  }
  const audioChannels = _modAudioChannels.get(modId);
  if (audioChannels) {
    for (const ch of audioChannels) {
      try { audio?.stopChannel?.(ch); } catch { /* ignore */ }
    }
    _modAudioChannels.delete(modId);
  }
  const cleanups = _modCleanups.get(modId);
  if (cleanups) {
    const prevSkip = _skipActiveEffectCleanup;
    _skipActiveEffectCleanup = Boolean(preserveActiveEffects);
    try {
      for (const fn of cleanups) {
        try {
          fn();
        } catch (e) {
          console.warn(`[ModPluginApi] Cleanup error for '${modId}':`, e?.message ?? e);
        }
      }
    } finally {
      _skipActiveEffectCleanup = prevSkip;
    }
    _modCleanups.delete(modId);
  }
  if (_modStatusChips.delete(modId)) {
    _modStatusChipsVersion++;
  }
  refreshModPlayerState();
}

export function setModApiContext({ player = null, world = null } = {}) {
  if (player) _playerRef = player;
  if (world) _worldRef = world;
}

/**
 * Create a scoped API instance for a specific mod.
 * @param {string} modId
 */
export function createModApi(modId) {
  ensureModEngineBridges();

  // Ensure mod save slot is registered with core save system
  if (!_modStorageStore.has(modId)) {
    _modStorageStore.set(modId, {});

    registerModSaveData(modId, {
      newSaveData: () => ({}),
      getSaveData: () => _modStorageStore.get(modId) ?? {},
      restoreSaveData: (savedData) => {
        _modStorageStore.set(modId, savedData ? { ...savedData } : {});
      },
      newGame: () => {
        _modStorageStore.set(modId, {});
      },
    });
  }

  const regModKey = (name) => `mod:${modId}:${String(name ?? 'default')}`;

  return {
    modId,

    log: (...args) => console.log(`[Mod:${modId}]`, ...args),
    warn: (...args) => console.warn(`[Mod:${modId}]`, ...args),

    events: {
      /**
       * @param {string} event
       * @param {Function} handler
       */
      on: (event, handler) => onModEvent(event, handler, modId),
      /**
       * @param {string} event
       * @param {Function} handler
       */
      off: (event, handler) => offModEvent(event, handler),
      /**
       * Emit a mod-namespaced event (`mod:...`). Engine event names are rejected.
       * @param {string} event
       * @param {any} [payload]
       * @returns {boolean}
       */
      emit: (event, payload) => {
        if (typeof event !== 'string' || !event.startsWith('mod:') || event.length <= 4) {
          console.warn(`[Mod:${modId}] Rejected api.events.emit('${String(event)}'): event name must start with 'mod:'.`);
          return false;
        }
        emitModEvent(event, payload);
        return true;
      },
    },

    mods: {
      list: (opts) => listModSnapshots(opts),
      get: (targetModId) => getModSnapshot(targetModId),
      isActive: (targetModId) => Boolean(getModSnapshot(targetModId)?.active),
      /**
       * Register a service interface exposed to other mods via `api.mods.getService(modId, name)`.
       * @param {string} serviceName
       * @param {Record<string, any>|Function} iface
       */
      registerService: (serviceName, iface) => {
        const name = typeof serviceName === 'string' ? serviceName.trim() : '';
        if (!name || iface == null || (typeof iface !== 'object' && typeof iface !== 'function')) {
          throw new TypeError('api.mods.registerService: requires non-empty name and object/function interface.');
        }
        const key = `${modId}:${name}`;
        _modServices.set(key, { modId, serviceName: name, iface });
        const unregister = () => {
          const cur = _modServices.get(key);
          if (cur && cur.iface === iface) _modServices.delete(key);
        };
        addModCleanup(modId, unregister);
        emitModEvent('mod:serviceRegistered', { modId, serviceName: name });
        return unregister;
      },
      /**
       * Look up a service interface registered by an active mod.
       * @param {string} ownerModId
       * @param {string} serviceName
       */
      getService: (ownerModId, serviceName) => {
        if (typeof ownerModId !== 'string' || typeof serviceName !== 'string') return null;
        if (!getModSnapshot(ownerModId)?.active) return null;
        return _modServices.get(`${ownerModId}:${serviceName.trim()}`)?.iface ?? null;
      },
      /**
       * List registered services (all, or scoped to an owner mod).
       * @param {string|null} [ownerModId=null]
       */
      listServices: (ownerModId = null) => {
        const out = [];
        for (const svc of _modServices.values()) {
          if (ownerModId && svc.modId !== ownerModId) continue;
          if (!getModSnapshot(svc.modId)?.active) continue;
          out.push({ modId: svc.modId, serviceName: svc.serviceName });
        }
        return out;
      },
      canReadAssets: (targetModId, relPath = '') => canModReadSharedAssets(modId, targetModId, relPath),
      listFiles: (targetModId, subDir = '') => listSharedModFiles(modId, targetModId, subDir),
      readFile: (targetModId, relPath) => readSharedModFile(modId, targetModId, relPath),
      readJson: (targetModId, relPath) => {
        const raw = readSharedModFile(modId, targetModId, relPath);
        if (raw == null) return null;
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      },
      readFileBytes: (targetModId, relPath) => readSharedModFileBytes(modId, targetModId, relPath),
    },

    player: {
      getEntity: () => _playerRef,
      /**
       * Reduce player fatigue points.
       * @param {number} amount
       */
      damageFatigue: (amount) => {
        if (!_playerRef || !Number.isFinite(amount) || amount <= 0) return;
        const max = getPlayerMaxFatigue(_playerRef);
        const scale = max > 200 ? FATIGUE_MULTIPLIER : 1;
        _playerRef.fatigue = Math.max(0, (_playerRef.fatigue ?? 0) - amount * scale);
        surfacePlayer?.();
      },
      /**
       * Restore player fatigue points up to maximum cap.
       * @param {number} amount
       */
      restoreFatigue: (amount) => {
        if (!_playerRef || !Number.isFinite(amount) || amount <= 0) return;
        const max = getPlayerMaxFatigue(_playerRef);
        const scale = max > 200 ? FATIGUE_MULTIPLIER : 1;
        _playerRef.fatigue = Math.min(max, (_playerRef.fatigue ?? 0) + amount * scale);
        surfacePlayer?.();
      },
      /**
       * Reduce player health points.
       * @param {number} amount
       */
      damageHealth: (amount) => {
        if (!_playerRef || !Number.isFinite(amount) || amount <= 0) return;
        hurtPlayer(_playerRef, amount);
        surfacePlayer?.();
      },
      /**
       * Restore player health points up to maximum cap.
       * @param {number} amount
       */
      heal: (amount) => {
        if (!_playerRef || !Number.isFinite(amount) || amount <= 0) return;
        const max = _playerRef.maxHealth ?? 100;
        _playerRef.health = Math.min(max, (_playerRef.health ?? 0) + amount);
        surfacePlayer?.();
      },
      /**
       * Reduce player magicka / spell points.
       * @param {number} amount
       */
      damageMagicka: (amount) => {
        if (!_playerRef || !Number.isFinite(amount) || amount <= 0) return;
        _playerRef.magicka = Math.max(0, (_playerRef.magicka ?? 0) - amount);
        surfacePlayer?.();
      },
      /**
       * Restore player magicka / spell points up to maximum cap.
       * @param {number} amount
       */
      restoreMagicka: (amount) => {
        if (!_playerRef || !Number.isFinite(amount) || amount <= 0) return;
        const max = _playerRef.maxMagicka ?? _playerRef.stats?.intelligence ?? 100;
        _playerRef.magicka = Math.min(max, (_playerRef.magicka ?? 0) + amount);
        surfacePlayer?.();
      },
      /**
       * Check if player has an active magic effect by key or name.
       * @param {string} effectKey
       * @returns {boolean}
       */
      hasEffect: (effectKey) => {
        if (effectKey === 'resistFrost' && (_playerRef?.resistances?.frost > 0 || _playerRef?.career?.Frost >= 1)) {
          return true;
        }
        const effects = _playerRef?.activeEffects;
        if (!Array.isArray(effects)) return false;
        return effects.some(
          (e) =>
            !e?.ended &&
            (e?.key === effectKey ||
              e?.name === effectKey ||
              e?.kind === effectKey ||
              (effectKey === 'resistFrost' && e?.kind === 'elementalResistance' && e?.element === 1)),
        );
      },
      getVitals: () => {
        const health = _playerRef?.health ?? 0;
        const maxHealth = _playerRef?.maxHealth ?? 100;
        const maxF = getPlayerMaxFatigue(_playerRef);
        const scale = maxF > 200 ? FATIGUE_MULTIPLIER : 1;
        const fatigue = Math.round((_playerRef?.fatigue ?? 0) / scale);
        const maxFatigueDisplay = Math.round(maxF / scale);
        const magicka = _playerRef?.magicka ?? 0;
        const maxMagicka = _playerRef?.maxMagicka ?? _playerRef?.stats?.intelligence ?? 100;
        return {
          health,
          maxHealth,
          fatigue,
          maxFatigue: maxFatigueDisplay,
          rawFatigue: _playerRef?.fatigue ?? 0,
          rawMaxFatigue: maxF,
          magicka,
          maxMagicka,
        };
      },
      getInteractionMode: () => getInteractionMode(),
      setInteractionMode: (mode, { notify = false } = {}) => {
        const ok = setInteractionMode(mode, { source: 'mod' });
        if (ok && notify && typeof setMidScreenText === 'function') {
          setMidScreenText(interactionModeText(mode), 1.2);
        }
        return ok;
      },
      isCrouching: () => _movementState.crouching,
      isSneaking: () => _movementState.sneaking,
      isRunning: () => _movementState.running,
      getMovementState: () => ({ ..._movementState }),
      getGold: () => goldPiecesOf(_playerRef),
      addGold: (amount) => {
        if (!_playerRef || !Number.isFinite(amount)) return goldPiecesOf(_playerRef);
        const next = addGoldPieces(_playerRef, Math.trunc(amount));
        surfacePlayer?.();
        return next;
      },
      getStat: (statName) => (_playerRef ? liveStat(_playerRef, statName) : 0),
      getSkill: (skillId) => (_playerRef ? skillValue(_playerRef, skillId) : 0),
      getEquipped: () => ({ ...(_playerRef?.equip?.slots ?? {}) }),
      giveItem: (item) => {
        if (!_playerRef || !item) return false;
        _playerRef.items = _playerRef.items || [];
        addItem(_playerRef.items, item);
        surfacePlayer?.();
        return true;
      },
    },

    world: {
      getGameMinutes: () => _worldRef?.gameMinutes ?? _playerRef?.lastGameMinutes ?? 0,
      isNight: () => {
        const mins = _worldRef?.gameMinutes ?? _playerRef?.lastGameMinutes ?? 0;
        const hour = Math.floor((mins / 60) % 24);
        return hour >= 20 || hour < 6;
      },
      isInterior: () => !!_worldRef?.isInterior,
      getCurrentBiome: () => _worldRef?.biome ?? 'temperate',
      getWeather: () => ({
        index: currentWeatherEnum(),
        name: currentWeather() ?? 'sunny',
      }),
      isRaining: () => {
        const idx = currentWeatherEnum();
        return idx === 4 || idx === 5;
      },
      isSnowing: () => currentWeatherEnum() === 6,
      getSeason: () => {
        const mins = _worldRef?.gameMinutes ?? _playerRef?.lastGameMinutes ?? 0;
        const month = dateFromClassicMinutes(mins).month;
        if (month === 11 || month <= 1) return 'winter';
        if (month <= 4) return 'spring';
        if (month <= 7) return 'summer';
        return 'autumn';
      },
    },

    ui: {
      /**
       * Display an on-screen HUD popup message.
       * @param {string} text
       */
      notify: (text) => {
        if (typeof hudText === 'function') {
          hudText(text);
        } else {
          console.log(`[HUD Notification]: ${text}`);
        }
      },
      /**
       * Display a prominent mid-screen battle or status line (native HUD text).
       * @param {string} message
       * @param {number} [durationSeconds=1.5]
       */
      showMidScreen: (message, durationSeconds = 1.5) => {
        if (typeof setMidScreenText === 'function') {
          setMidScreenText(message, durationSeconds);
        } else {
          console.log(`[MidScreen Text]: ${message}`);
        }
      },
      /**
       * Translate a localized key through the engine's 26-language text core.
       * @param {string} key
       * @param {string} fallbackEn
       * @param {Record<string, any>} [vars]
       * @returns {string}
       */
      t: (key, fallbackEn, vars) => t(key, fallbackEn, vars),
      /**
       * Create or update a native HUD status chip with hover tooltip description.
       * @param {string} chipId
       * @param {{ name: string, kind?: 'buff'|'debuff'|'set'|'warn'|'danger', foot?: string|null, glyph?: string, meta?: string, lines?: string[], say?: string, tipFoot?: string|null, blink?: boolean }} def
       */
      setStatusChip: (chipId, def) => {
        if (!chipId || !def) return;
        let map = _modStatusChips.get(modId);
        if (!map) {
          map = new Map();
          _modStatusChips.set(modId, map);
        }
        map.set(String(chipId), { ...def });
        _modStatusChipsVersion++;
      },
      /**
       * Remove a mod's HUD status chip.
       * @param {string} chipId
       */
      clearStatusChip: (chipId) => {
        const map = _modStatusChips.get(modId);
        if (map && map.delete(String(chipId))) {
          _modStatusChipsVersion++;
        }
      },
      /**
       * Register a custom UI panel inside Pause / Main Menu -> System -> Mods.
       * @param {{ id: string, label?: string, labelKey?: string, mount: (container: HTMLElement) => (void|(() => void)), unmount?: () => void }} def
       * @returns {() => void}
       */
      registerPanel: (def) => {
        if (!def || typeof def !== 'object' || typeof def.id !== 'string' || !def.id.trim() || typeof def.mount !== 'function') {
          throw new TypeError('api.ui.registerPanel: requires { id: string, mount: Function }.');
        }
        const id = def.id.trim();
        const record = {
          modId,
          id,
          label: typeof def.label === 'string' && def.label.trim() ? def.label.trim() : id,
          labelKey: typeof def.labelKey === 'string' && def.labelKey.trim() ? def.labelKey.trim() : null,
          mount: def.mount,
          unmount: typeof def.unmount === 'function' ? def.unmount : null,
        };
        let map = _modPanels.get(modId);
        if (!map) {
          map = new Map();
          _modPanels.set(modId, map);
        }
        map.set(id, record);
        const unregister = () => {
          _onModPanelUnregistered?.(modId, id);
          const m = _modPanels.get(modId);
          if (m) {
            m.delete(id);
            if (m.size === 0) _modPanels.delete(modId);
          }
        };
        addModCleanup(modId, unregister);
        return unregister;
      },
    },

    animations: {
      parseKf: (bytes, name) => parseKfBytes(bytes, name),
      registerSource: (sourceId, bytesOrParsed, opts) => {
        const res = registerModAnimSource(modId, sourceId, bytesOrParsed, { ...opts, origin: 'plugin' });
        if (res.ok) addModCleanup(modId, () => unregisterModAnimSource(modId, sourceId, { origin: 'plugin' }));
        return res;
      },
      unregisterSource: (sourceId) => unregisterModAnimSource(modId, sourceId, { origin: 'plugin' }),
      listSources: (opts = {}) => listModAnimSources(opts?.all ? null : modId),
      setOverride: (opts) => {
        const res = setModAnimOverride(modId, { ...opts, origin: 'plugin' });
        if (res.ok) {
          addModCleanup(modId, () =>
            clearModAnimOverride(modId, opts?.nativeGroup, { target: opts?.target || 'thirdPerson', origin: 'plugin' }),
          );
        }
        return res;
      },
      clearOverride: (nativeGroup, opts) => clearModAnimOverride(modId, nativeGroup, { ...opts, origin: 'plugin' }),
      getOverrides: (opts = {}) => getModAnimOverrides(opts?.all ? null : modId),
      playOverlay: (opts) => {
        const res = playModAnimOverlay(modId, opts);
        if (res.ok) addModCleanup(modId, () => stopModAnimOverlay(modId, res.id));
        return res;
      },
      stopOverlay: (overlayId) => stopModAnimOverlay(modId, overlayId),
      getState: () => getModAnimRigState(),
      getNativeGroups: (target = 'thirdPerson') => {
        const st = getModAnimRigState();
        return target === 'firstPerson'
          ? [...(st.nativeGroups?.firstPerson ?? [])]
          : [...(st.nativeGroups?.thirdPerson ?? [])];
      },
    },

    audio: {
      play: (soundKeyOrId, volume = 0.8) => {
        const clip = typeof soundKeyOrId === 'string' ? SOUND[soundKeyOrId] : soundKeyOrId;
        if (clip == null) return false;
        try {
          audio?.playOneShot?.(clip, volume);
          return true;
        } catch {
          return false;
        }
      },
      /**
       * Ephemerally decode and play audio bytes (e.g. TTS WAV) without caching in `audio.buffers`.
       * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes
       * @param {{ volume?: number, pitch?: number, channel?: string, interrupt?: boolean }} [opts]
       */
      playBuffer: async (bytes, opts = {}) => {
        if (typeof audio?.playBuffer !== 'function') {
          return { ok: false, error: 'Audio buffer playback is unavailable.' };
        }
        const rawCh = typeof opts?.channel === 'string' && opts.channel.trim() ? opts.channel.trim() : 'default';
        const nsChannel = `mod:${modId}:${rawCh}`;
        let set = _modAudioChannels.get(modId);
        if (!set) {
          set = new Set();
          _modAudioChannels.set(modId, set);
        }
        set.add(nsChannel);
        return audio.playBuffer(bytes, { ...opts, channel: nsChannel });
      },
      /**
       * Stop any active ephemeral audio playback on a mod-scoped channel.
       * @param {string} [channel='default']
       */
      stopChannel: (channel = 'default') => {
        const rawCh = typeof channel === 'string' && channel.trim() ? channel.trim() : 'default';
        audio?.stopChannel?.(`mod:${modId}:${rawCh}`);
      },
      /**
       * Ephemerally decode and play audio bytes at a 3D scene position (HRTF, anti-NaN safe).
       * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes
       * @param {ArrayLike<number>} pos
       * @param {Record<string, any>} [opts]
       */
      play3dBuffer: async (bytes, pos, opts = {}) => {
        if (typeof audio?.play3dBuffer !== 'function') {
          return { ok: false, error: '3D audio buffer playback is unavailable.' };
        }
        const rawCh = typeof opts?.channel === 'string' && opts.channel.trim() ? opts.channel.trim() : null;
        if (rawCh) {
          const nsChannel = `mod:${modId}:${rawCh}`;
          let set = _modAudioChannels.get(modId);
          if (!set) {
            set = new Set();
            _modAudioChannels.set(modId, set);
          }
          set.add(nsChannel);
          return audio.play3dBuffer(bytes, pos, { ...opts, channel: nsChannel });
        }
        return audio.play3dBuffer(bytes, pos, opts);
      },
      /**
       * Register a reusable cached custom sound handle (backed by LRU-64).
       */
      registerSound: (soundId, source, opts = {}) => {
        const res = registerModCustomSound(modId, soundId, source, { ...opts, origin: 'plugin' });
        if (res.ok) addModCleanup(modId, () => unregisterModCustomSound(modId, soundId));
        return res;
      },
      unregisterSound: (soundId) => unregisterModCustomSound(modId, soundId),
      playCustom: (soundId, opts = {}) => playModCustomSound(modId, soundId, opts, audio),
      play3dCustom: (soundId, pos, opts = {}) => play3dModCustomSound(modId, soundId, pos, opts, audio),
      /**
       * Register a priority-sorted DAGGER.SND clip override (one-shots & loops).
       */
      registerClipOverride: (clipOrSpec, bytesOrVariants, opts = {}) => {
        const res = registerModClipOverride(modId, clipOrSpec, bytesOrVariants, { ...opts, origin: 'plugin' });
        if (res.ok) addModCleanup(modId, () => clearModClipOverride(modId, clipOrSpec, { origin: 'plugin' }));
        return res;
      },
      clearClipOverride: (clipOrSpec) => clearModClipOverride(modId, clipOrSpec, { origin: 'plugin' }),
      /**
       * Register a song-name or category streaming music override.
       */
      registerMusicOverride: (spec) => {
        if (!spec || typeof spec !== 'object') return { ok: false, error: 'Invalid music override spec.' };
        if (spec.song && typeof spec.loadBytes === 'function') {
          const ok = registerModMusicTrack(modId, spec.song, spec.loadBytes, {
            priority: spec.priority ?? 100,
            origin: 'plugin',
            fileName: spec.fileName || spec.song,
          });
          if (ok) addModCleanup(modId, () => unregisterModMusicTrack(modId, spec.song, { origin: 'plugin' }));
          return { ok };
        }
        if (spec.category && (Array.isArray(spec.tracks) || spec.track)) {
          const res = registerModMusicCategory(modId, spec.category, spec.tracks ?? spec.track, {
            priority: spec.priority ?? 100,
            origin: 'plugin',
          });
          if (res.ok) addModCleanup(modId, () => clearModMusicCategory(modId, spec.category, { origin: 'plugin' }));
          return res;
        }
        return { ok: false, error: 'Expected { song, loadBytes } or { category, tracks }.' };
      },
      clearMusicOverride: (songOrCategory) => {
        const a = unregisterModMusicTrack(modId, songOrCategory, { origin: 'plugin' });
        const b = clearModMusicCategory(modId, songOrCategory, { origin: 'plugin' });
        return a || b;
      },
      listSoundClips: () => Object.freeze({ ...SOUND }),
    },

    textures: {
      /**
       * Register a single texture override (or custom stand-in icon on archive >= 40000).
       */
      registerOverride: (spec) => {
        if (!spec || !Number.isInteger(spec.archive) || !Number.isInteger(spec.record)) {
          return { ok: false, error: 'archive and record integers are required.' };
        }
        if (spec.standIn === true && spec.archive < MOD_TEXTURE_ARCHIVE_MIN) {
          return { ok: false, error: `standIn archives must be >= ${MOD_TEXTURE_ARCHIVE_MIN}.` };
        }
        const key = textureKey(spec.archive, spec.record, spec.frame ?? 0, spec.map ?? 'Albedo', spec.dye ?? null);
        const modOrder = Math.max(0, getModSnapshot(modId)?.loadOrderIndex ?? 0);
        const count = registerModTextures(
          modId,
          [{ ...spec, src: spec.src || `mod:${modId}:${spec.fileName || key}` }],
          { origin: 'plugin', modOrder },
        );
        if (count === 0) return { ok: false, error: 'Provide bytes or a load() function.' };
        const unregister = () => unregisterModTexture(modId, key, { origin: 'plugin' });
        addModCleanup(modId, unregister);
        return { ok: true, key, unregister };
      },
      /**
       * Scan a mod-local directory for DFU-named `.png` textures and register lazy loaders.
       */
      registerDirectory: (subDir, opts = {}) => {
        const rawSub = typeof subDir === 'string' ? subDir.replace(/\\/g, '/').trim() : '';
        if (rawSub.startsWith('/') || rawSub.split('/').includes('..')) {
          return { ok: false, count: 0, unregister: () => {} };
        }
        const cleanSub = rawSub.replace(/^\/+|\/+$/g, '');
        const files = listModFiles(modId, cleanSub);
        const batch = [];
        const keys = [];
        for (const rel of files) {
          const entry = textureEntry(rel);
          if (!entry) continue;
          const key = textureKey(entry.archive, entry.record, entry.frame, entry.map, entry.dye);
          keys.push(key);
          batch.push({
            archive: entry.archive,
            record: entry.record,
            frame: entry.frame,
            map: entry.map,
            dye: entry.dye,
            fileName: rel,
            src: `mod:${modId}:${rel}`,
            load: () => readModFileBytes(modId, rel),
            priority: opts.priority ?? 100,
            lazy: opts.lazy !== false,
            readOnly: opts.readOnly === true,
          });
        }
        const modOrder = Math.max(0, getModSnapshot(modId)?.loadOrderIndex ?? 0);
        const count = batch.length > 0 ? registerModTextures(modId, batch, { origin: 'plugin', modOrder }) : 0;
        const unregister = () => {
          beginModTextureBatch();
          try {
            for (const k of keys) unregisterModTexture(modId, k, { origin: 'plugin' });
          } finally {
            endModTextureBatch();
          }
        };
        if (count > 0) addModCleanup(modId, unregister);
        return { ok: true, count, unregister };
      },
      unregister: (key) => unregisterModTexture(modId, key, { origin: 'plugin' }),
      clear: () => clearModTexturesForMod(modId, { origin: 'plugin' }),
      parseName: (fileName) => textureEntry(fileName),
      getTierInfo: () => ({
        epoch: textureTierEpoch(),
        modTextureCount: modTextureCount(),
        budgetBytes: bundleBudgetBytes(),
        usedBytes: bundleDecodedBytes(),
        archiveMin: MOD_TEXTURE_ARCHIVE_MIN,
      }),
    },

    models: {
      parseNif: (bytes, name) => parseStaticNifBytes(bytes, name),
      registerPropNif: (sourceId, bytesOrParsed, opts = {}) => {
        let textureResolver = typeof opts.resolveTexture === 'function' ? opts.resolveTexture : null;
        if (!textureResolver && typeof opts.texturesDir === 'string' && opts.texturesDir.trim()) {
          const cleanDir = opts.texturesDir.replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '');
          const exts = ['.dds', '.png', '.webp', '.tga', '.bmp'];
          textureResolver = (texFile) => {
            if (typeof texFile !== 'string' || !texFile.trim()) return null;
            const norm = texFile.replace(/\\/g, '/').toLowerCase().replace(/^\/+/, '');
            if (!norm || norm.split('/').includes('..')) return null;
            const base = norm.slice(norm.lastIndexOf('/') + 1);
            const baseNoExt = base.includes('.') ? base.slice(0, base.lastIndexOf('.')) : base;
            const cands = [
              `${cleanDir}/${base}`,
              ...exts.map((ext) => `${cleanDir}/${baseNoExt}${ext}`),
              `${cleanDir}/${norm}`,
            ];
            for (const cand of cands) {
              if (cand.split('/').includes('..')) continue;
              const bytes = readModFileBytes(modId, cand);
              if (bytes && bytes.byteLength > 0) return { path: cand, bytes };
            }
            return null;
          };
        }
        const res = registerModPropNif(modId, sourceId, bytesOrParsed, {
          textureResolver,
          priority: opts.priority ?? 100,
          origin: 'plugin',
        });
        if (res.ok) addModCleanup(modId, () => unregisterModPropNif(modId, sourceId, { origin: 'plugin' }));
        return res;
      },
      unregisterPropNif: (sourceId) => unregisterModPropNif(modId, sourceId, { origin: 'plugin' }),
      setPropMapping: (opts) => {
        const res = setModPropMapping(modId, { ...opts, origin: 'plugin' });
        if (res.ok) {
          addModCleanup(modId, () => clearModPropMapping(modId, opts?.archive, opts?.record, { origin: 'plugin' }));
        }
        return res;
      },
      clearPropMapping: (archive, record) => clearModPropMapping(modId, archive, record, { origin: 'plugin' }),
      listPropMappings: (opts = {}) => listModPropMappings(opts?.all ? null : modId),
      registerMesh: (modelId, meshOrBuilder, opts = {}) => {
        const res = registerModMesh(modId, modelId, meshOrBuilder, { ...opts, origin: 'plugin' });
        if (res.ok) addModCleanup(modId, () => unregisterModMesh(modId, modelId, { origin: 'plugin' }));
        return res;
      },
      unregisterMesh: (modelId) => unregisterModMesh(modId, modelId, { origin: 'plugin' }),
      registerAlias: (modelId, spec, opts = {}) => {
        const res = registerModAlias(modId, modelId, spec, { ...opts, origin: 'plugin' });
        if (res.ok) addModCleanup(modId, () => unregisterModAlias(modId, modelId, { origin: 'plugin' }));
        return res;
      },
      unregisterAlias: (modelId) => unregisterModAlias(modId, modelId, { origin: 'plugin' }),
    },

    net: {
      /**
       * Perform a strictly loopback-only (127.0.0.1) HTTP request to a port declared in manifest.json `localPorts`.
       * Desktop-only; disabled in online sessions.
       * @param {number} port
       * @param {string} reqPath
       * @param {{ method?: 'GET'|'POST', headers?: Record<string, string>, body?: string|Uint8Array|Record<string, any>, timeoutMs?: number }} [opts]
       */
      fetchLocal: async (port, reqPath, opts = {}) => {
        if (_worldRef?.isOnline || (typeof window !== 'undefined' && /** @type {any} */ (window).__dffOnline)) {
          return { ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: 'Local network requests are disabled in online mode.' };
        }
        const mod = getMod(modId);
        const declared = Array.isArray(/** @type {any} */ (mod?.manifest)?.localPorts)
          ? /** @type {any} */ (mod.manifest).localPorts
          : [];
        if (!Number.isInteger(port) || port < 1024 || port > 65535 || !declared.includes(port)) {
          return { ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: `Port ${port} is not declared in manifest.json localPorts.` };
        }
        const shellMods = typeof window !== 'undefined' ? /** @type {any} */ (window).daggerShell?.mods : null;
        const fetcher = _localFetchBridge
          ?? (typeof shellMods?.fetchLocal === 'function'
            ? (req) => shellMods.fetchLocal(req)
            : null);
        if (!fetcher) {
          return { ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: 'Local service bridge is only available in the desktop app.' };
        }
        const reqHeaders = { ...(opts?.headers || {}) };
        let body = opts?.body ?? null;
        if (body != null && typeof body === 'object' && !(body instanceof Uint8Array) && !(body instanceof ArrayBuffer) && !ArrayBuffer.isView(body)) {
          body = JSON.stringify(body);
          if (!Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-type')) {
            reqHeaders['Content-Type'] = 'application/json';
          }
        }
        const res = await fetcher({
          modId,
          port,
          path: reqPath,
          method: opts?.method || 'GET',
          headers: reqHeaders,
          body,
          timeoutMs: opts?.timeoutMs,
        });
        if (!res || typeof res !== 'object') {
          return { ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: 'Invalid response from local fetch bridge.' };
        }
        const bytes = res.bytes instanceof Uint8Array ? res.bytes : (res.bytes ? new Uint8Array(res.bytes) : new Uint8Array(0));
        const decoder = new TextDecoder();
        return {
          ok: Boolean(res.ok),
          status: Number(res.status) || 0,
          contentType: String(res.contentType || ''),
          error: res.error || null,
          bytes,
          text: () => decoder.decode(bytes),
          json: () => JSON.parse(decoder.decode(bytes)),
        };
      },
    },

    console: {
      register: (name, description, usage, fn) => {
        if (!name || typeof fn !== 'function') return;
        const cmdKey = String(name).toLowerCase();
        const active = activeModCommands();
        active.add(cmdKey);
        if (_consoleBridge) {
          _consoleBridge.registerCommand(name, description ?? '', usage ?? name, fn);
          _consoleBridge.gateConsoleCommand?.(name, () => active.has(cmdKey));
        } else {
          pendingModCommands().push({ name, description: description ?? '', usage: usage ?? name, fn, cmdKey });
        }
        addModCleanup(modId, () => {
          active.delete(cmdKey);
        });
      },
    },

    modifiers: {
      entityFold: (name, fn) => {
        const key = regModKey(name);
        if (typeof fn !== 'function') {
          registerEntityFold(key, null);
          return;
        }
        registerEntityFold(key, (entity) => {
          try {
            return fn(entity) ?? EMPTY_MODS;
          } catch {
            return EMPTY_MODS;
          }
        });
        addModCleanup(modId, () => registerEntityFold(key, null));
        if (_playerRef) {
          try {
            computeEntityMods(_playerRef);
            surfacePlayer?.();
          } catch {}
        }
      },
      weaponBlow: (name, fn) => {
        const key = regModKey(name);
        registerWeaponBlowMod(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerWeaponBlowMod(key, null));
      },
      blowTaken: (name, fn) => {
        const key = regModKey(name);
        registerBlowTakenMod(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerBlowTakenMod(key, null));
      },
      swingPace: (name, fn) => {
        const key = regModKey(name);
        registerSwingPaceMod(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerSwingPaceMod(key, null));
      },
      spellCost: (name, fn) => {
        const key = regModKey(name);
        registerSpellCostMod(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerSpellCostMod(key, null));
      },
      spellFreeCast: (name, fn) => {
        const key = regModKey(name);
        registerSpellFreeCast(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerSpellFreeCast(key, null));
      },
      spellPower: (name, fn) => {
        const key = regModKey(name);
        registerSpellPowerMod(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerSpellPowerMod(key, null));
      },
      spellPierce: (name, fn) => {
        const key = regModKey(name);
        registerSpellPierceMod(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerSpellPierceMod(key, null));
      },
      castSpeed: (name, fn) => {
        const key = regModKey(name);
        registerCastSpeedMod(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerCastSpeedMod(key, null));
      },
      absorption: (name, fn) => {
        const key = regModKey(name);
        registerAbsorptionChance(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerAbsorptionChance(key, null));
      },
      enemyLoot: (name, fn) => {
        const key = regModKey(name);
        registerEnemyLootExtra(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerEnemyLootExtra(key, null));
      },
      tabledLoot: (name, fn) => {
        const key = regModKey(name);
        registerTabledLootHandler(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerTabledLootHandler(key, null));
      },
      containerLoot: (name, fn) => {
        const key = regModKey(name);
        registerContainerLootHandler(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerContainerLootHandler(key, null));
      },
      preventRest: (name, fn, message) => {
        const key = regModKey(name);
        registerModPreventRestCondition(key, fn, message);
        if (typeof fn === 'function') addModCleanup(modId, () => registerModPreventRestCondition(key, null));
      },
      castPayment: (name, fn) => {
        const key = regModKey(name);
        registerCastPaymentMod(key, fn);
        if (typeof fn === 'function') addModCleanup(modId, () => registerCastPaymentMod(key, null));
      },
      refresh: () => {
        if (_playerRef) {
          try {
            computeEntityMods(_playerRef);
            surfacePlayer?.();
          } catch {}
        }
      },
    },

    perks: {
      /**
       * Register a perk definition for this mod.
       * @param {{ id: string, name: string, desc: string, icon?: string, check?: (entity: any) => boolean }} def
       */
      register: (def) => {
        if (!def?.id || !def?.name) return;
        let map = _registeredPerks.get(modId);
        if (!map) {
          map = new Map();
          _registeredPerks.set(modId, map);
        }
        const record = {
          id: String(def.id),
          name: String(def.name),
          desc: String(def.desc ?? ''),
          icon: def.icon ? String(def.icon) : undefined,
          check: typeof def.check === 'function' ? def.check : undefined,
          modId,
        };
        map.set(def.id, record);
        registerPerk(record);
      },

      /**
       * Check if player has unlocked this perk.
       * @param {string} perkId
       * @returns {boolean}
       */
      has: (perkId) => {
        if (_playerRef && hasUnlockedPerk(_playerRef, perkId)) return true;
        const store = _modStorageStore.get(modId) ?? {};
        const unlocked = store._unlockedPerks;
        return Array.isArray(unlocked) && unlocked.includes(perkId);
      },

      /**
       * Unlock a perk for the player.
       * @param {string} perkId
       * @returns {boolean}
       */
      unlock: (perkId) => {
        let store = _modStorageStore.get(modId);
        if (!store) {
          store = {};
          _modStorageStore.set(modId, store);
        }
        const unlocked = Array.isArray(store._unlockedPerks) ? [...store._unlockedPerks] : [];
        let didUnlock = false;
        if (!unlocked.includes(perkId)) {
          unlocked.push(perkId);
          store._unlockedPerks = unlocked;
          didUnlock = true;
        }

        if (_playerRef) {
          if (!Array.isArray(_playerRef.unlockedPerks)) _playerRef.unlockedPerks = [];
          if (!_playerRef.unlockedPerks.includes(perkId)) {
            _playerRef.unlockedPerks.push(perkId);
            didUnlock = true;
          }
        }

        if (didUnlock) {
          try {
            audio?.playOneShot?.(SOUND.ArenaFanfareLevelUp, 0.8);
          } catch {}
          emitModEvent('perk:unlocked', { modId, perkId });
          return true;
        }
        return false;
      },

      /**
       * List all registered perks for this mod along with unlock state.
       */
      getAll: () => {
        const list = getModPerks(modId);
        const store = _modStorageStore.get(modId) ?? {};
        const unlocked = Array.isArray(store._unlockedPerks) ? store._unlockedPerks : [];
        return list.map((p) => ({
          ...p,
          unlocked: unlocked.includes(p.id),
        }));
      },
    },

    skills: {
      /**
       * Register a custom skill owned by this mod.
       * @param {Parameters<typeof registerSkill>[0]} def
       */
      register: (def) => {
        const reg = registerSkill({ ...def, modId });
        if (_playerRef) ensureCustomSkillEntry(_playerRef, reg.id);
        addModCleanup(modId, () => unregisterSkill(reg.id));
        return reg;
      },

      /**
       * Unregister a custom skill owned by this mod.
       * @param {string} id
       */
      unregister: (id) => {
        const def = getSkillDef(id);
        if (!def || def.modId !== modId) return false;
        return unregisterSkill(id);
      },

      /**
       * Live skill value on the active player entity.
       * @param {number | string} id
       */
      getValue: (id) => (_playerRef ? skillValue(_playerRef, id) : 0),

      /**
       * Permanent skill value on the active player entity.
       * @param {number | string} id
       */
      getPermanentValue: (id) => (_playerRef ? permanentSkillValue(_playerRef, id) : 0),

      /**
       * Tally practice uses toward a skill on the active player entity.
       * @param {number | string} id
       * @param {number} [amount]
       */
      tally: (id, amount = 1) => {
        if (_playerRef) tallySkill(_playerRef, id, amount);
      },

      /** @param {string} id */
      getDef: (id) => getSkillDef(id),

      /** @param {unknown} id */
      isActive: (id) => isSkillActive(id),

      /** @param {{ activeOnly?: boolean }} [opts] */
      getAll: (opts) => getAllCustomSkills(opts),

      /**
       * Register a custom enemy language resolver for pacification checks.
       * @param {string} id
       * @param {(entity: any) => number | string | null} fn
       */
      registerLanguage: (id, fn) => {
        const key = `mod:${modId}:${id}`;
        registerEnemyLanguage(key, fn);
        addModCleanup(modId, () => unregisterEnemyLanguage(key));
      },

      /**
       * Register a custom magic effect cost entry keyed by `"type,subType"`.
       * @param {string} effectKey
       * @param {{ skill: number | string, duration?: any, chance?: any, magnitude?: any }} def
       */
      registerEffectCost: (effectKey, def) => {
        const entry = registerCustomEffectCost(effectKey, def);
        addModCleanup(modId, () => unregisterCustomEffectCost(effectKey));
        return entry;
      },
    },

    items: {
      /**
       * Register a custom Use handler for a templateIndex (auto-cleaned when mod disables).
       * @param {number} templateIndex
       * @param {Function} fn
       */
      onUse: (templateIndex, fn) => {
        if (!Number.isInteger(templateIndex) || typeof fn !== 'function') return;
        const wrapped = (item, collection, ctx = {}) => {
          const consume = () => {
            if ((item?.stackCount ?? 1) > 1) {
              item.stackCount -= 1;
            } else if (Array.isArray(collection)) {
              const idx = collection.indexOf(item);
              if (idx >= 0) collection.splice(idx, 1);
            }
          };
          try {
            const res = fn(item, collection, { ...ctx, consume });
            if (typeof res === 'string') return { kind: 'text', text: res };
            if (res && typeof res === 'object' && res.kind) return res;
            return { kind: 'handled' };
          } catch (err) {
            console.warn(`[ModPluginApi] items.onUse error in '${modId}' for template ${templateIndex}:`, err?.message ?? err);
            return { kind: 'text', text: 'Nothing happens.' };
          }
        };
        const prevHandler = itemUseHandler(templateIndex);
        registerItemUseHandler(templateIndex, wrapped);
        addModCleanup(modId, () => {
          if (itemUseHandler(templateIndex) === wrapped) {
            registerItemUseHandler(templateIndex, prevHandler);
          }
        });
      },
      /**
       * Mint and give a template-backed item (custom or vanilla) to the player.
       * @param {number} templateIndex
       * @param {{ count?: number, group?: string }} [opts]
       */
      give: (templateIndex, { count = 1, group } = {}) => {
        if (!_playerRef || !templateByIndex(templateIndex)) return null;
        const meta = getModCustomItemMeta(templateIndex);
        const item = mintCondition(
          setItemFields({
            group: group || meta?.group || 'MiscItems',
            templateIndex,
            ...(count > 1 ? { stackCount: count } : {}),
          }),
        );
        _playerRef.items = _playerRef.items || [];
        addItem(_playerRef.items, item);
        surfacePlayer?.();
        return item;
      },
      /**
       * Mint and give a specific legendary item (mod-defined or built-in) to the player.
       * @param {string} legendaryId
       * @param {{ templateIndex?: number, group?: string, material?: number }} [opts]
       */
      giveLegendary: (legendaryId, { templateIndex, group, material } = {}) => {
        const rec = getModLegendaryRecord(legendaryId) ?? legendaryById(legendaryId);
        if (!_playerRef || !rec) return null;
        const tpl = templateIndex ?? rec.templates?.[0] ?? 135;
        const base = mintCondition(
          setItemFields({
            group: group ?? rec.group,
            templateIndex: tpl,
            ...(material != null ? { material } : {}),
          }),
        );
        applyRarity(base, 'legendary', Math.random, [rec]);
        _playerRef.items = _playerRef.items || [];
        addItem(_playerRef.items, base);
        surfacePlayer?.();
        return base;
      },
    },

    spells: {
      /**
       * Look up a mod-registered spell record by index.
       * @param {number} spellIndex
       */
      get: (spellIndex) => getModSpellRecord(spellIndex),
      /**
       * Check if the player's spellbook already contains a spell with this index.
       * @param {number} spellIndex
       */
      has: (spellIndex) =>
        Array.isArray(_playerRef?.spells) && _playerRef.spells.some((s) => s?.index === spellIndex),
      /**
       * Grant a mod-defined (or custom) spell to the player's spellbook.
       * @param {number|Record<string, any>} spellIndexOrObj
       */
      grant: (spellIndexOrObj) => {
        const rec =
          typeof spellIndexOrObj === 'number' ? getModSpellRecord(spellIndexOrObj) : spellIndexOrObj;
        if (!_playerRef || !rec) return false;
        _playerRef.spells = _playerRef.spells || [];
        const already = _playerRef.spells.some(
          (s) =>
            (Number.isInteger(rec.index) && rec.index >= 0 && s?.index === rec.index) ||
            (rec.name && s?.name === rec.name),
        );
        if (already) return false;
        const copy = structuredClone(rec);
        copy.modSpell = true;
        _playerRef.spells.push(copy);
        surfacePlayer?.();
        return true;
      },
      /**
       * Register a custom/mod spell effect across Spellmaker, cost table, runtime, HUD tooltips, and save/load.
       * @param {Record<string, any>} def
       */
      registerEffect: (def) => {
        if (!def || typeof def !== 'object') {
          throw new TypeError('api.spells.registerEffect: definition must be an object.');
        }
        let key;
        const hasNumeric = Number.isInteger(def.type) && def.type >= 0;
        if (hasNumeric) {
          const sub = Number.isInteger(def.subType) ? def.subType : 255;
          key = `${def.type},${sub}`;
        } else {
          const rawId = typeof def.id === 'string' && def.id.trim() ? def.id.trim() : typeof def.key === 'string' ? def.key.trim() : '';
          if (!rawId) throw new TypeError('api.spells.registerEffect: id or type is required.');
          key = rawId.includes(':') ? rawId : `${modId}:${rawId}`;
          if (!isCustomStringEffectKey(key)) {
            throw new TypeError(`api.spells.registerEffect: invalid effect id "${key}".`);
          }
        }
        const kind = typeof def.kind === 'string' && def.kind.trim() ? def.kind.trim() : key;
        const group = def.group || def.schoolName || modId;
        const subgroup = def.subgroup || def.name || '';
        const targetMode = def.targetMode === 'self' || def.targetMode === 'other' ? def.targetMode : 'all';
        const magicOnly = def.magicOnly !== undefined ? Boolean(def.magicOnly) : true;
        const beneficial = Boolean(def.beneficial);
        const tags = Array.isArray(def.tags) ? def.tags : [];

        registerCustomSpellEffect({
          key,
          type: hasNumeric ? def.type : -1,
          subType: hasNumeric ? (Number.isInteger(def.subType) ? def.subType : 255) : -1,
          group,
          getGroup: typeof def.getGroup === 'function' ? def.getGroup : null,
          subgroup,
          getSubgroup: typeof def.getSubgroup === 'function' ? def.getSubgroup : null,
          supports: Array.isArray(def.supports) ? def.supports : [],
          craftable: def.craftable !== undefined ? Boolean(def.craftable) : true,
          isActive: typeof def.isActive === 'function' ? def.isActive : null,
          descriptionLines: def.descriptionLines ?? null,
          targetMode,
          magicOnly,
          beneficial,
          tags,
        });
        addModCleanup(modId, () => unregisterCustomSpellEffect(key));

        if (def.school != null) {
          const costDef = {
            skill: def.school,
            ...(def.cost && typeof def.cost === 'object' ? def.cost : {}),
          };
          registerCustomEffectCost(key, costDef);
          addModCleanup(modId, () => unregisterCustomEffectCost(key));
        }

        registerCustomEffectRuntime(key, {
          ...def,
          key,
          kind,
          magicOnly,
          beneficial,
          tags,
        });
        addModCleanup(modId, () => {
          unregisterCustomEffectRuntime(key);
          if (!_skipActiveEffectCleanup && Array.isArray(_playerRef?.activeEffects)) {
            _playerRef.activeEffects = _playerRef.activeEffects.filter(
              (a) => a && a.customEffectKey !== key && !(isCustomStringEffectKey(kind) && a.kind === kind),
            );
          }
        });

        if (def.endable) {
          registerEndableKind(kind);
          addModCleanup(modId, () => unregisterEndableKind(kind));
        }
        if (typeof def.statusTip === 'function') {
          registerStatusTip(kind, def.statusTip);
          addModCleanup(modId, () => unregisterStatusTip(kind));
        }
        if (beneficial) {
          registerBeneficialEffectKey(key);
          addModCleanup(modId, () => unregisterBeneficialEffectKey(key));
        }

        return { key, kind };
      },
      /**
       * Programmatically offer a mod spell at guild/temple spell vendors (auto-cleaned on mod disable).
       * @param {Record<string, any>} spellDef
       */
      registerOffered: (spellDef) => {
        if (!spellDef || typeof spellDef !== 'object') return null;
        const rec = spellDef.effects?.[0] && 'durationBase' in spellDef.effects[0]
          ? { ...structuredClone(spellDef), modSpell: true, modId }
          : spellRecordFromJson({ ...spellDef, modSpell: true, modId });
        registerRuntimeOfferedSpell(modId, rec);
        return rec;
      },
    },

    effects: {
      has: (entity, keyOrKind) =>
        Array.isArray(entity?.activeEffects) &&
        entity.activeEffects.some((a) => a && !a.ended && (a.kind === keyOrKind || a.customEffectKey === keyOrKind)),
      get: (entity, keyOrKind) =>
        (Array.isArray(entity?.activeEffects)
          ? entity.activeEffects.find((a) => a && !a.ended && (a.kind === keyOrKind || a.customEffectKey === keyOrKind))
          : null) ?? null,
      hasTag: (entity, tag) =>
        Array.isArray(entity?.activeEffects) &&
        entity.activeEffects.some((a) => a && !a.ended && Array.isArray(a.tags) && a.tags.includes(tag)),
      findByTag: (entity, tag) =>
        Array.isArray(entity?.activeEffects)
          ? entity.activeEffects.filter((a) => a && !a.ended && Array.isArray(a.tags) && a.tags.includes(tag))
          : [],
      remove: (entity, keyOrKind) => {
        if (!Array.isArray(entity?.activeEffects)) return 0;
        let removed = 0;
        entity.activeEffects = entity.activeEffects.filter((a) => {
          if (a && (a.kind === keyOrKind || a.customEffectKey === keyOrKind)) {
            a.ended = true;
            removed++;
            return false;
          }
          return true;
        });
        if (removed > 0 && entity === _playerRef) {
          try {
            computeEntityMods(_playerRef);
            surfacePlayer?.();
          } catch {}
        }
        return removed;
      },
      removeByTag: (entity, tag) => {
        if (!Array.isArray(entity?.activeEffects)) return 0;
        let removed = 0;
        entity.activeEffects = entity.activeEffects.filter((a) => {
          if (a && Array.isArray(a.tags) && a.tags.includes(tag)) {
            a.ended = true;
            removed++;
            return false;
          }
          return true;
        });
        if (removed > 0 && entity === _playerRef) {
          try {
            computeEntityMods(_playerRef);
            surfacePlayer?.();
          } catch {}
        }
        return removed;
      },
      cure: (entity, kind) => {
        if (!entity) return 0;
        let count = 0;
        if (kind === 'bleed') {
          if (clearBleed(entity)) count++;
          if (Array.isArray(entity.activeEffects)) {
            entity.activeEffects = entity.activeEffects.filter((a) => {
              if (a && Array.isArray(a.tags) && a.tags.includes('bleed')) {
                a.ended = true;
                count++;
                return false;
              }
              return true;
            });
          }
          return count;
        }
        if (hasActiveEffect(entity, kind)) {
          cureAllOfKind(entity, kind);
          count++;
        }
        return count;
      },
      apply: (target, effectKey, opts = {}) => applyCustomEffectDirect(target, effectKey, opts),
    },

    entities: {
      classify: (entity) => {
        if (!entity) {
          return {
            isPlayer: false,
            isUndead: false,
            isWerecreature: false,
            isDaedra: false,
            isConstruct: false,
            isLiving: false,
            group: ENEMY_GROUPS.None,
            hp: 0,
            maxHp: 0,
            hpPct: 0,
          };
        }
        const isMonsterCareer = !entity.isPlayer && !entity.isClass && entity.careerIndex !== undefined;
        const group = isMonsterCareer ? enemyEntityGroup(entity.careerIndex) : ENEMY_GROUPS.None;
        const ro = entity?.racialOverride && !entity.racialOverride.ended ? entity.racialOverride : null;
        const roKind = typeof ro === 'string' ? ro : ro ? (ro.racial || ro.kind) : null;
        const isUndead =
          Boolean(entity.isUndead) ||
          entity.affinity === 'Undead' ||
          roKind === 'vampirism' ||
          roKind === 'lichdom' ||
          roKind === 'ancient_lichdom' ||
          group === ENEMY_GROUPS.Undead;
        const isWerecreature =
          Boolean(entity.isWerecreature) ||
          entity.affinity === 'Werecreature' ||
          roKind === 'lycanthropy' ||
          (isMonsterCareer &&
            (entity.careerIndex === 9 || entity.careerIndex === 14 ||
              (group === ENEMY_GROUPS.Animals && entity.minMetalToHit >= 2)));
        const isDaedra = Boolean(entity.isDaedra) || entity.affinity === 'Daedra' || group === ENEMY_GROUPS.Daedra;
        const isConstruct =
          Boolean(entity.isConstruct) ||
          Boolean(entity.isClockwork) ||
          entity.affinity === 'Construct' ||
          (isMonsterCareer && entity.careerIndex >= 35 && entity.careerIndex <= 38);
        const hp = Number(entity.health ?? 0);
        const maxHp = Math.max(1, Number(entity.maxHealth ?? entity.rawMaxHealth ?? (hp > 0 ? hp : 100)));
        return {
          isPlayer: Boolean(entity.isPlayer),
          isUndead,
          isWerecreature,
          isDaedra,
          isConstruct,
          isLiving: !isUndead && !isConstruct,
          group,
          hp,
          maxHp,
          hpPct: Math.max(0, Math.min(1, hp / maxHp)),
        };
      },
    },

    settings: {
      /**
       * Read a declared mod setting value (with manifest default & coercion).
       * @param {string} key
       * @returns {any}
       */
      get: (key) => getModSetting(modId, key),
      /**
       * Update a declared mod setting value and notify listeners.
       * @param {string} key
       * @param {any} value
       * @returns {any}
       */
      set: (key, value) => {
        const next = setModSetting(modId, key, value);
        notifyModSettingChanged(modId, key, next);
        return next;
      },
      /**
       * Return an object of all declared settings for this mod.
       * @returns {Record<string, any>}
       */
      getAll: () => {
        const out = {};
        for (const s of getModSettingsSchema(modId)) {
          if (s?.key) out[s.key] = getModSetting(modId, s.key);
        }
        return out;
      },
      /**
       * Subscribe to live MCM setting changes for this mod.
       * Supports `onChange(fn)` or `onChange(key, fn)`. Returns an unsubscribe function.
       * @param {string|Function} keyOrFn
       * @param {Function} [maybeFn]
       * @returns {() => void}
       */
      onChange: (keyOrFn, maybeFn) => {
        const hasKey = typeof keyOrFn === 'string';
        const targetKey = hasKey ? keyOrFn : null;
        const fn = hasKey ? maybeFn : keyOrFn;
        if (typeof fn !== 'function') return () => {};
        let set = modSettingListeners().get(modId);
        if (!set) {
          set = new Set();
          modSettingListeners().set(modId, set);
        }
        const entry = { key: targetKey, fn };
        set.add(entry);
        return () => set.delete(entry);
      },
    },

    onCleanup: (fn) => {
      if (typeof fn === 'function') addModCleanup(modId, fn);
    },

    files: {
      /**
       * Read a UTF-8 file strictly inside this mod's folder.
       * @param {string} relPath
       * @returns {string|null}
       */
      read: (relPath) => {
        if (typeof relPath !== 'string' || !relPath.trim()) return null;
        const clean = relPath.replace(/\\/g, '/').trim();
        if (clean.startsWith('/') || clean.split('/').includes('..')) return null;
        return readModFile(modId, clean);
      },
      /**
       * Read and parse a JSON file strictly inside this mod's folder.
       * @param {string} relPath
       * @returns {any}
       */
      readJson: (relPath) => {
        if (typeof relPath !== 'string' || !relPath.trim()) return null;
        const clean = relPath.replace(/\\/g, '/').trim();
        if (clean.startsWith('/') || clean.split('/').includes('..')) return null;
        const raw = readModFile(modId, clean);
        if (raw == null) return null;
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      },
      /**
       * Read a binary file strictly inside this mod's folder.
       * @param {string} relPath
       * @returns {Uint8Array|null}
       */
      readBytes: (relPath) => {
        if (typeof relPath !== 'string' || !relPath.trim()) return null;
        const clean = relPath.replace(/\\/g, '/').trim();
        if (clean.startsWith('/') || clean.split('/').includes('..')) return null;
        return readModFileBytes(modId, clean);
      },
      /**
       * List relative POSIX file paths strictly inside this mod's folder.
       * @param {string} [subDir='']
       * @returns {string[]}
       */
      list: (subDir = '') => {
        if (subDir != null && typeof subDir !== 'string') return [];
        const clean = String(subDir ?? '').replace(/\\/g, '/').trim();
        if (clean.startsWith('/') || clean.split('/').includes('..')) return [];
        return listModFiles(modId, clean);
      },
    },

    storage: {
      /**
       * Retrieve a value from the mod's persistent save data.
       * @param {string} key
       * @param {any} [defaultValue=null]
       */
      get: (key, defaultValue = null) => {
        const data = _modStorageStore.get(modId);
        return data?.[key] !== undefined ? data[key] : defaultValue;
      },
      /**
       * Store a value in the mod's persistent save data.
       * @param {string} key
       * @param {any} value
       */
      set: (key, value) => {
        let data = _modStorageStore.get(modId);
        if (!data) {
          data = {};
          _modStorageStore.set(modId, data);
        }
        data[key] = value;
      },
    },
  };
}

/**
 * Reset all mod API storage state (for testing).
 */
export function _resetModPluginApi() {
  for (const modId of [..._modCleanups.keys()]) {
    cleanupModResources(modId);
  }
  _modCleanups.clear();
  _modServices.clear();
  _modStatusChips.clear();
  _modStatusChipsVersion++;
  _modPanels.clear();
  for (const channels of _modAudioChannels.values()) {
    for (const ch of channels) {
      try { audio?.stopChannel?.(ch); } catch { /* ignore */ }
    }
  }
  _modAudioChannels.clear();
  _localFetchBridge = null;
  _resetModAnimationRegistry();
  _resetModAudioRegistry();
  _resetModMusicTracks();
  _resetModTextures();
  _resetModModelRegistry();
  activeModCommands().clear();
  pendingModCommands().length = 0;
  modSettingListeners().clear();
  clearModPreventRestConditions();
  _movementState = {
    crouching: false,
    sneaking: false,
    running: false,
    grounded: true,
    swimming: false,
    riding: false,
    levitating: false,
  };
  _secondAccum = 0;
  _modStorageStore.clear();
  _registeredPerks.clear();
  clearDynamicPerks();
  _playerRef = null;
  _worldRef = null;
}

