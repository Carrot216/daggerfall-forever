import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  correctIconPath,
  correctBookArtPath,
  ICON_TOP_LEVEL,
  BOOKART_TOP_LEVEL,
} from '../../../src/formats/morrowind/mwTexture.js';
import {
  isMwLazyMediaKey,
  MW_MEDIA_EXT,
  mwLoosePath,
} from '../../../src/scenes/dataSource.js';
import { morrowindCard } from '../../../src/ui/enhanced/enhancedMenu.js';

test('Stage 0: correctIconPath swaps .tga -> .dds, falls back to .tga, and prefers b_ big icons', () => {
  assert.deepEqual(ICON_TOP_LEVEL, ['icons']);
  const files = new Set([
    'icons/s/tx_s_fire.dds',
    'icons/s/b_tx_s_fire.dds',
    'icons/k/attribute_str.tga',
  ]);
  const exists = (p) => files.has(p);

  assert.equal(correctIconPath('s\\tx_s_fire.tga', exists), 'icons/s/tx_s_fire.dds');
  assert.equal(correctIconPath('s\\tx_s_fire.tga', exists, { big: true }), 'icons/s/b_tx_s_fire.dds');
  assert.equal(correctIconPath('k/attribute_str.tga', exists), 'icons/k/attribute_str.tga');
  // big:true falls back cleanly when b_ variant does not exist
  assert.equal(correctIconPath('k/attribute_str.tga', exists, { big: true }), 'icons/k/attribute_str.tga');
});

test('Stage 0: correctBookArtPath resolves bookart/ first then textures/', () => {
  assert.deepEqual(BOOKART_TOP_LEVEL, ['bookart', 'textures']);
  const files = new Set([
    'bookart/boethiah_statue.dds',
    'textures/tx_fallback.dds',
  ]);
  const exists = (p) => files.has(p);

  assert.equal(correctBookArtPath('BookArt\\boethiah_statue.tga', exists), 'bookart/boethiah_statue.dds');
  assert.equal(correctBookArtPath('textures\\tx_fallback.tga', exists), 'textures/tx_fallback.dds');
});

test('Stage 0: lazy media keys & mwLoosePath support sound/ and music/ (.wav, .mp3, .ogg)', () => {
  assert.equal(MW_MEDIA_EXT.test('Nerevar Rising.mp3'), true);
  assert.equal(MW_MEDIA_EXT.test('explore.ogg'), true);
  assert.equal(MW_MEDIA_EXT.test('sword.nif'), false);

  assert.equal(isMwLazyMediaKey('sound/fx/magic/fire_cast.wav'), true);
  assert.equal(isMwLazyMediaKey('Music\\Explore\\mx_explore_1.mp3'), true);
  assert.equal(isMwLazyMediaKey('song.ogg'), true);
  assert.equal(isMwLazyMediaKey('meshes/w/w_katana.nif'), false);
  assert.equal(isMwLazyMediaKey('textures/tx_wood.dds'), false);

  assert.equal(mwLoosePath('Morrowind/Data Files/Music/Explore/mx_explore_1.mp3'), 'music/explore/mx_explore_1.mp3');
  assert.equal(mwLoosePath('Data Files/Sound/Cr/scamp/roar.wav'), 'sound/cr/scamp/roar.wav');
});

test('Stage 0: dataSource batches IndexedDB puts and excludes lazy media from eager loose archive & size reads', () => {
  const src = readFileSync('src/scenes/dataSource.js', 'utf8');
  assert.match(src, /const BATCH_SIZE = 64;/);
  assert.match(src, /filter\(\(n\) => MW_LOOSE_EXT\.test\(n\) && !isMwLazyMediaKey\(n\)\)/);
  assert.match(src, /if \(_sizingMw && store === MW_STORE && isMwLazyMediaKey\(fileName\)\) return \{ size: 0 \};/);
});

test('Stage 0: morrowindCard shows Audio row only when mediaCounts has sounds or music', () => {
  const prev = globalThis.document;
  const mk = (tag) => {
    const n = {
      tag,
      children: [],
      className: '',
      onclick: null,
      disabled: false,
      _text: '',
      get textContent() { return n._text + n.children.map((c) => c.textContent).join(''); },
      set textContent(v) { n._text = String(v); n.children.length = 0; },
      append(...cs) { for (const c of cs) n.children.push(c); },
      setAttribute() {},
    };
    return n;
  };
  globalThis.document = { createElement: mk };
  try {
    const readRows = (card) => {
      const dl = card.children.find((c) => c.tag === 'dl');
      const dts = dl.children.filter((c) => c.tag === 'dt');
      const dds = dl.children.filter((c) => c.tag === 'dd');
      return Object.fromEntries(dts.map((dt, i) => [dt.textContent, dds[i].textContent]));
    };

    const emptyMedia = readRows(morrowindCard({ count: 3, armState: { active: true }, mediaCounts: { sounds: 0, music: 0 } }));
    assert.equal(Object.hasOwn(emptyMedia, 'Audio'), false);

    const withMedia = readRows(morrowindCard({ count: 3, armState: { active: true }, mediaCounts: { sounds: 4812, music: 18 } }));
    assert.equal(withMedia.Audio, '4812 sounds · 18 tracks');
  } finally {
    globalThis.document = prev;
  }
});
