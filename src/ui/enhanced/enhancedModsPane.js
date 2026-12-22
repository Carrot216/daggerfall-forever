// DFF ENHANCED MODS PANE
//
// Native in-game Mod Manager pane for Daggerfall Forever.
// Provides:
// - Discovery list with live status toggles (Enabled / Disabled) in Main Menu
// - Load Order reordering (Move Up / Down) in Main Menu
// - Live Mini-MCM settings in both Main Menu and Pause Menu
// - Direct door to open the local Mods directory
// - Full localization through textManager `t()`

import {
  discoverMods,
  isModsInitialized,
  getDiscoveredMods,
  setModEnabled,
  setModLoadOrder,
  getModSettingsSchema,
  getModSetting,
  setModSetting,
  resetModSettings,
  getModDependencies,
  getModDependencyError,
  normalizeSharedAssets,
} from '../../systems/mods/modRegistry.js';
import { syncModData, isModDataSynced } from '../../systems/mods/modDataSync.js';
import {
  loadActiveModPlugins,
  reloadActiveModPlugins,
  hasPendingActivePlugins,
  getPluginLoadGeneration,
  getPluginError,
} from '../../systems/mods/modPluginLoader.js';
import { getModPerks, getModPanels, setModPanelUnmountHook, notifyModSettingChanged } from '../../systems/mods/modPluginApi.js';
import { getUnlockedPerks } from '../../systems/perks/perkRegistry.js';
import { playerEntity } from '../../characters/playerEntity.js';
import { t } from '../../systems/textManager.js';

const _expandedSettingsMods = new Set();
const _expandedPanels = new Set();
/** @type {Map<string, { unmount: (() => void) | null, container: HTMLElement }>} */
const _mountedPanels = new Map();

function unmountPanelKey(key) {
  const rec = _mountedPanels.get(key);
  if (!rec) return;
  _mountedPanels.delete(key);
  if (typeof rec.unmount === 'function') {
    try {
      rec.unmount();
    } catch (err) {
      console.warn('[ModsPane] Panel unmount error:', err?.message ?? err);
    }
  }
}

export function unmountActiveModPanels() {
  for (const key of [..._mountedPanels.keys()]) {
    unmountPanelKey(key);
  }
}

export function releaseModsPane() {
  unmountActiveModPanels();
  _expandedPanels.clear();
}

setModPanelUnmountHook((modId, panelId) => {
  const key = `${modId}:${panelId}`;
  unmountPanelKey(key);
  _expandedPanels.delete(key);
});

const el = (tag, cls, txt) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt != null) n.textContent = txt;
  return n;
};

/**
 * Render the Native Mods Manager into the enhanced menu body.
 * @param {HTMLElement} body
 * @param {Function} rerender
 * @param {{ pause?: boolean, online?: boolean, isCurrent?: () => boolean }} [opts]
 */
export function drawModsPane(body, rerender, opts = {}) {
  const { pause = false, online = false, isCurrent = () => true } = opts || {};
  const structureLocked = Boolean(pause || online);
  unmountActiveModPanels();

  body.classList.add('wide');
  if (!isModsInitialized()) discoverMods();
  if (!isModDataSynced()) syncModData();

  if (hasPendingActivePlugins()) {
    const gen = getPluginLoadGeneration();
    void loadActiveModPlugins().finally(() => {
      if (gen === getPluginLoadGeneration() && isCurrent() && typeof rerender === 'function') {
        rerender();
      }
    });
  }

  const triggerReloadAndRerender = () => {
    const gen = getPluginLoadGeneration() + 1;
    void reloadActiveModPlugins().finally(() => {
      if (gen === getPluginLoadGeneration() && isCurrent() && typeof rerender === 'function') {
        rerender();
      }
    });
  };

  // 1. Header Card with actions
  const topCard = el('div', 'card');
  topCard.append(el('h3', null, t('menu.mods.title', 'Mod Manager')));
  topCard.append(
    el(
      'p',
      'meta',
      t('menu.mods.blurb', 'Manage native mods and execution load order. Changes take effect safely.')
    )
  );

  if (online) {
    topCard.append(
      el(
        'p',
        'meta mod-pause-notice',
        t('menu.mods.onlineNotice', 'Online mode: local mods cannot be changed during an online session.')
      )
    );
  } else if (pause) {
    topCard.append(
      el(
        'p',
        'meta mod-pause-notice',
        t(
          'menu.mods.pauseNotice',
          'In-game mode: mod settings apply live. Enabling, disabling, or reordering mods is available from the Main Menu.'
        )
      )
    );
  }

  const topActs = el('div', 'acts');
  const openFolderBtn = el('button', 'act', t('menu.mods.openFolder', 'Open Mods Folder'));
  openFolderBtn.type = 'button';
  openFolderBtn.onclick = () => {
    if (typeof window !== 'undefined' && window.daggerShell?.mods?.openFolder) {
      window.daggerShell.mods.openFolder();
    } else {
      alert(t('menu.mods.webFolderNotice', 'Mods folder is located in your application data directory.'));
    }
  };
  const rescanBtn = el('button', 'act', t('menu.mods.rescan', 'Rescan'));
  rescanBtn.type = 'button';
  if (structureLocked) {
    rescanBtn.disabled = true;
    rescanBtn.title = t('menu.mods.toggleLocked', 'Change in Main Menu');
  } else {
    rescanBtn.onclick = () => {
      discoverMods();
      syncModData();
      triggerReloadAndRerender();
    };
  }
  topActs.append(openFolderBtn, rescanBtn);
  topCard.append(topActs);
  body.append(topCard);

  // 2. Mod List
  const mods = getDiscoveredMods();

  if (mods.length === 0) {
    const emptyCard = el('div', 'card');
    emptyCard.append(
      el('p', 'meta', t('menu.mods.empty', 'No mods found. Place mod folders into the Mods directory.'))
    );
    body.append(emptyCard);
    return;
  }

  const listContainer = el('div', 'mods-list');

  mods.forEach((mod, index) => {
    const card = el('div', 'card mod-card');

    // Header row: Checkbox + Title + Version + Author
    const headerRow = el('div', 'mod-header-row');
    const titleArea = el('div', 'mod-title-area');

    // Toggle Checkbox
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'mod-enable-checkbox';
    toggle.checked = !!mod.enabled;
    if (structureLocked) {
      toggle.disabled = true;
      toggle.title = t('menu.mods.toggleLocked', 'Change in Main Menu');
    } else {
      toggle.title = mod.enabled ? t('menu.mods.enabled', 'Enabled') : t('menu.mods.disabled', 'Disabled');
      toggle.onchange = () => {
        setModEnabled(mod.id, toggle.checked);
        syncModData();
        triggerReloadAndRerender();
      };
    }

    const titleText = `${mod.manifest?.name || mod.id}${mod.manifest?.version ? ` v${mod.manifest.version}` : ''}`;
    const h3 = el('h3', 'mod-title', titleText);

    titleArea.append(toggle, h3);

    // Tags (Data / Script)
    const tags = el('div', 'mod-tags');

    if (mod.manifest?.data && Object.keys(mod.manifest.data).length > 0) {
      tags.append(el('span', 'mod-tag tag-data', 'Data'));
    }

    if (mod.manifest?.entry) {
      tags.append(el('span', 'mod-tag tag-script', 'Script'));
    }

    const rawPorts = /** @type {any} */ (mod.manifest)?.localPorts;
    const localPorts = Array.isArray(rawPorts)
      ? rawPorts.filter((p) => Number.isInteger(p) && p >= 1024 && p <= 65535)
      : [];
    if (localPorts.length > 0) {
      tags.append(el('span', 'mod-tag tag-local-port', `Localhost ${localPorts.map((p) => `:${p}`).join(', ')}`));
    }

    const sharedAssets = normalizeSharedAssets(mod.manifest);
    if (sharedAssets.enabled) {
      tags.append(el('span', 'mod-tag tag-shared-assets', t('menu.mods.sharedAssets', 'Shared Assets')));
    }

    headerRow.append(titleArea, tags);
    card.append(headerRow);

    // Author & Description
    if (mod.manifest?.author) {
      card.append(el('p', 'meta mod-author', `${t('menu.mods.byAuthor', 'By')} ${mod.manifest.author}`));
    }
    if (mod.manifest?.description) {
      card.append(el('p', 'mod-desc', mod.manifest.description));
    }

    const reqDeps = getModDependencies(mod.id).filter((d) => !d.optional);
    if (reqDeps.length > 0) {
      card.append(el('p', 'meta mod-deps', `${t('menu.mods.requires', 'Requires')}: ${reqDeps.map((d) => d.id).join(', ')}`));
    }

    if (mod.error) {
      card.append(el('p', 'meta mod-manifest-error', `${t('menu.mods.error', 'Error')}: ${mod.error}`));
    }

    const depErr = getModDependencyError(mod.id);
    if (depErr) {
      card.append(el('p', 'meta mod-dep-error', `${t('menu.mods.depError', 'Dependency error')}: ${depErr}`));
    }

    const runtimeErr = getPluginError(mod.id);
    if (runtimeErr) {
      card.append(
        el('p', 'meta mod-runtime-error', `${t('menu.mods.scriptError', 'Script error')}: ${runtimeErr}`)
      );
    }

    // Perks / Milestones registered by mod
    const perks = getModPerks(mod.id);
    if (perks && perks.length > 0) {
      const perksBox = el('div', 'mod-perks-box');
      const title = el('div', 'meta mod-perks-title', t('menu.mods.perks', 'Perks:'));
      perksBox.append(title);

      perks.forEach((p) => {
        const isUnlocked = playerEntity ? getUnlockedPerks(playerEntity).includes(p.id) : false;
        const item = el(
          'div',
          `mod-perk-item${isUnlocked ? ' is-unlocked' : ''}`,
          `${isUnlocked ? '★ [UNLOCKED]' : '☆ [LOCKED]'} ${p.name}: ${p.desc}`
        );
        perksBox.append(item);
      });
      card.append(perksBox);
    }

    // Load Order controls (Move Up / Down in Main Menu) & Settings toggle
    const actRow = el('div', 'acts mod-actions');

    if (!structureLocked && index > 0) {
      const upBtn = el('button', 'act', t('menu.mods.up', '▲ Move Up'));
      upBtn.type = 'button';
      upBtn.onclick = () => {
        const order = mods.map((m) => m.id);
        const temp = order[index - 1];
        order[index - 1] = order[index];
        order[index] = temp;
        setModLoadOrder(order);
        syncModData();
        triggerReloadAndRerender();
      };
      actRow.append(upBtn);
    }

    if (!structureLocked && index < mods.length - 1) {
      const downBtn = el('button', 'act', t('menu.mods.down', '▼ Move Down'));
      downBtn.type = 'button';
      downBtn.onclick = () => {
        const order = mods.map((m) => m.id);
        const temp = order[index + 1];
        order[index + 1] = order[index];
        order[index] = temp;
        setModLoadOrder(order);
        syncModData();
        triggerReloadAndRerender();
      };
      actRow.append(downBtn);
    }

    const schema = getModSettingsSchema(mod.id);
    if (schema.length > 0) {
      const settingsBtn = el('button', 'act mod-settings-btn', `⚙ ${t('menu.mods.settings', 'Settings')}`);
      settingsBtn.type = 'button';
      settingsBtn.onclick = () => {
        if (_expandedSettingsMods.has(mod.id)) _expandedSettingsMods.delete(mod.id);
        else _expandedSettingsMods.add(mod.id);
        rerender();
      };
      actRow.append(settingsBtn);
    }

    const panels = mod.enabled && !online ? getModPanels(mod.id) : [];
    for (const panel of panels) {
      const pKey = `${mod.id}:${panel.id}`;
      const pLabel = panel.labelKey ? t(panel.labelKey, panel.label) : panel.label;
      const panelBtn = el('button', 'act mod-panel-btn', `◫ ${pLabel}`);
      panelBtn.type = 'button';
      panelBtn.onclick = () => {
        if (_expandedPanels.has(pKey)) _expandedPanels.delete(pKey);
        else _expandedPanels.add(pKey);
        rerender();
      };
      actRow.append(panelBtn);
    }

    if (actRow.children.length > 0) {
      card.append(actRow);
    }

    if (schema.length > 0 && _expandedSettingsMods.has(mod.id)) {
      const settingsBox = el('div', 'mod-settings-box');

      for (const setting of schema) {
        if (!setting?.key) continue;
        const row = el('div', 'mod-setting-row');
        const labelWrap = el('div', 'mod-setting-label-wrap');
        const labelText = setting.labelKey
          ? t(setting.labelKey, setting.label || setting.key)
          : (setting.label || setting.key);
        labelWrap.append(el('div', 'mod-setting-label', labelText));

        const descText = setting.descriptionKey
          ? t(setting.descriptionKey, setting.description || '')
          : (setting.description || '');
        if (descText) {
          labelWrap.append(el('div', 'meta mod-setting-desc', descText));
        }
        row.append(labelWrap);

        const currentVal = getModSetting(mod.id, setting.key);
        const ctrlWrap = el('div', 'mod-setting-control');

        if (setting.type === 'boolean') {
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.className = 'mod-setting-checkbox';
          input.checked = Boolean(currentVal);
          input.disabled = online;
          if (!online) {
            input.onchange = () => {
              const next = setModSetting(mod.id, setting.key, Boolean(input.checked));
              notifyModSettingChanged(mod.id, setting.key, next);
            };
          }
          ctrlWrap.append(input);
        } else if (setting.type === 'number') {
          const input = document.createElement('input');
          input.type = 'range';
          input.className = 'mod-setting-range';
          if (setting.min !== undefined) input.min = String(setting.min);
          if (setting.max !== undefined) input.max = String(setting.max);
          if (setting.step !== undefined) input.step = String(setting.step);
          input.value = String(currentVal);
          input.disabled = online;
          const valSpan = el('span', 'mod-setting-val', String(currentVal));
          if (!online) {
            input.oninput = () => {
              const next = setModSetting(mod.id, setting.key, Number(input.value));
              valSpan.textContent = String(next);
              notifyModSettingChanged(mod.id, setting.key, next);
            };
            input.onchange = () => {
              const next = setModSetting(mod.id, setting.key, Number(input.value));
              valSpan.textContent = String(next);
              notifyModSettingChanged(mod.id, setting.key, next);
            };
          }
          ctrlWrap.append(input, valSpan);
        } else if (setting.type === 'select') {
          const select = document.createElement('select');
          select.className = 'mod-setting-select';
          const opts = Array.isArray(setting.options) ? setting.options : [];
          for (const opt of opts) {
            const optVal = opt && typeof opt === 'object' ? opt.value : opt;
            const optLabel =
              opt && typeof opt === 'object'
                ? opt.labelKey
                  ? t(opt.labelKey, opt.label || String(optVal))
                  : opt.label || String(optVal)
                : String(opt);
            const optEl = document.createElement('option');
            optEl.value = String(optVal);
            optEl.textContent = optLabel;
            select.append(optEl);
          }
          select.value = String(currentVal);
          select.disabled = online;
          if (!online) {
            select.onchange = () => {
              const next = setModSetting(mod.id, setting.key, select.value);
              notifyModSettingChanged(mod.id, setting.key, next);
            };
          }
          ctrlWrap.append(select);
        }

        row.append(ctrlWrap);
        settingsBox.append(row);
      }

      const resetBtn = el('button', 'act mod-settings-reset', t('menu.mods.resetDefaults', 'Reset to defaults'));
      resetBtn.type = 'button';
      resetBtn.disabled = online;
      if (!online) {
        resetBtn.onclick = () => {
          const defaults = resetModSettings(mod.id);
          for (const [k, v] of Object.entries(defaults)) {
            notifyModSettingChanged(mod.id, k, v);
          }
          rerender();
        };
      }
      settingsBox.append(resetBtn);
      card.append(settingsBox);
    }

    for (const panel of panels) {
      const pKey = `${mod.id}:${panel.id}`;
      if (!_expandedPanels.has(pKey)) continue;
      const panelBox = el('div', 'mod-custom-panel');
      panelBox.dataset.modId = mod.id;
      panelBox.dataset.panelId = panel.id;
      try {
        const ret = panel.mount(panelBox);
        const cleanup = typeof ret === 'function' ? ret : panel.unmount;
        _mountedPanels.set(pKey, { unmount: cleanup ?? null, container: panelBox });
      } catch (err) {
        const msg = err?.message ? String(err.message) : String(err);
        panelBox.replaceChildren(
          el('div', 'mod-panel-error', t('menu.mods.panelError', 'Mod panel failed to load: {error}', { error: msg }))
        );
      }
      card.append(panelBox);
    }

    listContainer.append(card);
  });

  body.append(listContainer);

  // All Perks provided by installed mods summary card
  const perksCard = el('div', 'card mod-all-perks-card');
  perksCard.append(el('h3', null, t('menu.mods.allPerksTitle', 'All Perks Added by Mods')));
  perksCard.append(
    el('p', 'meta', t('menu.mods.allPerksDesc', 'Milestone feats registered by currently enabled mods.'))
  );

  const installedMods = getDiscoveredMods();
  let totalPerksFound = 0;

  installedMods.forEach((m) => {
    const livePerks = getModPerks(m.id);
    const manifestPerks =
      !m.enabled && Array.isArray(/** @type {any} */ (m.manifest)?.perks)
        ? /** @type {any} */ (m.manifest).perks
        : [];
    const perks = livePerks.length > 0 ? livePerks : manifestPerks;
    if (!perks || perks.length === 0) return;
    const isModActive = !!m.enabled;

    perks.forEach((p) => {
      totalPerksFound++;
      const row = el('div', `mod-perk-item mod-perk-summary${isModActive ? ' is-active' : ' is-inactive'}`);

      const head = el('div', 'mod-perk-head');
      const headMain = el('div', 'mod-perk-head-main');
      headMain.append(
        el('strong', 'mod-perk-name', p.name),
        el('span', 'meta mod-perk-badge', ` (${m.manifest?.name || m.id}) `)
      );
      const statusBadge = el('span', 'mod-perk-status', isModActive ? '[ENABLED]' : '[DISABLED]');
      head.append(headMain, statusBadge);

      const desc = el('div', 'meta mod-perk-desc', p.desc || (/** @type {any} */ (p)).description || '');
      row.append(head, desc);
      perksCard.append(row);
    });
  });

  if (totalPerksFound === 0) {
    perksCard.append(
      el('p', 'meta mod-perks-empty', t('menu.mods.noPerksFound', 'No enabled mods currently provide perks.'))
    );
  }

  body.append(perksCard);
}
