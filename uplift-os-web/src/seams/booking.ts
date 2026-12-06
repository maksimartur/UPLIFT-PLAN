/**
 * The customer booking app: the studio's public website, the booking page (with the
 * customer's prepaid UPLIFT cards) and the requests they send.
 *
 * It is a separate system from the staff workspace. It never writes a booking into Brain:
 * a request arrives in Motherboard as a booking event, and a person at the desk decides.
 * In this build every implementation is demo data and nothing leaves the page.
 */
import type { Stamp } from '../core/time.ts';
import type { DataMode, Integration } from '../core/types.ts';
import type { IntakeEvent } from './motherboard.ts';

export interface StudioHours {
  /** "Tuesday to Saturday" */
  days: string;
  /** "12:00 PM to 8:00 PM" */
  time: string;
}

export interface StudioInfo {
  name: string;
  address: string;
  hours: StudioHours[];
  /** One line each: deposits, ID, age, lateness. */
  policies: string[];
  /** Aftercare steps, taken from the studio rules. */
  aftercare: string[];
  mode: DataMode;
}

export type ServiceKind = 'tattoo' | 'piercing';

export interface Service {
  id: string;
  kind: ServiceKind;
  name: string;
  /** What happens, in one or two plain sentences. */
  description: string;
  durationMin: number;
  /** Display text such as "From $80". Prices are demo values. */
  price: string;
  /** Artists who do this service. */
  artistIds: string[];
  /**
   * Set when the studio takes this service without a booking: customers come by during open
   * hours. It names the studio decision in Brain that says so. The website and the booking page
   * read only this flag, from the booking app's own service list, never Brain: they offer no BOOK,
   * no times and no request for it, and point to a message instead. Null for a booked service.
   */
  walkIn: WalkIn | null;
}

export interface WalkIn {
  /** The Brain decision that says this service needs no booking ("dec_healed_checks"). */
  ruleId: string;
}

/** What the website and the booking page say in place of BOOK for a walk-in service. */
export const WALK_IN_LINE = 'No booking needed: come by during open hours.';

export interface Artist {
  id: string;
  /** Matches `withStaff` on Brain appointments. */
  name: string;
  /** "Fine line and script tattoos" */
  does: string;
  bio: string;
  /** "Tuesday, Thursday, Saturday" */
  days: string;
  serviceKinds: ServiceKind[];
}

export interface Slot {
  id: string;
  artistId: string;
  startsAt: Stamp;
  durationMin: number;
}

export interface SlotQuery {
  serviceId: string;
  /** Null or omitted: any artist who does the service. */
  artistId?: string | null;
}

/** The demo customer's prepaid cards, as on the booking page. */
export interface CustomerCard {
  id: string;
  /** "UPLIFT", "Tattoo", "Piercing", "Racing", "Shared" */
  label: string;
  /** Dark or light card face. */
  face: 'dark' | 'light';
  balanceCents: number;
  state: 'locked' | 'active';
  /** When this card was activated on this page, demo only. */
  activatedAt: Stamp | null;
  mode: DataMode;
}

export interface CardSummary {
  active: number;
  total: number;
  /** Only active cards can be spent. */
  spendableCents: number;
}

export interface BookingRequestInput {
  serviceId: string;
  artistId: string | null;
  slotId: string | null;
  name: string;
  contact: string;
  note: string;
}

export type BookingRequestResult =
  | { ok: true; requestId: string; event: IntakeEvent; duplicate: boolean }
  | { ok: false; reason: string };

/**
 * A visit request as the studio took it: the same service, artist, time and details the desk
 * has. A confirmation shown to the customer is built from this, never from the form.
 */
export interface AcceptedRequest {
  serviceId: string;
  /** The artist asked for. Null = any artist. */
  artistId: string | null;
  /** The open time asked for. Null = any time that suits the studio. */
  slot: Slot | null;
  name: string;
  contact: string;
  note: string;
}

export type VisitRequestResult =
  | { ok: true; requestId: string; event: IntakeEvent; duplicate: boolean; request: AcceptedRequest }
  | { ok: false; reason: string };

export type CardResult = { ok: true; card: CustomerCard; summary: CardSummary } | { ok: false; reason: string };

export interface MessageInput {
  name: string;
  contact: string;
  text: string;
  /**
   * The service the message is about, when the customer wrote it from one: MESSAGE THE STUDIO
   * beside the walk-in healed piercing check, on the website or the booking page. Left out or
   * null for a message about nothing in particular (the booking page's chat button). It must be
   * a service on the booking app's list; any other ID is refused and nothing is sent.
   */
  aboutServiceId?: string | null;
}

/**
 * A message as the studio took it: the same name, contact, text and subject the desk has. A
 * confirmation shown to the customer is built from this, never from the form.
 */
export interface TakenMessage {
  name: string;
  contact: string;
  text: string;
  /** The service it is about; null for a message about nothing in particular. */
  aboutServiceId: string | null;
}

export type MessageResult =
  | { ok: true; requestId: string; event: IntakeEvent; duplicate: boolean; message: TakenMessage }
  | { ok: false; reason: string };

export interface BookingPort {
  /** DEMO in this build. */
  readonly integration: Integration;
  studio(): Promise<StudioInfo>;
  services(): Promise<Service[]>;
  artists(): Promise<Artist[]>;
  /**
   * Open times for a service, soonest first. A time that overlaps a visit booked in Brain, or a
   * time already requested with the same artist, is never offered. A walk-in service has none.
   */
  openSlots(query: SlotQuery): Promise<Slot[]>;
  cards(): Promise<CustomerCard[]>;
  summary(): Promise<CardSummary>;
  /** Unlocks a card on this page only. No payment is taken and nothing is activated anywhere else. */
  activateCard(cardId: string): Promise<CardResult>;
  /**
   * Sends a booking request to the studio. It arrives in Motherboard as a booking event for a
   * person to confirm; no appointment is created. Sending the same request again is not a second
   * request: it comes back as a duplicate with the request as first taken. A time that overlaps
   * one another request already asked for with the same artist is refused, and so is a request
   * for a walk-in service. On success `request` is what the desk has.
   */
  requestBooking(input: BookingRequestInput): Promise<VisitRequestResult>;
  /**
   * A message to the studio from the booking page. Arrives in Motherboard as a booking event;
   * one written about a service names that service on the event (`about`) and in its summary.
   * The same message again comes back as a duplicate with the message as first taken. On
   * success `message` is what the desk has.
   */
  message(input: MessageInput): Promise<MessageResult>;
  /** Told whenever cards change (so every open booking page agrees). */
  subscribe(listener: () => void): () => void;
}

/**
 * The route the booking page's requests and messages arrive by, carried as their `connectionId`.
 * The booking page hands what it sends straight to Motherboard. It is not the separate booking
 * app, so it is not the booking app's connection, and it is not a connection on the map: SYSTEM
 * lists these events under the booking page, apart from the booking app's own events.
 */
export const BOOKING_PAGE_ROUTE = 'booking_page';

export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, '0');
  return `${sign}$${dollars.toLocaleString('en-US')}.${rest}`;
}
