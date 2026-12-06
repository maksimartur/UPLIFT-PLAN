/**
 * Sample Motherboard: an in-memory implementation of MotherboardPort over demo connections,
 * devices and intake events.
 */
import type { Stamp } from '../core/time.ts';
import { fromMinutes, toMinutes } from '../core/time.ts';
import type { Permitted, Role } from '../core/types.ts';
import { CHANNELS } from '../seams/motherboard.ts';
import type {
  Connection,
  ConnectionNotice,
  DeliveryOutcome,
  DeliveryRefusalReason,
  Device,
  EventQuery,
  EventResult,
  IntakeDelivery,
  IntakeEvent,
  MotherboardPort,
  Relationship,
  SystemMap,
} from '../seams/motherboard.ts';

export interface SampleMotherboardOptions {
  deliveries: IntakeDelivery[];
  devices: Device[];
  connections: Connection[];
  relationships: Relationship[];
  now: () => Stamp;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** A real studio timestamp: right shape and a date that exists (no February 30, no 24:00). */
function isStamp(value: unknown): value is Stamp {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  return fromMinutes(toMinutes(value)) === value;
}

/** Everything that keeps a delivery from becoming an event with full provenance. Empty means fine. */
function deliveryProblems(delivery: unknown): string[] {
  if (!delivery || typeof delivery !== 'object') return ['the delivery is not an object'];
  const d = delivery as Record<string, unknown>;
  const problems: string[] = [];
  if (!isText(d.id)) problems.push('event ID is missing or blank');
  if (!CHANNELS.includes(d.channel as never)) problems.push(`channel ${String(d.channel)} is not one of ${CHANNELS.join(', ')}`);
  if (!isText(d.connectionId)) problems.push('connection ID is missing or blank');
  const from = d.from as Record<string, unknown> | null | undefined;
  if (!from || typeof from !== 'object' || typeof from.displayName !== 'string' || typeof from.handle !== 'string') {
    problems.push('sender is missing');
  } else if (from.personId !== null && typeof from.personId !== 'string') {
    problems.push('sender person ID is neither a record ID nor null');
  }
  if (typeof d.summary !== 'string') problems.push('summary is missing');
  if (!Array.isArray(d.linkedRecordIds) || d.linkedRecordIds.some((id) => typeof id !== 'string')) problems.push('linked record IDs are not a list of IDs');
  if (d.attachment !== null && (typeof d.attachment !== 'object' || (d.attachment as Record<string, unknown>).kind !== 'photo')) {
    problems.push('attachment is neither a photo nor null');
  }
  if (d.request !== undefined) {
    const r = d.request as Record<string, unknown> | null;
    if (
      !r ||
      typeof r !== 'object' ||
      !isText(r.service) ||
      (r.startsAt !== null && !isStamp(r.startsAt)) ||
      (r.withStaff !== null && !isText(r.withStaff)) ||
      (r.timeWith !== null && !isText(r.timeWith)) ||
      typeof r.note !== 'string'
    ) {
      problems.push('visit request detail is malformed');
    } else if (r.timeWith !== null && r.startsAt === null) {
      // The artist of the time asked for exists only when a time was asked for.
      problems.push('visit request names the artist of a time it does not ask for');
    } else if (r.withStaff !== null && r.timeWith !== null && r.withStaff !== r.timeWith) {
      // A customer who picked an artist can only pick that artist's times.
      problems.push('visit request asks for one artist at a time that is with another');
    }
  }
  if (d.about !== undefined) {
    const a = d.about as Record<string, unknown> | null;
    if (!a || typeof a !== 'object' || !isText(a.service)) {
      problems.push('message subject is malformed');
    } else if (d.request !== undefined) {
      // A message names what it is about; a visit request says what it asks for. One event is not both.
      problems.push('a visit request cannot also be a message about a service');
    }
  }

  const p = d.provenance as Record<string, unknown> | null | undefined;
  if (!p || typeof p !== 'object') {
    problems.push('provenance is missing');
    return problems;
  }
  for (const key of ['sourceId', 'sourceLabel', 'recordedBy'] as const) {
    if (!isText(p[key])) problems.push(`provenance.${key} is missing or blank`);
  }
  for (const key of ['observedAt', 'checkedAt'] as const) {
    if (!isStamp(p[key])) problems.push(`provenance.${key} is not a studio timestamp (${String(p[key])})`);
  }
  if (p.mode !== 'demo' && p.mode !== 'live') problems.push(`provenance.mode is ${String(p.mode)}, not demo or live`);
  if (isStamp(p.observedAt) && isStamp(p.checkedAt) && p.checkedAt < p.observedAt) {
    problems.push(`provenance says it was checked (${p.checkedAt}) before it was observed (${p.observedAt})`);
  }
  return problems;
}

/**
 * Thrown by `deliver` when a delivery is turned away. Nothing is stored, no subscriber is told,
 * and the board keeps working for the next delivery.
 */
function refusal(reason: DeliveryRefusalReason, delivery: unknown, problems: string[]): Error {
  const id = delivery && typeof delivery === 'object' ? String((delivery as Record<string, unknown>).id) : String(delivery);
  const error = new Error(`Motherboard refused delivery ${id}: ${problems.join('; ')}`);
  error.name = 'DeliveryRefused';
  return Object.assign(error, { reason, problems });
}

function report(error: unknown): void {
  // A faulty subscriber is reported, never allowed to starve the others or fail the delivery.
  const reportError = (globalThis as { reportError?: (e: unknown) => void }).reportError;
  if (typeof reportError === 'function') reportError(error);
  else console.error('Motherboard: a subscriber failed while being told about a delivery.', error);
}

export function createSampleMotherboard(options: SampleMotherboardOptions): MotherboardPort {
  // The board keeps its own copies: changing the objects it was built from changes nothing here.
  const devices = clone(options.devices);
  const connections = clone(options.connections);
  const relationships = clone(options.relationships);
  const events: IntakeEvent[] = [];
  const bySourceId = new Map<string, IntakeEvent>();
  const byEventId = new Map<string, IntakeEvent>();
  /** The order events were first delivered in. A repeat delivery keeps its first place. */
  const deliveredAs = new Map<string, number>();
  let deliveries = 0;
  const listeners = new Set<(outcome: DeliveryOutcome) => void>();

  function deliverSync(delivery: IntakeDelivery): DeliveryOutcome {
    const problems = deliveryProblems(delivery);
    if (problems.length > 0) throw refusal('incomplete', delivery, problems);
    const raw = clone(delivery);

    // Dedupe by the source's own ID. A second delivery never makes a second event.
    const known = bySourceId.get(raw.provenance.sourceId);
    if (known) {
      known.deliveries += 1;
      // "Last checked" only moves forward: a late retry with an older stamp does not rewind it.
      if (raw.provenance.checkedAt > known.provenance.checkedAt) known.provenance.checkedAt = raw.provenance.checkedAt;
      return { outcome: 'duplicate', event: clone(known) };
    }
    // An event ID names one event. A different source arriving under a taken ID is not merged into it.
    const clash = byEventId.get(raw.id);
    if (clash) {
      throw refusal('event-id-taken', delivery, [`event ID ${raw.id} already belongs to source ${clash.provenance.sourceId}, not ${raw.provenance.sourceId}`]);
    }
    const event: IntakeEvent = {
      id: raw.id,
      channel: raw.channel,
      connectionId: raw.connectionId,
      from: raw.from,
      summary: raw.summary,
      attachment: raw.attachment,
      linkedRecordIds: raw.linkedRecordIds,
      deliveries: 1,
      provenance: raw.provenance,
      ...(raw.request ? { request: raw.request } : {}),
      ...(raw.about ? { about: raw.about } : {}),
    };
    events.push(event);
    bySourceId.set(event.provenance.sourceId, event);
    byEventId.set(event.id, event);
    deliveries += 1;
    deliveredAs.set(event.id, deliveries);
    return { outcome: 'added', event: clone(event) };
  }

  for (const delivery of options.deliveries) deliverSync(delivery);

  /**
   * Newest observed first. Stamps carry only the minute, so two events seen in the same minute tie
   * on time; of those, the one delivered later is the newer and goes first.
   */
  function newestFirst(list: IntakeEvent[]): IntakeEvent[] {
    const order = (event: IntakeEvent): number => deliveredAs.get(event.id) ?? 0;
    return list.slice().sort((a, b) => {
      if (a.provenance.observedAt !== b.provenance.observedAt) return a.provenance.observedAt < b.provenance.observedAt ? 1 : -1;
      return order(b) - order(a);
    });
  }

  /** A connection's last event, moved forward by every event this board takes in through it. */
  function lastEventAt(connection: Connection): Stamp | null {
    let newest: Stamp | null = connection.lastEventAt;
    for (const event of events) {
      if (event.connectionId === connection.id && (newest === null || event.provenance.observedAt > newest)) newest = event.provenance.observedAt;
    }
    return newest;
  }

  /**
   * A connection's last check, moved forward by every event taken in through it: an event checked
   * against its source at 10:44 means the connection was checked then. So the map never says
   * "Last checked 10:43 AM. Last event 10:44 AM." beside a photo "Checked 10:44 AM" by its reader.
   */
  function lastCheckAt(connection: Connection): Stamp | null {
    let newest: Stamp | null = connection.lastCheckAt;
    for (const event of events) {
      if (event.connectionId === connection.id && (newest === null || event.provenance.checkedAt > newest)) newest = event.provenance.checkedAt;
    }
    return newest;
  }

  /** Connections as they stand now: their last check and last event follow what came through them. */
  function currentConnections(): Connection[] {
    return clone(connections).map((c) => ({ ...c, lastCheckAt: lastCheckAt(c), lastEventAt: lastEventAt(c) }));
  }

  /**
   * Devices as they stand now: a device was last heard from no earlier than the last check of a
   * connection it reads, since that check was its reader at work.
   */
  function currentDevices(now: Connection[]): Device[] {
    return clone(devices).map((d) => {
      let heard = d.lastCheckAt;
      for (const c of now) {
        if (c.deviceId === d.id && c.lastCheckAt !== null && (heard === null || c.lastCheckAt > heard)) heard = c.lastCheckAt;
      }
      return { ...d, lastCheckAt: heard };
    });
  }

  return {
    async listEvents(query: EventQuery): Promise<EventResult> {
      let list = events;
      if (query.channel) list = list.filter((e) => e.channel === query.channel);
      if (query.ids) list = list.filter((e) => query.ids!.includes(e.id));
      return { events: clone(newestFirst(list)), checkedAt: options.now(), mode: 'demo' };
    },

    async listNotices(_role: Role): Promise<ConnectionNotice[]> {
      return currentConnections()
        .filter((c) => c.state !== 'connected' && c.affectsWork !== null)
        .map((c) => ({
          connectionId: c.id,
          label: c.label,
          state: c.state,
          lastCheckAt: c.lastCheckAt,
          affectsWork: c.affectsWork as string,
          mode: c.mode,
        }));
    },

    async system(role: Role): Promise<Permitted<SystemMap>> {
      if (role !== 'owner') return { ok: false, reason: 'owner-only' };
      const now = currentConnections();
      return {
        ok: true,
        value: {
          devices: currentDevices(now),
          connections: now,
          relationships: clone(relationships),
          checkedAt: options.now(),
          mode: 'demo',
        },
      };
    },

    deliver(delivery: IntakeDelivery): DeliveryOutcome {
      const outcome = deliverSync(delivery);
      // Every subscriber is told, each with its own copy, even if one of them throws.
      for (const listener of Array.from(listeners)) {
        if (!listeners.has(listener)) continue;
        try {
          listener(clone(outcome));
        } catch (error) {
          report(error);
        }
      }
      return outcome;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
