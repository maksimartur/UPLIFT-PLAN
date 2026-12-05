/**
 * Run every check and record what actually happened.
 *
 *   node scripts/run-tests.mjs            typecheck, build, unit tests, browser tests
 *   node scripts/run-tests.mjs --embed    the same, then rebuild so the artifact shows the results
 *
 * Results are written to handoff/test-results.json, with the fingerprint of the code they ran
 * on (scripts/lib/source-hash.mjs, the same one build.mjs puts in the build info). The handoff
 * page compares the two and says when the results are from an earlier version of the code.
 * Nothing here touches the network.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';
import { sourceHash } from './lib/source-hash.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const embed = process.argv.includes('--embed');
const outDir = path.join(root, 'test-results');
const resultsFile = path.join(root, 'handoff', 'test-results.json');

function run(command, args, extraEnv = {}) {
  const started = performance.now();
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...extraEnv }, maxBuffer: 64 * 1024 * 1024 });
  return { code: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '', ms: Math.round(performance.now() - started) };
}

function resolveGlobal(name) {
  try {
    return require.resolve(name);
  } catch {
    for (const dir of (process.env.NODE_PATH ?? '').split(path.delimiter).filter(Boolean)) {
      try {
        return require.resolve(path.join(dir, name));
      } catch {
        /* keep looking */
      }
    }
    return null;
  }
}

function versionOf(name) {
  const file = resolveGlobal(`${name}/package.json`);
  return file ? JSON.parse(fs.readFileSync(file, 'utf8')).version : 'unknown';
}

function listFiles(dir, suffix) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, suffix));
    else if (entry.name.endsWith(suffix)) out.push(full);
  }
  return out.sort();
}

function summarise(tests) {
  return {
    total: tests.length,
    passed: tests.filter((t) => t.status === 'passed').length,
    failed: tests.filter((t) => t.status === 'failed').length,
    skipped: tests.filter((t) => t.status === 'skipped' || t.status === 'todo').length,
    flaky: tests.filter((t) => t.status === 'flaky').length,
  };
}

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(path.dirname(resultsFile), { recursive: true });
const startedAt = new Date();
const wallStart = performance.now();
// The code these checks run on, taken before anything runs.
const codeHash = sourceHash(root);

/* 1. typecheck */
console.log('› typecheck');
const tscBin = resolveGlobal('typescript/bin/tsc');
const tsc = run(process.execPath, [tscBin, '--noEmit', '-p', 'tsconfig.json']);
const tscErrors = tsc.stdout.split('\n').filter((line) => /error TS\d+/.test(line));
const typecheck = { ok: tsc.code === 0, errors: tscErrors.length, firstErrors: tscErrors.slice(0, 10), durationMs: tsc.ms };
console.log(typecheck.ok ? '  clean' : `  ${typecheck.errors} errors`);

/* 2. build (browser tests run against the built artifact) */
console.log('› build');
let buildOk = true;
let buildError = null;
try {
  // The results on disk are about to be replaced, so no out-of-date warning for this build.
  build({ warnStale: false });
} catch (error) {
  buildOk = false;
  buildError = String(error instanceof Error ? error.message : error);
  console.log(`  build failed: ${buildError}`);
}

/* 3. unit tests */
console.log('› unit tests');
const unitJson = path.join(outDir, 'unit.json');
fs.rmSync(unitJson, { force: true });
const unitFiles = listFiles(path.join(root, 'tests', 'unit'), '.test.ts').map((f) => path.relative(root, f));
const unitRun = run(process.execPath, [
  '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
  '--test',
  `--test-reporter=${path.join(root, 'scripts', 'lib', 'unit-reporter.mjs')}`,
  `--test-reporter-destination=${unitJson}`,
  ...unitFiles,
]);
let unitTests = [];
try {
  unitTests = JSON.parse(fs.readFileSync(unitJson, 'utf8')).tests;
} catch {
  /* reported below as a failed run */
}
const unit = { ...summarise(unitTests), exitCode: unitRun.code, durationMs: unitRun.ms, files: unitFiles.length, tests: unitTests };
console.log(`  ${unit.passed}/${unit.total} passed, ${unit.failed} failed (${unit.files} files, ${unit.durationMs} ms)`);

/* 4. browser tests */
console.log('› browser tests');
const e2eJson = path.join(outDir, 'e2e.json');
fs.rmSync(e2eJson, { force: true });
let e2e = { total: 0, passed: 0, failed: 0, skipped: 0, flaky: 0, exitCode: 1, durationMs: 0, projects: [], tests: [], note: null };
if (buildOk) {
  const cli = resolveGlobal('playwright/cli.js');
  const e2eRun = run(process.execPath, [cli, 'test', '--trace', 'off', '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: e2eJson, PLAYWRIGHT_JSON_OUTPUT_FILE: e2eJson });
  let report = null;
  try {
    report = JSON.parse(fs.existsSync(e2eJson) ? fs.readFileSync(e2eJson, 'utf8') : e2eRun.stdout);
  } catch {
    report = null;
  }
  const tests = [];
  const walk = (suite, trail) => {
    const here = suite.title && !suite.title.endsWith('.spec.ts') ? [...trail, suite.title] : trail;
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const last = t.results?.[t.results.length - 1];
        const status = t.status === 'expected' ? 'passed' : t.status === 'skipped' ? 'skipped' : t.status === 'flaky' ? 'flaky' : 'failed';
        const skip = [...(t.annotations ?? []), ...(last?.annotations ?? [])].find((a) => a.type === 'skip' || a.type === 'fixme');
        tests.push({
          file: `tests/e2e/${String(spec.file ?? suite.file ?? '').replace(/^.*tests\/e2e\//, '')}`,
          name: [...here, spec.title].join(' › '),
          project: t.projectName ?? '',
          status,
          durationMs: Math.round((t.results ?? []).reduce((a, r) => a + (r.duration ?? 0), 0)),
          error: status === 'failed' ? String(last?.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 600) : null,
          reason: status === 'skipped' && skip?.description ? String(skip.description) : null,
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, here);
  };
  for (const suite of report?.suites ?? []) walk(suite, []);
  e2e = {
    ...summarise(tests),
    exitCode: e2eRun.code,
    durationMs: e2eRun.ms,
    projects: (report?.config?.projects ?? []).map((p) => p.name),
    tests,
    note: report ? null : `No report was produced. ${e2eRun.stderr.slice(0, 400)}`,
  };
} else {
  e2e.note = 'Skipped: the build failed.';
}
console.log(`  ${e2e.passed}/${e2e.total} passed, ${e2e.failed} failed${e2e.flaky ? `, ${e2e.flaky} flaky` : ''} (${e2e.durationMs} ms)`);

const results = {
  ranAt: startedAt.toISOString(),
  sourceHash: codeHash,
  durationMs: Math.round(performance.now() - wallStart),
  environment: {
    node: process.version,
    typescript: versionOf('typescript'),
    playwright: versionOf('playwright'),
    browser: 'Chromium (headless), bundled with Playwright',
    platform: `${process.platform} ${process.arch}`,
  },
  typecheck,
  build: { ok: buildOk, error: buildError },
  unit,
  e2e,
  ok: typecheck.ok && buildOk && unit.failed === 0 && unit.total > 0 && unit.exitCode === 0 && e2e.failed === 0 && e2e.total > 0 && e2e.exitCode === 0,
};
fs.writeFileSync(resultsFile, `${JSON.stringify(results, null, 1)}\n`);
console.log(`› ${results.ok ? 'ALL CHECKS PASSED' : 'SOME CHECKS FAILED'} — written to handoff/test-results.json`);

if (embed && buildOk) {
  console.log('› rebuild with results embedded');
  build();
} else if (buildOk) {
  console.log('  dist/uplift-os.html still shows the results it was built with. Run `npm run handoff` to embed these.');
}
process.exit(results.ok ? 0 : 1);
