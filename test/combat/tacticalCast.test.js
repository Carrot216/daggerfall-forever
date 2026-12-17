import '../modsOff.js';
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  TACTICAL_CAST_MODES,
  tacticalCastMode,
  isDfuCastMode,
  tacticalCastEnabled,
  computeTacticalCastProfile,
  setTacticalCastTuning,
  resetTacticalCastTuning,
  dumpTacticalCastTuning,
  setTacticalCastHoldReaders,
  setTacticalCastTestHold,
  isTacticalCasting,
  tacticalCastProgress,
  tacticalCastSpeedMult,
  tacticalCastFrameIndex,
  stepTacticalCast,
  cancelTacticalCast,
  resetTacticalCast,
  drawTacticalCastHud,
  takeTacticalReleaseOpts,
} from '../../src/combat/tacticalCast.js';
import { createPlayerMagic } from '../../src/scenes/hostMagic.js';
import { createWeaponRig } from '../../src/combat/weapon/weaponRig.js';
import { fpsSpellCasting, readiedHandsFrame, CAST_RECOVER_S } from '../../src/combat/fpsSpellCasting.js';
import { fpArm } from '../../src/combat/fpArm.js';
import { registerCastSpeedMod } from '../../src/systems/castSpeed.js';
import { SKILLS, registerSkill, unregisterSkill } from '../../src/systems/skills.js';
import { CONJURATION_SKILL } from '../../src/systems/skills/builtinConjuration.js';
import { applyPlayerStagger, clearPlayerStagger } from '../../src/systems/blowEffects.js';
import { getPref, setPref } from '../../src/systems/uiPrefs.js';
import { FEATURES, checkFeature } from '../../src/systems/features.js';
import { whereIs } from '../../src/ui/settings/settingsMap.js';
import { executeConsoleLine } from '../../src/systems/consoleCommands.js';
import { playerEntity as globalPlayerEntity } from '../../src/characters/playerEntity.js';

function makePlayer(over = {}) {
  const skills = new Array(35).fill(50);
  skills[SKILLS.Destruction] = 50;
  skills[SKILLS.Restoration] = 50;
  return {
    isPlayer: true,
    level: 10,
    health: 100,
    maxHealth: 100,
    magicka: 200,
    maxMagicka: 200,
    fatigue: 200,
    maxFatigue: 200,
    skills,
    skillUses: new Array(35).fill(0),
    customSkills: {},
    items: [],
    activeEffects: [],
    stats: {
      strength: 50,
      intelligence: 50,
      willpower: 50,
      agility: 50,
      endurance: 50,
      personality: 50,
      speed: 50,
      luck: 50,
    },
    ...over,
  };
}

function makeFireball(over = {}) {
  return {
    index: 1,
    name: 'Fireball',
    element: 0,
    rangeType: 2,
    effects: [{
      type: 4,
      subType: 0,
      magnitudeBaseLow: 15,
      magnitudeBaseHigh: 25,
      magnitudeLevelBase: 0,
      magnitudeLevelHigh: 0,
      magnitudePerLevel: 1,
    }],
    ...over,
  };
}

function makeHeal(over = {}) {
  return {
    index: 2,
    name: 'Heal',
    element: 4,
    rangeType: 0,
    effects: [{
      type: 10,
      subType: 8,
      magnitudeBaseLow: 15,
      magnitudeBaseHigh: 25,
      magnitudeLevelBase: 0,
      magnitudeLevelHigh: 0,
      magnitudePerLevel: 1,
    }],
    ...over,
  };
}

function makeMagicHarness(entity, { foes = [], animStub = null } = {}) {
  const says = [];
  const magic = createPlayerMagic({
    renderer: {
      createBillboardBatch: () => ({}),
      destroyBillboardBatch: () => {},
      _camPos: [0, 1.6, 0],
    },
    audio: { playOneShot() {}, playOneShotId() {}, play3d() {} },
    getTexture: async () => null,
    uploadRecord: () => {},
    collider: {
      raycast: () => Infinity,
      raycastHit: () => ({ dist: Infinity, normal: null }),
      surfaceHit: () => null,
      groundNormal: () => [0, 1, 0],
    },
    playerEntity: entity,
    playerSinks: {
      hurt: (n) => { entity.health = Math.max(0, entity.health - n); },
      heal: (n) => { entity.health = Math.min(entity.maxHealth, entity.health + n); },
      healFatigue: () => {},
      healMagicka: () => {},
      spendMagicka: (n) => { entity.magicka = Math.max(0, entity.magicka - n); },
    },
    say: (m) => says.push(m),
    surfacePlayer: () => {},
    foes: () => foes,
    foeSinks: () => ({ hurt: () => {} }),
    absorbCtx: () => ({ inside: true, day: false }),
    startCastAnim: animStub,
    castBusy: () => false,
  });
  return { magic, says };
}

describe('Tactical Spellcasting (feat:tactical-spellcasting)', () => {
  const origPref = getPref('tacticalSpellcasting');
  const origConj = getPref('dffConjuration');

  beforeEach(() => {
    resetTacticalCast({ clearReaders: true });
    resetTacticalCastTuning();
    clearPlayerStagger();
    setPref('tacticalSpellcasting', 'standard');
    fpsSpellCasting.currentFrame = -1;
    fpsSpellCasting._recover = 0;
    fpsSpellCasting._hold = null;
  });

  afterEach(() => {
    resetTacticalCast({ clearReaders: true });
    resetTacticalCastTuning();
    clearPlayerStagger();
    registerCastSpeedMod('testTacticalCast', null);
    setPref('tacticalSpellcasting', origPref);
    setPref('dffConjuration', origConj);
    fpsSpellCasting.currentFrame = -1;
    fpsSpellCasting._recover = 0;
    fpsSpellCasting._hold = null;
  });

  it('registers feat:tactical-spellcasting under Combat > Rules & armour with default standard', () => {
    const entry = FEATURES.find((f) => f.id === 'tactical-spellcasting');
    assert.ok(entry, 'feature entry exists');
    assert.deepEqual(checkFeature(entry), [], 'passes checkFeature');
    assert.equal(entry.control.initial, 'standard');
    assert.equal(tacticalCastMode(), 'standard');
    assert.equal(tacticalCastEnabled(), false);
    const loc = whereIs('feat:tactical-spellcasting');
    assert.equal(loc?.tab?.id, 'combat');
    assert.equal(loc?.section?.id, 'rules');
    const tiers = entry.control.tiers.map((x) => x[0]);
    assert.deepEqual(tiers, ['dfu', 'standard', 'light', 'hard']);
  });

  it('dfu mode runs at 0.20s release, 0.28s end, 0 recovery, and ignores Speed/castSpeed mods', () => {
    const saved = { castSpell: fpArm.castSpell, active: fpArm.active, thirdActive: fpArm.thirdActive };
    const asked = [];
    fpArm.castSpell = (rt, rate) => { asked.push([rt, rate]); return false; };
    fpArm.active = () => false;
    fpArm.thirdActive = () => false;
    try {
      setPref('tacticalSpellcasting', 'dfu');
      assert.equal(isDfuCastMode(), true);
      assert.equal(tacticalCastEnabled(), false);
      const me = makePlayer({ stats: { ...makePlayer().stats, speed: 100 } });
      registerCastSpeedMod('testTacticalCast', () => 50);
      const r = createWeaponRig({
        renderer: {},
        canvas: { clientWidth: 800, clientHeight: 600 },
        fetchBytes: () => { throw new Error('no art'); },
        palette: null,
        audio: { playOneShot() {} },
        entity: me,
      });
      let released = null;
      let t = 0;
      assert.equal(r.castSpellAnim(2, 0, () => { released = t; }), true);
      assert.deepEqual(asked, [[2, 1]], 'dfu mode passes rate=1 to fpArm');
      assert.equal(fpsSpellCasting.recovering, false, 'dfu mode has 0 recovery cooldown');
      while (fpsSpellCasting.isPlayingAnim && t < 2) {
        t += 0.001;
        fpsSpellCasting.tick(0.001);
      }
      assert.ok(Math.abs(released - 0.20) < 0.003, `dfu release at ~0.20s (got ${released})`);
      assert.ok(Math.abs(t - 0.28) < 0.003, `dfu end at ~0.28s (got ${t})`);
    } finally {
      Object.assign(fpArm, saved);
    }
  });

  it('standard mode preserves CAST_RECOVER_S and CasterOnly instant cast', () => {
    setPref('tacticalSpellcasting', 'standard');
    const me = makePlayer();
    const { magic } = makeMagicHarness(me);
    const heal = makeHeal();
    assert.equal(readiedHandsFrame(heal, false), -1, 'CasterOnly has no readied hands in standard');
    assert.equal(magic.readySpell(heal), true);
    assert.equal(magic.readied(), null, 'CasterOnly fired immediately in standard');
    assert.ok(me.magicka < 200, 'magicka spent immediately');
    assert.ok(CAST_RECOVER_S > 0);
  });

  it('computes dynamic cast times by school, canonical governing attribute, baseSp, and castSpeed mods', () => {
    const spell = makeFireball();
    const novice = makePlayer();
    novice.skills[SKILLS.Destruction] = 15;
    novice.stats.willpower = 35;

    const master = makePlayer();
    master.skills[SKILLS.Destruction] = 100;
    master.stats.willpower = 100;

    const pNoviceLight = computeTacticalCastProfile(spell, novice, 'light');
    const pMasterLight = computeTacticalCastProfile(spell, master, 'light');
    const pNoviceHard = computeTacticalCastProfile(spell, novice, 'hard');
    const pMasterHard = computeTacticalCastProfile(spell, master, 'hard');

    assert.equal(pNoviceLight.school, SKILLS.Destruction);
    assert.equal(pNoviceLight.governingStat, 'willpower');
    assert.equal(pNoviceLight.costBasis, 'baseSp');
    assert.ok(pNoviceLight.durationS > pMasterLight.durationS, 'higher skill + willpower casts faster');
    assert.ok(pNoviceHard.durationS > pNoviceLight.durationS, 'hard mode is slower than light mode');
    assert.ok(pMasterHard.durationS > pMasterLight.durationS, 'hard mode stays slower at master');

    // Conjuration uses Intelligence, not Willpower
    setPref('dffConjuration', true);
    const conjSpell = {
      index: 99,
      name: 'Bound Sword',
      element: 4,
      rangeType: 0,
      customSchool: CONJURATION_SKILL,
      effects: [{ type: 64, subType: 0, durationBase: 2, durationMod: 1, durationPerLevel: 1 }],
    };
    const intMage = makePlayer({ customSkills: { [CONJURATION_SKILL]: { value: 60 } } });
    intMage.stats.intelligence = 90;
    intMage.stats.willpower = 20;
    const conjLowInt = makePlayer({ customSkills: { [CONJURATION_SKILL]: { value: 60 } } });
    conjLowInt.stats.intelligence = 20;
    conjLowInt.stats.willpower = 90;

    const pHighInt = computeTacticalCastProfile(conjSpell, intMage, 'light');
    const pLowInt = computeTacticalCastProfile(conjSpell, conjLowInt, 'light');
    assert.equal(pHighInt.governingStat, 'intelligence');
    assert.ok(pHighInt.durationS < pLowInt.durationS, 'Conjuration scales with Intelligence');

    // Custom Endurance-governed skill (like Blood Magic)
    registerSkill({
      id: 'test:blood',
      name: 'Blood',
      category: 'magic',
      primaryAttribute: 'end',
      startingValue: 25,
    });
    try {
      const bloodSpell = { index: 101, name: 'Siphon', element: 4, rangeType: 2, customSchool: 'test:blood', effects: [{ type: 4, subType: 0, magnitudeBaseLow: 10, magnitudeBaseHigh: 10 }] };
      const highEnd = makePlayer({ customSkills: { 'test:blood': { value: 50 } } });
      highEnd.stats.endurance = 95;
      const pBlood = computeTacticalCastProfile(bloodSpell, highEnd, 'light');
      assert.equal(pBlood.governingStat, 'endurance');
      assert.equal(pBlood.attr, 95);
    } finally {
      unregisterSkill('test:blood');
    }

    // registerCastSpeedMod accelerates tactical cast
    const beforeMod = computeTacticalCastProfile(spell, novice, 'light').durationS;
    registerCastSpeedMod('testTacticalCast', () => 25);
    const afterMod = computeTacticalCastProfile(spell, novice, 'light').durationS;
    assert.ok(afterMod < beforeMod, 'castSpeed mod accelerates tactical cast');

    // costBasis switching and clamping
    assert.equal(setTacticalCastTuning('costBasis', 'actualSp', 'light').ok, true);
    const pActual = computeTacticalCastProfile(spell, master, 'light');
    assert.equal(pActual.cost, pActual.actualSp);
    assert.equal(setTacticalCastTuning('minCastS', 0.4, 'light').ok, true);
    assert.equal(setTacticalCastTuning('maxCastS', 0.5, 'light').ok, true);
    const clamped = computeTacticalCastProfile(spell, novice, 'light');
    assert.ok(clamped.durationS >= 0.4 && clamped.durationS <= 0.5);
    const dumped = JSON.parse(dumpTacticalCastTuning('light'));
    assert.equal(dumped.maxCastS, 0.5);
    resetTacticalCastTuning('light');
    assert.equal(JSON.parse(dumpTacticalCastTuning('light')).costBasis, 'baseSp');
  });

  it('channels on hold to 100%, spends Magicka only on release, and cancels cleanly on early release', () => {
    setPref('tacticalSpellcasting', 'light');
    const me = makePlayer();
    const animCalls = [];
    const { magic } = makeMagicHarness(me, {
      animStub: (sp, onRel) => { animCalls.push({ sp, onRel, opts: takeTacticalReleaseOpts() }); return true; },
    });
    const bolt = makeFireball();
    assert.equal(magic.readySpell(bolt), true);
    assert.equal(magic.readied()?.index, bolt.index);

    // Early release: hold for 0.2s then let go -> 0 Magicka spent, spell stays readied
    setTacticalCastTestHold(true);
    assert.equal(magic.interceptAttack(true, { cast: true }), true);
    assert.equal(magic.firePending([0, 1.6, 0], [0, 0, 1], false), true);
    assert.equal(isTacticalCasting(), true);
    assert.equal(tacticalCastSpeedMult(), 0.8);

    magic.update(0.2, [0, 0, 0]);
    assert.ok(tacticalCastProgress() > 0 && tacticalCastProgress() < 1);
    assert.equal(me.magicka, 200, 'magicka not spent during channel');

    setTacticalCastTestHold(false);
    magic.update(0.05, [0, 0, 0]);
    assert.equal(isTacticalCasting(), false);
    assert.equal(tacticalCastSpeedMult(), 1);
    assert.equal(me.magicka, 200, 'no magicka spent on early release');
    assert.equal(magic.readied()?.index, bolt.index, 'spell remains readied after cancel');

    // Full hold to 100% -> spends Magicka and releases immediately
    setTacticalCastTestHold(true);
    assert.equal(magic.interceptAttack(true, { cast: true }), true);
    assert.equal(magic.firePending([0, 1.6, 0], [0, 0, 1], false), true);
    assert.equal(isTacticalCasting(), true);
    assert.ok(tacticalCastFrameIndex() >= 0);

    for (let i = 0; i < 40 && isTacticalCasting(); i++) {
      magic.update(0.05, [0, 0, 0]);
    }
    assert.equal(isTacticalCasting(), false);
    assert.ok(me.magicka < 200, 'magicka spent on 100% completion');
    assert.equal(magic.readied(), null, 'readied spell cleared on release');
    assert.equal(animCalls.length, 1);
    assert.equal(animCalls[0].opts?.tacticalRelease, true);
  });

  it('arms CasterOnly in tactical modes (free=true stays instant) and gates ByTouch at release without losing SP', () => {
    setPref('tacticalSpellcasting', 'hard');
    const me = makePlayer({ health: 40 });
    const { magic, says } = makeMagicHarness(me);

    const heal = makeHeal();
    assert.equal(readiedHandsFrame(heal, false), 0, 'CasterOnly shows readied hands in tactical mode');
    assert.equal(magic.readySpell(heal), true);
    assert.equal(magic.readied()?.index, heal.index, 'CasterOnly armed instead of instant fire');
    assert.equal(me.health, 40);
    assert.equal(me.magicka, 200);

    // Free CasterOnly (trap/scripted) stays instant
    const freeHeal = makeHeal({ index: 3, name: 'Trap Heal' });
    assert.equal(magic.readySpell(freeHeal, { free: true }), true);
    assert.ok(me.health > 40, 'free CasterOnly cast immediately');

    // ByTouch charges before target is in range, refuses cleanly at 100% if no target
    const touchBolt = makeFireball({ index: 4, name: 'Shocking Grasp', rangeType: 1 });
    assert.equal(magic.readySpell(touchBolt), true);
    setTacticalCastTestHold(true);
    assert.equal(magic.interceptAttack(true, { cast: true }), true);
    assert.equal(magic.firePending([0, 1.6, 0], [0, 0, 1], false), true);
    assert.equal(tacticalCastSpeedMult(), 0.6, 'hard mode movement speed mult 0.6');
    for (let i = 0; i < 60 && isTacticalCasting(); i++) {
      magic.update(0.05, [0, 0, 0]);
    }
    assert.equal(isTacticalCasting(), false);
    assert.equal(me.magicka, 200, 'ByTouch whiff at release did not spend Magicka');
    assert.equal(magic.readied()?.index, touchBolt.index, 'ByTouch spell remains readied');
    assert.ok(says.some((s) => s.toLowerCase().includes('touch')));
  });

  it('interrupts on stagger, paralysis, climbing, and pause, with NO pushback on ordinary damage', () => {
    setPref('tacticalSpellcasting', 'light');
    const me = makePlayer();
    const { magic } = makeMagicHarness(me);
    const bolt = makeFireball();
    magic.readySpell(bolt);

    // Ordinary HP loss does not push back or interrupt
    setTacticalCastTestHold(true);
    magic.interceptAttack(true, { cast: true });
    magic.firePending([0, 1.6, 0], [0, 0, 1], false);
    magic.update(0.2, [0, 0, 0]);
    const pBefore = tacticalCastProgress();
    me.health -= 15;
    magic.update(0.1, [0, 0, 0]);
    assert.equal(isTacticalCasting(), true);
    assert.ok(tacticalCastProgress() > pBefore, 'ordinary damage causes no pushback');

    // Stagger interrupts
    applyPlayerStagger(0.5);
    magic.update(0.02, [0, 0, 0]);
    assert.equal(isTacticalCasting(), false, 'stagger interrupts cast');
    clearPlayerStagger();

    // Climbing interrupts
    let climbing = false;
    setTacticalCastHoldReaders({ isClimbing: () => climbing });
    magic.interceptAttack(true, { cast: true });
    magic.firePending([0, 1.6, 0], [0, 0, 1], false);
    assert.equal(isTacticalCasting(), true);
    climbing = true;
    stepTacticalCast(0.02, { entity: me, holdDown: true });
    assert.equal(isTacticalCasting(), false, 'climbing interrupts cast');
    climbing = false;

    // Pause (UI open) cancels cleanly
    magic.interceptAttack(true, { cast: true });
    magic.firePending([0, 1.6, 0], [0, 0, 1], false);
    assert.equal(isTacticalCasting(), true);
    magic.firePending([0, 1.6, 0], [0, 0, 1], true);
    magic.update(0.02, [0, 0, 0]);
    assert.equal(isTacticalCasting(), false, 'opening window cancels cast');
    assert.equal(me.magicka, 200);
  });

  it('draws HUD progress bar and element glyphs cleanly across all 5 elements without NaN', () => {
    setPref('tacticalSpellcasting', 'light');
    const me = makePlayer();
    const quads = [];
    const renderer = {
      drawScreenQuad(tex, rect, uv, col) {
        assert.ok(Number.isFinite(rect.x) && Number.isFinite(rect.y) && Number.isFinite(rect.w) && Number.isFinite(rect.h));
        if (col) assert.ok(col.every(Number.isFinite));
        quads.push({ rect, col });
      },
    };
    const canvas = { width: 1280, height: 720 };

    for (let el = 0; el <= 4; el++) {
      resetTacticalCast();
      setTacticalCastTestHold(true);
      const { magic } = makeMagicHarness(me);
      magic.readySpell(makeFireball({ element: el }));
      magic.interceptAttack(true, { cast: true });
      magic.firePending([0, 1.6, 0], [0, 0, 1], false);
      magic.update(0.25, [0, 0, 0]);
      quads.length = 0;
      drawTacticalCastHud(renderer, canvas, { cursorActive: false, scale: 1 });
      assert.ok(quads.length > 5, `drew glyph + bar quads for element ${el}`);
      cancelTacticalCast();
    }
  });

  it('supports tcast console command (mode, set, calc, dump, reset, status)', () => {
    const origSpells = globalPlayerEntity.spells;
    globalPlayerEntity.spells = [makeFireball()];
    try {
      assert.match(executeConsoleLine('tcast mode hard'), /"hard"/);
      assert.equal(tacticalCastMode(), 'hard');
      assert.match(executeConsoleLine('tcast set baseS 0.9'), /\[hard\] baseS = 0\.9/);
      assert.match(executeConsoleLine('tcast calc Fireball'), /Fireball:.*hard=/);
      const dumped = JSON.parse(executeConsoleLine('tcast dump hard'));
      assert.equal(dumped.baseS, 0.9);
      assert.match(executeConsoleLine('tcast status'), /mode=hard/);
      assert.match(executeConsoleLine('tcast reset hard'), /reset/);
      assert.equal(JSON.parse(executeConsoleLine('tcast dump hard')).baseS, 0.75);
    } finally {
      globalPlayerEntity.spells = origSpells;
    }
  });
});
