// PORT4: THE PORTED WINDOWS - what each classic service window shows
// and does, in the enhanced skin (the mechanism is ui/enhanced/enhancedPort.js).
//
// Each spec is `view(win) -> view model`, read off the LIVE classic
// window every frame. A button's act is, wherever the window has one,
// its own click(vx, vy) at the classic button's centre - the window's
// sound, guard and ordering all run - and otherwise the very method the
// classic hit-test calls (an item slot, a list row). Nothing here
// decides anything the classic window would not.
//
// ONLY WHAT HAS NO ENHANCED FACE. The windows the settings let a player
// choose classic for (the travel map and its popups) are not here.

import { isEnhancedPlus } from '../../systems/uiSkin.js';   // PLUS1: the ported windows are Enhanced Plus's
import { isOnlinePage } from '../../systems/online/onlineLane.js';   // EMPIRE-BANK
import { t } from '../../systems/textManager.js';
import { spellMatchesQuery } from '../../systems/spell/spellSearch.js';
import { EMPIRE_BANK_OF } from '../../world/buildingNames.js';
import { portWindow, centreOf } from './enhancedPort.js';
import { itemIconUrl, itemName, spellIconUrl, paintFrame } from './enhancedArt.js';
import { mwSpellIconRoster, mwSpellIconByPath } from '../spell/mwSpellIcons.js';
import { serviceLabel } from '../../systems/guild/guildServiceFlow.js';
import { GUILD_RECTS, PANEL_X as GUILD_X, PANEL_Y as GUILD_Y, REFORGE_ROW, LIFT_ROW, HEAL_CURSE_ROW } from '../guildServiceWindow.js';
import { COVEN_RECTS, COVEN_PANEL_X, COVEN_PANEL_Y } from '../covenWindow.js';
import { BANK_RECTS, BANK_PANEL_X, BANK_PANEL_Y, MARKS_ENTRY } from '../bankWindow.js';
import { MARKS_BANK, MARKS_COMBAT, MARKS_FAUCETS, marksText } from '../../net/marksLaw.js';   // MARKS1: the Bank's Marks, online; SILVER-WAYS: the day's combat cap; SILVER-FINDS: the finds' days
import { TRANSACTION_TYPE, goldRegion, EMPIRE_ACCOUNT_REGION, isUnifiedBankActive } from '../../systems/banking.js';   // EMPIRE-ACCOUNT: online, the one account
import { REGION_NAMES } from '../../formats/mapsFile.js';   // BANK-REGION: the account's region, by the index its row reads
import { PURCHASE_RECTS, PURCHASE_PANEL_X, PURCHASE_PANEL_Y } from '../bankPurchaseWindow.js';
import { TRANSPORT_MODES } from '../../systems/transport.js';
import { transportDragonText } from '../transportWindow.js';   // DRAGON5: the Dragon row's words
import { POTION_RECTS } from '../potionMakerWindow.js';
import { ITEM_RECTS, TAB_PAGES } from '../item/itemMakerWindow.js';
import { enchantmentName, enchantmentParams, enchantmentParamName, PARAM_NONE } from '../../systems/enchantmentCatalogue.js';
import { makerKeepsName } from '../../systems/enchanting.js';   // GILDED-MAKER: the rename's one law, both skins
import {
  SPELL_MAKER_RECTS, SPELL_MAKER_TIPS, EFFECT_NAME_PANELS, TARGET_BUTTONS, ALL_TARGET_BUTTONS, ELEMENT_BUTTONS,
  EDITOR_RECTS, SPINNER_UP, SPINNER_DOWN, spinnerPart,
} from '../spell/spellMakerWindow.js';
import { flagOfIndex, spinnerRange, isTargetAllowed } from '../../systems/spell/spellMaker.js';   // HOLD-STEP: a typed value's range, said on its field
import { SPELLBOOK_RECTS, spellPointCost, spellEffects } from '../spellbookWindow.js';   // SHOP-PLUS: the spell shop is the book in buy mode
import { effectWords, spellFrame } from './enhancedSpellbook.js';        // ...and says a spell in the enhanced book's own words
import { totalGoldAmount } from '../../systems/court.js';
import { SPELL_ICON_COUNT } from '../spell/spellIcons.js';
import {
  isSkyrimAlchemyOn,
  SKYRIM_CAULDRON_LIMIT,
  getAlchemySkillContext,
  evaluateSkyrimMix,
  canInspectIngredient,
} from '../../systems/alchemy/alchemyEngine.js';
import { alchemyEffectById, alchemyEffectName } from '../../systems/alchemy/alchemyEffects.js';
import { ingredientEffectsOf } from '../../systems/alchemy/alchemyIngredients.js';
import {
  isEffectKnown,
  knownEffectsOf,
  hasFailedPair,
  alchemyDiscoveryStats,
} from '../../systems/alchemy/alchemyStore.js';
import { formatAlchemyEffectLine } from '../../systems/item/itemInfo.js';

/** Press the classic window at a rect's centre (panel-relative rects take their panel's origin). */
const at = (win, rect, ox = 0, oy = 0) => () => { const [x, y] = centreOf(rect, ox, oy); win.click(x, y); };

// ── GUILD ──────────────────────────────────────────────────────────
const guild = {
  kind: 'guild',
  view(w) {
    const member = !!w.hooks.member?.();
    const press = (r) => at(w, r, GUILD_X, GUILD_Y);
    // PROMO-NOW: what the next rank asks, online; WAY-BACK (FIELD BUGS 2026-10-16d): a stranger below the join, the way in
    const needs = member ? (w.hooks.rankNeeds?.() ?? null) : (w.hooks.wayBack?.() ?? null);
    return {
      title: w.hooks.title?.() ?? 'Guild Hall', sub: member ? 'Member' : 'Not a member', size: 'narrow',
      // AUDIT GUILD-WORDS II F-1: the line in its own scrolling well, the actions always in view under it
      blocks: [...(needs ? [{ type: 'text', rows: needs, scroll: true }] : []), { type: 'actions', layout: 'column', items: [
        ...(member ? [] : [{ label: 'Join guild', act: press(GUILD_RECTS.join), primary: true }]),
        { label: 'Talk', act: press(GUILD_RECTS.talk) },
        { label: serviceLabel(w.hooks.service?.()) || 'Service', act: press(GUILD_RECTS.service), primary: member },
        ...(w.hooks.healCurse ? [{ label: HEAL_CURSE_ROW, act: () => w._healCurse() }] : []),   // HEAL-CURSE: the temple's, right under its Cure Disease
        ...(w.hooks.reforge ? [{ label: REFORGE_ROW, act: () => w._reforge() }] : []),   // LOOT9: the Mages Guild's Reforge, beside its Identify
        ...(!w.hooks.reforge && w.hooks.lift ? [{ label: LIFT_ROW, act: () => w._lift() }] : []),   // LOOT16: the temple's lifting, beside its Cure Disease
      ] }],
      foot: [{ label: 'Exit', act: press(GUILD_RECTS.exit) }],
    };
  },
};

// ── COVEN ──────────────────────────────────────────────────────────
const coven = {
  kind: 'coven',
  view(w) {
    const press = (r) => at(w, r, COVEN_PANEL_X, COVEN_PANEL_Y);
    return {
      title: "Witches' Coven", sub: 'The daedra answer here', size: 'narrow',
      blocks: [{ type: 'actions', layout: 'column', items: [
        { label: 'Talk', act: press(COVEN_RECTS.talk) },
        { label: 'Summon daedra', act: press(COVEN_RECTS.summon), primary: true },
        { label: 'Quest', act: press(COVEN_RECTS.quest) },
        ...(w.hooks.onBroker ? [{ label: t('coven.sigilBroker', 'Sigil Broker'), act: () => { w._close(); w.hooks.onBroker(); } }] : []),
      ] }],
      foot: [{ label: 'Exit', act: press(COVEN_RECTS.exit) }],
    };
  },
};

// ── BANK ───────────────────────────────────────────────────────────
const BANK_FIELD_LABEL = Object.freeze({
  [TRANSACTION_TYPE.Depositing_gold]: 'Amount to deposit',
  [TRANSACTION_TYPE.Withdrawing_gold]: 'Amount to withdraw',
  [TRANSACTION_TYPE.Withdrawing_Letter]: 'Letter of credit for',
  [TRANSACTION_TYPE.Repaying_loan]: 'Amount to repay',
  [TRANSACTION_TYPE.Borrowing_loan]: 'Amount to borrow',
  [MARKS_ENTRY]: 'Silver to sell',   // MARKS1
});
const bank = {
  kind: 'bank',
  view(w) {
    const press = (name) => at(w, BANK_RECTS[name], BANK_PANEL_X, BANK_PANEL_Y);
    const L = w.labels();
    const busy = w.transactionType !== TRANSACTION_TYPE.None;
    const btn = (name, label, extra = {}) => ({ label, act: press(name), disabled: busy || (w.enabled ? w.enabled(name) === false : false), ...extra });
    const city = w.hooks.cityName?.();
    // EMPIRE-BANK: online or unified, every bank is the Empire's - the branch's town beneath it
    const empire = isUnifiedBankActive();
    // BANK-REGION (FIELD BUGS 2026-09-30b, Guppy in #support: "is it normal when u become a werewolf you loose the gold
    // in your bank"): the Empire is one name and one lender, but a deposit stays in its region's account (systems/
    // banking.js, THE STORE IS PER REGION), and nothing online said so - the teller in another region read "Account
    // balance 0" under "Bank of the Empire". The row names the region whose account it is, and each other region that
    // holds gold stands beneath it (CreateBankingStatusBox's list, which only the classic sheet's gold button opens).
    // EMPIRE-ACCOUNT (2026-10-01): online every branch keeps ONE account, the Empire's - the row is that account, and
    // beneath it only a branch a character has not yet folded into it (banking.js foldEmpireAccounts, at its next boot)
    const here = REGION_NAMES[w.region];
    const gold = goldRegion(w.accounts ?? [], w.region), one = empire && gold === EMPIRE_ACCOUNT_REGION;
    const elsewhere = (w.accounts ?? []).flatMap((a, i) => (i !== gold && a?.accountGold > 0 ? [[`Banked in ${REGION_NAMES[i] ?? 'another region'}`, String(a.accountGold)]] : []));
    return {
      title: empire ? `Bank of ${EMPIRE_BANK_OF}` : city ? `Bank of ${city}` : 'The Bank', sub: (empire ? city || w.hooks.regionName?.() : w.hooks.regionName?.()) ?? '', size: 'medium',
      blocks: [
        { type: 'stats', items: [
          [one ? 'Empire account' : here ? `Account in ${here}` : 'Account balance', L.account], ...elsewhere, ['Gold carried', L.inventory],
          ['Loan owed', L.loanDue, Number(L.loanDue) > 0 ? 'warn' : ''], [empire ? 'Loan due' : 'Loan due by', L.loanByFull ?? L.loanBy],   // AUDIT LIVED1b U4 (O1): AUDIT LIVED1 S's "Loan due" is the online row's (a time left, not a date) - offline the row reads a date, as it always did
        ] },
        { type: 'cols', cols: [
          [{ type: 'group', title: 'Gold', blocks: [{ type: 'actions', layout: 'column', items: [
            btn('depositGold', 'Deposit gold'), btn('withdrawGold', 'Withdraw gold'),
            btn('depositLetters', 'Deposit letters'), btn('withdrawLetter', 'Letter of credit'),
          ] }] }],
          [{ type: 'group', title: 'Loans & property', blocks: [{ type: 'actions', layout: 'column', items: [
            btn('loanRepay', 'Repay loan'), btn('loanBorrow', 'Borrow'),
            btn('buyHouse', 'Buy house'), btn('sellHouse', 'Sell house'),
            btn('buyShip', 'Buy ship'), btn('sellShip', 'Sell ship'),
          ] }] }],
        ] },
        // MARKS1 (PROF0 10.5): online, the Bank of the Empire buys Marks - 8 gold each, 300 a day, paid into this account
        w.hooks.marks && w.hooks.marks.open() === true ? { type: 'group', title: 'Silver', blocks: [
          { type: 'stats', items: [
            ['Silver held', marksText(w.hooks.marks.balance() ?? 0)],
            ['Sold today', `${(w.hooks.marks.today()?.exchanged ?? 0)} of ${MARKS_BANK.perDay}`],
            ['From gates, raids, serpents and the Spire today', `${(w.hooks.marks.today()?.combat ?? 0)} of ${w.hooks.marks.today()?.combatMax ?? MARKS_COMBAT.perDay}`],   // SILVER-WAYS; SERPENT-SET: the serpents' under the same cap; EG-E1: and the Spire's Redoubts'
            ['Found in loot today', `${(w.hooks.marks.today()?.found ?? 0)} of ${w.hooks.marks.today()?.findMax ?? MARKS_FAUCETS.find.perDay}`],   // SILVER-FINDS
            ['Found gathering today', `${(w.hooks.marks.today()?.gathered ?? 0)} of ${w.hooks.marks.today()?.gatherMax ?? MARKS_FAUCETS.gather.perDay}`],
            ['The Bank pays', `${MARKS_BANK.goldPerMark} gold for each silver`],
          ] },
          { type: 'actions', layout: 'column', items: [
            { label: w.hooks.marks.pending() ? 'Counting a sale...' : 'Sell silver', act: () => w._button('sellMarks'), disabled: !w.enabled('sellMarks') },
          ] },
        ] } : null,
        busy ? { type: 'field', label: BANK_FIELD_LABEL[w.transactionType] ?? 'Amount', value: w.value, active: true, numeric: true } : null,   // RPT1026-MISC TOUCH-FIELD: an amount, the number pad on a phone (bankWindow.js AMOUNT_FIELD)
      ],
      foot: busy
        ? [{ label: 'Confirm', key: 'Enter', primary: true, act: () => w.input('Enter') },
          { label: 'Cancel', act: () => { w.transactionType = TRANSACTION_TYPE.None; w.value = ''; } }]   // DROPS-AUDIT F8: no 'Esc' chip - Escape closes the bank, it does not cancel the entry
        : [{ label: 'Exit', act: press('exit') }],
    };
  },
};

// ── HOUSES AND SHIPS FOR SALE ──────────────────────────────────────
const bankPurchase = {
  kind: 'bankpurchase',
  view(w) {
    const press = (r) => at(w, r, PURCHASE_PANEL_X, PURCHASE_PANEL_Y);
    const items = w.items();
    return {
      title: w.isShips ? 'Ships for sale' : 'Houses for sale', size: 'narrow',
      blocks: [{ type: 'rows', key: 'sale', maxHeight: 320, empty: 'Nothing is for sale here.',
        items: items.map((it, i) => ({ label: w.priceText(it), on: i === w.selected, act: () => { w.selected = i; } })) }],
      foot: [
        { label: 'Buy', key: 'B', primary: true, disabled: w.selected < 0, act: press(PURCHASE_RECTS.buy) },
        { label: 'Exit', act: press(PURCHASE_RECTS.exit) },
      ],
    };
  },
};

// ── TRANSPORT ──────────────────────────────────────────────────────
const transport = {
  kind: 'transport',
  view(w) {
    const pick = (mode) => () => w._pick(mode);
    return {
      title: 'Transport', sub: 'How will you travel?', size: 'narrow',
      blocks: [{ type: 'actions', layout: 'column', items: [
        { label: 'On foot', act: pick(TRANSPORT_MODES.Foot) },
        { label: 'Horse', act: pick(TRANSPORT_MODES.Horse), disabled: !w.enabled.horse, title: w.enabled.horse ? '' : 'You own no horse' },
        { label: 'Cart', act: pick(TRANSPORT_MODES.Cart), disabled: !w.enabled.cart, title: w.enabled.cart ? '' : 'You own no cart' },
        { label: 'Ship', act: pick(TRANSPORT_MODES.Ship), disabled: !w.enabled.ship, title: w.enabled.ship ? '' : 'No ship is at hand' },
        ...(w.enabled.dragon ? [{ label: transportDragonText(), act: pick(TRANSPORT_MODES.Dragon) }] : []),   // DRAGON5: the tamed dragon, for its owner alone
      ] }],
      foot: [{ label: 'Exit', act: () => w.input('Escape') }],
    };
  },
};

// ── THE SUMMONED DAEDRA ────────────────────────────────────────────
const daedra = {
  kind: 'daedra',
  view(w) {
    const asking = w.lastChunk && !w.answerGiven;
    const last = w.lastChunk && w.answerGiven;
    return {
      title: w.hooks.daedraName?.() ?? 'A daedra answers', size: 'wide',
      blocks: [
        { type: 'canvas', paint: (cv) => paintFrame(cv, w.player?.frame) },
        { type: 'text', center: true, rows: w.chunk ?? [] },
      ],
      foot: asking
        ? [{ label: 'Accept', key: 'Y', primary: true, act: () => w.input('KeyY') }, { label: 'Refuse', key: 'N', act: () => w.input('KeyN') }]
        : [{ label: last ? 'Close' : 'Continue', primary: true, act: () => w.click(0, 0) }],
    };
  },
};

// ── THE POTION MAKER ───────────────────────────────────────────────
const tile = (item, act, extra = {}) => ({
  label: itemName(item), icon: itemIconUrl(item), badge: (item?.stackCount ?? 1) > 1 ? item.stackCount : '', act, ...extra,
});
const potionMaker = {
  kind: 'potion',
  view(w) {
    const skyrimOn = isSkyrimAlchemyOn() && typeof w.hooks.mixSkyrim === 'function';
    const pot = w.cauldron ?? [];
    if (!skyrimOn) {
      const cauldron = pot.map((it, i) => tile(it, () => w._removeFromCauldron(i), { sub: 'Take out' }));
      return {
        title: 'Potion Maker', sub: w.nameLabel ? `Recipe: ${w.nameLabel}` : 'Choose ingredients, or a known recipe', size: 'wide',
        blocks: [
          { type: 'stats', items: [['Gold', String(w.hooks.gold?.() ?? 0)], ['In the cauldron', `${pot.length} / 8`]] },
          { type: 'cols', template: 'minmax(0, 3fr) minmax(0, 2fr)', cols: [
            [{ type: 'tiles', title: 'Your ingredients', key: 'ingr', maxHeight: 300, empty: 'You carry no ingredients.',
              items: w.ingredients().map((it) => tile(it, () => w._addToCauldron(it), { disabled: pot.length >= 8 })) }],
            [{ type: 'tiles', title: 'Cauldron', key: 'pot', maxHeight: 300, empty: 'The cauldron is empty.', items: cauldron },
              { type: 'actions', layout: 'row', items: [
                { label: 'Recipes', key: 'R', act: at(w, POTION_RECTS.recipes) },
                { label: 'Mix', key: 'M', primary: true, disabled: !pot.length, act: at(w, POTION_RECTS.mix) },
              ] }],
          ] },
        ],
        foot: [{ label: 'Exit', act: at(w, POTION_RECTS.exit) }],
      };
    }

    const mode = w._alchemyMode === 'recipes' ? 'recipes' : 'mix';
    const modeChips = {
      type: 'chips',
      items: [
        {
          label: t('alch.ui.modeMix', 'Mixing (3)'),
          on: mode === 'mix',
          act: () => {
            w._alchemyMode = 'mix';
            if (Array.isArray(w.cauldron)) {
              const seenIds = new Set();
              w.cauldron = w.cauldron
                .filter((c) => {
                  if (!c || seenIds.has(c.templateIndex)) return false;
                  seenIds.add(c.templateIndex);
                  return true;
                })
                .slice(0, SKYRIM_CAULDRON_LIMIT);
            }
          },
        },
        {
          label: t('alch.ui.modeRecipes', 'Recipes (8)'),
          on: mode === 'recipes',
          act: () => {
            w._alchemyMode = 'recipes';
          },
        },
      ],
    };

    if (mode === 'recipes') {
      const cauldron = pot.map((it, i) =>
      tile(
        it,
        () => {
          w._selectedInspectId = it.templateIndex;
          w._removeFromCauldron(i);
        },
        { sub: t('alch.ui.takeOut', 'Take out') },
      ),
    );
      return {
        title: t('alch.ui.title', 'Alchemy & Potion Maker'),
        sub: w.nameLabel ? `Recipe: ${w.nameLabel}` : t('alch.ui.recipesSub', 'Classic and special recipes'),
        size: 'wide',
        blocks: [
          modeChips,
          { type: 'stats', items: [[t('alch.ui.gold', 'Gold'), String(w.hooks.gold?.() ?? 0)], [t('alch.ui.cauldron', 'Cauldron'), `${pot.length} / 8`]] },
          { type: 'cols', template: 'minmax(0, 3fr) minmax(0, 2fr)', cols: [
            [{ type: 'tiles', title: t('alch.ui.yourIngredients', 'Your ingredients'), key: 'ingr', maxHeight: 280, empty: t('alch.ui.noIngredients', 'You carry no ingredients.'),
              items: w.ingredients().map((it) => tile(it, () => w._addToCauldron(it), { disabled: pot.length >= 8 })) }],
            [{ type: 'tiles', title: t('alch.ui.cauldron', 'Cauldron'), key: 'pot', maxHeight: 280, empty: t('alch.ui.emptyPot', 'The cauldron is empty.'), items: cauldron },
              { type: 'actions', layout: 'row', items: [
                { label: t('alch.ui.recipesBtn', 'Recipes'), key: 'R', act: at(w, POTION_RECTS.recipes) },
                { label: t('alch.ui.mixBtn', 'Mix'), key: 'M', primary: true, disabled: !pot.length, act: at(w, POTION_RECTS.mix) },
              ] }],
          ] },
        ],
        foot: [{ label: t('alch.ui.exit', 'Exit'), act: at(w, POTION_RECTS.exit) }],
      };
    }

    // ── Skyrim Mixing Mode ───────────────────────────────────────────
    const ctx = getAlchemySkillContext(w.hooks.entity);
    const dStats = alchemyDiscoveryStats();
    const atStation = !!w.hooks.atStation?.();
    const allIngs = w.ingredients();
    const potIds = pot.map((c) => c.templateIndex);

    // Build discovered effect filter chips from currently held ingredients
    const knownFilterIds = new Set();
    for (const it of allIngs) {
      for (const eid of knownEffectsOf(it.templateIndex)) knownFilterIds.add(eid);
    }
    const filter = w._alchemyFilter ?? 'all';
    const filterChips = [
      { label: t('alch.ui.filterAll', 'All'), on: filter === 'all', act: () => { w._alchemyFilter = 'all'; } },
      { label: t('alch.ui.filterPotions', 'Potions'), on: filter === 'potions', act: () => { w._alchemyFilter = 'potions'; } },
      { label: t('alch.ui.filterPoisons', 'Poisons'), on: filter === 'poisons', act: () => { w._alchemyFilter = 'poisons'; } },
      ...[...knownFilterIds].slice(0, 12).map((eid) => ({
        label: alchemyEffectName(eid),
        on: filter === eid,
        act: () => { w._alchemyFilter = eid; },
      })),
    ];

    const query = (w._alchemySearch ?? '').trim().toLowerCase();
    const tokens = query ? query.split(/\s+/) : [];
    const filteredIngs = allIngs.filter((it) => {
      const known = knownEffectsOf(it.templateIndex);
      if (tokens.length) {
        const hay = `${itemName(it)} ${known.map((eid) => alchemyEffectName(eid)).join(' ')}`.toLowerCase();
        for (const tok of tokens) if (!hay.includes(tok)) return false;
      }
      if (filter === 'potions') return known.some((eid) => alchemyEffectById(eid)?.polarity === 'positive');
      if (filter === 'poisons') return known.some((eid) => alchemyEffectById(eid)?.polarity === 'negative');
      if (filter !== 'all') return known.includes(filter);
      return true;
    });

    const ingRows = filteredIngs.map((it) => {
      const slots = ingredientEffectsOf(it.templateIndex) ?? [];
      const slotLabels = slots.map((eid, i) => (isEffectKnown(it.templateIndex, i) ? alchemyEffectName(eid) : '???'));
      const inPot = potIds.includes(it.templateIndex);
      const knownHere = new Set(knownEffectsOf(it.templateIndex));
      const compatKnown = potIds.some((pid) => knownEffectsOf(pid).some((eid) => knownHere.has(eid)));
      const allTriedFailed = potIds.length > 0 && potIds.every((pid) => hasFailedPair(it.templateIndex, pid));
      const qty = it.stackCount ?? 1;
      const statusBadge = inPot
        ? t('alch.ui.inPot', 'In pot')
        : compatKnown
          ? `★ ${t('alch.ui.match', 'Match')}`
          : allTriedFailed
            ? t('alch.ui.triedFail', 'No match')
            : null;
      return {
        label: `${itemName(it)}${qty > 1 ? ` (${qty})` : ''}`,
        sub: slotLabels.join(' · '),
        value: statusBadge,
        hint: statusBadge ?? `${qty}x`,
        on: w._selectedInspectId === it.templateIndex,
        muted: inPot || allTriedFailed,
        act: () => {
          w._selectedInspectId = it.templateIndex;
          if (!inPot && pot.length < SKYRIM_CAULDRON_LIMIT) w._addToCauldron(it);
        },
      };
    });

    const selectedItem =
      w._selectedInspectId != null
        ? (filteredIngs.find((it) => it.templateIndex === w._selectedInspectId) ??
          allIngs.find((it) => it.templateIndex === w._selectedInspectId) ??
          pot.find((it) => it.templateIndex === w._selectedInspectId) ??
          null)
        : null;
    const inspectTarget =
      selectedItem ??
      pot[pot.length - 1] ??
      filteredIngs.find((it) => canInspectIngredient(it, w.hooks.entity)) ??
      allIngs.find((it) => canInspectIngredient(it, w.hooks.entity)) ??
      filteredIngs[0] ??
      allIngs[0] ??
      null;

    const preview = evaluateSkyrimMix(potIds, {
      playerEntity: w.hooks.entity,
      atStation,
      onlyKnown: true,
    });
    const previewRows = [
      {
        text: t('alch.ui.powerLine', 'Potency: {power}x · Save reagent: {save}%', {
          power: ctx.skillPower.toFixed(2),
          save: ctx.reagentSaveChance,
        }),
      },
    ];
    if (pot.length === 0) {
      previewRows.push({ text: t('alch.ui.previewEmpty', 'Add 2 or 3 different reagents to brew.') });
    } else if (pot.length === 1) {
      previewRows.push({ text: t('alch.ui.previewOne', 'Add 1 or 2 more reagents to find matching effects.') });
    } else if (preview.kind === 'recipe') {
      previewRows.push({ text: `${preview.recipe.displayName} (${preview.recipe.price}g)` });
    } else if (preview.kind === 'mixed') {
      previewRows.push({ text: `${preview.name} · ${preview.count}x · ${preview.value}g` });
      for (const e of preview.effects) previewRows.push({ text: `• ${formatAlchemyEffectLine(e)}` });
      if (preview.hasConcentrated) {
        previewRows.push({ text: `★ ${t('alch.ui.tripleBonus', 'Concentrated (3x): +25% potency')}` });
      }
      if (preview.durationS > 0) {
        previewRows.push({ text: t('alch.ui.poisonDur', 'Weapon coating: {sec}s', { sec: preview.durationS }) });
      }
      if (preview.potentOdds > 0) {
        previewRows.push({ text: t('alch.ui.potentOdds', 'Potent chance: {pct}%', { pct: preview.potentOdds }) });
      }
      if (preview.impure) {
        previewRows.push({ text: `⚠ ${t('alch.sideEffect', 'Mixed polarity (side effect)')}` });
      }
      if (preview.purified) {
        previewRows.push({ text: `✓ ${t('alch.ui.purified', 'Purity: side effects removed')}` });
      }
    } else {
      previewRows.push({ text: t('alch.ui.previewUnknown', 'No known shared effects yet — Mix to experiment!') });
    }

    const cauldron = pot.map((it, i) =>
      tile(
        it,
        () => {
          w._selectedInspectId = it.templateIndex;
          w._removeFromCauldron(i);
        },
        { sub: t('alch.ui.takeOut', 'Take out') },
      ),
    );
    return {
      title: t('alch.ui.title', 'Alchemy & Potion Maker'),
      sub: atStation ? t('alch.ui.stationSub', 'Alchemy Station (+10% Potent, 100% XP)') : t('alch.ui.mortarSub', 'Portable Mortar & Pestle'),
      size: 'wide',
      blocks: [
        modeChips,
        {
          type: 'stats',
          items: [
            [t('alch.ui.gold', 'Gold'), String(w.hooks.gold?.() ?? 0)],
            ctx.source === 'professions'
              ? [
                  t('alch.ui.rank', 'Alchemy Rank'),
                  t('alch.ui.profRanks', 'Prov {prov} · Herb {herb}', { prov: ctx.brewRank, herb: ctx.herbRank }),
                ]
              : [
                  ctx.source === 'csf' ? t('alch.ui.skill', 'Alchemy Skill') : t('alch.ui.rank', 'Alchemy Rank'),
                  String(ctx.rank),
                ],
            [t('alch.ui.discovered', 'Discovered'), `${dStats.discoveredSlots} / ${dStats.totalSlots}`],
            [t('alch.ui.cauldron', 'Cauldron'), `${pot.length} / ${SKYRIM_CAULDRON_LIMIT}`],
          ],
        },
        {
          type: 'search',
          value: w._alchemySearch ?? '',
          placeholder: t('alch.ui.search', 'Filter reagents or effects...'),
          onInput: (val) => { w._alchemySearch = val; },
          onClear: () => { w._alchemySearch = ''; },
        },
        { type: 'chips', items: filterChips },
        {
          type: 'cols',
          template: 'minmax(0, 3fr) minmax(0, 2fr)',
          cols: [
            [
              {
                type: 'rows',
                title: t('alch.ui.yourIngredients', 'Your ingredients'),
                maxHeight: 240,
                empty: t('alch.ui.noIngredients', 'You carry no ingredients.'),
                items: ingRows,
              },
            ],
            [
              {
                type: 'tiles',
                title: t('alch.ui.cauldron', 'Cauldron'),
                maxHeight: 110,
                empty: t('alch.ui.emptyPot', 'The cauldron is empty.'),
                items: cauldron,
              },
              {
                type: 'group',
                blocks: [
                  { type: 'heading', text: t('alch.ui.previewHead', 'Brew Preview') },
                  { type: 'text', rows: previewRows },
                ],
              },
              {
                type: 'actions',
                layout: 'row',
                items: [
                  {
                    label: inspectTarget ? `${t('alch.ui.inspectBtn', 'Inspect')}: ${itemName(inspectTarget)}` : t('alch.ui.inspectBtn', 'Inspect'),
                    disabled: !inspectTarget || typeof w.hooks.inspectItem !== 'function',
                    act: () => {
                      if (!inspectTarget || typeof w.hooks.inspectItem !== 'function') return;
                      const res = w.hooks.inspectItem(inspectTarget);
                      if (res?.ok) w.reconcileCauldron?.();
                      if (res?.text) w.box = { rows: [{ text: res.text, center: true }] };
                    },
                  },
                  {
                    label: t('alch.ui.clearBtn', 'Clear'),
                    disabled: !pot.length,
                    act: () => { w.cauldron = []; w.nameLabel = ''; },
                  },
                  { label: t('alch.ui.recipesBtn', 'Recipes'), key: 'R', act: at(w, POTION_RECTS.recipes) },
                  { label: t('alch.ui.mixBtn', 'Mix'), key: 'M', primary: true, disabled: pot.length < 2, act: at(w, POTION_RECTS.mix) },
                ],
              },
            ],
          ],
        },
      ],
      foot: [{ label: t('alch.ui.exit', 'Exit'), act: at(w, POTION_RECTS.exit) }],
    };
  },
};

// ── THE ITEM ENCHANTER ─────────────────────────────────────────────
const TAB_WORDS = Object.freeze({ WeaponsAndArmor: 'Weapons & armor', MagicItems: 'Magic items', ClothingAndMisc: 'Clothing & misc', Ingredients: 'Ingredients' });
const enchantRows = (w, list) => list.map((e) => {
  const secondary = enchantmentParams(e.type).length > 0 && e.param !== PARAM_NONE ? enchantmentParamName(e.type, e.param) : '';
  const forced = (e.parentEnchantment ?? 0) !== 0;
  const kept = e.kept === true;   // AUDIT PROF-541 J3: a crafted piece's own row (itemMakerWindow.js _lists) - shown, costed, never removed
  return { label: enchantmentName(e.type), sub: secondary, muted: forced || kept, hint: kept ? 'The piece\'s own' : forced ? 'Added with its power' : 'Remove',
    act: forced || kept ? null : () => w._removeRow(e) };
});
const itemMaker = {
  kind: 'itemmaker',
  view(w) {
    const L = w.labels();
    const sel = w.selected;
    const shown = w._lists();   // AUDIT PROF-541 J3: the lists as the classic window draws them - a crafted piece's kept rows at their head
    return {
      title: 'Item Enchanter', sub: sel ? `Enchanting ${w.itemName || itemName(sel)}` : 'Choose an item to enchant', size: 'wide',
      blocks: [
        { type: 'stats', items: [['Gold', L.availableGold], ['Gold cost', L.goldCost], ['Enchantment points', L.enchantmentCost]] },
        { type: 'cols', template: 'minmax(0, 5fr) minmax(0, 6fr)', cols: [
          [{ type: 'chips', items: TAB_PAGES.map((t, i) => ({ label: TAB_WORDS[t] ?? t, on: w.tab === t,
            act: at(w, ITEM_RECTS[['weaponsAndArmor', 'magicItems', 'clothingAndMisc', 'ingredients'][i]]) })) },
          { type: 'tiles', key: 'items', maxHeight: 300, empty: 'Nothing of that kind in your pack.',
            items: w.items().map((it) => tile(it, () => w._selectItem(it), { on: it === sel })) }],
          [{ type: 'group', cls: 'port-card', blocks: [
            sel ? { type: 'tiles', list: true, key: 'sel', items: [tile(sel, () => w._deselect(), { sub: 'Put it back' })] }
              : { type: 'text', center: true, rows: ['No item chosen.'] },
            { type: 'field', label: 'Name', value: w.itemName, placeholder: sel ? itemName(sel) : '', button: { label: 'Rename', disabled: !sel || makerKeepsName(sel), act: at(w, ITEM_RECTS.nameItem) } },   // GILDED-MAKER: a Gilded piece keeps its record's name
          ] },
          { type: 'cols', cols: [
            [{ type: 'rows', title: 'Powers', key: 'pow', maxHeight: 170, empty: 'No powers yet.', items: enchantRows(w, shown.powers) },
              { type: 'actions', layout: 'row', items: [{ label: 'Add power', act: at(w, ITEM_RECTS.powersButton), disabled: !sel }] }],
            [{ type: 'rows', title: 'Side effects', key: 'side', maxHeight: 170, empty: 'No side effects.', items: enchantRows(w, shown.sideEffects) },
              { type: 'actions', layout: 'row', items: [{ label: 'Add side effect', act: at(w, ITEM_RECTS.sideEffectsButton), disabled: !sel }] }],
          ] }],
        ] },
      ],
      foot: [
        { label: 'Enchant', primary: true, disabled: !sel, act: at(w, ITEM_RECTS.enchant) },
        { label: 'Exit', act: at(w, ITEM_RECTS.exit) },
      ],
    };
  },
};

// ── THE SPELL MAKER ────────────────────────────────────────────────
const EDITOR_ROWS = Object.freeze([
  ['Duration', [['durationBase', 'Base'], ['durationMod', 'Plus'], ['durationPerLevel', 'Per level']]],
  ['Chance', [['chanceBase', 'Base'], ['chanceMod', 'Plus'], ['chancePerLevel', 'Per level']]],
  ['Magnitude', [['magnitudeBaseLow', 'Base min'], ['magnitudeBaseHigh', 'Base max'], ['magnitudeLevelBase', 'Plus min'],
    ['magnitudeLevelHigh', 'Plus max'], ['magnitudePerLevel', 'Per level']]],
]);
function spellEditorView(w) {
  const ed = w.editor;
  const slot = ed.deps.slot;
  // AUDIT 27h H1: an act of an editor since shut does nothing - its +/- click the classic window at fixed points, and
  // with the editor gone those points are the main window's (Buy spell, Add effect, a slot)
  const live = (fn) => (...a) => (w.editor === ed ? fn(...a) : undefined);
  const spin = (field, label) => ({ type: 'spinner', label, value: slot?.settings?.[field] ?? 0, disabled: !ed.enabled(field),
    down: live(at(w, spinnerPart(EDITOR_RECTS[field], SPINNER_DOWN))), up: live(at(w, spinnerPart(EDITOR_RECTS[field], SPINNER_UP))),
    // HOLD-STEP (Tabitha on Discord: "add a field to type in the value"): the value typed, by the step's own law
    set: live((v) => ed.setValue(field, v)), min: spinnerRange(field, slot?.key)?.[0], max: spinnerRange(field, slot?.key)?.[1] });   // ABSORB-NERF: the effect's own range
  return {
    title: ed.deps.effect?.name ?? 'Effect', sub: 'Effect settings', size: 'medium',
    blocks: [
      { type: 'text', rows: ed.descriptionRows().map((r) => (typeof r === 'string' ? r : r?.text ?? '')) },
      ...EDITOR_ROWS.map(([title, fields]) => ({ type: 'group', title, cls: 'port-spins', blocks: fields.map(([f, l]) => spin(f, l)) })),
      { type: 'stats', items: [['Spell point cost', String(ed.cost())]] },
    ],
    foot: [{ label: 'Done', primary: true, act: at(w, EDITOR_RECTS.exit) }],
  };
}
function iconPickerView(w) {
  const p = w.picker;
  const chooseClassic = (i) => () => { p.selectedIcon = { key: null, index: i, mwIcon: null }; p._close(); };
  const chooseMw = (mwIcon) => () => { p.selectedIcon = { key: null, index: w.icon, mwIcon }; p._close(); };
  const classicItems = Array.from({ length: SPELL_ICON_COUNT }, (_, i) => ({
    icon: spellIconUrl(i), label: String(i + 1), on: !w.mwIcon && i === w.icon, act: chooseClassic(i), title: `Icon ${i + 1}`,
  }));
  const mwItems = mwSpellIconRoster().map((entry) => ({
    icon: mwSpellIconByPath(entry.icon, { onReady: () => w._click?.() }),
    label: entry.label,
    on: w.mwIcon === entry.icon,
    act: chooseMw(entry.icon),
    title: entry.label,
  }));
  return {
    title: 'Choose an icon', size: 'medium',
    blocks: [{ type: 'iconGrid', key: 'icons', items: [...classicItems, ...mwItems] }],
    foot: [{ label: 'Cancel', key: 'Esc', act: () => p.cancel() }],
  };
}
const spellMaker = {
  kind: 'spellmaker',
  view(w) {
    if (w.editor) return spellEditorView(w);
    if (w.picker && w.picker === w.iconPicker) return iconPickerView(w);
    const L = w.labels();
    const R = SPELL_MAKER_RECTS;
    const slots = [0, 1, 2].map((i) => {
      const eff = w.effectOf(w.slots[i]);
      return { label: eff ? eff.name : 'Empty slot', sub: eff ? 'Edit or remove' : '', muted: !eff,
        act: eff ? at(w, EFFECT_NAME_PANELS[i]) : null };
    });
    const full = w.firstFreeSlot() === -1;
    return {
      title: 'Spellmaker', sub: w.name ? `\u201c${w.name}\u201d` : 'An unnamed spell', size: 'wide',
      blocks: [
        { type: 'stats', items: [['Gold', L.money], ['Gold cost', L.goldCost], ['Spell point cost', L.spellPointCost], ['Your max spell points', L.maxSpellPoints]] },
        { type: 'cols', template: 'minmax(0, 3fr) minmax(0, 2fr)', cols: [
          [{ type: 'rows', title: 'Effects', key: 'fx', items: slots },
            { type: 'actions', layout: 'row', items: [{ label: 'Add effect', primary: !full, disabled: full, act: at(w, R.addEffect) }] },
            { type: 'field', label: 'Name', value: w.name, placeholder: 'Unnamed', button: { label: 'Name spell', act: at(w, R.nameSpell) } }],
          [{ type: 'chips', label: 'Target', items: ALL_TARGET_BUTTONS.map((k, i) => ({
            label: k === 'chain' ? t('spell.target.chain', 'Chain') : SPELL_MAKER_TIPS[k],
            on: w.rangeType === i,
            disabled: !isTargetAllowed(i, w.allowedTargets),
            act: at(w, R[k]),
          })) },
          { type: 'chips', label: 'Element', items: ELEMENT_BUTTONS.map((k, i) => ({ label: SPELL_MAKER_TIPS[k].replace(' based', ''), on: w.element === i,
            disabled: !(w.allowedElements & flagOfIndex(i)), act: at(w, R[k]) })) },
          { type: 'group', title: 'Icon', cls: 'port-iconrow', blocks: [
            { type: 'picture', src: spellIconUrl(w.icon, { mwIcon: w.mwIcon ?? null, onReady: () => w._click?.() }), alt: String(w.icon + 1), cls: 'port-spellicon' },
            { type: 'actions', layout: 'row', items: [
              { label: '\u2039', act: at(w, R.previousIcon), title: 'Previous icon' },
              { label: 'Choose', act: at(w, R.selectIcon) },
              { label: '\u203a', act: at(w, R.nextIcon), title: 'Next icon' },
            ] },
          ] }],
        ] },
      ],
      foot: [
        { label: 'Buy spell', primary: true, act: at(w, R.buySpell) },
        { label: 'New spell', act: at(w, R.newSpell) },
        { label: 'Exit', act: at(w, R.exit) },
      ],
    };
  },
};

// ── THE SPELL SHOP ─────────────────────────────────────────────────
// SHOP-PLUS (Mac: "the buy spells vendors UI in guild halls is still in classic this must be reworked to enhanced
// plus"). The guilds' and temples' Buy Spells is DFU's spellbook in BUY MODE (worldModes guildServiceSpellbook) -
// ported, not rewritten: every price is the window's own tradePrice (the building's quality against the player's
// Mercantile and Personality, the Witches Festival half), the buy is its own buyButton (the spellbook check, the
// gold check, the haggle line and the Yes/No, which take their enhanced faces), and an effect's full description is
// its own effect panel's click. The offer is the shelf on the left with each spell's price; the right is the chosen
// spell: its icon, what it costs to cast, its target and element, and every effect with its numbers.
const SB_X = (320 - SPELLBOOK_RECTS.main[2]) / 2, SB_Y = (200 - SPELLBOOK_RECTS.main[3]) / 2;
/** The price of offer row i, as the window prices its selection (it reads the selection, so it is asked with it). */
function priceOfRow(w, i) {
  const was = w.selectedIndex;
  w.selectedIndex = i;
  try { return w.tradePrice(); } finally { w.selectedIndex = was; }
}
const spellShop = {
  kind: 'spellshop',
  view(w) {
    const rows = w._rows ?? [];
    const query = w.searchQuery ?? '';
    const qTrim = query.trim();
    const gold = totalGoldAmount(w.deps.entity);
    const shelf = rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => !qTrim || spellMatchesQuery(r.spell, qTrim))
      .map(({ r, i }) => {
        const price = priceOfRow(w, i);
        return { label: r.spell?.name ?? '', value: `${price} gp`, on: i === w.selectedIndex, muted: price > gold,
          hint: price > gold ? 'More than you have' : '',
          act: () => { if (w.selectedIndex !== i) { w.selectedIndex = i; w._click?.(); } } };
      });
    const sp = w.selected;
    const fr = spellFrame(sp);
    const fx = sp ? effectRowsOf(w, sp) : [];
    const price = sp ? w.tradePrice() : 0;
    const castSp = sp ? spellPointCost(sp, w.deps.castCost) : 0;
    const canPay = price <= gold;
    return {
      title: 'Buy Spells', sub: w.deps.shopName?.() || 'The guild\u2019s spells for sale', size: 'wide',
      blocks: [
        { type: 'stats', items: [['Your gold', `${gold} gp`], ['Spells on offer', String(rows.length)], ['Price', sp ? `${price} gp` : '-', canPay ? '' : 'port-warn']] },
        { type: 'cols', template: 'minmax(0, 5fr) minmax(0, 6fr)', cols: [
          [
            {
              type: 'search',
              value: query,
              placeholder: t('spellbook.search.placeholder', 'Search spells...'),
              clearLabel: t('spellbook.search.clear', 'Clear search'),
              count: qTrim ? `${shelf.length}/${rows.length}` : '',
              onInput: (val) => { w.setSearchQuery?.(val); },
              onClear: () => { w.setSearchQuery?.(''); },
            },
            { type: 'rows', title: 'On the shelf', key: 'offer', items: shelf, maxHeight: 330, empty: qTrim ? t('spellbook.search.empty', 'No matching spells.') : 'Nothing for sale here.' },
          ],
          sp ? [
            { type: 'group', title: sp.name, cls: 'port-iconrow', blocks: [
              { type: 'picture', src: spellIconUrl(sp.icon ?? 0), alt: sp.name, cls: 'port-spellicon' },
              { type: 'stats', items: [['Casting cost', `${castSp} spell points`], ['Target', fr.target ?? '-'], ['Element', fr.element ?? '-']] },
            ] },
            { type: 'rows', title: 'Effects', key: 'fx', items: fx, empty: 'This spell has no effects.' },
            { type: 'text', rows: [canPay ? `${price} gold to learn it.` : `It costs ${price} gold. You have ${gold}.`] },
          ] : [{ type: 'text', center: true, rows: ['Choose a spell on the shelf.'] }],
        ] },
      ],
      foot: [
        { label: sp ? `Buy for ${price} gp` : 'Buy', key: 'B', primary: true, disabled: !sp, act: () => w.buyButton() },
        { label: 'Leave', key: 'E', act: at(w, SPELLBOOK_RECTS.exit, SB_X, SB_Y) },
      ],
    };
  },
};
/** The chosen spell's effects as rows: the effect's name, and its numbers under it; a press opens the effect's own
 *  description, the classic panel's click. */
function effectRowsOf(w, sp) {
  // the book's own list of the effects (empty slots dropped) - the same indexing its three panels click by
  return spellEffects(sp).slice(0, 3).map((e, k) => {
    const wd = effectWords(e);
    const name = wd ? [wd.group, wd.subgroup].filter(Boolean).join(' ') : 'Effect';
    return { label: name, sub: wd?.parts?.join(' \u00b7 ') ?? '', hint: 'What it does',
      act: at(w, SPELLBOOK_RECTS.effect[k], SB_X, SB_Y) };
  });
}

export const PORT_SPECS = Object.freeze({ guild, coven, bank, bankPurchase, transport, daedra, potionMaker, itemMaker, spellMaker, spellShop });

/**
 * The one call a host makes: under the enhanced skin (and a document to
 * draw in) the window is ported; otherwise it is handed back untouched,
 * so the classic skin is the classic window, byte for byte.
 */
export function enhancedWindow(win, kind) {
  const spec = PORT_SPECS[kind];
  if (!spec || !win || typeof document === 'undefined' || !isEnhancedPlus()) return win;
  return portWindow(win, spec);
}
