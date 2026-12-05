/**
 * Wording helpers. The interface is written in plain sentences, so the words are built in one
 * place and stay consistent from screen to screen.
 */
import type { Stamp } from '../core/time.ts';
import { formatClock, minutesBetween, sameDay, formatShortDay } from '../core/time.ts';
import type { ConnState, Role } from '../core/types.ts';
import type { DraftStatus } from '../core/workspace.ts';
import type { AppointmentRecord, PersonRecord } from '../seams/brain.ts';
import { sameHandle } from '../seams/brain.ts';
import type { Channel, IntakeEvent } from '../seams/motherboard.ts';
import type { MarkKind } from './parts/icons.tsx';

const SMALL = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** "Two", "Twelve", "13" */
export function countWord(n: number): string {
  return n >= 0 && n < SMALL.length ? SMALL[n]! : String(n);
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** "11:00" — the clock without AM/PM, for statements where the day part is obvious. */
export function bareClock(stamp: Stamp): string {
  return formatClock(stamp).replace(/ (AM|PM)$/, '');
}

/** "just now", "6 minutes ago", "at 9:41" (older than an hour), "yesterday at 4:10 PM" */
export function agoPhrase(then: Stamp, now: Stamp): string {
  if (!sameDay(then, now)) return `on ${formatShortDay(then)} at ${formatClock(then)}`;
  const diff = minutesBetween(then, now);
  if (diff <= 0) return 'just now';
  if (diff === 1) return 'a minute ago';
  if (diff < 60) return `${diff} minutes ago`;
  return `at ${bareClock(then)}`;
}

/** "in 16 min", "now", "12 min late" */
export function duePhrase(startsAt: Stamp, now: Stamp): string {
  const diff = minutesBetween(now, startsAt);
  if (diff === 0) return 'now';
  if (diff > 0) return diff < 60 ? `in ${diff} min` : `in ${Math.floor(diff / 60)} hr${diff % 60 ? ` ${diff % 60} min` : ''}`;
  const late = -diff;
  return late < 60 ? `${late} min late` : `${Math.floor(late / 60)} hr${late % 60 ? ` ${late % 60} min` : ''} late`;
}

/*
 * The booking channel carries events from the separate booking app and entries from the demo
 * booking page, and an entry may be a visit request or a message. Nothing on the event says which,
 * so its one word ("booking event") names neither the place nor the kind; SYSTEM and UPLIFT AI use
 * the same word. Where it came from is told by its provenance and source label, and the summary
 * says what it is. Nothing is ever guessed from the source ID.
 */

export const CHANNEL_THING: Record<Channel, string> = {
  text: 'A text',
  photo: 'A photo',
  mail: 'A mail',
  dm: 'A DM',
  booking: 'A booking event',
};

export const CHANNEL_WORD: Record<Channel, string> = {
  text: 'Text',
  photo: 'Photo',
  mail: 'Mail',
  dm: 'DM',
  booking: 'Booking event',
};

/** What one arrival on each channel is called in a sentence, one and many: "two texts and one booking event". */
export const CHANNEL_NOUN: Record<Channel, [string, string]> = {
  text: ['text', 'texts'],
  photo: ['photo', 'photos'],
  mail: ['mail', 'mails'],
  dm: ['DM', 'DMs'],
  booking: ['booking event', 'booking events'],
};

/** "this photo", "this text", "this booking event" — what the composer is about. */
export function thisThing(event: IntakeEvent): string {
  return `this ${event.channel === 'dm' ? 'DM' : CHANNEL_WORD[event.channel].toLowerCase()}`;
}

/** "Text from Rae Okafor", "Booking event from Lou Brandt", for list rows and labels. */
export function eventLabel(event: IntakeEvent): string {
  return `${CHANNEL_WORD[event.channel]} from ${event.from.displayName}`;
}

/** "A booking event from Lou Brandt came in at 10:44.", "Rae Okafor sent a text at 10:38." */
export function eventHeading(event: IntakeEvent): string {
  const time = bareClock(event.provenance.observedAt);
  if (event.channel === 'booking') return `${CHANNEL_THING.booking} from ${event.from.displayName} came in at ${time}.`;
  return `${event.from.displayName} sent ${lowerFirst(CHANNEL_THING[event.channel])} at ${time}.`;
}

/**
 * What a surface alone in its own window says about something saved or sent there: it has a demo
 * studio of its own, so nothing reaches a desk. {thing} is "note", "request" or "message".
 */
export function keptOnThisPage(thing: string): string {
  return `Demo: this ${thing} is kept on this page only, until the page is reloaded or closed. On the handoff page, where every surface shares one studio, it arrives at the desk.`;
}

/** "not linked to a client record" — said of a sender no client record is linked to. Never "no match": nobody checked. */
export const NOT_LINKED = 'not linked to a client record';

const HANDLE_NOUN: Record<string, string> = {
  phone: 'phone',
  mail: 'mail address',
  instagram: 'Instagram account',
};

/** "Same phone as Tomás Vidal, not linked" — a possible match a person decides on. */
export function sameHandleLine(person: PersonRecord, handle: string): string {
  const own = person.handles.find((h) => sameHandle(h.value, handle));
  const noun = own && Object.hasOwn(HANDLE_NOUN, own.via) ? HANDLE_NOUN[own.via]! : 'contact';
  return `Same ${noun} as ${person.displayName}, not linked`;
}

/** "Rae Okafor, helix piercing, with Jun." */
export function visitLine(visit: AppointmentRecord): string {
  return `${visit.service}, with ${visit.withStaff}`;
}

export function lowerFirst(text: string): string {
  return text.length > 0 ? text[0]!.toLowerCase() + text.slice(1) : text;
}

export const ROLE_WORD: Record<Role, string> = {
  staff: 'Front desk',
  owner: 'Owner',
};

export const STATE_WORD: Record<ConnState, string> = {
  connected: 'Connected',
  stale: 'Stale',
  offline: 'Offline',
  unknown: 'Unknown',
};

export const DRAFT_WORD: Record<DraftStatus, string> = {
  draft: 'Draft',
  queued: 'In review',
  approved: 'Approved',
  returned: 'Returned',
  dismissed: 'Dismissed',
};

/** Line style says how settled a draft is. */
export const DRAFT_MARK: Record<DraftStatus, MarkKind> = {
  draft: 'dashed',
  queued: 'hollow',
  approved: 'solid',
  returned: 'half',
  dismissed: 'hollow',
};
