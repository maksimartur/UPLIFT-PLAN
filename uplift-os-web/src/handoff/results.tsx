/**
 * The test results embedded in this file (`npm run handoff`), shown as they are.
 *
 * The results and the build each carry a fingerprint of the code (scripts/lib/source-hash.mjs).
 * When they differ, the results came from an earlier version of the code and the page says so
 * first. The time the checks ran and the time this file was built are shown separately.
 */
import { h } from '../core/vdom.ts';
import type { Child } from '../core/vdom.ts';
// The same check scripts/build.mjs makes before it embeds a results file.
import { resultsProblem } from './results-shape.ts';

interface TestRow {
  file: string;
  name: string;
  project?: string;
  status: string;
  durationMs: number;
  error: string | null;
  /** Why a skipped test was skipped, when the test says. */
  reason?: string | null;
}

interface Suite {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  flaky?: number;
  durationMs: number;
  files?: number;
  projects?: string[];
  tests: TestRow[];
  note?: string | null;
}

export interface TestResults {
  ranAt: string;
  /** Fingerprint of the code the checks ran on. Missing in results from before it was recorded. */
  sourceHash?: string;
  durationMs: number;
  environment: { node: string; typescript: string; playwright: string; browser: string; platform: string };
  typecheck: { ok: boolean; errors: number; firstErrors: string[] };
  build: { ok: boolean; error: string | null };
  unit: Suite;
  e2e: Suite;
  ok: boolean;
}

export interface BuildInfo {
  builtAt: string;
  sourceHash?: string;
  embeddedFont?: string | null;
  modules?: number;
}

function readJson(id: string): unknown {
  const el = document.getElementById(id);
  if (!el || !el.textContent) return null;
  try {
    return JSON.parse(el.textContent) as unknown;
  } catch {
    return null;
  }
}

/**
 * The embedded results, or null when there are none or they are not the shape this page reads
 * (src/handoff/results-shape.ts). Null shows "No test results are embedded" instead of a broken
 * section.
 */
export function readResults(): TestResults | null {
  const parsed = readJson('uplift-test-results');
  return resultsProblem(parsed) === null ? (parsed as TestResults) : null;
}

export function readBuildInfo(): BuildInfo | null {
  const parsed = readJson('uplift-build-info') as BuildInfo | null;
  return parsed && typeof parsed === 'object' && typeof parsed.builtAt === 'string' ? parsed : null;
}

/** True when the results were made from the same code as this file. */
export function resultsMatchBuild(results: TestResults, build: BuildInfo | null): boolean {
  return !!build && !!build.sourceHash && !!results.sourceHash && results.sourceHash === build.sourceHash;
}

/** "Dec 5, 2026, 1:42 PM UTC" from an ISO string, without Date. */
function when(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hour = Number(m[4]);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${months[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}, ${h12}:${m[5]} ${hour < 12 ? 'AM' : 'PM'} UTC`;
}

const tests = (n: number): string => `${n} ${n === 1 ? 'test' : 'tests'}`;

function verdict(s: Suite): string {
  if (s.total === 0) return 'did not run';
  return `${s.passed} of ${s.total} passed${s.failed ? `, ${s.failed} failed` : ''}${s.skipped ? `, ${s.skipped} skipped` : ''}${s.flaky ? `, ${s.flaky} flaky` : ''}`;
}

/** The first sentence: what happened, with skipped and failed tests counted, never rounded up. */
function lead(results: TestResults): string {
  const failed = results.unit.failed + results.e2e.failed;
  const skipped = results.unit.skipped + results.e2e.skipped;
  if (!results.ok) return failed > 0 ? `Not every check passed: ${tests(failed)} failed.` : 'Not every check passed.';
  if (skipped > 0) return `No check failed. ${tests(skipped)} ${skipped === 1 ? 'was' : 'were'} skipped.`;
  return 'Every check passed.';
}

interface FileRow {
  file: string;
  passed: number;
  failed: number;
  skipped: number;
}

function byFile(rows: TestRow[]): FileRow[] {
  const map = new Map<string, FileRow>();
  for (const t of rows) {
    const row = map.get(t.file) ?? { file: t.file, passed: 0, failed: 0, skipped: 0 };
    if (t.status === 'passed') row.passed += 1;
    else if (t.status === 'failed') row.failed += 1;
    else if (t.status === 'skipped' || t.status === 'todo') row.skipped += 1;
    map.set(t.file, row);
  }
  return Array.from(map.values()).sort((a, b) => (a.file < b.file ? -1 : 1));
}

function byProject(rows: TestRow[]): Array<{ project: string; passed: number; skipped: number; total: number }> {
  const map = new Map<string, { project: string; passed: number; skipped: number; total: number }>();
  for (const t of rows) {
    const key = t.project || 'default';
    const row = map.get(key) ?? { project: key, passed: 0, skipped: 0, total: 0 };
    row.total += 1;
    if (t.status === 'passed') row.passed += 1;
    if (t.status === 'skipped' || t.status === 'todo') row.skipped += 1;
    map.set(key, row);
  }
  return Array.from(map.values());
}

function Failures({ rows }: { rows: TestRow[] }): Child {
  const failed = rows.filter((t) => t.status === 'failed');
  if (failed.length === 0) return null;
  return (
    <ol class="ho-results__fails" key="fails">
      {failed.map((t, i) => (
        <li key={String(i)}>
          <b>{t.name}</b> <span class="ho-quiet">{t.file}{t.project ? `, ${t.project}` : ''}</span>
          {t.error ? <pre key="err">{t.error.split('\n').slice(0, 4).join('\n')}</pre> : null}
        </li>
      ))}
    </ol>
  );
}

function Skipped({ rows }: { rows: TestRow[] }): Child {
  const skipped = rows.filter((t) => t.status === 'skipped' || t.status === 'todo');
  if (skipped.length === 0) return null;
  return (
    <details class="ho-details" key="skipped" data-testid="results-skipped">
      <summary>Skipped tests ({String(skipped.length)})</summary>
      <ul class="ho-results__skips">
        {skipped.map((t, i) => (
          <li key={String(i)}>
            <b>{t.name}</b> <span class="ho-quiet">{t.file}{t.project ? `, ${t.project}` : ''}</span>
            <span class="ho-results__why">{t.reason ? `Skipped: ${t.reason}.` : 'Skipped. The test gives no reason.'}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Results({ results, build }: { results: TestResults | null; build: BuildInfo | null }): Child {
  if (!results) {
    return (
      <p class="ho-body" data-testid="results-missing">
        No test results are embedded in this copy. Run <code>npm run handoff</code> to run every check and rebuild this file with the results.
      </p>
    );
  }
  const { unit, e2e } = results;
  const current = resultsMatchBuild(results, build);
  return (
    <div class="ho-results" data-testid="results" data-ok={String(results.ok)} data-current={String(current)}>
      {current ? null : (
        <div class="ho-warn" role="note" data-testid="results-stale" key="stale">
          <p class="ho-warn__head">These results are from an earlier version of the code.</p>
          <p class="ho-body">
            The code changed after these checks ran, so they may not describe this file. Run <code>npm run handoff</code> to run every check again and rebuild this file with the new
            results.
          </p>
        </div>
      )}
      <p class="ho-lead" data-testid="results-lead">
        {lead(results)}
      </p>
      <dl class="ho-facts">
        <dt>Checks ran</dt>
        <dd data-testid="results-ran">{when(results.ranAt)}</dd>
        <dt>File built</dt>
        <dd data-testid="results-built">
          {build ? when(build.builtAt) : 'Not recorded'}
          {current ? ', from the same code the checks ran on' : ''}
        </dd>
        <dt>Type check</dt>
        <dd>{results.typecheck.ok ? 'Passed, no errors' : `${results.typecheck.errors} errors`}</dd>
        <dt>Build</dt>
        <dd>{results.build.ok ? 'Passed' : `Failed: ${results.build.error ?? ''}`}</dd>
        <dt>Unit tests</dt>
        <dd data-testid="results-unit">
          {verdict(unit)} ({unit.files ?? byFile(unit.tests).length} files, {Math.round(unit.durationMs)} ms)
        </dd>
        <dt>Browser tests</dt>
        <dd data-testid="results-e2e">
          {verdict(e2e)}
          {e2e.total > 0 ? ` (${Math.round(e2e.durationMs / 100) / 10} s)` : ''}
        </dd>
        <dt>Ran on</dt>
        <dd>
          Node {results.environment.node}, TypeScript {results.environment.typescript}, Playwright {results.environment.playwright}, {results.environment.browser}, {results.environment.platform}
        </dd>
      </dl>
      {e2e.note ? (
        <p class="ho-body" key="note">
          {e2e.note}
        </p>
      ) : null}
      <Failures rows={[...unit.tests, ...e2e.tests]} />
      <Skipped rows={[...unit.tests, ...e2e.tests]} />
      <details class="ho-details">
        <summary>Browser tests by screen size</summary>
        <table class="ho-table" data-testid="results-projects">
          <thead>
            <tr>
              <th scope="col">Screen</th>
              <th scope="col">Passed</th>
            </tr>
          </thead>
          <tbody>
            {byProject(e2e.tests).map((p) => (
              <tr key={p.project}>
                <td>{p.project}</td>
                <td>
                  {p.passed} of {p.total}
                  {p.skipped ? `, ${p.skipped} skipped` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <details class="ho-details">
        <summary>Every test file</summary>
        {/* On a narrow page the rows stack: the file on its own line, then its three counts, each named (the column heads are hidden there). */}
        <table class="ho-table ho-table--files" data-testid="results-files">
          <thead>
            <tr>
              <th scope="col">File</th>
              <th scope="col">Passed</th>
              <th scope="col">Failed</th>
              <th scope="col">Skipped</th>
            </tr>
          </thead>
          <tbody>
            {byFile([...unit.tests, ...e2e.tests]).map((f) => (
              <tr key={f.file}>
                <td>
                  <code>{f.file}</code>
                </td>
                <td>
                  <span class="ho-table__label">Passed</span> {f.passed}
                </td>
                <td>
                  <span class="ho-table__label">Failed</span> {f.failed}
                </td>
                <td>
                  <span class="ho-table__label">Skipped</span> {f.skipped}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
