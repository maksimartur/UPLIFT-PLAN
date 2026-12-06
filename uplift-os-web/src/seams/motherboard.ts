/**
 * MOTHERBOARD seam — connections, capability, device state and intake event provenance.
 *
 * Staff get events and plain-language notices. The full map (devices, monitors, relationships)
 * is owner-only and is refused to any other role at this boundary, not just hidden on screen.
 */
import type { Stamp } from '../core/time.ts';
import type { ConnState, DataMode, Integration, Permitted, Provenance, Role } from '../core/types.ts';

/** The five kinds of intake the studio receives. */
export type Channel = 'text' | 'photo' | 'mail' | 'dm' | 'booking';

export const CHANNELS: Channel[] = ['text', 'photo', 'mail', 'dm', 'booking'];

export interface Attachment {
  kind: 'photo';
  alt: string;
  /** Key of a built-in line drawing. Demo photos are never real photographs. */
  demoArt: string;
}

/**
 * What a visit request from the booking page asks for, as the customer chose it. Only a visit
 * request carries one; a message, and every other event, does not. A request is not a booking.
 */
export interface VisitRequestDetail {
  /** The service as the booking page names it, e.g. "Tattoo consult". */
  service: string;
  /** The time asked for; null when the customer left it to the studio. */
  startsAt: Stamp | null;
  /** The artist the customer picked; null when they chose "Any artist". */
  withStaff: string | null;
  /**
   * The artist of the time asked for; null when no time was chosen. Kept apart from `withStaff`:
   * a request for any artist at a time that is with Mika did not ask for Mika. When both are set
   * they name the same artist.
   */
  timeWith: string | null;
  /** The customer's note; empty when there is none. */
  note: string;
}

/**
 * What a message from the booking page is about, when the customer wrote it from a service (MESSAGE
 * THE STUDIO beside the walk-in healed piercing check). Only such a message carries one; a visit
 * request, a message about nothing in particular and every other event do not.
 */
export interface MessageAbout {
  /** The service as the booking page names it, e.g. "Healed piercing check". */
  service: string;
}

export interface IntakeEvent {
  /** Stable Motherboard event ID. */
  id: string;
  channel: Channel;
  /**
   * The connection that delivered it. A surface built in this file that hands its events straight
   * to Motherboard names its own route here instead (the booking page: BOOKING_PAGE_ROUTE in
   * booking.ts). Such a route is not a connection on the map.
   */
  connectionId: string;
  from: {
    displayName: string;
    handle: string;
    /** Brain person record, when the handle matches one by source — never by name. */
    personId: string | null;
  };
  summary: string;
  attachment: Attachment | null;
  /** Brain record IDs this event is linked to (for example an appointment). */
  linkedRecordIds: string[];
  /** How many times the same source ID was delivered. Shown once however many times it came. */
  deliveries: number;
  provenance: Provenance;
  /** Only on a visit request from the booking page: what it asks for. */
  request?: VisitRequestDetail;
  /** Only on a message from the booking page written about a service: that service. Never with `request`. */
  about?: MessageAbout;
}

/** A raw delivery from a channel adapter, before dedupe. */
export type IntakeDelivery = Omit<IntakeEvent, 'deliveries'>;

export type DeliveryOutcome = { outcome: 'added'; event: IntakeEvent } | { outcome: 'duplicate'; event: IntakeEvent };

/**
 * Why `deliver` turned a delivery away (carried as `reason` on the error it throws):
 *  - `incomplete`: the event ID, channel, sender or any provenance field (source ID, source label,
 *    observed and checked times, recorder, demo/live mode) is missing, blank or impossible
 *  - `event-id-taken`: the event ID already names an event from a different source ID
 */
export type DeliveryRefusalReason = 'incomplete' | 'event-id-taken';

/** What staff see when a connection problem affects their work. No infrastructure detail. */
export interface ConnectionNotice {
  connectionId: string;
  label: string;
  state: ConnState;
  lastCheckAt: Stamp | null;
  /** Plain words: what this means for the desk and what to do instead. */
  affectsWork: string;
  mode: DataMode;
}

export interface Connection {
  id: string;
  label: string;
  channels: Channel[];
  /** Device that runs the reader for this connection, if any. */
  deviceId: string | null;
  state: ConnState;
  lastCheckAt: Stamp | null;
  lastEventAt: Stamp | null;
  integration: Integration;
  /** What the connection can and cannot do, in plain words. */
  capability: string;
  /** Null when nothing is affected. */
  affectsWork: string | null;
  /** Connections exist only because an owner set them up. Nothing is discovered or scanned. */
  setUpBy: string;
  setUpAt: Stamp;
  reconnectGuide: string[];
  mode: DataMode;
}

export interface DeviceJob {
  id: string;
  name: string;
  state: 'running' | 'queued' | 'done' | 'failed';
  since: Stamp;
  note: string | null;
}

export interface DeviceMetrics {
  cpuPct: number;
  ramPct: number;
  swapPct: number;
  measuredAt: Stamp;
}

export interface Device {
  id: string;
  name: string;
  kind: 'imac' | 'macbook-air';
  /** What the device is for, e.g. "Automations". */
  purpose: string;
  state: ConnState;
  lastCheckAt: Stamp | null;
  /** `local` = a monitor on the device reports measurements. `unsupported` = nothing measures it. */
  monitoring: 'local' | 'unsupported';
  /** Null when nothing was measured. Never estimated. */
  metrics: DeviceMetrics | null;
  jobs: DeviceJob[];
  capabilities: string[];
  integration: Integration;
  mode: DataMode;
}

export interface Relationship {
  id: string;
  from: string;
  to: string;
  label: string;
  /** Null = assumed, not verified. */
  verifiedAt: Stamp | null;
  verifiedBy: string | null;
}

export interface SystemMap {
  devices: Device[];
  connections: Connection[];
  relationships: Relationship[];
  checkedAt: Stamp;
  mode: DataMode;
}

export interface EventQuery {
  role: Role;
  channel?: Channel;
  ids?: string[];
}

export interface EventResult {
  events: IntakeEvent[];
  checkedAt: Stamp;
  mode: DataMode;
}

export interface MotherboardPort {
  /** Intake events the role may see, newest first, one per source ID. */
  listEvents(query: EventQuery): Promise<EventResult>;
  /** Connection problems that affect the work, in plain words. Safe for every role. */
  listNotices(role: Role): Promise<ConnectionNotice[]>;
  /** The full map. Owner-only. */
  system(role: Role): Promise<Permitted<SystemMap>>;
  /**
   * Called by channel adapters. Same source ID twice → one event, `deliveries` goes up, and the
   * checked time only ever moves forward. A delivery without complete provenance, or one that
   * reuses another source's event ID, is refused: it throws (see DeliveryRefusalReason), nothing
   * is stored and no subscriber is told.
   */
  deliver(delivery: IntakeDelivery): DeliveryOutcome;
  /** Be told when an event is added or repeated. A subscriber that throws does not stop the others. Returns an unsubscribe function. */
  subscribe(listener: (outcome: DeliveryOutcome) => void): () => void;
}
