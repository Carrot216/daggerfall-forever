import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChoiceWindow, stripChoicePrompt } from '../../src/ui/talkWindow.js';
import { ActionTextBox } from '../../src/ui/actionText.js';
import { createTownTalk } from '../../src/scenes/townTalk.js';
import { HudText } from '../../src/ui/hud/hudText.js';
import { drawEnhancedChoice, closeEnhancedChoice } from '../../src/ui/enhanced/enhancedDialog.js';

function fakeNode(tag) {
  const n = {
    tagName: tag.toUpperCase(),
    children: [],
    parent: null,
    className: '',
    textContent: '',
    id: '',
    style: { setProperty() {} },
    attrs: {},
    dataset: {},
    listeners: {},
    append(...cs) {
      for (const c of cs) {
        if (c && typeof c === 'object') {
          c.parent = n;
          n.children.push(c);
        }
      }
    },
    setAttribute(k, v) { n.attrs[k] = v; },
    removeAttribute(k) { delete n.attrs[k]; },
    addEventListener(type, fn) { (n.listeners[type] ??= []).push(fn); },
    remove() {
      if (n.parent) {
        n.parent.children.splice(n.parent.children.indexOf(n), 1);
        n.parent = null;
      }
      n.removed = true;
    },
  };
  return n;
}

function fakeDocument() {
  const doc = { createElement: (t) => fakeNode(t) };
  doc.head = fakeNode('head');
  doc.body = fakeNode('body');
  const byId = (n, id) => {
    if (n.id === id) return n;
    for (const c of n.children) {
      const f = byId(c, id);
      if (f) return f;
    }
    return null;
  };
  doc.getElementById = (id) => byId(doc.head, id) ?? byId(doc.body, id);
  return doc;
}

const find = (n, cls, out = []) => {
  if (typeof n.className === 'string' && n.className.split(/\s+/).includes(cls)) out.push(n);
  for (const c of n.children ?? []) find(c, cls, out);
  return out;
};

test('ChoiceWindow keeps window open and presents consequences in header when action notifies', () => {
  const hadDoc = globalThis.document;
  const doc = fakeDocument();
  globalThis.document = doc;

  try {
    const hud = new HudText('choice-test');
    let chosen = false;

    const win = new ChoiceWindow({
      lines: [
        '[EVENT: Interprovincial Skirmish]',
        'Conflicting sides: [Dragontail Mountains Defenders] vs [Mournoth Vanguard]. Make your choice:',
      ],
      options: [
        {
          code: 'Digit1',
          label: '1 - Pay 50 gold',
          action: () => {
            chosen = true;
            hud.add('Toll paid: 50 gold deducted.');
            hud.add('Guard says: "Move along."');
          },
        },
        {
          code: 'Digit2',
          label: '2 - Refuse',
          action: () => {},
        },
      ],
    });

    assert.equal(win.done, false);
    assert.equal(win.concluded, false);
    assert.equal(win.consequences, null);
    assert.equal(
      win.lines[1],
      'Conflicting sides: [Dragontail Mountains Defenders] vs [Mournoth Vanguard]. Make your choice:',
      'initial prompt remains untouched while choices are active',
    );

    // Pick option 1
    win.input('Digit1');

    assert.equal(chosen, true);
    assert.equal(win.done, false, 'window stays open to show consequences');
    assert.equal(win.concluded, true);
    assert.equal(
      win.lines[1],
      'Conflicting sides: [Dragontail Mountains Defenders] vs [Mournoth Vanguard].',
      'Make your choice: is trimmed from lines on the concluded stage',
    );
    assert.deepEqual(win.consequences, [
      'Toll paid: 50 gold deducted.',
      'Guard says: "Move along."',
    ]);
    assert.equal(win.options.length, 1);
    assert.equal(win.options[0].code, 'Escape');

    // Enhanced dialog rendering presents consequences header and close button
    const drawn = drawEnhancedChoice(win, win.lines, win.options, doc);
    assert.equal(drawn, true);

    const shell = find(doc.body, 'dlg-choice')[0];
    assert.ok(shell, 'dialog shell created');
    const head = find(shell, 'dlg-head')[0];
    assert.ok(head, 'consequences header rendered');
    assert.equal(head.children.length, 2);
    assert.equal(head.children[0].textContent, 'Toll paid: 50 gold deducted.');
    assert.equal(head.children[1].textContent, 'Guard says: "Move along."');

    // dlg-body displays trimmed line without Make your choice:
    const body = find(shell, 'dlg-body')[0];
    assert.ok(body, 'dialog body rendered');
    assert.equal(body.children[1].textContent, 'Conflicting sides: [Dragontail Mountains Defenders] vs [Mournoth Vanguard].');

    // Check close button
    const btns = find(shell, 'dlg-btn');
    assert.equal(btns.length, 1);

    // Dismiss window via Escape or confirm
    win.input('Escape');
    assert.equal(win.done, true, 'window finishes after close input');
  } finally {
    closeEnhancedChoice();
    if (hadDoc === undefined) delete globalThis.document;
    else globalThis.document = hadDoc;
  }
});

test('ChoiceWindow closes immediately when chosen action produces no notifications', () => {
  let chosen = false;
  const win = new ChoiceWindow({
    lines: ['A quiet crossroad.'],
    options: [
      {
        code: 'Digit1',
        label: '1 - Go north',
        action: () => {
          chosen = true;
        },
      },
    ],
  });

  win.input('Digit1');
  assert.equal(chosen, true);
  assert.equal(win.done, true, 'window closes immediately when no notifications were emitted');
  assert.equal(win.consequences, null);
});

test('stripChoicePrompt removes choice prompt suffix across locales', () => {
  assert.equal(
    stripChoicePrompt('Conflicting sides: [A] vs [B]. Make your choice:'),
    'Conflicting sides: [A] vs [B].',
  );
  assert.equal(
    stripChoicePrompt('Стороны конфликта: [A] против [B]. Сделайте выбор:'),
    'Стороны конфликта: [A] против [B].',
  );
  assert.equal(
    stripChoicePrompt('Konfliktparteien: [A] gegen [B]. Trefft Eure Wahl:'),
    'Konfliktparteien: [A] gegen [B].',
  );
  assert.equal(
    stripChoicePrompt('Bandos en conflicto: [A] contra [B]. Elige tu bando:'),
    'Bandos en conflicto: [A] contra [B].',
  );
  assert.equal(
    stripChoicePrompt('Factions rivales : [A] contre [B]. Faites votre choix :'),
    'Factions rivales : [A] contre [B].',
  );
  assert.equal(
    stripChoicePrompt('Plain narrative text without prompt.'),
    'Plain narrative text without prompt.',
  );
});

function synthFnt() {
  const bytes = new Uint8Array(4 + 240 * 4 + 240 * 32);
  const v = new DataView(bytes.buffer);
  v.setUint16(0, 5, true);
  v.setUint16(2, 7, true);
  for (let i = 0; i < 240; i++) {
    v.setUint16(4 + i * 4, 4 + 240 * 4 + i * 32, true);
    v.setUint16(4 + i * 4 + 2, 4, true);
  }
  return bytes;
}

test('ChoiceWindow is dropped before microtask notice push and never repaints behind it', async () => {
  const hadDoc = globalThis.document;
  const hadLoc = Object.hasOwn(globalThis, 'location') ? globalThis.location : undefined;
  const doc = fakeDocument();
  globalThis.document = doc;
  globalThis.location = { search: '?skin=enhanced' };

  try {
    const canvas = { width: 640, height: 400, clientWidth: 640, getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }) };
    const townTalk = createTownTalk({
      renderer: { uploadTexture: (_k, n) => `tex:${n}`, createTexture: () => ({}), drawScreenQuad: () => {} },
      canvas,
      fetchBytes: async (n) => {
        if (n === 'FONT0003.FNT') return synthFnt();
        throw new Error('no ARENA2');
      },
      playerEntity: { name: 'T', stats: { personality: 50 }, skills: 30, skillUses: [] },
      regionIndex: 0,
    });
    await townTalk.ensureLoaded();

    const choiceWin = new ChoiceWindow({
      lines: ['War Skirmish'],
      options: [
        {
          code: 'Digit3',
          label: '3. Reconcile & Pacify',
          action: () => {
            Promise.resolve().then(() => townTalk.pushOverlay(new ActionTextBox(['EVENT COMPLETED'])));
          },
        },
      ],
    });
    townTalk.showOverlay(choiceWin);
    townTalk.frame(0.016);

    const btn = find(doc.body, 'dlg-btn')[0];
    assert.ok(btn, 'enhanced choice button is rendered');
    for (const fn of btn.listeners.click ?? []) fn({ preventDefault() {}, stopPropagation() {} });
    assert.equal(choiceWin.done, true, 'choice window marked done immediately on click');

    // Microtask runs before next frame()
    await Promise.resolve();
    assert.ok(townTalk.overlay instanceof ActionTextBox, 'notice panel is now top overlay');

    townTalk.frame(0.016);
    assert.equal(find(doc.body, 'dlg-choice').length, 0, 'finished ChoiceWindow must not repaint behind notice');

    // Dismissing the notice clears the overlay completely (does not uncover finished ChoiceWindow)
    townTalk.overlay.input('confirm');
    townTalk.frame(0.016);
    assert.equal(townTalk.overlay, null, 'dismissing notice leaves no stale ChoiceWindow behind');
  } finally {
    closeEnhancedChoice();
    if (hadLoc === undefined) delete globalThis.location;
    else globalThis.location = hadLoc;
    if (hadDoc === undefined) delete globalThis.document;
    else globalThis.document = hadDoc;
  }
});

test('ChoiceWindow finished synchronously inside action is not painted behind pushed notice and clears in one dismiss', async () => {
  const hadDoc = globalThis.document;
  const hadLoc = Object.hasOwn(globalThis, 'location') ? globalThis.location : undefined;
  const doc = fakeDocument();
  globalThis.document = doc;
  globalThis.location = { search: '?skin=enhanced' };

  try {
    const canvas = { width: 640, height: 400, clientWidth: 640, getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }) };
    const townTalk = createTownTalk({
      renderer: { uploadTexture: (_k, n) => `tex:${n}`, createTexture: () => ({}), drawScreenQuad: () => {} },
      canvas,
      fetchBytes: async (n) => {
        if (n === 'FONT0003.FNT') return synthFnt();
        throw new Error('no ARENA2');
      },
      playerEntity: { name: 'T', stats: { personality: 50 }, skills: 30, skillUses: [] },
      regionIndex: 0,
    });
    await townTalk.ensureLoaded();

    const choiceWin = new ChoiceWindow({
      lines: ['Skirmish'],
      options: [
        {
          code: 'Digit1',
          label: '1. Act',
          action: () => {
            townTalk.pushOverlay(new ActionTextBox(['EVENT COMPLETED']));
          },
        },
      ],
    });
    townTalk.showOverlay(choiceWin);
    townTalk.frame(0.016);

    const btn = find(doc.body, 'dlg-btn')[0];
    assert.ok(btn, 'enhanced choice button is rendered');
    for (const fn of btn.listeners.click ?? []) fn({ preventDefault() {}, stopPropagation() {} });
    assert.equal(choiceWin.done, true, 'choice window marked done after click');
    assert.ok(townTalk.overlay instanceof ActionTextBox, 'notice panel is now top overlay');

    townTalk.frame(0.016);
    assert.equal(find(doc.body, 'dlg-choice').length, 0, 'finished ChoiceWindow must not be painted behind notice');

    townTalk.overlay.input('confirm');
    townTalk.frame(0.016);
    assert.equal(townTalk.overlay, null, 'single dismiss clears both notice and finished ChoiceWindow');
  } finally {
    closeEnhancedChoice();
    if (hadLoc === undefined) delete globalThis.location;
    else globalThis.location = hadLoc;
    if (hadDoc === undefined) delete globalThis.document;
    else globalThis.document = hadDoc;
  }
});
