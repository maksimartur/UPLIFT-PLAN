/**
 * Plain-words helpers for the studio website: today's hours line, service lengths and names.
 *
 * Everything is worked out from what the booking port returns and from `deps.now()`; nothing
 * here reads the device clock.
 */
import type { Stamp } from '../../core/time.ts';
import { parseStamp, weekdayOf } from '../../core/time.ts';
import type { Artist, Service, ServiceKind, StudioHours } from '../../seams/booking.ts';

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const KIND_WORD: Record<ServiceKind, string> = { tattoo: 'Tattoo', piercing: 'Piercing' };

export const KIND_ORDER: readonly ServiceKind[] = ['tattoo', 'piercing'];

export function kindWord(kind: ServiceKind): string {
  return KIND_WORD[kind] ?? kind;
}

/** "30 min", "3 hr", "1 hr 30 min". */
export function lengthText(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** "Mika", "Mika and Jun", "Mika, Jun and Ana". */
export function joinWords(words: string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Names of the artists who do a service, in the order the port lists them. */
export function artistNames(service: Service, artists: Artist[]): string[] {
  return service.artistIds.map((id) => artists.find((a) => a.id === id)?.name).filter((name): name is string => Boolean(name));
}

/** "Tattoo and piercing", from the kinds of service the studio offers. */
export function offerLine(services: Service[]): string {
  const kinds = KIND_ORDER.filter((kind) => services.some((s) => s.kind === kind));
  if (kinds.length === 0) return 'Tattoo and piercing';
  const words = kinds.map((kind, i) => (i === 0 ? kindWord(kind) : kindWord(kind).toLowerCase()));
  return joinWords(words);
}

/* ---------- hours ---------- */

function dayIndex(word: string): number {
  const w = word.trim().toLowerCase();
  if (w.length < 3) return -1;
  return WEEK.findIndex((day) => day.toLowerCase().startsWith(w.slice(0, 3)));
}

/** Weekday numbers (0 = Sunday) named by a row such as "Tuesday to Saturday"; null when unclear. */
export function daysOf(text: string): number[] | null {
  const t = text.trim().toLowerCase();
  if (/^(every day|daily|seven days)/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
  const parts = t.split(/\s*,\s*|\s+and\s+|\s*&\s*/).filter(Boolean);
  const out = new Set<number>();
  for (const part of parts) {
    const range = /^([a-z]+)\s+(?:to|through|-|–)\s+([a-z]+)$/.exec(part);
    if (range) {
      const from = dayIndex(range[1]!);
      const to = dayIndex(range[2]!);
      if (from < 0 || to < 0) return null;
      for (let d = from, n = 0; n < 7; d = (d + 1) % 7, n++) {
        out.add(d);
        if (d === to) break;
      }
      continue;
    }
    const day = dayIndex(part);
    if (day < 0) return null;
    out.add(day);
  }
  return out.size > 0 ? Array.from(out) : null;
}

interface Opening {
  open: number;
  close: number;
}

function clockMinutes(hour: string, minute: string | undefined, half: string): number {
  const h = Number(hour) % 12;
  return (half.toUpperCase() === 'PM' ? h + 12 : h) * 60 + Number(minute ?? '0');
}

/** "11:00 AM to 7:00 PM" → minutes after midnight; "Closed" → 'closed'; null when unclear. */
export function timesOf(text: string): Opening | 'closed' | null {
  if (/^\s*closed\s*$/i.test(text)) return 'closed';
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*(?:to|-|–|until)\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*$/i.exec(text);
  if (!m) return null;
  return { open: clockMinutes(m[1]!, m[2], m[3]!), close: clockMinutes(m[4]!, m[5], m[6]!) };
}

function clockText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m < 10 ? `0${m}` : m} ${h < 12 ? 'AM' : 'PM'}`;
}

function rowFor(hours: StudioHours[], day: number): { index: number; times: Opening | 'closed' } | null {
  for (let i = 0; i < hours.length; i++) {
    const row = hours[i]!;
    const days = daysOf(row.days);
    if (!days || !days.includes(day)) continue;
    const times = timesOf(row.time);
    if (!times) return null;
    return { index: i, times };
  }
  return null;
}

export interface TodayLine {
  /** "Open today until 7:00 PM" */
  main: string;
  /** "Doors open at 11:00 AM." when today's opening is still ahead. */
  note: string | null;
  open: boolean;
  /** Which row of `studio.hours` covers today, -1 when none does. */
  rowIndex: number;
}

/** Today's hours in one line, or null when the hours cannot be read. */
export function todayLine(hours: StudioHours[], now: Stamp): TodayLine | null {
  const today = WEEK.indexOf(weekdayOf(now));
  const p = parseStamp(now);
  const minutes = p.hour * 60 + p.minute;
  const row = rowFor(hours, today);
  if (!row) return null;
  if (row.times !== 'closed' && minutes < row.times.close) {
    return {
      main: `Open today until ${clockText(row.times.close)}`,
      note: minutes < row.times.open ? `Doors open at ${clockText(row.times.open)}.` : null,
      open: true,
      rowIndex: row.index,
    };
  }
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = (today + ahead) % 7;
    const next = rowFor(hours, day);
    if (next && next.times !== 'closed') {
      const when = ahead === 1 ? 'tomorrow' : WEEK[day]!;
      return {
        main: row.times === 'closed' ? 'Closed today' : 'Closed for today',
        note: `Open ${when} at ${clockText(next.times.open)}.`,
        open: false,
        rowIndex: row.index,
      };
    }
  }
  return null;
}
