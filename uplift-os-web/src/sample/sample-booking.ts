/**
 * Sample customer booking app: demo studio content, the demo customer's prepaid cards, and
 * requests that arrive in Motherboard as booking events. Open times leave out the busy times of
 * the visits booked in Brain, read through Brain's `booking-availability` purpose: artist, start
 * and length only.
 *
 * Nothing here leaves the page. Activating a card changes this page only; no payment is
 * taken. A booking request is a request: it never creates an appointment in Brain. A walk-in
 * service (the healed piercing check) has no open times and cannot be requested; a message written
 * from it names that service on its event.
 */
import type { Stamp } from '../core/time.ts';
import { addMinutes, formatClock, formatShortDay, sameDay, toMinutes, weekdayOf } from '../core/time.ts';
import type { BrainPort, BusyTime } from '../seams/brain.ts';
import type {
  AcceptedRequest,
  Artist,
  BookingPort,
  BookingRequestInput,
  BookingRequestResult,
  CardSummary,
  CustomerCard,
  MessageInput,
  MessageResult,
  Service,
  Slot,
  SlotQuery,
  StudioInfo,
  TakenMessage,
  VisitRequestResult,
} from '../seams/booking.ts';
import { BOOKING_PAGE_ROUTE } from '../seams/booking.ts';
import type { IntakeDelivery, MotherboardPort } from '../seams/motherboard.ts';

export interface SampleBookingOptions {
  /**
   * The booking page reads Brain for busy times only (artist, start, length), read only. It
   * cannot ask for a record, so no client name, contact or note can reach the page.
   */
  brain: Pick<BrainPort, 'busyTimes'>;
  motherboard: MotherboardPort;
  now: () => Stamp;
}

const PAGE_LABEL = 'Booking page (demo)';

const STUDIO: StudioInfo = {
  name: 'UPLIFT',
  address: '497 Broome Street',
  hours: [
    { days: 'Tuesday to Saturday', time: '11:00 AM to 7:00 PM' },
    { days: 'Sunday and Monday', time: 'Closed' },
  ],
  policies: [
    'A request is not a booking until the studio confirms it.',
    'Bring a photo ID to every visit.',
    'Running late? Text the studio line. After 15 minutes the visit may need to move.',
    'A signed consent form is needed before any tattoo or piercing work starts.',
  ],
  aftercare: [
    'Follow the printed aftercare sheet you get at the end of your visit.',
    'Wash your hands before touching the area.',
    'Medical questions go to a doctor.',
  ],
  mode: 'demo',
};

const ARTISTS: Artist[] = [
  {
    id: 'art_mika',
    name: 'Mika',
    does: 'Fine line and script tattoos',
    bio: 'Small to medium pieces, lettering and line work. Bring reference photos to the consult.',
    days: 'Tuesday, Thursday and Saturday',
    serviceKinds: ['tattoo'],
  },
  {
    id: 'art_jun',
    name: 'Jun',
    does: 'Ear and nose piercing, jewelry fitting',
    bio: 'Helix, lobe, conch and nostril piercing, and jewelry changes once a piercing has healed.',
    days: 'Tuesday to Saturday',
    serviceKinds: ['piercing'],
  },
];

/** Artist names as they appear on Brain appointments. */
export const ARTIST_NAMES: string[] = ARTISTS.map((a) => a.name);

const SERVICES: Service[] = [
  {
    id: 'svc_tattoo_consult',
    kind: 'tattoo',
    name: 'Tattoo consult',
    description: 'Thirty minutes with the artist to talk through size, placement and reference photos. No tattooing happens at a consult.',
    durationMin: 30,
    price: 'Free',
    artistIds: ['art_mika'],
    walkIn: null,
  },
  {
    id: 'svc_tattoo_session',
    kind: 'tattoo',
    name: 'Tattoo session',
    description: 'A booked session after your consult. The artist confirms the length with you.',
    durationMin: 180,
    price: 'From $250',
    artistIds: ['art_mika'],
    walkIn: null,
  },
  {
    id: 'svc_piercing',
    kind: 'piercing',
    name: 'Piercing',
    description: 'Ear or nose piercing with jewelry chosen at the studio.',
    durationMin: 30,
    price: 'From $40 plus jewelry',
    artistIds: ['art_jun'],
    walkIn: null,
  },
  {
    id: 'svc_healed_check',
    kind: 'piercing',
    name: 'Healed piercing check',
    description: 'A short look at a healed piercing, and a jewelry change if it is ready.',
    durationMin: 15,
    price: 'Free',
    artistIds: ['art_jun'],
    // The studio decided healed-piercing checks need no booking (Brain, dec_healed_checks): the
    // website and the booking page say so in place of BOOK, offer no times and send no request.
    // tests/unit/booking.test.ts keeps this flag and that decision in step.
    walkIn: { ruleId: 'dec_healed_checks' },
  },
];

/** Artist working days by weekday name, demo. */
const WORK_DAYS: Record<string, string[]> = {
  art_mika: ['Tuesday', 'Thursday', 'Saturday'],
  art_jun: ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

const OPEN_MIN = 11 * 60;
const CLOSE_MIN = 19 * 60;
const DAYS_AHEAD = 8;
const SLOT_LIMIT = 18;

function initialCards(): CustomerCard[] {
  const card = (id: string, label: string, face: 'dark' | 'light', balanceCents: number): CustomerCard => ({
    id,
    label,
    face,
    balanceCents,
    state: 'locked',
    activatedAt: null,
    mode: 'demo',
  });
  return [
    card('card_racing', 'Racing', 'dark', 0),
    card('card_piercing', 'Piercing', 'dark', 2000),
    card('card_uplift', 'UPLIFT', 'light', 1000),
    card('card_tattoo', 'Tattoo', 'dark', 4000),
    card('card_shared', 'Shared', 'dark', 0),
  ];
}

/**
 * Numbers each distinct piece of content in the order it first arrives: the same content always
 * gets the same number, different content never shares one. No hashing, so nothing can collide.
 */
function numbering(): (contentKey: string) => number {
  const seen = new Map<string, number>();
  return (contentKey) => {
    let n = seen.get(contentKey);
    if (n === undefined) {
      n = seen.size + 1;
      seen.set(contentKey, n);
    }
    return n;
  };
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function overlaps(startA: Stamp, minA: number, startB: Stamp, minB: number): boolean {
  if (!sameDay(startA, startB)) return false;
  const a = toMinutes(startA);
  const b = toMinutes(startB);
  return a < b + minB && b < a + minA;
}

/** "a healed piercing check", "an ear piercing". */
function withArticle(phrase: string): string {
  return `${/^[aeiou]/i.test(phrase) ? 'an' : 'a'} ${phrase}`;
}

function dayStamp(now: Stamp, offsetDays: number): Stamp {
  return addMinutes(`${now.slice(0, 10)}T00:00`, offsetDays * 24 * 60);
}

export function createSampleBooking(options: SampleBookingOptions): BookingPort {
  let cards = initialCards();
  /** Requests the studio has taken, by their normalized content. */
  const taken = new Map<string, AcceptedRequest>();
  /** Every requested time, with the normalized content of the request that asked for it. */
  const requestedTimes: Array<{ slot: Slot; key: string }> = [];
  /** Messages the studio has taken, by their normalized content, as first taken. */
  const messages = new Map<string, TakenMessage>();
  const requestNumber = numbering();
  const messageNumber = numbering();
  const listeners = new Set<() => void>();

  function summaryOf(list: CustomerCard[]): CardSummary {
    const active = list.filter((c) => c.state === 'active');
    return { active: active.length, total: list.length, spendableCents: active.reduce((sum, c) => sum + c.balanceCents, 0) };
  }

  function notify(): void {
    for (const listener of Array.from(listeners)) listener();
  }

  /** The artist's busy times from the visits booked in Brain: who, when and how long, nothing more. */
  async function bookedFor(artist: Artist): Promise<BusyTime[]> {
    const result = await options.brain.busyTimes({ purpose: 'booking-availability', withStaff: artist.name });
    return result.busy.filter((b) => b.withStaff === artist.name);
  }

  /** Motherboard refuses a delivery it cannot keep (for example an event ID already taken); say so plainly. */
  function deliver(delivery: IntakeDelivery): BookingRequestResult {
    try {
      const outcome = options.motherboard.deliver(delivery);
      return { ok: true, requestId: delivery.provenance.sourceId, event: outcome.event, duplicate: outcome.outcome === 'duplicate' };
    } catch {
      return { ok: false, reason: 'The studio could not take this just now. Nothing was sent. Try again in a moment.' };
    }
  }

  /** Every time a service could take inside opening hours that no visit booked in Brain overlaps, soonest first. */
  async function freeTimes(service: Service, artistId: string | null): Promise<Slot[]> {
    const now = options.now();
    const earliest = addMinutes(now, 60);
    const artists = ARTISTS.filter((a) => service.artistIds.includes(a.id) && (!artistId || a.id === artistId));
    const slots: Slot[] = [];
    for (const artist of artists) {
      const booked = await bookedFor(artist);
      for (let d = 0; d < DAYS_AHEAD; d++) {
        const day = dayStamp(now, d);
        if (!(WORK_DAYS[artist.id] ?? []).includes(weekdayOf(day))) continue;
        const step = service.durationMin >= 120 ? 120 : 60;
        for (let start = OPEN_MIN; start + service.durationMin <= CLOSE_MIN; start += step) {
          const startsAt = addMinutes(day, start);
          if (startsAt < earliest) continue;
          if (booked.some((b) => overlaps(startsAt, service.durationMin, b.startsAt, b.durationMin))) continue;
          const id = `slot_${artist.id}_${startsAt.replace(/[^0-9]/g, '')}_${service.durationMin}`;
          slots.push({ id, artistId: artist.id, startsAt, durationMin: service.durationMin });
        }
      }
    }
    slots.sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : a.artistId < b.artistId ? -1 : 1));
    return slots;
  }

  /**
   * The request that already asked for a time overlapping this one with the same artist, if any.
   * A slot's ID includes its length, so the times themselves are compared, not the IDs: a
   * 30-minute consult at 1:00 clashes with a 3-hour session at 1:00.
   */
  function requestedBy(slot: Slot): string | null {
    const hit = requestedTimes.find((t) => t.slot.artistId === slot.artistId && overlaps(slot.startsAt, slot.durationMin, t.slot.startsAt, t.slot.durationMin));
    return hit ? hit.key : null;
  }

  async function openSlots(query: SlotQuery): Promise<Slot[]> {
    const service = SERVICES.find((s) => s.id === query.serviceId);
    // A walk-in service has no times to offer: customers come by during open hours.
    if (!service || service.walkIn) return [];
    const free = await freeTimes(service, query.artistId ?? null);
    return free.filter((slot) => requestedBy(slot) === null).slice(0, SLOT_LIMIT);
  }

  return {
    integration: 'DEMO',

    async studio() {
      return { ...STUDIO, hours: STUDIO.hours.map((h) => ({ ...h })), policies: STUDIO.policies.slice(), aftercare: STUDIO.aftercare.slice() };
    },

    async services() {
      return SERVICES.map((s) => ({ ...s, artistIds: s.artistIds.slice(), walkIn: s.walkIn ? { ...s.walkIn } : null }));
    },

    async artists() {
      return ARTISTS.map((a) => ({ ...a, serviceKinds: a.serviceKinds.slice() }));
    },

    openSlots,

    async cards() {
      return cards.map((c) => ({ ...c }));
    },

    async summary() {
      return summaryOf(cards);
    },

    async activateCard(cardId) {
      const card = cards.find((c) => c.id === cardId);
      if (!card) return { ok: false, reason: 'That card is not on this page.' };
      if (card.state !== 'active') {
        cards = cards.map((c) => (c.id === cardId ? { ...c, state: 'active', activatedAt: options.now() } : c));
        notify();
      }
      const updated = cards.find((c) => c.id === cardId)!;
      return { ok: true, card: { ...updated }, summary: summaryOf(cards) };
    },

    async requestBooking(input: BookingRequestInput): Promise<VisitRequestResult> {
      const service = SERVICES.find((s) => s.id === input.serviceId);
      if (!service) return { ok: false, reason: 'Choose a service.' };
      // The studio takes this service without a booking, so there is nothing to request.
      if (service.walkIn) return { ok: false, reason: `A ${service.name.toLowerCase()} needs no booking: come by during open hours. Nothing was sent.` };
      const name = clean(input.name);
      const contact = clean(input.contact);
      if (!name) return { ok: false, reason: 'Add your name so the studio knows who is asking.' };
      if (!contact) return { ok: false, reason: 'Add a phone number or email so the studio can reply.' };
      const artist = input.artistId ? (ARTISTS.find((a) => a.id === input.artistId) ?? null) : null;
      const note = clean(input.note);
      const key = JSON.stringify(['req', service.id, artist?.id ?? '', input.slotId ?? '', name.toLowerCase(), contact.toLowerCase(), note]);
      let slot: Slot | null = null;
      if (input.slotId) {
        const asked = (await freeTimes(service, artist?.id ?? null)).find((s) => s.id === input.slotId) ?? null;
        // The same request again keeps the time it was first taken with.
        const mine = taken.get(key)?.slot ?? null;
        slot = mine && mine.id === input.slotId ? mine : asked;
        if (!slot) return { ok: false, reason: 'That time is no longer open. Choose another.' };
        // Nothing waits from here to the delivery, so two requests can never both take one time,
        // or two overlapping times with the same artist.
        const by = requestedBy(slot);
        if (by !== null && by !== key) return { ok: false, reason: 'That time was just requested. Choose another.' };
      }
      // The same request again is answered with the request as first taken, so the customer and the desk agree.
      const accepted: AcceptedRequest = taken.get(key) ?? { serviceId: service.id, artistId: artist?.id ?? null, slot, name, contact, note };
      const at = accepted.slot;
      const when = at ? `${weekdayOf(at.startsAt)}, ${formatShortDay(at.startsAt)} at ${formatClock(at.startsAt)}` : 'any time that suits the studio';
      /** The artist the customer picked; null for "Any artist". */
      const picked = ARTISTS.find((a) => a.id === accepted.artistId) ?? null;
      /** The artist of the time asked for; null when no time was chosen. */
      const timeWith = at ? (ARTISTS.find((a) => a.id === at.artistId) ?? null) : null;
      // "with Mika" when Mika was picked; "any artist. That time is with Mika." when the time chose her.
      const who = picked ? `, with ${picked.name}.` : timeWith ? `, any artist. That time is with ${timeWith.name}.` : '.';
      const n = requestNumber(key);
      const now = options.now();
      const result = deliver({
        id: `evt_bkp_${n}`,
        channel: 'booking',
        connectionId: BOOKING_PAGE_ROUTE,
        from: { displayName: accepted.name, handle: accepted.contact, personId: null },
        summary: `New request from the booking page: ${service.name.toLowerCase()}, ${when}${who}${accepted.note ? ` Note: ‘${accepted.note}’` : ''}`,
        attachment: null,
        linkedRecordIds: [],
        provenance: { sourceId: `bkp_req_${n}`, sourceLabel: PAGE_LABEL, observedAt: now, checkedAt: now, recordedBy: PAGE_LABEL, mode: 'demo' },
        // What it asks for, as chosen, so the desk and UPLIFT AI read the request itself, not its
        // sentence. The artist picked and the artist of the time are kept apart: "Any artist" at a
        // time with Mika did not ask for Mika.
        request: { service: service.name, startsAt: at ? at.startsAt : null, withStaff: picked ? picked.name : null, timeWith: timeWith ? timeWith.name : null, note: accepted.note },
      });
      if (!result.ok) return result;
      if (!taken.has(key)) {
        taken.set(key, accepted);
        if (at) requestedTimes.push({ slot: { ...at }, key });
      }
      return { ...result, request: { ...accepted, slot: at ? { ...at } : null } };
    },

    async message(input: MessageInput): Promise<MessageResult> {
      const name = clean(input.name);
      const contact = clean(input.contact);
      const text = clean(input.text);
      const aboutId = input.aboutServiceId ?? null;
      // What the message is about, from the booking app's own list: an ID that is not on it is refused, never dropped.
      const about = aboutId === null ? null : (SERVICES.find((s) => s.id === aboutId) ?? undefined);
      if (about === undefined) return { ok: false, reason: 'The service this message is about is not on this page. Nothing was sent.' };
      if (!text) return { ok: false, reason: 'Write a message first.' };
      if (!name) return { ok: false, reason: 'Add your name so the studio knows who is asking.' };
      if (!contact) return { ok: false, reason: 'Add a phone number or email so the studio can reply.' };
      const key = JSON.stringify(['msg', about?.id ?? '', name.toLowerCase(), contact.toLowerCase(), text]);
      // The same message again is answered with the message as first taken, so the customer and the desk agree.
      const first: TakenMessage = messages.get(key) ?? { name, contact, text, aboutServiceId: about?.id ?? null };
      const n = messageNumber(key);
      const now = options.now();
      const subject = about ? ` about ${withArticle(about.name.toLowerCase())}` : '';
      const result = deliver({
        id: `evt_bkm_${n}`,
        channel: 'booking',
        connectionId: BOOKING_PAGE_ROUTE,
        from: { displayName: first.name, handle: first.contact, personId: null },
        summary: `Message from the booking page${subject}: ‘${first.text}’`,
        attachment: null,
        linkedRecordIds: [],
        provenance: { sourceId: `bkp_msg_${n}`, sourceLabel: PAGE_LABEL, observedAt: now, checkedAt: now, recordedBy: PAGE_LABEL, mode: 'demo' },
        // What it is about, as the booking page names the service, so the desk and UPLIFT AI read
        // the subject itself, not the sentence: "Can I come by at 3?" from the healed check is about that.
        ...(about ? { about: { service: about.name } } : {}),
      });
      if (!result.ok) return result;
      if (!messages.has(key)) messages.set(key, first);
      return { ...result, message: { ...first } };
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
