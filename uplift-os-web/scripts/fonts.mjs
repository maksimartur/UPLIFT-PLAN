/**
 * Make the embedded font: assets/fonts/*.woff2, assets/fonts/fonts.json and the licence notice.
 *
 *   node scripts/fonts.mjs [--from <dir>] [--license <file>]
 *
 * The brief asks for Inter Tight. It could not be downloaded where this build was made (no
 * package registry or font service is reachable), so the locally installed Inter Display
 * (SIL Open Font License 1.1, Debian fonts-inter) is embedded as a declared stand-in under the
 * family name "Inter Display Embedded". Every font stack still asks for "Inter Tight" first, so
 * a locally installed Inter Tight wins.
 *
 * Five upright weights cover every weight the styles use (400 to 800). Each OTF is converted
 * to WOFF 2.0 by scripts/lib/woff2.mjs (Brotli, every table kept byte for byte): no glyph is
 * removed or changed. WOFF 2.0 is about a quarter smaller than WOFF 1.0 here, and draws the same
 * text at the same widths. scripts/build.mjs inlines the faces listed in fonts.json; run this
 * once, then build. Any old faces in assets/fonts that the manifest no longer lists are removed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSfnt } from './lib/woff.mjs';
import { sfntToWoff2 } from './lib/woff2.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'assets', 'fonts');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const fromDir = arg('--from', '/usr/share/fonts/opentype/inter');
const licenseFile = arg('--license', '/usr/share/doc/fonts-inter/copyright');

export const FAMILY = 'Inter Display Embedded';
const FACES = [
  { weight: 400, source: 'InterDisplay-Regular.otf' },
  { weight: 500, source: 'InterDisplay-Medium.otf' },
  { weight: 600, source: 'InterDisplay-SemiBold.otf' },
  { weight: 700, source: 'InterDisplay-Bold.otf' },
  { weight: 800, source: 'InterDisplay-ExtraBold.otf' },
];

/** One string from the sfnt `name` table (Windows Unicode first, then Mac Roman), or null. */
function nameString(font, nameId) {
  const table = readSfnt(font).tables.find((t) => t.tag === 'name');
  if (!table) return null;
  const base = table.offset;
  const count = font.readUInt16BE(base + 2);
  const strings = base + font.readUInt16BE(base + 4);
  let mac = null;
  for (let i = 0; i < count; i++) {
    const at = base + 6 + i * 12;
    const platform = font.readUInt16BE(at);
    const id = font.readUInt16BE(at + 6);
    if (id !== nameId) continue;
    const length = font.readUInt16BE(at + 8);
    const start = strings + font.readUInt16BE(at + 10);
    const bytes = font.subarray(start, start + length);
    if (platform === 3 || platform === 0) {
      const swapped = Buffer.from(bytes);
      swapped.swap16();
      return swapped.toString('utf16le');
    }
    if (platform === 1 && mac === null) mac = bytes.toString('latin1');
  }
  return mac;
}

export function makeFonts() {
  fs.mkdirSync(outDir, { recursive: true });
  const faces = [];
  let version = null;
  let copyright = null;
  let otfBytes = 0;
  let woffBytes = 0;
  for (const face of FACES) {
    const otf = fs.readFileSync(path.join(fromDir, face.source));
    const woff = sfntToWoff2(otf);
    const file = face.source.replace(/\.otf$/, '.woff2');
    fs.writeFileSync(path.join(outDir, file), woff);
    version ??= nameString(otf, 5);
    copyright ??= nameString(otf, 0);
    otfBytes += otf.length;
    woffBytes += woff.length;
    faces.push({ family: FAMILY, weight: face.weight, style: 'normal', file, mime: 'font/woff2', format: 'woff2', source: face.source, bytes: woff.length });
    console.log(`  ${face.source} ${(otf.length / 1024).toFixed(0)} KB -> ${file} ${(woff.length / 1024).toFixed(0)} KB`);
  }
  // Faces from an earlier run (for example the WOFF 1.0 ones) are not embedded: remove them.
  const listed = new Set(faces.map((f) => f.file));
  for (const name of fs.readdirSync(outDir)) {
    if (/\.(woff2?|otf|ttf)$/.test(name) && !listed.has(name)) fs.rmSync(path.join(outDir, name));
  }

  const licenseOut = 'LICENSE-Inter.txt';
  fs.copyFileSync(licenseFile, path.join(outDir, licenseOut));

  const manifest = {
    family: FAMILY,
    label: `Inter Display${version ? ` ${version.replace(/;.*$/, '').replace(/^Version\s*/i, '').trim()}` : ''}, embedded as a stand-in for Inter Tight`,
    standInFor: 'Inter Tight',
    copyright,
    license: 'SIL Open Font License 1.1',
    licenseFile: licenseOut,
    source: `${fromDir} (Debian package fonts-inter), converted to WOFF 2.0 by scripts/fonts.mjs`,
    faces,
  };
  fs.writeFileSync(path.join(outDir, 'fonts.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`wrote assets/fonts: ${faces.length} faces, ${(otfBytes / 1024).toFixed(0)} KB of OTF -> ${(woffBytes / 1024).toFixed(0)} KB of WOFF 2.0`);
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    makeFonts();
  } catch (error) {
    console.error(String(error instanceof Error ? error.message : error));
    process.exit(1);
  }
}
