// @ts-check
// Pixels read off the GPU without the page waiting (src/render/pixelReadback.js), and the picture the renderer makes of
// them (renderer.js renderCharacterSpriteImageLater), over a stand-in context that lands a copy after a set count of frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPixelsLater } from '../../src/render/pixelReadback.js';
import { Renderer } from '../../src/render/renderer.js';

const [PACK_BUFFER, TIMED_OUT, DONE, FAILED] = [1, 2, 3, 4];

/** A context that copies `picture` once `framesToLand` frames have passed, and says what it was asked. */
function standInContext({ picture, framesToLand = 2, fence = {}, outcome = DONE }) {
  const context = {
    PIXEL_PACK_BUFFER: PACK_BUFFER, TIMEOUT_EXPIRED: TIMED_OUT, CONDITION_SATISFIED: DONE, WAIT_FAILED: FAILED, STREAM_READ: 5, RGBA: 6, UNSIGNED_BYTE: 7,
    SYNC_GPU_COMMANDS_COMPLETE: 8, FRAMEBUFFER: 9,
    /** @type {any} */ bound: null, frames: 0, live: 0, reads: /** @type {any[]} */ ([]), framebuffers: /** @type {any[]} */ ([]), lost: false,
    createBuffer: () => { context.live++; return { name: 'copy' }; },
    deleteBuffer: () => { context.live--; },
    bindBuffer: (target, buffer) => { assert.equal(target, PACK_BUFFER); context.bound = buffer; },
    bindFramebuffer: (_target, framebuffer) => { context.framebuffers.push(framebuffer); },
    bufferData: (_target, size) => { assert.ok(context.bound); assert.equal(size, picture.length); },
    readPixels: (...read) => { assert.ok(context.bound, 'into the buffer, never the page'); context.reads.push(read); },
    fenceSync: () => { if (fence) context.live++; return fence; },
    deleteSync: (sync) => { if (sync) context.live--; },
    flush: () => {},
    clientWaitSync: (_sync, _flags, timeout) => { assert.equal(timeout, 0, 'asked, never waited on'); return context.frames >= framesToLand ? outcome : TIMED_OUT; },
    isContextLost: () => context.lost,
    getBufferSubData: (_target, offset, out) => { assert.ok(context.bound); assert.equal(offset, 0); out.set(picture); },
  };
  return context;
}
const framesOf = (context) => async () => { context.frames++; };

test('the pixels land on the first frame after the GPU has made the copy, and nothing is left bound or held', async () => {
  const picture = Uint8Array.from({ length: 2 * 3 * 4 }, (_, index) => index);
  const context = standInContext({ picture, framesToLand: 3 });
  const pending = readPixelsLater(/** @type {any} */ (context), 2, 3, { waitFrame: framesOf(context) });
  assert.deepEqual(context.reads, [[0, 0, 2, 3, context.RGBA, context.UNSIGNED_BYTE, 0]], 'the copy is asked at once');
  assert.equal(context.bound, null, 'and the buffer is let go before anyone else reads');
  assert.deepEqual(await pending, picture);
  assert.equal(context.frames, 3);
  assert.equal(context.bound, null);
  assert.equal(context.live, 0, 'the buffer and the fence are gone');
});

test('a context lost before the copy lands gives no pixels, and holds nothing', async () => {
  const picture = new Uint8Array(4);
  const failing = standInContext({ picture, outcome: FAILED });
  assert.equal(await readPixelsLater(/** @type {any} */ (failing), 1, 1, { waitFrame: framesOf(failing) }), null);
  assert.equal(failing.live, 0);
  const fenceless = standInContext({ picture, fence: /** @type {any} */ (null) });
  assert.equal(await readPixelsLater(/** @type {any} */ (fenceless), 1, 1, { waitFrame: framesOf(fenceless) }), null);
  assert.equal(fenceless.live, 0);
  const lost = standInContext({ picture });
  lost.lost = true;
  assert.equal(await readPixelsLater(/** @type {any} */ (lost), 1, 1, { waitFrame: framesOf(lost) }), null);
  assert.equal(lost.live, 0);
});

test('the renderer\'s later picture: drawn before it returns, read off the sprite\'s target, the frame\'s own bound again, and top row first', async () => {
  const picture = Uint8Array.from([...Array(8).fill(1), ...Array(8).fill(2)]);   // GL's bottom row of ones, its top row of twos
  const context = standInContext({ picture, framesToLand: 0 });
  /** @type {any[]} */
  const drawn = [];
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    gl: context, _frameFbo: 'frame', _charSpriteRT: () => ({ fbo: 'sprite' }), _drawSpriteImage: (...asked) => { drawn.push(asked); },
  });
  const pending = renderer.renderCharacterSpriteImageLater(readPixelsLater, 'mesh', 'model', 'proj', 'view', 2, 2);
  assert.deepEqual(drawn, [['mesh', 'model', 'proj', 'view', 2, 2, true]], 'drawn, under the studio\'s light, before the mesh is let go');
  assert.deepEqual(context.framebuffers, ['sprite', 'frame']);
  const image = await pending;
  assert.deepEqual([image.width, image.height], [2, 2]);
  assert.deepEqual([...image.data], [...Array(8).fill(2), ...Array(8).fill(1)]);
});
