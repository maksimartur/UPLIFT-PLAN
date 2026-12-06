/**
 * The booking page seam, the shared review book and the demo studio's change bus.
 *
 * Requirements defended here:
 *   B1  a booking request from the booking page arrives at the desk as an intake event with a
 *       stable source ID, a demo label and the time it was seen
 *   B2  the same request sent twice is kept once (dedupe by source ID, never by name)
 *   B3  a request is validated and refused with a reason, never thrown
 *   B4  open times never overlap a booked visit or a time already requested with the same artist
 *   B5  prepaid cards change on this page only: activating never charges, and nothing goes out
 *   B6  every workspace on one studio sees the same Review queue and the same check-ins
 *   B7  what the customer is told was sent is what the desk got: the same time and artist
 *   B8  the booking page reads Brain for busy times only (artist, start, length), read only,
 *       through the `booking-availability` purpose: no record, name, contact or note reaches it
 *   B9  a walk-in service (the healed piercing check) has no open times and cannot be requested,
 *       and its walk-in mark in the booking app's service list agrees with the studio decision
 *       in Brain that says it needs no booking; a message written from it carries what it is about
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createReviewBook } from '../../src/core/review-book.ts';
import { createSampleBooking } from '../../src/sample/sample-booking.ts';
import { createSampleBrain } from '../../src/sample/sample-brain.ts';
import { createSampleMotherboard } from '../../src/sample/sample-motherboard.ts';
import { buildDataset } from '../../src/sample/data.ts';
import { createStore } from '../../src/core/store.ts';
import type { Store } from '../../src/core/store.ts';
import { formatClock, toMinutes } from '../../src/core/time.ts';
import { BOOKING_PAGE_ROUTE, formatCents } from '../../src/seams/booking.ts';
import type { BookingRequestInput } from '../../src/seams/booking.ts';
import type { AppointmentRecord, BrainPort } from '../../src/seams/brain.ts';
import { createDemoWorld, DEMO_OWNER, DEMO_STAFF, SCENARIOS } from '../../src/sample/world.ts';
import type { DemoWorld, WorldChange } from '../../src/sample/world.ts';

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

function deskOn(world: DemoWorld, role: 'staff' | 'owner' = 'staff'): Store {
  return createStore({
    ports: world.ports,
    now: world.now,
    role,
    viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER },
    mode: 'demo',
    review: world.review,
    changes: (listener) => world.onChange(listener),
  });
}

async function firstSlot(world: DemoWorld, serviceId = 'svc_piercing') {
  const slots = await world.booking.openSlots({ serviceId });
  assert.ok(slots.length > 0, 'the demo studio has open times');
  return slots[0];
}

async function request(world: DemoWorld, patch: Partial<BookingRequestInput> = {}) {
  const slot = await firstSlot(world, patch.serviceId ?? 'svc_piercing');
  return world.booking.requestBooking({
    serviceId: 'svc_piercing',
    artistId: null,
    slotId: slot.id,
    name: 'Lee Demo',
    contact: '(555) 0100',
    note: 'Second lobe',
    ...patch,
  });
}

describe('booking page: studio facts', () => {
  test('the studio, services and artists are labeled and complete', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const studio = await world.booking.studio();
    assert.match(studio.address, /497 Broome/);
    const services = await world.booking.services();
    assert.ok(services.length >= 3);
    for (const s of services) {
      assert.ok(s.id && s.name && s.durationMin > 0, `service ${s.id} has a name and a length`);
    }
    const artists = await world.booking.artists();
    assert.ok(artists.length >= 2);
    assert.equal(world.booking.integration, 'DEMO');
  });

  test('formatCents writes dollars and cents', () => {
    assert.equal(formatCents(0), '$0.00');
    assert.equal(formatCents(2000), '$20.00');
    assert.equal(formatCents(1050), '$10.50');
  });
});

describe('booking page: open times (B4)', () => {
  test('times fall inside opening hours, after now, and never on a booked visit', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const now = toMinutes(world.now());
    const day = await world.ports.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'] });
    const visits = day.records.filter((r): r is AppointmentRecord => r.kind === 'appointment');
    for (const serviceId of ['svc_piercing', 'svc_tattoo_consult', 'svc_tattoo_session']) {
      const slots = await world.booking.openSlots({ serviceId });
      assert.ok(slots.length > 0, `${serviceId} has open times`);
      for (const slot of slots) {
        const start = toMinutes(slot.startsAt);
        assert.ok(start > now, `${slot.startsAt} is after now`);
        const hour = Number(slot.startsAt.slice(11, 13));
        assert.ok(hour >= 11 && hour < 19, `${slot.startsAt} is inside opening hours`);
        for (const visit of visits) {
          if (slot.artistId && !visit.withStaff.toLowerCase().includes(slot.artistId.replace('art_', ''))) continue;
          const vStart = toMinutes(visit.startsAt);
          const vEnd = vStart + visit.durationMin;
          const sEnd = start + slot.durationMin;
          assert.ok(sEnd <= vStart || start >= vEnd, `${slot.startsAt} does not overlap the visit at ${visit.startsAt}`);
        }
      }
    }
  });

  test('a requested time is no longer offered', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = await firstSlot(world);
    const result = await request(world, { slotId: slot.id });
    assert.equal(result.ok, true);
    const after = await world.booking.openSlots({ serviceId: 'svc_piercing' });
    assert.ok(!after.some((s) => s.id === slot.id));
  });

  test('a requested time blocks every overlapping time with the same artist, for any service', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    // A 3-hour tattoo session with Mika at its first open time, and a 30-minute consult with her
    // that starts at the same time. The two are different services of different lengths.
    const session = await firstSlot(world, 'svc_tattoo_session');
    assert.equal(session.artistId, 'art_mika');
    const sessionAtSameTime = async () => (await world.booking.openSlots({ serviceId: 'svc_tattoo_session' })).find((s) => s.artistId === 'art_mika' && s.startsAt === session.startsAt);
    const consult = (await world.booking.openSlots({ serviceId: 'svc_tattoo_consult', artistId: 'art_mika' })).find((s) => s.startsAt === session.startsAt);
    assert.ok(consult, 'before the request, a consult with Mika is offered at the same time');
    assert.notEqual(consult.id, session.id, 'the two times have different IDs: the length is part of the ID');

    const first = await world.booking.requestBooking({ serviceId: 'svc_tattoo_consult', artistId: null, slotId: consult.id, name: 'Lee Demo', contact: '(555) 0100', note: '' });
    assert.ok(first.ok);

    // The 3-hour session at the same time is no longer offered, and asking for it is refused.
    assert.equal(await sessionAtSameTime(), undefined, 'not offered once the consult took that time');
    const second = await world.booking.requestBooking({ serviceId: 'svc_tattoo_session', artistId: null, slotId: session.id, name: 'Rae Okafor', contact: '(555) 0142', note: '' });
    assert.equal(second.ok, false);
    if (!second.ok) assert.equal(second.reason, 'That time was just requested. Choose another.');
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    assert.equal(events.filter((e) => e.id.startsWith('evt_bkp_')).length, 1, 'the desk has only the first request');

    // A session with Mika that does not overlap is still offered.
    const later = await world.booking.openSlots({ serviceId: 'svc_tattoo_session', artistId: 'art_mika' });
    assert.ok(later.length > 0);
    for (const s of later) {
      const a = toMinutes(s.startsAt);
      const b = toMinutes(consult.startsAt);
      const sameDay = s.startsAt.slice(0, 10) === consult.startsAt.slice(0, 10);
      assert.ok(!sameDay || a + s.durationMin <= b || b + consult.durationMin <= a, `${s.startsAt} does not overlap the consult at ${consult.startsAt}`);
    }

    // The same request again is still answered as already sent, with its time.
    const again = await world.booking.requestBooking({ serviceId: 'svc_tattoo_consult', artistId: null, slotId: consult.id, name: 'Lee Demo', contact: '(555) 0100', note: '' });
    assert.ok(again.ok);
    if (again.ok) {
      assert.equal(again.duplicate, true);
      assert.deepEqual(again.request.slot, consult);
    }
  });

  test('a requested tattoo session blocks every consult with the same artist inside it', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const session = await firstSlot(world, 'svc_tattoo_session');
    const result = await world.booking.requestBooking({ serviceId: 'svc_tattoo_session', artistId: null, slotId: session.id, name: 'Lee Demo', contact: '(555) 0100', note: '' });
    assert.ok(result.ok);
    const start = toMinutes(session.startsAt);
    const inside = (s: { startsAt: string; durationMin: number }) =>
      s.startsAt.slice(0, 10) === session.startsAt.slice(0, 10) && toMinutes(s.startsAt) < start + session.durationMin && start < toMinutes(s.startsAt) + s.durationMin;
    const consults = await world.booking.openSlots({ serviceId: 'svc_tattoo_consult', artistId: session.artistId });
    assert.ok(consults.length > 0);
    assert.ok(!consults.some(inside), 'no consult inside the requested session is offered');
  });
});

describe('booking page: open times come from busy times in Brain, read only (B8)', () => {
  /** A booking page wired by hand, with every read it makes of Brain seen. */
  function watched() {
    const data = buildDataset('default');
    const now = () => data.now;
    const brain = createSampleBrain({ records: data.records, now });
    const motherboard = createSampleMotherboard({ deliveries: data.deliveries, devices: data.devices, connections: data.connections, relationships: data.relationships, now });
    const calls: Array<{ method: string; arg: unknown }> = [];
    // Every method of Brain, so a read through any other door would be seen.
    const spy = {} as Record<string, unknown>;
    for (const method of ['query', 'stats', 'ingest', 'checkIn', 'undoCheckIn', 'recordDecision', 'busyTimes'] as const) {
      spy[method] = (arg: unknown) => {
        calls.push({ method, arg });
        return (brain[method] as (a: unknown) => unknown)(arg);
      };
    }
    const booking = createSampleBooking({ brain: spy as unknown as BrainPort, motherboard, now });
    return { booking, calls, brain };
  }

  test('B8: working out open times asks Brain for busy times with the booking page’s own purpose, and for nothing else', async () => {
    const { booking, calls } = watched();
    for (const serviceId of ['svc_piercing', 'svc_tattoo_consult', 'svc_tattoo_session', 'svc_healed_check']) await booking.openSlots({ serviceId });
    await booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: (await booking.openSlots({ serviceId: 'svc_piercing' }))[0]!.id, name: 'Lee Demo', contact: '(555) 0100', note: '' });
    assert.ok(calls.length > 0);
    for (const call of calls) {
      assert.equal(call.method, 'busyTimes', `the booking page called Brain.${call.method}`);
      assert.equal((call.arg as { purpose: string }).purpose, 'booking-availability');
      assert.ok(!('role' in (call.arg as object)), 'no staff role is needed to ask');
    }
  });

  test('B8: on the demo studio a visit booked in Brain is busy on the booking page, without the page seeing who it is', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    // The 4:15 walk-in hold with Jun is booked in Brain: the 4:00 piercing is left out, 3:00 and 5:00 are offered.
    const today = (await world.booking.openSlots({ serviceId: 'svc_piercing', artistId: 'art_jun' })).filter((s) => s.startsAt.startsWith('2026-12-05')).map((s) => formatClock(s.startsAt));
    assert.ok(today.includes('3:00 PM') && today.includes('5:00 PM'), today.join(', '));
    assert.ok(!today.includes('4:00 PM'), '4:00 overlaps the 4:15 walk-in hold');
    // What the booking page reads for it: Jun is busy from 4:15, and nothing says who or why.
    const busy = await world.ports.brain.busyTimes({ purpose: 'booking-availability', withStaff: 'Jun' });
    const hold = busy.busy.find((b) => b.startsAt === '2026-12-05T16:15');
    assert.deepEqual(hold, { withStaff: 'Jun', startsAt: '2026-12-05T16:15', durationMin: hold?.durationMin });
    assert.ok(!/walk-in|okafor|0142/i.test(JSON.stringify(busy)));
  });
});

describe('booking page: a walk-in service needs no booking (B9)', () => {
  test('B9: every walk-in service names a studio decision in Brain that says no booking is needed, and dec_healed_checks is the rule of a walk-in service', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const services = await world.booking.services();
    const walkIns = services.filter((s) => s.walkIn);
    assert.ok(walkIns.length > 0, 'the demo studio has a walk-in service');
    for (const scenario of SCENARIOS) {
      const data = buildDataset(scenario);
      for (const service of walkIns) {
        const ruleId = service.walkIn!.ruleId;
        const record = data.records.find((r) => r.id === ruleId);
        assert.ok(record, `[${scenario}] ${service.name}: ${ruleId} is in Brain`);
        assert.equal(record.kind, 'decision', `[${scenario}] ${service.name}: ${ruleId} is a studio decision`);
        assert.equal(record.layer, 'general');
        assert.match(record.body, /do not need a booking|no booking/i, `[${scenario}] ${ruleId} says no booking is needed: "${record.body}"`);
        // A request for it that reaches the desk is answered with that decision, not "we will confirm it".
        const script = data.serviceScripts[service.name];
        assert.ok(script?.ruleIds.includes(ruleId), `[${scenario}] UPLIFT AI answers a request for ${service.name} with ${ruleId}`);
        assert.ok(script?.noBooking, `[${scenario}] and says no booking is needed`);
      }
      // The other way round: every studio decision that says a service needs no booking is the mark of a walk-in service.
      const noBooking = data.records.filter((r) => r.kind === 'decision' && /do not need a booking|no booking/i.test(r.body));
      assert.ok(noBooking.some((r) => r.id === 'dec_healed_checks'), `[${scenario}] dec_healed_checks is in Brain and says no booking is needed`);
      for (const decision of noBooking) {
        assert.ok(walkIns.some((s) => s.walkIn!.ruleId === decision.id), `[${scenario}] ${decision.id} says a service needs no booking, so that service is walk-in on the booking page`);
      }
    }
    assert.deepEqual(
      walkIns.map((s) => [s.id, s.walkIn!.ruleId]),
      [['svc_healed_check', 'dec_healed_checks']],
      'the healed piercing check is walk-in, by the studio decision dec_healed_checks',
    );
    for (const service of services.filter((s) => !s.walkIn)) assert.equal(service.walkIn, null, `${service.name} is booked`);
  });

  test('B9: a walk-in service has no open times, and working that out reads nothing from Brain', async () => {
    const data = buildDataset('default');
    const now = () => data.now;
    const brain = createSampleBrain({ records: data.records, now });
    const motherboard = createSampleMotherboard({ deliveries: data.deliveries, devices: data.devices, connections: data.connections, relationships: data.relationships, now });
    let reads = 0;
    const counted = { busyTimes: (q: Parameters<BrainPort['busyTimes']>[0]) => (reads++, brain.busyTimes(q)) };
    const booking = createSampleBooking({ brain: counted, motherboard, now });
    assert.deepEqual(await booking.openSlots({ serviceId: 'svc_healed_check' }), []);
    assert.deepEqual(await booking.openSlots({ serviceId: 'svc_healed_check', artistId: 'art_jun' }), []);
    assert.equal(reads, 0, 'no busy times are read for a service that has no times');
    assert.ok((await booking.openSlots({ serviceId: 'svc_piercing' })).length > 0, 'a booked service still has times');
    assert.ok(reads > 0);
  });

  test('B9: a message written from the healed piercing check carries the service: on the event, in its summary and in the message as taken; one about nothing in particular carries none', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const text = 'Can I come by at 3?';
    const about = await world.booking.message({ name: 'Kim Ode', contact: '(555) 0123', text, aboutServiceId: 'svc_healed_check' });
    assert.ok(about.ok);
    if (!about.ok) return;
    assert.deepEqual(about.message, { name: 'Kim Ode', contact: '(555) 0123', text, aboutServiceId: 'svc_healed_check' });
    assert.deepEqual(about.event.about, { service: 'Healed piercing check' });
    assert.equal(about.event.summary, 'Message from the booking page about a healed piercing check: ‘Can I come by at 3?’');
    assert.equal('request' in about.event, false, 'a message is not a visit request');
    // The desk lists it with the subject, as a copy.
    const [kept] = (await world.ports.motherboard.listEvents({ role: 'staff', ids: [about.event.id] })).events;
    assert.deepEqual(kept!.about, { service: 'Healed piercing check' });
    // The same words about nothing in particular are another message, with no subject.
    for (const none of [undefined, null]) {
      const plain = await world.booking.message({ name: 'Kim Ode', contact: '(555) 0123', text, aboutServiceId: none });
      assert.ok(plain.ok);
      if (!plain.ok) return;
      assert.notEqual(plain.event.id, about.event.id);
      assert.equal(plain.message.aboutServiceId, null);
      assert.equal('about' in plain.event, false);
      assert.equal(plain.event.summary, 'Message from the booking page: ‘Can I come by at 3?’');
    }
    // Sent again from the healed check, it is the same message, kept once.
    const again = await world.booking.message({ name: 'kim ode', contact: '(555) 0123', text, aboutServiceId: 'svc_healed_check' });
    assert.ok(again.ok && again.duplicate);
    if (!again.ok) return;
    assert.equal(again.event.id, about.event.id);
    assert.deepEqual(again.message, about.message);
  });

  test('B3/B9: a message about a service that is not on the booking page is refused in plain words, and nothing reaches the desk', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const before = (await world.ports.motherboard.listEvents({ role: 'staff' })).events.length;
    for (const id of ['svc_nope', '', 'constructor', 'Healed piercing check']) {
      const result = await world.booking.message({ name: 'Kim Ode', contact: '(555) 0123', text: 'Can I come by?', aboutServiceId: id });
      assert.equal(result.ok, false, JSON.stringify(id));
      if (!result.ok) assert.equal(result.reason, 'The service this message is about is not on this page. Nothing was sent.');
    }
    assert.equal((await world.ports.motherboard.listEvents({ role: 'staff' })).events.length, before);
  });

  test('B9: a request for a walk-in service is refused, with or without a time, and nothing reaches the desk', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const piercing = await firstSlot(world, 'svc_piercing');
    const before = (await world.ports.motherboard.listEvents({ role: 'staff' })).events.length;
    for (const slotId of [null, piercing.id, 'slot_art_jun_202612051200_15']) {
      for (const artistId of [null, 'art_jun']) {
        const result = await world.booking.requestBooking({ serviceId: 'svc_healed_check', artistId, slotId, name: 'Kim Ode', contact: '(555) 0123', note: 'Left helix' });
        assert.equal(result.ok, false, `slot ${slotId}, artist ${artistId}`);
        if (!result.ok) assert.equal(result.reason, 'A healed piercing check needs no booking: come by during open hours. Nothing was sent.');
      }
    }
    // Refused before anything else is checked: a blank name gets the same answer.
    const blank = await world.booking.requestBooking({ serviceId: 'svc_healed_check', artistId: null, slotId: null, name: '', contact: '', note: '' });
    assert.ok(!blank.ok && /needs no booking/.test(blank.reason));
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    assert.equal(events.length, before, 'no booking event was made');
    assert.equal(events.some((e) => e.id.startsWith('evt_bkp_')), false);
    // The piercing time it named is still open to a piercing request.
    assert.ok((await world.booking.openSlots({ serviceId: 'svc_piercing' })).some((s) => s.id === piercing.id));
  });
});

describe('booking page: a request reaches the desk (B1, B2, B3)', () => {
  test('a request becomes a booking-channel intake event with provenance', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const result = await request(world);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.duplicate, false);
    const event = result.event;
    assert.equal(event.channel, 'booking');
    assert.match(event.provenance.sourceId, /^bkp_req_/);
    assert.match(event.id, /^evt_bkp_/);
    assert.ok(event.provenance.observedAt, 'it carries the time it was seen');
    assert.equal(event.provenance.mode, 'demo');
    assert.match(event.provenance.sourceLabel, /demo/i);
    assert.match(event.summary, /booking page/i);
    assert.match(event.summary, /Second lobe/);
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    assert.ok(events.some((e) => e.id === event.id), 'Motherboard holds the event');
  });

  test('B1: a visit request carries what it asks for — service, time, artist and note — and a message carries none', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = (await world.booking.openSlots({ serviceId: 'svc_tattoo_consult' }))[0]!;
    const sent = await world.booking.requestBooking({ serviceId: 'svc_tattoo_consult', artistId: null, slotId: slot.id, name: 'Lena Cruz', contact: '(555) 0199', note: 'Small, on the wrist' });
    assert.ok(sent.ok);
    const [event] = (await world.ports.motherboard.listEvents({ role: 'staff', ids: [sent.event.id] })).events;
    // "Any artist" was pressed: the time is with Mika, but Mika was not asked for.
    assert.deepEqual(event!.request, { service: 'Tattoo consult', startsAt: slot.startsAt, withStaff: null, timeWith: 'Mika', note: 'Small, on the wrist' });
    const any = await world.booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: null, name: 'Ari', contact: 'ari@example.com', note: '' });
    assert.ok(any.ok);
    assert.deepEqual(any.event.request, { service: 'Piercing', startsAt: null, withStaff: null, timeWith: null, note: '' });
    const message = await world.booking.message({ name: 'Ari', contact: 'ari@example.com', text: 'Hello' });
    assert.ok(message.ok);
    assert.equal(message.event.request, undefined);
  });

  test('B1: the artist picked and the artist of the time are kept apart, on the request and in its sentence', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = (await world.booking.openSlots({ serviceId: 'svc_tattoo_consult' }))[0]!;
    const any = await world.booking.requestBooking({ serviceId: 'svc_tattoo_consult', artistId: null, slotId: slot.id, name: 'Lena Cruz', contact: '(555) 0199', note: '' });
    assert.ok(any.ok);
    assert.equal(any.event.request?.withStaff, null, 'Any artist: nobody was picked');
    assert.equal(any.event.request?.timeWith, 'Mika');
    assert.equal(any.event.summary, 'New request from the booking page: tattoo consult, Saturday, Dec 5 at 12:00 PM, any artist. That time is with Mika.');
    // The confirmation shown to the customer says the same.
    assert.equal(any.request.artistId, null);
    const later = (await world.booking.openSlots({ serviceId: 'svc_tattoo_consult', artistId: 'art_mika' }))[0]!;
    const mika = await world.booking.requestBooking({ serviceId: 'svc_tattoo_consult', artistId: 'art_mika', slotId: later.id, name: 'Lena Cruz', contact: '(555) 0199', note: '' });
    assert.ok(mika.ok);
    assert.deepEqual([mika.event.request?.withStaff, mika.event.request?.timeWith], ['Mika', 'Mika']);
    assert.match(mika.event.summary, /, with Mika\.$/);
    const jun = await world.booking.requestBooking({ serviceId: 'svc_piercing', artistId: 'art_jun', slotId: null, name: 'Bo', contact: 'bo@example.com', note: '' });
    assert.ok(jun.ok);
    assert.deepEqual([jun.event.request?.withStaff, jun.event.request?.timeWith], ['Jun', null]);
    assert.equal(jun.event.summary, 'New request from the booking page: piercing, any time that suits the studio, with Jun.');
  });

  test('the same request twice is kept once', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = await firstSlot(world);
    const first = await request(world, { slotId: slot.id });
    const second = await request(world, { slotId: slot.id });
    assert.ok(first.ok && second.ok);
    if (!first.ok || !second.ok) return;
    assert.equal(second.duplicate, true);
    assert.equal(second.event.id, first.event.id);
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    assert.equal(events.filter((e) => e.provenance.sourceId === first.event.provenance.sourceId).length, 1);
  });

  test('missing fields are refused with a reason', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = await firstSlot(world);
    const base: BookingRequestInput = { serviceId: 'svc_piercing', artistId: null, slotId: slot.id, name: 'Lee Demo', contact: '(555) 0100', note: '' };
    for (const patch of [{ serviceId: 'svc_nope' }, { name: '  ' }, { contact: '' }, { slotId: 'slot_gone' }]) {
      const result = await world.booking.requestBooking({ ...base, ...patch });
      assert.equal(result.ok, false, JSON.stringify(patch));
      if (!result.ok) assert.ok(result.reason.length > 5);
    }
  });

  test('a message to the studio is an intake event and refuses an empty text', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const empty = await world.booking.message({ name: 'Lee Demo', contact: '(555) 0100', text: '  ' });
    assert.equal(empty.ok, false);
    const sent = await world.booking.message({ name: 'Lee Demo', contact: '(555) 0100', text: 'Do you pierce on Sundays?' });
    assert.equal(sent.ok, true);
    if (sent.ok) {
      assert.match(sent.event.provenance.sourceId, /^bkp_msg_/);
      assert.match(sent.event.id, /^evt_bkm_/);
    }
  });

  test('B2: two different customers never share a source ID (the old 24-bit hash merged Ben Kim and Ana Lee)', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const base: BookingRequestInput = { serviceId: 'svc_piercing', artistId: null, slotId: null, name: '', contact: '', note: '' };
    const ben = await world.booking.requestBooking({ ...base, name: 'Ben Kim', contact: '(555) 00400' });
    const ana = await world.booking.requestBooking({ ...base, name: 'Ana Lee', contact: '(555) 00729' });
    assert.ok(ben.ok && ana.ok);
    if (!ben.ok || !ana.ok) return;
    assert.equal(ana.duplicate, false, 'Ana Lee is not told she already sent this');
    assert.notEqual(ana.requestId, ben.requestId);
    assert.notEqual(ana.event.id, ben.event.id);
    for (const r of [ben, ana]) {
      assert.match(r.event.provenance.sourceId, /^bkp_req_\d+$/, 'a sequential ID, not a hash');
      assert.match(r.event.id, /^evt_bkp_\d+$/);
    }
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    const booking = events.filter((e) => e.id.startsWith('evt_bkp_'));
    assert.deepEqual(booking.map((e) => e.from.displayName).sort(), ['Ana Lee', 'Ben Kim']);
    assert.ok(booking.every((e) => e.deliveries === 1));
  });

  test('B2: content is compared field by field, so moving a character between fields is a different request', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const base: BookingRequestInput = { serviceId: 'svc_piercing', artistId: null, slotId: null, name: '', contact: '', note: '' };
    const a = await world.booking.requestBooking({ ...base, name: 'Lee|Demo', contact: '0100' });
    const b = await world.booking.requestBooking({ ...base, name: 'Lee', contact: 'Demo|0100' });
    assert.ok(a.ok && b.ok);
    if (a.ok && b.ok) {
      assert.equal(b.duplicate, false);
      assert.notEqual(a.requestId, b.requestId);
    }
  });

  test('B2: the same request again keeps its ID; letter case and spacing in the name do not make a new one', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const base: BookingRequestInput = { serviceId: 'svc_piercing', artistId: null, slotId: null, name: 'Lee Demo', contact: '(555) 0100', note: 'Second lobe' };
    const first = await world.booking.requestBooking(base);
    const again = await world.booking.requestBooking({ ...base, name: '  lee   demo ' });
    assert.ok(first.ok && again.ok);
    if (!first.ok || !again.ok) return;
    assert.equal(again.duplicate, true);
    assert.equal(again.requestId, first.requestId);
    assert.equal(again.request.name, 'Lee Demo', 'the request comes back as the desk has it');
  });

  test('B7: the same message again comes back as first taken, so the confirmation and the desk agree on the name', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const first = await world.booking.message({ name: 'Desk Match', contact: 'desk@example.com', text: 'Can I bring a friend?' });
    const again = await world.booking.message({ name: '  DESK   MATCH ', contact: 'DESK@example.com', text: 'Can I bring a friend?' });
    assert.ok(first.ok && again.ok);
    if (!first.ok || !again.ok) return;
    assert.deepEqual(first.message, { name: 'Desk Match', contact: 'desk@example.com', text: 'Can I bring a friend?', aboutServiceId: null });
    assert.equal(again.duplicate, true);
    assert.equal(again.requestId, first.requestId);
    assert.deepEqual(again.message, first.message, 'the message comes back as the desk has it, not as just typed');
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    const kept = events.find((e) => e.id === first.event.id);
    assert.equal(kept?.from.displayName, again.message.name);
    assert.equal(kept?.from.handle, again.message.contact);
  });

  test('B2: messages get their own sequential IDs; the same message twice is kept once', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const one = await world.booking.message({ name: 'Ben Kim', contact: '(555) 00400', text: 'Do you pierce on Sundays?' });
    const two = await world.booking.message({ name: 'Ana Lee', contact: '(555) 00729', text: 'Do you pierce on Sundays?' });
    const again = await world.booking.message({ name: 'Ben Kim', contact: '(555) 00400', text: 'Do you pierce on Sundays?' });
    assert.ok(one.ok && two.ok && again.ok);
    if (!one.ok || !two.ok || !again.ok) return;
    assert.match(one.requestId, /^bkp_msg_\d+$/);
    assert.match(one.event.id, /^evt_bkm_\d+$/);
    assert.notEqual(two.requestId, one.requestId);
    assert.equal(two.duplicate, false);
    assert.equal(again.duplicate, true);
    assert.equal(again.requestId, one.requestId);
  });

  test('B1: a quotation inside a summary takes single curly quotes, so the desk’s own “…” around the summary reads as one quote', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const asked = await world.booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: null, name: 'Lee Demo', contact: '(555) 0100', note: 'Second lobe' });
    const said = await world.booking.message({ name: 'Lee Demo', contact: '(555) 0100', text: 'Can I bring a friend?' });
    assert.ok(asked.ok && said.ok);
    if (!asked.ok || !said.ok) return;
    assert.equal(asked.event.summary, 'New request from the booking page: piercing, any time that suits the studio. Note: ‘Second lobe’');
    assert.equal(said.event.summary, 'Message from the booking page: ‘Can I bring a friend?’');
    for (const summary of [asked.event.summary, said.event.summary]) {
      assert.doesNotMatch(summary, /[“”]/, 'no double quotes inside, so “…” around the summary never doubles up');
    }
  });

  test('B1: what the booking page sends comes by its own route, not through the booking app’s connection', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const mapBefore = await world.ports.motherboard.system('owner');
    assert.ok(mapBefore.ok);
    if (!mapBefore.ok) return;
    const bookingApp = mapBefore.value.connections.find((c) => c.channels.includes('booking'));
    assert.ok(bookingApp, 'the demo map has the booking app’s connection');
    const asked = await request(world);
    const said = await world.booking.message({ name: 'Lee Demo', contact: '(555) 0100', text: 'Do you pierce on Sundays?' });
    assert.ok(asked.ok && said.ok);
    if (!asked.ok || !said.ok) return;
    for (const event of [asked.event, said.event]) {
      assert.equal(event.connectionId, BOOKING_PAGE_ROUTE);
      assert.equal(event.provenance.sourceLabel, 'Booking page (demo)');
    }
    const mapAfter = await world.ports.motherboard.system('owner');
    assert.ok(mapAfter.ok);
    if (!mapAfter.ok) return;
    assert.ok(!mapAfter.value.connections.some((c) => c.id === BOOKING_PAGE_ROUTE), 'the booking page is not a connection on the map');
    const after = mapAfter.value.connections.find((c) => c.id === bookingApp.id)!;
    assert.equal(after.lastEventAt, bookingApp.lastEventAt, 'the booking app’s last event does not move for the booking page');
    const { events } = await world.ports.motherboard.listEvents({ role: 'owner' });
    const throughApp = events.filter((e) => e.connectionId === bookingApp.id);
    assert.ok(throughApp.length > 0);
    assert.ok(throughApp.every((e) => !e.provenance.sourceId.startsWith('bkp_')), 'only the booking app’s own events came through its connection');
  });

  test('a request shows on a desk that is already open, marked unseen', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const desk = deskOn(world);
    await desk.init();
    const result = await request(world);
    assert.ok(result.ok);
    await tick(20);
    const state = desk.getState();
    if (result.ok) {
      assert.equal(state.events[0].id, result.event.id);
      assert.ok(state.unseenEventIds.includes(result.event.id));
    }
    desk.dispose();
  });
});

describe('booking page: the customer and the desk agree on the time and the artist (B7)', () => {
  const artistName = (id: string) => (id === 'art_jun' ? 'Jun' : id === 'art_mika' ? 'Mika' : id);

  test('the request comes back as the desk has it: the same time and the same artist', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = await firstSlot(world);
    const result = await request(world, { slotId: slot.id });
    assert.ok(result.ok);
    if (!result.ok) return;
    assert.deepEqual(result.request.slot, slot);
    assert.equal(result.request.artistId, null);
    assert.equal(result.request.serviceId, 'svc_piercing');
    // "Any artist" was pressed, as the customer is told: "Any artist (that time is with Jun)".
    assert.match(result.event.summary, new RegExp(`at ${formatClock(slot.startsAt)}, any artist\\. That time is with ${artistName(slot.artistId)}\\.`));
    assert.doesNotMatch(result.event.summary, /, with \w+\./, 'the desk is not told an artist was asked for');
  });

  test('without a time, the request and the desk both say any time', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const result = await request(world, { slotId: null });
    assert.ok(result.ok);
    if (!result.ok) return;
    assert.equal(result.request.slot, null);
    assert.match(result.event.summary, /any time that suits the studio/);
  });

  test('a different request for a time already requested is refused, and the desk keeps the first', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = await firstSlot(world);
    const first = await request(world, { slotId: slot.id, note: 'Left lobe' });
    assert.ok(first.ok);
    // The same customer, the same time, only the note changed: before, the desk got "any time" with no artist.
    const changed = await request(world, { slotId: slot.id, note: 'Left lobe, and a second hole' });
    assert.equal(changed.ok, false);
    if (!changed.ok) assert.match(changed.reason, /just requested\. Choose another/);
    const other = await request(world, { slotId: slot.id, name: 'Rae Okafor', contact: '(555) 0142' });
    assert.equal(other.ok, false, 'another customer cannot take the same time either');
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    const booking = events.filter((e) => e.id.startsWith('evt_bkp_'));
    assert.equal(booking.length, 1);
    assert.ok(!booking.some((e) => /any time that suits the studio/.test(e.summary)));
  });

  test('the same request again is already sent, and still carries the time and the artist', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = await firstSlot(world);
    const first = await request(world, { slotId: slot.id });
    const again = await request(world, { slotId: slot.id });
    assert.ok(first.ok && again.ok);
    if (!first.ok || !again.ok) return;
    assert.equal(again.duplicate, true);
    assert.deepEqual(again.request, first.request);
    assert.deepEqual(again.request.slot, slot);
    assert.equal(again.event.summary, first.event.summary);
  });

  test('two different requests for one open time at the same moment: one is taken, the other refused', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slot = await firstSlot(world);
    const results = await Promise.all([
      request(world, { slotId: slot.id, name: 'Lee Demo' }),
      request(world, { slotId: slot.id, name: 'Rae Okafor', contact: '(555) 0142' }),
    ]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    assert.equal(events.filter((e) => e.id.startsWith('evt_bkp_')).length, 1);
  });

  test('a request for a chosen artist names that artist on both sides', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const slots = await world.booking.openSlots({ serviceId: 'svc_tattoo_consult', artistId: 'art_mika' });
    const result = await world.booking.requestBooking({
      serviceId: 'svc_tattoo_consult',
      artistId: 'art_mika',
      slotId: slots[0].id,
      name: 'Lee Demo',
      contact: '(555) 0100',
      note: '',
    });
    assert.ok(result.ok);
    if (!result.ok) return;
    assert.equal(result.request.artistId, 'art_mika');
    assert.equal(result.request.slot?.artistId, 'art_mika');
    assert.match(result.event.summary, /with Mika\./);
  });
});

describe('booking page: prepaid cards stay on the page (B5)', () => {
  test('cards start locked; activating one changes the summary and nothing goes out', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const desk = deskOn(world);
    await desk.init();
    const cards = await world.booking.cards();
    assert.equal(cards.length, 5);
    assert.ok(cards.every((c) => c.state === 'locked'));
    const before = await world.booking.summary();
    assert.deepEqual(before, { active: 0, total: 5, spendableCents: 0 });
    const uplift = cards.find((c) => c.label === 'UPLIFT');
    assert.ok(uplift);
    const result = await world.booking.activateCard(uplift!.id);
    assert.equal(result.ok, true);
    const after = await world.booking.summary();
    assert.equal(after.active, 1);
    assert.equal(after.spendableCents, uplift!.balanceCents);
    const again = await world.booking.activateCard(uplift!.id);
    assert.equal(again.ok, true, 'activating twice is harmless');
    assert.equal((await world.booking.summary()).active, 1);
    assert.equal((await world.booking.activateCard('card_nope')).ok, false);
    assert.equal(desk.getState().outboundAttempts, 0);
    desk.dispose();
  });
});

describe('review book (B6)', () => {
  test('copies in, copies out; save replaces by ID; new IDs are unique', () => {
    const world = createDemoWorld({ scenario: 'default' });
    const book = createReviewBook(world.proposals);
    const list = book.all();
    assert.equal(list.length, world.proposals.length);
    list[0].title = 'changed outside';
    assert.notEqual(book.all()[0].title, 'changed outside');
    let calls = 0;
    const stop = book.subscribe(() => (calls += 1));
    book.save({ ...book.all()[0], status: 'approved' });
    assert.equal(book.all()[0].status, 'approved');
    assert.equal(book.all().length, world.proposals.length);
    assert.equal(calls, 1);
    stop();
    book.save({ ...book.all()[0], status: 'dismissed' });
    assert.equal(calls, 1, 'unsubscribed listeners are not called');
    const a = book.nextId();
    const b = book.nextId();
    assert.notEqual(a, b);
  });
});

describe('one studio, many screens (B6)', () => {
  for (const scenario of SCENARIOS) {
    test(`${scenario}: a check-in and a decision on one screen show on the other`, async () => {
      const world = createDemoWorld({ scenario, aiDelayMs: 0 });
      const desk = deskOn(world);
      const phone = deskOn(world);
      await desk.init();
      await phone.init();
      const changes: WorldChange[] = [];
      const stop = world.onChange((c) => changes.push(c));

      const visit = desk.getState().visits.find((v) => v.status === 'expected');
      if (visit) {
        await desk.checkIn(visit.id);
        await tick(20);
        assert.equal(phone.getState().visits.find((v) => v.id === visit.id)?.status, 'arrived');
        assert.ok(changes.includes('visits'));
      }

      const waiting = phone.getState().proposals.find((p) => p.status === 'queued');
      if (waiting) {
        await phone.decide(waiting.id, 'approve', 'Fine');
        await tick(20);
        assert.equal(desk.getState().proposals.find((p) => p.id === waiting.id)?.status, 'approved');
        assert.ok(changes.includes('decisions'));
      }
      assert.equal(desk.getState().outboundAttempts + phone.getState().outboundAttempts, 0);
      stop();
      desk.dispose();
      phone.dispose();
    });
  }

  test('the photo delivered twice emits one records change', async () => {
    const world = createDemoWorld({ scenario: 'default' });
    const changes: WorldChange[] = [];
    world.onChange((c) => changes.push(c));
    world.deliverPhoto();
    world.deliverPhoto();
    await tick(10);
    assert.equal(changes.filter((c) => c === 'records').length <= 1, true);
  });
});
