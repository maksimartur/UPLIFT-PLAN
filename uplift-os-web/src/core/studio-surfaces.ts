/**
 * The studio's surfaces in this build, and the live services they stand in for, each with its
 * integration label. One list, read by both SYSTEM (src/ui/views/system.tsx) and the handoff
 * page's Integrations table (src/handoff/page.tsx), so the two can never disagree.
 *
 * Nothing here is CONNECTED. DEMO means it is built in this file on demo data. BLOCKED means
 * the live service was not read, not changed and not connected.
 */
import type { Integration } from './types.ts';

export interface StudioSurface {
  /** Stable key; the same row carries the same key on both screens. */
  key: string;
  value: Integration;
  name: string;
  words: string;
}

/**
 * What the artist calendar reads from Motherboard: the arrivals for its clients, never changed.
 * The same sentence is in the artist row below and in the handoff diagram's words
 * (src/handoff/diagram.tsx), whose edge from Motherboard is labelled 'arrivals, read only'.
 */
export const ARTIST_ARRIVALS = 'The artist calendar reads arrivals from Motherboard, read only.';

/**
 * What the customer booking page reads from Brain: busy times only (artist, start, length),
 * through Brain's `booking-availability` purpose. The same sentence is in the booking page row
 * below and in the handoff diagram's words, whose edge from Brain is labelled 'busy times, read only'.
 */
export const BOOKING_BUSY_TIMES = 'The booking page works out open times from the visits booked in Brain, read only. No names, contacts or notes reach the page.';

/**
 * The healed piercing check is walk-in: Brain's decision dec_healed_checks says it needs no booking,
 * and the booking app's own service list marks it so (src/sample/sample-booking.ts). The website and
 * the booking page read that mark, not Brain, so the booking page still reads only busy times there.
 * The message they offer in place of a booking says it is about the healed piercing check (the
 * event's `about`), as the README rows do.
 */
export const WALK_IN_WEBSITE = 'The healed piercing check needs no booking: in place of BOOK its row says so and offers MESSAGE THE STUDIO, which opens a message about it.';
export const WALK_IN_BOOKING = 'The healed piercing check needs no booking: the page says so and offers a message about it instead, with no times and no request.';

export const STUDIO_SURFACES: readonly StudioSurface[] = [
  {
    key: 'surface-website',
    value: 'DEMO',
    name: 'Website',
    words: `Built in this file on demo content. BOOK A VISIT opens the booking page. ${WALK_IN_WEBSITE}`,
  },
  {
    key: 'surface-booking',
    value: 'DEMO',
    name: 'Booking page',
    words:
      'Built in this file on demo content. A visit request or message arrives at the desk as a booking event. The desk sees it and UPLIFT AI drafts a reply for Review. ' +
      `A request is confirmed in the booking app. UPLIFT OS does not book. ${WALK_IN_BOOKING} ${BOOKING_BUSY_TIMES}`,
  },
  {
    key: 'prepaid-cards',
    value: 'DEMO',
    name: 'Prepaid cards on the booking page',
    words: 'Demo cards and balances. Activating a card changes the booking page only.',
  },
  {
    key: 'surface-artist',
    value: 'DEMO',
    name: 'Artist calendar',
    words: `Built in this file. Each artist’s day is read from Brain, and their notes come back to the desk as handoffs. ${ARTIST_ARRIVALS}`,
  },
  {
    key: 'live-website',
    value: 'BLOCKED',
    name: 'Live website and booking page',
    words: 'Not read, not changed and not connected.',
  },
  {
    key: 'live-artist',
    value: 'BLOCKED',
    name: 'Live artist calendar, artist.uplifttattoo.app',
    words: 'Not read, not changed and not connected.',
  },
  {
    key: 'payments',
    value: 'BLOCKED',
    name: 'Payments',
    words: 'Not built. No card is charged, and no balance is real.',
  },
];
