// @ts-check

// A zip written STORED (method 0, no zip64): the save transfer, the replacement export, the place packs and the build's
// shipped-art packs write theirs here. The reader is scenes/dataSource.js readZipEntries.

const enc = new TextEncoder();

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
/** The CRC-32 a zip entry and a PNG chunk carry, over `bytes`. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** entries [{ name, data: Uint8Array | Blob, crc? }] -> a zip's parts in order, method 0, no zip64: each entry's
 *  header and data, the central directory and its end. A Blob's CRC is given, as its bytes are not read here. */
export function zipStoreParts(entries) {
  const locals = [],
    centrals = [];
  let offset = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255];
  const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  for (const { name, data, crc: given } of entries) {
    const nameB = enc.encode(name),
      crc = given ?? crc32(data),
      size = data instanceof Uint8Array ? data.length : data.size;
    const local = new Uint8Array([
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(0x0800),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(size),
      ...u32(size),
      ...u16(nameB.length),
      ...u16(0),
      ...nameB,
    ]);
    locals.push(local, data);
    centrals.push(
      new Uint8Array([
        ...u32(0x02014b50),
        ...u16(20),
        ...u16(20),
        ...u16(0x0800),
        ...u16(0),
        ...u16(0),
        ...u16(0),
        ...u32(crc),
        ...u32(size),
        ...u32(size),
        ...u16(nameB.length),
        ...u16(0),
        ...u16(0),
        ...u16(0),
        ...u16(0),
        ...u32(0),
        ...u32(offset),
        ...nameB,
      ]),
    );
    offset += local.length + size;
  }
  const centralSize = centrals.reduce((a, c) => a + c.length, 0);
  const eocd = new Uint8Array([
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(entries.length),
    ...u16(entries.length),
    ...u32(centralSize),
    ...u32(offset),
    ...u16(0),
  ]);
  return [...locals, ...centrals, eocd];
}
/** entries [{ name, data: Uint8Array }] -> one zip, method 0, no zip64 */
export function zipStore(entries) {
  const parts = zipStoreParts(entries);
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  for (const part of parts) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}
