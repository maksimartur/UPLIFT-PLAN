/**
 * Build the single-file artifact: dist/uplift-os.html
 *
 *   node scripts/build.mjs                       build with the test results on disk (or none)
 *   node scripts/build.mjs --out <file>          write somewhere else (side-by-side preview builds)
 *   node scripts/build.mjs --results <file>      embed another results file (to check how they render)
 *
 * Each flag may be given once, as `--out <file>` or `--out=<file>`. A flag without a file name, a
 * repeated flag or any other argument is an error, so nothing is built from a guess.
 *
 * No results file means no results yet, and the page says so. A results file that is there but
 * cannot be read (not JSON, or not the shape the page reads: src/handoff/results-shape.ts) is not
 * the same: the build warns, embeds none, and fails outright when that file was named with
 * --results.
 *
 * The page has no external requests: script, styles, fonts and test results are all inlined.
 *
 * The build info records a fingerprint of the code (scripts/lib/source-hash.mjs). The test
 * results record the same fingerprint when the checks run. If they differ, the results are from
 * an earlier version of the code: the build says so here, and the handoff page says so too.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, inlineScript } from './lib/bundle.mjs';
import { sourceHash } from './lib/source-hash.mjs';
// The same check the handoff page makes before it shows the results (Node runs the .ts as it is).
import { resultsProblem } from '../src/handoff/results-shape.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
export const RESULTS_FILE = path.join(root, 'handoff', 'test-results.json');
const fontsDir = path.join(root, 'assets', 'fonts');

/** A results file that is there but cannot be read. */
export class UnreadableResults extends Error {}

/**
 * The test results in a file. Null when there is no file: no checks have run yet. Throws
 * UnreadableResults when the file is there but is not a results file (half-written, not JSON,
 * or missing a field the page reads), so that is never mistaken for "no results yet" and never
 * embedded where the page could not show it.
 * @param {string | null | undefined} file
 */
export function readResults(file) {
  if (!file || !fs.existsSync(file)) return null;
  const where = path.relative(process.cwd(), file) || file;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    const why = error instanceof SyntaxError ? 'it is not valid JSON' : String(error instanceof Error ? error.message : error);
    throw new UnreadableResults(`results file ${where} could not be read: ${why}`);
  }
  const problem = resultsProblem(parsed);
  if (problem) throw new UnreadableResults(`results file ${where} could not be read: ${problem}`);
  return parsed;
}

/** Text that is safe inside a CSS comment inside <style>. */
function cssComment(text) {
  return `/*\n${text.replace(/\*\//g, '* /').replace(/<\/(style)/gi, '<\\/$1')}\n*/`;
}

/**
 * Fonts are embedded when a font manifest is present (assets/fonts/fonts.json, made by
 * scripts/fonts.mjs). Without one the page asks for a locally installed Inter Tight and falls
 * back to Inter Display, Inter or the system sans-serif.
 */
function fontFaceCss() {
  const manifestFile = path.join(fontsDir, 'fonts.json');
  if (!fs.existsSync(manifestFile)) return { css: '', embedded: null, bytes: 0, formats: '' };
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const blocks = [];
  let bytes = 0;
  // The licence travels with the font: the copyright line and the full licence text.
  const licenseFile = manifest.licenseFile ? path.join(fontsDir, manifest.licenseFile) : null;
  const notice = [manifest.label, manifest.copyright, manifest.license].filter(Boolean).join('\n');
  blocks.push(cssComment(`${notice}${licenseFile && fs.existsSync(licenseFile) ? `\n\n${fs.readFileSync(licenseFile, 'utf8')}` : ''}`));
  const formats = new Set();
  for (const face of manifest.faces) {
    const raw = fs.readFileSync(path.join(fontsDir, face.file));
    bytes += raw.length;
    formats.add(String(face.format).toUpperCase());
    blocks.push(
      `@font-face{font-family:${JSON.stringify(face.family)};font-style:${face.style ?? 'normal'};` +
        `font-weight:${face.weight};font-display:block;` +
        `src:url(data:${face.mime};base64,${raw.toString('base64')}) format(${JSON.stringify(face.format)});}`,
    );
  }
  return { css: blocks.join('\n'), embedded: manifest.label ?? null, bytes, formats: [...formats].join(' and ') };
}

/**
 * @param {{ out?: string, resultsFile?: string | null, warnStale?: boolean, strictResults?: boolean }} [options]
 *   resultsFile: null embeds no results. warnStale: false skips the out-of-date warning (used by
 *   run-tests.mjs for the build it is about to test, before the new results exist).
 *   strictResults: true throws when the results file is there but cannot be read; otherwise the
 *   build warns and embeds no results.
 * @returns {string} the file written
 */
export function build(options = {}) {
  const started = performance.now();
  const resultsFile = options.resultsFile === undefined ? RESULTS_FILE : options.resultsFile;
  let results = null;
  let unreadable = null;
  try {
    results = readResults(resultsFile);
  } catch (error) {
    if (options.strictResults || !(error instanceof UnreadableResults)) throw error;
    unreadable = error.message;
  }
  const fonts = fontFaceCss();
  const { code, modules } = bundle(path.join(root, 'src', 'main.ts'), { root });

  const buildInfo = {
    builtAt: new Date().toISOString(),
    sourceHash: sourceHash(root),
    embeddedFont: fonts.embedded,
    modules: modules.length,
  };

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light">
<meta name="robots" content="noindex, nofollow">
<title>UPLIFT OS</title>
<style>
${fonts.css}
html,body{margin:0;height:100%;background:#fff;color:#000;}
body{font-family:"Inter Tight","Inter Display Embedded","Inter Display","Inter",system-ui,-apple-system,"Segoe UI",sans-serif;}
#uplift-root{min-height:100%;}
</style>
</head>
<body>
<div id="uplift-root"></div>
<script type="application/json" id="uplift-test-results">${JSON.stringify(results).replace(/</g, '\\u003c')}</script>
<script type="application/json" id="uplift-build-info">${JSON.stringify(buildInfo).replace(/</g, '\\u003c')}</script>
<script>
${inlineScript(code)}
</script>
</body>
</html>
`;

  const out = options.out ? path.resolve(options.out) : path.join(dist, 'uplift-os.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
  const ms = (performance.now() - started).toFixed(0);
  const fontWords = fonts.embedded ? `, font embedded (${(fonts.bytes / 1024).toFixed(0)} KB of ${fonts.formats})` : ', no font embedded';
  const resultWords = results
    ? `, test results from ${results.ranAt ?? 'an unknown time'} embedded`
    : unreadable
      ? ', no test results embedded (the results file could not be read)'
      : ', no test results yet';
  console.log(`built ${path.relative(root, out)} — ${kb} KB, ${modules.length} modules, ${ms} ms${fontWords}${resultWords}`);
  if (unreadable) {
    console.warn(`warning: ${unreadable}. No results are embedded and the page says so. Run \`npm run handoff\` to run every check again and write the results.`);
  }
  if (results && options.warnStale !== false && results.sourceHash !== buildInfo.sourceHash) {
    console.warn(
      `warning: the embedded test results are from an earlier version of the code (checks ran ${results.ranAt ?? 'at an unknown time'}, ` +
        `code ${results.sourceHash ?? 'not recorded'}; this build is ${buildInfo.sourceHash}). The page says so. Run \`npm run handoff\` to run every check again and embed the new results.`,
    );
  }
  return out;
}

/** The flags the command line takes, each with a file name after it. */
const FLAGS = { '--out': 'out', '--results': 'results' };

/**
 * Read the command line strictly, before anything is built or written. Each of `--out <file>`
 * and `--results <file>` may be given once, as two arguments or as `--flag=<file>`. Anything else
 * is an error: an argument that is not read would quietly leave the default in place (the
 * results on disk, or dist/uplift-os.html) that the caller meant to replace.
 * @param {string[]} args process.argv.slice(2)
 * @returns {{ out?: string, results?: string }}
 */
export function parseArgs(args) {
  /** @type {{ out?: string, results?: string }} */
  const parsed = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const key = Object.hasOwn(FLAGS, name) ? FLAGS[name] : undefined;
    if (!key) throw new Error(`build: unknown argument ${arg}`);
    if (parsed[key] !== undefined) throw new Error(`build: ${name} repeated`);
    let value;
    if (eq !== -1) {
      value = arg.slice(eq + 1);
    } else {
      value = args[i + 1];
      // A flag followed by another flag, or by nothing, has no file name.
      if (value !== undefined && !value.startsWith('--')) i++;
      else value = undefined;
    }
    if (!value) throw new Error(`build: ${name} needs a file`);
    parsed[key] = value;
  }
  return parsed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { out, results } = parseArgs(process.argv.slice(2));
    if (results && !fs.existsSync(path.resolve(results))) throw new Error(`build: no results file at ${results}`);
    // A results file named on the command line must be readable: it was asked for.
    build({ out, resultsFile: results ? path.resolve(results) : undefined, strictResults: !!results });
  } catch (error) {
    console.error(String(error instanceof Error ? error.message : error));
    process.exit(1);
  }
}
