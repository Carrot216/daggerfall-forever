// @ts-check

// A build replaces this module (scripts/shippedArtPacks.mjs) with each pack file's served path by its key
// (shippedArtPacks.js shippedArtPackKey). The source has none, so the dev server and node fetch each picture alone.

/** @type {Readonly<Record<string, string>> | null} */
export const SHIPPED_ART_PACK_FILES = null;
