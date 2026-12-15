// Parley & Tongues — ChoiceWindow spec builders (max 6 options per screen).
// Uses Promise.resolve().then() for sub-menu transitions so ChoiceWindow.input() closes cleanly first.

import { t } from '../textManager.js';
import { parleyRecruitingEnabled } from './parleyConfig.js';
import {
  parleyArchetype,
  parleyArchetypeLabel,
  parleyFoeName,
  ensureParleyState,
  rapportTierLabel,
  parleyActionChance,
  canParleyInteract,
} from './parleyCore.js';
import {
  parleyConverse,
  getParleyGiftOptions,
  executeParleyGift,
  parleySafePassage,
  parleyGuidance,
  getParleyBarterOffers,
  executeParleyBarter,
  canParleyIntimidate,
  parleyIntimidateChance,
  parleyIntimidateTribute,
  getParleySpeciesService,
  executeParleySpeciesService,
} from './parleyServices.js';
import {
  canRecruitParleyFoe,
  recruitParleyCompanion,
  isPackCapable,
  parleyDisplayName,
  parleyStanceLabel,
  setParleyCompanionStance,
  cycleParleyCompanionEpithet,
  dismissParleyCompanion,
  PARLEY_STANCES,
} from './parleyParty.js';

function hasAnyDeal(foe, playerEntity, state) {
  if (!state.gifted && getParleyGiftOptions(foe, playerEntity).length > 0) return true;
  if (!state.bartered && getParleyBarterOffers(foe, playerEntity).length > 0) return true;
  if (!state.serviceUsed && getParleySpeciesService(foe, playerEntity) != null) return true;
  if (!state.tributeUsed && canParleyIntimidate(foe)) return true;
  if (parleyRecruitingEnabled() && canParleyInteract(foe)) return true;
  return false;
}

export function buildParleyMainSpec(ctx) {
  const {
    foe,
    playerEntity,
    inDungeon = false,
    dungeonInfo = null,
    regionIndex = null,
    foes = [],
    playerFeet = null,
    showChoice = () => {},
    say = () => {},
    playSound = () => {},
  } = ctx;

  const state = ensureParleyState(foe, playerEntity);
  const name = parleyFoeName(foe);
  const archLabel = parleyArchetypeLabel(parleyArchetype(foe.entity));
  const hp = Math.max(0, Math.round(Number(foe.entity?.health) || 0));
  const maxHp = Math.max(1, Math.round(Number(foe.entity?.maxHealth) || 1));
  const repLabel = rapportTierLabel(state.rapport);

  const lines = [
    `${name} (${archLabel})`,
    t('parley.ui.status', 'HP: {hp}/{maxHp}  ·  {tier} ({rapport}%)', {
      hp,
      maxHp,
      tier: repLabel,
      rapport: state.rapport,
    }),
    t('parley.ui.prompt', 'What do you say?'),
  ];

  const options = [];

  options.push({
    code: '1',
    label: state.studied
      ? `1 - ${t('parley.opt.converse', 'Converse')}`
      : `1 - ${t('parley.opt.converseStudy', 'Converse & Study')}`,
    action: () => {
      const res = parleyConverse(foe, playerEntity, { regionIndex });
      say(res.text);
    },
  });

  if (hasAnyDeal(foe, playerEntity, state)) {
    options.push({
      code: '2',
      label: `2 - ${t('parley.opt.deals', 'Deals & Favors')}`,
      action: () => {
        Promise.resolve().then(() => showChoice(buildParleyDealsSpec(ctx)));
      },
    });
  }

  if (!state.truceGiven) {
    const passageChance = parleyActionChance(playerEntity, foe, 35);
    options.push({
      code: '3',
      label: `3 - ${t('parley.opt.passage', 'Negotiate Safe Passage [{chance}%]', { chance: passageChance })}`,
      action: () => {
        const res = parleySafePassage(foe, playerEntity, { foes, playerFeet });
        say(res.message);
      },
    });
  }

  options.push({
    code: '4',
    label: `4 - ${inDungeon ? t('parley.opt.guidanceDungeon', 'Ask for Directions') : t('parley.opt.guidanceWorld', 'Ask for Rumors')}`,
    action: () => {
      if (inDungeon) {
        Promise.resolve().then(() => showChoice(buildParleyGuidanceSpec(ctx)));
      } else {
        const res = parleyGuidance(foe, playerEntity, { inDungeon: false, regionIndex });
        say(res.message);
      }
    },
  });

  options.push({
    code: '0',
    label: `0 - ${t('parley.opt.leave', 'Leave')}`,
    action: () => {},
  });

  return { lines, options, playSound };
}

export function buildParleyDealsSpec(ctx) {
  const {
    foe,
    playerEntity,
    inDungeon = false,
    dungeonInfo = null,
    regionIndex = null,
    foes = [],
    playerFeet = null,
    onRecruited = null,
    showChoice = () => {},
    say = () => {},
    playSound = () => {},
  } = ctx;

  const state = ensureParleyState(foe, playerEntity);
  const name = parleyFoeName(foe);
  const lines = [t('parley.ui.dealsTitle', 'Deals & favors with {name}:', { name })];
  const options = [];

  if (!state.gifted && getParleyGiftOptions(foe, playerEntity).length > 0) {
    options.push({
      code: '1',
      label: `1 - ${t('parley.opt.gift', 'Offer Gift')}`,
      action: () => {
        Promise.resolve().then(() => showChoice(buildParleyGiftSpec(ctx)));
      },
    });
  }

  if (!state.bartered && getParleyBarterOffers(foe, playerEntity).length > 0) {
    options.push({
      code: '2',
      label: `2 - ${t('parley.opt.barter', 'Field Barter')}`,
      action: () => {
        Promise.resolve().then(() => showChoice(buildParleyBarterSpec(ctx)));
      },
    });
  }

  const svc = getParleySpeciesService(foe, playerEntity);
  if (svc) {
    const suffix = svc.available ? '' : ` [${svc.minRapport}%]`;
    options.push({
      code: '3',
      label: `3 - ${svc.label}${suffix}`,
      action: () => {
        const res = executeParleySpeciesService(foe, playerEntity, {
          foes,
          inDungeon,
          dungeonInfo,
          playerFeet,
          regionIndex,
        });
        if (res.sound != null) playSound(res.sound);
        say(res.message);
      },
    });
  }

  if (!state.tributeUsed && canParleyIntimidate(foe)) {
    const chance = parleyIntimidateChance(playerEntity, foe);
    options.push({
      code: '4',
      label: `4 - ${t('parley.opt.tribute', 'Demand Tribute [{chance}%]', { chance })}`,
      action: () => {
        const res = parleyIntimidateTribute(foe, playerEntity, { playerFeet });
        if (res.sound != null) playSound(res.sound);
        say(res.message);
      },
    });
  }

  if (parleyRecruitingEnabled() && canParleyInteract(foe)) {
    const recGate = canRecruitParleyFoe(foe, playerEntity);
    const labelText = recGate.ok
      ? t('parley.opt.recruitChance', 'Recruit Companion [{chance}%]', { chance: recGate.chance })
      : t('parley.opt.recruit', 'Recruit Companion');
    options.push({
      code: '5',
      label: `5 - ${labelText}`,
      action: () => {
        const res = recruitParleyCompanion(foe, playerEntity, { regionIndex, playerFeet });
        if (res.sound != null) playSound(res.sound);
        if (res.ok && res.companion) {
          onRecruited?.(foe, res.companion);
        }
        say(res.message);
      },
    });
  }

  options.push({
    code: '0',
    label: `0 - ${t('parley.opt.back', 'Back')}`,
    action: () => {
      Promise.resolve().then(() => showChoice(buildParleyMainSpec(ctx)));
    },
  });

  return { lines, options };
}

export function buildParleyBarterSpec(ctx) {
  const { foe, playerEntity, showChoice = () => {}, say = () => {}, playSound = () => {} } = ctx;
  const name = parleyFoeName(foe);
  const offers = getParleyBarterOffers(foe, playerEntity);
  const lines = [t('parley.ui.barterTitle', 'Field barter with {name}:', { name })];
  const options = offers.map((o, idx) => ({
    code: String(idx + 1),
    label: `${idx + 1} - ${o.label}`,
    action: () => {
      const res = executeParleyBarter(foe, playerEntity, o.id);
      if (res.sound != null) playSound(res.sound);
      say(res.message);
    },
  }));
  options.push({
    code: '0',
    label: `0 - ${t('parley.opt.back', 'Back')}`,
    action: () => {
      Promise.resolve().then(() => showChoice(buildParleyDealsSpec(ctx)));
    },
  });
  return { lines, options };
}

export function buildParleyGiftSpec(ctx) {
  const { foe, playerEntity, showChoice = () => {}, say = () => {}, playSound = () => {} } = ctx;
  const name = parleyFoeName(foe);
  const gifts = getParleyGiftOptions(foe, playerEntity);
  const lines = [t('parley.ui.giftTitle', 'Offer a gift to {name}:', { name })];
  const options = gifts.map((g, idx) => ({
    code: String(idx + 1),
    label: `${idx + 1} - ${g.label}`,
    action: () => {
      const res = executeParleyGift(foe, playerEntity, g.id);
      if (res.sound != null) playSound(res.sound);
      say(res.message);
    },
  }));
  options.push({
    code: '0',
    label: `0 - ${t('parley.opt.back', 'Back')}`,
    action: () => {
      Promise.resolve().then(() => showChoice(buildParleyDealsSpec(ctx)));
    },
  });
  return { lines, options };
}

export function buildParleyGuidanceSpec(ctx) {
  const { foe, playerEntity, dungeonInfo = null, playerFeet = null, showChoice = () => {}, say = () => {} } = ctx;
  const state = ensureParleyState(foe, playerEntity);
  const name = parleyFoeName(foe);
  const exitChance = state.rapport >= 25 ? 100 : parleyActionChance(playerEntity, foe, 20);
  const lootChance = parleyActionChance(playerEntity, foe, 35);
  const questChance = parleyActionChance(playerEntity, foe, 45);

  const lines = [t('parley.ui.guidanceTitle', 'Ask {name} for directions:', { name })];
  const options = [
    {
      code: '1',
      label: `1 - ${t('parley.opt.guideExit', 'Way out [{chance}%]', { chance: exitChance })}`,
      action: () => {
        const res = parleyGuidance(foe, playerEntity, { inDungeon: true, playerFeet, dungeonInfo, targetKind: 'exit' });
        say(res.message);
      },
    },
    {
      code: '2',
      label: `2 - ${t('parley.opt.guideLoot', 'Nearest treasure [{chance}%]', { chance: lootChance })}`,
      action: () => {
        const res = parleyGuidance(foe, playerEntity, { inDungeon: true, playerFeet, dungeonInfo, targetKind: 'treasure' });
        say(res.message);
      },
    },
    {
      code: '3',
      label: `3 - ${t('parley.opt.guideQuest', 'Quest trail [{chance}%]', { chance: questChance })}`,
      action: () => {
        const res = parleyGuidance(foe, playerEntity, { inDungeon: true, playerFeet, dungeonInfo, targetKind: 'quest' });
        say(res.message);
      },
    },
    {
      code: '0',
      label: `0 - ${t('parley.opt.back', 'Back')}`,
      action: () => {
        Promise.resolve().then(() => showChoice(buildParleyMainSpec(ctx)));
      },
    },
  ];
  return { lines, options };
}

// ── Stage 3: Active Parley Companion Management Menus ────────────────────────────────────────

export function buildParleyCompanionSpec(ctx) {
  const {
    comp,
    rec = null,
    playerEntity,
    openPack = null,
    stepAside = null,
    showChoice = () => {},
    say = () => {},
  } = ctx;

  const name = parleyDisplayName(comp);
  const archLabel = parleyArchetypeLabel(comp.archetype);
  const hp = Math.max(0, Math.round(Number(rec?.entity?.health ?? comp.health ?? comp.maxHealth) || 0));
  const maxHp = Math.max(1, Math.round(Number(rec?.entity?.maxHealth ?? comp.maxHealth) || 1));
  const stanceLabel = parleyStanceLabel(comp.stance);

  const lines = [
    `${name} (${archLabel} · Lv.${comp.level})`,
    t('parley.comp.status', 'HP: {hp}/{maxHp}  ·  Loyalty {loyalty}%  ·  {stance}', {
      hp,
      maxHp,
      loyalty: comp.loyalty,
      stance: stanceLabel,
    }),
  ];

  const options = [];
  if (isPackCapable(comp) && typeof openPack === 'function') {
    options.push({
      code: '1',
      label: `1 - ${t('parley.comp.openPack', 'Open Pack')}`,
      action: () => {
        Promise.resolve().then(() => openPack());
      },
    });
  }

  options.push({
    code: '2',
    label: `2 - ${t('parley.comp.orders', 'Orders / Stance')}`,
    action: () => {
      Promise.resolve().then(() => showChoice(buildParleyStanceSpec(ctx)));
    },
  });

  if (typeof stepAside === 'function') {
    options.push({
      code: '3',
      label: `3 - ${t('parley.comp.stepAside', 'Step Aside')}`,
      action: () => {
        stepAside();
        say(t('parley.comp.steppedAside', '{name} steps out of your way.', { name }));
      },
    });
  }

  options.push({
    code: '4',
    label: `4 - ${t('parley.comp.epithet', 'Change Epithet')}`,
    action: () => {
      const nextName = cycleParleyCompanionEpithet(comp.id) || name;
      if (rec?.entity) rec.entity.name = nextName;
      say(t('parley.comp.renamed', 'Companion is now known as {name}.', { name: nextName }));
    },
  });

  options.push({
    code: '5',
    label: `5 - ${t('parley.comp.dismiss', 'Dismiss Companion')}`,
    action: () => {
      Promise.resolve().then(() => showChoice(buildParleyDismissSpec(ctx)));
    },
  });

  options.push({
    code: '0',
    label: `0 - ${t('parley.opt.leave', 'Leave')}`,
    action: () => {},
  });

  return { lines, options };
}

export function buildParleyStanceSpec(ctx) {
  const { comp, showChoice = () => {}, say = () => {} } = ctx;
  const name = parleyDisplayName(comp);
  const lines = [t('parley.comp.ordersTitle', 'Orders for {name}:', { name })];
  const options = PARLEY_STANCES.map((st, idx) => ({
    code: String(idx + 1),
    label: `${idx + 1} - ${parleyStanceLabel(st)}${comp.stance === st ? ' *' : ''}`,
    action: () => {
      setParleyCompanionStance(comp.id, st);
      say(
        t('parley.comp.stanceSet', '{name} stance: {stance}.', {
          name,
          stance: parleyStanceLabel(st),
        }),
      );
    },
  }));
  options.push({
    code: '0',
    label: `0 - ${t('parley.opt.back', 'Back')}`,
    action: () => {
      Promise.resolve().then(() => showChoice(buildParleyCompanionSpec(ctx)));
    },
  });
  return { lines, options };
}

export function buildParleyDismissSpec(ctx) {
  const { comp, playerEntity, showChoice = () => {}, say = () => {} } = ctx;
  const name = parleyDisplayName(comp);
  const lines = [
    t('parley.comp.dismissAsk', 'Dismiss {name}? Any carried items will be returned to your pack.', { name }),
  ];
  const options = [
    {
      code: '1',
      label: `1 - ${t('parley.comp.dismissYes', 'Yes, part ways')}`,
      action: () => {
        const res = dismissParleyCompanion(comp.id, playerEntity);
        say(
          res.returnedCount > 0
            ? t('parley.comp.dismissedItems', '{name} departs. {count} item(s) returned to your pack.', {
                name: res.name || name,
                count: res.returnedCount,
              })
            : t('parley.comp.dismissed', '{name} departs in peace.', { name: res.name || name }),
        );
      },
    },
    {
      code: '0',
      label: `0 - ${t('parley.opt.back', 'Back')}`,
      action: () => {
        Promise.resolve().then(() => showChoice(buildParleyCompanionSpec(ctx)));
      },
    },
  ];
  return { lines, options };
}
