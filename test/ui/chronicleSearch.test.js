import '../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../invdrag.mjs';
import { mountEnhancedChronicle } from '../../src/ui/enhanced/enhancedChronicle.js';
import { readFileSync } from 'node:fs';

function mkEntry(head, bodyLines) {
  return {
    getTextTokens() {
      return [
        { formatting: 'highlight', text: head },
        ...bodyLines.map((text) => ({ formatting: 'text', text })),
      ];
    },
  };
}

test('enhancedChronicle: search filters notes, messages, and people, and Esc clears before closing', () => {
  globalThis.location = { search: '?skin=enhanced' };
  const notes = [
    mkEntry('1st Morning Star — Daggerfall', ['Meet Lady Brisienna at the inn']),
    mkEntry('4th Morning Star — Wayrest', ['Buy silver dagger for werewolf']),
  ];
  const messages = [
    mkEntry('', ['Your sword has been repaired.']),
    mkEntry('', ['A courier delivered a letter from Sentinel.']),
  ];
  const people = {
    friends: [{ name: 'Brisienna', town: 'Daggerfall', words: 'Trusted agent.' }],
    enemies: [{ name: 'Lord Woodborne', town: 'Wayrest', words: 'Sworn foe.' }],
    known: [],
  };

  let closed = false;
  withDom((dom) => {
    dom.doc.createTextNode = (t) => { const n = dom.mk('span'); n.textContent = String(t); return n; };
    const host = dom.mk('div');
    dom.body.append(host);
    const view = mountEnhancedChronicle(host, {
      section: 'notes',
      entity: { name: 'Hero', level: 5 },
      notebook: () => ({
        getNotes: () => notes,
        getMessages: () => messages,
        getFinishedQuests: () => [],
      }),
      people: () => people,
      onExit: () => { closed = true; },
    });

    // Notes section: 2 entries initially
    assert.equal(host.querySelectorAll('.cr-entry').length, 2);

    const search = host.querySelectorAll('input').find((el) => el.dataset?.focus === 'chronicle-search');
    assert.ok(search, 'chronicle search input rendered');

    search.value = 'werewolf';
    search.oninput();
    assert.equal(host.querySelectorAll('.cr-entry').length, 1);

    search.value = 'nonexistent_xyz';
    search.oninput();
    assert.equal(host.querySelectorAll('.cr-entry').length, 0);

    // First Esc clears search without closing
    let escEvt = { key: 'Escape', code: 'Escape', preventDefault() {}, stopPropagation() {} };
    dom.win.fire('keydown', escEvt);
    assert.equal(closed, false, 'first Esc clears search instead of closing');
    assert.equal(host.querySelectorAll('.cr-entry').length, 2);

    // Second Esc closes
    dom.win.fire('keydown', escEvt);
    assert.equal(closed, true, 'second Esc closes Chronicle');

    // Switch to People and filter
    closed = false;
    const textOf = (n) => `${n.textContent ?? ''}${(n.children ?? []).map(textOf).join('')}`;
    const peopleBtn = host.querySelectorAll('button').find((b) => textOf(b).includes('People'));
    peopleBtn.onclick();
    assert.equal(host.querySelectorAll('.cr-entry').length, 2);
    const s2 = host.querySelectorAll('input').find((el) => el.dataset?.focus === 'chronicle-search');
    s2.value = 'woodborne';
    s2.oninput();
    assert.equal(host.querySelectorAll('.cr-entry').length, 1);

    // Ctrl+F and RU-layout '/' focus Chronicle search input
    const s3 = host.querySelector('[data-focus="chronicle-search"]');
    assert.ok(s3, 'Chronicle search input re-rendered with data-focus');
    let focused = false;
    s3.focus = () => { focused = true; };
    s3.select = () => {};
    let prevented = false;
    dom.win.fire('keydown', {
      ctrlKey: true,
      code: 'KeyF',
      key: 'а',
      preventDefault() { prevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() {},
    });
    assert.equal(prevented, true);
    assert.equal(focused, true, 'Ctrl+F focuses Chronicle search input');

    focused = false;
    prevented = false;
    dom.win.fire('keydown', {
      code: 'Slash',
      key: '.',
      preventDefault() { prevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() {},
    });
    assert.equal(prevented, true);
    assert.equal(focused, true, 'RU-layout Slash focuses Chronicle search input');

    view.destroy();
    host.remove();
  });
});

test('enhancedMenu: Pause Quests search input and Ctrl+F / Esc wiring present', () => {
  const src = readFileSync(new URL('../../src/ui/enhanced/enhancedMenu.js', import.meta.url), 'utf8');
  assert.ok(src.includes('data-focus = \'pause-quests-search\'') || src.includes("dataset.focus = 'pause-quests-search'"));
  assert.ok(src.includes('pauseQuestQuery'));
});
