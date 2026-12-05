/**
 * Convert an OpenType font with CFF outlines to WOFF 2.0, with nothing but node:zlib (Brotli).
 *
 *   https://www.w3.org/TR/WOFF2/
 *
 * Every table is kept byte for byte: each one uses the null transform. For tables other than
 * glyf and loca that is transformation version 0, so this encoder refuses TrueType outlines
 * (glyf/loca) rather than write them wrongly; the embedded faces are CFF. The tables are joined
 * in the order of the table directory (sorted by tag), with no padding between them, and the
 * whole run is compressed as one Brotli stream. No metadata or private block is written.
 */
import zlib from 'node:zlib';
import { readSfnt } from './woff.mjs';

const WOFF2_SIGNATURE = 0x774f4632; // 'wOF2'
const WOFF2_HEADER_SIZE = 48;
const SFNT_HEADER_SIZE = 12;
const SFNT_ENTRY_SIZE = 16;
const CFF_FLAVOR = 0x4f54544f; // 'OTTO'

const pad4 = (n) => (n + 3) & ~3;

/** The 63 known table tags of WOFF 2.0 (section 5.1, Known Table Tags); flag value 63 means the tag follows. */
export const KNOWN_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post',
  'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT',
  'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea',
  'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH',
  'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar',
  'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar',
  'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop',
  'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
];
const ARBITRARY_TAG = 63;

/**
 * UIntBase128: big-endian groups of 7 bits, the high bit set on every byte but the last, no
 * leading zero groups, at most 5 bytes, and the value fits in 32 bits.
 * @param {number} value
 * @returns {Buffer}
 */
export function uintBase128(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new Error(`woff2: ${value} does not fit a UIntBase128`);
  const groups = [];
  let rest = value;
  do {
    groups.unshift(rest % 128);
    rest = Math.floor(rest / 128);
  } while (rest > 0);
  return Buffer.from(groups.map((g, i) => (i < groups.length - 1 ? g | 0x80 : g)));
}

/**
 * Read one UIntBase128 at `at`, with the checks the spec asks a decoder to make.
 * @returns {{ value: number, next: number }}
 */
export function readUintBase128(buf, at) {
  let value = 0;
  for (let i = 0; i < 5; i++) {
    const byte = buf[at + i];
    if (byte === undefined) throw new Error('woff2: UIntBase128 runs past the end');
    if (i === 0 && byte === 0x80) throw new Error('woff2: UIntBase128 with a leading zero');
    if (value > 0x1ffffff) throw new Error('woff2: UIntBase128 overflows 32 bits');
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) return { value, next: at + i + 1 };
  }
  throw new Error('woff2: UIntBase128 longer than 5 bytes');
}

/**
 * @param {Buffer} sfnt the OTF file (CFF outlines)
 * @returns {Buffer} the WOFF 2.0 file
 */
export function sfntToWoff2(sfnt) {
  const { flavor, tables } = readSfnt(sfnt);
  if (flavor !== CFF_FLAVOR) throw new Error('woff2: only fonts with CFF outlines (OTTO) are supported: glyf and loca would need their own transform version');
  if (tables.some((t) => t.tag === 'glyf' || t.tag === 'loca')) throw new Error('woff2: glyf and loca tables are not supported');
  const sorted = [...tables].sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

  const head = sorted.find((t) => t.tag === 'head');
  const revision = head && head.length >= 8 ? sfnt.readUInt32BE(head.offset + 4) : 0x00010000;

  // The table directory: flags (known-tag index, or 63 and the tag), then origLength. Version 0
  // in the top two bits is the null transform for every table here, so no transformLength.
  const entries = sorted.map((t) => {
    const index = KNOWN_TAGS.indexOf(t.tag);
    const flags = Buffer.from([index >= 0 ? index : ARBITRARY_TAG]);
    const tag = index >= 0 ? Buffer.alloc(0) : Buffer.from(t.tag, 'latin1');
    return Buffer.concat([flags, tag, uintBase128(t.length)]);
  });
  const directory = Buffer.concat(entries);

  // Table data, in directory order, end to end with no padding, as one Brotli stream.
  const stream = Buffer.concat(sorted.map((t) => sfnt.subarray(t.offset, t.offset + t.length)));
  const compressed = zlib.brotliCompressSync(stream, {
    params: {
      [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_FONT,
      [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: stream.length,
    },
  });

  const totalSfntSize = SFNT_HEADER_SIZE + SFNT_ENTRY_SIZE * sorted.length + sorted.reduce((n, t) => n + pad4(t.length), 0);
  const length = pad4(WOFF2_HEADER_SIZE + directory.length + compressed.length);
  const out = Buffer.alloc(length); // zero-filled, so the padding after the stream is 0
  out.writeUInt32BE(WOFF2_SIGNATURE, 0);
  out.writeUInt32BE(flavor, 4);
  out.writeUInt32BE(length, 8);
  out.writeUInt16BE(sorted.length, 12);
  out.writeUInt16BE(0, 14); // reserved
  out.writeUInt32BE(totalSfntSize, 16);
  out.writeUInt32BE(compressed.length, 20); // totalCompressedSize
  out.writeUInt16BE(revision >>> 16, 24); // majorVersion
  out.writeUInt16BE(revision & 0xffff, 26); // minorVersion
  // metaOffset, metaLength, metaOrigLength, privOffset, privLength stay 0 (bytes 28-47).
  directory.copy(out, WOFF2_HEADER_SIZE);
  compressed.copy(out, WOFF2_HEADER_SIZE + directory.length);
  return out;
}

/**
 * Read a WOFF 2.0 file written with null transforms back into its tables. Used by the tests.
 * @param {Buffer} woff2
 */
export function readWoff2(woff2) {
  if (woff2.length < WOFF2_HEADER_SIZE || woff2.readUInt32BE(0) !== WOFF2_SIGNATURE) throw new Error('woff2: not a WOFF2 file');
  const numTables = woff2.readUInt16BE(12);
  const totalCompressedSize = woff2.readUInt32BE(20);
  let at = WOFF2_HEADER_SIZE;
  const entries = [];
  for (let i = 0; i < numTables; i++) {
    const flags = woff2[at];
    at += 1;
    const index = flags & 0x3f;
    const transform = flags >> 6;
    let tag;
    if (index === ARBITRARY_TAG) {
      tag = woff2.toString('latin1', at, at + 4);
      at += 4;
    } else {
      tag = KNOWN_TAGS[index];
    }
    const orig = readUintBase128(woff2, at);
    at = orig.next;
    const nullTransform = tag === 'glyf' || tag === 'loca' ? transform === 3 : transform === 0;
    if (!nullTransform) throw new Error(`woff2: table ${tag} is transformed; only the null transform is read here`);
    entries.push({ tag, flags, transform, origLength: orig.value });
  }
  const directoryEnd = at;
  const stream = zlib.brotliDecompressSync(woff2.subarray(directoryEnd, directoryEnd + totalCompressedSize));
  let offset = 0;
  const tables = entries.map((e) => {
    const data = stream.subarray(offset, offset + e.origLength);
    offset += e.origLength;
    return { ...e, data };
  });
  if (offset !== stream.length) throw new Error('woff2: the table lengths do not add up to the decompressed stream');
  return {
    flavor: woff2.readUInt32BE(4),
    length: woff2.readUInt32BE(8),
    numTables,
    reserved: woff2.readUInt16BE(14),
    totalSfntSize: woff2.readUInt32BE(16),
    totalCompressedSize,
    majorVersion: woff2.readUInt16BE(24),
    minorVersion: woff2.readUInt16BE(26),
    meta: [woff2.readUInt32BE(28), woff2.readUInt32BE(32), woff2.readUInt32BE(36)],
    priv: [woff2.readUInt32BE(40), woff2.readUInt32BE(44)],
    directoryEnd,
    tables,
  };
}
