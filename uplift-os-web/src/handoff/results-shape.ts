/**
 * The shape of a test results file, as the handoff page reads it (src/handoff/results.tsx).
 *
 * One check, used twice: scripts/build.mjs refuses to embed a results file of any other shape,
 * and the page shows "No test results are embedded" for one, rather than break. Only what the
 * page reads is checked, so results from before a field was added (sourceHash) still count.
 *
 * Erasable types only and no imports, so Node runs it as it is when build.mjs imports it.
 */

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown): boolean => typeof value === 'string';
const isTextOrNull = (value: unknown): boolean => value === null || typeof value === 'string';
const isFlag = (value: unknown): boolean => typeof value === 'boolean';
/** A count or a duration: a finite number, not negative. */
const isAmount = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0;

type Check = (value: unknown) => boolean;
const KIND = new Map<Check, string>([
  [isText, 'text'],
  [isTextOrNull, 'text or null'],
  [isFlag, 'true or false'],
  [isAmount, 'a number'],
]);

/** Each field the page reads, what it must be, and whether it may be left out. */
const TOP: Array<[string, Check, boolean]> = [
  ['ranAt', isText, false],
  ['sourceHash', isText, true],
  ['ok', isFlag, false],
];
const ENVIRONMENT = ['node', 'typescript', 'playwright', 'browser', 'platform'];
const SUITE: Array<[string, Check, boolean]> = [
  ['total', isAmount, false],
  ['passed', isAmount, false],
  ['failed', isAmount, false],
  ['skipped', isAmount, false],
  ['flaky', isAmount, true],
  ['durationMs', isAmount, false],
  ['files', isAmount, true],
  ['note', isTextOrNull, true],
];
const TEST: Array<[string, Check, boolean]> = [
  ['file', isText, false],
  ['name', isText, false],
  ['status', isText, false],
  ['project', isText, true],
  ['error', isTextOrNull, true],
  ['reason', isTextOrNull, true],
];

function fieldProblem(where: string, fields: Fields, list: Array<[string, Check, boolean]>): string | null {
  for (const [name, check, optional] of list) {
    const value = fields[name];
    if (optional && value === undefined) continue;
    if (!check(value)) return `${where}${name} is ${value === undefined ? 'missing' : `not ${KIND.get(check) ?? 'what the page reads'}`}`;
  }
  return null;
}

/** The first field the page reads that is missing or of the wrong kind, or null. */
function shapeProblem(value: Fields): string | null {
  const top = fieldProblem('', value, TOP);
  if (top) return top;
  const environment = value.environment;
  if (!isObject(environment)) return 'environment is missing';
  for (const name of ENVIRONMENT) {
    if (!isText(environment[name])) return `environment.${name} is ${environment[name] === undefined ? 'missing' : 'not text'}`;
  }
  const typecheck = value.typecheck;
  if (!isObject(typecheck)) return 'typecheck is missing';
  const typecheckProblem = fieldProblem('typecheck.', typecheck, [
    ['ok', isFlag, false],
    ['errors', isAmount, false],
  ]);
  if (typecheckProblem) return typecheckProblem;
  const build = value.build;
  if (!isObject(build)) return 'build is missing';
  const buildProblem = fieldProblem('build.', build, [
    ['ok', isFlag, false],
    ['error', isTextOrNull, true],
  ]);
  if (buildProblem) return buildProblem;
  for (const name of ['unit', 'e2e']) {
    const suite = value[name] as Fields;
    const suiteProblem = fieldProblem(`${name}.`, suite, SUITE);
    if (suiteProblem) return suiteProblem;
    const tests = suite.tests;
    if (!Array.isArray(tests)) return `${name}.tests is ${tests === undefined ? 'missing' : 'not a list'}`;
    for (let i = 0; i < tests.length; i++) {
      const row: unknown = tests[i];
      if (!isObject(row)) return `${name}.tests[${i}] is not a test`;
      const rowProblem = fieldProblem(`${name}.tests[${i}].`, row, TEST);
      if (rowProblem) return rowProblem;
    }
  }
  return null;
}

/**
 * Null when `value` is a results file the page can show. Otherwise what is wrong, in words that
 * finish "results file … could not be read: ".
 */
export function resultsProblem(value: unknown): string | null {
  if (!isObject(value) || !isObject(value.unit) || !isObject(value.e2e)) return 'it has no unit and browser test results';
  const problem = shapeProblem(value);
  return problem ? `it is not a results file the page can show (${problem})` : null;
}
