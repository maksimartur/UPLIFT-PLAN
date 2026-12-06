/**
 * Sample UPLIFT AI provider. It does not call a model: it assembles a brief from what the
 * Brain and Motherboard ports return for the `assistant` purpose, plus a small script of
 * what is known to be missing for each sample item. A visit request or message from the booking
 * page, which no script can name, is briefed from what it says itself and the studio rules and
 * decisions for the service asked for or written about, with a reply draft.
 * Every fact it states carries evidence.
 * A draft is only offered when everything it rests on (client, visit still expected, the studio
 * rule or decision it states) was found; when Brain or Motherboard cannot be read, the answer
 * says so instead of throwing.
 * Before each brief it reads Motherboard's notices: while a connection is stale, offline or
 * unknown, the brief says what may be missing because of it, so it never reads as complete.
 */
import type { Stamp } from '../core/time.ts';
import { formatClock, formatDay, formatShortDay, sameDay, weekdayOf } from '../core/time.ts';
import type { EvidenceRef, Role } from '../core/types.ts';
import type { AppointmentRecord, BrainPort, BrainQuery, BrainRecord, BrainResult, DecisionRecord, PersonRecord } from '../seams/brain.ts';
import { NOT_HERE_YET_TITLE, sameHandle } from '../seams/brain.ts';
import { BOOKING_PAGE_ROUTE } from '../seams/booking.ts';
import type { ConnectionNotice, EventQuery, EventResult, IntakeEvent, MotherboardPort } from '../seams/motherboard.ts';
import { BRIEF_ASK, CHECK_IN_KIND, CHECK_IN_SOURCE, checkInRefId } from '../seams/ai.ts';
import type { AiAnswer, AiPort, AiRequest, AiResult, Fact, ProviderState, ProviderStatus, Suggestion } from '../seams/ai.ts';
import type { BriefScript, ServiceScript } from './data.ts';
import type { ConnectionWords } from './connection-gaps.ts';
import { dayGapLine, itemGapLine, wordsFor } from './connection-gaps.ts';

export interface SampleAiOptions {
  brain: BrainPort;
  motherboard: MotherboardPort;
  now: () => Stamp;
  status: () => ProviderStatus;
  /** How long the provider takes to answer, so the pending state can be seen. */
  delayMs: () => number;
  scripts: Record<string, BriefScript>;
  /** The studio rules and decisions for a visit request for, or a message about, a booking-page service, by service name. None when left out. */
  serviceScripts?: Record<string, ServiceScript>;
  /** How each connection is named while it is not current, by connection ID. Plain generic words when left out. */
  connectionWords?: Record<string, ConnectionWords>;
}

/**
 * This provider only ever writes the brief. When someone typed a question instead of asking for
 * the brief, the answer says so in one fixed line rather than guessing at the question's words.
 */
function typedQuestionLine(scope: string): string {
  return `The scripted demo provider does not answer typed questions. This is the brief of ${scope}, not an answer to your question.`;
}

/** The same words as the desk's (src/ui/words.ts CHANNEL_THING): the booking channel is "a booking event". */
const CHANNEL_NOUN: Record<string, string> = {
  text: 'A text message',
  photo: 'A photo',
  mail: 'A mail',
  dm: 'A direct message',
  booking: 'A booking event',
};

/** Look-ups by item ID must never land on Object.prototype ("constructor", "__proto__", ...). */
function own<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

function channelNoun(channel: string): string {
  return own(CHANNEL_NOUN, channel) ?? 'An item';
}

/** Thrown inside a brief when Brain or Motherboard itself fails to answer. */
interface SourceDown {
  sourceDown: 'brain' | 'motherboard';
  cause: unknown;
}

function isSourceDown(error: unknown): error is SourceDown {
  return typeof error === 'object' && error !== null && 'sourceDown' in error;
}

async function guarded<T>(source: SourceDown['sourceDown'], read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (cause) {
    throw { sourceDown: source, cause } satisfies SourceDown;
  }
}

const DUPLICATE_LINE = 'There is more than one record with this name and they have not been merged. A person has to decide whether they are the same client.';

/** Said of every visit request from the booking page: a request is not a booking, and this build books nothing. */
export const REQUEST_NOT_BOOKED = 'Confirming books it in the booking app. UPLIFT OS does not book.';

/** Said when a studio rule or decision for the service asked for could not be read. */
export const SERVICE_RULE_UNREAD = 'A studio rule or decision for this service could not be read, so no draft is offered.';

/**
 * Said of a message from the booking page that is about nothing the studio has decided: this
 * provider does not read what a customer writes, so it has no answer to offer. It says nothing
 * about what Brain holds.
 */
export const MESSAGE_NOT_ANSWERED = 'The demo provider does not read what a customer writes, so it offers no answer. Someone at the studio has to answer it.';

/**
 * Said of a message from the booking page about a service with a studio decision: the draft answers
 * with that decision, from what the message is about, not from its words, which may ask more.
 */
export const MESSAGE_SUBJECT_ONLY = 'The demo provider does not read what a customer writes, so the draft answers only what the message is about. Check that it asks nothing more.';

/** A visit request or a message sent from the customer booking page, which comes by its own route. */
function fromBookingPage(event: IntakeEvent): boolean {
  return event.channel === 'booking' && event.connectionId === BOOKING_PAGE_ROUTE;
}

/** "Lena" from "Lena Cruz"; the whole name when it is one word. */
function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name.trim();
}

/** How a reply would reach the person, from the contact they gave. Nothing is sent by this build. */
function replyWay(handle: string): string {
  const text = handle.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return 'by mail';
  if (/^[+\d\s().-]+$/.test(text) && text.replace(/\D/g, '').length >= 4) return 'by text';
  return 'at the contact given';
}

const HANDLE_NOUN: Record<string, string> = { phone: 'phone', mail: 'mail address', instagram: 'Instagram account' };

/** "phone", "mail address": what a client record holds that matches the handle. */
function handleNoun(person: PersonRecord, handle: string): string {
  const own = person.handles.find((h) => sameHandle(h.value, handle));
  return own && Object.hasOwn(HANDLE_NOUN, own.via) ? HANDLE_NOUN[own.via]! : 'contact';
}

function withArticle(phrase: string): string {
  return `${/^[aeiou]/i.test(phrase) ? 'an' : 'a'} ${phrase}`;
}

export function evidenceFromRecord(record: BrainRecord): EvidenceRef {
  const label =
    record.kind === 'appointment'
      ? `${record.clientName}, ${formatClock(record.startsAt)}, ${record.service}`
      : record.kind === 'person'
        ? `Client record: ${record.displayName}`
        : record.title;
  return {
    id: record.id,
    from: 'brain',
    kind: record.kind,
    label,
    sourceId: record.provenance.sourceId,
    sourceLabel: record.provenance.sourceLabel,
    observedAt: record.provenance.observedAt,
    checkedAt: record.provenance.checkedAt,
    mode: record.provenance.mode,
  };
}

export function evidenceFromEvent(event: IntakeEvent): EvidenceRef {
  return {
    id: event.id,
    from: 'motherboard',
    kind: event.channel,
    label: `${channelNoun(event.channel)} from ${event.from.displayName}`,
    sourceId: event.provenance.sourceId,
    sourceLabel: event.provenance.sourceLabel,
    observedAt: event.provenance.observedAt,
    checkedAt: event.provenance.checkedAt,
    mode: event.provenance.mode,
  };
}

function wait(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function lowerFirst(text: string): string {
  return text.length > 0 ? text[0]!.toLowerCase() + text.slice(1) : text;
}

/** Lower-case the first letter of a common phrase, but never of a name the records hold. */
function lowerFirstUnlessName(text: string, names: Array<string | null | undefined>): string {
  return names.some((name) => name && text.startsWith(name)) ? text : lowerFirst(text);
}

/** "today" only when the visit really is on the clock's day; otherwise the day itself. */
function onDay(startsAt: Stamp, now: Stamp): string {
  return sameDay(startsAt, now) ? 'today' : `on ${formatDay(startsAt)}`;
}

function bookedText(visit: AppointmentRecord, now: Stamp): string {
  const service = lowerFirstUnlessName(visit.service, [visit.clientName, visit.withStaff]);
  return `${visit.clientName} is booked at ${formatClock(visit.startsAt)} ${onDay(visit.startsAt, now)} with ${visit.withStaff}: ${service}.`;
}

/**
 * The check-in as evidence. It was made in UPLIFT OS and is kept on the visit record in Brain; the
 * booking app, where the visit record comes from, was not changed, so it is not the source.
 */
export function checkInEvidence(visit: AppointmentRecord): EvidenceRef | null {
  if (!visit.checkedInAt) return null;
  const id = checkInRefId(visit.id);
  return {
    id,
    from: 'brain',
    kind: CHECK_IN_KIND,
    label: `Check-in: ${visit.clientName}, ${formatClock(visit.checkedInAt)}${visit.checkedInBy ? ` by ${visit.checkedInBy}` : ''}`,
    sourceId: id,
    sourceLabel: CHECK_IN_SOURCE,
    observedAt: visit.checkedInAt,
    checkedAt: visit.checkedInAt,
    mode: visit.provenance.mode,
  };
}

/** What the visit record says about arrival — never contradicting its status or check-in time. */
function arrivalText(visit: AppointmentRecord): string | null {
  const checkedIn = visit.checkedInAt ? `checked in at ${formatClock(visit.checkedInAt)} by ${visit.checkedInBy ?? 'the front desk'}` : null;
  if (visit.status === 'done') return checkedIn ? `${visit.clientName} ${checkedIn}. The visit is marked done.` : 'The visit is marked done.';
  if (visit.status === 'arrived') return checkedIn ? `${visit.clientName} ${checkedIn}.` : `${visit.clientName} has checked in. The record does not say when or by whom.`;
  return checkedIn ? `${visit.clientName} ${checkedIn}.` : null;
}

export function createSampleAi(options: SampleAiOptions): AiPort {
  let counter = 0;

  function providerState(): ProviderState {
    const status = options.status();
    return {
      id: 'demo-scripted',
      // The answer line already carries the Demo tag, so the label does not repeat the word.
      label: 'Scripted provider',
      status,
      checkedAt: options.now(),
      integration: 'DEMO',
      note: 'No model is called. Answers are assembled on this device from the sample Brain and Motherboard records.',
    };
  }

  /** Collects evidence so each ref appears once. */
  function collector() {
    const refs = new Map<string, EvidenceRef>();
    return {
      add(ref: EvidenceRef): string {
        if (!refs.has(ref.id)) refs.set(ref.id, ref);
        return ref.id;
      },
      list(): EvidenceRef[] {
        return Array.from(refs.values());
      },
    };
  }

  function query(q: BrainQuery): Promise<BrainResult> {
    return guarded('brain', () => options.brain.query(q));
  }

  function listEvents(q: EventQuery): Promise<EventResult> {
    return guarded('motherboard', () => options.motherboard.listEvents(q));
  }

  /** Connections that are stale, offline or unknown and affect the work. Safe for every role. */
  function listNotices(role: Role): Promise<ConnectionNotice[]> {
    return guarded('motherboard', () => options.motherboard.listNotices(role));
  }

  function words(notice: ConnectionNotice): ConnectionWords {
    return wordsFor(options.connectionWords, notice);
  }

  /** One line per connection that is not current, for the brief of the day or of a visit. */
  function dayGaps(notices: ConnectionNotice[]): string[] {
    const lines: string[] = [];
    for (const notice of notices) {
      const line = dayGapLine(words(notice), notice, options.now());
      if (line && !lines.includes(line)) lines.push(line);
    }
    return lines;
  }

  async function readRecords(role: Role, ids: string[]): Promise<{ records: BrainRecord[]; duplicateReasons: string[] }> {
    if (ids.length === 0) return { records: [], duplicateReasons: [] };
    // Purpose `assistant`: Brain never hands the owner-financial layer to this provider.
    const result = await query({ role, purpose: 'assistant', ids });
    return { records: result.records, duplicateReasons: result.possibleDuplicates.map((d) => d.reason) };
  }

  /** States the studio rules and decisions named. Returns false when any of them could not be found. */
  async function statedRules(role: Role, ruleIds: string[], facts: Fact[], evidence: ReturnType<typeof collector>): Promise<boolean> {
    if (ruleIds.length === 0) return true;
    const { records } = await readRecords(role, ruleIds);
    const found = records.filter((r) => (r.kind === 'rule' || r.kind === 'decision') && ruleIds.includes(r.id));
    for (const record of found) {
      const prefix = record.kind === 'decision' ? 'Studio decision' : 'Studio rule';
      facts.push({ text: `${prefix}: ${record.body}`, evidenceIds: [evidence.add(evidenceFromRecord(record))] });
    }
    return ruleIds.every((id) => found.some((r) => r.id === id));
  }

  /** States the studio rules and decisions the script names. Returns false when any of them could not be found. */
  function scriptedRules(role: Role, script: BriefScript | undefined, facts: Fact[], evidence: ReturnType<typeof collector>): Promise<boolean> {
    return statedRules(role, script?.ruleIds ?? [], facts, evidence);
  }

  /** The latest decision that took a check-in back for this visit ("Not here yet"), if any. */
  async function lastTakenBack(role: Role, visitId: string): Promise<DecisionRecord | null> {
    const found = await query({ role, purpose: 'assistant', linkedTo: visitId, kinds: ['decision'] });
    let latest: DecisionRecord | null = null;
    // Brain lists records in the order it took them in, so of two in the same minute the later one wins.
    for (const record of found.records) {
      if (record.kind !== 'decision' || !record.title.startsWith(`${NOT_HERE_YET_TITLE}:`)) continue;
      if (latest === null || record.provenance.observedAt >= latest.provenance.observedAt) latest = record;
    }
    return latest;
  }

  /**
   * Arrival, cited where it was decided: a check-in to the check-in made in UPLIFT OS, a check-in
   * taken back to the "Not here yet" decision. The visit record (from the booking app) is cited
   * only for what it says itself. Null when nothing happened and `waitingSaysNothing` is set.
   */
  async function arrivalFact(role: Role, visit: AppointmentRecord, visitRef: string, evidence: ReturnType<typeof collector>, waitingSaysNothing: boolean): Promise<Fact | null> {
    const text = arrivalText(visit);
    const checkIn = checkInEvidence(visit);
    if (text) {
      const ids = checkIn ? [evidence.add(checkIn)] : [];
      // "Marked done", or a check-in the record holds without a time: that is the record's own word.
      if (!checkIn || visit.status === 'done') ids.push(visitRef);
      return { text, evidenceIds: ids };
    }
    const taken = await lastTakenBack(role, visit.id);
    if (taken) {
      return {
        text: `Not checked in. A check-in was taken back at ${formatClock(taken.provenance.observedAt)} by ${taken.decidedBy} (decision in UPLIFT OS).`,
        evidenceIds: [evidence.add(evidenceFromRecord(taken))],
      };
    }
    return waitingSaysNothing ? null : { text: 'Not checked in yet.', evidenceIds: [visitRef] };
  }

  /** The draft is only offered when everything it rests on was found, and said so when it was not. */
  function offer(script: BriefScript | undefined, have: { person: boolean; appointment: boolean; rules: boolean; visitStillExpected: boolean }, missing: string[]): Suggestion | null {
    if (!have.rules) {
      missing.push(
        script?.suggestion
          ? 'A studio rule or decision this draft rests on could not be found, so no draft is offered.'
          : 'A studio rule or decision that applies here could not be found.',
      );
      return null;
    }
    const suggestion = buildSuggestion(script, have);
    // A draft written for a visit that is still expected no longer fits once the client has arrived.
    if (suggestion && script?.suggestion?.needs.includes('appointment') && !have.visitStillExpected) return null;
    return suggestion;
  }

  function buildSuggestion(script: BriefScript | undefined, have: { person: boolean; appointment: boolean }): Suggestion | null {
    const s = script?.suggestion;
    if (!s) return null;
    if (s.needs.includes('person') && !have.person) return null;
    if (s.needs.includes('appointment') && !have.appointment) return null;
    return { kind: s.kind, title: s.title, nextStep: s.nextStep, text: s.text, audience: s.audience, status: 'draft' };
  }

  async function briefEvent(role: Role, event: IntakeEvent, ask: string): Promise<AiAnswer> {
    const evidence = collector();
    const facts: Fact[] = [];
    const missing: string[] = [];
    const script = own(options.scripts, event.id);
    const eventRef = evidence.add(evidenceFromEvent(event));
    // Read first: whether the channel this came by is current decides what the brief can claim.
    const channel = (await listNotices(role)).find((n) => n.connectionId === event.connectionId) ?? null;
    /** While the channel is not current, the brief and its draft say newer messages may be missing. */
    const done = (suggestion: Suggestion | null): AiAnswer => {
      if (channel) {
        const line = itemGapLine(words(channel), channel, event.from.displayName, suggestion?.kind ?? null, options.now());
        if (line && !missing.includes(line)) missing.push(line);
      }
      return finish(event.id, ask, facts, missing, suggestion, evidence.list());
    };

    facts.push({
      text: `${channelNoun(event.channel)} arrived at ${formatClock(event.provenance.observedAt)} from ${event.from.handle}. Channel: ${event.provenance.sourceLabel}.`,
      evidenceIds: [eventRef],
    });
    if (event.summary) {
      facts.push({ text: `It says: “${event.summary}”`, evidenceIds: [eventRef] });
    }

    let person: PersonRecord | null = null;
    /** Client records holding the sender's handle, when nobody linked the event to one. */
    const holders: PersonRecord[] = [];
    if (event.from.personId) {
      const found = await readRecords(role, [event.from.personId]);
      person = (found.records.find((r) => r.kind === 'person') as PersonRecord | undefined) ?? null;
      if (person) {
        facts.push({ text: `${event.from.handle} is on the client record for ${person.displayName}.`, evidenceIds: [evidence.add(evidenceFromRecord(person))] });
      }
      for (const reason of found.duplicateReasons) missing.push(`${DUPLICATE_LINE} ${reason}`);
    }
    if (!person) {
      // Nobody linked it. Say that, and name any client record holding the same handle as a
      // possible match for a person to decide on — never as the client.
      missing.push(`${event.from.handle} is not linked to a client record.`);
      const found = event.from.handle.trim() === '' ? [] : (await query({ role, purpose: 'assistant', kinds: ['person'], handle: event.from.handle })).records;
      for (const record of found) {
        if (record.kind !== 'person') continue;
        holders.push(record);
        facts.push({
          text: `The client record for ${record.displayName} also has ${event.from.handle}. It is not linked to this; a person has to decide whether they are the same client.`,
          evidenceIds: [evidence.add(evidenceFromRecord(record))],
        });
      }
    }

    const linked = await readRecords(role, event.linkedRecordIds);
    const appointment = (linked.records.find((r) => r.kind === 'appointment') as AppointmentRecord | undefined) ?? null;
    if (appointment) {
      const visitRef = evidence.add(evidenceFromRecord(appointment));
      facts.push({ text: bookedText(appointment, options.now()), evidenceIds: [visitRef] });
      // The link to the visit is already made; say who made it, so nobody is told to make it again.
      facts.push({ text: `${event.provenance.recordedBy} linked it to the ${formatClock(appointment.startsAt)} visit.`, evidenceIds: [eventRef, visitRef] });
      const arrival = await arrivalFact(role, appointment, visitRef, evidence, true);
      if (arrival) facts.push(arrival);
    } else {
      missing.push('No appointment is linked to this.');
    }

    // A visit request or message from the booking page gets new IDs as it is sent, so no script
    // can name it: it is briefed from what it says itself.
    if (!script && fromBookingPage(event)) {
      return done(await bookingPageBrief(role, event, eventRef, person, holders, facts, missing, evidence));
    }

    const rules = await scriptedRules(role, script, facts, evidence);
    // Scripted gaps only make sense once the client is known; otherwise the gaps above say it all.
    if (script && (person || script.suggestion === null || script.suggestion.needs.length === 0)) {
      for (const line of script.missing) if (!missing.includes(line)) missing.push(line);
    }

    const suggestion = offer(
      script,
      { person: person !== null, appointment: appointment !== null, rules, visitStillExpected: appointment?.status === 'expected' },
      missing,
    );
    return done(suggestion);
  }

  /**
   * What a visit request or message from the booking page says, each line sourced to the event
   * itself, the studio rules and decisions for the service asked for (or that a message was written
   * about), and a reply draft for Review. The draft says the studio has it; it never says a visit is booked. A sender's handle
   * that a client record also holds is named as not linked. Null when a studio rule or decision
   * the reply rests on could not be read.
   */
  async function bookingPageBrief(
    role: Role,
    event: IntakeEvent,
    eventRef: string,
    person: PersonRecord | null,
    holders: PersonRecord[],
    facts: Fact[],
    missing: string[],
    evidence: ReturnType<typeof collector>,
  ): Promise<Suggestion | null> {
    const name = event.from.displayName.trim() || event.from.handle.trim();
    const first = firstName(name);
    const audience = `${name}, ${replyWay(event.from.handle)}`;
    facts.push({ text: `Contact: ${name}, ${event.from.handle}.`, evidenceIds: [eventRef] });
    if (!person) {
      for (const holder of holders) {
        const line = `Same ${handleNoun(holder, event.from.handle)} as ${holder.displayName}, not linked. A person has to decide whether they are the same client.`;
        if (!missing.includes(line)) missing.push(line);
      }
    }

    const request = event.request ?? null;
    if (request) {
      const service = lowerFirstUnlessName(request.service, [request.withStaff, request.timeWith]);
      facts.push({ text: `Service asked for: ${service}.`, evidenceIds: [eventRef] });
      const at = request.startsAt;
      facts.push({
        text: at
          ? `Day and time asked for: ${weekdayOf(at)}, ${formatShortDay(at)} at ${formatClock(at)}${sameDay(at, options.now()) ? ', today' : ''}.`
          : 'Day and time asked for: any time that suits the studio.',
        evidenceIds: [eventRef],
      });
      // The artist the customer picked and the artist of the time asked for are two facts: a request
      // for any artist at a time that is with Mika did not ask for Mika.
      if (request.withStaff) facts.push({ text: `Artist asked for: ${request.withStaff}.`, evidenceIds: [eventRef] });
      else if (request.timeWith) facts.push({ text: `Artist asked for: any artist. The time asked for is with ${request.timeWith}.`, evidenceIds: [eventRef] });
      else missing.push('The request names no artist.');

      // The studio rules and decisions for this service, read like any other, through Brain.
      const rules = own(options.serviceScripts ?? {}, request.service) ?? null;
      const found = await statedRules(role, rules?.ruleIds ?? [], facts, evidence);
      const title = `Reply to ${name} about the visit request`;
      if (!found) {
        // Whether this service is booked or needs no booking at all rests on that rule: draft nothing.
        missing.push(REQUEST_NOT_BOOKED, SERVICE_RULE_UNREAD);
        return null;
      }
      if (rules?.noBooking) {
        // The studio decided this service needs no booking: the reply says so, as the studio does on
        // every other channel, and nobody is asked to confirm a booking that is not needed.
        return { kind: 'reply', title, nextStep: rules.noBooking.nextStep, text: `Hi ${first}, thanks for your request. ${rules.noBooking.reply}`, audience, status: 'draft' };
      }
      missing.push(REQUEST_NOT_BOOKED);
      const when = at ? ` on ${weekdayOf(at)}, ${formatShortDay(at)} at ${formatClock(at)}` : '';
      const artist = request.withStaff ?? request.timeWith;
      const withWhom = artist ? ` with ${artist}` : '';
      return {
        kind: 'reply',
        title,
        nextStep: `Confirm the request in the booking app, then reply to ${first}.`,
        text: `Hi ${first}, thanks for your request for ${withArticle(service)}${when}${withWhom}. We will confirm ${at ? 'it' : 'a time'} shortly.`,
        audience,
        status: 'draft',
      };
    }

    const title = `Reply to ${name} about the message`;
    const about = event.about ?? null;
    if (about) {
      // Written from a service (the walk-in healed piercing check's MESSAGE THE STUDIO): say what it
      // is about, and read that service's studio rules and decisions as a request for it would be.
      facts.push({ text: `Service it is about: ${lowerFirst(about.service)}.`, evidenceIds: [eventRef] });
      const rules = own(options.serviceScripts ?? {}, about.service) ?? null;
      if (rules) {
        const found = await statedRules(role, rules.ruleIds, facts, evidence);
        if (!found) {
          // The answer rests on that rule or decision: draft nothing rather than guess.
          missing.push(SERVICE_RULE_UNREAD);
          return null;
        }
        if (rules.noBooking) {
          // The studio decided this service needs no booking: answer with that, as the studio does on
          // every other channel (the Instagram DM asking the same thing, evt_dm_lowtide).
          missing.push(MESSAGE_SUBJECT_ONLY);
          return { kind: 'reply', title, nextStep: rules.noBooking.nextStep, text: `Hi ${first}, thanks for your message. ${rules.noBooking.reply}`, audience, status: 'draft' };
        }
      }
    }

    missing.push(MESSAGE_NOT_ANSWERED);
    return {
      kind: 'reply',
      title,
      nextStep: `Tell ${first} the studio has the message, then answer it once someone has checked.`,
      text: `Hi ${first}, thanks for your message. The studio has it and will get back to you shortly.`,
      audience,
      status: 'draft',
    };
  }

  async function briefVisit(role: Role, visit: AppointmentRecord, ask: string): Promise<AiAnswer> {
    const evidence = collector();
    const facts: Fact[] = [];
    const missing: string[] = [];
    const script = own(options.scripts, visit.id);
    const visitRef = evidence.add(evidenceFromRecord(visit));
    // Read first: a connection that is not current may be holding back something for this visit.
    const troubled = await listNotices(role);

    facts.push({ text: bookedText(visit, options.now()), evidenceIds: [visitRef] });
    facts.push((await arrivalFact(role, visit, visitRef, evidence, false))!);

    const { events } = await listEvents({ role });
    for (const event of events.filter((e) => e.linkedRecordIds.includes(visit.id))) {
      facts.push({
        text: `${channelNoun(event.channel)} from ${event.from.displayName} arrived at ${formatClock(event.provenance.observedAt)}: “${event.summary}”`,
        evidenceIds: [evidence.add(evidenceFromEvent(event))],
      });
    }

    // Handoff notes in Brain are notes already given; one still waiting in Review is not among them.
    const related = await query({ role, purpose: 'assistant', linkedTo: visit.id, kinds: ['handoff'] });
    for (const record of related.records) {
      const given = record.kind === 'handoff' ? `Handoff note from ${record.from} to ${record.to}, given at ${formatClock(record.provenance.observedAt)}` : 'Handoff note';
      facts.push({ text: `${given}: ${record.body}`, evidenceIds: [evidence.add(evidenceFromRecord(record))] });
    }

    const rules = await scriptedRules(role, script, facts, evidence);
    if (!visit.personId) missing.push('No client is attached to this visit.');
    else {
      // Same name is not same person: if the client's record has an unmerged namesake, say so here too.
      const client = await readRecords(role, [visit.personId]);
      for (const reason of client.duplicateReasons) missing.push(`${DUPLICATE_LINE} ${reason}`);
    }
    if (script && visit.personId) for (const line of script.missing) if (!missing.includes(line)) missing.push(line);

    const suggestion = offer(
      script,
      { person: visit.personId !== null, appointment: true, rules, visitStillExpected: visit.status === 'expected' },
      missing,
    );
    // What arrived for the visit is only what came through: say which connections may be holding more back.
    for (const line of dayGaps(troubled)) if (!missing.includes(line)) missing.push(line);
    return finish(visit.id, ask, facts, missing, suggestion, evidence.list());
  }

  async function briefToday(role: Role, ask: string): Promise<AiAnswer> {
    const evidence = collector();
    const facts: Fact[] = [];
    const missing: string[] = [];
    const now = options.now();
    // Read first: while any connection is not current, the newest arrival is only the newest that came through.
    const troubled = await listNotices(role);

    const day = await query({ role, purpose: 'assistant', kinds: ['appointment'], day: now.slice(0, 10) });
    const visits = day.records.filter((r): r is AppointmentRecord => r.kind === 'appointment');
    const next = visits.find((v) => v.status === 'expected' && v.startsAt >= now) ?? null;
    if (next) {
      facts.push({
        text: `Next in: ${next.clientName} at ${formatClock(next.startsAt)} with ${next.withStaff}, ${lowerFirstUnlessName(next.service, [next.clientName, next.withStaff])}.`,
        evidenceIds: [evidence.add(evidenceFromRecord(next))],
      });
    } else {
      missing.push('No upcoming visit was found for today.');
    }

    const { events } = await listEvents({ role });
    const newest = events[0] ?? null;
    if (newest) {
      facts.push({
        text: `${troubled.length > 0 ? 'Newest arrival that came through' : 'Newest arrival'}: ${lowerFirst(channelNoun(newest.channel))} from ${newest.from.displayName} at ${formatClock(newest.provenance.observedAt)}.`,
        evidenceIds: [evidence.add(evidenceFromEvent(newest))],
      });
    } else {
      missing.push(troubled.length > 0 ? 'Nothing has come through today.' : 'Nothing has arrived today.');
    }
    for (const line of dayGaps(troubled)) if (!missing.includes(line)) missing.push(line);

    return finish(null, ask, facts, missing, null, evidence.list());
  }

  function finish(aboutItemId: string | null, ask: string, facts: Fact[], missing: string[], suggestion: Suggestion | null, evidence: EvidenceRef[]): AiAnswer {
    counter += 1;
    return {
      id: `ans_${counter}`,
      aboutItemId,
      ask,
      facts,
      missing,
      suggestion,
      evidence,
      provider: providerState(),
      createdAt: options.now(),
      mode: 'demo',
    };
  }

  return {
    async state(): Promise<ProviderState> {
      return providerState();
    },

    async ask(request: AiRequest): Promise<AiResult> {
      const before = providerState();
      if (before.status !== 'ready') return { ok: false, reason: before.status, provider: before };
      await wait(options.delayMs());
      const after = providerState();
      if (after.status !== 'ready') return { ok: false, reason: after.status, provider: after };

      const id = request.aboutItemId;
      // Anything typed other than the brief request is a question this provider does not answer.
      const asked = request.text.trim();
      const typed = asked.length > 0 && asked !== BRIEF_ASK;
      /** A brief given in reply to a typed question says first that the question itself was not answered. */
      const brief = (answer: AiAnswer, scope: string): AiResult => {
        if (typed) answer.missing.unshift(typedQuestionLine(scope));
        return { ok: true, answer };
      };
      try {
        if (id) {
          const { events } = await listEvents({ role: request.role, ids: [id] });
          const event = events.find((e) => e.id === id);
          if (event) return brief(await briefEvent(request.role, event, request.text), `this ${lowerFirst(channelNoun(event.channel)).replace(/^an? /, '')}`);
          const found = await query({ role: request.role, purpose: 'assistant', ids: [id], kinds: ['appointment'] });
          const visit = found.records.find((r): r is AppointmentRecord => r.kind === 'appointment' && r.id === id);
          if (visit) return brief(await briefVisit(request.role, visit, request.text), 'this visit');
          return {
            ok: true,
            answer: finish(id, request.text, [], ['Nothing was found for this item, so there is nothing to brief.'], null, []),
          };
        }
        return brief(await briefToday(request.role, request.text), 'today');
      } catch (error) {
        // The provider never throws at the desk. If the records could not be read, it says so and drafts nothing.
        const line = isSourceDown(error)
          ? error.sourceDown === 'brain'
            ? 'The studio records could not be read just now, so nothing can be stated or drafted. Try again in a moment.'
            : 'The list of messages could not be read just now, so nothing can be stated or drafted. Try again in a moment.'
          : 'The brief could not be put together just now, so nothing can be stated or drafted. Try again in a moment.';
        return { ok: true, answer: finish(id || null, request.text, [], [line], null, []) };
      }
    },
  };
}
