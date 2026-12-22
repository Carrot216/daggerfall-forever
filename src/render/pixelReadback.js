// @ts-check
// Pixels read off the GPU without the page waiting for it. A plain readPixels stops the page until the GPU has done
// everything asked of it before, and while a world loads that is a long queue of uploads. Here the GPU copies the pixels
// into a buffer of its own in its turn, and the page collects them on the first frame after it has.

import { waitForFrame } from '../systems/buildBreather.js';

const RGBA_BYTES = 4;

/**
 * The bound framebuffer's pixels from its bottom left corner, as readPixels answers them: RGBA bytes, the bottom row
 * first. The copy is in the GPU's queue when this returns, so the framebuffer may be unbound or drawn over at once.
 * @param {WebGL2RenderingContext} gl @param {number} width @param {number} height
 * @param {{ waitFrame?: () => Promise<void> }} [seams]
 * @returns {Promise<Uint8Array|null>} null when the context is lost before they land
 */
export async function readPixelsLater(gl, width, height, { waitFrame = waitForFrame } = {}) {
  const pixels = new Uint8Array(width * height * RGBA_BYTES);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, pixels.byteLength, gl.STREAM_READ);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);   // bound, it would take every other read of the page
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();   // an unflushed fence may never be reached
  try {
    if (!fence) return null;
    let state = /** @type {number} */ (gl.TIMEOUT_EXPIRED);
    while (state === gl.TIMEOUT_EXPIRED) {
      await waitFrame();
      state = gl.clientWaitSync(fence, 0, 0);
    }
    if (state === gl.WAIT_FAILED || gl.isContextLost()) return null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return pixels;
  } finally {
    gl.deleteSync(fence);
    gl.deleteBuffer(buffer);
  }
}
