/**
 * What UPLIFT AI says is missing while a connection is not current (stale, offline or unknown).
 *
 * The state and the last check come from Motherboard (a ConnectionNotice, safe for every role);
 * how a connection is named in a sentence comes from the demo words in data.ts. A brief that
 * leans on a channel nobody has checked lately says so, instead of reading as complete.
 *
 * Used by the sample provider for its briefs, and by data.ts for the seeded proposals, so a
 * proposal waiting in Review lists the same line the provider would have given.
 */
import type { Stamp } from '../core/time.ts';
import { formatClock, formatShortDay, sameDay } from '../core/time.ts';
import type { ConnState } from '../core/types.ts';
import type { DraftKind } from '../seams/ai.ts';

/** How a connection is named in a brief, and where staff look instead while it is not current. */
export interface ConnectionWords {
  /** As the subject of a sentence: "Instagram DMs", "Studio mail", "The studio line". */
  name: string;
  /** "Instagram DMs were" rather than "was". */
  plural: boolean;
  /** What comes through it, mid-sentence: "DMs", "mail", "texts and photos". */
  things: string;
  /** Where to look instead: "the Instagram app", "the studio phone". */
  lookIn: string;
}

/** What a notice and a connection both say about where a connection stands. */
export interface ConnectionStanding {
  connectionId: string;
  label: string;
  state: ConnState;
  lastCheckAt: Stamp | null;
}

/** Words for a connection the table does not name: plain, and right whatever the label is. */
export function wordsFor(table: Record<string, ConnectionWords> | undefined, standing: ConnectionStanding): ConnectionWords {
  const own = table && Object.hasOwn(table, standing.connectionId) ? table[standing.connectionId] : undefined;
  return own ?? { name: `The ${standing.label} connection`, plural: false, things: 'messages', lookIn: 'the channel itself' };
}

function capitalFirst(text: string): string {
  return text.length > 0 ? text[0]!.toUpperCase() + text.slice(1) : text;
}

/** "at 9:58 AM" on the clock's day; "on Dec 4 at 6:12 PM" before it. */
function atTime(stamp: Stamp, now: Stamp): string {
  return sameDay(stamp, now) ? `at ${formatClock(stamp)}` : `on ${formatShortDay(stamp)} at ${formatClock(stamp)}`;
}

/** "since 9:55 AM", "since Dec 4 at 6:12 PM" */
function sinceTime(stamp: Stamp, now: Stamp): string {
  return sameDay(stamp, now) ? `since ${formatClock(stamp)}` : `since ${formatShortDay(stamp)} at ${formatClock(stamp)}`;
}

/** What happened to the connection, as the first sentence of a line. Null while it is current. */
function whatHappened(words: ConnectionWords, standing: ConnectionStanding, now: Stamp): string | null {
  const v = (one: string, many: string): string => (words.plural ? many : one);
  switch (standing.state) {
    case 'connected':
      return null;
    case 'stale':
      return standing.lastCheckAt ? `${words.name} ${v('was', 'were')} last checked ${atTime(standing.lastCheckAt, now)}.` : `${words.name} ${v('is', 'are')} not up to date.`;
    case 'offline':
      return standing.lastCheckAt ? `${words.name} ${v('has', 'have')} been offline ${sinceTime(standing.lastCheckAt, now)}.` : `${words.name} ${v('is', 'are')} offline.`;
    case 'unknown':
      return `${words.name} ${v('is', 'are')} not confirmed.`;
  }
}

/** The step a person takes before acting on the brief, by what was drafted. */
function beforeWhat(kind: DraftKind | null): string {
  if (kind === 'reply') return 'before this reply goes out';
  if (kind === 'handoff') return 'before this handoff is given';
  if (kind === 'note') return 'before this note is kept';
  return 'before telling anyone there is nothing new';
}

/**
 * For the brief of one arrival, and the draft made from it, when the channel it came by is not
 * current: "Instagram DMs were last checked at 9:58 AM. Newer DMs from @lowtide.ink may be
 * missing. Check the Instagram app before this reply goes out." Null while the channel is current.
 */
export function itemGapLine(words: ConnectionWords, standing: ConnectionStanding, sender: string, kind: DraftKind | null, now: Stamp): string | null {
  const happened = whatHappened(words, standing, now);
  if (!happened) return null;
  const from = sender.trim() ? ` from ${sender.trim()}` : '';
  const which =
    standing.state === 'offline' && standing.lastCheckAt
      ? `${capitalFirst(words.things)}${from} sent after that may be missing.`
      : standing.state === 'unknown'
        ? `${capitalFirst(words.things)}${from} may be missing.`
        : `Newer ${words.things}${from} may be missing.`;
  return `${happened} ${which} Check ${words.lookIn} ${beforeWhat(kind)}.`;
}

/**
 * For the brief of the day or of a visit, one line per connection that is not current: "The
 * studio line is not confirmed. Texts and photos sent to it may be missing. Check the studio
 * phone before telling anyone there is nothing new." Null while the connection is current.
 */
export function dayGapLine(words: ConnectionWords, standing: ConnectionStanding, now: Stamp): string | null {
  const happened = whatHappened(words, standing, now);
  if (!happened) return null;
  const which =
    standing.state === 'offline' && standing.lastCheckAt
      ? `${capitalFirst(words.things)} sent after that may be missing.`
      : standing.state === 'unknown'
        ? `${capitalFirst(words.things)} sent to ${words.plural ? 'them' : 'it'} may be missing.`
        : `Newer ${words.things} may be missing.`;
  return `${happened} ${which} Check ${words.lookIn} ${beforeWhat(null)}.`;
}
