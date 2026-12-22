import test from 'node:test';
import assert from 'node:assert/strict';

import {
  registerVirtualMod,
  setModLoadOrder,
  setModEnabled,
  discoverMods,
  getActiveMods,
  getModDependencyError,
  compareSemver,
  _resetModRegistry,
} from '../../src/systems/mods/modRegistry.js';
import {
  registerVirtualPluginHandler,
  loadActiveModPlugins,
  reloadActiveModPlugins,
  registerModReloadHook,
  getPluginError,
  _resetModPluginLoader,
} from '../../src/systems/mods/modPluginLoader.js';
import {
  createModApi,
  _resetModPluginApi,
} from '../../src/systems/mods/modPluginApi.js';
import { _resetModEventBus } from '../../src/systems/mods/modEventBus.js';

function resetAll() {
  _resetModPluginLoader();
  _resetModPluginApi();
  _resetModEventBus();
  _resetModRegistry();
}

test('Pass 1: compareSemver handles basic, v-prefixed, and prerelease strings', () => {
  assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('v1.2.3', '1.2.3'), 0);
  assert.equal(compareSemver('1.2.0', '1.10.0'), -1);
  assert.equal(compareSemver('2.0.0-beta.1', '1.9.9'), 1);
  assert.equal(compareSemver('1.0', '1.0.0'), 0);
  assert.equal(compareSemver('', '1.0.0'), -1);
});

test('Pass 1: topological sort orders dependencies before dependents and preserves user order tie-breaks', () => {
  resetAll();
  registerVirtualMod({ id: 'indep-a', name: 'Indep A', version: '1.0.0' });
  registerVirtualMod({ id: 'daedra-sub', name: 'Sub', version: '1.0.0', dependencies: ['daedra-core'] });
  registerVirtualMod({ id: 'daedra-core', name: 'Core', version: '1.2.0' });
  registerVirtualMod({ id: 'indep-b', name: 'Indep B', version: '1.0.0' });

  setModLoadOrder(['indep-a', 'daedra-sub', 'daedra-core', 'indep-b']);
  discoverMods();

  const order = getActiveMods().map((m) => m.id);
  assert.ok(order.indexOf('daedra-core') < order.indexOf('daedra-sub'));
  assert.ok(order.indexOf('indep-a') < order.indexOf('indep-b'));
  assert.equal(getModDependencyError('daedra-sub'), null);
});

test('Pass 1: missing, disabled, minVersion mismatch, optional deps, and cycles behave cleanly', () => {
  resetAll();
  registerVirtualMod({ id: 'ok-mod', name: 'OK', version: '1.0.0' });
  registerVirtualMod({ id: 'core-old', name: 'Core Old', version: '0.9.0' });
  registerVirtualMod({ id: 'disabled-dep', name: 'Disabled', version: '1.0.0', enabled: false });
  registerVirtualMod({ id: 'needs-missing', name: 'Missing', version: '1.0.0', dependencies: ['ghost-mod'] });
  registerVirtualMod({ id: 'needs-disabled', name: 'Needs Disabled', version: '1.0.0', dependencies: ['disabled-dep'] });
  registerVirtualMod({ id: 'needs-newer', name: 'Needs Newer', version: '1.0.0', dependencies: [{ id: 'core-old', minVersion: '1.0.0' }] });
  registerVirtualMod({ id: 'opt-only', name: 'Opt', version: '1.0.0', optionalDependencies: ['ghost-mod', 'ok-mod'] });
  registerVirtualMod({ id: 'cyc-a', name: 'Cycle A', version: '1.0.0', dependencies: ['cyc-b'] });
  registerVirtualMod({ id: 'cyc-b', name: 'Cycle B', version: '1.0.0', dependencies: ['cyc-a'] });

  discoverMods();
  const active = getActiveMods().map((m) => m.id);

  assert.ok(active.includes('ok-mod'));
  assert.ok(active.includes('core-old'));
  assert.ok(active.includes('opt-only'));
  assert.ok(active.indexOf('ok-mod') < active.indexOf('opt-only'));

  assert.ok(!active.includes('needs-missing'));
  assert.match(getModDependencyError('needs-missing') || '', /ghost-mod/);
  assert.ok(!active.includes('needs-disabled'));
  assert.match(getModDependencyError('needs-disabled') || '', /disabled-dep/);
  assert.ok(!active.includes('needs-newer'));
  assert.match(getModDependencyError('needs-newer') || '', />= 1\.0\.0/);

  assert.ok(!active.includes('cyc-a'));
  assert.ok(!active.includes('cyc-b'));
  assert.match(getModDependencyError('cyc-a') || '', /Circular/);
  assert.match(getModDependencyError('cyc-b') || '', /Circular/);

  // Enabling previously disabled dep immediately resolves without overwriting mod.error
  setModEnabled('disabled-dep', true);
  assert.ok(getActiveMods().map((m) => m.id).includes('needs-disabled'));
  assert.equal(getModDependencyError('needs-disabled'), null);
});

test('Pass 1: cascading plugin init failure skips dependent mods', async () => {
  resetAll();
  registerVirtualMod({ id: 'daedra-core', name: 'Core', version: '1.0.0' });
  registerVirtualMod({ id: 'daedra-sub', name: 'Sub', version: '1.0.0', dependencies: ['daedra-core'] });
  registerVirtualMod({ id: 'other-mod', name: 'Other', version: '1.0.0' });
  discoverMods();

  let subRan = false;
  let otherRan = false;
  registerVirtualPluginHandler('daedra-core', () => {
    throw new Error('boom core');
  });
  registerVirtualPluginHandler('daedra-sub', () => {
    subRan = true;
  });
  registerVirtualPluginHandler('other-mod', () => {
    otherRan = true;
  });

  await loadActiveModPlugins();
  assert.equal(subRan, false);
  assert.equal(otherRan, true);
  assert.match(getPluginError('daedra-core') || '', /boom core/);
  assert.match(getPluginError('daedra-sub') || '', /daedra-core/);
});

test('Pass 1: api.mods snapshots, services, opt-in sharedAssets, reload hooks, and scoped events.emit', async () => {
  resetAll();
  registerVirtualMod(
    { id: 'daedra-core', name: 'Core', version: '1.0.0', daedra: { role: 'core' } },
    {},
  );
  registerVirtualMod(
    {
      id: 'daedra-pack',
      name: 'Pack',
      version: '1.0.0',
      dependencies: ['daedra-core'],
      sharedAssets: { allow: ['daedra-core'], dirs: ['assets', 'audio'] },
    },
    {
      'assets/index.json': '{"ok":true}',
      'audio/hello.txt': 'wave',
      'private/secret.txt': 'nope',
    },
  );
  registerVirtualMod(
    { id: 'stranger-mod', name: 'Stranger', version: '1.0.0' },
    {},
  );
  discoverMods();

  const eventsSeen = [];
  let coreIndexed = null;
  let strangerDenied = null;
  let engineEmitBlocked = null;
  let serviceSawSub = null;
  const hooks = [];
  const unhook = registerModReloadHook({
    onBegin: () => hooks.push('begin'),
    onEnd: () => hooks.push('end'),
  });

  registerVirtualPluginHandler('daedra-core', (api) => {
    const snap = api.mods.get('daedra-pack');
    assert.ok(Object.isFrozen(snap));
    assert.equal(snap.active, true);
    assert.equal(api.mods.canReadAssets('daedra-pack', 'assets/index.json'), true);
    assert.equal(api.mods.canReadAssets('daedra-pack', 'private/secret.txt'), false);
    assert.equal(api.mods.canReadAssets('daedra-pack', '../daedra-core/manifest.json'), false);

    assert.deepEqual(api.mods.listFiles('daedra-pack').sort(), ['assets/index.json', 'audio/hello.txt']);
    assert.deepEqual(api.mods.readJson('daedra-pack', 'assets/index.json'), { ok: true });
    assert.equal(api.mods.readFile('daedra-pack', 'private/secret.txt'), null);
    assert.ok(api.mods.readFileBytes('daedra-pack', 'audio/hello.txt') instanceof Uint8Array);

    api.events.on('mod:daedra:ready', (p) => eventsSeen.push(p));
    api.mods.registerService('core', { version: '1.0.0', indexed: true });
    coreIndexed = api.mods.getService('daedra-core', 'core');

    // Engine event emit must be rejected
    engineEmitBlocked = api.events.emit('playerKill', { fake: true });
  });

  registerVirtualPluginHandler('stranger-mod', (api) => {
    strangerDenied = {
      can: api.mods.canReadAssets('daedra-pack', 'assets/index.json'),
      list: api.mods.listFiles('daedra-pack'),
      read: api.mods.readFile('daedra-pack', 'assets/index.json'),
    };
    const svc = api.mods.getService('daedra-core', 'core');
    serviceSawSub = Boolean(svc?.indexed);
    assert.equal(api.events.emit('mod:daedra:ready', { from: 'stranger' }), true);
  });

  await loadActiveModPlugins();

  assert.equal(coreIndexed?.indexed, true);
  assert.equal(serviceSawSub, true);
  assert.equal(engineEmitBlocked, false);
  assert.deepEqual(strangerDenied, { can: false, list: [], read: null });
  assert.deepEqual(eventsSeen, [{ from: 'stranger' }]);

  await reloadActiveModPlugins();
  assert.deepEqual(hooks, ['begin', 'end']);
  unhook();

  // Cleanup clears services when owner mod is disabled
  const checkApi = createModApi('stranger-mod');
  setModEnabled('daedra-core', false);
  assert.equal(checkApi.mods.getService('daedra-core', 'core'), null);
});
