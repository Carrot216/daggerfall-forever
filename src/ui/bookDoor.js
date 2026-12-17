// ═══════════════════════════════════════════════════════════════════
// EB1 - THE BOOK READER'S ONE DOOR (2026-09-12).
//
// Mac: "For the book reader, I was wondering if we could use the
// animated book in my repo project-raum." Then: "Do it."
//
// The eighth door of the shape the pause, the pack, the sheet, the
// spellbook, the chronicle, the travel map and the talk panel wear:
// ONE function builds the reader this skin shows, and the hosts'
// openBook hook (DaggerfallInventoryWindow's book arm, the shelf's
// BS1 pick) never learns which face it got. The hook moved here from
// ui/bookReader.js with the fork, so the reader has exactly one
// construction site.
//
// ── ONE MODEL, TWO FACES (the talk panel's rule) ─────────────────
//
// The classic BookReaderWindow is built on BOTH skins: its
// constructor plays OpenBook, its lines are LocalizedBook's converted
// rows, its input arm is the exit's ButtonClick. Under the enhanced
// skin the face over it is project-raum's animated book
// (ui/enhanced/enhancedBook.js over vendor/raum-book/), which cuts the model's
// laid-out labels into leaves and sets them in the skin's serif.
//
// ── THE HAND-OFF LAW STANDS ──────────────────────────────────────
//
// The inventory hands over THEN closes (UI-Arc: "a failed open still
// reports on this window - it is the live overlay until the reader
// actually shows"), so the reader mounts while the enhanced pack is
// still on the screen: its canvas sits ABOVE the pack (z-index 14 to
// the pack's 13) and the pack's close leaves it standing.
// EB4: the file lands a microtask after the pack said it was done and
// a frame before the slot drops it, so the hosts take a reader over a
// DONE occupant (townTalk.overlayDone), and the canvas is raised on
// the host's first draw - never at construction, where a declined
// hand-off left it standing over the view with nothing painting it.
// ═══════════════════════════════════════════════════════════════════

import { isEnhanced } from '../systems/uiSkin.js';
import { mountEnhancedChunk } from './enhanced/enhancedChunk.js';   // MENU1: the one lazy-chunk door
import { registerOverlay } from './enhanced/enhancedOverlays.js';   // PX28: Tab puts it away
import { requestLook } from '../player/pointerLock.js';   // MAC1: the relock rides the closing gesture
import { BookReaderWindow } from './bookReader.js';
import { BookFile } from '../formats/bookFile.js';
import { getBookFileName } from '../systems/books.js';
import { openMwBook } from '../systems/mwBooks.js';
import { openPortBook } from '../systems/portBooks.js';   // WB12c: the port's own books, read before any file
import { canonicalBookId, openSkillManualBook, skillBookMeta } from '../systems/skillBooksData.js';
import { skillBooksEnabled, studyBookPreview, performBookStudy } from '../systems/skillBooks.js';
import { t } from '../systems/textManager.js';
import { audio } from '../systems/audio.js';
import { SOUND } from '../systems/soundClips.js';
import { setBookAuthor } from '../systems/item/itemInfo.js';   // IM1: the %ba cache
import { openLocalizedBookFile } from '../systems/localizedBook.js';   // L10N3f: LocalizedBook.OpenBookFile's first arm
import { playerEntity } from '../characters/playerEntity.js';
import { recordBookRead } from '../systems/apotheosis/apotheosisCore.js';

/** Build the reader this skin wears over an opened BookFile - or
 *  (L10N3f) the language's LocalizedBook. */
export function createBookReaderWindow(bookFile) {
  const model = new BookReaderWindow(bookFile);
  // `document` for the reason every door gives: node drives the hosts
  // headless and keeps the canvas window.
  if (isEnhanced() && typeof document !== 'undefined') return enhancedBookOverlay(model);
  return model;
}

/** The hosts' openBook hook (DaggerfallInventoryWindow's book arm:
 *  OpenBook then push the reader; a failed open is the "ruined book"
 *  box, which the CALLER shows via onFail - the inventory owns its
 *  boxes). showReader swaps the host's overlay to the built window. */
export function makeOpenBookHook({ fetchBytes, showReader }) {
  return async (item, onFail) => {
    const mwId = item?.mwBookId ?? (typeof item?.message === 'string' && item.message.startsWith('mw:') ? item.message.slice(3) : null);
    if (mwId) {
      const mwBook = await openMwBook(mwId);
      if (mwBook) {
        if (mwBook._bookId) recordBookRead(playerEntity, mwBook._bookId);
        showReader(createBookReaderWindow(mwBook));
        return;
      }
    }
    const bookId = canonicalBookId(item?.message ?? -1);
    const manual = bookId != null ? openSkillManualBook(bookId) : null;
    if (manual) {
      await null;
      setBookAuthor(bookId, manual.author);
      recordBookRead(playerEntity, bookId);
      const bookFile = manual;
      showReader(createBookReaderWindow(bookFile));
      return;
    }
    const port = openPortBook(item?.message ?? -1);
    const name = port ? null : getBookFileName(item?.message ?? -1);
    if (!port && !name) { onFail?.(); return; }
    // L10N3f - LocalizedBook.OpenBookFile (LocalizedBook.cs:61-72): the
    // language's -LOC book first, and the BOK file only where it has
    // none - so a translated book never fetches the classic one. Its
    // author feeds the %ba cache as the file's does below: a running
    // game keeps the language it began in (L10N1b), so the cache speaks
    // the language BookAuthor would read first (:165-169). The port's
    // own books (WB12c) have no classic file and no -LOC one.
    const localized = name ? openLocalizedBookFile(name) : null;
    if (localized) {
      if (bookId != null) localized._bookId = bookId;
      setBookAuthor(item?.message, localized.author);
      recordBookRead(playerEntity, item?.message);
      showReader(createBookReaderWindow(localized));
      return;
    }
    try {
      let bookFile = port;
      if (bookFile) await null;   // WB12c: after the pack's close, as a fetched file lands - never inside its hand-off (EB4)
      else { bookFile = new BookFile(); bookFile.load(await fetchBytes(name), name); }
      if (bookId != null) bookFile._bookId = bookId;
      // IM1: the file's author line feeds the %ba cache - DFU reads it
      // at info time (BookAuthor :162-183); the port's read is here.
      setBookAuthor(item?.message, bookFile.author);
      recordBookRead(playerEntity, item?.message);
      showReader(createBookReaderWindow(bookFile));
    } catch (e) {
      console.warn(`[book] ${name ?? item?.message} failed to open:`, e?.message ?? e);
      onFail?.();
    }
  };
}

function enhancedBookOverlay(model) {
  let el = null;
  let studyBar = null;
  let studyFill = null;
  let studyBtn = null;
  let studyInfo = null;
  let studyMsg = null;
  let studyingAt = 0;
  let studyRaf = 0;
  let view = null;
  let torn = false;
  let mounted = false;
  let hostCanvas = null;   // the world's canvas, learned from draw(): the relock's target
  let unregister = () => {};
  const teardown = () => {
    if (torn) return;
    torn = true;   // `done` reads this: true only once the book has left
    if (studyRaf) cancelAnimationFrame(studyRaf);
    studyRaf = 0;
    studyingAt = 0;
    unregister();
    try { view?.destroy?.(); } catch { /* already gone */ }
    try { el?.remove(); } catch { /* ditto */ }
    try { studyBar?.remove(); } catch { /* ditto */ }
    el = null; studyBar = null; studyFill = null; studyBtn = null; studyInfo = null; studyMsg = null; view = null;
  };
  const relock = () => { if (hostCanvas) requestLook(hostCanvas); };
  // The exit through the FACE, so the cover shuts and the book sinks
  // before the overlay is dropped; before the face has mounted, the
  // classic arm (ButtonClick, done) and a plain teardown.
  const exit = () => {
    if (torn) return;
    if (view) view.key('Escape');
    else { if (!model.done) model.input('Escape'); relock(); teardown(); }
  };
  // EB4 (Mac: "tapping use doesn't do anything and then locks me out
  // of pointerclick in inventory"): THE CANVAS MOUNTS ON THE HOST'S
  // FIRST DRAW, not on construction. The hook builds this window
  // before it knows whether the host will take it - showReader can
  // decline - and a canvas raised at construction stood over the
  // whole view with nothing painting it, taking every pointer. Now
  // an overlay the host never draws leaves nothing behind.
  const mount = () => {
    if (mounted || torn) return;
    mounted = true;
    el = document.createElement('canvas');
    el.id = 'enhanced-book';
    // Above the enhanced pack (z 13): the inventory hands over THEN
    // closes, so for a moment both stand. No wash: the world reads
    // through, and the canvas takes every pointer so the world does not.
    el.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;z-index:14;image-rendering:pixelated;touch-action:none';
    document.body.append(el);
    unregister = registerOverlay(exit);
    // MENU1: the ONE lazy-chunk door (ui/enhanced/enhancedChunk.js).
    mountEnhancedChunk({
      load: () => import('./enhanced/enhancedBook.js'),
      mount: ({ mountEnhancedBook }) => { view = mountEnhancedBook(el, { model, onExit: teardown, relock }); },
      alive: () => !torn, host: el, onDismiss: exit, label: 'book',
    });
    const bookId = model?.book?._bookId ?? null;
    if (bookId != null && skillBooksEnabled() && skillBookMeta(bookId)) {
      studyBar = document.createElement('div');
      studyBar.id = 'enhanced-book-study-bar';
      studyBar.style.cssText = [
        'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:15',
        'display:flex;align-items:center;gap:12px;padding:8px 14px;border-radius:6px',
        'background:rgba(24,18,13,0.92);border:1px solid rgba(196,162,96,0.55)',
        'color:#efe2c4;font-family:Georgia,serif;font-size:13px;box-shadow:0 6px 22px rgba(0,0,0,0.55)',
        'max-width:min(94vw,680px);pointer-events:auto',
      ].join(';');
      studyInfo = document.createElement('span');
      studyInfo.style.cssText = 'flex:1;min-width:0;line-height:1.3';
      studyBtn = document.createElement('button');
      studyBtn.type = 'button';
      studyBtn.style.cssText = [
        'position:relative;overflow:hidden;padding:6px 14px;border-radius:4px;cursor:pointer',
        'background:#3b2b18;border:1px solid #c4a260;color:#f6e9c9;font-weight:600;font-size:13px;white-space:nowrap',
      ].join(';');
      studyFill = document.createElement('span');
      studyFill.style.cssText = 'position:absolute;inset:0;width:0%;background:rgba(196,162,96,0.35);pointer-events:none';
      studyMsg = document.createElement('span');
      studyMsg.style.cssText = 'position:relative;z-index:1';
      studyBtn.append(studyFill, studyMsg);
      studyBar.append(studyInfo, studyBtn);
      document.body.append(studyBar);

      const refreshBar = (customStatus = null) => {
        if (!studyBar || torn) return;
        const prev = studyBookPreview(playerEntity, bookId);
        const tierName = prev.tierDef ? t(prev.tierDef.nameKey, prev.tierDef.nameFallback) : '';
        const pct = prev.mode === 'classic' ? '' : ` · +${prev.stepPct}%`;
        const capStr = prev.tierCap ? ` · ${t('skillbooks.ui.cap', 'Cap {0}', String(prev.tierCap))}` : '';
        const placeBonusPct = prev.placeMod?.insight > 1 ? Math.round((prev.placeMod.insight - 1) * 100) : 0;
        const placeStr = placeBonusPct > 0 ? ` · +${placeBonusPct}%` : '';
        let outcomeStr = '';
        if (!customStatus && prev.ok && prev.mode !== 'passive') {
          if (prev.aboveCap) {
            outcomeStr = ` · ${t('skillbooks.ui.aboveCap', 'Skill {0} ≥ Cap {1} (speed only)', String(prev.curSkill), String(prev.tierCap))}`;
          } else if (prev.langGain > 0) {
            outcomeStr = ` · +${prev.langGain} ${prev.skillName}`;
          } else if (prev.insightPct > 0) {
            outcomeStr = ` · ${t('skillbooks.ui.gainUses', '+{0}% progress (rest to advance)', String(prev.insightPct))}`;
          }
        }
        studyInfo.textContent = customStatus
          || `${prev.skillName ?? ''} (${tierName}${pct}${capStr}${placeStr})${outcomeStr}`;
        if (prev.ok) {
          studyBtn.disabled = false;
          studyBtn.style.opacity = '1';
          studyBtn.style.cursor = 'pointer';
          studyMsg.textContent = t('skillbooks.ui.studyBtn', 'Study ({0}h)', String(prev.hours));
          studyBtn.title = prev.readyPending
            ? t('skillbooks.ui.readyHint', 'Skill is already ready to advance; excess insight will carry over after rest.')
            : '';
        } else {
          studyBtn.disabled = true;
          studyBtn.style.opacity = '0.6';
          studyBtn.style.cursor = 'default';
          studyMsg.textContent = prev.reasonText || t('skillbooks.err.studied', 'Already studied');
        }
      };

      const CHANNEL_MS = 1400;
      const stepChannel = () => {
        if (torn || !studyingAt) return;
        const pct = Math.min(1, (performance.now() - studyingAt) / CHANNEL_MS);
        if (studyFill) studyFill.style.width = `${Math.round(pct * 100)}%`;
        if (pct < 1) {
          studyRaf = requestAnimationFrame(stepChannel);
          return;
        }
        studyingAt = 0;
        studyRaf = 0;
        if (studyFill) studyFill.style.width = '0%';
        const res = performBookStudy(playerEntity, bookId);
        if (res?.ok) {
          audio.playOneShot(SOUND.PageTurn, 1);
          refreshBar(res.summary);
        } else {
          refreshBar(res?.reasonText || null);
        }
      };

      studyBtn.onclick = (ev) => {
        ev.stopPropagation();
        studyBtn.blur();
        if (studyingAt || studyBtn.disabled) return;
        const check = studyBookPreview(playerEntity, bookId);
        if (!check.ok) { refreshBar(check.reasonText); return; }
        studyingAt = performance.now();
        studyMsg.textContent = t('skillbooks.ui.studying', 'Studying...');
        studyRaf = requestAnimationFrame(stepChannel);
      };
      refreshBar();
    }
  };
  return {
    // THE HOST CONTRACT, in the hosts' own words (ui/pauseDoor.js's
    // shape): the arms the slots dereference, and dispose on
    // replacement.
    isChoiceWindow: true,
    get done() { return torn; },
    input(code) {
      if (torn) return;
      if (view) view.key(code);
      else if (code === 'Escape' || code === 'Enter' || code === 'KeyE') exit();
    },
    click() { return true; },   // consumed: nothing beside the book grabs the pointer
    wheel() { /* the canvas has its own wheel */ },
    hover() { /* no canvas hit-test: the book's own */ },
    tick() { /* the clock is paintBook's */ },
    /** Per frame: the first draw is the host's acceptance and mounts
     *  the canvas; after that the book paints itself, and the host's
     *  canvas is remembered for the relock. */
    draw(renderer, canvas) {
      hostCanvas = canvas ?? hostCanvas;
      if (!mounted) mount();
      view?.frame?.();
    },
    close: exit,
    dispose: teardown,
    destroy: teardown,
  };
}
