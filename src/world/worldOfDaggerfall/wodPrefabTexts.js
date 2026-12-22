// World of Daggerfall's location prefabs as text, all inside this module's one chunk. The loader reads every one of
// them when the mod's world opens, so one file costs one round trip. Only a browser build carries them: node sees an
// empty table, and the tests read the same files off the disk.

/** Every prefab's text by its file's path; empty outside a browser build.
 *  @type {Record<string, string>} */
export const WOD_PREFAB_TEXTS =
  typeof window !== 'undefined'
    ? import.meta.glob('../../../vendor/world-of-daggerfall/LocationPrefab/*.txt', {
        eager: true,
        query: '?raw',
        import: 'default',
      })
    : {};
