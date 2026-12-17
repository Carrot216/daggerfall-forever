import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MW_BOOKS_INDEX_VERSION,
  decodeMwText,
  extractBookIndex,
  parseMwBookHtml,
} from '../../../src/formats/morrowind/mwBooksFormat.js';
import {
  setMwBookIndexForTests,
  _resetMwBooksForTests,
  mwBooksMode,
  isMorrowindRegion,
  mwBooksActiveInRegion,
  createMwBookItem,
  openMwBook,
} from '../../../src/systems/mwBooks.js';
import { bookTitle } from '../../../src/systems/books.js';
import { populateBookshelf } from '../../../src/systems/bookshelf.js';
import { stockShopShelf } from '../../../src/systems/shopStock.js';
import { BUILDING_TYPES } from '../../../src/world/buildingNames.js';
import { resolveItemName } from '../../../src/systems/item/itemInfo.js';
import { placeBookLabels } from '../../../src/ui/bookReader.js';
import { paginateBook } from '../../../src/ui/enhanced/enhancedBook.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import { getPref, setPref } from '../../../src/systems/uiPrefs.js';
import { parseBsaIndex } from '../../../src/formats/morrowind/mwFirstPerson.js';
import { correctBookArtPath, decodeTextureImage } from '../../../src/formats/morrowind/mwTexture.js';
import { SKILL_COUNT, SKILLS } from '../../../src/systems/skills.js';
import { canonicalBookId, skillBookMeta, SKILL_BOOK_SERIES, SKILL_BOOK_TIERS } from '../../../src/systems/skillBooksData.js';
import { bookSkillRateBonus, MAX_SKILL_BOOK_RATE_COUNT, SKILL_BOOKS_PREF } from '../../../src/systems/skillBookRate.js';
import {
  bookIdOfItem,
  studyBookPreview,
  performBookStudy,
  skillBookCardLines,
  skillBookBadge,
  skillBibliographySummary,
} from '../../../src/systems/skillBooks.js';
import { snapshotPlayer, restorePlayer } from '../../../src/systems/save/save.js';
import { recordBookRead } from '../../../src/systems/apotheosis/apotheosisCore.js';

const enc = (str) => Array.from(str, (c) => c.charCodeAt(0));
const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const sub = (name, payload) => [...enc(name), ...u32(payload.length), ...payload];
const rec = (type, subs) => {
  const body = subs.flat();
  return [...enc(type), ...u32(body.length), 0, 0, 0, 0, 0, 0, 0, 0, ...body];
};
const z = (s) => [...enc(s), 0];

test('Stage 4: decodeMwText handles windows-1252 Western and windows-1251 Cyrillic text', () => {
  const western = new Uint8Array([0x54, 0x68, 0x65, 0x20, 0x93, 0x45, 0x6c, 0x64, 0x65, 0x72, 0x94, 0x00]);
  assert.equal(decodeMwText(western), 'The \u201cElder\u201d');

  // "Книга" in windows-1251: 0xCA 0xED 0xE8 0xE3 0xE0
  const cyrillic = new Uint8Array([0xca, 0xed, 0xe8, 0xe3, 0xe0, 0x00]);
  assert.equal(decodeMwText(cyrillic), 'Книга');
});

test('Stage 4: extractBookIndex captures byte offsets/lengths, skips scrolls & short notes, detects <IMG>', () => {
  assert.ok(MW_BOOKS_INDEX_VERSION >= 1);
  const body1 = '<DIV ALIGN="CENTER"><FONT COLOR="000000" SIZE="3">The Firmament</FONT></DIV><P>Born under the Warrior.<BR><IMG SRC="EfoulkeFirmament_Warrior.tga" WIDTH="200" HEIGHT="180">';
  const bytes = new Uint8Array([
    ...rec('TES3', [sub('HEDR', new Array(300).fill(0))]),
    ...rec('BOOK', [
      sub('NAME', z('book_firmament')),
      sub('FNAM', z('The Firmament')),
      sub('MODL', z('m\\text_octavo_01.nif')),
      sub('ITEX', z('m\\tx_book_01.tga')),
      sub('BKDT', [...new Array(4).fill(0), ...u32(450), ...u32(0), ...u32(-1), ...new Array(4).fill(0)]),
      sub('TEXT', z(body1)),
    ]),
    ...rec('BOOK', [
      sub('NAME', z('bk_scroll')),
      sub('FNAM', z('A Scroll')),
      sub('BKDT', [...new Array(4).fill(0), ...u32(50), ...u32(1), ...u32(-1), ...new Array(4).fill(0)]),
      sub('TEXT', z('This is a scroll with more than forty characters of text.')),
    ]),
    ...rec('BOOK', [
      sub('NAME', z('bk_short')),
      sub('FNAM', z('Short Note')),
      sub('BKDT', [...new Array(4).fill(0), ...u32(10), ...u32(0), ...u32(-1), ...new Array(4).fill(0)]),
      sub('TEXT', z('Too short')),
    ]),
  ]);

  const idx = extractBookIndex(bytes, 'Morrowind.esm');
  assert.equal(idx.length, 1);
  assert.equal(idx[0].id, 'book_firmament');
  assert.equal(idx[0].title, 'The Firmament');
  assert.equal(idx[0].value, 450);
  assert.equal(idx[0].hasImg, true);
  assert.equal(idx[0].file, 'Morrowind.esm');
  const sliced = decodeMwText(bytes.subarray(idx[0].offset, idx[0].offset + idx[0].len));
  assert.equal(sliced, body1);
});

test('Stage 4: parseMwBookHtml, placeBookLabels, and paginateBook preserve formatting and inline images', () => {
  const html = '<DIV ALIGN="CENTER"><FONT COLOR="990000" SIZE="4">Vivec</FONT></DIV><P>Line one &amp; two.<BR><IMG SRC="bookart/art.tga" WIDTH="120" HEIGHT="90"><BR>After image.';
  const parsed = parseMwBookHtml(html, { title: '36 Lessons' });
  assert.equal(parsed.images.length, 1);
  assert.equal(parsed.images[0], 'bookart/art.tga');
  assert.ok(parsed.lines.some((l) => l.text === '36 Lessons' && l.center && l.font === 5));
  assert.ok(parsed.lines.some((l) => l.text === 'Vivec' && l.center && l.scale === 1.15 && Array.isArray(l.color)));
  assert.ok(parsed.lines.some((l) => l.text === 'Line one & two.'));
  assert.ok(parsed.lines.some((l) => l.image?.src === 'bookart/art.tga'));

  const mockFace = {
    fnt: {
      fixedHeight: 16,
      fixedWidth: 8,
      glyphWidth: () => 6,
    },
  };
  const { placed } = placeBookLabels(parsed.lines, () => mockFace, 200);
  const imgPlaced = placed.find((p) => p.image);
  assert.ok(imgPlaced && imgPlaced.h === 90 && imgPlaced.image.drawW === 120);

  const pages = paginateBook(placed, 240);
  const flat = pages.flat();
  assert.ok(flat.some((r) => r.image?.src === 'bookart/art.tga'), 'inline image row survives pagination');
});

test('Stage 4: mwBooks modes, save-safe items, bookshelves, shop stock, and openMwBook', async () => {
  const origPref = getPref('mwBooks');
  try {
    setMwBookIndexForTests([
      { id: 'book_firmament', title: 'The Firmament', model: 'm/text_octavo_01.nif', icon: 'm/tx_book_01.tga', value: 400, skill: -1, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'book_vivec_19', title: '36 Lessons of Vivec, Sermon 19', model: 'm/text_octavo_02.nif', icon: 'm/tx_book_02.tga', value: 200, skill: 9, file: 'Morrowind.esm', offset: 0, len: 60 },
    ]);

    assert.equal(isMorrowindRegion(65), true);
    assert.equal(isMorrowindRegion(17), false);

    setPref('mwBooks', 'off');
    assert.equal(mwBooksMode(), 'off');
    assert.equal(mwBooksActiveInRegion(65), false);

    setPref('mwBooks', 'morrowind');
    assert.equal(mwBooksActiveInRegion(65), true);
    assert.equal(mwBooksActiveInRegion(17), false);

    setPref('mwBooks', 'all');
    assert.equal(mwBooksActiveInRegion(17), true);

    assert.equal(bookTitle('mw:book_firmament'), 'The Firmament');
    const item = createMwBookItem('book_firmament', () => 0.1);
    assert.ok(item && item.mwBookId === 'book_firmament' && item.mwBookTitle === 'The Firmament');
    assert.ok(Number.isInteger(item.message) && item.message >= 0, 'carries classic fallback message id');
    assert.equal(resolveItemName(item), 'The Firmament');

    // Bookshelf & Shop integration in 'all' mode
    const shelf = populateBookshelf(() => 0.1, { regionIndex: 17 });
    assert.ok(shelf.some((id) => typeof id === 'string' && id.startsWith('mw:')));

    const stock = stockShopShelf({ buildingType: BUILDING_TYPES.Bookseller, quality: 15 }, { regionIndex: 17 }, { rolls: () => 0.1 });
    assert.ok(stock.some((it) => typeof it.mwBookId === 'string'));

    // Async open via readSlice
    const opened = await openMwBook('book_firmament', {
      readSlice: async () => new Uint8Array(enc('<P>Stars of Tamriel guide the blades.</P>')),
    });
    assert.ok(opened && opened.isMwBook && opened.lines.some((l) => l.text === 'Stars of Tamriel guide the blades.'));
  } finally {
    _resetMwBooksForTests();
    setPref('mwBooks', origPref);
  }
});

test('Stage 4: feat:mw-books settings contract passes checkFeature and settingsMap lookup', () => {
  const entry = FEATURES.find((f) => f.id === 'mw-books');
  assert.ok(entry);
  assert.deepEqual(checkFeature(entry), []);
  const loc = whereIs('feat:mw-books');
  assert.equal(loc?.tab?.id, 'combat');
  assert.equal(loc?.section?.id, 'morrowind');
  assert.deepEqual(entry.control.tiers.map((t) => t[0]), ['off', 'morrowind', 'all']);
});

const MW_DIR = 'D:/Steam/steamapps/common/Morrowind/Data Files';
const hasRetail = fs.existsSync(`${MW_DIR}/Morrowind.esm`) && fs.existsSync(`${MW_DIR}/Morrowind.bsa`);

test('Stage 4 (Retail Morrowind): 300+ books indexed, slice-decoded, and all bookart/ images decode from BSA', { skip: !hasRetail }, () => {
  const esmFiles = new Map();
  const merged = new Map();
  for (const f of ['Morrowind.esm', 'Tribunal.esm', 'Bloodmoon.esm']) {
    const p = `${MW_DIR}/${f}`;
    if (!fs.existsSync(p)) continue;
    const bytes = new Uint8Array(fs.readFileSync(p));
    esmFiles.set(f, bytes);
    for (const entry of extractBookIndex(bytes, f)) {
      merged.set(entry.id, entry);
    }
  }
  assert.ok(merged.size >= 300, `Expected >= 300 retail books, got ${merged.size}`);

  const bsaBytes = new Uint8Array(fs.readFileSync(`${MW_DIR}/Morrowind.bsa`));
  const bsaIdx = parseBsaIndex(bsaBytes);
  const bsaMap = new Map(bsaIdx.files.map((e) => [e.name, e]));
  const has = (p) => bsaMap.has(p);

  const illustrated = [...merged.values()].filter((b) => b.hasImg);
  assert.ok(illustrated.length >= 5, 'Retail Morrowind includes illustrated books');

  for (const book of illustrated) {
    const raw = esmFiles.get(book.file).subarray(book.offset, book.offset + book.len);
    const parsed = parseMwBookHtml(decodeMwText(raw), { title: book.title });
    assert.ok(parsed.images.length > 0, `Expected <IMG> in ${book.id}`);
    for (const src of parsed.images) {
      const path = correctBookArtPath(src, has);
      assert.ok(path, `Missing bookart path in BSA for ${book.id}: ${src}`);
      const entry = bsaMap.get(path);
      const dec = decodeTextureImage(path, bsaBytes.subarray(entry.offset, entry.offset + entry.size).slice(), { levels: 1 });
      assert.ok(dec?.mips?.[0]?.width > 0 && dec?.mips?.[0]?.height > 0, `Failed to decode ${path}`);
    }
  }
});

function makeTestPlayer(overrides = {}) {
  return {
    isPlayer: true,
    chargenDone: true,
    level: 5,
    reflexes: 2,
    health: 80,
    maxHealth: 80,
    fatigue: 6400,
    maxFatigue: 6400,
    stats: {
      strength: 50,
      intelligence: 70,
      willpower: 50,
      agility: 50,
      endurance: 50,
      personality: 50,
      speed: 50,
      luck: 50,
    },
    career: {
      advancementMultiplier: 1,
      primarySkills: [SKILLS.LongBlade, SKILLS.Destruction, SKILLS.Restoration],
      majorSkills: [SKILLS.Stealth, SKILLS.Archery, SKILLS.Mercantile],
      minorSkills: [SKILLS.Climbing, SKILLS.Swimming, SKILLS.Lockpicking, SKILLS.Etiquette, SKILLS.Streetwise, SKILLS.Medical],
    },
    skills: new Array(SKILL_COUNT).fill(20),
    skillUses: new Array(SKILL_COUNT).fill(0),
    customSkills: {},
    activeEffects: [],
    booksRead: [],
    booksStudied: [],
    pendingBookInsight: {},
    startingLevelUpSkillSum: 100,
    currentLevelUpSkillSum: 100,
    lastSkillCheckTime: 0,
    ...overrides,
  };
}

test('Stage 4b: Morrowind skill books resolve tiers, CSF fallbacks, study progression, rate cap, save roundtrip & card isolation', () => {
  const prevBooksPref = getPref('mwBooks');
  const prevSkillBooksPref = getPref(SKILL_BOOKS_PREF);
  const prevArmorPref = getPref('dffArmorSkills');
  const prevConjPref = getPref('dffConjuration');
  const prevAlchPref = getPref('skyrimAlchemy');
  setPref('mwBooks', 'all');
  setPref(SKILL_BOOKS_PREF, 'balanced');

  try {
    setMwBookIndexForTests([
      { id: 'mw_lb_1', title: 'Words and Philosophy', value: 180, skill: 5, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_lb_2', title: 'A Dance in Fire II', value: 200, skill: 5, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_lb_3', title: '2920 Morning Star', value: 240, skill: 5, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_lb_4', title: '2920 Sun\'s Dawn', value: 250, skill: 5, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_lb_5', title: '36 Lessons Sermon 11', value: 320, skill: '5' | 0, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_lore_1', title: 'ABCs for Barbarians', value: 150, skill: -1, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_conj_1', title: 'Feyfolken II', value: 300, skill: 13, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_alch_1', title: 'A Game at Dinner', value: 200, skill: 16, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_light_1', title: 'The Rear Guard', value: 250, skill: 21, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_med_1', title: 'Cherim\'s Heart', value: 250, skill: 2, file: 'Morrowind.esm', offset: 0, len: 60 },
      { id: 'mw_heavy_1', title: 'Hallgerd\'s Tale', value: 300, skill: 3, file: 'Morrowind.esm', offset: 0, len: 60 },
    ]);

    assert.equal(canonicalBookId('mw:MW_LB_1'), 'mw:mw_lb_1');
    assert.deepEqual(
      ['mw_lb_1', 'mw_lb_2', 'mw_lb_3', 'mw_lb_4', 'mw_lb_5'].map((id) => skillBookMeta(`mw:${id}`)?.tier),
      [1, 1, 2, 2, 3],
    );

    // Dynamic CSF fallbacks
    setPref('dffArmorSkills', false);
    setPref('dffConjuration', false);
    setPref('skyrimAlchemy', false);
    assert.equal(skillBookMeta('mw:mw_conj_1')?.skillId, SKILLS.Thaumaturgy);
    assert.equal(skillBookMeta('mw:mw_alch_1')?.skillId, SKILLS.Medical);
    assert.equal(skillBookMeta('mw:mw_light_1')?.skillId, SKILLS.Dodging);
    assert.equal(skillBookMeta('mw:mw_med_1')?.skillId, SKILLS.Dodging);
    assert.equal(skillBookMeta('mw:mw_heavy_1')?.skillId, SKILLS.CriticalStrike);

    setPref('dffArmorSkills', true);
    setPref('dffConjuration', true);
    setPref('skyrimAlchemy', true);
    assert.equal(skillBookMeta('mw:mw_conj_1')?.skillId, 'dff:conjuration');
    assert.equal(skillBookMeta('mw:mw_alch_1')?.skillId, 'dff:alchemy');
    assert.equal(skillBookMeta('mw:mw_light_1')?.skillId, 'dff:light_armor');
    assert.equal(skillBookMeta('mw:mw_med_1')?.skillId, 'dff:medium_armor');
    assert.equal(skillBookMeta('mw:mw_heavy_1')?.skillId, 'dff:heavy_armor');

    // Tier II/III price floor via createMwBookItem
    const t3Item = createMwBookItem('mw_lb_5');
    assert.ok(t3Item.value >= SKILL_BOOK_TIERS[3].priceMin, `Expected Tier 3 price >= ${SKILL_BOOK_TIERS[3].priceMin}, got ${t3Item.value}`);

    // Lore book whose fallback message happens to match a classic skill book ID (e.g. 4 = LongBlade)
    const loreItem = createMwBookItem('mw_lore_1');
    loreItem.message = 4;
    assert.equal(bookIdOfItem(loreItem), 'mw:mw_lore_1');
    assert.equal(skillBookBadge(loreItem, makeTestPlayer()), null);
    assert.deepEqual(skillBookCardLines(loreItem, makeTestPlayer()), []);
    assert.ok(skillBookBadge(t3Item, makeTestPlayer()));
    assert.ok(skillBookCardLines(t3Item, makeTestPlayer()).length >= 2);

    // Study progression + rate cap at MAX_SKILL_BOOK_RATE_COUNT (5)
    const p = makeTestPlayer();
    const res1 = performBookStudy(p, 'mw:mw_lb_1', { advanceMinutes: () => {}, enemiesNearby: false, placeKind: 'home' });
    assert.equal(res1.ok, true);
    assert.ok(p.booksStudied.includes('mw:mw_lb_1'));
    assert.ok(p.booksRead.includes('mw:mw_lb_1'));
    assert.ok(p.skillUses[SKILLS.LongBlade] > 0);
    assert.equal(studyBookPreview(p, 'mw:mw_lb_1').reason, 'alreadyStudied');

    // Study all 3 vanilla + 4 more MW LongBlade books -> rate bonus caps at 5 books (+25%)
    for (const id of SKILL_BOOK_SERIES[SKILLS.LongBlade]) {
      performBookStudy(p, id, { advanceMinutes: () => {}, enemiesNearby: false });
    }
    performBookStudy(p, 'mw:mw_lb_2', { advanceMinutes: () => {}, enemiesNearby: false });
    assert.equal(bookSkillRateBonus(p, SKILLS.LongBlade, false), 1 + MAX_SKILL_BOOK_RATE_COUNT * 0.05);

    p.fatigue = 6400;
    const sixthPrev = studyBookPreview(p, 'mw:mw_lb_3', { enemiesNearby: false });
    assert.equal(sixthPrev.ok, true);
    assert.equal(sixthPrev.stepPct, 0);
    const res6 = performBookStudy(p, 'mw:mw_lb_3', { advanceMinutes: () => {}, enemiesNearby: false });
    assert.equal(res6.ok, true);
    assert.equal(bookSkillRateBonus(p, SKILLS.LongBlade, false), 1.25);

    const bib = skillBibliographySummary(p, SKILLS.LongBlade);
    assert.equal(bib.total, 3);
    assert.equal(bib.studied, 3);
    assert.ok(bib.lines.some((l) => l.includes('[MW·T1] Words and Philosophy')));

    // Save/restore + Apotheosis recordBookRead preserve 'mw:...'
    recordBookRead(p, 'mw:mw_lore_1');
    const snap = snapshotPlayer(p);
    const restored = makeTestPlayer();
    restorePlayer(restored, snap);
    assert.ok(restored.booksStudied.includes('mw:mw_lb_1'));
    assert.ok(restored.booksRead.includes('mw:mw_lore_1'));
  } finally {
    _resetMwBooksForTests();
    setPref('mwBooks', prevBooksPref);
    setPref(SKILL_BOOKS_PREF, prevSkillBooksPref);
    setPref('dffArmorSkills', prevArmorPref);
    setPref('dffConjuration', prevConjPref);
    setPref('skyrimAlchemy', prevAlchPref);
  }
});

test('Stage 4b (retail): all retail Morrowind skill books map cleanly to valid DFF skills & tiers', (t) => {
  const MW_DIR = 'D:/Steam/steamapps/common/Morrowind/Data Files';
  if (!fs.existsSync(`${MW_DIR}/Morrowind.esm`)) {
    t.skip('Retail Morrowind Data Files not present on this machine');
    return;
  }
  const merged = new Map();
  for (const f of ['Morrowind.esm', 'Tribunal.esm', 'Bloodmoon.esm']) {
    if (!fs.existsSync(`${MW_DIR}/${f}`)) continue;
    const bytes = new Uint8Array(fs.readFileSync(`${MW_DIR}/${f}`));
    for (const entry of extractBookIndex(bytes, f)) merged.set(entry.id, entry);
  }
  const prevPref = getPref('mwBooks');
  setPref('mwBooks', 'all');
  try {
    setMwBookIndexForTests([...merged.values()]);
    let skillBooks = 0;
    for (const b of merged.values()) {
      if (b.skill >= 0) {
        skillBooks++;
        const meta = skillBookMeta(`mw:${b.id}`);
        assert.ok(meta, `Expected skillBookMeta for ${b.id} (skill=${b.skill})`);
        assert.ok(meta.tier >= 1 && meta.tier <= 3, `Invalid tier ${meta.tier} for ${b.id}`);
        assert.ok(meta.skillId !== null && meta.skillId !== undefined, `Missing skillId for ${b.id}`);
      } else {
        assert.equal(skillBookMeta(`mw:${b.id}`), null, `Non-skill book ${b.id} should not have skillBookMeta`);
      }
    }
    assert.ok(skillBooks >= 130, `Expected >= 130 retail skill books, got ${skillBooks}`);
  } finally {
    _resetMwBooksForTests();
    setPref('mwBooks', prevPref);
  }
});
