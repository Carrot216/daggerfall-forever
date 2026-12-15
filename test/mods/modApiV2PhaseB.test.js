// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNif } from '../../src/formats/morrowind/mwNifFile.js';
import { buildSkeleton } from '../../src/formats/morrowind/mwSkin.js';
import {
  parseKfBytes,
  resolveModAnimPick,
  hasModAnimationGroup,
  stepAndSelectModOverlay,
  _resetModAnimationRegistry,
} from '../../src/systems/mods/modAnimationRegistry.js';
import {
  registerVirtualMod,
  discoverMods,
  setModEnabled,
  _resetModRegistry,
} from '../../src/systems/mods/modRegistry.js';
import { syncModData, _resetModDataSync } from '../../src/systems/mods/modDataSync.js';
import {
  createModApi,
  cleanupModResources,
  _resetModPluginApi,
} from '../../src/systems/mods/modPluginApi.js';
import {
  drawModsPane,
  unmountActiveModPanels,
  releaseModsPane,
} from '../../src/ui/enhanced/enhancedModsPane.js';

const ARMIDLE = new Uint8Array(readFileSync(new URL('../fixtures/mw/armidle.kf', import.meta.url)));
const ARMSKEL = new Uint8Array(readFileSync(new URL('../fixtures/mw/armskel.nif', import.meta.url)));
const XFIXTURE_KF = new Uint8Array(readFileSync(new URL('../fixtures/mw/xfixture.kf', import.meta.url)));
const SKEL = buildSkeleton(parseNif(ARMSKEL));

class MockElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.className = '';
    this.textContent = '';
    this.children = [];
    this.dataset = {};
    this.disabled = false;
    this.checked = false;
    this.type = '';
    this.title = '';
    this.onclick = null;
    this.onchange = null;
    this.classList = {
      add: (c) => {
        this.className += (this.className ? ' ' : '') + c;
      },
    };
  }
  append(...nodes) {
    for (const n of nodes) {
      if (n != null) this.children.push(n);
    }
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  querySelectorAll(cls) {
    const out = [];
    const want = cls.startsWith('.') ? cls.slice(1) : cls;
    const walk = (el) => {
      if (!el || typeof el !== 'object') return;
      const classes = String(el.className || '').split(/\s+/);
      if (classes.includes(want)) out.push(el);
      for (const ch of el.children || []) walk(ch);
    };
    walk(this);
    return out;
  }
}

test('parseKfBytes: parses valid Morrowind .kf bytes and safely rejects corrupt/empty input', () => {
  const ok = parseKfBytes(ARMIDLE, 'armidle.kf');
  assert.equal(ok.ok, true);
  assert.ok(ok.groups.includes('idle'));
  assert.ok(ok.trackMap instanceof Map && ok.trackMap.size > 0);
  assert.ok(Array.isArray(ok.keys) && ok.keys.length > 0);

  const empty = parseKfBytes(new Uint8Array(0));
  assert.equal(empty.ok, false);
  assert.ok(typeof empty.error === 'string' && empty.error.length > 0);

  const corrupt = parseKfBytes(new Uint8Array([1, 2, 3, 4, 5]));
  assert.equal(corrupt.ok, false);
  assert.ok(typeof corrupt.error === 'string' && corrupt.error.length > 0);
});

test('api.animations: registerSource, priority overrides, overlays, and cleanupModResources', () => {
  _resetModPluginApi();
  _resetModAnimationRegistry();

  const apiLow = createModApi('anim-low');
  const apiHigh = createModApi('anim-high');

  const reg1 = apiLow.animations.registerSource('pack-low', ARMIDLE, { target: 'thirdPerson', priority: 50 });
  assert.equal(reg1.ok, true);
  assert.ok(reg1.groups.includes('idle'));

  const reg2 = apiHigh.animations.registerSource('pack-high', ARMIDLE, { target: 'both', priority: 200 });
  assert.equal(reg2.ok, true);

  // Override priority arbitration
  assert.equal(
    apiLow.animations.setOverride({ nativeGroup: 'walkforward', sourceId: 'pack-low', group: 'idle', target: 'thirdPerson', priority: 50 }).ok,
    true,
  );
  assert.equal(
    apiHigh.animations.setOverride({ nativeGroup: 'walkforward', sourceId: 'pack-high', group: 'idle', target: 'thirdPerson', priority: 200 }).ok,
    true,
  );

  assert.equal(hasModAnimationGroup('thirdPerson', 'walkforward'), true);
  assert.equal(hasModAnimationGroup('firstPerson', 'walkforward'), false);

  const pick = resolveModAnimPick('thirdPerson', 'walkforward', SKEL, { loopFallback: true, loopCount: Infinity });
  assert.ok(pick);
  assert.equal(pick.source.modId, 'anim-high');

  // Clear higher override -> falls back to lower override
  assert.equal(apiHigh.animations.clearOverride('walkforward', { target: 'thirdPerson' }), true);
  const pick2 = resolveModAnimPick('thirdPerson', 'walkforward', SKEL, { loopFallback: true, loopCount: Infinity });
  assert.ok(pick2);
  assert.equal(pick2.source.modId, 'anim-low');

  // Non-looping overlay advances and auto-completes
  const ov = apiLow.animations.playOverlay({
    sourceId: 'pack-low',
    group: 'idle',
    target: 'thirdPerson',
    layer: 'upper',
    looping: false,
    priority: 150,
  });
  assert.equal(ov.ok, true);
  const frame1 = stepAndSelectModOverlay('thirdPerson', 0.01, SKEL);
  assert.ok(frame1);
  assert.equal(frame1.layer, 'upper');
  assert.ok(frame1.trackMap instanceof Map);

  // Step past end -> non-looping overlay prunes itself
  const frameDone = stepAndSelectModOverlay('thirdPerson', 100, SKEL);
  assert.equal(frameDone, null);

  // Incompatible .kf tracks do not match ARMSKEL
  const bad = apiLow.animations.registerSource('xfix', XFIXTURE_KF, { target: 'thirdPerson', priority: 999 });
  assert.equal(bad.ok, true);
  apiLow.animations.setOverride({ nativeGroup: 'runforward', sourceId: 'xfix', group: bad.groups[0], target: 'thirdPerson' });
  assert.equal(resolveModAnimPick('thirdPerson', 'runforward', SKEL, {}), null);

  // Cross-mod inspection ({ all: true }) exposes all mods' sources and overrides
  const allSources = apiLow.animations.listSources({ all: true });
  assert.ok(allSources.some((s) => s.modId === 'anim-low'));
  assert.ok(allSources.some((s) => s.modId === 'anim-high'));
  assert.ok(apiHigh.animations.listSources().every((s) => s.modId === 'anim-high'));

  const allOverrides = apiHigh.animations.getOverrides({ all: true });
  assert.equal(apiHigh.animations.getOverrides().length, 0);
  assert.ok(allOverrides.some((o) => o.modId === 'anim-low'));

  // Cleanup removes all mod registrations
  cleanupModResources('anim-low');
  cleanupModResources('anim-high');
  assert.equal(apiLow.animations.listSources().length, 0);
  assert.equal(apiLow.animations.getOverrides().length, 0);
  assert.equal(hasModAnimationGroup('thirdPerson', 'walkforward'), false);

  const fpArmSrc = readFileSync('src/combat/fpArm.js', 'utf8');
  assert.match(fpArmSrc, /let lastModAnimVer = getModAnimationVersion\(\);/);
  const modVerIdx = fpArmSrc.indexOf('if (modVer !== lastModAnimVer)');
  const refreshMvIdx = fpArmSrc.indexOf('refreshMovement(cam, dt, inJump);');
  assert.ok(modVerIdx > 0 && refreshMvIdx > modVerIdx, 'modVer check must run before refreshMovement');

  _resetModPluginApi();
});

test('ModDataSync: data.animations in manifest.json loads and cleans up on disable', () => {
  _resetModPluginApi();
  _resetModDataSync();
  _resetModRegistry();

  registerVirtualMod(
    {
      id: 'data-anim-mod',
      name: 'Data Anim Mod',
      version: '1.0.0',
      enabled: true,
      data: { animations: 'animations.json' },
    },
    {
      'animations.json': JSON.stringify({
        sources: [{ id: 'custom-idle', file: 'anims/armidle.kf', target: 'thirdPerson', priority: 120 }],
        overrides: [{ nativeGroup: 'idleswim', source: 'custom-idle', group: 'idle', target: 'thirdPerson', priority: 120 }],
      }),
      'anims/armidle.kf': ARMIDLE,
    },
  );
  discoverMods();
  syncModData();

  assert.equal(hasModAnimationGroup('thirdPerson', 'idleswim'), true);
  const pick = resolveModAnimPick('thirdPerson', 'idleswim', SKEL, { loopFallback: true });
  assert.ok(pick);
  assert.equal(pick.source.modId, 'data-anim-mod');

  // Disabling mod & resyncing cleans up data-driven animations
  setModEnabled('data-anim-mod', false);
  syncModData();
  assert.equal(hasModAnimationGroup('thirdPerson', 'idleswim'), false);

  _resetModDataSync();
  _resetModRegistry();
  _resetModPluginApi();
});

test('api.ui.registerPanel: renders in Mods pane, handles mount errors safely, and guarantees unmount lifecycle', () => {
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {any} */ ({
    createElement: (tag) => new MockElement(tag),
  });

  try {
    _resetModPluginApi();
    _resetModDataSync();
    _resetModRegistry();
    releaseModsPane();

    registerVirtualMod(
      { id: 'panel-mod', name: 'Panel Mod', version: '1.0.0', enabled: true },
      {},
    );
    discoverMods();
    syncModData();

    const api = createModApi('panel-mod');
    let mountCount = 0;
    let unmountCount = 0;

    api.ui.registerPanel({
      id: 'workspace',
      label: 'Workspace',
      mount: (container) => {
        mountCount++;
        const el = new MockElement('div');
        el.textContent = 'Mounted Workspace';
        container.append(el);
        return () => {
          unmountCount++;
        };
      },
    });

    api.ui.registerPanel({
      id: 'broken',
      label: 'Broken',
      mount: () => {
        throw new Error('boom-panel');
      },
    });

    const body = new MockElement('div');
    const rerender = () => {
      body.children = [];
      drawModsPane(/** @type {any} */ (body), rerender, { pause: true, online: false });
    };

    rerender();
    const panelBtns = body.querySelectorAll('.mod-panel-btn');
    assert.equal(panelBtns.length, 2);
    assert.equal(mountCount, 0);

    // Expand 'workspace' panel
    panelBtns[0].onclick();
    assert.equal(mountCount, 1);
    assert.equal(unmountCount, 0);
    assert.equal(body.querySelectorAll('.mod-custom-panel').length, 1);

    // Rerender unmounts previous instance before remounting
    rerender();
    assert.equal(unmountCount, 1);
    assert.equal(mountCount, 2);

    // Expand 'broken' panel -> caught cleanly, renders .mod-panel-error
    body.querySelectorAll('.mod-panel-btn')[1].onclick();
    assert.equal(body.querySelectorAll('.mod-panel-error').length, 1);

    // unmountActiveModPanels & releaseModsPane clean up
    unmountActiveModPanels();
    assert.equal(unmountCount, 3);
    releaseModsPane();

    // Online mode hides custom panels
    const onlineBody = new MockElement('div');
    drawModsPane(/** @type {any} */ (onlineBody), () => {}, { pause: true, online: true });
    assert.equal(onlineBody.querySelectorAll('.mod-panel-btn').length, 0);

    cleanupModResources('panel-mod');
  } finally {
    releaseModsPane();
    _resetModPluginApi();
    _resetModDataSync();
    _resetModRegistry();
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
