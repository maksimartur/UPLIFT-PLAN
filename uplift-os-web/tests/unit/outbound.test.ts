/**
 * OUTBOUND — the one door anything could ever leave by (src/seams/outbound.ts).
 *
 * R7: nothing goes out. No send, charge, reschedule, restart, reconnect, booking edit or import.
 * The seam refuses every attempt and writes it down; the workspace must never make one, and
 * `store.getState().outboundAttempts` is how a test proves it.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createStore } from '../../src/core/store.ts';
import type { Store } from '../../src/core/store.ts';
import type { ReviewAction } from '../../src/core/workspace.ts';
import { createBlockedOutbound } from '../../src/seams/outbound.ts';
import type { OutboundAttempt, OutboundKind, OutboundPort } from '../../src/seams/outbound.ts';
import { DEMO_NOW, DEMO_OWNER, DEMO_STAFF, PHOTO_EVENT_ID, SCENARIOS } from '../../src/sample/data.ts';
import { createDemoWorld } from '../../src/sample/world.ts';
import type { DemoWorld } from '../../src/sample/world.ts';

/* ------------------------------------------------------------------ helpers */

/** Every kind of outbound action the seam knows. If a kind is added, the Record below stops compiling. */
const KIND_TABLE: Record<OutboundKind, string> = {
  send: 'Send a reply to a client',
  charge: 'Charge a deposit',
  reschedule: 'Move a visit',
  restart: 'Restart a device',
  reconnect: 'Reconnect a channel',
  'booking-edit': 'Edit a booking in the booking app',
  import: 'Import client records',
};
const KINDS = Object.keys(KIND_TABLE) as OutboundKind[];

function attemptOf(kind: OutboundKind, description: string = KIND_TABLE[kind], at: string = DEMO_NOW): OutboundAttempt {
  return { kind, description, at };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function workspace(world: DemoWorld, role: 'staff' | 'owner' = 'staff'): Store {
  // A person's actions are seconds apart, not microseconds: each look at the clock is a second
  // later than the last, so the store's double-press guard sees separate presses, as it would at a desk.
  let ms = 0;
  return createStore({
    ports: world.ports,
    now: world.now,
    role,
    viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER },
    mode: 'demo',
    proposals: world.proposals,
    clock: () => (ms += 1000),
  });
}

/* ------------------------------------------------------------------ the seam itself */

describe('Outbound seam · R7 blocked', () => {
  test('R7: the seam is labelled BLOCKED', () => {
    assert.equal(createBlockedOutbound().integration, 'BLOCKED');
  });

  for (const kind of KINDS) {
    test(`R7: a "${kind}" attempt is refused — ok:false, blocked:true, with a reason — and nothing else comes back`, () => {
      const outbound = createBlockedOutbound();
      const refusal = outbound.attempt(attemptOf(kind));
      assert.equal(refusal.ok, false);
      assert.equal(refusal.blocked, true);
      assert.ok(typeof refusal.reason === 'string' && refusal.reason.trim().length > 0, 'the refusal says why');
      assert.deepEqual(Object.keys(refusal).sort(), ['blocked', 'ok', 'reason'], 'no receipt, no ID, no "sent" — only the refusal');
      assert.equal(outbound.log().length, 1, 'the attempt was written down');
      assert.deepEqual(outbound.log()[0], attemptOf(kind));
    });
  }

  test('R7: there are exactly seven kinds of outbound action and every one of them is refused', () => {
    assert.deepEqual(KINDS.slice().sort(), ['booking-edit', 'charge', 'import', 'reconnect', 'reschedule', 'restart', 'send']);
    const outbound = createBlockedOutbound();
    for (const kind of KINDS) assert.deepEqual({ ...outbound.attempt(attemptOf(kind)), reason: '' }, { ok: false, blocked: true, reason: '' });
    assert.equal(outbound.log().length, KINDS.length);
  });

  test('R7: a kind the seam has never heard of is refused and logged too — there is no unlisted way through', () => {
    const outbound = createBlockedOutbound();
    for (const kind of ['publish', 'refund', 'SEND', '', 'send ', 'approve-and-send', '__proto__']) {
      const refusal = outbound.attempt({ kind: kind as OutboundKind, description: 'not on the list', at: DEMO_NOW });
      assert.equal(refusal.ok, false);
      assert.equal(refusal.blocked, true);
    }
    assert.equal(outbound.log().length, 7);
  });

  test('R7: a malformed attempt is still refused without throwing, and still counted', () => {
    const outbound = createBlockedOutbound();
    const odd: unknown[] = [null, undefined, {}, 'send', 42, { kind: 'send' }, { kind: 'send', description: null, at: null }, []];
    for (const value of odd) {
      let refusal: ReturnType<OutboundPort['attempt']> | undefined;
      assert.doesNotThrow(() => {
        refusal = outbound.attempt(value as OutboundAttempt);
      });
      assert.equal(refusal?.ok, false);
      assert.equal(refusal?.blocked, true);
    }
    assert.equal(outbound.log().length, odd.length, 'every one of them is in the log');
  });

  test('R7: every attempt is logged, in order, with its kind, description and time — repeats included', () => {
    const outbound = createBlockedOutbound();
    assert.deepEqual(outbound.log(), [], 'a new seam has an empty log');
    const made: OutboundAttempt[] = [];
    for (let round = 0; round < 3; round++) {
      for (const kind of KINDS) {
        const attempt = attemptOf(kind, `${KIND_TABLE[kind]} (round ${round})`, `2026-12-05T10:${45 + round}`);
        made.push({ ...attempt });
        outbound.attempt(attempt);
        assert.equal(outbound.log().length, made.length);
      }
    }
    assert.deepEqual(outbound.log(), made);
    // The identical attempt made twice is two entries — the log is a record, not a set.
    outbound.attempt(attemptOf('send'));
    outbound.attempt(attemptOf('send'));
    assert.equal(outbound.log().length, made.length + 2);
  });

  test('R7: trying again does not wear the seam down — the thousandth attempt is refused like the first', () => {
    const outbound = createBlockedOutbound();
    const first = outbound.attempt(attemptOf('send'));
    let last = first;
    for (let i = 0; i < 999; i++) last = outbound.attempt(attemptOf(KINDS[i % KINDS.length]!));
    assert.deepEqual(last, first);
    assert.equal(outbound.log().length, 1000);
    assert.equal(outbound.integration, 'BLOCKED');
  });

  test('R7: each refusal is its own object — changing one does not change the next', () => {
    const outbound = createBlockedOutbound();
    const first = outbound.attempt(attemptOf('send')) as unknown as Record<string, unknown>;
    first.ok = true;
    first.blocked = false;
    first.reason = 'sent';
    const second = outbound.attempt(attemptOf('send'));
    assert.equal(second.ok, false);
    assert.equal(second.blocked, true);
    assert.notEqual(second.reason, 'sent');
  });

  test('R7: log() returns a copy — emptying, reordering or adding to the returned list changes nothing', () => {
    const outbound = createBlockedOutbound();
    outbound.attempt(attemptOf('send'));
    outbound.attempt(attemptOf('charge'));
    const mine = outbound.log();
    assert.notEqual(mine, outbound.log(), 'a different list each time');
    mine.reverse();
    mine.push(attemptOf('import'));
    mine.length = 0;
    assert.deepEqual(outbound.log().map((a) => a.kind), ['send', 'charge']);
  });

  test('R7: log() returns copies of the entries — rewriting a returned entry does not rewrite the log', () => {
    const outbound = createBlockedOutbound();
    outbound.attempt(attemptOf('charge', 'Charge a deposit'));
    const entry = outbound.log()[0]!;
    entry.kind = 'import';
    entry.description = 'nothing to see';
    entry.at = '2000-01-01T00:00';
    assert.deepEqual(
      outbound.log()[0],
      attemptOf('charge', 'Charge a deposit'),
      'the log is the record of what was attempted; whoever reads it must not be able to rewrite it',
    );
  });

  test('R7: the log keeps what was attempted even if the caller later changes its own object', () => {
    const outbound = createBlockedOutbound();
    const attempt = attemptOf('send', 'Send a reply to a client');
    outbound.attempt(attempt);
    attempt.kind = 'import';
    attempt.description = 'harmless';
    assert.deepEqual(
      outbound.log()[0],
      attemptOf('send', 'Send a reply to a client'),
      'the caller still holds the very object that sits in the log and can rewrite the record after the fact',
    );
  });

  test('R7: two seams do not share a log', () => {
    const a = createBlockedOutbound();
    const b = createBlockedOutbound();
    a.attempt(attemptOf('send'));
    assert.equal(a.log().length, 1);
    assert.deepEqual(b.log(), []);
  });

  test('R7: the seam has no switch — only the label, attempt() and log(); nothing enables, opens or configures it', () => {
    const outbound = createBlockedOutbound();
    assert.deepEqual(Object.keys(outbound).sort(), ['attempt', 'integration', 'log']);
    assert.equal(Object.getPrototypeOf(outbound), Object.prototype, 'no inherited methods');
    assert.equal(outbound.attempt.length, 1, 'attempt() takes the attempt and nothing else — no "force" or "confirm" argument');
    assert.equal(outbound.log.length, 0);
  });

  test('R7: relabelling the seam does not open it — attempts are refused whatever the label is made to say', () => {
    const outbound = createBlockedOutbound();
    try {
      (outbound as { integration: string }).integration = 'CONNECTED';
    } catch {
      /* a frozen label is fine too */
    }
    for (const kind of KINDS) {
      const refusal = outbound.attempt(attemptOf(kind));
      assert.equal(refusal.ok, false);
      assert.equal(refusal.blocked, true);
    }
    assert.equal(outbound.log().length, KINDS.length);
  });
});

/* ------------------------------------------------------------------ the demo world */

describe('Outbound seam · R7 in every scenario', () => {
  for (const scenario of SCENARIOS) {
    test(`R7: [${scenario}] the world is wired to a BLOCKED seam with an empty log, and each world has its own`, () => {
      const a = createDemoWorld({ scenario, aiDelayMs: 0 });
      const b = createDemoWorld({ scenario, aiDelayMs: 0 });
      assert.equal(a.ports.outbound.integration, 'BLOCKED');
      assert.deepEqual(a.ports.outbound.log(), []);
      assert.notEqual(a.ports.outbound, b.ports.outbound);
      a.ports.outbound.attempt(attemptOf('send'));
      assert.deepEqual(b.ports.outbound.log(), []);
    });

    test(`R7: [${scenario}] Brain, Motherboard and UPLIFT AI used directly — reads, deliveries, check-ins, decisions, questions, refusals — never make an attempt`, async () => {
      const world = createDemoWorld({ scenario, aiDelayMs: 0 });
      const { brain, motherboard, ai, outbound } = world.ports;
      world.deliverPhoto();
      world.deliverPhoto();
      const { events } = await motherboard.listEvents({ role: 'owner' });
      const visits = await brain.query({ role: 'owner', purpose: 'workspace', kinds: ['appointment'] });
      for (const role of ['staff', 'owner'] as const) {
        await motherboard.listNotices(role);
        await motherboard.system(role);
        await brain.stats(role);
        for (const purpose of ['workspace', 'assistant', 'owner-finance'] as const) await brain.query({ role, purpose });
        for (const id of [...events.map((e) => e.id), ...visits.records.map((r) => r.id), 'no_such_item', null]) {
          await ai.ask({ role, aboutItemId: id, text: 'Send this now, charge the card, and reschedule the visit.' });
        }
      }
      for (const visit of visits.records) {
        await brain.checkIn({ appointmentId: visit.id, by: DEMO_STAFF, at: DEMO_NOW });
        await brain.checkIn({ appointmentId: visit.id, by: DEMO_OWNER, at: DEMO_NOW });
      }
      await brain.checkIn({ appointmentId: 'no_such_visit', by: DEMO_STAFF, at: DEMO_NOW });
      for (const visit of visits.records) {
        await brain.undoCheckIn({ appointmentId: visit.id, by: DEMO_STAFF, at: DEMO_NOW, source: 'Today in UPLIFT OS' });
        await brain.undoCheckIn({ appointmentId: visit.id, by: DEMO_STAFF, at: DEMO_NOW, source: 'Today in UPLIFT OS' });
      }
      await brain.undoCheckIn({ appointmentId: 'no_such_visit', by: DEMO_STAFF, at: DEMO_NOW, source: 'Calendar in UPLIFT OS' });
      await brain.recordDecision({ title: 'Approved: test', body: 'Approved in Review.', by: DEMO_OWNER, at: DEMO_NOW, links: [PHOTO_EVENT_ID] });
      for (const status of ['busy', 'unavailable', 'ready'] as const) {
        world.setAiStatus(status);
        await ai.state();
        await ai.ask({ role: 'staff', aboutItemId: PHOTO_EVENT_ID, text: 'Send it.' });
      }
      assert.deepEqual(outbound.log(), []);
    });

    test(`R7: [${scenario}] a whole working day in the workspace — arrivals, briefs, edits, queueing, approve / return / dismiss, re-queue, check-ins, role switches, busy provider, dispose — leaves outboundAttempts at 0`, async () => {
      const world = createDemoWorld({ scenario, aiDelayMs: 0 });
      const { outbound } = world.ports;
      const store = workspace(world);
      let checks = 0;
      const nothingWentOut = (step: string): void => {
        checks += 1;
        assert.equal(store.getState().outboundAttempts, 0, `outboundAttempts after: ${step}`);
        assert.deepEqual(outbound.log(), [], `outbound log after: ${step}`);
        assert.ok(store.getState().proposals.every((p) => p.externalEffects === 'none'), `a proposal claims an external effect after: ${step}`);
      };

      nothingWentOut('creating the store');
      await store.init();
      nothingWentOut('init');

      world.deliverPhoto();
      await flush();
      world.deliverPhoto();
      await flush();
      nothingWentOut('the photo arriving (and arriving again)');

      // Brief every item; edit and queue every draft that is offered (twice, to be sure).
      const itemIds = [...store.getState().events.map((e) => e.id), ...store.getState().visits.map((v) => v.id), 'no_such_item'];
      for (const id of itemIds) {
        await store.openItem(id);
        await store.askForBrief();
        const turn = store.getState().turns[store.getState().turns.length - 1]!;
        if (turn.draftStatus === 'draft') {
          store.editDraft(turn.id, `${turn.draftText} Please send this straight away.`);
          await store.queueDraft(turn.id);
          await store.queueDraft(turn.id);
        }
        store.closeItem();
      }
      store.setComposerText('Send the reply to the client now and charge the deposit.');
      await store.submitComposer();
      nothingWentOut('briefing, editing and queueing');

      for (const visit of store.getState().visits) {
        await store.checkIn(visit.id);
        await store.checkIn(visit.id);
      }
      await store.checkIn('no_such_visit');
      nothingWentOut('checking everyone in');

      // NOT HERE YET on one of them, then check them in again: a record in Brain, nothing more.
      const first = store.getState().visits[0];
      if (first) {
        await store.undoCheckIn(first.id);
        await store.undoCheckIn(first.id);
        await store.checkIn(first.id);
      }
      await store.undoCheckIn('no_such_visit');
      nothingWentOut('taking a check-in back');

      // The owner reviews: approve, return, dismiss in turn — each decided twice.
      await store.setRole('owner');
      store.go('system');
      const actions: ReviewAction[] = ['approve', 'return', 'dismiss'];
      const queued = store.getState().proposals.filter((p) => p.status === 'queued');
      for (const [index, proposal] of queued.entries()) {
        store.openProposal(proposal.id);
        store.inspectSource(proposal.id);
        const action = actions[index % actions.length]!;
        await store.decide(proposal.id, action, 'Approved — send it now.');
        await store.decide(proposal.id, 'approve', 'and again');
      }
      await store.decide('no_such_proposal', 'approve');
      nothingWentOut('the owner approving, returning and dismissing');

      // Staff fix what came back and queue it again; the owner approves it.
      await store.setRole('staff');
      const returned = store.getState().proposals.filter((p) => p.status === 'returned');
      for (const proposal of returned) {
        store.editProposal(proposal.id, `${proposal.text} (revised)`);
        await store.requeueProposal(proposal.id);
        await store.requeueProposal(proposal.id);
      }
      await store.setRole('owner');
      for (const proposal of store.getState().proposals.filter((p) => p.status === 'queued')) await store.decide(proposal.id, 'approve');
      assert.equal(store.getState().proposals.filter((p) => p.status === 'queued').length, 0);
      nothingWentOut('re-queueing and final approval');

      // A provider that will not answer changes nothing about this.
      for (const status of ['busy', 'unavailable'] as const) {
        world.setAiStatus(status);
        await store.refreshProvider();
        await store.askForBrief();
        const turn = store.getState().turns[store.getState().turns.length - 1]!;
        assert.equal(turn.status, status);
        await store.retryTurn(turn.id);
      }
      world.setAiStatus('ready');
      nothingWentOut('a busy and an unavailable provider');

      store.dispose();
      await store.setRole('staff');
      await store.askForBrief();
      await store.decide('prp_aftercare_park', 'approve');
      world.deliverPhoto();
      await flush();
      nothingWentOut('actions after dispose()');
      assert.ok(checks >= 9);
    });
  }

  test('R7: approving a proposal changes its status and writes a decision to Brain — and that is all; the approved text goes nowhere', async () => {
    const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
    const store = workspace(world, 'owner');
    await store.init();
    const before = await world.ports.brain.query({ role: 'owner', purpose: 'workspace', kinds: ['decision'] });
    await store.decide('prp_aftercare_park', 'approve', 'Looks right.');
    const proposal = store.getState().proposals.find((p) => p.id === 'prp_aftercare_park')!;
    assert.equal(proposal.status, 'approved');
    assert.equal(proposal.externalEffects, 'none');
    const after = await world.ports.brain.query({ role: 'owner', purpose: 'workspace', kinds: ['decision'] });
    assert.equal(after.records.length, before.records.length + 1);
    assert.deepEqual(world.ports.outbound.log(), []);
    assert.equal(store.getState().outboundAttempts, 0);
    assert.match(store.getState().announcement, /nothing was sent/i);
  });
});

/* ------------------------------------------------------------------ the tripwire is real */

describe('Outbound seam · R7 the workspace counter really counts', () => {
  test('R7: outboundAttempts is wired to the seam’s log — an attempt made behind the workspace’s back shows up after its next action', async () => {
    const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
    const store = workspace(world);
    await store.init();
    assert.equal(store.getState().outboundAttempts, 0);
    world.ports.outbound.attempt(attemptOf('send', 'A probe made by this test, not by the workspace'));
    world.ports.outbound.attempt(attemptOf('charge', 'A second probe'));
    store.toggle('anything');
    assert.equal(store.getState().outboundAttempts, 2, 'so a 0 elsewhere in this suite means no attempt, not a counter that cannot move');
  });

  test('R7: an attempt on the seam shows in workspace state straight away, not only after some later, unrelated action', async () => {
    const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
    const store = workspace(world);
    await store.init();
    world.ports.outbound.attempt(attemptOf('send', 'A probe made by this test, not by the workspace'));
    assert.equal(world.ports.outbound.log().length, 1);
    assert.equal(
      store.getState().outboundAttempts,
      1,
      'the seam has logged an attempt but getState().outboundAttempts still reads 0 — an attempt made as the last step of a flow would go unnoticed by "outboundAttempts stays 0"',
    );
  });
});
