import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  magicEffectRecords,
  ARM_RECORDS_VERSION,
} from '../../../src/formats/morrowind/mwFirstPerson.js';
import {
  MW_EFFECT,
  CUSTOM_KEY_TO_MW,
  mwEffectOf,
  mwEffectsOfSpell,
} from '../../../src/formats/morrowind/mwSpellFx.js';
import {
  MAX_BOLT_LIGHTS,
  BOLT_LIGHT_RANGE,
  createBoltLightPool,
  collectBoltLights,
} from '../../../src/scenes/hostMagic.js';
import { withPlayerLights, playerLightColors } from '../../../src/scenes/magicCandle.js';
import { lightIdOf } from '../../../src/render/lightId.js';
import {
  mwSpellIconRoster,
  mwSpellIconByPath,
  mwSpellIconPictureByPath,
  _resetMwSpellIconsForTests,
} from '../../../src/ui/spell/mwSpellIcons.js';
import { hotbarEntryForSpell } from '../../../src/systems/quickslots.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import { getPref, setPref } from '../../../src/systems/uiPrefs.js';

function buildMgefBytes({ index, icon, csnd = '', bsnd = '', hsnd = '', asnd = '' }) {
  const subs = [];
  const pushSub = (name, buf) => subs.push({ name, buf });
  const zbuf = (str) => Buffer.from(`${str}\0`, 'latin1');

  const indx = Buffer.alloc(4);
  indx.writeInt32LE(index, 0);
  pushSub('INDX', indx);

  const medt = Buffer.alloc(36);
  medt.writeInt32LE(1, 0);
  medt.writeInt32LE(0x200, 8);
  medt.writeInt32LE(255, 12);
  medt.writeInt32LE(128, 16);
  medt.writeInt32LE(32, 20);
  medt.writeFloatLE(1.5, 28);
  pushSub('MEDT', medt);

  if (icon) pushSub('ITEX', zbuf(icon));
  if (csnd) pushSub('CSND', zbuf(csnd));
  if (bsnd) pushSub('BSND', zbuf(bsnd));
  if (hsnd) pushSub('HSND', zbuf(hsnd));
  if (asnd) pushSub('ASND', zbuf(asnd));

  const subBytes = subs.map(({ name, buf }) => {
    const h = Buffer.alloc(8);
    h.write(name, 0, 4, 'latin1');
    h.writeUInt32LE(buf.length, 4);
    return Buffer.concat([h, buf]);
  });
  const payload = Buffer.concat(subBytes);
  const recHdr = Buffer.alloc(16);
  recHdr.write('MGEF', 0, 4, 'latin1');
  recHdr.writeUInt32LE(payload.length, 4);
  return new Uint8Array(Buffer.concat([recHdr, payload]));
}

test('Stage 2: readMagicEffect extracts ITEX icon and CSND/BSND/HSND/ASND sounds (ARM_RECORDS_VERSION >= 7)', () => {
  assert.ok(ARM_RECORDS_VERSION >= 7);
  const bytes = buildMgefBytes({
    index: 14,
    icon: 's\\Tx_S_fire_dmg.tga',
    csnd: 'destruction cast',
    bsnd: 'fire bolt',
    hsnd: 'fire hit',
    asnd: 'fire area',
  });
  const recs = magicEffectRecords(bytes);
  assert.equal(recs.length, 1);
  assert.equal(recs[0].icon, 's/tx_s_fire_dmg.tga');
  assert.equal(recs[0].castSound, 'destruction cast');
  assert.equal(recs[0].boltSound, 'fire bolt');
  assert.equal(recs[0].hitSound, 'fire hit');
  assert.equal(recs[0].areaSound, 'fire area');
});

test('Stage 2: DF_TO_MW and CUSTOM_KEY_TO_MW map Necromancy, Chronomancy, Conjuration & all Expanded Spells', () => {
  // Necromancy (47..56)
  for (let t = 47; t <= 56; t++) {
    assert.ok(Number.isInteger(mwEffectOf({ type: t, subType: 255 })), `Necromancy type ${t}`);
  }
  assert.equal(mwEffectOf({ type: 47, subType: 255 }), MW_EFFECT.SummonBonewalker);
  assert.equal(mwEffectOf({ type: 56, subType: 255 }), MW_EFFECT.SummonGreaterBonewalker);

  // Chronomancy (57..62)
  assert.equal(mwEffectOf({ type: 57, subType: 255 }), MW_EFFECT.FortifyAttack);
  assert.equal(mwEffectOf({ type: 58, subType: 255 }), MW_EFFECT.Burden);
  assert.equal(mwEffectOf({ type: 59, subType: 255 }), MW_EFFECT.Paralyze);
  assert.equal(mwEffectOf({ type: 60, subType: 255 }), MW_EFFECT.Recall);
  assert.equal(mwEffectOf({ type: 61, subType: 255 }), MW_EFFECT.Reflect);
  assert.equal(mwEffectOf({ type: 62, subType: 255 }), MW_EFFECT.AlmsiviIntervention);

  // Conjuration (63..66)
  assert.equal(mwEffectOf({ type: 63, subType: 255 }), MW_EFFECT.SummonScamp);
  assert.equal(mwEffectOf({ type: 64, subType: 0 }), MW_EFFECT.BoundDagger);
  assert.equal(mwEffectOf({ type: 64, subType: 5 }), MW_EFFECT.BoundSpear);
  assert.equal(mwEffectOf({ type: 64, subType: 7 }), MW_EFFECT.BoundLongbow);
  assert.equal(mwEffectOf({ type: 65, subType: 255 }), MW_EFFECT.BoundLongbow);
  assert.equal(mwEffectOf({ type: 66, subType: 255 }), MW_EFFECT.SummonStormAtronach);

  // Expanded Lore Spells
  assert.equal(mwEffectOf({ key: 'dff:weakness_element' }, 0), MW_EFFECT.WeaknessToFire);
  assert.equal(mwEffectOf({ key: 'dff:weakness_element' }, 1), MW_EFFECT.WeaknessToFrost);
  assert.equal(mwEffectOf({ key: 'dff:elemental_weapon' }, 3), MW_EFFECT.ShockDamage);
  assert.equal(mwEffectOf({ key: 'dff:elemental_cloak' }, 0), MW_EFFECT.FireShield);
  for (const key of Object.keys(CUSTOM_KEY_TO_MW)) {
    assert.equal(mwEffectOf({ key }, 4), CUSTOM_KEY_TO_MW[key]);
  }

  // Empty trailing slots `{ type: -1, subType: -1 }` are filtered out
  assert.deepEqual(
    mwEffectsOfSpell({
      element: 0,
      effects: [{ key: 'dff:weakness_element' }, { type: -1, subType: -1 }, { type: -1, subType: -1 }],
    }),
    [MW_EFFECT.WeaknessToFire],
  );
});

test('Stage 2: collectBoltLights caps at 4 nearest bolts, uses adoptLight, guards NaNs, and reuses zero-GC pool', () => {
  const pool = createBoltLightPool();
  const out = [];
  assert.equal(pool.length, MAX_BOLT_LIGHTS);
  for (const l of pool) assert.ok(lightIdOf(l) > 0, 'each pooled light registered via adoptLight');

  const eye = [0, 0, 0];
  const missiles = [
    { pos: [100, 0, 0], mwBolt: { colour: [1, 0, 0] } },
    { pos: [2, 0, 0], mwBolt: { colour: [0, 1, 0] } },
    { pos: [NaN, 0, 0], mwBolt: { colour: [1, 1, 1] } }, // invalid NaN skipped
    { pos: [5, 0, 0], spell: { element: 1 } }, // fallback frost
    { pos: [1, 0, 0], dead: true, mwBolt: { colour: [1, 1, 1] } }, // dead skipped
    { pos: [3, 0, 0], arrow: true }, // arrows skipped
    { pos: [4, 0, 0], mwBolt: { colour: [0.2, 0.4, 1.0] } },
    { pos: [1.5, 0, 0], mwBolt: { colour: [1.0, 0.5, 0.0] } },
    { pos: [10, 0, 0], mwBolt: { colour: [0.5, 0.5, 0.5] } },
  ];

  collectBoltLights(missiles, eye, pool, out, { enabled: true });
  assert.equal(out.length, 4);
  const xs = out.map((l) => l.x).sort((a, b) => a - b);
  assert.deepEqual(xs, [1.5, 2, 4, 5], 'picks the 4 nearest valid non-arrow live bolts');
  for (const l of out) {
    assert.equal(l.range, BOLT_LIGHT_RANGE);
    assert.ok(l.color.every((c) => Number.isFinite(c) && c >= 0 && c <= 1.35));
    assert.ok(pool.includes(l), 'zero-GC reuse of pool instances');
  }

  // Disabled toggle clears out
  collectBoltLights(missiles, eye, pool, out, { enabled: false });
  assert.equal(out.length, 0);
});

test('Stage 2: mwSpellIconRoster deduplicates icons and mwSpellIconByPath decodes only explicit mwIcon paths', () => {
  _resetMwSpellIconsForTests();
  const seenPaths = [];
  const catalog = {
    gen: 1,
    magic: {
      effects: new Map([
        [14, { index: 14, icon: 's\\tx_s_fire_dmg.tga' }],
        [16, { index: 16, icon: 's\\tx_s_frost_dmg.tga' }],
        [20, { index: 20, icon: 's\\tx_s_fire_dmg.tga' }], // duplicate icon path
      ]),
    },
    archives: [{
      has: (p) => {
        seenPaths.push(p);
        return p === 'icons/s/b_tx_s_fire_dmg.dds' || p === 'icons/s/tx_s_frost_dmg.dds';
      },
      get: () => null,
    }],
  };

  assert.deepEqual(mwSpellIconRoster({ catalog: { gen: 1, magic: { effects: new Map() }, archives: [] } }), []);
  const roster = mwSpellIconRoster({ catalog });
  assert.equal(roster.length, 2, 'deduplicates identical MGEF icon paths');
  assert.equal(roster[0].icon, 's\\tx_s_fire_dmg.tga');
  assert.equal(roster[1].icon, 's\\tx_s_frost_dmg.tga');

  assert.equal(mwSpellIconByPath(null, { catalog }), null);
  assert.equal(mwSpellIconPictureByPath('', { box: 32, catalog }), null);

  seenPaths.length = 0;
  assert.equal(mwSpellIconByPath('s\\tx_s_fire_dmg.tga', { catalog }), null);
  assert.ok(seenPaths.includes('icons/s/b_tx_s_fire_dmg.dds'));

  // hotbarEntryForSpell preserves explicit mwIcon and omits when absent
  const classicEntry = hotbarEntryForSpell({ index: 10, name: 'Fireball', icon: 5 });
  assert.equal('mwIcon' in classicEntry, false);
  const mwEntry = hotbarEntryForSpell({ index: 11, name: 'Custom Fire', icon: 5, mwIcon: 's\\tx_s_fire_dmg.tga' });
  assert.equal(mwEntry.mwIcon, 's\\tx_s_fire_dmg.tga');
});

test('Stage 2: collectBoltLights yields vivid hues and withPlayerLights + playerLightColors preserves outdoor per-bolt RGB', () => {
  const pool = createBoltLightPool();
  const out = [];
  collectBoltLights([
    { pos: [1, 0, 0], spell: { element: 0 }, mwBolt: { colour: [0.992, 0.533, 0.259] } }, // Fire
    { pos: [2, 0, 0], spell: { element: 1 }, mwBolt: { colour: [0.573, 0.635, 0.937] } }, // Frost
    { pos: [3, 0, 0], spell: { element: 2 }, mwBolt: { colour: [0.878, 0.878, 0.761] } }, // Poison (low-chroma in ESM)
  ], [0, 0, 0], pool, out, { enabled: true });

  assert.equal(out.length, 3);
  const [fireL, frostL, poisonL] = out;
  assert.ok(fireL.color[0] > fireL.color[2] * 2, `Fire stays warm red-orange: ${fireL.color}`);
  assert.ok(frostL.color[2] > frostL.color[0] * 1.5, `Frost stays cool blue: ${frostL.color}`);
  assert.ok(poisonL.color[1] > poisonL.color[2] * 1.4, `Poison shifts to vivid green: ${poisonL.color}`);

  const baseLanterns = new Float32Array([10, 2, 10, 12]);
  const fallback = new Float32Array([1, 0.8, 0.5]);
  const lit = withPlayerLights(baseLanterns, ...out);
  const colors = playerLightColors(lit, null, fallback);
  assert.equal(colors.length, 4 * 3);
  assert.ok(Math.abs(colors[0] - fireL.color[0]) < 1e-5 && Math.abs(colors[2] - fireL.color[2]) < 1e-5);
  assert.ok(Math.abs(colors[3] - frostL.color[0]) < 1e-5 && Math.abs(colors[5] - frostL.color[2]) < 1e-5);
  assert.ok(Math.abs(colors[6] - poisonL.color[0]) < 1e-5 && Math.abs(colors[7] - poisonL.color[1]) < 1e-5);
  assert.ok(Math.abs(colors[9] - fallback[0]) < 1e-5 && Math.abs(colors[11] - fallback[2]) < 1e-5);

  // Zero-allocation passthrough when no lead light carries custom .color
  const plainLit = withPlayerLights(baseLanterns, { x: 0, y: 1, z: 0, range: 6 });
  const sentinel = new Float32Array([1, 1, 1]);
  assert.equal(playerLightColors(plainLit, sentinel, fallback), sentinel);
});

test('Stage 2: feat:mw-spell-lights satisfies settings contract and feat:mw-spell-icons is removed', () => {
  assert.equal(FEATURES.find((f) => f.id === 'mw-spell-icons'), undefined);
  const entry = FEATURES.find((f) => f.id === 'mw-spell-lights');
  assert.ok(entry, 'mw-spell-lights registered in FEATURES');
  assert.deepEqual(checkFeature(entry), []);
  const loc = whereIs('feat:mw-spell-lights');
  assert.equal(loc?.tab?.id, 'combat');
  assert.equal(loc?.section?.id, 'morrowind');

  const orig = getPref('mwSpellLights');
  try {
    setPref('mwSpellLights', false);
    assert.equal(getPref('mwSpellLights'), false);
    setPref('mwSpellLights', true);
    assert.equal(getPref('mwSpellLights'), true);
  } finally {
    setPref('mwSpellLights', orig);
  }
});
