/**
 * The handoff build's own tools: the code fingerprint that tells current test results from old
 * ones, the OTF to WOFF 1.0 and WOFF 2.0 converters behind the embedded stand-in font, the font
 * manifest, and the one shared list of studio surface labels.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sourceHash, hashedFiles } from '../../scripts/lib/source-hash.mjs';
import { readSfnt, readWoff, sfntToWoff } from '../../scripts/lib/woff.mjs';
import { KNOWN_TAGS, readUintBase128, readWoff2, sfntToWoff2, uintBase128 } from '../../scripts/lib/woff2.mjs';
import { ARTIST_ARRIVALS, BOOKING_BUSY_TIMES, STUDIO_SURFACES, WALK_IN_BOOKING, WALK_IN_WEBSITE } from '../../src/core/studio-surfaces.ts';
import { resultsProblem } from '../../src/handoff/results-shape.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const buildScript = path.join(root, 'scripts', 'build.mjs');

/** A results file in the shape scripts/run-tests.mjs writes and the handoff page reads. */
function fullResults(sourceHash?: string) {
  const suite = (file: string) => ({
    total: 2,
    passed: 1,
    failed: 0,
    skipped: 1,
    flaky: 0,
    exitCode: 0,
    durationMs: 1200,
    files: 1,
    tests: [
      { file, name: 'one', status: 'passed', durationMs: 3.5, error: null },
      { file, name: 'two', project: 'desktop', status: 'skipped', durationMs: 0, error: null, reason: 'covered elsewhere' },
    ],
  });
  return {
    ranAt: '2026-12-05T14:32:59.160Z',
    ...(sourceHash ? { sourceHash } : {}),
    durationMs: 40000,
    environment: { node: 'v22.23.5', typescript: '6.0.2', playwright: '1.63.0', browser: 'Chromium (headless)', platform: 'linux x64' },
    typecheck: { ok: true, errors: 0, firstErrors: [], durationMs: 1 },
    build: { ok: true, error: null },
    unit: suite('tests/unit/a.test.ts'),
    e2e: { ...suite('tests/e2e/a.spec.ts'), projects: ['desktop'], note: null },
    ok: true,
  };
}

function tempProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uplift-hash-'));
  const write = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('src/main.ts', 'export const a = 1;\n');
  write('tests/unit/a.test.ts', 'test("a", () => {});\n');
  write('scripts/build.mjs', 'console.log(1);\n');
  write('handoff/test-results.json', '{}');
  write('dist/uplift-os.html', '<!doctype html>');
  return dir;
}

describe('the code fingerprint', () => {
  test('changes when any file under src, tests or scripts changes, and only then', () => {
    const dir = tempProject();
    const first = sourceHash(dir);
    assert.match(first, /^[0-9a-f]{16}$/);
    assert.equal(sourceHash(dir), first, 'the same code gives the same fingerprint');

    // Clocks do not matter: touching a file without changing it keeps the fingerprint.
    const later = new Date(Date.now() + 3_600_000);
    fs.utimesSync(path.join(dir, 'src/main.ts'), later, later);
    assert.equal(sourceHash(dir), first);

    // Results, the built file and dot files are not the code.
    fs.writeFileSync(path.join(dir, 'handoff/test-results.json'), '{"ranAt":"later"}');
    fs.writeFileSync(path.join(dir, 'dist/uplift-os.html'), '<!doctype html><p>rebuilt');
    fs.writeFileSync(path.join(dir, 'src/.main.ts.swp'), 'editor');
    assert.equal(sourceHash(dir), first);

    for (const rel of ['src/main.ts', 'tests/unit/a.test.ts', 'scripts/build.mjs']) {
      const file = path.join(dir, rel);
      const before = fs.readFileSync(file, 'utf8');
      fs.writeFileSync(file, `${before} `);
      assert.notEqual(sourceHash(dir), first, `${rel} changed`);
      fs.writeFileSync(file, before);
      assert.equal(sourceHash(dir), first, `${rel} restored`);
    }

    // A new file counts, and so does a rename.
    fs.writeFileSync(path.join(dir, 'tests/unit/b.test.ts'), '');
    assert.notEqual(sourceHash(dir), first);
    fs.rmSync(path.join(dir, 'tests/unit/b.test.ts'));
    fs.renameSync(path.join(dir, 'src/main.ts'), path.join(dir, 'src/other.ts'));
    assert.notEqual(sourceHash(dir), first);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('covers this project’s source, tests and scripts, and not the results or the built file', () => {
    const files = hashedFiles(root);
    assert.ok(files.includes('src/main.ts'));
    assert.ok(files.includes('scripts/build.mjs'));
    assert.ok(files.includes('scripts/run-tests.mjs'));
    assert.ok(files.some((f) => f.startsWith('tests/e2e/')));
    assert.ok(files.some((f) => f.startsWith('tests/unit/')));
    assert.ok(!files.some((f) => f.startsWith('handoff/') || f.startsWith('dist/') || f.startsWith('test-results/')));
  });

  test('build.mjs records it, embeds the results it is given, and warns when they are from other code', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uplift-build-'));
    const out = path.join(dir, 'page.html');
    const hash = sourceHash(root);
    const results = (sourceHash?: string) => fullResults(sourceHash);
    const run = (fixture: object) => {
      const file = path.join(dir, 'results.json');
      fs.writeFileSync(file, JSON.stringify(fixture));
      const child = spawnSync(process.execPath, [path.join(root, 'scripts', 'build.mjs'), '--out', out, '--results', file], { cwd: root, encoding: 'utf8' });
      assert.equal(child.status, 0, child.stderr);
      const html = fs.readFileSync(out, 'utf8');
      const json = (id: string) => JSON.parse(new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(html)![1]!);
      return { stderr: child.stderr, stdout: child.stdout, build: json('uplift-build-info'), embedded: json('uplift-test-results') };
    };

    const same = run(results(hash));
    assert.equal(same.build.sourceHash, hash, 'the build info records the fingerprint');
    assert.equal(same.embedded.sourceHash, hash, 'the given results are the ones embedded');
    assert.doesNotMatch(same.stderr, /earlier version of the code/);

    for (const other of [results('0123456789abcdef'), results(undefined)]) {
      const stale = run(other);
      assert.match(stale.stderr, /warning: the embedded test results are from an earlier version of the code/);
      assert.match(stale.stderr, /npm run handoff/);
    }

    const missing = spawnSync(process.execPath, [path.join(root, 'scripts', 'build.mjs'), '--out', out, '--results', path.join(dir, 'nope.json')], { cwd: root, encoding: 'utf8' });
    assert.notEqual(missing.status, 0, 'a results file that does not exist is an error, not an empty section');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a results file that is there but cannot be read is never taken for no results yet', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uplift-bad-results-'));
    const out = path.join(dir, 'page.html');
    const bad = {
      'half-written.json': '{"ranAt":"2026-12-05T14:32:59.160Z","unit":{"tests":[',
      'not-results.json': JSON.stringify({ ranAt: '2026-12-05T14:32:59.160Z' }),
      'null.json': 'null',
    };
    for (const [name, text] of Object.entries(bad)) fs.writeFileSync(path.join(dir, name), text);

    // Named with --results: the build fails and says why.
    for (const name of Object.keys(bad)) {
      const child = spawnSync(process.execPath, [path.join(root, 'scripts', 'build.mjs'), '--out', out, '--results', path.join(dir, name)], { cwd: root, encoding: 'utf8' });
      assert.notEqual(child.status, 0, `${name}: an unreadable results file named on the command line fails the build`);
      assert.match(child.stderr, new RegExp(`results file .*${name.replace('.', '\\.')} could not be read`), name);
      assert.doesNotMatch(child.stdout, /no test results yet/, name);
      assert.ok(!fs.existsSync(out), `${name}: nothing is written`);
    }

    // The results file on disk (how npm run build reads it): a warning, the page builds, nothing embedded.
    const { build, readResults, UnreadableResults } = await import('../../scripts/build.mjs');
    assert.equal(readResults(path.join(dir, 'nope.json')), null, 'no file: no results yet');
    assert.throws(() => readResults(path.join(dir, 'half-written.json')), UnreadableResults);
    const logs: string[] = [];
    const warns: string[] = [];
    const { log, warn } = console;
    console.log = (...args: unknown[]) => void logs.push(args.join(' '));
    console.warn = (...args: unknown[]) => void warns.push(args.join(' '));
    try {
      build({ out, resultsFile: path.join(dir, 'half-written.json') });
    } finally {
      console.log = log;
      console.warn = warn;
    }
    assert.match(warns.join('\n'), /warning: results file .*half-written\.json could not be read: it is not valid JSON/);
    assert.match(logs.join('\n'), /the results file could not be read/);
    assert.doesNotMatch(logs.join('\n'), /no test results yet/);
    const html = fs.readFileSync(out, 'utf8');
    assert.match(html, /<script type="application\/json" id="uplift-test-results">null<\/script>/, 'no results are embedded');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('build.mjs and run-tests.mjs both take it from the one shared module', () => {
    for (const script of ['scripts/build.mjs', 'scripts/run-tests.mjs']) {
      const text = fs.readFileSync(path.join(root, script), 'utf8');
      assert.match(text, /import \{ sourceHash \} from '\.\/lib\/source-hash\.mjs'/, script);
      assert.match(text, /sourceHash\(root\)/, script);
    }
  });
});

describe('the shape of a results file', () => {
  test('a results file as run-tests.mjs writes it passes, with or without a fingerprint, and so does the one on disk', () => {
    assert.equal(resultsProblem(fullResults('0123456789abcdef')), null);
    assert.equal(resultsProblem(fullResults()), null, 'results from before the fingerprint was recorded still count');
    const onDisk = path.join(root, 'handoff', 'test-results.json');
    if (fs.existsSync(onDisk)) assert.equal(resultsProblem(JSON.parse(fs.readFileSync(onDisk, 'utf8'))), null, 'handoff/test-results.json');
  });

  test('anything missing or of the wrong kind that the page reads is named', () => {
    /** A full results file with one thing changed. */
    const without = (change: (r: ReturnType<typeof fullResults> & Record<string, unknown>) => void): unknown => {
      const r = structuredClone(fullResults()) as ReturnType<typeof fullResults> & Record<string, unknown>;
      change(r);
      return r;
    };
    const cases: Array<[unknown, RegExp]> = [
      [null, /no unit and browser test results/],
      [[], /no unit and browser test results/],
      [{ unit: [], e2e: [] }, /no unit and browser test results/],
      [{ unit: {}, e2e: null }, /no unit and browser test results/],
      [{ unit: {}, e2e: {} }, /not a results file the page can show \(ranAt is missing\)/],
      [{ ...fullResults(), unit: {}, e2e: {} }, /unit\.total is missing/],
      [{ ...fullResults(), unit: { ...fullResults().unit, passed: 'x' } }, /unit\.passed is not a number/],
      [without((r) => delete (r as Record<string, unknown>).typecheck), /typecheck is missing/],
      [without((r) => ((r.typecheck as Record<string, unknown>).ok = 'yes')), /typecheck\.ok is not true or false/],
      [without((r) => ((r.build as Record<string, unknown>).ok = undefined)), /build\.ok is missing/],
      [without((r) => ((r.build as Record<string, unknown>).error = 3)), /build\.error is not text or null/],
      [without((r) => delete (r as Record<string, unknown>).environment), /environment is missing/],
      [without((r) => ((r.environment as Record<string, unknown>).browser = 1)), /environment\.browser is not text/],
      [without((r) => ((r as Record<string, unknown>).ok = 'true')), /\(ok is not true or false\)/],
      [without((r) => ((r as Record<string, unknown>).ranAt = 1733409179160)), /ranAt is not text/],
      [without((r) => ((r as Record<string, unknown>).sourceHash = 7)), /sourceHash is not text/],
      [without((r) => ((r.e2e as Record<string, unknown>).durationMs = Number.NaN)), /e2e\.durationMs is not a number/],
      [without((r) => ((r.e2e as Record<string, unknown>).skipped = -1)), /e2e\.skipped is not a number/],
      [without((r) => ((r.e2e as Record<string, unknown>).tests = {})), /e2e\.tests is not a list/],
      [without((r) => (r.unit.tests as unknown[]).push(null)), /unit\.tests\[2\] is not a test/],
      [without((r) => ((r.unit.tests[0] as Record<string, unknown>).file = 5)), /unit\.tests\[0\]\.file is not text/],
      [without((r) => ((r.unit.tests[1] as Record<string, unknown>).error = { message: 'x' })), /unit\.tests\[1\]\.error is not text or null/],
    ];
    for (const [value, expected] of cases) {
      const problem = resultsProblem(value);
      assert.ok(problem, `${JSON.stringify(value)?.slice(0, 80)} is not a results file`);
      assert.match(problem, expected);
    }
  });

  test('build.mjs and the handoff page both use the one check', () => {
    assert.match(fs.readFileSync(buildScript, 'utf8'), /import \{ resultsProblem \} from '\.\.\/src\/handoff\/results-shape\.ts'/);
    const page = fs.readFileSync(path.join(root, 'src', 'handoff', 'results.tsx'), 'utf8');
    assert.match(page, /import \{ resultsProblem \} from '\.\/results-shape\.ts'/);
    assert.match(page, /resultsProblem\(parsed\) === null/);
  });

  test('a results file of another shape, named with --results, fails the build and writes nothing; on disk it is warned about and not embedded', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uplift-shape-'));
    const out = path.join(dir, 'page.html');
    const shapes: Record<string, unknown> = {
      'empty-suites.json': { unit: {}, e2e: {} },
      'counts-as-text.json': { unit: { passed: 'x' }, e2e: { passed: 'y' } },
      'no-environment.json': (() => {
        const r = fullResults() as Record<string, unknown>;
        delete r.environment;
        return r;
      })(),
    };
    for (const [name, value] of Object.entries(shapes)) {
      fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
      const child = spawnSync(process.execPath, [buildScript, '--out', out, '--results', path.join(dir, name)], { cwd: root, encoding: 'utf8' });
      assert.equal(child.status, 1, `${name}: exit 1`);
      assert.match(child.stderr, new RegExp(`results file .*${name.replace('.', '\\.')} could not be read: it is not a results file the page can show`), name);
      assert.doesNotMatch(child.stdout, /embedded/, name);
      assert.ok(!fs.existsSync(out), `${name}: nothing is written`);
    }

    const { build, readResults, UnreadableResults } = await import('../../scripts/build.mjs');
    assert.throws(() => readResults(path.join(dir, 'empty-suites.json')), UnreadableResults);
    const warns: string[] = [];
    const { log, warn } = console;
    console.log = () => {};
    console.warn = (...args: unknown[]) => void warns.push(args.join(' '));
    try {
      build({ out, resultsFile: path.join(dir, 'empty-suites.json') });
    } finally {
      console.log = log;
      console.warn = warn;
    }
    assert.match(warns.join('\n'), /warning: results file .*empty-suites\.json could not be read: it is not a results file the page can show \(ranAt is missing\)/);
    assert.match(fs.readFileSync(out, 'utf8'), /<script type="application\/json" id="uplift-test-results">null<\/script>/, 'nothing is embedded for the page to trip on');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('the build command line', () => {
  test('--results or --out with no file name after it is an error, and nothing is built', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uplift-flags-'));
    const out = path.join(dir, 'page.html');
    const results = path.join(dir, 'results.json');
    fs.writeFileSync(results, JSON.stringify(fullResults()));
    const cases: Array<[string[], RegExp]> = [
      [['--out', out, '--results'], /^build: --results needs a file$/m],
      [['--results', '--out', out], /^build: --results needs a file$/m],
      // A missing file after --results would stop the build too, so nothing could be written even if --out were not checked.
      [['--results', path.join(dir, 'nope.json'), '--out'], /^build: --out needs a file$/m],
      [['--results', results, '--out', '--results'], /^build: --out needs a file$/m],
    ];
    for (const [args, expected] of cases) {
      const child = spawnSync(process.execPath, [buildScript, ...args], { cwd: root, encoding: 'utf8' });
      assert.equal(child.status, 1, args.join(' '));
      assert.match(child.stderr, expected, args.join(' '));
      assert.doesNotMatch(child.stdout, /built /, args.join(' '));
      assert.ok(!fs.existsSync(out), `${args.join(' ')}: nothing is written`);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('--results=<file> is read as --results <file>: a file it cannot read stops the build and nothing is written', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uplift-flags-eq-'));
    const out = path.join(dir, 'page.html');
    const bad = path.join(dir, 'empty-suites.json');
    fs.writeFileSync(bad, JSON.stringify({ unit: {}, e2e: {} }));
    const child = spawnSync(process.execPath, [buildScript, '--out', out, `--results=${bad}`], { cwd: root, encoding: 'utf8' });
    assert.equal(child.status, 1, 'the named file is read, not the results on disk');
    assert.match(child.stderr, /results file .*empty-suites\.json could not be read/);
    assert.doesNotMatch(child.stdout, /embedded/);
    assert.ok(!fs.existsSync(out), 'nothing is written');

    const empty = spawnSync(process.execPath, [buildScript, '--out', out, '--results='], { cwd: root, encoding: 'utf8' });
    assert.equal(empty.status, 1);
    assert.match(empty.stderr, /^build: --results needs a file$/m);
    assert.ok(!fs.existsSync(out), '--results= with nothing after it: nothing is written');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('--out=<file> writes that file and only that file, never dist/uplift-os.html', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uplift-flags-out-'));
    const out = path.join(dir, 'page.html');
    const results = path.join(dir, 'results.json');
    fs.writeFileSync(results, JSON.stringify(fullResults('0123456789abcdef')));
    const dist = path.join(root, 'dist', 'uplift-os.html');
    const before = fs.existsSync(dist) ? fs.statSync(dist).mtimeMs : null;
    const child = spawnSync(process.execPath, [buildScript, `--out=${out}`, `--results=${results}`], { cwd: root, encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    assert.ok(fs.existsSync(out), 'the named file is written');
    assert.match(child.stdout, /test results from 2026-12-05T14:32:59\.160Z embedded/);
    assert.match(fs.readFileSync(out, 'utf8'), /"sourceHash":"0123456789abcdef"/, 'the named results are the ones embedded');
    assert.equal(fs.existsSync(dist) ? fs.statSync(dist).mtimeMs : null, before, 'dist/uplift-os.html is not touched');
    assert.doesNotMatch(child.stdout, /built dist\//);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a repeated flag or any other argument is an error, and nothing is built or written', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uplift-flags-strict-'));
    const out = path.join(dir, 'page.html');
    const other = path.join(dir, 'other.html');
    const results = path.join(dir, 'results.json');
    fs.writeFileSync(results, JSON.stringify(fullResults()));
    const cases: Array<[string[], RegExp]> = [
      [['--results', results, '--out', out, '--results'], /^build: --results repeated$/m],
      [['--results', results, '--out', out, '--results', results], /^build: --results repeated$/m],
      [['--results', results, '--out', out, `--results=${results}`], /^build: --results repeated$/m],
      [['--out', out, '--out', other], /^build: --out repeated$/m],
      [['--out', out, '--resuls', results], /^build: unknown argument --resuls$/m],
      [['--out', out, '-o', other], /^build: unknown argument -o$/m],
      [['--out', out, 'extra.html'], /^build: unknown argument extra\.html$/m],
      [['--out', out, `--output=${other}`], new RegExp(`^build: unknown argument --output=${other.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm')],
    ];
    for (const [args, expected] of cases) {
      const child = spawnSync(process.execPath, [buildScript, ...args], { cwd: root, encoding: 'utf8' });
      assert.equal(child.status, 1, args.join(' '));
      assert.match(child.stderr, expected, args.join(' '));
      assert.doesNotMatch(child.stdout, /built /, args.join(' '));
      assert.ok(!fs.existsSync(out) && !fs.existsSync(other), `${args.join(' ')}: nothing is written`);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

/** A small sfnt: one table that compresses well, one that does not, odd lengths throughout. */
function tinyFont(): { font: Buffer; tables: Record<string, Buffer> } {
  const head = Buffer.alloc(54);
  head.writeUInt32BE(0x00010000, 0); // version
  head.writeUInt32BE(0x00040000, 4); // fontRevision 4.0
  const tables: Record<string, Buffer> = {
    head,
    name: Buffer.from('Inter Display '.repeat(40) + 'x'), // compresses, odd length
    CFF: Buffer.from([7, 1, 200, 3, 99]), // 5 bytes: deflate makes it longer, so it is stored raw
    OS_2: Buffer.from(Array.from({ length: 97 }, (_, i) => (i * 73) & 0xff)),
  };
  // Tags as they appear in the file; 'CFF ' and 'OS/2' need their real spelling.
  const real: Record<string, string> = { head: 'head', name: 'name', CFF: 'CFF ', OS_2: 'OS/2' };
  const order = ['name', 'CFF', 'head', 'OS_2']; // deliberately not sorted
  const dirSize = 12 + 16 * order.length;
  let offset = dirSize;
  const parts: Buffer[] = [];
  const dir = Buffer.alloc(dirSize);
  dir.writeUInt32BE(0x4f54544f, 0); // 'OTTO'
  dir.writeUInt16BE(order.length, 4);
  order.forEach((key, i) => {
    const data = tables[key]!;
    const at = 12 + i * 16;
    dir.write(real[key]!, at, 4, 'latin1');
    dir.writeUInt32BE((0xabc00000 + i) >>> 0, at + 4); // checksum, kept as given
    dir.writeUInt32BE(offset, at + 8);
    dir.writeUInt32BE(data.length, at + 12);
    const padded = Buffer.alloc((data.length + 3) & ~3);
    data.copy(padded);
    parts.push(padded);
    offset += padded.length;
  });
  const named: Record<string, Buffer> = {};
  for (const key of order) named[real[key]!] = tables[key]!;
  return { font: Buffer.concat([dir, ...parts]), tables: named };
}

describe('OTF to WOFF 1.0', () => {
  test('writes a correct header, a sorted directory, the original checksums and 4-byte padding', () => {
    const { font, tables } = tinyFont();
    const woff = sfntToWoff(font);
    assert.equal(woff.toString('latin1', 0, 4), 'wOFF');
    assert.equal(woff.readUInt32BE(4), 0x4f54544f, 'flavor is the sfnt version');
    assert.equal(woff.readUInt32BE(8), woff.length, 'length is the file length');
    assert.equal(woff.length % 4, 0, 'the last table is padded too');
    assert.equal(woff.readUInt16BE(12), 4);
    assert.equal(woff.readUInt16BE(14), 0, 'reserved');
    const expectedSfnt = 12 + 16 * 4 + Object.values(tables).reduce((n, t) => n + ((t.length + 3) & ~3), 0);
    assert.equal(woff.readUInt32BE(16), expectedSfnt, 'totalSfntSize');
    assert.equal(woff.readUInt16BE(20), 4, 'majorVersion from head.fontRevision');
    assert.equal(woff.readUInt16BE(22), 0);
    for (let at = 24; at < 44; at++) assert.equal(woff[at], 0, 'no metadata or private block');

    const parsed = readWoff(woff);
    assert.deepEqual(
      parsed.tables.map((t) => t.tag),
      ['CFF ', 'OS/2', 'head', 'name'],
      'directory sorted by tag',
    );
    const original = readSfnt(font).tables;
    let end = 44 + 20 * 4;
    for (const t of parsed.tables) {
      assert.equal(t.offset % 4, 0, `${t.tag} starts on a 4-byte boundary`);
      assert.equal(t.offset, end, `${t.tag} follows the one before it with no gap`);
      const padEnd = (t.offset + t.compLength + 3) & ~3;
      for (let i = t.offset + t.compLength; i < padEnd; i++) assert.equal(woff[i], 0, `${t.tag} is zero-padded`);
      end = padEnd;
      assert.equal(t.checksum, original.find((o) => o.tag === t.tag)!.checksum, `${t.tag} keeps its original checksum`);
      assert.equal(t.origLength, tables[t.tag]!.length);
      assert.ok(t.data.equals(tables[t.tag]!), `${t.tag} decodes to the original bytes`);
    }
    assert.equal(end, woff.length);
    const cff = parsed.tables.find((t) => t.tag === 'CFF ')!;
    assert.equal(cff.compLength, cff.origLength, 'a table compression does not shrink is stored raw');
    const name = parsed.tables.find((t) => t.tag === 'name')!;
    assert.ok(name.compLength < name.origLength, 'a table that compresses is stored compressed');
    assert.ok(zlib.inflateSync(woff.subarray(name.offset, name.offset + name.compLength)).equals(tables.name!), 'zlib stream, as WOFF 1.0 asks');
  });

  test('refuses a file that is not a font', () => {
    assert.throws(() => sfntToWoff(Buffer.from('not a font at all')), /not an sfnt font/);
  });

  const otf = '/usr/share/fonts/opentype/inter/InterDisplay-Regular.otf';
  test('round-trips Inter Display byte for byte, smaller than the OTF', { skip: fs.existsSync(otf) ? false : 'Inter Display is not installed here' }, () => {
    const font = fs.readFileSync(otf);
    const woff = sfntToWoff(font);
    assert.ok(woff.length < font.length * 0.6, `${woff.length} bytes from ${font.length}`);
    const back = readWoff(woff);
    for (const t of readSfnt(font).tables) {
      const got = back.tables.find((b) => b.tag === t.tag)!;
      assert.ok(got.data.equals(font.subarray(t.offset, t.offset + t.length)), t.tag);
    }
  });
});

/** An sfnt with these tables, in this order, each zero-padded to 4 bytes. */
function sfntOf(flavor: number, tables: Array<[string, Buffer]>): Buffer {
  const dirSize = 12 + 16 * tables.length;
  const dir = Buffer.alloc(dirSize);
  dir.writeUInt32BE(flavor, 0);
  dir.writeUInt16BE(tables.length, 4);
  let offset = dirSize;
  const parts: Buffer[] = [];
  tables.forEach(([tag, data], i) => {
    const at = 12 + i * 16;
    dir.write(tag, at, 4, 'latin1');
    dir.writeUInt32BE(0x12340000 + i, at + 4);
    dir.writeUInt32BE(offset, at + 8);
    dir.writeUInt32BE(data.length, at + 12);
    const padded = Buffer.alloc((data.length + 3) & ~3);
    data.copy(padded);
    parts.push(padded);
    offset += padded.length;
  });
  return Buffer.concat([dir, ...parts]);
}

describe('OTF to WOFF 2.0', () => {
  test('the known table tags are the 63 of the WOFF 2.0 spec, in its order', () => {
    assert.equal(KNOWN_TAGS.length, 63);
    const spot: Record<string, number> = { cmap: 0, head: 1, hhea: 2, hmtx: 3, maxp: 4, name: 5, 'OS/2': 6, post: 7, glyf: 10, loca: 11, 'CFF ': 13, GDEF: 26, GPOS: 27, GSUB: 28, 'SVG ': 36, fvar: 47, Sill: 62 };
    for (const [tag, index] of Object.entries(spot)) assert.equal(KNOWN_TAGS.indexOf(tag), index, tag);
    assert.equal(new Set(KNOWN_TAGS).size, 63, 'no tag twice');
    assert.ok(KNOWN_TAGS.every((t: string) => t.length === 4));
  });

  test('UIntBase128 is big-endian 7-bit groups with no leading zeros, at most 5 bytes', () => {
    const cases: Array<[number, number[]]> = [
      [0, [0x00]],
      [127, [0x7f]],
      [128, [0x81, 0x00]],
      [16383, [0xff, 0x7f]],
      [16384, [0x81, 0x80, 0x00]],
      [602892, [0xa4, 0xe6, 0x0c]], // 36 × 16384 + 102 × 128 + 12
      [0xffffffff, [0x8f, 0xff, 0xff, 0xff, 0x7f]],
    ];
    for (const [value, bytes] of cases) {
      assert.deepEqual([...uintBase128(value)], bytes, String(value));
      assert.deepEqual(readUintBase128(Buffer.from(bytes), 0), { value, next: bytes.length }, String(value));
    }
    assert.throws(() => uintBase128(2 ** 32), /does not fit/);
    assert.throws(() => uintBase128(-1), /does not fit/);
    assert.throws(() => readUintBase128(Buffer.from([0x80, 0x01]), 0), /leading zero/);
    assert.throws(() => readUintBase128(Buffer.from([0x81, 0x80, 0x80, 0x80, 0x80, 0x00]), 0), /longer than 5 bytes|overflows/);
    assert.throws(() => readUintBase128(Buffer.from([0x90, 0x80, 0x80, 0x80, 0x00]), 0), /overflows 32 bits/);
  });

  test('writes the header, a directory of known-tag indexes (63 and the tag otherwise) with null transforms, and one Brotli stream of the tables end to end', () => {
    const head = Buffer.alloc(54);
    head.writeUInt32BE(0x00010000, 0);
    head.writeUInt32BE(0x00040002, 4); // fontRevision 4.2
    const tables: Array<[string, Buffer]> = [
      ['name', Buffer.from('Inter Display '.repeat(40) + 'x')], // odd length
      ['DSIG', Buffer.from([0, 0, 0, 1, 0, 0, 0])], // not a known tag, 7 bytes
      ['CFF ', Buffer.from([7, 1, 200, 3, 99])],
      ['head', head],
      ['OS/2', Buffer.from(Array.from({ length: 97 }, (_, i) => (i * 73) & 0xff))],
    ];
    const font = sfntOf(0x4f54544f, tables);
    const woff2 = sfntToWoff2(font);
    assert.equal(woff2.toString('latin1', 0, 4), 'wOF2');
    assert.equal(woff2.readUInt32BE(4), 0x4f54544f, 'flavor is the sfnt version');
    assert.equal(woff2.readUInt32BE(8), woff2.length, 'length is the file length');
    assert.equal(woff2.length % 4, 0, 'padded to 4 bytes');
    const back = readWoff2(woff2);
    assert.equal(back.numTables, 5);
    assert.equal(back.reserved, 0);
    const sorted = [...tables].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    assert.equal(back.totalSfntSize, 12 + 16 * 5 + sorted.reduce((n, [, d]) => n + ((d.length + 3) & ~3), 0), 'totalSfntSize');
    assert.equal(back.majorVersion, 4);
    assert.equal(back.minorVersion, 2);
    assert.deepEqual(back.meta, [0, 0, 0], 'no metadata block');
    assert.deepEqual(back.priv, [0, 0], 'no private block');
    assert.equal(back.directoryEnd + back.totalCompressedSize, back.length - ((4 - ((back.directoryEnd + back.totalCompressedSize) % 4)) % 4), 'the stream runs to the end, then zero padding');

    // Directory: sorted by tag; flags = known index with transform version 0, or 63 and the tag.
    assert.deepEqual(back.tables.map((t: { tag: string }) => t.tag), ['CFF ', 'DSIG', 'OS/2', 'head', 'name']);
    const raw = woff2.subarray(48, back.directoryEnd);
    const expected = Buffer.concat(
      sorted.map(([tag, data]) => {
        const index = KNOWN_TAGS.indexOf(tag);
        return Buffer.concat([Buffer.from([index >= 0 ? index : 63]), index >= 0 ? Buffer.alloc(0) : Buffer.from(tag, 'latin1'), uintBase128(data.length)]);
      }),
    );
    assert.ok(raw.equals(expected), 'flags byte, optional tag, origLength; no transformLength');
    assert.equal(raw[0], 13, "'CFF ' is known tag 13, null transform");
    assert.equal(raw[1], 5, "then its origLength, 5, in one byte");
    assert.equal(raw[2], 63, "'DSIG' is not a known tag");
    assert.equal(raw.toString('latin1', 3, 7), 'DSIG', 'so the tag itself follows');
    assert.equal(raw[7], 7, 'then its origLength');

    // The stream is the tables in directory order with no padding between them.
    const stream = zlib.brotliDecompressSync(woff2.subarray(back.directoryEnd, back.directoryEnd + back.totalCompressedSize));
    assert.ok(stream.equals(Buffer.concat(sorted.map(([, d]) => d))), 'tables end to end, unpadded');
    for (const [tag, data] of tables) assert.ok(back.tables.find((t: { tag: string }) => t.tag === tag)!.data.equals(data), `${tag} decodes to the original bytes`);
  });

  test('refuses TrueType outlines and files that are not fonts', () => {
    const ttf = sfntOf(0x00010000, [['glyf', Buffer.alloc(8)], ['head', Buffer.alloc(54)], ['loca', Buffer.alloc(4)]]);
    assert.throws(() => sfntToWoff2(ttf), /CFF outlines/);
    assert.throws(() => sfntToWoff2(sfntOf(0x4f54544f, [['glyf', Buffer.alloc(8)]])), /glyf and loca/);
    assert.throws(() => sfntToWoff2(Buffer.from('not a font at all')), /not an sfnt font/);
  });

  const otfDir = '/usr/share/fonts/opentype/inter';
  test('round-trips every embedded Inter Display weight byte for byte, smaller than WOFF 1.0', { skip: fs.existsSync(`${otfDir}/InterDisplay-Regular.otf`) ? false : 'Inter Display is not installed here' }, () => {
    for (const name of ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold']) {
      const font = fs.readFileSync(`${otfDir}/InterDisplay-${name}.otf`);
      const woff2 = sfntToWoff2(font);
      assert.ok(woff2.length < sfntToWoff(font).length * 0.8, `${name}: ${woff2.length} bytes`);
      const back = readWoff2(woff2);
      const original = readSfnt(font).tables;
      assert.equal(back.tables.length, original.length);
      for (const t of original) {
        const got = back.tables.find((b: { tag: string }) => b.tag === t.tag)!;
        assert.ok(got.data.equals(font.subarray(t.offset, t.offset + t.length)), `${name} ${t.tag}`);
      }
    }
  });
});

describe('the embedded font', () => {
  test('assets/fonts lists five WOFF 2.0 faces of Inter Display Embedded, 400 to 800, with the licence beside them', () => {
    const dir = path.join(root, 'assets', 'fonts');
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'fonts.json'), 'utf8'));
    assert.equal(manifest.family, 'Inter Display Embedded');
    assert.match(manifest.label, /stand-in for Inter Tight/);
    assert.equal(manifest.license, 'SIL Open Font License 1.1');
    assert.match(fs.readFileSync(path.join(dir, manifest.licenseFile), 'utf8'), /OFL-1\.1/);
    assert.deepEqual(
      manifest.faces.map((f: { weight: number }) => f.weight),
      [400, 500, 600, 700, 800],
    );
    for (const face of manifest.faces) {
      assert.equal(face.family, 'Inter Display Embedded');
      assert.equal(face.mime, 'font/woff2');
      assert.equal(face.format, 'woff2');
      assert.equal(face.style, 'normal');
      const woff2 = fs.readFileSync(path.join(dir, face.file));
      assert.equal(woff2.toString('latin1', 0, 4), 'wOF2', face.file);
      assert.equal(woff2.readUInt32BE(8), woff2.length, face.file);
      assert.equal(face.bytes, woff2.length, `${face.file}: the manifest has its size`);
      const tables = readWoff2(woff2).tables;
      assert.ok(tables.some((t: { tag: string }) => t.tag === 'CFF '), `${face.file} keeps its outlines`);
      for (const tag of ['cmap', 'hmtx', 'GPOS', 'GSUB']) assert.ok(tables.some((t: { tag: string }) => t.tag === tag), `${face.file} keeps ${tag}`);
    }
    const files = fs.readdirSync(dir).filter((f) => /\.(woff2?|otf|ttf)$/.test(f)).sort();
    assert.deepEqual(files, manifest.faces.map((f: { file: string }) => f.file).sort(), 'no font file in assets/fonts that is not embedded');
  });

  test('every font stack asks for Inter Tight first, then the embedded stand-in', () => {
    const files = ['scripts/build.mjs', 'src/ui/styles/tokens.css', 'src/handoff/handoff.css', 'src/surfaces/booking/booking.css', 'src/surfaces/website/website.css'];
    for (const file of files) {
      const text = fs.readFileSync(path.join(root, file), 'utf8');
      assert.match(text, /["']Inter Tight["'],\s*["']Inter Display Embedded["']/, file);
      assert.doesNotMatch(text, /Inter Tight Embedded/, file);
    }
  });
});

describe('the studio surfaces list', () => {
  test('has one label per row, nothing CONNECTED, prepaid cards DEMO and payments BLOCKED', () => {
    const byKey = new Map(STUDIO_SURFACES.map((row) => [row.key, row]));
    assert.equal(byKey.size, STUDIO_SURFACES.length, 'keys are unique');
    assert.ok(STUDIO_SURFACES.every((row) => row.value !== 'CONNECTED'));
    const expected: Record<string, string> = {
      'surface-website': 'DEMO',
      'surface-booking': 'DEMO',
      'prepaid-cards': 'DEMO',
      'surface-artist': 'DEMO',
      'live-website': 'BLOCKED',
      'live-artist': 'BLOCKED',
      payments: 'BLOCKED',
    };
    for (const [key, value] of Object.entries(expected)) assert.equal(byKey.get(key)?.value, value, key);
    assert.match(byKey.get('live-artist')!.name, /artist\.uplifttattoo\.app/);
  });

  test('the artist calendar row says it reads arrivals from Motherboard, in the same sentence as the diagram, which draws that edge', () => {
    assert.equal(ARTIST_ARRIVALS, 'The artist calendar reads arrivals from Motherboard, read only.');
    const artist = STUDIO_SURFACES.find((row) => row.key === 'surface-artist')!;
    assert.ok(artist.words.endsWith(` ${ARTIST_ARRIVALS}`), artist.words);
    const diagram = fs.readFileSync(path.join(root, 'src', 'handoff', 'diagram.tsx'), 'utf8');
    // The diagram also imports the booking page's sentence from the same list.
    assert.match(diagram, /import \{ (?:[A-Z_]+, )*ARTIST_ARRIVALS(?:, [A-Z_]+)* \} from '\.\.\/core\/studio-surfaces\.ts'/);
    assert.match(diagram, /The artist calendar reads its day from Brain and writes notes to it\. \$\{ARTIST_ARRIVALS\}/, 'DIAGRAM_WORDS carries the sentence');
    assert.match(diagram, /<Edge [^>]*label="arrivals, read only"[^>]*name="motherboard-artist"/, 'the diagram draws the edge');
  });

  test('the booking page row says it works out open times from busy times in Brain, in the same sentence as the diagram, which draws that edge', () => {
    assert.equal(BOOKING_BUSY_TIMES, 'The booking page works out open times from the visits booked in Brain, read only. No names, contacts or notes reach the page.');
    const booking = STUDIO_SURFACES.find((row) => row.key === 'surface-booking')!;
    assert.ok(booking.words.endsWith(` ${BOOKING_BUSY_TIMES}`), booking.words);
    assert.match(booking.words, /The desk sees it and UPLIFT AI drafts a reply for Review\. A request is confirmed in the booking app\. UPLIFT OS does not book\./);
    assert.doesNotMatch(booking.words, /to answer/);
    const diagram = fs.readFileSync(path.join(root, 'src', 'handoff', 'diagram.tsx'), 'utf8');
    assert.match(diagram, /import \{ (?:[A-Z_]+, )*BOOKING_BUSY_TIMES(?:, [A-Z_]+)* \} from '\.\.\/core\/studio-surfaces\.ts'/);
    assert.match(diagram, /each reaches the front desk as a booking event\. ' \+\s*`\$\{BOOKING_BUSY_TIMES\}/, 'DIAGRAM_WORDS carries the sentence');
    assert.match(diagram, /<Edge [^>]*label="busy times, read only"[^>]*name="brain-booking"/, 'the diagram draws the edge');
  });

  test('the website and booking page rows, and the README, say the healed piercing check needs no booking and that the message offered instead is about it; nothing says it can be booked', () => {
    assert.equal(WALK_IN_WEBSITE, 'The healed piercing check needs no booking: in place of BOOK its row says so and offers MESSAGE THE STUDIO, which opens a message about it.');
    assert.equal(WALK_IN_BOOKING, 'The healed piercing check needs no booking: the page says so and offers a message about it instead, with no times and no request.');
    const website = STUDIO_SURFACES.find((row) => row.key === 'surface-website')!;
    assert.ok(website.words.endsWith(` ${WALK_IN_WEBSITE}`), website.words);
    const booking = STUDIO_SURFACES.find((row) => row.key === 'surface-booking')!;
    // Still ends with the one thing it reads from Brain: busy times. The walk-in mark is the booking app's own.
    assert.ok(booking.words.endsWith(` ${WALK_IN_BOOKING} ${BOOKING_BUSY_TIMES}`), booking.words);
    const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    const row = (name: string) => readme.split('\n').find((line) => line.startsWith(`| ${name} |`)) ?? '';
    assert.match(row('Website'), /The healed piercing check needs no booking: in place of BOOK its row says so and offers MESSAGE THE STUDIO, which opens a message about it/);
    assert.match(row('Booking page'), /A message sent from there, or from the website's MESSAGE THE STUDIO beside it, says it is about the healed piercing check, and UPLIFT AI answers it with that decision/);
    assert.match(row('Booking page'), /The healed piercing check is walk-in in the booking app's own service list, as Brain's decision `dec_healed_checks` says/);
    assert.match(row('Booking page'), /with no times and no request/);
    assert.match(row('Booking page'), /Open times leave out the busy times of visits booked in Brain \(artist, start, length only\), read only/);
    for (const text of [readme, ...STUDIO_SURFACES.map((r) => r.words)]) assert.doesNotMatch(text, /book (?:a )?healed|healed[^.|]*(?:can be|is) booked/i);
  });

  test('SYSTEM and the handoff page both build their rows from it', () => {
    for (const file of ['src/ui/views/system.tsx', 'src/handoff/page.tsx']) {
      const text = fs.readFileSync(path.join(root, file), 'utf8');
      assert.match(text, /import \{ STUDIO_SURFACES \} from '\.\.\/(\.\.\/)?core\/studio-surfaces\.ts'/, file);
      assert.doesNotMatch(text, /const STUDIO_SURFACES/, `${file} has no list of its own`);
    }
  });
});
