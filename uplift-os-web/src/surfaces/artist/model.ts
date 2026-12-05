/**
 * The artist calendar's state and the pure reading of it: whose day, which visit is next,
 * what arrived for each visit, the free stretches, and the words the sheet is written in.
 * Nothing here talks to a port or reads the clock; time is passed in.
 */
import type { Stamp } from '../../core/time.ts';
import { addMinutes, dayOf, formatClock, formatWhen, minutesBetween } from '../../core/time.ts';
import type { AppointmentRecord, HandoffRecord, RuleRecord } from '../../seams/brain.ts';
import type { IntakeEvent } from '../../seams/motherboard.ts';
import type { MarkKind } from '../../ui/parts/icons.tsx';
import { CHANNEL_WORD, bareClock, countWord, duePhrase, keptOnThisPage, lowerFirst, plural } from '../../ui/words.ts';

/** Where a note field sits: the lead statement at the top, or an opened visit in the day. */
export type NotePlace = 'lead' | 'day';

export interface NoteSaved {
  at: Stamp;
  recordId: string;
}

export interface State {
  ready: boolean;
  loadError: string | null;
  artists: string[];
  artist: string;
  now: Stamp;
  /** Today's appointments for the whole studio, in start order. */
  visits: AppointmentRecord[];
  handoffs: HandoffRecord[];
  rules: RuleRecord[];
  /** Every arrival staff may see, newest first. */
  events: IntakeEvent[];
  /** Arrivals that came in after the page first loaded. */
  newEventIds: ReadonlySet<string>;
  /** Visits opened in place in the day. */
  expanded: ReadonlySet<string>;
  drafts: Record<string, string>;
  noteErrors: Record<string, string>;
  /** The last note saved from this page, per visit. */
  saved: Record<string, NoteSaved>;
  saving: ReadonlySet<string>;
  announce: string;
  /** False when no desk shares this demo studio (the calendar alone in its own window). */
  shared: boolean;
}

export interface Actions {
  pickArtist(name: string): void;
  toggle(visitId: string): void;
  collapse(visitId: string): void;
  /** Open a visit in the day and move focus to it. */
  reveal(visitId: string): void;
  setDraft(visitId: string, text: string): void;
  saveNote(visitId: string, place: NotePlace): void;
}

/* ---------- reading the day ---------- */

/** The studio day the artist calendar shows, unless a visit runs outside it. */
export const DAY_OPENS = '11:00';
export const DAY_CLOSES = '19:00';

export function byStart(visits: AppointmentRecord[]): AppointmentRecord[] {
  return visits.slice().sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0));
}

export function visitsFor(state: State): AppointmentRecord[] {
  return byStart(state.visits.filter((visit) => visit.withStaff === state.artist && dayOf(visit.startsAt) === dayOf(state.now)));
}

export function endOf(visit: AppointmentRecord): Stamp {
  return addMinutes(visit.startsAt, visit.durationMin);
}

/** As at the desk: a visit nobody checked in stops being "next" this long after it was due. */
const LATE_GRACE_MIN = 60;

/**
 * A checked-in client whose time is not over comes first; otherwise the earliest visit nobody
 * has checked in, unless it is more than an hour late.
 */
export function pickNext(visits: AppointmentRecord[], now: Stamp): AppointmentRecord | null {
  return (
    visits.find((visit) => visit.status === 'arrived' && now < endOf(visit)) ??
    visits.find((visit) => visit.status === 'expected' && minutesBetween(visit.startsAt, now) <= LATE_GRACE_MIN) ??
    null
  );
}

/** Arrivals linked to a visit, newest first (the order Motherboard keeps them in). */
export function arrivalsFor(events: IntakeEvent[], visitId: string): IntakeEvent[] {
  return events.filter((event) => event.linkedRecordIds.includes(visitId));
}

/** Handoff notes written to this artist about this visit, oldest first. */
export function handoffsTo(state: State, visitId: string): HandoffRecord[] {
  return byObserved(state.handoffs.filter((note) => note.to === state.artist && note.links.includes(visitId)));
}

/** Notes this artist wrote to the desk about this visit, oldest first. */
export function notesFrom(state: State, visitId: string): HandoffRecord[] {
  return byObserved(state.handoffs.filter((note) => note.from === state.artist && note.to !== state.artist && note.links.includes(visitId)));
}

function byObserved(notes: HandoffRecord[]): HandoffRecord[] {
  return notes.slice().sort((a, b) => (a.provenance.observedAt < b.provenance.observedAt ? -1 : a.provenance.observedAt > b.provenance.observedAt ? 1 : 0));
}

export type DayItem =
  | { kind: 'visit'; visit: AppointmentRecord; start: Stamp; end: Stamp }
  | { kind: 'free'; start: Stamp; end: Stamp };

export interface DaySpine {
  opens: Stamp;
  closes: Stamp;
  /** Items that started before now, then items from now on. The now line sits between. */
  before: DayItem[];
  after: DayItem[];
}

/** The artist's day as visits and the free stretches between them. */
export function buildDay(visits: AppointmentRecord[], now: Stamp): DaySpine {
  const day = dayOf(now);
  let opens: Stamp = `${day}T${DAY_OPENS}`;
  let closes: Stamp = `${day}T${DAY_CLOSES}`;
  for (const visit of visits) {
    if (visit.startsAt < opens) opens = visit.startsAt;
    const end = endOf(visit);
    if (end > closes) closes = end;
  }

  const items: DayItem[] = [];
  let cursor = opens;
  for (const visit of visits) {
    if (visit.startsAt > cursor) items.push({ kind: 'free', start: cursor, end: visit.startsAt });
    const end = endOf(visit);
    items.push({ kind: 'visit', visit, start: visit.startsAt, end });
    if (end > cursor) cursor = end;
  }
  if (cursor < closes) items.push({ kind: 'free', start: cursor, end: closes });

  const before: DayItem[] = [];
  const after: DayItem[] = [];
  for (const item of items) {
    if (item.kind === 'free' && item.start < now && item.end > now) {
      // The now line splits a free stretch in two, so it sits exactly where the clock is.
      before.push({ kind: 'free', start: item.start, end: now });
      after.push({ kind: 'free', start: now, end: item.end });
    } else if (item.start < now) {
      before.push(item);
    } else {
      after.push(item);
    }
  }
  return { opens, closes, before, after };
}

/* ---------- words ---------- */

/** "45 min", "1 hr", "1 hr 30 min" */
export function lengthWords(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export function isWalkIn(visit: AppointmentRecord): boolean {
  return visit.personId === null;
}

export function isTattoo(visit: AppointmentRecord): boolean {
  return /tattoo/i.test(visit.service) || /tattoo/i.test(visit.title);
}

/** "Tomás Vidal", or "A walk-in hold" when no client is attached. */
export function whoWords(visit: AppointmentRecord): string {
  return isWalkIn(visit) ? `A ${lowerFirst(visit.clientName)}` : visit.clientName;
}

/** The service without the client name repeated: "Walk-in hold, piercing" → "piercing". */
export function serviceWords(visit: AppointmentRecord): string {
  const lead = `${visit.clientName.toLowerCase()}, `;
  const service = visit.service.toLowerCase().startsWith(lead) ? visit.service.slice(lead.length) : visit.service;
  return lowerFirst(service);
}

/** The lead sentence, after the name: " is next, at 12:30." */
export function leadTail(visit: AppointmentRecord, now: Stamp): string {
  if (visit.status === 'arrived') return ' is here.';
  if (visit.startsAt < now) return ` was due at ${bareClock(visit.startsAt)}.`;
  return ` is next, at ${bareClock(visit.startsAt)}.`;
}

/** The small line beside the lead sentence: "in 1 hr 46 min", "12 min late", "booked for 11:00". */
export function leadWhen(visit: AppointmentRecord, now: Stamp): string {
  if (visit.status === 'arrived') return `booked for ${bareClock(visit.startsAt)}`;
  return duePhrase(visit.startsAt, now);
}

export interface StateWords {
  mark: MarkKind;
  word: string;
  /** Who checked the client in, or when they are due. */
  sub: string | null;
  quiet: boolean;
}

export function stateWords(visit: AppointmentRecord, now: Stamp, isNext: boolean): StateWords {
  if (visit.status === 'arrived') {
    return {
      mark: 'solid',
      word: `Checked in at ${bareClock(visit.checkedInAt ?? now)}`,
      sub: `by ${visit.checkedInBy ?? 'the front desk'}`,
      quiet: false,
    };
  }
  if (visit.status === 'done') return { mark: 'solid', word: 'Done', sub: null, quiet: true };
  return { mark: 'hollow', word: 'Not checked in', sub: isNext ? 'next' : null, quiet: false };
}

/** "Checked in at 10:44 by Dana, front desk" — one line for the lead statement. */
export function stateLine(visit: AppointmentRecord, now: Stamp): string {
  if (visit.status === 'arrived') return `Checked in at ${bareClock(visit.checkedInAt ?? now)} by ${visit.checkedInBy ?? 'the front desk'}`;
  if (visit.status === 'done') return 'Done';
  return 'Not checked in';
}

/** "Tattoo consult, forearm script. 1 hr, 12:30 to 1:30." */
export function serviceLine(visit: AppointmentRecord): string {
  return `${visit.service}. ${lengthWords(visit.durationMin)}, ${bareClock(visit.startsAt)} to ${bareClock(endOf(visit))}.`;
}

/**
 * "Reference photo from Tomás Vidal, 10:44 AM". Anything on the booking channel is a "Booking
 * event", as at the desk: it may come from the booking app or the booking page, and be a visit
 * request or a message; the words name neither, and the source ID is never read for it.
 */
export function arrivalHead(event: IntakeEvent, now: Stamp): string {
  const when = formatWhen(event.provenance.observedAt, now);
  if (event.channel === 'photo') return `Reference photo from ${event.from.displayName}, ${when}`;
  return `${CHANNEL_WORD[event.channel]} from ${event.from.displayName}, ${when}`;
}

export function noteHead(note: HandoffRecord, now: Stamp): string {
  return `Note from ${note.from}, ${formatWhen(note.provenance.observedAt, now)}`;
}

export function ownNoteHead(note: HandoffRecord, now: Stamp): string {
  return `To the ${lowerFirst(note.to)}, ${formatWhen(note.provenance.observedAt, now)}`;
}

/** "One arrival, one note from the desk." */
export function countLine(arrivals: number, notes: number): string {
  const parts = [`${countWord(arrivals)} ${plural(arrivals, 'arrival', 'arrivals')}`];
  if (notes > 0) parts.push(`${countWord(notes).toLowerCase()} ${plural(notes, 'note', 'notes')} from the desk`);
  return `${parts.join(', ')}.`;
}

/**
 * "Saved at 10:44 AM. The front desk sees it on the visit. Nothing is sent to the client." Alone in
 * its own window the calendar has a demo studio of its own, so it says the note stays on this page.
 */
export function savedLine(saved: NoteSaved, shared = true): string {
  const where = shared ? 'The front desk sees it on the visit.' : keptOnThisPage('note');
  return `Saved at ${formatClock(saved.at)}. ${where} Nothing is sent to the client.`;
}

/** What the live region says when a note is saved. */
export function savedAnnouncement(visit: AppointmentRecord, shared: boolean): string {
  return shared
    ? `Note saved. The front desk sees it on the ${bareClock(visit.startsAt)} visit. Nothing is sent to the client.`
    : `Note saved. ${keptOnThisPage('note')} Nothing is sent to the client.`;
}

/* ---------- studio rules that apply to a visit ---------- */

export interface RuleLine {
  id: string;
  mark: MarkKind;
  /** What is (or is not) on record, in one sentence. */
  state: string;
  /** The rule itself, from Brain. */
  rule: string;
}

/**
 * The consent rule applies to every visit; the reference-photo rule to tattoo visits. Brain
 * holds no consent records, so nothing on record can show a form was signed: the line says so.
 */
export function ruleLines(visit: AppointmentRecord, rules: RuleRecord[], arrivals: IntakeEvent[], now: Stamp): RuleLine[] {
  const lines: RuleLine[] = [];
  const consent = rules.find((rule) => rule.appliesTo.includes('consent'));
  if (consent) {
    lines.push({ id: consent.id, mark: 'dashed', state: 'No signed consent form is on record.', rule: consent.body });
  }
  if (isTattoo(visit)) {
    const photoRule = rules.find((rule) => rule.appliesTo.includes('photo'));
    if (photoRule) {
      const photo = arrivals.find((event) => event.channel === 'photo' || event.attachment !== null);
      lines.push(
        photo
          ? { id: photoRule.id, mark: 'solid', state: `The reference photo is on the visit, from ${formatWhen(photo.provenance.observedAt, now)}.`, rule: photoRule.body }
          : { id: photoRule.id, mark: 'dashed', state: 'No reference photo is on record.', rule: photoRule.body },
      );
    }
  }
  return lines;
}

/** Minutes of a stretch, for "Free 1:30 to 2:00, 30 min". */
export function stretch(start: Stamp, end: Stamp): number {
  return minutesBetween(start, end);
}
