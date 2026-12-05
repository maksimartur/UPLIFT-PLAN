/**
 * Wall-clock time without `Date`.
 *
 * Every timestamp in UPLIFT OS is a local studio time written "YYYY-MM-DDTHH:MM". Keeping it a
 * plain string means the demo reads the same in every time zone and tests are repeatable.
 */

export type Stamp = string;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/**
 * Read a studio timestamp. Anything that is not exactly "YYYY-MM-DDTHH:MM", or names a date or
 * clock time that does not exist (month 13, February 30, 24:00, :60), is refused rather than
 * rolled over into some other moment.
 */
export function parseStamp(stamp: Stamp): Parts {
  const match = typeof stamp === 'string' ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(stamp) : null;
  if (!match) throw new Error(`Not a studio timestamp: ${String(stamp)}`);
  const parts: Parts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
  };
  if (parts.month < 1 || parts.month > 12 || parts.day < 1 || parts.day > daysInMonth(parts.year, parts.month) || parts.hour > 23 || parts.minute > 59) {
    throw new Error(`Not a real date and time: ${stamp}`);
  }
  return parts;
}

/** True when the value is a studio timestamp naming a moment that exists. Never throws. */
export function isStamp(value: unknown): value is Stamp {
  if (typeof value !== 'string') return false;
  try {
    parseStamp(value);
    return true;
  } catch {
    return false;
  }
}

/** Days since 1970-01-01 for a civil date (proleptic Gregorian). */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(days: number): { year: number; month: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

/** Minutes since 1970-01-01T00:00 in studio wall-clock time. */
export function toMinutes(stamp: Stamp): number {
  const p = parseStamp(stamp);
  return daysFromCivil(p.year, p.month, p.day) * 1440 + p.hour * 60 + p.minute;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function fromMinutes(total: number): Stamp {
  const days = Math.floor(total / 1440);
  const rest = total - days * 1440;
  const date = civilFromDays(days);
  return `${date.year}-${pad(date.month)}-${pad(date.day)}T${pad(Math.floor(rest / 60))}:${pad(rest % 60)}`;
}

export function addMinutes(stamp: Stamp, minutes: number): Stamp {
  return fromMinutes(toMinutes(stamp) + minutes);
}

/** Minutes from `a` to `b` (positive when `b` is later). */
export function minutesBetween(a: Stamp, b: Stamp): number {
  return toMinutes(b) - toMinutes(a);
}

export function dayOf(stamp: Stamp): string {
  return stamp.slice(0, 10);
}

export function sameDay(a: Stamp, b: Stamp): boolean {
  return dayOf(a) === dayOf(b);
}

/** "10:44 AM" */
export function formatClock(stamp: Stamp): string {
  const p = parseStamp(stamp);
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${hour12}:${pad(p.minute)} ${p.hour < 12 ? 'AM' : 'PM'}`;
}

export function weekdayOf(stamp: Stamp): string {
  const p = parseStamp(stamp);
  const days = daysFromCivil(p.year, p.month, p.day);
  return WEEKDAYS[(((days + 4) % 7) + 7) % 7]!;
}

/** "Saturday, December 5" */
export function formatDay(stamp: Stamp): string {
  const p = parseStamp(stamp);
  return `${weekdayOf(stamp)}, ${MONTHS[p.month - 1]} ${p.day}`;
}

/** "Dec 5" */
export function formatShortDay(stamp: Stamp): string {
  const p = parseStamp(stamp);
  return `${MONTHS[p.month - 1]!.slice(0, 3)} ${p.day}`;
}

/** Beyond about half a year, "Dec 3" would be read as the nearer Dec 3, so the year is written. */
const YEAR_SHOWN_AFTER_MIN = 183 * 1440;

/** "Dec 3", or "Dec 3, 2025" when the date is far enough from now to be mistaken for another year's. */
function shortDayFrom(then: Stamp, now: Stamp): string {
  const day = formatShortDay(then);
  return Math.abs(minutesBetween(then, now)) > YEAR_SHOWN_AFTER_MIN ? `${day}, ${parseStamp(then).year}` : day;
}

function span(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** "now", "2 min ago", "1 hr 4 min ago", or a day and time for other days. */
export function formatAgo(then: Stamp, now: Stamp): string {
  const diff = minutesBetween(then, now);
  if (diff < 0) return formatIn(then, now);
  if (diff === 0) return 'now';
  if (!sameDay(then, now)) {
    const days = Math.round((toMinutes(`${dayOf(now)}T00:00`) - toMinutes(`${dayOf(then)}T00:00`)) / 1440);
    return days === 1 ? `yesterday, ${formatClock(then)}` : `${shortDayFrom(then, now)}, ${formatClock(then)}`;
  }
  return `${span(diff)} ago`;
}

/** "in 16 min", "now", or "12 min ago" when it has passed. */
export function formatIn(then: Stamp, now: Stamp): string {
  const diff = minutesBetween(now, then);
  if (diff === 0) return 'now';
  if (diff < 0) return `${span(-diff)} ago`;
  return `in ${span(diff)}`;
}

/** Time alone when it is today, otherwise day and time (and the year, when it could be mistaken). */
export function formatWhen(then: Stamp, now: Stamp): string {
  // Read both stamps first, so an impossible one is refused instead of being compared as text.
  parseStamp(then);
  parseStamp(now);
  return sameDay(then, now) ? formatClock(then) : `${shortDayFrom(then, now)}, ${formatClock(then)}`;
}
