/**
 * src/ui/words.ts — what the desk calls things.
 *
 * R10 The booking channel carries events from the separate booking app and entries from the demo
 *     booking page (visit requests and messages), and the event says neither which place nor which
 *     kind. Its one word, "booking event", names neither: a message is never labelled a booking
 *     request, and a booking-app event is never said to come through the booking page. The desk,
 *     the Inbox, the live region, UPLIFT AI and the artist calendar all use it. Where an event came
 *     from is told by its provenance; nothing is guessed from the source ID.
 * R2  A sender no client record is linked to is "not linked to a client record", never "no client
 *     record matches" (nobody checked). A record holding the same handle is a possible match:
 *     "Same phone as Tomás Vidal, not linked".
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CHANNEL_NOUN, CHANNEL_THING, CHANNEL_WORD, NOT_LINKED, eventHeading, eventLabel, keptOnThisPage, sameHandleLine, thisThing } from '../../src/ui/words.ts';
import { arrivalHead, savedAnnouncement, savedLine } from '../../src/surfaces/artist/model.ts';
import { ANNOUNCED } from '../../src/core/store.ts';
import { createDemoWorld } from '../../src/sample/world.ts';
import { evidenceFromEvent } from '../../src/sample/sample-ai.ts';
import type { AppointmentRecord } from '../../src/seams/brain.ts';
import { buildDataset, DEMO_NOW } from '../../src/sample/data.ts';
import type { PersonRecord } from '../../src/seams/brain.ts';
import type { IntakeEvent } from '../../src/seams/motherboard.ts';
import { BOOKING_PAGE_ROUTE } from '../../src/seams/booking.ts';

function bookingEvent(sourceId: string, summary: string): IntakeEvent {
  return {
    id: `evt_${sourceId}`,
    channel: 'booking',
    connectionId: BOOKING_PAGE_ROUTE,
    from: { displayName: 'Lou Brandt', handle: '(555) 0100', personId: null },
    summary,
    attachment: null,
    linkedRecordIds: [],
    deliveries: 1,
    provenance: { sourceId, sourceLabel: 'Booking page (demo)', observedAt: DEMO_NOW, checkedAt: DEMO_NOW, recordedBy: 'Booking page (demo)', mode: 'demo' },
  };
}

const message = bookingEvent('bkp_msg_1', 'Message from the booking page: ‘Can I bring my dog to my consult next week?’');
const request = bookingEvent('bkp_req_1', 'New request from the booking page: lobe piercing, any time that suits the studio.');

describe('R10 booking events are named for what is known', () => {
  test('a message from the booking page is not called a booking request — in the label, the heading, the composer or Today', () => {
    const words = [eventLabel(message), eventHeading(message), thisThing(message), CHANNEL_THING.booking];
    for (const said of words) assert.doesNotMatch(said, /request|booking from/i, said);
    assert.equal(eventLabel(message), 'Booking event from Lou Brandt');
    assert.equal(eventHeading(message), 'A booking event from Lou Brandt came in at 10:44.');
    assert.equal(thisThing(message), 'this booking event');
    assert.equal(CHANNEL_THING.booking, 'A booking event');
  });

  test('no booking-channel wording says "booking page" or "booking request": the seeded booking-app event is not said to come through the booking page', async () => {
    const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    const reyes = events.find((e) => e.id === 'evt_booking_reyes')!;
    assert.equal(reyes.provenance.sourceLabel, 'Booking app (separate system)', 'the seeded event comes from the booking app');
    assert.equal(eventHeading(reyes), 'A booking event from Sam Reyes came in at 10:05.');
    const said: string[] = [];
    for (const event of [reyes, message, request]) {
      said.push(eventLabel(event), eventHeading(event), thisThing(event), arrivalHead(event, DEMO_NOW), evidenceFromEvent(event).label);
    }
    said.push(CHANNEL_THING.booking, CHANNEL_WORD.booking, ...CHANNEL_NOUN.booking, ANNOUNCED.booking);
    for (const words of said) assert.doesNotMatch(words, /booking page|booking request|booking app/i, words);
    // UPLIFT AI, the live region and the Inbox use the desk's word.
    assert.equal(evidenceFromEvent(reyes).label, `${CHANNEL_THING.booking} from Sam Reyes`);
    assert.equal(ANNOUNCED.booking, CHANNEL_WORD.booking.toLowerCase());
    assert.deepEqual(CHANNEL_NOUN.booking, ['booking event', 'booking events']);
  });

  test('UPLIFT AI names the channel the same way in a brief of the seeded booking-app event', async () => {
    const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
    const result = await world.ports.ai.ask({ role: 'staff', aboutItemId: 'evt_booking_reyes', text: 'Is Sam coming?' });
    assert.ok(result.ok);
    const lines = [...result.answer.facts.map((f) => f.text), ...result.answer.missing];
    assert.ok(lines.some((l) => l.startsWith('A booking event arrived at 10:05 AM')), lines.join(' | '));
    assert.ok(lines.some((l) => l.includes('This is the brief of this booking event')), lines.join(' | '));
    for (const line of lines) assert.doesNotMatch(line, /booking page/i, line);
  });

  test('a request and a message read the same: the source ID is never used to guess which', () => {
    assert.equal(eventLabel(request), eventLabel(message));
    assert.equal(eventHeading(request), eventHeading(message));
    assert.equal(thisThing(request), thisThing(message));
    const odd = bookingEvent('bkp_req_looks_like_a_request', message.summary);
    assert.equal(eventLabel(odd), eventLabel(message));
  });

  test('the artist calendar uses the same words: a booking event, never a booking request', () => {
    assert.equal(arrivalHead(message, DEMO_NOW), arrivalHead(request, DEMO_NOW));
    assert.match(arrivalHead(message, DEMO_NOW), /^Booking event from Lou Brandt, /);
    assert.doesNotMatch(arrivalHead(request, DEMO_NOW), /request/i);
  });

  test('other channels keep their words', () => {
    const text: IntakeEvent = { ...message, channel: 'text', from: { displayName: 'Rae Okafor', handle: '(555) 0142', personId: 'psn_okafor' } };
    assert.equal(eventLabel(text), 'Text from Rae Okafor');
    assert.equal(eventHeading(text), 'Rae Okafor sent a text at 10:44.');
    assert.equal(thisThing({ ...text, channel: 'dm' }), 'this DM');
  });
});

describe('R2 a sender not linked to a client record', () => {
  const vidal = buildDataset('default').records.find((r): r is PersonRecord => r.kind === 'person' && r.id === 'psn_vidal')!;
  const park = buildDataset('default').records.find((r): r is PersonRecord => r.kind === 'person' && r.id === 'psn_park')!;

  test('is said to be not linked, never unmatched', () => {
    assert.equal(NOT_LINKED, 'not linked to a client record');
  });

  test('a record with the same handle is a possible match, named by what is shared', () => {
    assert.equal(sameHandleLine(vidal, '(555) 0177'), 'Same phone as Tomás Vidal, not linked');
    assert.equal(sameHandleLine(vidal, '555-0177'), 'Same phone as Tomás Vidal, not linked');
    assert.equal(sameHandleLine(park, 'Ines.Park@example.com'), 'Same mail address as Ines Park, not linked');
  });
});

describe('R10 a surface alone in its own window says what is true about what it keeps', () => {
  const sentence =
    'Demo: this note is kept on this page only, until the page is reloaded or closed. On the handoff page, where every surface shares one studio, it arrives at the desk.';

  test('the artist calendar’s saved line and its live-region text use the one sentence, with {thing} = note', () => {
    const visit = { id: 'apt_1230_vidal', startsAt: '2026-12-05T12:30' } as AppointmentRecord;
    assert.equal(keptOnThisPage('note'), sentence);
    assert.equal(savedLine({ at: DEMO_NOW, recordId: 'hnd_artist_1' }, false), `Saved at 10:44 AM. ${sentence} Nothing is sent to the client.`);
    assert.equal(savedAnnouncement(visit, false), `Note saved. ${sentence} Nothing is sent to the client.`);
    for (const words of [savedLine({ at: DEMO_NOW, recordId: 'hnd_artist_1' }, false), savedAnnouncement(visit, false)]) {
      assert.doesNotMatch(words, /this window|front desk sees it/i, words);
    }
  });

  test('on the handoff page, where the desk shares the studio, it still says the desk sees it', () => {
    const visit = { id: 'apt_1230_vidal', startsAt: '2026-12-05T12:30' } as AppointmentRecord;
    assert.equal(savedLine({ at: DEMO_NOW, recordId: 'hnd_artist_1' }), 'Saved at 10:44 AM. The front desk sees it on the visit. Nothing is sent to the client.');
    assert.equal(savedAnnouncement(visit, true), 'Note saved. The front desk sees it on the 12:30 visit. Nothing is sent to the client.');
  });
});
