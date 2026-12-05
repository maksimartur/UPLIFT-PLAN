/**
 * src/core/time.ts — wall-clock time without Date.
 *
 * Requirement defended throughout: R1 (every record and event keeps its observed and checked
 * times, and nothing shown may lose them) and the fixed demo clock, 2026-12-05T10:44, a Saturday.
 * A wrong weekday, a wrong 12-hour clock or a wrong "ago" is a wrong time on screen.
 *
 * `Date` is used here ONLY as an independent oracle (always in UTC, so the tests read the same
 * in every time zone). The code under test never uses it.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addMinutes,
  dayOf,
  formatAgo,
  formatClock,
  formatDay,
  formatIn,
  formatShortDay,
  formatWhen,
  fromMinutes,
  minutesBetween,
  parseStamp,
  sameDay,
  toMinutes,
  weekdayOf,
} from '../../src/core/time.ts';
import { DEMO_NOW } from '../../src/sample/data.ts';

const NOW = '2026-12-05T10:44';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Independent oracle: minutes since 1970-01-01T00:00 using Date in UTC. Only for years >= 100. */
function oracleMinutes(stamp: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(stamp);
  if (!m) throw new Error(`oracle cannot read ${stamp}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) / 60000;
}

function oracleStamp(minutes: number): string {
  return new Date(minutes * 60000).toISOString().slice(0, 16);
}

function throws(fn: () => unknown): boolean {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

describe('demo clock', () => {
  test('R10: the demo clock is fixed at 2026-12-05T10:44', () => {
    assert.equal(DEMO_NOW, '2026-12-05T10:44');
  });

  test('R10: the demo day 2026-12-05 is a Saturday', () => {
    assert.equal(weekdayOf(DEMO_NOW), 'Saturday');
    assert.equal(formatDay(DEMO_NOW), 'Saturday, December 5');
    assert.equal(formatShortDay(DEMO_NOW), 'Dec 5');
    assert.equal(formatClock(DEMO_NOW), '10:44 AM');
  });
});

describe('parseStamp', () => {
  test('R1 (times): a studio timestamp is read into its exact parts', () => {
    assert.deepEqual(parseStamp('2026-12-05T10:44'), { year: 2026, month: 12, day: 5, hour: 10, minute: 44 });
    assert.deepEqual(parseStamp('2026-01-02T03:04'), { year: 2026, month: 1, day: 2, hour: 3, minute: 4 });
    assert.deepEqual(parseStamp('2026-12-05T00:00'), { year: 2026, month: 12, day: 5, hour: 0, minute: 0 });
    assert.deepEqual(parseStamp('2026-12-05T23:59'), { year: 2026, month: 12, day: 5, hour: 23, minute: 59 });
    assert.deepEqual(parseStamp('2024-02-29T12:00'), { year: 2024, month: 2, day: 29, hour: 12, minute: 0 });
  });

  test('R1 (times): anything that is not exactly "YYYY-MM-DDTHH:MM" is refused, never guessed at', () => {
    const malformed = [
      '',
      ' ',
      'now',
      '2026-12-05',
      '10:44',
      '2026-12-05 10:44',
      '2026-12-05t10:44',
      '2026-12-05T10:44:00',
      '2026-12-05T10:44Z',
      '2026-12-05T10:44+01:00',
      ' 2026-12-05T10:44',
      '2026-12-05T10:44 ',
      '2026-12-05T10:44\n',
      '\n2026-12-05T10:44',
      '2026-12-5T10:44',
      '2026-1-05T10:44',
      '2026-12-05T9:44',
      '2026-12-05T10:4',
      '26-12-05T10:44',
      '02026-12-05T10:44',
      '2026/12/05T10:44',
      '2026-12-05T10.44',
      '2026-12-05T10:44 AM',
      '-026-12-05T10:44',
      '2026-12-05T-1:44',
      '٢٠٢٦-١٢-٠٥T١٠:٤٤',
      '2026-12-05T10:44\u0000',
    ];
    const accepted = malformed.filter((stamp) => !throws(() => parseStamp(stamp)));
    assert.deepEqual(accepted, [], 'these malformed strings were accepted as timestamps');
  });

  test('R1 (times): a refusal names the offending text so a bad source can be traced', () => {
    assert.throws(() => parseStamp('yesterday-ish'), /yesterday-ish/);
  });

  test('R1 (times): every helper refuses a malformed timestamp instead of showing a made-up time', () => {
    const bad = '2026-12-05 10:44';
    assert.throws(() => toMinutes(bad));
    assert.throws(() => addMinutes(bad, 1));
    assert.throws(() => minutesBetween(bad, NOW));
    assert.throws(() => minutesBetween(NOW, bad));
    assert.throws(() => formatClock(bad));
    assert.throws(() => weekdayOf(bad));
    assert.throws(() => formatDay(bad));
    assert.throws(() => formatShortDay(bad));
    assert.throws(() => formatAgo(bad, NOW));
    assert.throws(() => formatIn(bad, NOW));
  });

  test('R1 (times): real leap days are accepted (2024-02-29, 2000-02-29, 2028-02-29)', () => {
    for (const stamp of ['2024-02-29T10:00', '2000-02-29T00:00', '2028-02-29T23:59']) {
      assert.equal(throws(() => parseStamp(stamp)), false, stamp);
      assert.equal(fromMinutes(toMinutes(stamp)), stamp);
    }
  });

  test('R1 (times): impossible dates and clock times are refused (month 13, day 32, Feb 30, 24:00, :60)', () => {
    // A timestamp such as 2026-02-30T10:00 does not exist. If it is accepted it silently becomes
    // another day (March 2) or renders as "undefined", and the record's real time is lost.
    const impossible = [
      '2026-00-10T10:00',
      '2026-13-01T10:00',
      '2026-99-01T10:00',
      '2026-12-00T10:00',
      '2026-12-32T10:00',
      '2026-04-31T10:00',
      '2026-02-30T10:00',
      '2026-02-29T10:00', // 2026 is not a leap year
      '2100-02-29T10:00', // century rule: 2100 is not a leap year
      '1900-02-29T10:00',
      '2026-12-05T24:00',
      '2026-12-05T25:30',
      '2026-12-05T10:60',
      '2026-12-05T99:99',
    ];
    const accepted = impossible.filter((stamp) => !throws(() => parseStamp(stamp)));
    assert.deepEqual(accepted, [], 'these impossible timestamps were accepted');
  });

  test('R1 (times): an impossible timestamp never reaches the screen as "undefined" or as a different day', () => {
    const problems: string[] = [];
    const show = (label: string, fn: () => string): void => {
      let out: string;
      try {
        out = fn();
      } catch {
        return; // refusing is the right outcome
      }
      problems.push(`${label} → "${out}"`);
    };
    show('formatDay(2026-13-05T10:44)', () => formatDay('2026-13-05T10:44'));
    show('formatDay(2026-00-05T10:44)', () => formatDay('2026-00-05T10:44'));
    show('formatClock(2026-12-05T25:30)', () => formatClock('2026-12-05T25:30'));
    show('formatClock(2026-12-05T10:75)', () => formatClock('2026-12-05T10:75'));
    show('addMinutes(2026-02-30T10:00, 0)', () => addMinutes('2026-02-30T10:00', 0));
    show('formatWhen(2026-02-31T09:00)', () => formatWhen('2026-02-31T09:00', NOW));
    assert.deepEqual(problems, []);
  });
});

describe('toMinutes / fromMinutes', () => {
  test('R1 (times): the epoch and its neighbours are exact', () => {
    assert.equal(toMinutes('1970-01-01T00:00'), 0);
    assert.equal(toMinutes('1970-01-01T00:01'), 1);
    assert.equal(toMinutes('1970-01-01T01:00'), 60);
    assert.equal(toMinutes('1970-01-02T00:00'), 1440);
    assert.equal(toMinutes('1969-12-31T23:59'), -1);
    assert.equal(fromMinutes(0), '1970-01-01T00:00');
    assert.equal(fromMinutes(-1), '1969-12-31T23:59');
    assert.equal(fromMinutes(1439), '1970-01-01T23:59');
    assert.equal(fromMinutes(1440), '1970-01-02T00:00');
    assert.equal(fromMinutes(-1440), '1969-12-31T00:00');
    assert.equal(fromMinutes(-1441), '1969-12-30T23:59');
  });

  test('R1 (times): the demo clock converts to the same minute count as an independent calendar', () => {
    // 2026-12-05 is day 20,792 since 1970-01-01; 20,792 × 1440 + 10 × 60 + 44 = 29,941,124.
    assert.equal(toMinutes(NOW), 29_941_124);
    assert.equal(toMinutes(NOW), oracleMinutes(NOW));
    assert.equal(fromMinutes(29_941_124), NOW);
  });

  test('R1 (times): every day from 1899 to 2101 converts both ways and matches an independent calendar', () => {
    // 73,000+ days, three clock times each: covers every month end, every leap day and the
    // 1900 / 2000 / 2100 century rules.
    const first = oracleMinutes('1899-12-25T00:00');
    const last = oracleMinutes('2101-01-05T00:00');
    const clocks = [0, 10 * 60 + 44, 23 * 60 + 59];
    let checked = 0;
    for (let day = first; day <= last; day += 1440) {
      for (const clock of clocks) {
        const minutes = day + clock;
        const expected = oracleStamp(minutes);
        const actual = fromMinutes(minutes);
        if (actual !== expected) assert.fail(`fromMinutes(${minutes}) gave ${actual}, expected ${expected}`);
        const back = toMinutes(expected);
        if (back !== minutes) assert.fail(`toMinutes(${expected}) gave ${back}, expected ${minutes}`);
        checked += 1;
      }
    }
    assert.ok(checked > 219_000);
  });

  test('R1 (times): every minute of a leap day and of New Year’s Eve converts both ways', () => {
    for (const start of ['2028-02-28T12:00', '2026-12-31T12:00', '2100-02-28T12:00']) {
      const base = oracleMinutes(start);
      for (let i = 0; i < 2 * 1440; i++) {
        const stamp = oracleStamp(base + i);
        if (toMinutes(stamp) !== base + i) assert.fail(`toMinutes(${stamp})`);
        if (fromMinutes(base + i) !== stamp) assert.fail(`fromMinutes(${base + i}) should be ${stamp}`);
      }
    }
  });

  test('R1 (times): fromMinutes always writes zero-padded fields that parseStamp reads back', () => {
    assert.equal(fromMinutes(toMinutes('2026-01-02T03:04')), '2026-01-02T03:04');
    assert.equal(fromMinutes(toMinutes('2026-09-09T09:09')), '2026-09-09T09:09');
    assert.equal(fromMinutes(toMinutes('2026-10-10T00:00')), '2026-10-10T00:00');
    assert.match(fromMinutes(123456), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  test('R1 (times): later timestamps always compare later, as text and as minutes', () => {
    // The data layer sorts stamps as plain strings. That is only right if string order equals time order.
    const stamps = [
      '1999-12-31T23:59',
      '2000-01-01T00:00',
      '2026-02-28T23:59',
      '2026-03-01T00:00',
      '2026-09-30T23:59',
      '2026-10-01T00:00',
      '2026-12-04T23:59',
      '2026-12-05T00:00',
      '2026-12-05T09:59',
      '2026-12-05T10:00',
      '2026-12-05T10:44',
      '2026-12-05T12:00',
      '2026-12-31T23:59',
      '2027-01-01T00:00',
    ];
    for (let i = 1; i < stamps.length; i++) {
      assert.ok(stamps[i - 1]! < stamps[i]!, `${stamps[i - 1]} < ${stamps[i]} as text`);
      assert.ok(toMinutes(stamps[i - 1]!) < toMinutes(stamps[i]!), `${stamps[i - 1]} < ${stamps[i]} in minutes`);
    }
  });
});

describe('addMinutes', () => {
  test('R1 (times): adding zero changes nothing', () => {
    for (const stamp of [NOW, '2024-02-29T23:59', '1970-01-01T00:00', '2026-12-31T23:59']) {
      assert.equal(addMinutes(stamp, 0), stamp);
    }
  });

  test('R1 (times): crossing midnight moves to the next day', () => {
    assert.equal(addMinutes('2026-12-05T23:59', 1), '2026-12-06T00:00');
    assert.equal(addMinutes('2026-12-05T23:30', 45), '2026-12-06T00:15');
    assert.equal(addMinutes('2026-12-05T10:44', 24 * 60), '2026-12-06T10:44');
    assert.equal(addMinutes('2026-12-06T00:00', -1), '2026-12-05T23:59');
    assert.equal(addMinutes('2026-12-06T00:15', -45), '2026-12-05T23:30');
  });

  test('R1 (times): crossing a month end lands on the right day for 28-, 30- and 31-day months', () => {
    assert.equal(addMinutes('2026-11-30T23:59', 1), '2026-12-01T00:00');
    assert.equal(addMinutes('2026-12-31T23:59', -31 * 1440), '2026-11-30T23:59');
    assert.equal(addMinutes('2026-01-31T23:59', 1), '2026-02-01T00:00');
    assert.equal(addMinutes('2026-04-30T23:59', 1), '2026-05-01T00:00');
    assert.equal(addMinutes('2026-02-28T23:59', 1), '2026-03-01T00:00');
    assert.equal(addMinutes('2026-03-01T00:00', -1), '2026-02-28T23:59');
    assert.equal(addMinutes('2026-08-31T12:00', 1440), '2026-09-01T12:00');
  });

  test('R1 (times): crossing a year end changes the year', () => {
    assert.equal(addMinutes('2026-12-31T23:59', 1), '2027-01-01T00:00');
    assert.equal(addMinutes('2027-01-01T00:00', -1), '2026-12-31T23:59');
    assert.equal(addMinutes('1999-12-31T23:59', 1), '2000-01-01T00:00');
    assert.equal(addMinutes('2026-12-05T10:44', 365 * 1440), '2027-12-05T10:44');
    assert.equal(addMinutes('2027-12-05T10:44', 366 * 1440), '2028-12-05T10:44'); // 2028 is a leap year
  });

  test('R1 (times): leap years follow the 4 / 100 / 400 rules', () => {
    assert.equal(addMinutes('2024-02-28T23:59', 1), '2024-02-29T00:00');
    assert.equal(addMinutes('2024-02-29T23:59', 1), '2024-03-01T00:00');
    assert.equal(addMinutes('2028-02-28T12:00', 1440), '2028-02-29T12:00');
    assert.equal(addMinutes('2000-02-28T23:59', 1), '2000-02-29T00:00'); // divisible by 400
    assert.equal(addMinutes('2100-02-28T23:59', 1), '2100-03-01T00:00'); // divisible by 100, not by 400
    assert.equal(addMinutes('1900-02-28T23:59', 1), '1900-03-01T00:00');
    assert.equal(addMinutes('2024-03-01T00:00', -1), '2024-02-29T23:59');
    assert.equal(addMinutes('2100-03-01T00:00', -1), '2100-02-28T23:59');
  });

  test('R1 (times): adding then subtracting the same span returns the same minute', () => {
    const spans = [1, 16, 59, 60, 61, 1439, 1440, 1441, 44_640, 525_600, 527_040, 1_000_003];
    for (const stamp of [NOW, '2024-02-29T00:00', '2026-12-31T23:59', '1970-01-01T00:00']) {
      for (const span of spans) {
        assert.equal(addMinutes(addMinutes(stamp, span), -span), stamp, `${stamp} ± ${span}`);
        assert.equal(addMinutes(addMinutes(stamp, -span), span), stamp, `${stamp} ∓ ${span}`);
        assert.equal(minutesBetween(stamp, addMinutes(stamp, span)), span);
      }
    }
  });

  test('R10: appointment end times on the demo day are plain clock arithmetic', () => {
    assert.equal(addMinutes('2026-12-05T11:00', 45), '2026-12-05T11:45');
    assert.equal(addMinutes('2026-12-05T12:30', 60), '2026-12-05T13:30');
    assert.equal(addMinutes('2026-12-05T14:00', 180), '2026-12-05T17:00');
    assert.equal(addMinutes('2026-12-05T16:15', 30), '2026-12-05T16:45');
  });
});

describe('minutesBetween', () => {
  test('R1 (times): the gap is positive when the second time is later and negative when earlier', () => {
    assert.equal(minutesBetween(NOW, '2026-12-05T11:00'), 16);
    assert.equal(minutesBetween('2026-12-05T11:00', NOW), -16);
    assert.equal(minutesBetween(NOW, NOW), 0);
    assert.equal(minutesBetween('2026-12-05T23:59', '2026-12-06T00:00'), 1);
    assert.equal(minutesBetween('2026-12-04T10:44', NOW), 1440);
  });

  test('R1 (times): wall-clock days are always 1440 minutes — no daylight-saving jumps', () => {
    // US and EU clock-change days in 2026. Studio time is a plain wall clock, so nothing jumps.
    for (const day of ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01']) {
      const next = addMinutes(`${day}T00:00`, 1440);
      assert.equal(minutesBetween(`${day}T00:00`, next), 1440);
      assert.equal(minutesBetween(`${day}T01:30`, `${day}T03:30`), 120);
    }
  });

  test('R1 (times): a common year is 525,600 minutes and a leap year 527,040', () => {
    assert.equal(minutesBetween('2026-01-01T00:00', '2027-01-01T00:00'), 525_600);
    assert.equal(minutesBetween('2028-01-01T00:00', '2029-01-01T00:00'), 527_040);
    assert.equal(minutesBetween('2100-01-01T00:00', '2101-01-01T00:00'), 525_600);
    assert.equal(minutesBetween('2000-01-01T00:00', '2001-01-01T00:00'), 527_040);
  });
});

describe('dayOf / sameDay', () => {
  test('R10: dayOf is the calendar date of the stamp', () => {
    assert.equal(dayOf(NOW), '2026-12-05');
    assert.equal(dayOf('2026-12-05T00:00'), '2026-12-05');
    assert.equal(dayOf('2026-12-05T23:59'), '2026-12-05');
  });

  test('R10: sameDay is true from 00:00 to 23:59 and false one minute either side', () => {
    assert.equal(sameDay('2026-12-05T00:00', '2026-12-05T23:59'), true);
    assert.equal(sameDay('2026-12-05T23:59', '2026-12-06T00:00'), false);
    assert.equal(sameDay('2026-12-04T23:59', '2026-12-05T00:00'), false);
    assert.equal(sameDay('2025-12-05T10:44', '2026-12-05T10:44'), false);
    assert.equal(sameDay('2026-11-05T10:44', '2026-12-05T10:44'), false);
  });
});

describe('formatClock (12-hour clock)', () => {
  const cases: Array<[string, string]> = [
    ['00:00', '12:00 AM'],
    ['00:01', '12:01 AM'],
    ['00:59', '12:59 AM'],
    ['01:00', '1:00 AM'],
    ['01:05', '1:05 AM'],
    ['09:09', '9:09 AM'],
    ['09:58', '9:58 AM'],
    ['10:44', '10:44 AM'],
    ['11:00', '11:00 AM'],
    ['11:59', '11:59 AM'],
    ['12:00', '12:00 PM'],
    ['12:01', '12:01 PM'],
    ['12:30', '12:30 PM'],
    ['12:59', '12:59 PM'],
    ['13:00', '1:00 PM'],
    ['14:00', '2:00 PM'],
    ['16:15', '4:15 PM'],
    ['19:32', '7:32 PM'],
    ['22:07', '10:07 PM'],
    ['23:59', '11:59 PM'],
  ];
  for (const [clock, expected] of cases) {
    test(`R1 (times): ${clock} is shown as ${expected}`, () => {
      assert.equal(formatClock(`2026-12-05T${clock}`), expected);
    });
  }

  test('R1 (times): all 1,440 minutes of a day map to distinct, well-formed 12-hour clock texts', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1440; i++) {
      const stamp = addMinutes('2026-12-05T00:00', i);
      const text = formatClock(stamp);
      const m = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(text);
      assert.ok(m, `${stamp} → ${text}`);
      const hour12 = Number(m[1]);
      assert.ok(hour12 >= 1 && hour12 <= 12, `${stamp} → ${text}`);
      assert.equal(m[1]!.startsWith('0'), false, `no leading zero on the hour: ${text}`);
      // Convert back to 24-hour and compare with the stamp.
      const hour24 = (hour12 % 12) + (m[3] === 'PM' ? 12 : 0);
      assert.equal(`${hour24 < 10 ? '0' : ''}${hour24}:${m[2]}`, stamp.slice(11), `${stamp} → ${text}`);
      seen.add(text);
    }
    assert.equal(seen.size, 1440);
  });

  test('R1 (times): the clock text does not depend on the date', () => {
    assert.equal(formatClock('1999-12-31T23:59'), '11:59 PM');
    assert.equal(formatClock('2024-02-29T00:00'), '12:00 AM');
  });
});

describe('weekdayOf', () => {
  const known: Array<[string, string]> = [
    ['2026-12-05', 'Saturday'], // the demo day
    ['2026-12-04', 'Friday'],
    ['2026-12-06', 'Sunday'],
    ['2026-12-01', 'Tuesday'],
    ['2026-11-30', 'Monday'],
    ['2026-01-01', 'Thursday'],
    ['2026-12-31', 'Thursday'],
    ['2027-01-01', 'Friday'],
    ['1970-01-01', 'Thursday'], // epoch
    ['1969-12-31', 'Wednesday'], // before the epoch
    ['1969-07-20', 'Sunday'],
    ['1900-01-01', 'Monday'],
    ['1900-02-28', 'Wednesday'],
    ['1900-03-01', 'Thursday'], // 1900 had no Feb 29
    ['1999-12-31', 'Friday'],
    ['2000-01-01', 'Saturday'],
    ['2000-02-29', 'Tuesday'], // 2000 was a leap year
    ['2000-03-01', 'Wednesday'],
    ['2024-02-29', 'Thursday'],
    ['2024-03-01', 'Friday'],
    ['2028-02-29', 'Tuesday'],
    ['2038-01-19', 'Tuesday'],
    ['2100-02-28', 'Sunday'],
    ['2100-03-01', 'Monday'], // 2100 has no Feb 29
    ['2400-02-29', 'Tuesday'], // 2400 does
  ];
  for (const [day, weekday] of known) {
    test(`R10: ${day} is a ${weekday}`, () => {
      assert.equal(weekdayOf(`${day}T10:44`), weekday);
    });
  }

  test('R10: the weekday does not depend on the time of day', () => {
    assert.equal(weekdayOf('2026-12-05T00:00'), 'Saturday');
    assert.equal(weekdayOf('2026-12-05T23:59'), 'Saturday');
    assert.equal(weekdayOf('2026-12-06T00:00'), 'Sunday');
  });

  test('R10: weekdays agree with an independent calendar for every day from 1899 to 2101', () => {
    const first = oracleMinutes('1899-12-25T00:00');
    const last = oracleMinutes('2101-01-05T00:00');
    for (let minutes = first; minutes <= last; minutes += 1440) {
      const stamp = oracleStamp(minutes);
      const expected = WEEKDAYS[new Date(minutes * 60000).getUTCDay()]!;
      if (weekdayOf(stamp) !== expected) assert.fail(`${stamp}: got ${weekdayOf(stamp)}, expected ${expected}`);
    }
  });

  test('R10: seven consecutive days give seven different weekdays in order', () => {
    const week = Array.from({ length: 7 }, (_, i) => weekdayOf(addMinutes('2026-11-29T12:00', i * 1440)));
    assert.deepEqual(week, WEEKDAYS);
  });
});

describe('formatDay / formatShortDay', () => {
  test('R10: the day reads "Saturday, December 5" and "Dec 5"', () => {
    assert.equal(formatDay(NOW), 'Saturday, December 5');
    assert.equal(formatShortDay(NOW), 'Dec 5');
  });

  test('R1 (times): the day of the month is not zero-padded and the month name is right for all twelve', () => {
    const long = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const short = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (let month = 1; month <= 12; month++) {
      const mm = month < 10 ? `0${month}` : String(month);
      const stamp = `2026-${mm}-01T08:00`;
      assert.equal(formatShortDay(stamp), `${short[month - 1]} 1`);
      assert.equal(formatDay(stamp), `${weekdayOf(stamp)}, ${long[month - 1]} 1`);
    }
    assert.equal(formatDay('2026-01-01T00:00'), 'Thursday, January 1');
    assert.equal(formatDay('2024-02-29T00:00'), 'Thursday, February 29');
    assert.equal(formatShortDay('2026-12-31T23:59'), 'Dec 31');
    assert.equal(formatShortDay('2026-09-01T12:00'), 'Sep 1');
  });
});

describe('formatAgo', () => {
  test('R1 (times): the same minute is "now"', () => {
    assert.equal(formatAgo(NOW, NOW), 'now');
  });

  test('R1 (times): minutes and hours earlier today are worded exactly', () => {
    assert.equal(formatAgo('2026-12-05T10:43', NOW), '1 min ago');
    assert.equal(formatAgo('2026-12-05T10:42', NOW), '2 min ago');
    assert.equal(formatAgo('2026-12-05T10:38', NOW), '6 min ago'); // Rae Okafor's text
    assert.equal(formatAgo('2026-12-05T09:58', NOW), '46 min ago'); // Instagram last checked
    assert.equal(formatAgo('2026-12-05T09:45', NOW), '59 min ago');
    assert.equal(formatAgo('2026-12-05T09:44', NOW), '1 hr ago');
    assert.equal(formatAgo('2026-12-05T09:43', NOW), '1 hr 1 min ago');
    assert.equal(formatAgo('2026-12-05T09:40', NOW), '1 hr 4 min ago');
    assert.equal(formatAgo('2026-12-05T08:44', NOW), '2 hr ago');
    assert.equal(formatAgo('2026-12-05T08:15', NOW), '2 hr 29 min ago'); // mail offline since
    assert.equal(formatAgo('2026-12-05T00:00', NOW), '10 hr 44 min ago');
    assert.equal(formatAgo('2026-12-05T00:00', '2026-12-05T23:59'), '23 hr 59 min ago');
  });

  test('R1 (times): the day before is "yesterday" with its clock time, even one minute across midnight', () => {
    assert.equal(formatAgo('2026-12-04T19:32', NOW), 'yesterday, 7:32 PM');
    assert.equal(formatAgo('2026-12-04T18:12', NOW), 'yesterday, 6:12 PM');
    assert.equal(formatAgo('2026-12-04T00:00', NOW), 'yesterday, 12:00 AM');
    assert.equal(formatAgo('2026-12-04T23:59', '2026-12-05T00:01'), 'yesterday, 11:59 PM');
    assert.equal(formatAgo('2026-12-04T00:00', '2026-12-05T23:59'), 'yesterday, 12:00 AM');
  });

  test('R1 (times): "yesterday" is right across month ends, year ends and leap days', () => {
    assert.equal(formatAgo('2026-11-30T22:00', '2026-12-01T09:00'), 'yesterday, 10:00 PM');
    assert.equal(formatAgo('2026-12-31T23:30', '2027-01-01T00:15'), 'yesterday, 11:30 PM');
    assert.equal(formatAgo('2028-02-29T12:00', '2028-03-01T12:00'), 'yesterday, 12:00 PM');
    assert.equal(formatAgo('2027-02-28T12:00', '2027-03-01T12:00'), 'yesterday, 12:00 PM');
    assert.equal(formatAgo('2028-02-28T12:00', '2028-03-01T12:00'), 'Feb 28, 12:00 PM'); // two days in a leap year
  });

  test('R1 (times): older days show the date and clock time, not a vague "ago"', () => {
    assert.equal(formatAgo('2026-12-03T10:44', NOW), 'Dec 3, 10:44 AM');
    assert.equal(formatAgo('2026-12-03T23:59', NOW), 'Dec 3, 11:59 PM');
    assert.equal(formatAgo('2026-11-30T09:12', NOW), 'Nov 30, 9:12 AM');
    assert.equal(formatAgo('2026-11-18T14:20', NOW), 'Nov 18, 2:20 PM');
    assert.equal(formatAgo('2026-09-01T12:00', NOW), 'Sep 1, 12:00 PM');
    assert.equal(formatAgo('2026-10-21T15:44', NOW), 'Oct 21, 3:44 PM');
  });

  test('R1 (times): a time still ahead is never called "ago"', () => {
    assert.equal(formatAgo('2026-12-05T11:00', NOW), 'in 16 min');
    assert.equal(formatAgo('2026-12-05T10:45', NOW), 'in 1 min');
    assert.equal(formatAgo('2026-12-06T00:00', '2026-12-05T23:59'), 'in 1 min');
    assert.doesNotMatch(formatAgo('2026-12-06T09:00', NOW), /ago|yesterday/);
  });

  test('R1 (times): every minute of the last 24 hours gets a non-empty wording that is "ago" today and "yesterday" before midnight', () => {
    for (let back = 1; back <= 1440; back++) {
      const then = addMinutes(NOW, -back);
      const text = formatAgo(then, NOW);
      if (sameDay(then, NOW)) {
        if (!/^(\d+ hr( \d+ min)?|\d+ min) ago$/.test(text)) assert.fail(`${then}: "${text}"`);
      } else if (text !== `yesterday, ${formatClock(then)}`) {
        assert.fail(`${then}: "${text}"`);
      }
    }
  });
});

describe('formatIn', () => {
  test('R10: the demo visits read "in 16 min", "in 1 hr 46 min", "in 3 hr 16 min", "in 5 hr 31 min" at 10:44', () => {
    assert.equal(formatIn('2026-12-05T11:00', NOW), 'in 16 min');
    assert.equal(formatIn('2026-12-05T12:30', NOW), 'in 1 hr 46 min');
    assert.equal(formatIn('2026-12-05T14:00', NOW), 'in 3 hr 16 min');
    assert.equal(formatIn('2026-12-05T16:15', NOW), 'in 5 hr 31 min');
  });

  test('R1 (times): the same minute is "now", one minute either side is not', () => {
    assert.equal(formatIn(NOW, NOW), 'now');
    assert.equal(formatIn('2026-12-05T10:45', NOW), 'in 1 min');
    assert.equal(formatIn('2026-12-05T10:43', NOW), '1 min ago');
  });

  test('R1 (times): whole hours have no trailing "0 min"', () => {
    assert.equal(formatIn('2026-12-05T11:44', NOW), 'in 1 hr');
    assert.equal(formatIn('2026-12-05T12:44', NOW), 'in 2 hr');
    assert.equal(formatIn('2026-12-05T11:43', NOW), 'in 59 min');
    assert.equal(formatIn('2026-12-05T11:45', NOW), 'in 1 hr 1 min');
  });

  test('R1 (times): a time that has passed reads "… ago"', () => {
    assert.equal(formatIn('2026-12-05T10:32', NOW), '12 min ago');
    assert.equal(formatIn('2026-12-05T09:44', NOW), '1 hr ago');
    assert.equal(formatIn('2026-12-05T09:43', NOW), '1 hr 1 min ago');
  });

  test('R1 (times): a visit just after midnight is still counted in minutes from late evening', () => {
    assert.equal(formatIn('2026-12-06T00:05', '2026-12-05T23:50'), 'in 15 min');
    assert.equal(formatIn('2027-01-01T00:00', '2026-12-31T23:59'), 'in 1 min');
  });

  test('R1 (times): formatIn and formatAgo say the same thing about the same earlier moment today', () => {
    for (let back = 0; back <= 644; back += 7) {
      const then = addMinutes(NOW, -back);
      assert.equal(formatIn(then, NOW), formatAgo(then, NOW), then);
    }
    for (let ahead = 1; ahead <= 600; ahead += 7) {
      const then = addMinutes(NOW, ahead);
      assert.equal(formatAgo(then, NOW), formatIn(then, NOW), then);
    }
  });
});

describe('formatWhen', () => {
  test('R1 (times): today shows the clock time alone', () => {
    assert.equal(formatWhen('2026-12-05T10:38', NOW), '10:38 AM');
    assert.equal(formatWhen('2026-12-05T00:00', NOW), '12:00 AM');
    assert.equal(formatWhen('2026-12-05T23:59', NOW), '11:59 PM');
    assert.equal(formatWhen(NOW, NOW), '10:44 AM');
  });

  test('R1 (times): any other day shows the date and the clock time', () => {
    assert.equal(formatWhen('2026-12-04T18:12', NOW), 'Dec 4, 6:12 PM');
    assert.equal(formatWhen('2026-12-04T23:59', NOW), 'Dec 4, 11:59 PM');
    assert.equal(formatWhen('2026-12-06T00:00', NOW), 'Dec 6, 12:00 AM');
    assert.equal(formatWhen('2026-09-12T16:40', NOW), 'Sep 12, 4:40 PM');
    assert.equal(formatWhen('2026-12-31T23:59', '2027-01-01T00:00'), 'Dec 31, 11:59 PM');
  });

  test('R1 (times): a time on another day is never shown as if it were today', () => {
    for (const then of ['2026-12-04T10:44', '2026-12-06T10:44', '2026-11-05T10:44', '2025-12-05T10:44', '2027-12-05T10:44']) {
      assert.notEqual(formatWhen(then, NOW), formatWhen(NOW, NOW), then);
      assert.notEqual(formatAgo(then, NOW), formatAgo(NOW, NOW), then);
    }
  });

  test('R1 (times): a time from another year is not shown exactly like the same date this year', () => {
    // A record observed on 2025-12-03 and one observed on 2026-12-03 are a year apart. If both
    // read "Dec 3, 6:12 PM" the reader cannot tell a year-old record from one from two days ago.
    assert.notEqual(formatWhen('2025-12-03T18:12', NOW), formatWhen('2026-12-03T18:12', NOW), 'formatWhen drops the year');
    assert.notEqual(formatAgo('2025-12-03T18:12', NOW), formatAgo('2026-12-03T18:12', NOW), 'formatAgo drops the year');
  });
});
