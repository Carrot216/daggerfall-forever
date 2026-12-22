// A fake for the shipped packs' decode worker (src/systems/vanillaEnhanced/vanillaEnhancedDecodeWorker.js), which the
// pack client's tests hand in through _setVePackIoForTests.

/** Fake decode workers: each answers an ask with a 1x1 picture whose red is 77, or with `mode` 'unsupported' as a
 *  worker with no OffscreenCanvas does. `made` holds every worker made, its `asks` the messages it was sent. */
export function fakeWorkers(mode = 'ok') {
  const made = [];
  const factory = () => {
    const w = {
      asks: [], dead: false,
      postMessage(msg) {
        w.asks.push(msg);
        if (w.dead) return;   // a dead worker never answers
        setTimeout(() => w.onmessage({ data: mode === 'unsupported' ? { id: msg.id, error: 'no OffscreenCanvas in a worker', unsupported: true } : { id: msg.id, width: 1, height: 1, data: Uint8Array.of(77, 0, 0, 255) } }), 0);
      },
      terminate() { w.dead = true; },
    };
    made.push(w);
    return w;
  };
  return { factory, made };
}
