/**
 * src/core/selectors.ts — read-only helpers over AppState.
 *
 * Two kinds of test: hand-built states that pin each boundary exactly, and states produced by the
 * real store over the sample ports, so the selectors are also checked against what a person
 * would actually have on screen.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aiThinking,
  canSee,
  CHANNEL_LABEL,
  CHANNEL_PLURAL,
  closedProposals,
  eventsByChannel,
  isUnseen,
  lastQueuedAt,
  newestEvent,
  nextVisit,
  openProposal,
  otherVisits,
  queuedProposals,
  returnedToViewer,
  STATE_LABEL,
  turnsFor,
  VIEW_LABEL,
  visitTiming,
} from '../../src/core/selectors.ts';
import { addMinutes } from '../../src/core/time.ts';
import { createStore } from '../../src/core/store.ts';
import type { Store } from '../../src/core/store.ts';
import { EVERYDAY_VIEWS } from '../../src/core/workspace.ts';
import type { AiTurn, AppState, DraftStatus, Proposal, ProposalStep, View } from '../../src/core/workspace.ts';
import type { Actor, ConnState, Role } from '../../src/core/types.ts';
import type { AppointmentRecord, VisitStatus } from '../../src/seams/brain.ts';
import { CHANNELS } from '../../src/seams/motherboard.ts';
import type { Channel, IntakeEvent } from '../../src/seams/motherboard.ts';
import { createDemoWorld } from '../../src/sample/world.ts';
import type { DemoWorld } from '../../src/sample/world.ts';
import { DEMO_NOW, DEMO_OWNER, DEMO_STAFF, PHOTO_EVENT_ID, SCENARIOS } from '../../src/sample/data.ts';
import type { Scenario } from '../../src/sample/data.ts';

const NOW = '2026-12-05T10:44';
const OTHER_STAFF: Actor = { id: 'usr_desk_lee', name: 'Lee, front desk', kind: 'staff' };
const ASSISTANT: Actor = { id: 'uplift_ai', name: 'UPLIFT AI, scripted provider', kind: 'assistant' };

/* ---------- hand-built state ---------- */

function makeState(patch: Partial<AppState> = {}): AppState {
  return {
    ready: true,
    role: 'staff',
    viewer: DEMO_STAFF,
    mode: 'demo',
    now: NOW,
    view: 'today',
    itemId: null,
    item: null,
    proposalId: null,
    visits: [],
    events: [],
    unseenEventIds: [],
    notices: [],
    proposals: [],
    turns: [],
    composerText: '',
    provider: null,
    system: null,
    brainStats: null,
    systemFocusEventId: null,
    expanded: {},
    announcement: '',
    outboundAttempts: 0,
    ...patch,
  };
}

function visit(id: string, startsAt: string, status: VisitStatus = 'expected'): AppointmentRecord {
  return {
    id,
    kind: 'appointment',
    layer: 'general',
    title: `Visit ${id}`,
    body: '',
    links: [],
    personId: null,
    clientName: `Client ${id}`,
    startsAt,
    durationMin: 30,
    service: 'Lobe piercing',
    withStaff: 'Jun',
    status,
    checkedInAt: status === 'expected' ? null : startsAt,
    checkedInBy: status === 'expected' ? null : DEMO_STAFF.name,
    provenance: { sourceId: `bk_${id}`, sourceLabel: 'Booking app (separate system)', observedAt: '2026-12-01T09:00', checkedAt: '2026-12-05T10:41', recordedBy: 'Booking app sync (demo)', mode: 'demo' },
  };
}

function step(action: ProposalStep['action'], at: string, by: Actor = DEMO_STAFF, note: string | null = null): ProposalStep {
  return { at, by, action, note };
}

function proposal(id: string, status: DraftStatus, history: ProposalStep[], proposedBy: Actor = DEMO_STAFF): Proposal {
  return {
    id,
    title: `Proposal ${id}`,
    kind: 'note',
    audience: 'The desk',
    nextStep: 'Read it.',
    text: 'Text',
    aiText: null,
    edited: false,
    status,
    proposedBy,
    draftedWith: null,
    sourceEventId: null,
    sourceLabel: 'Front desk note, 9:20 AM',
    evidence: [],
    missing: [],
    history,
    externalEffects: 'none',
    mode: 'demo',
  };
}

function turn(id: string, aboutItemId: string | null, status: AiTurn['status'] = 'answered'): AiTurn {
  return { id, aboutItemId, ask: 'Brief and next step', askedAt: NOW, askedBy: DEMO_STAFF, status, answer: null, provider: null, draftText: '', draftStatus: 'none', proposalId: null };
}

function event(id: string, channel: Channel, observedAt: string): IntakeEvent {
  return {
    id,
    channel,
    connectionId: 'con_studio_line',
    from: { displayName: 'Someone', handle: '(555) 0100', personId: null },
    summary: 'Hello',
    attachment: null,
    linkedRecordIds: [],
    deliveries: 1,
    provenance: { sourceId: `src_${id}`, sourceLabel: 'Text message, studio line', observedAt, checkedAt: observedAt, recordedBy: 'Studio line reader (demo)', mode: 'demo' },
  };
}

const ids = (list: Array<{ id: string }>): string[] => list.map((x) => x.id);

/* ---------- real store over the sample ports ---------- */

interface Demo {
  world: DemoWorld;
  store: Store;
  /** Move the workspace clock. Takes effect in state on the next store action. */
  setClock(stamp: string): void;
  /** Let a moment pass (one second by default), as between two deliberate presses at a desk. */
  pause(ms?: number): void;
}

async function demo(scenario: Scenario = 'default', role: Role = 'staff'): Promise<Demo> {
  const world = createDemoWorld({ scenario, aiDelayMs: 0 });
  let clock = world.now();
  let steady = 0;
  const store = createStore({
    ports: world.ports,
    now: () => clock,
    role,
    viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER },
    mode: 'demo',
    proposals: world.proposals,
    clock: () => steady,
  });
  await store.init();
  return {
    world,
    store,
    setClock(stamp) {
      clock = stamp;
      store.toggle('clock-tick', true);
    },
    pause(ms = 1000) {
      steady += ms;
    },
  };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

/** Open an item, ask for a brief, queue the draft. Returns the new proposal's ID. */
async function queueBriefFor(store: Store, itemId: string): Promise<string> {
  await store.openItem(itemId);
  await store.askForBrief();
  const asked = store.getState().turns.at(-1)!;
  assert.equal(asked.status, 'answered');
  assert.equal(asked.draftStatus, 'draft', `${itemId} has a draft to queue`);
  await store.queueDraft(asked.id);
  const queued = store.getState().turns.find((t) => t.id === asked.id)!;
  assert.equal(queued.draftStatus, 'queued');
  assert.ok(queued.proposalId);
  return queued.proposalId;
}

/* ------------------------------------------------------------------------------------------ */

describe('visitTiming', () => {
  test('R10: on the demo day at 10:44 the 11:00 visit is due and the rest are later', async () => {
    const { store } = await demo('default');
    const state = store.getState();
    assert.deepEqual(
      state.visits.map((v) => [v.id, visitTiming(v, state.now)]),
      [
        ['apt_1100_okafor', 'due'],
        ['apt_1230_vidal', 'later'],
        ['apt_1400_park', 'later'],
        ['apt_1615_walkin', 'later'],
      ],
    );
  });

  const boundaries: Array<[number, string]> = [
    [600, 'later'],
    [22, 'later'],
    [21, 'later'],
    [20, 'due'],
    [19, 'due'],
    [1, 'due'],
    [0, 'due'],
    [-1, 'late'],
    [-59, 'late'],
    [-60, 'late'],
    [-61, 'late'],
    [-600, 'late'],
  ];
  for (const [minutesUntilStart, expected] of boundaries) {
    const label = minutesUntilStart >= 0 ? `starting in ${minutesUntilStart} min` : `that started ${-minutesUntilStart} min ago`;
    test(`R10: a visit ${label} with nobody checked in is "${expected}"`, () => {
      assert.equal(visitTiming(visit('v', addMinutes(NOW, minutesUntilStart)), NOW), expected);
    });
  }

  test('R10: a checked-in visit is "arrived" whatever the clock says', () => {
    for (const offset of [-600, -61, -1, 0, 1, 20, 21, 600]) {
      assert.equal(visitTiming(visit('v', addMinutes(NOW, offset), 'arrived'), NOW), 'arrived', `offset ${offset}`);
    }
  });

  test('R10: a finished visit is "done" whatever the clock says', () => {
    for (const offset of [-600, -1, 0, 20, 600]) {
      assert.equal(visitTiming(visit('v', addMinutes(NOW, offset), 'done'), NOW), 'done', `offset ${offset}`);
    }
  });

  test('R10: timing is counted in real minutes across midnight, month end and year end', () => {
    assert.equal(visitTiming(visit('v', '2026-12-06T00:05'), '2026-12-05T23:50'), 'due');
    assert.equal(visitTiming(visit('v', '2026-12-06T00:11'), '2026-12-05T23:50'), 'later');
    assert.equal(visitTiming(visit('v', '2026-12-05T23:59'), '2026-12-06T00:00'), 'late');
    assert.equal(visitTiming(visit('v', '2027-01-01T00:10'), '2026-12-31T23:55'), 'due');
    assert.equal(visitTiming(visit('v', '2026-12-01T00:00'), '2026-11-30T23:40'), 'due');
    assert.equal(visitTiming(visit('v', '2026-12-01T00:00'), '2026-11-30T23:39'), 'later');
  });

  test('R10: every visit at every minute of the demo day gets exactly one of the five timings', () => {
    const allowed = new Set(['arrived', 'late', 'due', 'later', 'done']);
    const v = visit('v', '2026-12-05T11:00');
    let previous = 'later';
    const order = ['later', 'due', 'late'];
    for (let minute = 0; minute < 1440; minute++) {
      const timing = visitTiming(v, addMinutes('2026-12-05T00:00', minute));
      assert.ok(allowed.has(timing));
      assert.ok(order.indexOf(timing) >= order.indexOf(previous), `timing never goes backwards (${previous} → ${timing} at minute ${minute})`);
      previous = timing;
    }
    assert.equal(previous, 'late');
  });

  test('R10: reading the timing does not change the visit', () => {
    const v = visit('v', '2026-12-05T11:00');
    const before = JSON.stringify(v);
    visitTiming(v, NOW);
    assert.equal(JSON.stringify(v), before);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('nextVisit / otherVisits', () => {
  test('R10 [default]: at 10:44 the next visit is Rae Okafor at 11:00 and the other three follow in time order', async () => {
    const { store } = await demo('default');
    const state = store.getState();
    assert.equal(nextVisit(state)?.id, 'apt_1100_okafor');
    assert.deepEqual(ids(otherVisits(state)), ['apt_1230_vidal', 'apt_1400_park', 'apt_1615_walkin']);
  });

  for (const scenario of SCENARIOS) {
    test(`R10 [${scenario}]: the next visit is ${scenario === 'empty' ? 'nobody — nothing is booked' : 'the 11:00'} for staff and owner alike`, async () => {
      for (const role of ['staff', 'owner'] as Role[]) {
        const { store } = await demo(scenario, role);
        const state = store.getState();
        if (scenario === 'empty') {
          assert.deepEqual(state.visits, []);
          assert.equal(nextVisit(state), null);
          assert.deepEqual(otherVisits(state), []);
        } else {
          assert.equal(nextVisit(state)?.id, 'apt_1100_okafor');
          assert.equal(otherVisits(state).length, 3);
        }
        assert.equal(state.outboundAttempts, 0);
      }
    });
  }

  test('R10: after check-in the next visit moves on, and the checked-in visit stays listed as arrived', async () => {
    // Each check-in here is its own press, a second after the last (see the double-press tests below).
    const { store, pause } = await demo('default');
    await store.checkIn('apt_1100_okafor');
    let state = store.getState();
    assert.equal(nextVisit(state)?.id, 'apt_1230_vidal');
    assert.deepEqual(ids(otherVisits(state)), ['apt_1100_okafor', 'apt_1400_park', 'apt_1615_walkin']);
    assert.equal(visitTiming(state.visits[0]!, state.now), 'arrived');

    pause();
    await store.checkIn('apt_1100_okafor'); // again: nothing moves
    state = store.getState();
    assert.equal(nextVisit(state)?.id, 'apt_1230_vidal');
    assert.equal(state.visits.filter((v) => v.status === 'arrived').length, 1);

    pause();
    await store.checkIn('apt_does_not_exist');
    assert.equal(nextVisit(store.getState())?.id, 'apt_1230_vidal');

    pause();
    await store.checkIn('apt_1230_vidal');
    pause();
    await store.checkIn('apt_1400_park');
    pause();
    await store.checkIn('apt_1615_walkin');
    state = store.getState();
    assert.equal(nextVisit(state), null, 'everyone is in');
    assert.equal(otherVisits(state).length, 4);
    assert.equal(state.outboundAttempts, 0);
  });

  test('R10: a visit nobody checked in stays "next" for exactly one hour after its start, then the following visit takes over', async () => {
    const { store, setClock } = await demo('default');
    const at = (clock: string): string | null => {
      setClock(`2026-12-05T${clock}`);
      assert.equal(store.getState().now, `2026-12-05T${clock}`);
      return nextVisit(store.getState())?.id ?? null;
    };
    assert.equal(at('10:59'), 'apt_1100_okafor');
    assert.equal(at('11:00'), 'apt_1100_okafor');
    assert.equal(at('11:01'), 'apt_1100_okafor'); // late, still the one to look at
    assert.equal(at('11:59'), 'apt_1100_okafor');
    assert.equal(at('12:00'), 'apt_1100_okafor'); // exactly one hour
    assert.equal(at('12:01'), 'apt_1230_vidal');
    assert.equal(at('13:30'), 'apt_1230_vidal');
    assert.equal(at('13:31'), 'apt_1400_park');
    assert.equal(at('15:00'), 'apt_1400_park');
    assert.equal(at('15:01'), 'apt_1615_walkin');
    assert.equal(at('17:15'), 'apt_1615_walkin');
    assert.equal(at('17:16'), null);
    assert.equal(at('23:59'), null);
    assert.equal(store.getState().outboundAttempts, 0);
  });

  test('R10: a missed visit past its hour is still listed (as late) — it is never dropped from the day', async () => {
    const { store, setClock } = await demo('default');
    setClock('2026-12-05T12:01');
    const state = store.getState();
    assert.deepEqual(ids(otherVisits(state)), ['apt_1100_okafor', 'apt_1400_park', 'apt_1615_walkin']);
    assert.equal(visitTiming(state.visits[0]!, state.now), 'late');
    assert.equal(state.visits.length, 4);
  });

  test('R10: a late visit within its hour comes before a later visit that is due', () => {
    const state = makeState({ visits: [visit('late', addMinutes(NOW, -30)), visit('due', addMinutes(NOW, 5)), visit('later', addMinutes(NOW, 120))] });
    assert.equal(nextVisit(state)?.id, 'late');
    assert.deepEqual(ids(otherVisits(state)), ['due', 'later']);
  });

  test('R10: arrived and finished visits are never "next"', () => {
    const state = makeState({
      visits: [visit('done', addMinutes(NOW, -90), 'done'), visit('arrived-late', addMinutes(NOW, -10), 'arrived'), visit('arrived-early', addMinutes(NOW, 10), 'arrived'), visit('expected', addMinutes(NOW, 30))],
    });
    assert.equal(nextVisit(state)?.id, 'expected');
    assert.deepEqual(ids(otherVisits(state)), ['done', 'arrived-late', 'arrived-early']);
  });

  test('R10: with nothing booked, everyone in, or every visit long past, there is no next visit', () => {
    assert.equal(nextVisit(makeState()), null);
    assert.deepEqual(otherVisits(makeState()), []);
    const allIn = makeState({ visits: [visit('a', addMinutes(NOW, 16), 'arrived'), visit('b', addMinutes(NOW, 60), 'done')] });
    assert.equal(nextVisit(allIn), null);
    assert.deepEqual(ids(otherVisits(allIn)), ['a', 'b']);
    const longPast = makeState({ visits: [visit('a', addMinutes(NOW, -61)), visit('b', addMinutes(NOW, -600))] });
    assert.equal(nextVisit(longPast), null);
    assert.deepEqual(ids(otherVisits(longPast)), ['a', 'b']);
  });

  test('R10: the grace hour is counted in real minutes across midnight', () => {
    const lateEvening = visit('v', '2026-12-05T23:30');
    assert.equal(nextVisit(makeState({ now: '2026-12-06T00:30', visits: [lateEvening] }))?.id, 'v');
    assert.equal(nextVisit(makeState({ now: '2026-12-06T00:31', visits: [lateEvening] })), null);
  });

  test('R10: at every minute of the day, the next visit plus the other visits are exactly today’s visits — none lost, none twice', async () => {
    const { store } = await demo('default');
    const base = store.getState();
    for (let minute = 0; minute < 1440; minute++) {
      const state: AppState = { ...base, now: addMinutes('2026-12-05T00:00', minute) };
      const next = nextVisit(state);
      const others = otherVisits(state);
      const all = [...(next ? [next.id] : []), ...ids(others)].sort();
      assert.deepEqual(all, ids(base.visits).sort(), `at minute ${minute}`);
      assert.equal(others.length, base.visits.length - (next ? 1 : 0));
      if (next) assert.equal(next.status, 'expected');
      // the other visits stay in start order
      const starts = others.map((v) => v.startsAt);
      assert.deepEqual(starts, starts.slice().sort());
    }
  });

  test('R10: a visit that reaches Brain late but starts earlier is still the next visit', async () => {
    const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
    await world.ports.brain.ingest({ ...visit('apt_1050_squeezed_in', '2026-12-05T10:50'), provenance: { sourceId: 'bk_apt_9100', sourceLabel: 'Booking app (separate system)', observedAt: '2026-12-05T10:40', checkedAt: '2026-12-05T10:41', recordedBy: 'Booking app sync (demo)', mode: 'demo' } });
    const store = createStore({ ports: world.ports, now: world.now, role: 'staff', viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER }, mode: 'demo', proposals: world.proposals });
    await store.init();
    const state = store.getState();
    assert.deepEqual(ids(state.visits), ['apt_1050_squeezed_in', 'apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park', 'apt_1615_walkin']);
    assert.equal(nextVisit(state)?.id, 'apt_1050_squeezed_in');
  });

  test('R10: selectors do not change the state they read', async () => {
    const { store } = await demo('default');
    const state = store.getState();
    const before = JSON.stringify(state);
    nextVisit(state);
    otherVisits(state);
    queuedProposals(state);
    returnedToViewer(state);
    closedProposals(state);
    turnsFor(state, null);
    newestEvent(state);
    assert.equal(JSON.stringify(state), before);
    assert.equal(store.getState(), state, 'no selector triggered a store update');
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('queuedProposals / lastQueuedAt', () => {
  test('R6 [default]: the two waiting proposals are listed oldest first — the 9:58 reply above the 10:41 handoff', async () => {
    const { store } = await demo('default');
    const state = store.getState();
    assert.deepEqual(ids(queuedProposals(state)), ['prp_aftercare_park', 'prp_handoff_jun']);
    assert.deepEqual(queuedProposals(state).map(lastQueuedAt), ['2026-12-05T09:58', '2026-12-05T10:41']);
  });

  test('R6: the draft UPLIFT AI writes from Rae Okafor’s 10:38 text is the handoff already waiting in Review — queueing it adds nothing and points there', async () => {
    const { store } = await demo('default');
    const waiting = store.getState().proposals.find((p) => p.id === 'prp_handoff_jun')!;
    assert.equal(waiting.sourceEventId, 'evt_text_okafor');
    const pointed = await queueBriefFor(store, 'evt_text_okafor');
    assert.equal(pointed, 'prp_handoff_jun');
    assert.deepEqual(ids(queuedProposals(store.getState())), ['prp_aftercare_park', 'prp_handoff_jun'], 'no second proposal');
  });

  test('R10 [empty]: nothing is waiting', async () => {
    const { store } = await demo('empty');
    const state = store.getState();
    assert.deepEqual(queuedProposals(state), []);
    assert.deepEqual(returnedToViewer(state), []);
    assert.deepEqual(closedProposals(state), []);
  });

  test('R6: only queued proposals wait for a reviewer', () => {
    const q = [step('queued', '2026-12-05T09:00')];
    const state = makeState({
      proposals: [
        proposal('approved', 'approved', [...q, step('approved', '2026-12-05T09:30', DEMO_OWNER)]),
        proposal('queued', 'queued', q),
        proposal('returned', 'returned', [...q, step('returned', '2026-12-05T09:30', DEMO_OWNER)]),
        proposal('dismissed', 'dismissed', [...q, step('dismissed', '2026-12-05T09:30', DEMO_OWNER)]),
        proposal('draft', 'draft', [step('drafted', '2026-12-05T09:00', ASSISTANT)]),
      ],
    });
    assert.deepEqual(ids(queuedProposals(state)), ['queued']);
  });

  test('R6: the longest wait is on top, whatever order the proposals are held in', () => {
    const at = (clock: string) => [step('queued', `2026-12-05T${clock}`)];
    const list = [proposal('c', 'queued', at('10:30')), proposal('a', 'queued', at('08:05')), proposal('d', 'queued', at('10:43')), proposal('b', 'queued', at('09:59'))];
    assert.deepEqual(ids(queuedProposals(makeState({ proposals: list }))), ['a', 'b', 'c', 'd']);
    assert.deepEqual(ids(queuedProposals(makeState({ proposals: list.slice().reverse() }))), ['a', 'b', 'c', 'd']);
  });

  test('R6: a proposal queued yesterday is above everything queued today', () => {
    const state = makeState({
      proposals: [
        proposal('today-early', 'queued', [step('queued', '2026-12-05T00:01')]),
        proposal('yesterday-late', 'queued', [step('queued', '2026-12-04T23:59')]),
        proposal('last-month', 'queued', [step('queued', '2026-11-30T18:00')]),
        proposal('last-year', 'queued', [step('queued', '2025-12-31T18:00')]),
      ],
    });
    assert.deepEqual(ids(queuedProposals(state)), ['last-year', 'last-month', 'yesterday-late', 'today-early']);
  });

  test('R6: a proposal that was returned and queued again waits from its latest queueing, not its first', () => {
    const requeued = proposal('requeued', 'queued', [
      step('queued', '2026-12-05T08:00'),
      step('returned', '2026-12-05T09:00', DEMO_OWNER, 'Shorter please.'),
      step('queued', '2026-12-05T10:40'),
    ]);
    const steady = proposal('steady', 'queued', [step('queued', '2026-12-05T09:30')]);
    assert.equal(lastQueuedAt(requeued), '2026-12-05T10:40');
    assert.deepEqual(ids(queuedProposals(makeState({ proposals: [requeued, steady] }))), ['steady', 'requeued']);
  });

  test('R6: lastQueuedAt reads the latest "queued" step and ignores drafted / edited / review steps', () => {
    const p = proposal('p', 'queued', [
      step('drafted', '2026-12-05T09:57', ASSISTANT),
      step('edited', '2026-12-05T09:58'),
      step('queued', '2026-12-05T09:58'),
      step('returned', '2026-12-05T10:10', DEMO_OWNER),
      step('queued', '2026-12-05T10:20'),
      step('approved', '2026-12-05T10:30', DEMO_OWNER),
    ]);
    assert.equal(lastQueuedAt(p), '2026-12-05T10:20');
    assert.equal(lastQueuedAt(proposal('one', 'queued', [step('queued', '2026-12-05T09:20')])), '2026-12-05T09:20');
  });

  test('R6: a proposal with a damaged history is still listed and never crashes the queue', () => {
    const noQueuedStep = proposal('no-queued-step', 'queued', [step('drafted', '2026-12-05T09:00', ASSISTANT)]);
    const noHistory = proposal('no-history', 'queued', []);
    assert.equal(lastQueuedAt(noQueuedStep), '2026-12-05T09:00');
    assert.equal(lastQueuedAt(noHistory), '');
    const state = makeState({ proposals: [proposal('ok', 'queued', [step('queued', '2026-12-05T09:30')]), noQueuedStep, noHistory] });
    assert.deepEqual(ids(queuedProposals(state)).sort(), ['no-history', 'no-queued-step', 'ok']);
  });

  test('R6: listing the queue does not reorder the proposals held in state', () => {
    const list = [proposal('c', 'queued', [step('queued', '2026-12-05T10:30')]), proposal('a', 'queued', [step('queued', '2026-12-05T08:05')])];
    const state = makeState({ proposals: list });
    queuedProposals(state);
    assert.deepEqual(ids(state.proposals), ['c', 'a']);
    assert.equal(state.proposals, list);
  });

  test('R6: a draft queued now goes below the proposals that were already waiting', async () => {
    const { store } = await demo('default');
    const made = await queueBriefFor(store, 'evt_dm_lowtide');
    const state = store.getState();
    assert.deepEqual(ids(queuedProposals(state)), ['prp_aftercare_park', 'prp_handoff_jun', made]);
    assert.equal(state.outboundAttempts, 0);
  });

  test('R6: two drafts queued in the same minute are listed in the order they were queued — the first one waits longest', async () => {
    // The demo clock stands at 10:44, so everything queued in a demo carries the same minute.
    // "Oldest first so the longest wait is on top" still has to hold between those.
    const { store, world } = await demo('default');
    world.deliverPhoto();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const first = await queueBriefFor(store, PHOTO_EVENT_ID);
    const second = await queueBriefFor(store, 'evt_dm_lowtide');
    assert.notEqual(first, second);
    const order = ids(queuedProposals(store.getState()));
    assert.deepEqual(order, ['prp_aftercare_park', 'prp_handoff_jun', first, second], 'the draft queued second is listed below the one queued first');
    assert.equal(store.getState().outboundAttempts, 0);
  });

  test('R6/R7: a queued draft waits in Review with no external effect, proposed by the person and not by UPLIFT AI', async () => {
    const { store } = await demo('default');
    const made = await queueBriefFor(store, 'evt_dm_lowtide');
    const queued = queuedProposals(store.getState()).find((p) => p.id === made)!;
    assert.equal(queued.proposedBy.id, DEMO_STAFF.id);
    assert.notEqual(queued.proposedBy.kind, 'assistant');
    assert.equal(queued.externalEffects, 'none');
    assert.equal(lastQueuedAt(queued), DEMO_NOW);
    assert.equal(store.getState().outboundAttempts, 0);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('returnedToViewer / closedProposals', () => {
  const queuedThenReturned = [step('queued', '2026-12-05T09:00'), step('returned', '2026-12-05T09:30', DEMO_OWNER, 'Add the time.')];

  test('R6: a returned proposal goes back to the person who proposed it — and to nobody else', () => {
    const mine = proposal('mine', 'returned', queuedThenReturned, DEMO_STAFF);
    const theirs = proposal('theirs', 'returned', queuedThenReturned, OTHER_STAFF);
    const owners = proposal('owners', 'returned', queuedThenReturned, DEMO_OWNER);
    const proposals = [mine, theirs, owners];

    const asDana = makeState({ role: 'staff', viewer: DEMO_STAFF, proposals });
    assert.deepEqual(ids(returnedToViewer(asDana)), ['mine']);
    assert.deepEqual(ids(closedProposals(asDana)), ['theirs', 'owners']);

    const asLee = makeState({ role: 'staff', viewer: OTHER_STAFF, proposals });
    assert.deepEqual(ids(returnedToViewer(asLee)), ['theirs']);
    assert.deepEqual(ids(closedProposals(asLee)), ['mine', 'owners']);

    const asOwner = makeState({ role: 'owner', viewer: DEMO_OWNER, proposals });
    assert.deepEqual(ids(returnedToViewer(asOwner)), ['owners']);
    assert.deepEqual(ids(closedProposals(asOwner)), ['mine', 'theirs']);
  });

  test('R2: the proposer is matched by ID, never by name', () => {
    const sameNameOtherPerson: Actor = { id: 'usr_desk_dana_2', name: DEMO_STAFF.name, kind: 'staff' };
    const sameIdRenamed: Actor = { id: DEMO_STAFF.id, name: 'Dana M., front desk', kind: 'staff' };
    const state = makeState({
      viewer: DEMO_STAFF,
      proposals: [proposal('same-name', 'returned', queuedThenReturned, sameNameOtherPerson), proposal('same-id', 'returned', queuedThenReturned, sameIdRenamed)],
    });
    assert.deepEqual(ids(returnedToViewer(state)), ['same-id']);
    assert.deepEqual(ids(closedProposals(state)), ['same-name']);
  });

  test('R6: approved and dismissed proposals are closed for everyone, including the proposer', () => {
    const q = [step('queued', '2026-12-05T09:00')];
    const proposals = [
      proposal('approved', 'approved', [...q, step('approved', '2026-12-05T09:30', DEMO_OWNER)]),
      proposal('dismissed', 'dismissed', [...q, step('dismissed', '2026-12-05T09:30', DEMO_OWNER)]),
    ];
    for (const viewer of [DEMO_STAFF, OTHER_STAFF, DEMO_OWNER]) {
      const state = makeState({ viewer, role: viewer.kind === 'owner' ? 'owner' : 'staff', proposals });
      assert.deepEqual(ids(closedProposals(state)), ['approved', 'dismissed']);
      assert.deepEqual(returnedToViewer(state), []);
      assert.deepEqual(queuedProposals(state), []);
    }
  });

  test('R6: every proposal a person put forward is in exactly one list for every viewer — waiting, returned to me, or closed', () => {
    const q = [step('queued', '2026-12-05T09:00')];
    const statuses: DraftStatus[] = ['queued', 'approved', 'returned', 'dismissed'];
    const proposals: Proposal[] = [];
    for (const by of [DEMO_STAFF, OTHER_STAFF, DEMO_OWNER]) {
      for (const status of statuses) proposals.push(proposal(`${by.id}:${status}`, status, status === 'queued' ? q : [...q, step(status as ProposalStep['action'], '2026-12-05T09:30', DEMO_OWNER)], by));
    }
    for (const viewer of [DEMO_STAFF, OTHER_STAFF, DEMO_OWNER]) {
      const state = makeState({ viewer, role: viewer.kind === 'owner' ? 'owner' : 'staff', proposals });
      const lists = [queuedProposals(state), returnedToViewer(state), closedProposals(state)];
      const seen = lists.flatMap(ids);
      assert.equal(seen.length, proposals.length, `${viewer.name}: nothing listed twice or dropped`);
      assert.deepEqual(seen.slice().sort(), ids(proposals).sort());
      assert.ok(returnedToViewer(state).every((p) => p.proposedBy.id === viewer.id && p.status === 'returned'));
      assert.ok(closedProposals(state).every((p) => p.status !== 'queued'));
    }
  });

  test('R6: a returned proposal is closed for the reviewer and comes back to the proposer after a role switch', async () => {
    const { store } = await demo('default', 'owner');
    await store.decide('prp_aftercare_park', 'return', '  Name the balm first.  ');
    let state = store.getState();
    assert.deepEqual(ids(queuedProposals(state)), ['prp_handoff_jun']);
    assert.deepEqual(returnedToViewer(state), [], 'the owner did not propose it');
    assert.deepEqual(ids(closedProposals(state)), ['prp_aftercare_park']);

    await store.setRole('staff');
    state = store.getState();
    assert.deepEqual(ids(returnedToViewer(state)), ['prp_aftercare_park']);
    assert.deepEqual(closedProposals(state), []);
    const returned = returnedToViewer(state)[0]!;
    assert.equal(returned.history.at(-1)!.action, 'returned');
    assert.equal(returned.history.at(-1)!.by.id, DEMO_OWNER.id);
    assert.equal(returned.history.at(-1)!.note, 'Name the balm first.');

    // The proposer edits it and queues it again: it leaves "returned" and waits at the back.
    store.editProposal('prp_aftercare_park', 'Hi Ines — which balm is it? Mika will check before starting.');
    await store.requeueProposal('prp_aftercare_park');
    state = store.getState();
    assert.deepEqual(returnedToViewer(state), []);
    assert.deepEqual(ids(queuedProposals(state)), ['prp_handoff_jun', 'prp_aftercare_park']);
    assert.equal(lastQueuedAt(queuedProposals(state)[1]!), DEMO_NOW);
    assert.equal(state.outboundAttempts, 0);
  });

  test('R6/R7: approve, dismiss and a second decision on the same proposal close it once, with nothing sent', async () => {
    const { store, world } = await demo('default', 'owner');
    await store.decide('prp_handoff_jun', 'approve');
    await store.decide('prp_handoff_jun', 'dismiss'); // already decided: ignored
    await store.decide('prp_handoff_jun', 'approve');
    await store.decide('prp_aftercare_park', 'dismiss');
    await store.decide('prp_does_not_exist', 'approve');
    const state = store.getState();
    assert.deepEqual(queuedProposals(state), []);
    assert.deepEqual(ids(closedProposals(state)).sort(), ['prp_aftercare_park', 'prp_handoff_jun']);
    assert.equal(state.proposals.find((p) => p.id === 'prp_handoff_jun')!.status, 'approved');
    // One decision step, after the drafting and queueing it arrived with.
    assert.equal(state.proposals.find((p) => p.id === 'prp_handoff_jun')!.history.filter((h) => h.action !== 'queued' && h.action !== 'drafted').length, 1);
    const decisions = await world.ports.brain.query({ role: 'owner', purpose: 'workspace', kinds: ['decision'] });
    assert.equal(decisions.records.filter((r) => r.provenance.sourceLabel === 'Review in UPLIFT OS').length, 2, 'one decision per proposal, not one per click');
    assert.equal(state.outboundAttempts, 0);
    assert.equal(world.ports.outbound.log().length, 0);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('openProposal', () => {
  test('R6: the open proposal is found by ID; nothing open or an unknown ID gives null', () => {
    const p = proposal('p1', 'queued', [step('queued', '2026-12-05T09:00')]);
    assert.equal(openProposal(makeState({ proposals: [p], proposalId: 'p1' })), p);
    assert.equal(openProposal(makeState({ proposals: [p], proposalId: null })), null);
    assert.equal(openProposal(makeState({ proposals: [p], proposalId: 'nope' })), null);
    assert.equal(openProposal(makeState({ proposals: [], proposalId: 'p1' })), null);
  });

  test('R6: opening a proposal in the store shows that proposal, and closing it shows none', async () => {
    const { store } = await demo('default');
    store.openProposal('prp_handoff_jun');
    assert.equal(openProposal(store.getState())?.id, 'prp_handoff_jun');
    assert.equal(store.getState().view, 'review');
    store.openProposal('prp_does_not_exist');
    assert.equal(openProposal(store.getState()), null);
    store.openProposal(null);
    assert.equal(openProposal(store.getState()), null);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('turnsFor / aiThinking', () => {
  test('R5: answers are shown beside the item they are about — and Today’s answers only on Today', () => {
    const turns = [turn('t1', null), turn('t2', 'evt_a'), turn('t3', 'apt_b'), turn('t4', 'evt_a'), turn('t5', null)];
    const state = makeState({ turns });
    assert.deepEqual(ids(turnsFor(state, null)), ['t1', 't5']);
    assert.deepEqual(ids(turnsFor(state, 'evt_a')), ['t2', 't4']);
    assert.deepEqual(ids(turnsFor(state, 'apt_b')), ['t3']);
    assert.deepEqual(turnsFor(state, 'evt_unknown'), []);
    assert.deepEqual(turnsFor(state, ''), [], 'an empty ID is not "Today"');
    assert.deepEqual(turnsFor(makeState(), null), []);
  });

  test('R5: turns asked through the store land beside the right item, oldest first', async () => {
    const { store, pause } = await demo('default');
    await store.askForBrief(); // about Today
    await store.openItem('evt_text_okafor');
    await store.askForBrief();
    pause(); // a second question about the same item, asked a moment later
    store.setComposerText('  Is she usually late?  ');
    await store.submitComposer();
    store.closeItem();
    store.setComposerText('   '); // whitespace only: not a question
    await store.submitComposer();
    const state = store.getState();
    assert.equal(state.turns.length, 3);
    assert.deepEqual(turnsFor(state, null).map((t) => t.ask), ['Brief and next step']);
    assert.deepEqual(turnsFor(state, 'evt_text_okafor').map((t) => t.ask), ['Brief and next step', 'Is she usually late?']);
    assert.deepEqual(turnsFor(state, 'apt_1100_okafor'), []);
    for (const t of state.turns) {
      assert.equal(t.status, 'answered');
      assert.ok(t.answer);
      for (const fact of t.answer.facts) {
        assert.ok(fact.evidenceIds.length > 0);
        for (const id of fact.evidenceIds) assert.ok(t.answer.evidence.some((e) => e.id === id), `${id} resolves`);
      }
    }
    assert.equal(state.outboundAttempts, 0);
  });

  test('R9: "thinking" is true only while a question is unanswered — busy and unavailable are not thinking', () => {
    assert.equal(aiThinking(makeState()), false);
    assert.equal(aiThinking(makeState({ turns: [turn('a', null, 'answered'), turn('b', null, 'busy'), turn('c', null, 'unavailable')] })), false);
    assert.equal(aiThinking(makeState({ turns: [turn('a', null, 'answered'), turn('b', 'evt_a', 'thinking')] })), true);
  });

  test('R9: while a slow provider is thinking, check-in still works and the next visit moves on', async () => {
    const { store, world } = await demo('default');
    world.setAiDelay(25);
    const pending = store.askForBrief();
    assert.equal(aiThinking(store.getState()), true);
    assert.equal(turnsFor(store.getState(), null)[0]!.status, 'thinking');

    await store.checkIn('apt_1100_okafor');
    store.go('review');
    store.openProposal('prp_handoff_jun');
    assert.equal(aiThinking(store.getState()), true, 'still thinking — nothing waited for it');
    assert.equal(nextVisit(store.getState())?.id, 'apt_1230_vidal');
    assert.equal(openProposal(store.getState())?.id, 'prp_handoff_jun');
    assert.equal(store.getState().ready, true);

    await pending;
    assert.equal(aiThinking(store.getState()), false);
    assert.equal(turnsFor(store.getState(), null)[0]!.status, 'answered');
    assert.equal(nextVisit(store.getState())?.id, 'apt_1230_vidal');
    assert.equal(store.getState().outboundAttempts, 0);
  });

  test('R5/R9: a busy or unavailable provider leaves a kept question that is not "thinking", and Today is intact', async () => {
    for (const status of ['busy', 'unavailable'] as const) {
      const { store, world } = await demo('default');
      world.setAiStatus(status);
      await store.askForBrief();
      const state = store.getState();
      assert.equal(aiThinking(state), false);
      assert.equal(turnsFor(state, null)[0]!.status, status);
      assert.equal(turnsFor(state, null)[0]!.answer, null);
      assert.equal(state.provider?.status, status);
      assert.equal(nextVisit(state)?.id, 'apt_1100_okafor');
      assert.equal(state.visits.length, 4);
      assert.equal(state.events.length, 4);
      assert.equal(state.outboundAttempts, 0);
    }
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('events', () => {
  test('R1: the newest arrival is the first event; an empty inbox has none', () => {
    const events = [event('newest', 'photo', '2026-12-05T10:44'), event('older', 'text', '2026-12-05T10:38')];
    assert.equal(newestEvent(makeState({ events }))?.id, 'newest');
    assert.equal(newestEvent(makeState()), null);
  });

  test('R10: the newest arrival on the demo day is Rae Okafor’s 10:38 text, then the photo once it arrives', async () => {
    const { store, world } = await demo('default');
    assert.equal(newestEvent(store.getState())?.id, 'evt_text_okafor');
    assert.equal(isUnseen(store.getState(), 'evt_text_okafor'), false, 'what was already there at opening is not "new"');
    world.deliverPhoto();
    await settle();
    assert.equal(newestEvent(store.getState())?.id, PHOTO_EVENT_ID);
    assert.equal(isUnseen(store.getState(), PHOTO_EVENT_ID), true);
    await store.openItem(PHOTO_EVENT_ID);
    assert.equal(isUnseen(store.getState(), PHOTO_EVENT_ID), false);
    assert.equal(store.getState().outboundAttempts, 0);
  });

  test('R2 [duplicate]: a photo delivered twice is one row, new once, with the repeat counted', async () => {
    const { store, world } = await demo('duplicate');
    const outcomes = world.deliverPhoto();
    assert.deepEqual(outcomes.map((o) => o.outcome), ['added', 'duplicate']);
    await settle();
    let state = store.getState();
    assert.equal(state.events.filter((e) => e.id === PHOTO_EVENT_ID).length, 1);
    assert.equal(eventsByChannel(state.events, 'photo').length, 1);
    assert.equal(newestEvent(state)?.deliveries, 2);
    assert.deepEqual(state.unseenEventIds, [PHOTO_EVENT_ID]);

    await store.openItem(PHOTO_EVENT_ID);
    world.deliverPhoto(); // delivered again after it was opened
    await settle();
    state = store.getState();
    assert.equal(state.events.filter((e) => e.id === PHOTO_EVENT_ID).length, 1);
    assert.equal(newestEvent(state)?.deliveries, 4);
    assert.equal(isUnseen(state, PHOTO_EVENT_ID), false, 'a repeat of something already opened is not new again');
    assert.equal(state.events.length, 5);
    assert.equal(state.outboundAttempts, 0);
  });

  test('R10 [empty]: there is no newest arrival until the photo comes, and it then matches no client', async () => {
    const { store, world } = await demo('empty');
    assert.equal(newestEvent(store.getState()), null);
    world.deliverPhoto();
    await settle();
    const newest = newestEvent(store.getState());
    assert.equal(newest?.id, PHOTO_EVENT_ID);
    assert.equal(newest?.from.personId, null);
    assert.deepEqual(newest?.linkedRecordIds, []);
    assert.equal(nextVisit(store.getState()), null);
  });

  test('R1: isUnseen is true only for IDs in the unseen list', () => {
    const state = makeState({ unseenEventIds: ['evt_a'] });
    assert.equal(isUnseen(state, 'evt_a'), true);
    assert.equal(isUnseen(state, 'evt_b'), false);
    assert.equal(isUnseen(state, ''), false);
  });

  test('R4: events split by channel without losing, repeating or reordering any', async () => {
    const { store, world } = await demo('default');
    world.deliverPhoto();
    await settle();
    const events = store.getState().events;
    const split = CHANNELS.map((channel) => eventsByChannel(events, channel));
    assert.deepEqual(split.map((list) => list.length), [1, 1, 1, 1, 1]);
    assert.deepEqual(split.flatMap(ids).sort(), ids(events).sort());
    for (let i = 0; i < CHANNELS.length; i++) assert.ok(split[i]!.every((e) => e.channel === CHANNELS[i]));
    const texts = [event('t2', 'text', '2026-12-05T10:40'), event('p', 'photo', '2026-12-05T10:39'), event('t1', 'text', '2026-12-05T10:38')];
    assert.deepEqual(ids(eventsByChannel(texts, 'text')), ['t2', 't1']);
    assert.deepEqual(eventsByChannel(texts, 'mail'), []);
    assert.deepEqual(eventsByChannel([], 'text'), []);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('canSee and labels', () => {
  test('R8: staff cannot see SYSTEM; the owner can', () => {
    assert.equal(canSee('system', 'staff'), false);
    assert.equal(canSee('system', 'owner'), true);
  });

  test('R8: every everyday view is open to both roles, and SYSTEM is not an everyday view', () => {
    assert.deepEqual(EVERYDAY_VIEWS, ['today', 'calendar', 'inbox', 'review']);
    assert.equal((EVERYDAY_VIEWS as string[]).includes('system'), false);
    for (const view of EVERYDAY_VIEWS) {
      assert.equal(canSee(view, 'staff'), true, view);
      assert.equal(canSee(view, 'owner'), true, view);
    }
  });

  test('R8: anything that is not the owner is refused SYSTEM (fails closed)', () => {
    for (const role of ['artist', 'assistant', 'system', 'Owner', 'OWNER', '', 'admin']) {
      assert.equal(canSee('system', role as Role), false, JSON.stringify(role));
    }
  });

  test('R8: canSee agrees with what the store lets each role open', async () => {
    const views: View[] = ['today', 'calendar', 'inbox', 'review', 'system'];
    for (const role of ['staff', 'owner'] as Role[]) {
      const { store } = await demo('default', role);
      for (const view of views) {
        store.go('today');
        store.go(view);
        assert.equal(store.getState().view === view, canSee(view, role), `${role} → ${view}`);
      }
      assert.equal(store.getState().system !== null, role === 'owner');
      assert.equal(store.getState().brainStats !== null, role === 'owner');
    }
  });

  test('R8: switching owner → staff leaves SYSTEM at once and nothing owner-only stays in state', async () => {
    const { store } = await demo('stale', 'owner');
    store.inspectSource('prp_aftercare_park');
    assert.equal(store.getState().view, 'system');
    assert.ok(store.getState().system);
    const switching = store.setRole('staff');
    // Checked before the switch finishes loading: the owner data must already be gone.
    let state = store.getState();
    assert.equal(state.role, 'staff');
    assert.equal(canSee(state.view, state.role), true);
    assert.equal(state.view, 'today');
    assert.equal(state.system, null);
    assert.equal(state.brainStats, null);
    assert.equal(state.systemFocusEventId, null);
    await switching;
    state = store.getState();
    assert.equal(state.system, null);
    assert.equal(state.brainStats, null);
    assert.equal(state.notices.length, 3, 'staff still get the plain-language notices');
    store.go('system');
    store.inspectSource('prp_aftercare_park');
    assert.equal(store.getState().view, 'today');
    assert.equal(store.getState().systemFocusEventId, null);
    assert.equal(store.getState().outboundAttempts, 0);
  });

  test('R4: connected, stale, offline and unknown each have their own word', () => {
    const states: ConnState[] = ['connected', 'stale', 'offline', 'unknown'];
    const labels = states.map((s) => STATE_LABEL[s]);
    assert.deepEqual(Object.keys(STATE_LABEL).sort(), states.slice().sort());
    assert.ok(labels.every((l) => typeof l === 'string' && l.trim().length > 0));
    assert.equal(new Set(labels.map((l) => l.toLowerCase())).size, 4, 'four states, four different words');
    assert.notEqual(STATE_LABEL.unknown.toLowerCase(), STATE_LABEL.offline.toLowerCase(), '"unknown" is never shown as "offline"');
    assert.notEqual(STATE_LABEL.stale.toLowerCase(), STATE_LABEL.connected.toLowerCase(), '"stale" is never shown as "connected"');
  });

  test('R4: every intake channel and every view has a label', () => {
    for (const channel of CHANNELS) {
      assert.ok(CHANNEL_LABEL[channel]?.trim().length > 0, channel);
      assert.ok(CHANNEL_PLURAL[channel]?.trim().length > 0, channel);
    }
    assert.equal(new Set(CHANNELS.map((c) => CHANNEL_LABEL[c])).size, CHANNELS.length);
    assert.equal(new Set(CHANNELS.map((c) => CHANNEL_PLURAL[c])).size, CHANNELS.length);
    for (const view of ['today', 'calendar', 'inbox', 'review', 'system'] as View[]) {
      assert.ok(VIEW_LABEL[view]?.trim().length > 0, view);
    }
    assert.equal(new Set(Object.values(VIEW_LABEL)).size, 5);
  });
});
