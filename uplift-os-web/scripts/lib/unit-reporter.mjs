/**
 * node:test reporter that writes one JSON document describing every test.
 * Used by scripts/run-tests.mjs so the handoff page can show the actual results.
 */
import path from 'node:path';

export default async function* unitReporter(source) {
  const tests = [];
  const stack = [];
  for await (const event of source) {
    const data = event.data ?? {};
    if (event.type === 'test:start') {
      stack.length = data.nesting ?? 0;
      stack.push(data.name);
    }
    if (event.type === 'test:pass' || event.type === 'test:fail') {
      const details = data.details ?? {};
      const depth = data.nesting ?? 0;
      const parents = stack.slice(0, depth);
      if (details.type !== 'suite') {
        tests.push({
          file: data.file ? path.relative(process.cwd(), data.file).split(path.sep).join('/') : '',
          name: [...parents, data.name].join(' › '),
          status: data.skip !== undefined ? 'skipped' : data.todo !== undefined ? 'todo' : event.type === 'test:pass' ? 'passed' : 'failed',
          durationMs: Math.round((details.duration_ms ?? 0) * 100) / 100,
          error: event.type === 'test:fail' && details.error ? String(details.error.cause?.message ?? details.error.message ?? details.error).slice(0, 600) : null,
          reason: typeof data.skip === 'string' ? data.skip : typeof data.todo === 'string' ? data.todo : null,
        });
      }
    }
  }
  // A failing file also reports itself as a failed test named after its path; drop those wrappers.
  const real = tests.filter((t) => !(t.name.endsWith('.test.ts') && t.status === 'failed' && tests.some((o) => o !== t && o.file === t.file)));
  yield JSON.stringify({ tests: real }, null, 1);
}
