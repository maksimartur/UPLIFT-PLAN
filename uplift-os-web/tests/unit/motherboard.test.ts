/**
 * MOTHERBOARD — tested only through MotherboardPort (src/seams/motherboard.ts), against the
 * sample implementation in src/sample/sample-motherboard.ts.
 *
 * Requirements defended here:
 *   R1  every intake event keeps its source ID, source label, observed/checked times, recorder and mode
 *   R2  dedupe by source ID, never by name; a repeat is counted, never a second row, never a silent merge
 *   R4  the system map is owner-only at the port; staff get plain notices; metrics are never estimated;
 *       connected / stale / offline / unknown can be told apart
 *   R7  the port has no way to send, restart or reconnect anything
 *   R10 every scenario is coherent as seen through the port
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createStore } from '../../src/core/store.ts';
import { formatClock, fromMinutes, toMinutes } from '../../src/core/time.ts';
import type { ConnState, Role } from '../../src/core/types.ts';
import { BOOKING_PAGE_ROUTE } from '../../src/seams/booking.ts';
import { CHANNELS } from '../../src/seams/motherboard.ts';
import type {
  Channel,
  Connection,
  ConnectionNotice,
  DeliveryOutcome,
  Device,
  IntakeDelivery,
  IntakeEvent,
  MotherboardPort,
  SystemMap,
} from '../../src/seams/motherboard.ts';
import { buildDataset, DEMO_NOW, DEMO_OWNER, DEMO_STAFF, PHOTO_EVENT_ID, SCENARIOS } from '../../src/sample/data.ts';
import type { Scenario } from '../../src/sample/data.ts';
import { createSampleMotherboard } from '../../src/sample/sample-motherboard.ts';
import { createDemoWorld } from '../../src/sample/world.ts';
import type { DemoWorld } from '../../src/sample/world.ts';

/* ------------------------------------------------------------------ helpers */

const ROLES: Role[] = ['staff', 'owner'];
const ALL_STATES: ConnState[] = ['connected', 'offline', 'stale', 'unknown'];
const PROVENANCE_FIELDS = ['sourceId', 'sourceLabel', 'observedAt', 'checkedAt', 'recordedBy', 'mode'] as const;

function demo(scenario: Scenario): DemoWorld {
  return createDemoWorld({ scenario, aiDelayMs: 0 });
}

/** A Motherboard with nothing in it: no events, no connections, no devices. */
function emptyBoard(): MotherboardPort {
  return createSampleMotherboard({ deliveries: [], devices: [], connections: [], relationships: [], now: () => DEMO_NOW });
}

interface DeliveryOverrides extends Partial<Omit<IntakeDelivery, 'provenance'>> {
  sourceId?: string;
  observedAt?: string;
  checkedAt?: string;
}

/** A well-formed raw delivery. Every call returns a fresh object. */
function delivery(over: DeliveryOverrides = {}): IntakeDelivery {
  const { sourceId, observedAt, checkedAt, ...rest } = over;
  return {
    id: 'evt_test_a',
    channel: 'text',
    connectionId: 'con_studio_line',
    from: { displayName: 'Test Sender', handle: '(555) 0100', personId: null },
    summary: 'hello',
    attachment: null,
    linkedRecordIds: [],
    ...rest,
    provenance: {
      sourceId: sourceId ?? 'src_test_a',
      sourceLabel: 'Text message, studio line',
      observedAt: observedAt ?? DEMO_NOW,
      checkedAt: checkedAt ?? observedAt ?? DEMO_NOW,
      recordedBy: 'Test reader',
      mode: 'demo',
    },
  };
}

function isStamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  return fromMinutes(toMinutes(value)) === value;
}

/** Everything R1 asks of a provenance block. Returns plain-language problems; empty means fine. */
function provenanceProblems(owner: string, provenance: unknown, now: string = DEMO_NOW): string[] {
  if (!provenance || typeof provenance !== 'object') return [`${owner}: has no provenance at all`];
  const p = provenance as Record<string, unknown>;
  const problems: string[] = [];
  for (const key of ['sourceId', 'sourceLabel', 'recordedBy']) {
    if (typeof p[key] !== 'string' || (p[key] as string).trim().length === 0) problems.push(`${owner}: ${key} is missing or blank`);
  }
  for (const key of ['observedAt', 'checkedAt']) {
    if (!isStamp(p[key])) problems.push(`${owner}: ${key} is not a studio timestamp (${String(p[key])})`);
  }
  if (p.mode !== 'demo' && p.mode !== 'live') problems.push(`${owner}: mode is ${String(p.mode)}, not demo or live`);
  if (isStamp(p.observedAt) && isStamp(p.checkedAt)) {
    if (p.checkedAt < p.observedAt) problems.push(`${owner}: checked (${p.checkedAt}) before it was observed (${p.observedAt})`);
    if (p.checkedAt > now) problems.push(`${owner}: checked in the future (${p.checkedAt})`);
  }
  return problems;
}

async function listed(mb: MotherboardPort, role: Role = 'staff'): Promise<IntakeEvent[]> {
  return (await mb.listEvents({ role })).events;
}

async function ownerMap(mb: MotherboardPort): Promise<SystemMap> {
  const result = await mb.system('owner');
  assert.equal(result.ok, true, 'the owner must be given the system map');
  if (!result.ok) throw new Error('unreachable');
  return result.value;
}

/** Every string anywhere inside a value. */
function strings(value: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(value);
  return out;
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function byObservedDescending(events: IntakeEvent[]): boolean {
  for (let i = 1; i < events.length; i++) {
    if (events[i - 1]!.provenance.observedAt < events[i]!.provenance.observedAt) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ R1 */

describe('Motherboard · R1 provenance on every intake event', () => {
  for (const scenario of SCENARIOS) {
    test(`R1: [${scenario}] every listed event keeps source ID, label, times, recorder and mode — before and after the photo arrives`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      for (const phase of ['seeded', 'after the photo'] as const) {
        if (phase === 'after the photo') world.deliverPhoto();
        for (const role of ROLES) {
          const result = await mb.listEvents({ role });
          assert.equal(result.mode, 'demo', 'this build only produces demo data');
          assert.equal(result.checkedAt, DEMO_NOW);
          const problems = result.events.flatMap((e) => provenanceProblems(`${phase}/${role}/${e.id}`, e.provenance));
          assert.deepEqual(problems, []);
          for (const event of result.events) {
            assert.ok(typeof event.id === 'string' && event.id.length > 0, 'an event has a stable ID');
            assert.equal(event.provenance.mode, 'demo');
            assert.ok(Number.isInteger(event.deliveries) && event.deliveries >= 1, `${event.id}: deliveries is a positive whole number`);
            assert.ok(CHANNELS.includes(event.channel), `${event.id}: channel ${event.channel} is one of the five`);
          }
          const ids = result.events.map((e) => e.id);
          const sourceIds = result.events.map((e) => e.provenance.sourceId);
          assert.equal(new Set(ids).size, ids.length, 'no event ID appears twice');
          assert.equal(new Set(sourceIds).size, sourceIds.length, 'no source ID appears twice');
        }
      }
    });
  }

  test('R1: the outcome handed back on delivery — first time and repeat — carries the whole event with its provenance', () => {
    const world = demo('duplicate');
    const photo = buildDataset('duplicate').photo;
    const outcomes = world.deliverPhoto();
    assert.equal(outcomes.length, 2);
    for (const outcome of outcomes) {
      assert.deepEqual(provenanceProblems(`${outcome.outcome}/${outcome.event.id}`, outcome.event.provenance), []);
      assert.equal(outcome.event.id, PHOTO_EVENT_ID);
      assert.equal(outcome.event.provenance.sourceId, photo.provenance.sourceId);
      assert.equal(outcome.event.provenance.sourceLabel, photo.provenance.sourceLabel);
      assert.equal(outcome.event.provenance.recordedBy, photo.provenance.recordedBy);
      assert.equal(outcome.event.provenance.observedAt, photo.provenance.observedAt);
    }
  });

  test('R1: what is listed is what was delivered — no field of the event or its provenance is dropped or rewritten', async () => {
    const mb = emptyBoard();
    const make = (): IntakeDelivery =>
      delivery({
        id: 'evt_full',
        channel: 'photo',
        sourceId: 'src_full',
        observedAt: '2026-12-05T09:15',
        checkedAt: '2026-12-05T09:20',
        from: { displayName: 'Åsa Öberg', handle: '@asa', personId: 'psn_x' },
        summary: 'Reference “quoted” — with ünïcode',
        attachment: { kind: 'photo', alt: 'A line drawing', demoArt: 'forearm-script' },
        linkedRecordIds: ['apt_x', 'psn_x'],
      });
    const outcome = mb.deliver(make());
    const [event] = await listed(mb);
    const expected = make() as unknown as Record<string, unknown>;
    for (const where of [event, outcome.event] as unknown as Array<Record<string, unknown>>) {
      for (const key of Object.keys(expected)) assert.deepEqual(where[key], expected[key], `${key} survives delivery unchanged`);
      assert.equal(where.deliveries, 1);
    }
  });

  test('R1: a repeat moves the checked time forward to the newest confirmation and never touches the observed time', async () => {
    const mb = emptyBoard();
    mb.deliver(delivery({ sourceId: 'src_a', observedAt: '2026-12-05T10:00', checkedAt: '2026-12-05T10:01' }));
    mb.deliver(delivery({ sourceId: 'src_a', observedAt: '2026-12-05T10:30', checkedAt: '2026-12-05T10:40' }));
    const [event] = await listed(mb);
    assert.equal(event!.provenance.observedAt, '2026-12-05T10:00', 'first observation is kept');
    assert.equal(event!.provenance.checkedAt, '2026-12-05T10:40', 'last confirmation is shown');
    assert.deepEqual(provenanceProblems('repeat', event!.provenance), []);
  });

  test('R1: a late repeat carrying an OLDER checked time does not move "last checked" backwards', async () => {
    const mb = emptyBoard();
    mb.deliver(delivery({ sourceId: 'src_a', observedAt: '2026-12-05T10:30', checkedAt: '2026-12-05T10:44' }));
    // An out-of-order retry of the same message, stamped before the confirmation UPLIFT already holds.
    const repeat = mb.deliver(delivery({ sourceId: 'src_a', observedAt: '2026-12-05T10:30', checkedAt: '2026-12-05T10:31' }));
    assert.equal(repeat.outcome, 'duplicate');
    const [event] = await listed(mb);
    assert.equal(event!.deliveries, 2);
    assert.equal(
      event!.provenance.checkedAt,
      '2026-12-05T10:44',
      'checkedAt is "when UPLIFT last confirmed it against the source" — an older stamp arriving late must not replace a newer one',
    );
  });

  test('R1: a delivery with no provenance at all is turned away when the board already holds events', async () => {
    const world = demo('default');
    const mb = world.ports.motherboard;
    const bad = { ...delivery({ id: 'evt_no_prov' }) } as Record<string, unknown>;
    delete bad.provenance;
    try {
      mb.deliver(bad as unknown as IntakeDelivery);
    } catch {
      /* refusing by throwing is acceptable */
    }
    const events = await listed(mb);
    assert.equal(events.some((e) => e.id === 'evt_no_prov'), false);
    assert.deepEqual(events.flatMap((e) => provenanceProblems(e.id, e.provenance)), []);
    // and the board still works
    assert.equal(mb.deliver(delivery({ id: 'evt_ok', sourceId: 'src_ok' })).outcome, 'added');
  });

  test('R1: a delivery with no provenance at all never becomes a listed event on an empty board, and cannot poison later deliveries', async () => {
    const mb = emptyBoard();
    const bad = { ...delivery({ id: 'evt_no_prov' }) } as Record<string, unknown>;
    delete bad.provenance;
    try {
      mb.deliver(bad as unknown as IntakeDelivery);
    } catch {
      /* refusing by throwing is acceptable */
    }
    const problems: string[] = [];
    const events = await listed(mb);
    for (const event of events) problems.push(...provenanceProblems(`listed ${event.id}`, event.provenance));
    try {
      const outcome = mb.deliver(delivery({ id: 'evt_ok', sourceId: 'src_ok' }));
      if (outcome.outcome !== 'added') problems.push(`a good delivery afterwards was reported as ${outcome.outcome}`);
    } catch (error) {
      problems.push(`a good delivery afterwards threw: ${String(error)}`);
    }
    assert.deepEqual(problems, []);
  });

  test('R1: a delivery with a blank or missing provenance field is refused, not listed', async () => {
    const letThrough: string[] = [];
    for (const field of PROVENANCE_FIELDS) {
      for (const variant of ['blank', 'missing'] as const) {
        const mb = emptyBoard();
        const bad = delivery({ id: 'evt_bad', sourceId: 'src_bad' });
        const provenance = bad.provenance as unknown as Record<string, unknown>;
        if (variant === 'blank') provenance[field] = '';
        else delete provenance[field];
        try {
          mb.deliver(bad);
        } catch {
          /* refusing by throwing is acceptable */
        }
        const events = await listed(mb);
        if (events.some((e) => provenanceProblems(e.id, e.provenance).length > 0)) letThrough.push(`${field} ${variant}`);
      }
    }
    assert.deepEqual(letThrough, [], 'these incomplete deliveries were accepted and are now shown as events without full provenance');
  });
});

describe('Motherboard · R1 a visit request’s detail travels with its event', () => {
  test('R1: what a visit request asks for is kept with the event, as a copy; malformed detail is refused, not listed', async () => {
    const mb = emptyBoard();
    const request = { service: 'Tattoo consult', startsAt: '2026-12-05T12:00', withStaff: 'Mika', timeWith: 'Mika', note: '' };
    const good = { ...delivery({ id: 'evt_req', sourceId: 'src_req' }), channel: 'booking' as const, request };
    assert.equal(mb.deliver(good).outcome, 'added');
    request.withStaff = 'changed after delivery';
    const [kept] = (await mb.listEvents({ role: 'staff', ids: ['evt_req'] })).events;
    assert.deepEqual(kept!.request, { service: 'Tattoo consult', startsAt: '2026-12-05T12:00', withStaff: 'Mika', timeWith: 'Mika', note: '' });
    // Every other event carries none.
    assert.equal(mb.deliver(delivery({ id: 'evt_plain', sourceId: 'src_plain' })).outcome, 'added');
    const [plain] = (await mb.listEvents({ role: 'staff', ids: ['evt_plain'] })).events;
    assert.equal('request' in plain!, false);

    const letThrough: string[] = [];
    const base = { service: 'Tattoo consult', startsAt: '2026-12-05T12:00', withStaff: 'Mika', timeWith: 'Mika', note: '' };
    const bad: unknown[] = [
      null,
      'Tattoo consult',
      { ...base, service: '' },
      { ...base, startsAt: 'noon' },
      { ...base, startsAt: '2026-02-30T12:00' },
      { ...base, withStaff: 7 },
      { service: 'Tattoo consult', startsAt: null, withStaff: null, timeWith: null },
      // The artist picked and the artist of the time are both said, and must agree with each other and the time.
      { service: 'Tattoo consult', startsAt: '2026-12-05T12:00', withStaff: null, note: '' },
      { ...base, timeWith: 7 },
      { ...base, timeWith: '  ' },
      { ...base, withStaff: '' },
      { ...base, startsAt: null, withStaff: null },
      { ...base, withStaff: 'Jun' },
    ];
    for (const [i, detail] of bad.entries()) {
      const board = emptyBoard();
      try {
        board.deliver({ ...delivery({ id: `evt_bad_${i}`, sourceId: `src_bad_${i}` }), request: detail } as unknown as IntakeDelivery);
      } catch {
        /* refusing by throwing is acceptable */
      }
      if ((await listed(board)).length > 0) letThrough.push(JSON.stringify(detail));
    }
    assert.deepEqual(letThrough, [], 'these malformed request details were accepted');
    // Leaving it to the studio is a well-formed request: no time, no artist.
    const open = emptyBoard();
    assert.equal(open.deliver({ ...delivery({ id: 'evt_open', sourceId: 'src_open' }), request: { service: 'Piercing', startsAt: null, withStaff: null, timeWith: null, note: 'Second lobe' } }).outcome, 'added');
    // So is any artist at a time that is with Mika, and Jun asked for with the time left to the studio.
    assert.equal(open.deliver({ ...delivery({ id: 'evt_any', sourceId: 'src_any' }), request: { ...base, withStaff: null } }).outcome, 'added');
    assert.equal(open.deliver({ ...delivery({ id: 'evt_jun', sourceId: 'src_jun' }), request: { ...base, service: 'Piercing', startsAt: null, withStaff: 'Jun', timeWith: null } }).outcome, 'added');
    const [any] = (await open.listEvents({ role: 'staff', ids: ['evt_any'] })).events;
    assert.deepEqual(any!.request, { service: 'Tattoo consult', startsAt: '2026-12-05T12:00', withStaff: null, timeWith: 'Mika', note: '' });
  });
});

describe('Motherboard · R1 what a booking-page message is about travels with its event', () => {
  test('R1: the service a message is about is kept with the event, as a copy; a malformed subject, or one on a visit request, is refused, not listed', async () => {
    const mb = emptyBoard();
    const about = { service: 'Healed piercing check' };
    assert.equal(mb.deliver({ ...delivery({ id: 'evt_msg', sourceId: 'src_msg' }), channel: 'booking' as const, about }).outcome, 'added');
    about.service = 'changed after delivery';
    const [kept] = (await mb.listEvents({ role: 'staff', ids: ['evt_msg'] })).events;
    assert.deepEqual(kept!.about, { service: 'Healed piercing check' });
    assert.equal('request' in kept!, false);
    // Every other event carries none.
    assert.equal(mb.deliver(delivery({ id: 'evt_plain', sourceId: 'src_plain' })).outcome, 'added');
    const [plain] = (await mb.listEvents({ role: 'staff', ids: ['evt_plain'] })).events;
    assert.equal('about' in plain!, false);

    const request = { service: 'Piercing', startsAt: null, withStaff: null, timeWith: null, note: '' };
    const letThrough: string[] = [];
    const bad: Array<Record<string, unknown>> = [
      { about: null },
      { about: 'Healed piercing check' },
      { about: {} },
      { about: { service: '' } },
      { about: { service: '   ' } },
      { about: { service: 7 } },
      // One event is a message about a service or a visit request, never both.
      { about: { service: 'Healed piercing check' }, request },
    ];
    for (const [i, extra] of bad.entries()) {
      const board = emptyBoard();
      try {
        board.deliver({ ...delivery({ id: `evt_bad_${i}`, sourceId: `src_bad_${i}` }), ...extra } as unknown as IntakeDelivery);
      } catch {
        /* refusing by throwing is acceptable */
      }
      if ((await listed(board)).length > 0) letThrough.push(JSON.stringify(extra));
    }
    assert.deepEqual(letThrough, [], 'these malformed subjects were accepted');
  });
});

/* ------------------------------------------------------------------ R2 */

describe('Motherboard · R2 dedupe by source ID', () => {
  test('R2: same source ID delivered twice is one event, and the repeat is counted', async () => {
    const mb = emptyBoard();
    const first = mb.deliver(delivery({ id: 'evt_a', sourceId: 'src_a' }));
    const second = mb.deliver(delivery({ id: 'evt_a', sourceId: 'src_a' }));
    assert.equal(first.outcome, 'added');
    assert.equal(first.event.deliveries, 1);
    assert.equal(second.outcome, 'duplicate');
    assert.equal(second.event.deliveries, 2);
    assert.equal(second.event.id, first.event.id);
    const events = await listed(mb);
    assert.equal(events.length, 1);
    assert.equal(events[0]!.deliveries, 2);
    assert.equal(events[0]!.provenance.sourceId, 'src_a');
  });

  test('R2: a subscriber is told "added" once and "duplicate" for every repeat — never "added" twice', () => {
    const mb = emptyBoard();
    const heard: Array<[string, number]> = [];
    mb.subscribe((o) => heard.push([o.outcome, o.event.deliveries]));
    mb.deliver(delivery({ sourceId: 'src_a' }));
    mb.deliver(delivery({ sourceId: 'src_a' }));
    mb.deliver(delivery({ sourceId: 'src_a' }));
    assert.deepEqual(heard, [
      ['added', 1],
      ['duplicate', 2],
      ['duplicate', 3],
    ]);
  });

  test('R2: every repeat is counted exactly — 25 deliveries of one source ID is one row showing 25', async () => {
    const mb = emptyBoard();
    const outcomes: string[] = [];
    for (let i = 0; i < 25; i++) outcomes.push(mb.deliver(delivery({ sourceId: 'src_many' })).outcome);
    assert.equal(outcomes.filter((o) => o === 'added').length, 1);
    assert.equal(outcomes.filter((o) => o === 'duplicate').length, 24);
    const events = await listed(mb);
    assert.equal(events.length, 1);
    assert.equal(events[0]!.deliveries, 25);
  });

  test("R2: ['duplicate'] the photo delivered twice is one row, counted twice; a third and fourth delivery still add no row", async () => {
    const world = demo('duplicate');
    const mb = world.ports.motherboard;
    const heard: string[] = [];
    mb.subscribe((o) => heard.push(o.outcome));
    const before = (await listed(mb)).length;

    const outcomes = world.deliverPhoto();
    assert.deepEqual(outcomes.map((o) => o.outcome), ['added', 'duplicate']);
    assert.deepEqual(outcomes.map((o) => o.event.deliveries), [1, 2]);
    let photos = (await listed(mb)).filter((e) => e.id === PHOTO_EVENT_ID);
    assert.equal(photos.length, 1);
    assert.equal(photos[0]!.deliveries, 2);
    assert.equal((await listed(mb)).length, before + 1);

    const again = world.deliverPhoto();
    assert.deepEqual(again.map((o) => o.outcome), ['duplicate', 'duplicate']);
    photos = (await mb.listEvents({ role: 'staff', channel: 'photo' })).events;
    assert.equal(photos.length, 1);
    assert.equal(photos[0]!.deliveries, 4);
    assert.equal((await listed(mb)).length, before + 1);
    assert.deepEqual(heard, ['added', 'duplicate', 'duplicate', 'duplicate']);
  });

  for (const scenario of SCENARIOS) {
    test(`R2: [${scenario}] delivering the photo again later (same source ID) never adds a second row`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      const expected = buildDataset(scenario).photoDeliveries;
      world.deliverPhoto();
      const once = await listed(mb);
      world.deliverPhoto();
      world.deliverPhoto();
      const thrice = await listed(mb);
      assert.equal(thrice.length, once.length);
      if (expected === 0) {
        assert.equal(thrice.find((e) => e.id === PHOTO_EVENT_ID), undefined, 'where the photo does not come through, delivering it again adds nothing either');
        return;
      }
      const photo = thrice.find((e) => e.id === PHOTO_EVENT_ID)!;
      assert.equal(photo.deliveries, expected * 3);
      assert.equal(thrice.filter((e) => e.provenance.sourceId === photo.provenance.sourceId).length, 1);
    });
  }

  test('R2: re-delivering an event that was there at start-up is a duplicate, not a new row', async () => {
    const world = demo('default');
    const mb = world.ports.motherboard;
    const seeded = buildDataset('default').deliveries;
    const before = await listed(mb);
    for (const raw of seeded) {
      const outcome = mb.deliver(raw);
      assert.equal(outcome.outcome, 'duplicate', `${raw.id} was already known by source ID`);
      assert.equal(outcome.event.deliveries, 2);
    }
    const after = await listed(mb);
    assert.deepEqual(after.map((e) => e.id), before.map((e) => e.id));
    assert.ok(after.every((e) => e.deliveries === 2));
  });

  test('R2: the key is the source ID, not the event ID, the name or the words — a repeat with different wording stays one row and keeps what was first recorded', async () => {
    const mb = emptyBoard();
    mb.deliver(delivery({ id: 'evt_first', sourceId: 'src_same', summary: 'original words', observedAt: '2026-12-05T10:00' }));
    const repeat = mb.deliver(
      delivery({
        id: 'evt_second',
        sourceId: 'src_same',
        channel: 'mail',
        connectionId: 'con_mail',
        summary: 'different words',
        from: { displayName: 'Somebody Else', handle: 'else@example.com', personId: 'psn_other' },
        linkedRecordIds: ['apt_other'],
        observedAt: '2026-12-05T10:20',
      }),
    );
    assert.equal(repeat.outcome, 'duplicate');
    const events = await listed(mb);
    assert.equal(events.length, 1, 'one source ID is one row');
    const kept = events[0]!;
    assert.equal(kept.id, 'evt_first');
    assert.equal(kept.summary, 'original words');
    assert.equal(kept.channel, 'text');
    assert.equal(kept.connectionId, 'con_studio_line');
    assert.equal(kept.from.displayName, 'Test Sender');
    assert.equal(kept.from.personId, null, 'a repeat must not silently link the event to a different person');
    assert.deepEqual(kept.linkedRecordIds, [], 'a repeat must not silently link the event to a different visit');
    assert.equal(kept.deliveries, 2);
    assert.deepEqual((await mb.listEvents({ role: 'staff', ids: ['evt_second'] })).events, [], 'the repeat did not become an event of its own');
  });

  test('R2: same sender name, same handle and same words but different source IDs stay two events', async () => {
    const mb = emptyBoard();
    const a = mb.deliver(delivery({ id: 'evt_a', sourceId: 'src_a', summary: 'see you soon' }));
    const b = mb.deliver(delivery({ id: 'evt_b', sourceId: 'src_b', summary: 'see you soon' }));
    assert.equal(a.outcome, 'added');
    assert.equal(b.outcome, 'added');
    const events = await listed(mb);
    assert.equal(events.length, 2);
    assert.deepEqual(events.map((e) => e.deliveries), [1, 1]);
    assert.deepEqual(events.map((e) => e.provenance.sourceId).sort(), ['src_a', 'src_b']);
  });

  test('R2: a raw delivery cannot bring its own repeat count — the count is what Motherboard saw', async () => {
    const mb = emptyBoard();
    const outcome = mb.deliver({ ...delivery({ sourceId: 'src_a' }), deliveries: 99 } as unknown as IntakeDelivery);
    assert.equal(outcome.event.deliveries, 1);
    assert.equal((await listed(mb))[0]!.deliveries, 1);
    mb.deliver({ ...delivery({ sourceId: 'src_a' }), deliveries: 99 } as unknown as IntakeDelivery);
    assert.equal((await listed(mb))[0]!.deliveries, 2);
  });

  test('R2: two different messages that both lack a source ID are not silently merged into one row', async () => {
    const mb = emptyBoard();
    for (const raw of [
      delivery({ id: 'evt_blank_1', sourceId: '', summary: 'first message', from: { displayName: 'Ana', handle: '(555) 0101', personId: null } }),
      delivery({ id: 'evt_blank_2', sourceId: '', summary: 'a different message', from: { displayName: 'Ben', handle: '(555) 0102', personId: null } }),
    ]) {
      try {
        mb.deliver(raw);
      } catch {
        /* refusing by throwing is acceptable */
      }
    }
    const events = await listed(mb);
    const merged = events.find((e) => e.deliveries > 1);
    assert.equal(
      merged,
      undefined,
      `Two unrelated messages were folded into one row ("${merged?.summary}" shown ${merged?.deliveries}×) because both had an empty source ID; the second message is gone`,
    );
  });

  test('R2: two different source IDs can never end up sharing one event ID', async () => {
    const mb = emptyBoard();
    for (const raw of [
      delivery({ id: 'evt_same', sourceId: 'src_one', summary: 'one' }),
      delivery({ id: 'evt_same', sourceId: 'src_two', summary: 'two' }),
    ]) {
      try {
        mb.deliver(raw);
      } catch {
        /* refusing by throwing is acceptable */
      }
    }
    const byId = (await mb.listEvents({ role: 'staff', ids: ['evt_same'] })).events;
    assert.ok(
      byId.length <= 1,
      `listEvents({ ids: ['evt_same'] }) returned ${byId.length} different events (${byId.map((e) => e.provenance.sourceId).join(', ')}): the event ID no longer identifies one event, so opening either row shows whichever is found first`,
    );
  });
});

/* ------------------------------------------------------------------ listing */

describe('Motherboard · listing, order and filters', () => {
  for (const scenario of SCENARIOS) {
    test(`R1: [${scenario}] events are listed newest first by observed time, and the photo goes on top when it arrives`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      const data = buildDataset(scenario);
      const seeded = await listed(mb);
      assert.ok(byObservedDescending(seeded));
      assert.deepEqual(seeded.map((e) => e.id).sort(), data.deliveries.map((d) => d.id).sort(), 'exactly the seeded deliveries, once each');
      world.deliverPhoto();
      const after = await listed(mb);
      assert.ok(byObservedDescending(after));
      if (data.photoHeld !== null) {
        assert.deepEqual(after, seeded, 'the photo does not come through, so nothing changes');
        return;
      }
      assert.equal(after[0]!.id, PHOTO_EVENT_ID);
      assert.equal(after.length, data.deliveries.length + 1);
    });
  }

  test('R1: a message that reaches Motherboard late is placed by when it was observed, not by when it was delivered', async () => {
    const mb = emptyBoard();
    mb.deliver(delivery({ id: 'evt_1000', sourceId: 's1', observedAt: '2026-12-05T10:00' }));
    mb.deliver(delivery({ id: 'evt_1030', sourceId: 's2', observedAt: '2026-12-05T10:30' }));
    mb.deliver(delivery({ id: 'evt_1015', sourceId: 's3', observedAt: '2026-12-05T10:15' }));
    mb.deliver(delivery({ id: 'evt_yesterday', sourceId: 's4', observedAt: '2026-12-04T23:59' }));
    assert.deepEqual((await listed(mb)).map((e) => e.id), ['evt_1030', 'evt_1015', 'evt_1000', 'evt_yesterday']);
  });

  test('R1: two events observed in the same minute are listed newest delivery first; a repeat delivery keeps its first place', async () => {
    // Stamps carry only the minute and the demo clock stands still, so every arrival in a demo ties on time.
    const mb = emptyBoard();
    mb.deliver(delivery({ id: 'evt_photo', sourceId: 'src_photo', channel: 'photo', observedAt: DEMO_NOW }));
    mb.deliver(delivery({ id: 'evt_request', sourceId: 'src_request', channel: 'booking', observedAt: DEMO_NOW }));
    assert.deepEqual((await listed(mb)).map((e) => e.id), ['evt_request', 'evt_photo']);
    mb.deliver(delivery({ id: 'evt_photo', sourceId: 'src_photo', channel: 'photo', observedAt: DEMO_NOW }));
    assert.deepEqual((await listed(mb)).map((e) => e.id), ['evt_request', 'evt_photo'], 'the repeat is counted, not moved up');
    mb.deliver(delivery({ id: 'evt_earlier', sourceId: 'src_earlier', observedAt: '2026-12-05T10:43' }));
    assert.deepEqual((await listed(mb)).map((e) => e.id), ['evt_request', 'evt_photo', 'evt_earlier'], 'observed time still comes first');
    const { events: bookings } = await mb.listEvents({ role: 'staff', channel: 'booking' });
    assert.deepEqual(bookings.map((e) => e.id), ['evt_request']);
  });

  test('R1/R10: a booking request delivered after the demo photo in the same minute is Today’s newest arrival, with the photo under it', async () => {
    const world = demo('default');
    const store = createStore({ ports: world.ports, now: world.now, role: 'staff', viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER }, mode: 'demo', proposals: world.proposals });
    await store.init();
    world.deliverPhoto();
    await flush();
    assert.equal(store.getState().events[0]!.id, PHOTO_EVENT_ID);
    world.ports.motherboard.deliver(
      delivery({ id: 'evt_bkp_lee', sourceId: 'bkp_lee', channel: 'booking', connectionId: 'con_booking', from: { displayName: 'Lee Demo', handle: 'Booking request', personId: null }, observedAt: DEMO_NOW }),
    );
    await flush();
    const events = store.getState().events;
    assert.equal(events[0]!.provenance.observedAt, events[1]!.provenance.observedAt, 'same minute');
    assert.deepEqual(events.slice(0, 2).map((e) => e.id), ['evt_bkp_lee', PHOTO_EVENT_ID]);
    assert.ok(store.getState().unseenEventIds.includes('evt_bkp_lee'));
    store.dispose();
  });

  test('R1: listing is repeatable — the same question gives the same rows in the same order', async () => {
    const mb = emptyBoard();
    for (let i = 0; i < 6; i++) mb.deliver(delivery({ id: `evt_tie_${i}`, sourceId: `src_tie_${i}`, observedAt: '2026-12-05T10:00' }));
    const first = (await listed(mb)).map((e) => e.id);
    for (let i = 0; i < 3; i++) assert.deepEqual((await listed(mb)).map((e) => e.id), first);
    assert.equal(new Set(first).size, 6);
  });

  for (const scenario of SCENARIOS) {
    test(`R1: [${scenario}] the channel filter returns only that channel, and the five channels together are everything`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      world.deliverPhoto();
      const all = await listed(mb);
      let total = 0;
      for (const channel of CHANNELS) {
        const { events } = await mb.listEvents({ role: 'staff', channel });
        assert.ok(events.every((e) => e.channel === channel), `only ${channel} events`);
        assert.ok(byObservedDescending(events));
        assert.deepEqual(events.map((e) => e.id), all.filter((e) => e.channel === channel).map((e) => e.id));
        total += events.length;
      }
      assert.equal(total, all.length);
      assert.equal((await mb.listEvents({ role: 'staff', channel: 'photo' })).events.length, buildDataset(scenario).photoHeld === null ? 1 : 0);
    });
  }

  test('R1: the ID filter returns exactly the asked-for events; unknown, empty and repeated IDs invent nothing', async () => {
    const world = demo('default');
    const mb = world.ports.motherboard;
    const one = (await mb.listEvents({ role: 'staff', ids: ['evt_mail_park'] })).events;
    assert.deepEqual(one.map((e) => e.id), ['evt_mail_park']);
    const two = (await mb.listEvents({ role: 'staff', ids: ['evt_dm_lowtide', 'evt_text_okafor', 'no_such_event'] })).events;
    assert.deepEqual(two.map((e) => e.id), ['evt_text_okafor', 'evt_dm_lowtide'], 'still newest first');
    assert.deepEqual((await mb.listEvents({ role: 'staff', ids: [] })).events, []);
    assert.deepEqual((await mb.listEvents({ role: 'staff', ids: ['no_such_event', '', 'psn_okafor', 'apt_1100_okafor', 'msg_7f3a02'] })).events, []);
    const repeated = (await mb.listEvents({ role: 'staff', ids: ['evt_mail_park', 'evt_mail_park'] })).events;
    assert.equal(repeated.length, 1);
    // The photo is not there until it is delivered.
    assert.deepEqual((await mb.listEvents({ role: 'staff', ids: [PHOTO_EVENT_ID] })).events, []);
    world.deliverPhoto();
    assert.equal((await mb.listEvents({ role: 'staff', ids: [PHOTO_EVENT_ID] })).events.length, 1);
  });

  test('R1: channel and ID filters combine (both must match), and an unknown channel matches nothing', async () => {
    const mb = demo('default').ports.motherboard;
    const match = (await mb.listEvents({ role: 'staff', channel: 'mail', ids: ['evt_mail_park', 'evt_text_okafor'] })).events;
    assert.deepEqual(match.map((e) => e.id), ['evt_mail_park']);
    assert.deepEqual((await mb.listEvents({ role: 'staff', channel: 'dm', ids: ['evt_mail_park'] })).events, []);
    assert.deepEqual((await mb.listEvents({ role: 'staff', channel: 'fax' as unknown as Channel })).events, []);
  });

  for (const scenario of SCENARIOS) {
    test(`R4: [${scenario}] staff and owner are given the same intake events — being staff hides no arrival`, async () => {
      const world = demo(scenario);
      world.deliverPhoto();
      const mb = world.ports.motherboard;
      assert.deepEqual(await mb.listEvents({ role: 'staff' }), await mb.listEvents({ role: 'owner' }));
    });
  }
});

/* ------------------------------------------------------------------ copies */

describe('Motherboard · what the port hands out are copies', () => {
  test('R1: changing a listed event does not change what Motherboard holds', async () => {
    const world = demo('default');
    const mb = world.ports.motherboard;
    const pristine = JSON.stringify(await listed(mb));
    const mine = await listed(mb);
    mine[0]!.provenance.sourceId = 'tampered';
    mine[0]!.provenance.recordedBy = '';
    mine[0]!.summary = 'tampered';
    mine[0]!.from.personId = 'psn_vidal';
    mine[0]!.linkedRecordIds.push('apt_1230_vidal');
    mine[0]!.deliveries = 50;
    mine.pop();
    assert.equal(JSON.stringify(await listed(mb)), pristine);
    // The dedupe key was not disturbed either.
    assert.equal(mb.deliver(buildDataset('default').deliveries[0]!).outcome, 'duplicate');
  });

  test('R1: changing the outcome returned by deliver() does not change what Motherboard holds', async () => {
    const mb = emptyBoard();
    const outcome = mb.deliver(delivery({ sourceId: 'src_a', summary: 'as delivered' }));
    outcome.event.summary = 'tampered';
    outcome.event.provenance.sourceId = 'src_tampered';
    outcome.event.deliveries = 7;
    const [event] = await listed(mb);
    assert.equal(event!.summary, 'as delivered');
    assert.equal(event!.provenance.sourceId, 'src_a');
    assert.equal(event!.deliveries, 1);
    assert.equal(mb.deliver(delivery({ sourceId: 'src_a' })).outcome, 'duplicate', 'still known by its real source ID');
    assert.equal(mb.deliver(delivery({ id: 'evt_other', sourceId: 'src_tampered' })).outcome, 'added', 'the tampered ID was never registered');
  });

  test('R1: changing the adapter’s own delivery object after delivering does not change the stored event', async () => {
    const mb = emptyBoard();
    const raw = delivery({ sourceId: 'src_a', summary: 'as delivered', linkedRecordIds: ['apt_x'] });
    mb.deliver(raw);
    raw.summary = 'changed afterwards';
    raw.provenance.sourceId = 'src_changed';
    raw.provenance.observedAt = '2020-01-01T00:00';
    raw.from.displayName = 'Changed';
    raw.linkedRecordIds.push('apt_y');
    const [event] = await listed(mb);
    assert.equal(event!.summary, 'as delivered');
    assert.equal(event!.provenance.sourceId, 'src_a');
    assert.equal(event!.provenance.observedAt, DEMO_NOW);
    assert.equal(event!.from.displayName, 'Test Sender');
    assert.deepEqual(event!.linkedRecordIds, ['apt_x']);
  });

  test('R1: changing an outcome inside a subscriber does not change what Motherboard holds', async () => {
    const mb = emptyBoard();
    mb.subscribe((o) => {
      o.event.summary = 'rewritten by a subscriber';
      o.event.provenance.sourceLabel = '';
    });
    mb.deliver(delivery({ sourceId: 'src_a', summary: 'as delivered' }));
    const [event] = await listed(mb);
    assert.equal(event!.summary, 'as delivered');
    assert.equal(event!.provenance.sourceLabel, 'Text message, studio line');
  });

  test('R4: changing the owner’s copy of the system map or a notice does not change the next one', async () => {
    const mb = demo('stale').ports.motherboard;
    const pristineMap = JSON.stringify(await ownerMap(mb));
    const pristineNotices = JSON.stringify(await mb.listNotices('staff'));

    const map = await ownerMap(mb);
    map.devices[0]!.state = 'connected';
    map.devices[0]!.metrics = { cpuPct: 1, ramPct: 1, swapPct: 1, measuredAt: DEMO_NOW };
    map.devices[1]!.metrics = { cpuPct: 50, ramPct: 50, swapPct: 50, measuredAt: DEMO_NOW };
    map.devices[0]!.jobs.length = 0;
    map.connections.forEach((c) => {
      c.state = 'connected';
      c.affectsWork = null;
      c.reconnectGuide.push('tampered');
    });
    map.relationships.length = 0;
    map.devices.pop();

    const notices = await mb.listNotices('staff');
    notices.forEach((n) => {
      n.state = 'connected';
      n.affectsWork = 'all fine';
    });
    notices.length = 0;

    assert.equal(JSON.stringify(await ownerMap(mb)), pristineMap);
    assert.equal(JSON.stringify(await mb.listNotices('staff')), pristineNotices);
  });
});

/* ------------------------------------------------------------------ R4 notices */

describe('Motherboard · R4 plain-language notices for everyone', () => {
  const NOTICE_KEYS = ['affectsWork', 'connectionId', 'label', 'lastCheckAt', 'mode', 'state'];

  for (const scenario of SCENARIOS) {
    test(`R4: [${scenario}] staff get a notice for exactly the connections that are not connected and affect the work — the same notices the owner gets`, async () => {
      const mb = demo(scenario).ports.motherboard;
      const map = await ownerMap(mb);
      const troubled = map.connections.filter((c) => c.state !== 'connected');
      const staff = await mb.listNotices('staff');
      const owner = await mb.listNotices('owner');
      assert.deepEqual(staff, owner);
      assert.deepEqual(staff.map((n) => n.connectionId).sort(), troubled.map((c) => c.id).sort(), 'every connection problem reaches the desk');
      for (const notice of staff) {
        const conn = map.connections.find((c) => c.id === notice.connectionId)!;
        assert.equal(notice.state, conn.state);
        assert.equal(notice.label, conn.label);
        assert.equal(notice.lastCheckAt, conn.lastCheckAt);
        assert.equal(notice.affectsWork, conn.affectsWork);
        assert.notEqual(notice.state, 'connected', 'a working connection raises no notice');
        assert.equal(notice.mode, 'demo');
      }
    });

    test(`R4: [${scenario}] a notice carries plain words only — no device, job or relationship detail, no IDs in the text`, async () => {
      const mb = demo(scenario).ports.motherboard;
      const map = await ownerMap(mb);
      const infrastructure = [
        ...map.devices.flatMap((d) => [d.id, d.name, d.purpose, ...d.capabilities, ...d.jobs.flatMap((j) => [j.id, j.name, ...(j.note ? [j.note] : [])])]),
        ...map.connections.flatMap((c) => [c.capability, ...c.reconnectGuide]),
        ...map.relationships.map((r) => r.id),
      ];
      for (const role of ROLES) {
        for (const notice of await mb.listNotices(role)) {
          assert.deepEqual(Object.keys(notice).sort(), NOTICE_KEYS, 'nothing beyond the notice fields crosses the boundary');
          assert.ok(notice.affectsWork.trim().length > 0, 'it says what this means for the desk');
          assert.ok(notice.label.trim().length > 0);
          for (const text of [notice.label, notice.affectsWork]) {
            assert.doesNotMatch(text, /\b(?:dev|con|job|rel|evt)_[a-z0-9_]+/i, `no internal ID in "${text}"`);
            assert.doesNotMatch(text, /\b(?:cpu|ram|swap|imac|macbook)\b/i, `no machine detail in "${text}"`);
            for (const detail of infrastructure) assert.ok(!text.includes(detail), `"${text}" repeats system detail "${detail}"`);
          }
        }
      }
    });

    test(`R4: [${scenario}] any clock time a notice mentions is the connection’s real last check — never a made-up one`, async () => {
      const notices = await demo(scenario).ports.motherboard.listNotices('staff');
      for (const notice of notices) {
        const mentioned = notice.affectsWork.match(/\b\d{1,2}:\d{2} (?:AM|PM)/g) ?? [];
        if (notice.lastCheckAt === null) {
          assert.equal(notice.state, 'unknown', 'only a never-confirmed connection has no last check');
          assert.deepEqual(mentioned, [], `"${notice.affectsWork}" names a time although nothing was ever checked`);
        } else {
          assert.ok(isStamp(notice.lastCheckAt));
          assert.ok(notice.lastCheckAt <= DEMO_NOW);
          for (const time of mentioned) assert.equal(time, formatClock(notice.lastCheckAt));
        }
      }
    });
  }

  test("R4: ['default'] a normal Saturday with one stale channel gives the desk exactly one notice, and it is 'stale'", async () => {
    const notices = await demo('default').ports.motherboard.listNotices('staff');
    assert.equal(notices.length, 1);
    assert.equal(notices[0]!.state, 'stale');
  });

  test("R4: ['fresh'] with everything connected the desk gets no notice at all", async () => {
    assert.deepEqual(await demo('fresh').ports.motherboard.listNotices('staff'), []);
    assert.deepEqual(await demo('fresh').ports.motherboard.listNotices('owner'), []);
  });

  test("R4: ['stale'] stale, offline and unknown each reach the desk as their own notice with their own wording", async () => {
    const notices = await demo('stale').ports.motherboard.listNotices('staff');
    assert.deepEqual(notices.map((n) => n.state).sort(), ['offline', 'stale', 'unknown']);
    assert.equal(new Set(notices.map((n) => n.affectsWork)).size, 3);
    assert.equal(new Set(notices.map((n) => n.connectionId)).size, 3);
    assert.equal(notices.find((n) => n.state === 'unknown')!.lastCheckAt, null, 'unknown means nothing ever confirmed it');
    assert.ok(notices.filter((n) => n.state !== 'unknown').every((n) => isStamp(n.lastCheckAt)));
  });

  test('R4: notices follow the rule, not the sample — only "not connected AND affects the work" raises one', async () => {
    const base = buildDataset('fresh').connections[0]!;
    const make = (id: string, state: ConnState, affectsWork: string | null): Connection => ({ ...base, id, label: `Label ${id}`, state, affectsWork, lastCheckAt: state === 'unknown' ? null : DEMO_NOW });
    const mb = createSampleMotherboard({
      deliveries: [],
      devices: [],
      relationships: [],
      now: () => DEMO_NOW,
      connections: [
        make('con_ok', 'connected', null),
        make('con_ok_with_text', 'connected', 'This text must not be shown while connected.'),
        make('con_offline_harmless', 'offline', null),
        make('con_offline', 'offline', 'Offline: check the app.'),
        make('con_stale', 'stale', 'Stale: may be missing items.'),
        make('con_unknown', 'unknown', 'Never confirmed.'),
      ],
    });
    for (const role of ROLES) {
      const notices: ConnectionNotice[] = await mb.listNotices(role);
      assert.deepEqual(notices.map((n) => [n.connectionId, n.state]), [
        ['con_offline', 'offline'],
        ['con_stale', 'stale'],
        ['con_unknown', 'unknown'],
      ]);
    }
  });

  test('R4: an unexpected role value still gets the notices (they are safe for everyone) and still gets no map', async () => {
    const mb = demo('stale').ports.motherboard;
    const expected = await mb.listNotices('staff');
    for (const who of ['artist', '', 'OWNER', undefined, null]) {
      assert.deepEqual(await mb.listNotices(who as unknown as Role), expected);
      assert.deepEqual(await mb.system(who as unknown as Role), { ok: false, reason: 'owner-only' });
    }
  });
});

/* ------------------------------------------------------------------ R4 system map */

describe('Motherboard · R4 the system map is owner-only at the port', () => {
  for (const scenario of SCENARIOS) {
    test(`R4: [${scenario}] system() is refused for staff with a reason and no content, before and after intake`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      assert.deepEqual(await mb.system('staff'), { ok: false, reason: 'owner-only' });
      world.deliverPhoto();
      const refusal = await mb.system('staff');
      assert.deepEqual(refusal, { ok: false, reason: 'owner-only' });
      assert.equal('value' in refusal, false);
    });

    test(`R4: [${scenario}] system() is granted to the owner with devices, connections and relationships`, async () => {
      const mb = demo(scenario).ports.motherboard;
      const map = await ownerMap(mb);
      assert.equal(map.mode, 'demo');
      assert.equal(map.checkedAt, DEMO_NOW);
      assert.ok(map.devices.length > 0);
      assert.ok(map.connections.length > 0);
      assert.ok(map.relationships.length > 0);
      for (const item of [...map.devices, ...map.connections]) {
        assert.equal(item.mode, 'demo');
        assert.equal(item.integration, 'DEMO', `${item.id}: nothing is CONNECTED in this build`);
        assert.ok(ALL_STATES.includes(item.state));
      }
      // Every intake channel is carried by some connection the owner can see.
      for (const channel of CHANNELS) assert.ok(map.connections.some((c) => c.channels.includes(channel)), `${channel} has a connection`);
    });

    test(`R4: [${scenario}] nothing staff can call gives away a device, a job, a relationship or a reconnect step`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      world.deliverPhoto();
      const map = await ownerMap(mb);
      const ownerOnly = new Set<string>();
      for (const device of map.devices) {
        ownerOnly.add(device.id).add(device.name);
        device.capabilities.forEach((c) => ownerOnly.add(c));
        for (const job of device.jobs) {
          ownerOnly.add(job.id).add(job.name);
          if (job.note) ownerOnly.add(job.note);
        }
      }
      for (const conn of map.connections) {
        ownerOnly.add(conn.capability);
        conn.reconnectGuide.forEach((step) => ownerOnly.add(step));
      }
      map.relationships.forEach((r) => ownerOnly.add(r.id));

      const heard: DeliveryOutcome[] = [];
      mb.subscribe((o) => heard.push(o));
      world.deliverPhoto();
      const staffSees = strings([await mb.listEvents({ role: 'staff' }), await mb.listNotices('staff'), await mb.system('staff'), heard]);
      for (const detail of ownerOnly) {
        assert.ok(!staffSees.some((s) => s.includes(detail)), `staff-visible data contains owner-only detail "${detail}"`);
      }
    });
  }

  test('R4: anything that is not exactly the owner role is refused — look-alikes, blanks, objects and other roles included', async () => {
    const mb = demo('default').ports.motherboard;
    const intruders: unknown[] = [
      'staff', 'Owner', 'OWNER', ' owner', 'owner ', 'owner\n', 'admin', 'root', 'artist', 'assistant', 'system', '', null, undefined,
      0, 1, true, ['owner'], { role: 'owner' }, { toString: () => 'owner' }, { valueOf: () => 'owner' },
    ];
    for (const who of intruders) {
      const result = await mb.system(who as Role);
      assert.deepEqual(result, { ok: false, reason: 'owner-only' }, `system(${JSON.stringify(who) ?? String(who)}) must be refused`);
    }
  });

  test('R4: the refusal is at the port — one staff refusal does not affect the owner, and one owner grant does not open it for staff', async () => {
    const mb = demo('stale').ports.motherboard;
    const first = await mb.system('owner');
    assert.equal(first.ok, true);
    assert.deepEqual(await mb.system('staff'), { ok: false, reason: 'owner-only' });
    const [staff, owner, staffAgain] = await Promise.all([mb.system('staff'), mb.system('owner'), mb.system('staff')]);
    assert.equal(staff.ok, false);
    assert.equal(owner.ok, true);
    assert.equal(staffAgain.ok, false);
    assert.deepEqual(owner, first);
  });

  for (const scenario of SCENARIOS) {
    test(`R4: [${scenario}] device metrics are null unless a monitor on the device measured them — never estimated`, async () => {
      const mb = demo(scenario).ports.motherboard;
      const map = await ownerMap(mb);
      const problems: string[] = [];
      for (const device of map.devices as Device[]) {
        if (device.monitoring === 'unsupported' && device.metrics !== null) problems.push(`${device.id}: nothing measures it, yet it shows metrics`);
        if (device.state === 'unknown' && device.metrics !== null) problems.push(`${device.id}: state unknown, yet it shows metrics`);
        if (device.lastCheckAt === null && device.metrics !== null) problems.push(`${device.id}: never checked, yet it shows metrics`);
        if (device.metrics !== null) {
          const m = device.metrics;
          if (device.monitoring !== 'local') problems.push(`${device.id}: metrics without a local monitor`);
          for (const [name, value] of [['cpuPct', m.cpuPct], ['ramPct', m.ramPct], ['swapPct', m.swapPct]] as const) {
            if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) problems.push(`${device.id}: ${name} is ${String(value)}`);
          }
          if (!isStamp(m.measuredAt)) problems.push(`${device.id}: metrics have no measured time`);
          else {
            if (m.measuredAt > map.checkedAt) problems.push(`${device.id}: measured in the future`);
            if (device.lastCheckAt === null || m.measuredAt > device.lastCheckAt) problems.push(`${device.id}: measured (${m.measuredAt}) after the device was last heard from (${String(device.lastCheckAt)})`);
            if (device.state !== 'connected' && m.measuredAt >= map.checkedAt) problems.push(`${device.id}: is ${device.state} but shows a measurement taken just now`);
          }
        }
      }
      assert.deepEqual(problems, []);
      // Asking again gives the same numbers: nothing is recomputed or smoothed between reads.
      assert.deepEqual((await ownerMap(mb)).devices, map.devices);
      assert.deepEqual((await ownerMap(demo(scenario).ports.motherboard)).devices, map.devices);
    });

    test(`R4: [${scenario}] "unknown" means never confirmed: no last check; every other state has one, and it is not in the future`, async () => {
      const map = await ownerMap(demo(scenario).ports.motherboard);
      for (const item of [...map.devices, ...map.connections]) {
        if (item.state === 'unknown') assert.equal(item.lastCheckAt, null, `${item.id} is unknown but claims a check`);
        else {
          assert.ok(isStamp(item.lastCheckAt), `${item.id} is ${item.state} but has no last check`);
          assert.ok((item.lastCheckAt as string) <= DEMO_NOW);
        }
      }
    });

    test(`R4: [${scenario}] the map hangs together: every relationship joins things on the map, and "verified" always says when and by whom`, async () => {
      const map = await ownerMap(demo(scenario).ports.motherboard);
      const nodes = new Set<string>(['motherboard', ...map.devices.map((d) => d.id), ...map.connections.map((c) => c.id)]);
      assert.equal(nodes.size, 1 + map.devices.length + map.connections.length, 'device and connection IDs are unique');
      assert.equal(new Set(map.relationships.map((r) => r.id)).size, map.relationships.length);
      for (const rel of map.relationships) {
        assert.ok(nodes.has(rel.from), `${rel.id}: unknown end ${rel.from}`);
        assert.ok(nodes.has(rel.to), `${rel.id}: unknown end ${rel.to}`);
        assert.equal(rel.verifiedAt === null, rel.verifiedBy === null, `${rel.id}: verified time and verifier go together`);
        if (rel.verifiedAt !== null) {
          assert.ok(isStamp(rel.verifiedAt));
          assert.ok(rel.verifiedAt <= DEMO_NOW);
        }
        // A link to something nobody has ever confirmed cannot itself be verified.
        const ends = [...map.devices, ...map.connections].filter((n) => n.id === rel.from || n.id === rel.to);
        if (ends.some((n) => n.state === 'unknown')) assert.equal(rel.verifiedAt, null, `${rel.id} is verified although one end is unknown`);
      }
      for (const conn of map.connections) {
        assert.ok(conn.setUpBy.trim().length > 0 && isStamp(conn.setUpAt), `${conn.id}: set up by a person, at a time`);
        if (conn.deviceId !== null) {
          assert.ok(map.devices.some((d) => d.id === conn.deviceId), `${conn.id}: its device is on the map`);
          assert.ok(map.relationships.some((r) => r.from === conn.id && r.to === conn.deviceId), `${conn.id}: its link to ${conn.deviceId} is on the map`);
        }
        if (conn.state === 'connected') assert.equal(conn.affectsWork, null, `${conn.id}: a working connection affects nothing`);
        else assert.ok(typeof conn.affectsWork === 'string' && conn.affectsWork.trim().length > 0, `${conn.id}: a ${conn.state} connection says what it means for the desk`);
      }
    });
  }

  test('R4: connected, stale, offline and unknown are all present and distinguishable across the scenarios — for connections, for devices and in notices', async () => {
    const connStates = new Set<ConnState>();
    const deviceStates = new Set<ConnState>();
    const noticeStates = new Set<ConnState>();
    for (const scenario of SCENARIOS) {
      const mb = demo(scenario).ports.motherboard;
      const map = await ownerMap(mb);
      map.connections.forEach((c) => connStates.add(c.state));
      map.devices.forEach((d) => deviceStates.add(d.state));
      (await mb.listNotices('staff')).forEach((n) => noticeStates.add(n.state));
    }
    assert.deepEqual([...connStates].sort(), ALL_STATES);
    assert.deepEqual([...deviceStates].sort(), ALL_STATES);
    assert.deepEqual([...noticeStates].sort(), ['offline', 'stale', 'unknown']);

    // In the 'stale' scenario the owner sees all four connection states side by side.
    const stale = await ownerMap(demo('stale').ports.motherboard);
    assert.deepEqual(stale.connections.map((c) => c.state).sort(), ALL_STATES);
    assert.deepEqual(stale.devices.map((d) => d.state).sort(), ['offline', 'stale']);
    // 'default' shows a connected device next to an unknown one.
    const normal = await ownerMap(demo('default').ports.motherboard);
    assert.deepEqual(normal.devices.map((d) => d.state).sort(), ['connected', 'unknown']);
  });
});

/* ------------------------------------------------------------------ subscribe */

describe('Motherboard · subscribe and unsubscribe', () => {
  test('R1: a subscriber is told after the event is stored — listing from inside the callback already shows it', async () => {
    const mb = emptyBoard();
    const lookups: Array<Promise<IntakeEvent[]>> = [];
    mb.subscribe(() => lookups.push(listed(mb)));
    mb.deliver(delivery({ id: 'evt_a', sourceId: 'src_a' }));
    mb.deliver(delivery({ id: 'evt_a', sourceId: 'src_a' }));
    const [afterFirst, afterSecond] = await Promise.all(lookups);
    assert.equal(afterFirst!.length, 1);
    assert.equal(afterSecond!.length, 1);
    assert.equal(afterSecond![0]!.deliveries, 2);
  });

  test('R1: deliver() returns to the adapter the same outcome its subscribers were told', () => {
    const mb = emptyBoard();
    const heard: DeliveryOutcome[] = [];
    mb.subscribe((o) => heard.push(o));
    const a = mb.deliver(delivery({ sourceId: 'src_a' }));
    const b = mb.deliver(delivery({ sourceId: 'src_a' }));
    assert.deepEqual(heard, [a, b]);
  });

  test('R2: unsubscribe stops that listener and only that listener; calling it twice is harmless', () => {
    const mb = emptyBoard();
    const a: string[] = [];
    const b: string[] = [];
    const offA = mb.subscribe((o) => a.push(o.outcome));
    mb.subscribe((o) => b.push(o.outcome));
    mb.deliver(delivery({ sourceId: 's1' }));
    offA();
    offA();
    mb.deliver(delivery({ sourceId: 's1' }));
    mb.deliver(delivery({ id: 'evt_2', sourceId: 's2' }));
    assert.deepEqual(a, ['added']);
    assert.deepEqual(b, ['added', 'duplicate', 'added']);
  });

  test('R2: a listener that unsubscribes itself mid-delivery does not stop the others from being told', () => {
    const mb = emptyBoard();
    const calls: string[] = [];
    const offFirst = mb.subscribe(() => {
      calls.push('first');
      offFirst();
    });
    mb.subscribe(() => calls.push('second'));
    mb.deliver(delivery({ sourceId: 's1' }));
    mb.deliver(delivery({ sourceId: 's1' }));
    assert.deepEqual(calls, ['first', 'second', 'second']);
  });

  test('R1: events that were there at start-up are listed without anyone having been "told" — subscribers only hear later deliveries', async () => {
    const world = demo('default');
    const mb = world.ports.motherboard;
    const heard: string[] = [];
    mb.subscribe((o) => heard.push(o.event.id));
    assert.equal((await listed(mb)).length, 4);
    assert.deepEqual(heard, []);
    world.deliverPhoto();
    assert.deepEqual(heard, [PHOTO_EVENT_ID]);
  });

  test('R2: a subscriber that throws does not stop the other subscribers from being told about the event', async () => {
    const mb = emptyBoard();
    const told: string[] = [];
    mb.subscribe(() => {
      throw new Error('a faulty listener');
    });
    mb.subscribe((o) => told.push(o.outcome));
    let thrown: unknown = null;
    try {
      mb.deliver(delivery({ sourceId: 'src_a' }));
    } catch (error) {
      thrown = error;
    }
    assert.equal((await listed(mb)).length, 1, 'the event itself was stored');
    assert.deepEqual(
      told,
      ['added'],
      `the second subscriber was never told about an event that is now in the list${thrown ? ` (deliver() also threw "${String(thrown)}" back at the adapter after storing the event)` : ''}`,
    );
  });

  test('R2: a repeat delivery after the item has been opened updates the one row in the workspace — it is not announced or marked as a new arrival', async () => {
    const world = demo('default');
    const store = createStore({
      ports: world.ports,
      now: world.now,
      role: 'staff',
      viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER },
      mode: 'demo',
      proposals: world.proposals,
    });
    await store.init();
    world.deliverPhoto();
    await flush();
    assert.deepEqual(store.getState().unseenEventIds, [PHOTO_EVENT_ID]);
    await store.openItem(PHOTO_EVENT_ID);
    assert.deepEqual(store.getState().unseenEventIds, []);
    const announced = store.getState().announcement;

    for (let repeat = 2; repeat <= 4; repeat++) {
      world.deliverPhoto();
      await flush();
      const state = store.getState();
      const rows = state.events.filter((e) => e.provenance.sourceId === 'msg_7f3a91');
      assert.equal(rows.length, 1, 'still one row');
      assert.equal(rows[0]!.deliveries, repeat, 'the repeat is counted on that row');
      assert.equal(state.events.length, 5);
      assert.deepEqual(state.unseenEventIds, [], 'a repeat of something already opened is not "new"');
      assert.equal(state.announcement, announced, 'a repeat is not announced as a new arrival');
      assert.equal(state.itemId, PHOTO_EVENT_ID, 'the open item stays open');
      assert.equal(state.item?.event?.deliveries, repeat, 'the open item shows the count too');
      assert.equal(state.outboundAttempts, 0);
    }
    store.dispose();
  });

  test('R8: a disposed workspace has let go of its intake subscription; starting twice keeps exactly one', async () => {
    const world = demo('default');
    const real = world.ports.motherboard;
    let active = 0;
    const counting: MotherboardPort = {
      listEvents: (q) => real.listEvents(q),
      listNotices: (r) => real.listNotices(r),
      system: (r) => real.system(r),
      deliver: (d) => real.deliver(d),
      subscribe(listener) {
        active += 1;
        const off = real.subscribe(listener);
        let done = false;
        return () => {
          if (!done) active -= 1;
          done = true;
          off();
        };
      },
    };
    const store = createStore({
      ports: { ...world.ports, motherboard: counting },
      now: world.now,
      role: 'staff',
      viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER },
      mode: 'demo',
      proposals: world.proposals,
    });
    await store.init();
    await store.init();
    assert.equal(active, 1, 'one workspace, one subscription');
    world.deliverPhoto();
    await flush();
    assert.equal(store.getState().events.filter((e) => e.id === PHOTO_EVENT_ID).length, 1);

    store.dispose();
    assert.equal(active, 0, 'dispose() unsubscribed');
    const frozen = store.getState();
    world.deliverPhoto();
    await flush();
    assert.equal(store.getState(), frozen, 'a disposed workspace is not changed by later deliveries');
    assert.equal(store.getState().outboundAttempts, 0);
  });
});

/* ------------------------------------------------------------------ R10 scenarios */

describe('Motherboard · R10 each scenario is coherent through the port', () => {
  test("R10: ['empty'] nothing has arrived; the photo that then arrives matches no client and no appointment", async () => {
    const world = demo('empty');
    const mb = world.ports.motherboard;
    for (const role of ROLES) assert.deepEqual((await mb.listEvents({ role })).events, []);
    for (const channel of CHANNELS) assert.deepEqual((await mb.listEvents({ role: 'staff', channel })).events, []);

    const outcomes = world.deliverPhoto();
    assert.deepEqual(outcomes.map((o) => o.outcome), ['added']);
    const events = await listed(mb);
    assert.equal(events.length, 1);
    const photo = events[0]!;
    assert.equal(photo.id, PHOTO_EVENT_ID);
    assert.equal(photo.channel, 'photo');
    assert.equal(photo.from.personId, null, 'no client record is matched');
    assert.deepEqual(photo.linkedRecordIds, [], 'no appointment is linked');
    assert.equal(photo.from.displayName, photo.from.handle, 'an unmatched sender is shown by handle, not by a guessed name');
    assert.doesNotMatch(JSON.stringify(photo), /Vidal/, 'no client name is attached to an unmatched photo');
    assert.deepEqual(provenanceProblems('empty photo', photo.provenance), []);
    assert.equal(photo.deliveries, 1);
  });

  for (const scenario of SCENARIOS.filter((s) => s !== 'empty')) {
    test(`R10: [${scenario}] four arrivals are waiting, one per source, and the photo arrives matched to its client and visit by ID`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      const seeded = await listed(mb);
      // Adjusted: 'stale' must show four connection states over four connections, its one connected connection cannot be
      // read by its stale/offline reader device, and an 'unknown' (never confirmed) connection cannot have delivered anything
      // (R10 coherence below) — so 'stale' cannot also hold one arrival per channel; there it holds exactly what it seeds.
      const expected = scenario === 'stale' ? buildDataset(scenario).deliveries.map((d) => d.channel).sort() : ['booking', 'dm', 'mail', 'text'];
      assert.equal(seeded.length, expected.length);
      assert.ok(seeded.length > 0, 'something is waiting');
      assert.equal(new Set(seeded.map((e) => e.provenance.sourceId)).size, seeded.length, 'one per source');
      assert.ok(seeded.every((e) => e.deliveries === 1));
      assert.deepEqual(seeded.map((e) => e.channel).sort(), expected);
      const outcomes = world.deliverPhoto();
      if (buildDataset(scenario).photoHeld !== null) {
        // 'stale': nothing reads the studio line, so the photo does not come through, like its 10:38 text.
        assert.deepEqual(outcomes, []);
        assert.deepEqual((await mb.listEvents({ role: 'staff', ids: [PHOTO_EVENT_ID] })).events, []);
        return;
      }
      const photo = (await mb.listEvents({ role: 'staff', ids: [PHOTO_EVENT_ID] })).events[0]!;
      assert.equal(photo.channel, 'photo');
      assert.equal(photo.from.personId, 'psn_vidal');
      assert.deepEqual(photo.linkedRecordIds, ['apt_1230_vidal']);
      assert.equal(photo.provenance.observedAt, DEMO_NOW);
      assert.equal(photo.deliveries, scenario === 'duplicate' ? 2 : 1);
      assert.ok(photo.attachment !== null && photo.attachment.alt.trim().length > 0, 'the picture has a text alternative');
    });
  }

  test("R10: ['fresh'] every connection is connected and was checked within the last five minutes", async () => {
    const mb = demo('fresh').ports.motherboard;
    const map = await ownerMap(mb);
    for (const conn of map.connections) {
      assert.equal(conn.state, 'connected', `${conn.id}`);
      assert.equal(conn.affectsWork, null);
      assert.ok(isStamp(conn.lastCheckAt));
      const age = toMinutes(DEMO_NOW) - toMinutes(conn.lastCheckAt as string);
      assert.ok(age >= 0 && age <= 5, `${conn.id} was checked ${age} minutes ago`);
    }
    const monitored = map.devices.filter((d) => d.monitoring === 'local');
    assert.ok(monitored.length > 0);
    for (const device of monitored) {
      assert.equal(device.state, 'connected');
      assert.ok(device.jobs.every((j) => j.state !== 'failed'), 'no failed job on a fresh system');
    }
  });

  for (const scenario of SCENARIOS) {
    test(`R10: [${scenario}] every event came through a connection on the map that carries its channel`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      world.deliverPhoto();
      const map = await ownerMap(mb);
      for (const event of await listed(mb)) {
        const conn = map.connections.find((c) => c.id === event.connectionId);
        assert.ok(conn, `${event.id}: connection ${event.connectionId} is not on the map`);
        assert.ok(conn.channels.includes(event.channel), `${event.id}: ${conn.id} does not carry ${event.channel}`);
      }
    });

    test(`R10: [${scenario}] no waiting event was observed or checked after its connection was last checked`, async () => {
      const mb = demo(scenario).ports.motherboard;
      const map = await ownerMap(mb);
      const problems: string[] = [];
      for (const conn of map.connections) {
        if (conn.lastCheckAt !== null && conn.lastEventAt !== null && conn.lastEventAt > conn.lastCheckAt) {
          problems.push(`${conn.id} (${conn.state}): its last event (${conn.lastEventAt}) is after its last check (${conn.lastCheckAt})`);
        }
        if (conn.lastCheckAt === null && conn.lastEventAt !== null) {
          problems.push(`${conn.id} (${conn.state}): "nothing has ever confirmed it", yet it reports an event at ${conn.lastEventAt}`);
        }
      }
      for (const event of await listed(mb)) {
        const conn = map.connections.find((c) => c.id === event.connectionId);
        if (!conn) continue;
        const { observedAt, checkedAt } = event.provenance;
        if (conn.lastCheckAt === null) {
          problems.push(`${event.id}: says it was checked against its source at ${checkedAt}, but ${conn.id} is '${conn.state}' and has never been checked`);
          continue;
        }
        if (observedAt > conn.lastCheckAt) problems.push(`${event.id}: observed at ${observedAt}, after ${conn.id} (${conn.state}) was last checked at ${conn.lastCheckAt}`);
        if (checkedAt > conn.lastCheckAt) problems.push(`${event.id}: checked at ${checkedAt}, after ${conn.id} (${conn.state}) was last checked at ${conn.lastCheckAt}`);
      }
      assert.deepEqual(problems, [], 'what the desk is told about a connection contradicts the events shown from it');
    });

    test(`R4: [${scenario}] a connection is never shown as checked more recently than the device that reads it was last heard from`, async () => {
      const map = await ownerMap(demo(scenario).ports.motherboard);
      const problems: string[] = [];
      for (const conn of map.connections) {
        if (conn.deviceId === null || conn.lastCheckAt === null) continue;
        const device = map.devices.find((d) => d.id === conn.deviceId);
        if (!device) continue;
        if (device.lastCheckAt === null || conn.lastCheckAt > device.lastCheckAt) {
          const jobs = device.jobs.filter((j) => j.state !== 'running' && j.state !== 'done').map((j) => `"${j.name}" ${j.state} since ${j.since}`);
          problems.push(
            `${conn.id} is '${conn.state}', checked at ${conn.lastCheckAt}, and raises no notice — but it is read by ${device.id}, which is '${device.state}' and was last heard from at ${String(device.lastCheckAt)}${jobs.length ? ` (${jobs.join('; ')})` : ''}`,
          );
        }
      }
      assert.deepEqual(problems, []);
    });

    test(`R10/R4: [${scenario}] after the photo arrives, the map still agrees with every event listed under it: last check, last event and the reading device`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      world.deliverPhoto();
      const map = await ownerMap(mb);
      const events = await listed(mb);
      const problems: string[] = [];
      for (const conn of map.connections) {
        const through = events.filter((e) => e.connectionId === conn.id);
        const newest = through.map((e) => e.provenance.observedAt).sort().pop() ?? null;
        if (conn.lastEventAt !== newest) problems.push(`${conn.id}: last event ${String(conn.lastEventAt)}, but its newest event was observed at ${String(newest)}`);
        if (conn.lastCheckAt === null && through.length > 0) problems.push(`${conn.id}: "never checked", yet ${through.map((e) => e.id).join(', ')} came through it`);
        for (const e of through) {
          if (conn.lastCheckAt !== null && e.provenance.checkedAt > conn.lastCheckAt) problems.push(`${e.id}: checked at ${e.provenance.checkedAt}, after ${conn.id} was last checked at ${conn.lastCheckAt}`);
          if (conn.lastCheckAt !== null && e.provenance.observedAt > conn.lastCheckAt) problems.push(`${e.id}: observed at ${e.provenance.observedAt}, after ${conn.id} was last checked at ${conn.lastCheckAt}`);
        }
        const device = conn.deviceId ? map.devices.find((d) => d.id === conn.deviceId) : undefined;
        if (device && conn.lastCheckAt !== null && (device.lastCheckAt === null || conn.lastCheckAt > device.lastCheckAt)) {
          problems.push(`${conn.id}: checked at ${conn.lastCheckAt}, after ${device.id} was last heard from at ${String(device.lastCheckAt)}`);
        }
      }
      assert.deepEqual(problems, []);
    });

    test(`R10: [${scenario}] each connection’s "last event" time agrees with the newest waiting event that came through it`, async () => {
      const mb = demo(scenario).ports.motherboard;
      const map = await ownerMap(mb);
      const events = await listed(mb);
      const problems: string[] = [];
      for (const conn of map.connections) {
        const times = events.filter((e) => e.connectionId === conn.id).map((e) => e.provenance.observedAt).sort();
        const newest = times.length > 0 ? times[times.length - 1]! : null;
        if (conn.lastEventAt !== newest) {
          problems.push(`${conn.id}: the map says its last event was at ${String(conn.lastEventAt)}, but ${newest === null ? 'no event from it exists' : `its newest event was observed at ${newest}`}`);
        }
      }
      assert.deepEqual(problems, []);
    });
  }

  test('R10: with the booking page’s requests and messages in, every event came through a connection on the map that carries its channel, or by the booking page’s own route, and no connection is said to have carried an event seen after its last check', async () => {
    const problems: string[] = [];
    for (const scenario of SCENARIOS) {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      const asked = await world.booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: null, name: 'Lee Demo', contact: '(555) 0100', note: '' });
      const said = await world.booking.message({ name: 'Lee Demo', contact: '(555) 0100', text: 'Do you pierce on Sundays?' });
      assert.ok(asked.ok && said.ok, `[${scenario}] the booking page could send`);
      const map = await ownerMap(mb);
      const events = await listed(mb, 'owner');
      for (const event of events) {
        const conn = map.connections.find((c) => c.id === event.connectionId);
        if (!conn) {
          if (event.connectionId !== BOOKING_PAGE_ROUTE || event.provenance.sourceLabel !== 'Booking page (demo)') {
            problems.push(`[${scenario}] ${event.id}: came through ${event.connectionId}, which is neither on the map nor the booking page`);
          }
          continue;
        }
        if (!conn.channels.includes(event.channel)) problems.push(`[${scenario}] ${event.id}: ${conn.id} does not carry ${event.channel}`);
        if (conn.lastCheckAt !== null && event.provenance.observedAt > conn.lastCheckAt) {
          problems.push(`[${scenario}] ${event.id} (${event.provenance.sourceLabel}): observed at ${event.provenance.observedAt}, after ${conn.id} was last checked at ${conn.lastCheckAt}`);
        }
      }
      for (const conn of map.connections) {
        const times = events.filter((e) => e.connectionId === conn.id).map((e) => e.provenance.observedAt).sort();
        const newest = times.length > 0 ? times[times.length - 1]! : null;
        if (conn.lastEventAt !== newest) problems.push(`[${scenario}] ${conn.id}: last event ${String(conn.lastEventAt)}, newest event through it ${String(newest)}`);
      }
      const fromPage = events.filter((e) => e.connectionId === BOOKING_PAGE_ROUTE);
      if (fromPage.length !== 2) problems.push(`[${scenario}] ${fromPage.length} events came by the booking page’s route, not 2`);
    }
    assert.deepEqual(problems, []);
  });

  test('R4: after an event is delivered, the owner’s map shows that connection’s last event and last check at least as new as the event', async () => {
    const problems: string[] = [];
    for (const scenario of SCENARIOS) {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      const [outcome] = world.deliverPhoto();
      if (!outcome) {
        // Held where the studio line is not confirmed: the map keeps saying it was never checked and has no events.
        assert.notEqual(buildDataset(scenario).photoHeld, null, `${scenario}: the photo did not arrive, so the scenario says why`);
        const line = (await ownerMap(mb)).connections.find((c) => c.id === 'con_studio_line')!;
        assert.deepEqual([line.lastCheckAt, line.lastEventAt], [null, null], scenario);
        continue;
      }
      const event = outcome.event;
      const conn = (await ownerMap(mb)).connections.find((c) => c.id === event.connectionId)!;
      if (conn.lastEventAt === null || conn.lastEventAt < event.provenance.observedAt) {
        problems.push(`[${scenario}] ${event.id} was observed on ${conn.id} at ${event.provenance.observedAt}, but the map still says its last event was at ${String(conn.lastEventAt)}`);
      }
      if (conn.lastCheckAt === null || conn.lastCheckAt < event.provenance.checkedAt) {
        problems.push(`[${scenario}] ${event.id} was checked on ${conn.id} at ${event.provenance.checkedAt}, but the map still says it was last checked at ${String(conn.lastCheckAt)}`);
      }
    }
    assert.deepEqual(problems, []);
  });
});

/* ------------------------------------------------------------------ R7 */

describe('Motherboard · R7 nothing goes out', () => {
  test('R7: the port can list, notify, show the map and take deliveries in — it has no method that restarts, reconnects, sends or edits', () => {
    for (const scenario of SCENARIOS) {
      const mb = demo(scenario).ports.motherboard;
      assert.deepEqual(Object.keys(mb).sort(), ['deliver', 'listEvents', 'listNotices', 'subscribe', 'system']);
      assert.equal(Object.getPrototypeOf(mb), Object.prototype, 'no inherited methods');
    }
  });

  test('R7: the map is read-only data — no functions travel with it, so nothing on it can be "pressed"', async () => {
    const map = await ownerMap(demo('stale').ports.motherboard);
    assert.deepEqual(JSON.parse(JSON.stringify(map)), map, 'plain data survives a JSON round trip unchanged');
    for (const conn of map.connections) {
      assert.ok(conn.reconnectGuide.length > 0, `${conn.id}: reconnecting is a written guide for a person`);
      assert.ok(conn.reconnectGuide.every((step) => typeof step === 'string' && step.trim().length > 0));
    }
  });

  for (const scenario of SCENARIOS) {
    test(`R7: [${scenario}] reading, delivering, re-delivering and asking for the map never touches the outbound seam`, async () => {
      const world = demo(scenario);
      const mb = world.ports.motherboard;
      const off = mb.subscribe(() => undefined);
      world.deliverPhoto();
      world.deliverPhoto();
      for (const role of ROLES) {
        await mb.listEvents({ role });
        await mb.listNotices(role);
        await mb.system(role);
        for (const channel of CHANNELS) await mb.listEvents({ role, channel });
      }
      off();
      assert.deepEqual(world.ports.outbound.log(), []);
    });
  }
});
