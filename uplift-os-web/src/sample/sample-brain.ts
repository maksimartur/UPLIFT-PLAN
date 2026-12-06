/**
 * Sample Brain: an in-memory implementation of BrainPort over demo records.
 * Replace this file's factory with a live adapter; the port and its rules stay the same.
 */
import type { Stamp } from '../core/time.ts';
import { dayOf, formatClock, isStamp } from '../core/time.ts';
import type { Role } from '../core/types.ts';
import type {
  AppointmentRecord,
  BrainPort,
  BrainQuery,
  BrainRecord,
  BrainResult,
  BusyTime,
  BusyTimesQuery,
  BusyTimesResult,
  DecisionInput,
  DecisionRecord,
  IngestOutcome,
  PersonRecord,
  PossibleDuplicate,
  UndoCheckInResult,
} from '../seams/brain.ts';
import { NOT_HERE_YET_TITLE, sameHandle } from '../seams/brain.ts';

export interface SampleBrainOptions {
  records: BrainRecord[];
  now: () => Stamp;
}

function normaliseName(name: string): string {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Pairs of person records with the same name and different source IDs. */
export function findPossibleDuplicates(records: BrainRecord[]): PossibleDuplicate[] {
  const persons = records.filter((r): r is PersonRecord => r.kind === 'person');
  const pairs: PossibleDuplicate[] = [];
  for (let i = 0; i < persons.length; i++) {
    for (let j = i + 1; j < persons.length; j++) {
      const a = persons[i]!;
      const b = persons[j]!;
      if (a.provenance.sourceId === b.provenance.sourceId) continue;
      if (normaliseName(a.displayName) !== normaliseName(b.displayName)) continue;
      pairs.push({
        recordIds: [a.id, b.id],
        reason: `Same name, different sources: ${a.provenance.sourceLabel} (${a.provenance.sourceId}) and ${b.provenance.sourceLabel} (${b.provenance.sourceId}).`,
      });
    }
  }
  return pairs;
}

/**
 * The general knowledge layer holds general records only. A financial record is owner-financial
 * whatever layer its source wrote on it, and anything not plainly "general" is treated as closed.
 */
function isGeneral(record: BrainRecord): boolean {
  return record.kind !== 'financial' && record.layer === 'general';
}

function mayRead(record: BrainRecord, query: BrainQuery): boolean {
  // The customer booking page reads busy times only (busyTimes), never a record.
  if (query.purpose === 'booking-availability') return false;
  if (isGeneral(record)) return true;
  // The owner-financial layer is only opened for an owner screen that asks for it by purpose.
  return query.role === 'owner' && query.purpose === 'owner-finance';
}

/** True when the person holds the handle (see sameHandle). A possible match only; never a link. */
function holdsHandle(record: BrainRecord, handle: string): boolean {
  return record.kind === 'person' && record.handles.some((own) => sameHandle(own.value, handle));
}

/** A filter that is present always narrows: an empty string matches nothing, never everything. */
function matches(record: BrainRecord, query: BrainQuery): boolean {
  if (query.kinds !== undefined && !query.kinds.includes(record.kind)) return false;
  if (query.ids !== undefined && !query.ids.includes(record.id)) return false;
  if (query.linkedTo !== undefined && record.id !== query.linkedTo && !record.links.includes(query.linkedTo)) return false;
  if (query.day !== undefined) {
    if (record.kind !== 'appointment' || dayOf(record.startsAt) !== query.day) return false;
  }
  if (query.appliesTo !== undefined) {
    if (record.kind !== 'rule' || !record.appliesTo.includes(query.appliesTo)) return false;
  }
  if (query.handle !== undefined && !holdsHandle(record, query.handle)) return false;
  return true;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/* ---------- what Brain will take in ---------- */

const KINDS: ReadonlySet<string> = new Set(['person', 'appointment', 'rule', 'decision', 'handoff', 'financial']);
const VISIT_STATUSES: ReadonlySet<string> = new Set(['expected', 'arrived', 'done']);

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * Why a record cannot be taken in, or null when it can. Types do not bind a live adapter, so
 * every field Brain relies on — above all the provenance — is checked at the door.
 */
function refusalReason(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return 'not a record';
  const r = value as Record<string, unknown>;
  if (!isText(r.id)) return 'record ID missing';
  if (typeof r.kind !== 'string' || !KINDS.has(r.kind)) return `unknown kind ${JSON.stringify(r.kind)}`;
  if (r.layer !== 'general' && r.layer !== 'owner-financial') return `unknown layer ${JSON.stringify(r.layer)}`;
  if (typeof r.title !== 'string' || typeof r.body !== 'string') return 'title or body missing';
  if (!isTextList(r.links)) return 'links are not a list of IDs';

  const p = r.provenance as Record<string, unknown> | null | undefined;
  if (typeof p !== 'object' || p === null) return 'provenance missing';
  if (!isText(p.sourceId)) return 'source ID missing';
  if (!isText(p.sourceLabel)) return 'source label missing';
  if (!isStamp(p.observedAt)) return `observed time is not a timestamp: ${JSON.stringify(p.observedAt)}`;
  if (!isStamp(p.checkedAt)) return `checked time is not a timestamp: ${JSON.stringify(p.checkedAt)}`;
  if (!isText(p.recordedBy)) return 'recorder missing';
  if (p.mode !== 'demo' && p.mode !== 'live') return `demo/live mark is ${JSON.stringify(p.mode)}`;

  switch (r.kind) {
    case 'person':
      if (!isText(r.displayName)) return 'person has no name';
      if (!Array.isArray(r.handles) || !r.handles.every((h) => typeof h === 'object' && h !== null && typeof h.via === 'string' && typeof h.value === 'string')) {
        return 'person handles are malformed';
      }
      return null;
    case 'appointment':
      if (!isStamp(r.startsAt)) return `visit start is not a timestamp: ${JSON.stringify(r.startsAt)}`;
      if (typeof r.durationMin !== 'number' || !Number.isFinite(r.durationMin) || r.durationMin <= 0) return 'visit length is not a number of minutes';
      if (typeof r.clientName !== 'string' || typeof r.service !== 'string' || typeof r.withStaff !== 'string') return 'visit details missing';
      if (r.personId !== null && typeof r.personId !== 'string') return 'visit client is malformed';
      if (typeof r.status !== 'string' || !VISIT_STATUSES.has(r.status)) return `unknown visit status ${JSON.stringify(r.status)}`;
      if (r.checkedInAt !== null && !isStamp(r.checkedInAt)) return `check-in time is not a timestamp: ${JSON.stringify(r.checkedInAt)}`;
      if (r.checkedInBy !== null && typeof r.checkedInBy !== 'string') return 'check-in person is malformed';
      return null;
    case 'rule':
      return isTextList(r.appliesTo) ? null : 'rule topics are not a list';
    case 'decision':
      return typeof r.decidedBy === 'string' ? null : 'decision has no decider';
    case 'handoff':
      return typeof r.from === 'string' && typeof r.to === 'string' ? null : 'handoff has no from or to';
    default:
      return null;
  }
}

export function createSampleBrain(options: SampleBrainOptions): BrainPort {
  // Seed through the same dedupe path as later arrivals.
  const records: BrainRecord[] = [];
  let localId = 0;

  function ingestSync(incoming: BrainRecord): IngestOutcome {
    const reason = refusalReason(incoming);
    if (reason !== null) {
      const id = typeof incoming === 'object' && incoming !== null && isText((incoming as { id?: unknown }).id) ? incoming.id : null;
      return { outcome: 'refused', recordId: id, reason };
    }
    // Brain's own copy: what the caller does with its object afterwards changes nothing here.
    const record = clone(incoming);
    // A financial record lives in the owner-financial layer, whatever its source labelled it.
    if (record.kind === 'financial') record.layer = 'owner-financial';

    const known = records.find((r) => r.provenance.sourceId === record.provenance.sourceId);
    if (known) {
      // "checkedAt" is when UPLIFT last confirmed the record: a late, older copy never moves it back.
      if (record.provenance.checkedAt > known.provenance.checkedAt) known.provenance.checkedAt = record.provenance.checkedAt;
      return { outcome: 'already-known', recordId: known.id };
    }
    const sameId = records.find((r) => r.id === record.id);
    if (sameId) {
      // One record ID names one record. Another source reusing it is refused, never merged in.
      return {
        outcome: 'refused',
        recordId: record.id,
        reason: `record ID ${record.id} already names a record from ${sameId.provenance.sourceLabel} (${sameId.provenance.sourceId})`,
      };
    }
    records.push(record);
    if (record.kind === 'person') {
      const matchesByName = records.filter(
        (r): r is PersonRecord =>
          r.kind === 'person' && r.id !== record.id && normaliseName(r.displayName) === normaliseName(record.displayName),
      );
      if (matchesByName.length > 0) {
        return { outcome: 'possible-duplicate', recordId: record.id, matches: matchesByName.map((r) => r.id) };
      }
    }
    return { outcome: 'added', recordId: record.id };
  }

  for (const record of options.records) ingestSync(record);

  /** A local decision ID that no record Brain holds uses as its ID or its source ID. */
  function nextDecisionId(): string {
    const taken = new Set(records.flatMap((r) => [r.id, r.provenance.sourceId]));
    let id: string;
    do {
      localId += 1;
      id = `dec_local_${localId}`;
    } while (taken.has(id));
    return id;
  }

  /** A decision with who, when, what it relates to, and where in UPLIFT OS it was made. */
  function writeDecision(input: DecisionInput, sourceLabel: string): DecisionRecord {
    const id = nextDecisionId();
    const record: DecisionRecord = {
      id,
      kind: 'decision',
      layer: 'general',
      title: input.title,
      body: input.body,
      decidedBy: input.by.name,
      links: input.links.slice(),
      provenance: {
        sourceId: id,
        sourceLabel,
        observedAt: input.at,
        checkedAt: input.at,
        recordedBy: input.by.name,
        mode: 'demo',
      },
    };
    records.push(record);
    return clone(record);
  }

  return {
    async query(query: BrainQuery): Promise<BrainResult> {
      const matching = records.filter((r) => matches(r, query));
      const permitted = matching.filter((r) => mayRead(r, query));
      const visible = clone(permitted);
      visible.sort((a, b) => {
        if (a.kind === 'appointment' && b.kind === 'appointment') return a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0;
        return 0;
      });
      // Duplicates are reported for any person in the result, looking across all permitted people.
      const allPeople = records.filter((r) => r.kind === 'person' && mayRead(r, query));
      const ids = new Set(visible.map((r) => r.id));
      const possibleDuplicates = findPossibleDuplicates(allPeople).filter((pair) => pair.recordIds.some((id) => ids.has(id)));
      return {
        records: visible,
        withheld: matching.length - permitted.length,
        possibleDuplicates,
        checkedAt: options.now(),
        mode: 'demo',
      };
    },

    async busyTimes(query: BusyTimesQuery): Promise<BusyTimesResult> {
      // Types do not bind a caller: anything but the booking page's own purpose gets nothing.
      const asked = (typeof query === 'object' && query !== null ? query : {}) as Partial<BusyTimesQuery>;
      const busy: BusyTime[] =
        asked.purpose !== 'booking-availability'
          ? []
          : records
              .filter((r): r is AppointmentRecord => r.kind === 'appointment' && isGeneral(r))
              .filter((r) => asked.withStaff === undefined || r.withStaff === asked.withStaff)
              // Three fields, copied one by one: no name, contact, note, service or visit ID can ride along.
              .map((r) => ({ withStaff: r.withStaff, startsAt: r.startsAt, durationMin: r.durationMin }))
              .sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : a.withStaff < b.withStaff ? -1 : a.withStaff > b.withStaff ? 1 : 0));
      return { busy, checkedAt: options.now(), mode: 'demo' };
    },

    async stats(_role: Role) {
      return {
        generalRecords: records.filter(isGeneral).length,
        ownerFinancialRecords: records.filter((r) => !isGeneral(r)).length,
        possibleDuplicates: findPossibleDuplicates(records).length,
        checkedAt: options.now(),
        mode: 'demo' as const,
      };
    },

    async ingest(record: BrainRecord): Promise<IngestOutcome> {
      return ingestSync(record);
    },

    async checkIn(input): Promise<AppointmentRecord | null> {
      const record = records.find((r): r is AppointmentRecord => r.kind === 'appointment' && r.id === input.appointmentId);
      if (!record) return null;
      if (record.status === 'expected') {
        record.status = 'arrived';
        record.checkedInAt = input.at;
        record.checkedInBy = input.by.name;
      }
      return clone(record);
    },

    async undoCheckIn(input): Promise<UndoCheckInResult | null> {
      const record = records.find((r): r is AppointmentRecord => r.kind === 'appointment' && r.id === input.appointmentId);
      if (!record || record.status !== 'arrived') return null;
      // Every decision names where it was made; a blank place is never stored as its source.
      const source = isText(input.source) ? input.source.trim() : 'UPLIFT OS';
      // "the 10:44 AM check-in made by Dana, front desk"
      const which = `the ${record.checkedInAt ? `${formatClock(record.checkedInAt)} ` : ''}check-in${record.checkedInBy ? ` made by ${record.checkedInBy}` : ''}`;
      record.status = 'expected';
      record.checkedInAt = null;
      record.checkedInBy = null;
      const decision = writeDecision(
        {
          title: `${NOT_HERE_YET_TITLE}: ${record.clientName}, ${formatClock(record.startsAt)} visit`,
          body:
            `${input.by.name} took back ${which}. Taken back from ${source}. ` +
            `${record.clientName} is expected again. Kept in UPLIFT OS only. The booking app was not changed.`,
          by: input.by,
          at: input.at,
          links: record.personId ? [record.id, record.personId] : [record.id],
        },
        source,
      );
      return { visit: clone(record), decision };
    },

    async recordDecision(input): Promise<DecisionRecord> {
      return writeDecision(input, 'Review in UPLIFT OS');
    },
  };
}
