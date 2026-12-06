/**
 * BRAIN seam — studio records, rules, decisions and handoffs.
 *
 * The workspace and UPLIFT AI only ever talk to Brain through `BrainPort`. The sample
 * implementation in src/sample/ can be replaced by a live one without touching the interface.
 *
 * Rules the port must uphold whatever sits behind it:
 *  - every record keeps its identity, source and times (see Provenance)
 *  - records are deduplicated by source ID, never by name; nothing is merged silently
 *  - owner financial data lives in its own layer and is never returned to the general
 *    knowledge layer, to staff, or to UPLIFT AI
 */
import type { Stamp } from '../core/time.ts';
import type { Actor, DataMode, Provenance, Role } from '../core/types.ts';

export type BrainKind = 'person' | 'appointment' | 'rule' | 'decision' | 'handoff' | 'financial';

/** `general` is the shared knowledge layer. `owner-financial` is kept apart from it. */
export type BrainLayer = 'general' | 'owner-financial';

export type VisitStatus = 'expected' | 'arrived' | 'done';

interface BaseRecord {
  /** Stable Brain record ID. */
  id: string;
  layer: BrainLayer;
  title: string;
  body: string;
  /** IDs of related Brain records or Motherboard events. */
  links: string[];
  provenance: Provenance;
}

export interface Handle {
  /** e.g. "phone", "mail", "instagram" */
  via: string;
  value: string;
}

export interface PersonRecord extends BaseRecord {
  kind: 'person';
  displayName: string;
  handles: Handle[];
}

export interface AppointmentRecord extends BaseRecord {
  kind: 'appointment';
  /** Null when no client is attached yet (for example a walk-in hold). */
  personId: string | null;
  clientName: string;
  startsAt: Stamp;
  durationMin: number;
  service: string;
  withStaff: string;
  status: VisitStatus;
  checkedInAt: Stamp | null;
  checkedInBy: string | null;
}

export interface RuleRecord extends BaseRecord {
  kind: 'rule';
  /** Intake channels or topics the rule speaks to; used to find rules relevant to an item. */
  appliesTo: string[];
}

export interface DecisionRecord extends BaseRecord {
  kind: 'decision';
  decidedBy: string;
}

export interface HandoffRecord extends BaseRecord {
  kind: 'handoff';
  from: string;
  to: string;
}

export interface FinancialRecord extends BaseRecord {
  kind: 'financial';
  layer: 'owner-financial';
}

export type BrainRecord = PersonRecord | AppointmentRecord | RuleRecord | DecisionRecord | HandoffRecord | FinancialRecord;

/**
 * Who is asking and why.
 *  - `workspace`: a screen showing records to the signed-in role
 *  - `assistant`: UPLIFT AI gathering evidence — never receives the owner-financial layer
 *  - `owner-finance`: an owner screen that needs the financial layer (not built in this slice)
 *  - `booking-availability`: the customer booking page working out open times. It reads busy
 *    times only, through `busyTimes`; a `query` with this purpose returns no record at all
 */
export type BrainPurpose = 'workspace' | 'assistant' | 'owner-finance' | 'booking-availability';

/**
 * One stretch of an artist's booked time, and nothing else: no client name, contact, note,
 * service or visit ID. What the customer booking page needs to leave a time out.
 */
export interface BusyTime {
  withStaff: string;
  startsAt: Stamp;
  durationMin: number;
}

/** No role: nobody is signed in on the customer booking page. */
export interface BusyTimesQuery {
  purpose: 'booking-availability';
  /** Only this artist's busy times. */
  withStaff?: string;
}

export interface BusyTimesResult {
  busy: BusyTime[];
  checkedAt: Stamp;
  mode: DataMode;
}

export interface BrainQuery {
  role: Role;
  purpose: BrainPurpose;
  kinds?: BrainKind[];
  ids?: string[];
  /** Records that link to this Brain record ID or Motherboard event ID (or are that record). */
  linkedTo?: string;
  /** Appointments on this day, "YYYY-MM-DD". */
  day?: string;
  /** Rules that apply to this channel or topic. */
  appliesTo?: string;
  /**
   * Person records that hold this handle: the same phone number (digits compared, formatting
   * ignored), mail address or account name (case ignored). A possible match for a person to
   * check, nothing more: Brain never links an arrival to a person because of it.
   */
  handle?: string;
}

/** Two records that look like the same person but have different source IDs. Never merged. */
export interface PossibleDuplicate {
  recordIds: [string, string];
  reason: string;
}

export interface BrainResult {
  records: BrainRecord[];
  /** How many matching records were held back by permission (count only, no content). */
  withheld: number;
  possibleDuplicates: PossibleDuplicate[];
  checkedAt: Stamp;
  mode: DataMode;
}

export interface BrainStats {
  generalRecords: number;
  /** Count only. The content never leaves the owner-financial layer through this call. */
  ownerFinancialRecords: number;
  possibleDuplicates: number;
  checkedAt: Stamp;
  mode: DataMode;
}

export type IngestOutcome =
  | { outcome: 'added'; recordId: string }
  | { outcome: 'already-known'; recordId: string }
  | { outcome: 'possible-duplicate'; recordId: string; matches: string[] }
  /**
   * Nothing was stored: the record's provenance is incomplete, it is malformed, or its record ID
   * already names a record from another source. `recordId` is the incoming ID, when it has one.
   */
  | { outcome: 'refused'; recordId: string | null; reason: string };

export interface CheckInInput {
  appointmentId: string;
  by: Actor;
  at: Stamp;
}

export interface DecisionInput {
  title: string;
  body: string;
  by: Actor;
  at: Stamp;
  links: string[];
}

/** A decision that took a check-in back is titled "Not here yet: <client>, <time> visit". */
export const NOT_HERE_YET_TITLE = 'Not here yet';

export interface UndoCheckInInput {
  appointmentId: string;
  by: Actor;
  at: Stamp;
  /** Where the correction was made, in plain words, e.g. "Today in UPLIFT OS". */
  source: string;
}

/** A check-in taken back: the visit as it now stands, and the decision that says who, when and from where. */
export interface UndoCheckInResult {
  visit: AppointmentRecord;
  decision: DecisionRecord;
}

/**
 * How two handles compare for `BrainQuery.handle`: a phone number by its digits (so "(555) 0177"
 * and "555-0177" are the same phone), anything else without case, spaces or a leading "@".
 * A blank handle is the same as nothing, not as every other blank.
 */
export function sameHandle(a: string, b: string): boolean {
  const key = (value: string): string => {
    const text = value.normalize('NFKC').trim();
    const digits = text.replace(/\D/g, '');
    if (/^[+\d\s().-]+$/.test(text) && digits.length >= 4) return `tel:${digits}`;
    return text.toLowerCase().replace(/\s+/g, '').replace(/^@/, '');
  };
  const ka = key(a);
  return ka !== '' && ka === key(b);
}

export interface BrainPort {
  /** Records for a signed-in role. A query with purpose `booking-availability` gets none: every match is withheld. */
  query(query: BrainQuery): Promise<BrainResult>;
  /**
   * The visits booked in Brain as busy times (artist, start, length) for the customer booking
   * page, read only. Nothing else about a visit is returned. Any purpose other than
   * `booking-availability` gets an empty list (fails closed).
   */
  busyTimes(query: BusyTimesQuery): Promise<BusyTimesResult>;
  stats(role: Role): Promise<BrainStats>;
  /**
   * Add a record that arrived from a source. Same source ID → nothing new is stored, and the
   * checked time only ever moves forward. Same name with a different source ID → stored
   * separately and reported, never merged. Incomplete provenance, a malformed record or a
   * record ID already used by another source → `refused`, and nothing is stored.
   */
  ingest(record: BrainRecord): Promise<IngestOutcome>;
  /** Mark a visit as arrived. Local to Brain: it does not edit the booking system. */
  checkIn(input: CheckInInput): Promise<AppointmentRecord | null>;
  /**
   * Take back a check-in made by mistake ("not here yet"): the visit is expected again, and a
   * decision record keeps who took it back, when, from where, and which check-in it was. Local to
   * Brain: it does not edit the booking system. Null when the visit is not checked in.
   */
  undoCheckIn(input: UndoCheckInInput): Promise<UndoCheckInResult | null>;
  /** Write a decision (for example a Review outcome) with who, when and what it relates to. */
  recordDecision(input: DecisionInput): Promise<DecisionRecord>;
}
