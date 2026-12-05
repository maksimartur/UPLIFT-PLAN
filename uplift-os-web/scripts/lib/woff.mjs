/**
 * Convert an OpenType / TrueType font (sfnt) to WOFF 1.0, with nothing but node:zlib.
 *
 *   https://www.w3.org/TR/WOFF/
 *
 * Every table is kept byte for byte. Each one is zlib-compressed on its own and stored raw when
 * compression does not make it smaller. The table directory keeps the original checksums, is
 * sorted by tag, and every table starts on a 4-byte boundary, zero-padded to the next one.
 * No metadata or private block is written.
 */
import zlib from 'node:zlib';

const WOFF_SIGNATURE = 0x774f4646; // 'wOFF'
const WOFF_HEADER_SIZE = 44;
const WOFF_ENTRY_SIZE = 20;
const SFNT_HEADER_SIZE = 12;
const SFNT_ENTRY_SIZE = 16;

const pad4 = (n) => (n + 3) & ~3;

/**
 * Read the sfnt table directory.
 * @param {Buffer} sfnt
 * @returns {{ flavor: number, tables: Array<{ tag: string, checksum: number, offset: number, length: number }> }}
 */
export function readSfnt(sfnt) {
  if (sfnt.length < SFNT_HEADER_SIZE) throw new Error('woff: not an sfnt font (too short)');
  const flavor = sfnt.readUInt32BE(0);
  // 0x00010000 TrueType, 'OTTO' CFF, 'true' old Apple TrueType.
  if (flavor !== 0x00010000 && flavor !== 0x4f54544f && flavor !== 0x74727565) {
    throw new Error(`woff: not an sfnt font (flavor 0x${flavor.toString(16)})`);
  }
  const numTables = sfnt.readUInt16BE(4);
  if (SFNT_HEADER_SIZE + numTables * SFNT_ENTRY_SIZE > sfnt.length) throw new Error('woff: table directory runs past the end of the font');
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const at = SFNT_HEADER_SIZE + i * SFNT_ENTRY_SIZE;
    const table = {
      tag: sfnt.toString('latin1', at, at + 4),
      checksum: sfnt.readUInt32BE(at + 4),
      offset: sfnt.readUInt32BE(at + 8),
      length: sfnt.readUInt32BE(at + 12),
    };
    if (table.offset + table.length > sfnt.length) throw new Error(`woff: table ${table.tag} runs past the end of the font`);
    tables.push(table);
  }
  return { flavor, tables };
}

/**
 * @param {Buffer} sfnt the OTF/TTF file
 * @returns {Buffer} the WOFF 1.0 file
 */
export function sfntToWoff(sfnt) {
  const { flavor, tables } = readSfnt(sfnt);
  const sorted = [...tables].sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

  // The font version goes in the WOFF header; it comes from head.fontRevision (16.16 fixed).
  const head = sorted.find((t) => t.tag === 'head');
  const revision = head && head.length >= 8 ? sfnt.readUInt32BE(head.offset + 4) : 0x00010000;

  let totalSfntSize = SFNT_HEADER_SIZE + SFNT_ENTRY_SIZE * sorted.length;
  let offset = WOFF_HEADER_SIZE + WOFF_ENTRY_SIZE * sorted.length;
  const blocks = sorted.map((t) => {
    const raw = sfnt.subarray(t.offset, t.offset + t.length);
    const deflated = zlib.deflateSync(raw, { level: 9 });
    const data = deflated.length < raw.length ? deflated : raw;
    const block = { ...t, data, at: offset };
    offset += pad4(data.length);
    totalSfntSize += pad4(t.length);
    return block;
  });
  const length = offset;

  const out = Buffer.alloc(length); // zero-filled, so every pad byte is 0
  out.writeUInt32BE(WOFF_SIGNATURE, 0);
  out.writeUInt32BE(flavor, 4);
  out.writeUInt32BE(length, 8);
  out.writeUInt16BE(sorted.length, 12);
  out.writeUInt16BE(0, 14); // reserved
  out.writeUInt32BE(totalSfntSize, 16);
  out.writeUInt16BE(revision >>> 16, 20); // majorVersion
  out.writeUInt16BE(revision & 0xffff, 22); // minorVersion
  // metaOffset, metaLength, metaOrigLength, privOffset, privLength stay 0 (bytes 24-43).

  blocks.forEach((b, i) => {
    const at = WOFF_HEADER_SIZE + i * WOFF_ENTRY_SIZE;
    out.write(b.tag, at, 4, 'latin1');
    out.writeUInt32BE(b.at, at + 4);
    out.writeUInt32BE(b.data.length, at + 8); // compLength, without padding
    out.writeUInt32BE(b.length, at + 12); // origLength
    out.writeUInt32BE(b.checksum, at + 16); // origChecksum, as in the original font
    b.data.copy(out, b.at);
  });
  return out;
}

/**
 * Read a WOFF 1.0 file back into its tables. Used by the tests to check a round trip.
 * @param {Buffer} woff
 * @returns {{ flavor: number, length: number, totalSfntSize: number, majorVersion: number, minorVersion: number,
 *   tables: Array<{ tag: string, offset: number, compLength: number, origLength: number, checksum: number, data: Buffer }> }}
 */
export function readWoff(woff) {
  if (woff.length < WOFF_HEADER_SIZE || woff.readUInt32BE(0) !== WOFF_SIGNATURE) throw new Error('woff: not a WOFF file');
  const numTables = woff.readUInt16BE(12);
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const at = WOFF_HEADER_SIZE + i * WOFF_ENTRY_SIZE;
    const offset = woff.readUInt32BE(at + 4);
    const compLength = woff.readUInt32BE(at + 8);
    const origLength = woff.readUInt32BE(at + 12);
    const stored = woff.subarray(offset, offset + compLength);
    const data = compLength < origLength ? zlib.inflateSync(stored) : Buffer.from(stored);
    tables.push({ tag: woff.toString('latin1', at, at + 4), offset, compLength, origLength, checksum: woff.readUInt32BE(at + 16), data });
  }
  return {
    flavor: woff.readUInt32BE(4),
    length: woff.readUInt32BE(8),
    totalSfntSize: woff.readUInt32BE(16),
    majorVersion: woff.readUInt16BE(20),
    minorVersion: woff.readUInt16BE(22),
    tables,
  };
}
