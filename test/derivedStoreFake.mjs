// @ts-check
// A derived store held in a Map, as the player's IndexedDB one answers (systems/firstVisit/firstVisitStore.js
// derivedValueStore): a value stored is a structured copy, and a sweep deletes a scope's stale keys.
import { staleKey } from '../src/systems/firstVisit/firstVisitStore.js';

/** A Map-backed derived store; `m` is its Map. */
export function storeOf() {
  const m = new Map();
  return {
    m,
    async get(/** @type {string} */ key) {
      return m.get(key) ?? null;
    },
    async set(/** @type {string} */ key, /** @type {any} */ value) {
      m.set(key, structuredClone(value));
      return true;
    },
    async sweep(/** @type {string} */ scope, /** @type {string} */ keep) {
      for (const key of [...m.keys()]) if (staleKey(key, scope, keep)) m.delete(key);
      return true;
    },
  };
}

/** The keys a store holds under `scope`. @param {{ m: Map<string, any> }} store @param {string} scope */
export const keysOf = (store, scope) => [...store.m.keys()].filter((key) => key.startsWith(scope));
