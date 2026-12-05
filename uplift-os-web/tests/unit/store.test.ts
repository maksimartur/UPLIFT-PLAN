/**
 * src/core/store.ts — what one press does.
 *
 * R10 CHECK IN and NOT HERE YET: a double-click, a double tap or Enter pressed twice is one press,
 *     so the CHECK IN that takes the pressed one's place is never pressed by accident. A mistaken
 *     check-in can be taken back; that is kept as a Brain decision (who, when, from where) and
 *     never edits the booking app.
 * R5  GET ANSWER: a double press asks once, and a question about an item that is still being
 *     answered is held, never lost.
 * R6  QUEUE FOR REVIEW: the same draft from the same source is queued once; a second try points
 *     to the proposal already waiting.
 *
 * Every store here gets a steady clock the test moves by hand, so "the same press" and "a moment
 * later" are exact.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, PRESS_GAP_MS, SAME_SPOT_PX } from '../../src/core/store.ts';
import type { PressOrigin, ScreenPoint, Store } from '../../src/core/store.ts';
import { nextVisit } from '../../src/core/selectors.ts';
import type { FocusTarget } from '../../src/core/workspace.ts';
import type { Role } from '../../src/core/types.ts';
import type { DecisionRecord } from '../../src/seams/brain.ts';
import { DEMO_NOW, DEMO_OWNER, DEMO_STAFF, PHOTO_EVENT_ID } from '../../src/sample/data.ts';
import { createDemoWorld } from '../../src/sample/world.ts';
import type { DemoWorld, WorldChange } from '../../src/sample/world.ts';

interface Desk {
  world: DemoWorld;
  store: Store;
  focus: FocusTarget[];
  /** Let time pass on the steady clock. */
  wait(ms: number): void;
}

async function desk(options: { role?: Role; world?: DemoWorld; aiDelayMs?: number; shared?: boolean } = {}): Promise<Desk> {
  const world = options.world ?? createDemoWorld({ scenario: 'default', aiDelayMs: options.aiDelayMs ?? 0 });
  let ms = 10_000;
  const store = createStore({
    ports: world.ports,
    now: world.now,
    role: options.role ?? 'staff',
    viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER },
    mode: 'demo',
    ...(options.shared ? { review: world.review, changes: (listener: (change: string) => void) => world.onChange(listener) } : { proposals: world.proposals }),
    clock: () => ms,
  });
  const focus: FocusTarget[] = [];
  store.onFocus((target) => focus.push(target));
  await store.init();
  return {
    world,
    store,
    focus,
    wait(by) {
      ms += by;
    },
  };
}

const tick = (ms = 5): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function arrivedIds(store: Store): string[] {
  return store
    .getState()
    .visits.filter((v) => v.status === 'arrived')
    .map((v) => v.id);
}

async function decisionsAbout(world: DemoWorld, id: string): Promise<DecisionRecord[]> {
  const found = await world.ports.brain.query({ role: 'staff', purpose: 'workspace', linkedTo: id, kinds: ['decision'] });
  return found.records.filter((r): r is DecisionRecord => r.kind === 'decision');
}

/* ------------------------------------------------------------------------------------------ */

describe('CHECK IN · one press is one check-in', () => {
  test('R10: the second click of a double-click lands on the next visit’s CHECK IN and is ignored — only the first client is checked in', async () => {
    const { store, wait } = await desk();
    assert.equal(nextVisit(store.getState())?.id, 'apt_1100_okafor');
    await store.checkIn('apt_1100_okafor');
    // Today has re-rendered: the CHECK IN under the pointer now belongs to the 12:30.
    assert.equal(nextVisit(store.getState())?.id, 'apt_1230_vidal');
    wait(120);
    await store.checkIn('apt_1230_vidal');
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor']);
    assert.match(store.getState().announcement, /Rae Okafor checked in/);
  });

  test('R10: a deliberate second check-in a moment later goes through', async () => {
    const { store, wait } = await desk();
    await store.checkIn('apt_1100_okafor');
    wait(PRESS_GAP_MS);
    await store.checkIn('apt_1230_vidal');
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor', 'apt_1230_vidal']);
  });

  test('R10: a double press that turns CHECK IN into NOT HERE YET under the pointer checks in once and takes nothing back', async () => {
    // On the Calendar the pressed row's CHECK IN is replaced by its NOT HERE YET.
    const { world, store, wait } = await desk();
    await store.checkIn('apt_1100_okafor');
    wait(150);
    await store.undoCheckIn('apt_1100_okafor');
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor']);
    assert.deepEqual(await decisionsAbout(world, 'apt_1100_okafor'), []);
  });
});

/** A click or a tap: where it was pressed and, when given, where on the screen it landed. */
const pointer = (place: PressOrigin['place'], point?: ScreenPoint): PressOrigin => ({ place, by: 'pointer', point: point ?? null });
const keyboard = (place: PressOrigin['place']): PressOrigin => ({ place, by: 'keyboard', point: null });
/** Spots on the screen, in CSS pixels: the Calendar's CHECK IN buttons sit about 90 px apart. */
const SPOT = { a: { x: 1268, y: 274 }, b: { x: 1268, y: 383 }, c: { x: 1268, y: 518 }, d: { x: 1268, y: 609 } } satisfies Record<string, ScreenPoint>;
const near = (p: ScreenPoint, dx: number, dy: number): ScreenPoint => ({ x: p.x + dx, y: p.y + dy });

describe('CHECK IN · a held key never gets a press through, and another row is never dropped', () => {

  test('R10: Enter held on Today’s CHECK IN for 2 s (a repeat every 33 ms) checks in one client, not one every 800 ms', async () => {
    const { store, wait } = await desk();
    const first = nextVisit(store.getState())!.id;
    for (let held = 0; held <= 2000; held += 33) {
      // Each repeat presses whichever CHECK IN now holds the next-visit slot (and focus).
      await store.checkIn(nextVisit(store.getState())!.id, keyboard('today-next'));
      wait(33);
    }
    assert.deepEqual(arrivedIds(store), [first]);
    assert.equal(store.getState().heldPress, null, 'one long press is not a press that was meant: nothing to say');
  });

  test('R10: the same with no origin given, and on the Calendar row where CHECK IN turns into NOT HERE YET', async () => {
    const plain = await desk();
    for (let held = 0; held <= 2000; held += 33) {
      await plain.store.checkIn(nextVisit(plain.store.getState())!.id);
      plain.wait(33);
    }
    assert.deepEqual(arrivedIds(plain.store), ['apt_1100_okafor']);

    const { world, store, wait } = await desk();
    store.go('calendar');
    await store.checkIn('apt_1100_okafor', keyboard('calendar'));
    for (let held = 0; held <= 2000; held += 33) {
      wait(33);
      await store.undoCheckIn('apt_1100_okafor', pointer('calendar'));
      await store.checkIn('apt_1230_vidal', keyboard('calendar')); // where focus went
    }
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor']);
    assert.deepEqual(await decisionsAbout(world, 'apt_1100_okafor'), []);
  });

  test('R10: on the Calendar a click on another row’s CHECK IN within the gap goes through — two clients arriving together', async () => {
    const { store, wait } = await desk();
    store.go('calendar');
    await store.checkIn('apt_1100_okafor', pointer('calendar', SPOT.a));
    wait(300);
    await store.checkIn('apt_1230_vidal', pointer('calendar', SPOT.b));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor', 'apt_1230_vidal']);
    assert.match(store.getState().announcement, /Tomás Vidal checked in/);
    wait(200);
    await store.checkIn('apt_1400_park', pointer('calendar', SPOT.c));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park']);
    assert.equal(store.getState().heldPress, null);
  });

  test('R10: on the Calendar a double-click checks in once — the second click lands on the same row’s NOT HERE YET and is held without a word', async () => {
    const { world, store, wait } = await desk();
    store.go('calendar');
    await store.checkIn('apt_1100_okafor', pointer('calendar', SPOT.a));
    wait(150);
    await store.undoCheckIn('apt_1100_okafor', pointer('calendar', near(SPOT.a, 1, -2)));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor']);
    assert.deepEqual(await decisionsAbout(world, 'apt_1100_okafor'), []);
    assert.equal(store.getState().heldPress, null);
    assert.match(store.getState().announcement, /Rae Okafor checked in/);
  });

  test('R10: on the Calendar Enter pressed twice checks in once — focus moved to the next CHECK IN, which is held; another row’s CHECK IN is not', async () => {
    const { store, wait } = await desk();
    store.go('calendar');
    await store.checkIn('apt_1100_okafor', keyboard('calendar'));
    wait(120);
    await store.checkIn('apt_1230_vidal', keyboard('calendar'));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor'], 'the CHECK IN that took the pressed one’s place is held');
    wait(120);
    await store.checkIn('apt_1400_park', keyboard('calendar'));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor', 'apt_1400_park'], 'a CHECK IN focus was moved to on purpose goes through');
  });

  test('R10: on Today a second tap on the same spot never acts — on the next client’s CHECK IN or on the same client’s NOT HERE YET it is held, shown and said', async () => {
    const { world, store, wait } = await desk();
    const spot = { x: 195, y: 451 };
    await store.checkIn('apt_1100_okafor', pointer('today-next', spot));
    wait(120);
    // The next visit's CHECK IN took the slot under the finger.
    await store.checkIn('apt_1230_vidal', pointer('today-next', spot));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor']);
    const vidal = 'Tomás Vidal was not checked in. Presses this close together count as one. If Tomás Vidal is here, press CHECK IN again.';
    assert.deepEqual(store.getState().heldPress, { visitId: 'apt_1230_vidal', text: vidal });
    assert.equal(store.getState().announcement.trim(), vidal);
    wait(120);
    // On a narrow screen the Here list grows under the finger instead: the same client's NOT HERE YET.
    await store.undoCheckIn('apt_1100_okafor', pointer('today-here', near(spot, 6, 8)));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor']);
    assert.deepEqual(await decisionsAbout(world, 'apt_1100_okafor'), []);
    assert.equal(store.getState().heldPress?.visitId, 'apt_1100_okafor');
    assert.match(store.getState().announcement.trim(), /^Rae Okafor is still checked in\. .* press NOT HERE YET again\.$/);
  });

  test('R10: a double tap where the page moved another visit’s control under the finger acts on one visit only — the second tap is held and said', async () => {
    // (1) Calendar: the second tap lands on the walk-in's CHECK IN, which scrolled under the finger.
    const cal = await desk();
    cal.store.go('calendar');
    await cal.store.checkIn('apt_1230_vidal', pointer('calendar', SPOT.b));
    cal.wait(120);
    await cal.store.checkIn('apt_1615_walkin', pointer('calendar', near(SPOT.b, 0, 3)));
    assert.deepEqual(arrivedIds(cal.store), ['apt_1230_vidal']);
    assert.equal(cal.store.getState().heldPress?.visitId, 'apt_1615_walkin');
    assert.match(cal.store.getState().announcement.trim(), /^The 4:15 PM walk-in was not checked in\. .* If the 4:15 PM walk-in is here, press CHECK IN again\.$/);

    // (2) Today, Ines Park already in: a double tap on Rae Okafor's CHECK IN; Park's NOT HERE YET moves under the finger.
    const today = await desk();
    await today.store.checkIn('apt_1400_park');
    today.wait(1000);
    await today.store.checkIn('apt_1100_okafor', pointer('today-next', { x: 195, y: 451 }));
    today.wait(120);
    await today.store.undoCheckIn('apt_1400_park', pointer('today-here', { x: 195, y: 451 }));
    assert.deepEqual(arrivedIds(today.store), ['apt_1100_okafor', 'apt_1400_park']);
    assert.deepEqual(await decisionsAbout(today.world, 'apt_1400_park'), []);
    assert.equal(today.store.getState().heldPress?.visitId, 'apt_1400_park');
    assert.doesNotMatch(today.store.getState().announcement, /not checked in any more/);

    // (3) Today, Tomás Vidal in and Rae Okafor next: a double tap on Vidal's NOT HERE YET; Okafor's CHECK IN moves under the finger.
    const back = await desk();
    await back.store.checkIn('apt_1230_vidal');
    back.wait(1000);
    await back.store.undoCheckIn('apt_1230_vidal', pointer('today-here', { x: 120, y: 520 }));
    back.wait(120);
    await back.store.checkIn('apt_1100_okafor', pointer('today-next', { x: 121, y: 515 }));
    assert.deepEqual(arrivedIds(back.store), [], 'Rae Okafor, who has not arrived, is not checked in');
    assert.equal(back.store.getState().heldPress?.visitId, 'apt_1100_okafor');
    assert.doesNotMatch(back.store.getState().announcement, /Rae Okafor checked in/);
  });

  test(`R10: a pointer press within ${SAME_SPOT_PX} px of the last is the same spot; one clearly elsewhere goes through`, async () => {
    const inside = await desk();
    inside.store.go('calendar');
    await inside.store.checkIn('apt_1100_okafor', pointer('calendar', SPOT.a));
    inside.wait(200);
    await inside.store.checkIn('apt_1230_vidal', pointer('calendar', near(SPOT.a, 0, SAME_SPOT_PX)));
    assert.deepEqual(arrivedIds(inside.store), ['apt_1100_okafor'], `${SAME_SPOT_PX} px away is the same spot`);

    const outside = await desk();
    outside.store.go('calendar');
    await outside.store.checkIn('apt_1100_okafor', pointer('calendar', SPOT.a));
    outside.wait(200);
    await outside.store.checkIn('apt_1230_vidal', pointer('calendar', near(SPOT.a, 0, SAME_SPOT_PX + 16)));
    assert.deepEqual(arrivedIds(outside.store), ['apt_1100_okafor', 'apt_1230_vidal'], 'a press 40 px away is a press of its own');
  });

  test('R10: on Today, CHECK IN then the same client’s NOT HERE YET pressed elsewhere in the Here list takes the check-in back — a correction is not dropped', async () => {
    const { world, store, wait } = await desk();
    await store.checkIn('apt_1100_okafor', pointer('today-next', { x: 1268, y: 300 }));
    wait(400);
    await store.undoCheckIn('apt_1100_okafor', pointer('today-here', { x: 1080, y: 470 }));
    assert.deepEqual(arrivedIds(store), []);
    assert.equal((await decisionsAbout(world, 'apt_1100_okafor')).length, 1);
    assert.match(store.getState().announcement, /Rae Okafor is not checked in any more/);
  });

  test('R10: any other control pressed on the spot of the last CHECK IN inside the gap is that press’s second half — OPEN CALENDAR in place of the last CHECK IN', async () => {
    const { store, wait } = await desk();
    assert.equal(store.landsOnLastPress(SPOT.a), false, 'nothing pressed yet');
    await store.checkIn('apt_1100_okafor', pointer('today-next', SPOT.a));
    wait(120);
    assert.equal(store.landsOnLastPress(near(SPOT.a, 3, -4)), true, 'the second click of a double-click');
    assert.equal(store.landsOnLastPress(SPOT.c), false, 'a press elsewhere on the screen');
    wait(PRESS_GAP_MS - 1);
    assert.equal(store.landsOnLastPress(SPOT.a), true, 'every press inside the gap extends it');
    wait(PRESS_GAP_MS);
    assert.equal(store.landsOnLastPress(SPOT.a), false, 'a moment later it is a press of its own');

    // After a keyboard press focus decides where Enter lands, so other controls are left alone.
    const keys = await desk();
    await keys.store.checkIn('apt_1100_okafor', keyboard('today-next'));
    keys.wait(100);
    assert.equal(keys.store.landsOnLastPress(SPOT.a), false);
  });

  test('R10: focus moved after a check-in or a take-back says how it was pressed, so a tap never scrolls the page', async () => {
    const { store, wait } = await desk();
    const asked: Array<[FocusTarget, string | null]> = [];
    store.onFocus((target, by) => asked.push([target, by]));
    store.go('calendar');
    asked.length = 0;
    await store.checkIn('apt_1100_okafor', pointer('calendar', SPOT.a));
    wait(1000);
    await store.undoCheckIn('apt_1100_okafor', pointer('calendar', SPOT.a));
    wait(1000);
    await store.checkIn('apt_1230_vidal', keyboard('calendar'));
    wait(1000);
    await store.checkIn('apt_1400_park');
    assert.deepEqual(asked, [
      ['after-check-in', 'pointer'],
      ['after-not-here', 'pointer'],
      ['after-check-in', 'keyboard'],
      ['after-check-in', null],
    ]);
  });

  test('R10: in Today’s Here list a second NOT HERE YET within the gap is held, and said: the row under the pointer moved up, or it was meant', async () => {
    const { world, store, wait } = await desk();
    await store.checkIn('apt_1100_okafor');
    wait(1000);
    await store.checkIn('apt_1230_vidal');
    wait(1000);
    await store.undoCheckIn('apt_1100_okafor', pointer('today-here', SPOT.b));
    wait(150);
    // The row taken out moved the next row's NOT HERE YET up under the pointer.
    await store.undoCheckIn('apt_1230_vidal', pointer('today-here', near(SPOT.b, 0, 2)));
    assert.deepEqual(arrivedIds(store), ['apt_1230_vidal'], 'Tomás Vidal is still checked in');
    assert.deepEqual(await decisionsAbout(world, 'apt_1230_vidal'), []);
    const said = 'Tomás Vidal is still checked in. Presses this close together count as one. If Tomás Vidal is not here, press NOT HERE YET again.';
    assert.deepEqual(store.getState().heldPress, { visitId: 'apt_1230_vidal', text: said }, 'shown beside the visit');
    assert.equal(store.getState().announcement.trim(), said, 'and said aloud');
    wait(1000);
    await store.undoCheckIn('apt_1230_vidal', pointer('today-here', SPOT.b));
    assert.deepEqual(arrivedIds(store), []);
    assert.equal(store.getState().heldPress, null, 'the next press that goes through clears it');
  });

  test('R10: a held press is said for a walk-in by its time, and moving to another view clears what was said', async () => {
    const { store, wait } = await desk();
    await store.checkIn('apt_1400_park');
    wait(1000);
    await store.checkIn('apt_1615_walkin');
    wait(1000);
    await store.undoCheckIn('apt_1400_park', pointer('today-here', SPOT.c));
    wait(100);
    await store.undoCheckIn('apt_1615_walkin', pointer('today-here', SPOT.c));
    assert.match(store.getState().heldPress!.text, /^The 4:15 PM walk-in is still checked in\. .* If the 4:15 PM walk-in is not here, press NOT HERE YET again\.$/);
    store.go('calendar');
    assert.equal(store.getState().heldPress, null);
  });
});

describe('NOT HERE YET · a mistaken check-in can be taken back', () => {
  test('R10: the visit is expected again, Today’s next visit moves back to it, and it is announced like a check-in', async () => {
    const { store, wait, focus } = await desk();
    await store.checkIn('apt_1100_okafor');
    wait(1000);
    await store.checkIn('apt_1230_vidal'); // the one who had not arrived
    assert.equal(nextVisit(store.getState())?.id, 'apt_1400_park');
    wait(1000);
    focus.length = 0;
    await store.undoCheckIn('apt_1230_vidal');
    const state = store.getState();
    const visit = state.visits.find((v) => v.id === 'apt_1230_vidal')!;
    assert.equal(visit.status, 'expected');
    assert.equal(visit.checkedInAt, null);
    assert.equal(visit.checkedInBy, null);
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor'], 'the client who did arrive stays checked in');
    assert.equal(nextVisit(state)?.id, 'apt_1230_vidal');
    assert.match(state.announcement, /Tomás Vidal is not checked in any more/);
    assert.match(state.announcement, /booking app was not changed/i);
    assert.deepEqual(focus, ['after-not-here']);
    assert.equal(state.outboundAttempts, 0);
  });

  test('R10/R6: taking it back writes one Brain decision with who, when, where and which check-in — kept in UPLIFT OS, not the booking app', async () => {
    const { world, store, wait } = await desk();
    await store.checkIn('apt_1230_vidal');
    wait(1000);
    store.go('calendar');
    await store.undoCheckIn('apt_1230_vidal');
    const decisions = await decisionsAbout(world, 'apt_1230_vidal');
    assert.equal(decisions.length, 1);
    const decision = decisions[0]!;
    assert.equal(decision.layer, 'general');
    assert.equal(decision.decidedBy, DEMO_STAFF.name);
    assert.equal(decision.provenance.recordedBy, DEMO_STAFF.name);
    assert.equal(decision.provenance.observedAt, DEMO_NOW);
    assert.equal(decision.provenance.sourceLabel, 'Calendar in UPLIFT OS');
    assert.equal(decision.provenance.mode, 'demo');
    assert.deepEqual(decision.links, ['apt_1230_vidal', 'psn_vidal']);
    assert.match(decision.title, /^Not here yet: Tomás Vidal, 12:30 PM visit$/);
    assert.match(decision.body, /^Dana, front desk took back the 10:44 AM check-in made by Dana, front desk\. Taken back from Calendar in UPLIFT OS\./);
    assert.match(decision.body, /booking app was not changed/i);
    assert.deepEqual((await decisionsAbout(world, 'psn_vidal')).map((d) => d.id), [decision.id], 'it can be found from the client too');
    assert.equal(world.ports.outbound.log().length, 0);
  });

  test('R10: taken back on the visit’s own page, the decision says it was the visit page, not the view behind it', async () => {
    const { world, store, wait } = await desk();
    await store.openItem('apt_1230_vidal');
    await store.checkIn('apt_1230_vidal');
    wait(1000);
    await store.undoCheckIn('apt_1230_vidal');
    assert.equal(store.getState().item?.visit?.status, 'expected', 'the open visit shows it is waiting again');
    const decisions = await decisionsAbout(world, 'apt_1230_vidal');
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0]!.provenance.sourceLabel, 'Visit page in UPLIFT OS');
    assert.match(decisions[0]!.body, /Taken back from Visit page in UPLIFT OS\./);
  });

  test('R10: a visit that is not checked in has nothing to take back — nothing changes and nothing is written', async () => {
    const { world, store } = await desk();
    const before = store.getState().visits;
    await store.undoCheckIn('apt_1100_okafor');
    await store.undoCheckIn('no_such_visit');
    assert.deepEqual(store.getState().visits, before);
    assert.deepEqual(await decisionsAbout(world, 'apt_1100_okafor'), []);
    assert.equal(store.getState().announcement, '');
  });

  test('R10: Enter pressed twice on NOT HERE YET takes the check-in back once and does not check the client in again', async () => {
    // Focus moves to the visit's own CHECK IN, so the second Enter lands there.
    const { world, store, wait } = await desk();
    await store.checkIn('apt_1100_okafor');
    wait(1000);
    await store.undoCheckIn('apt_1100_okafor');
    wait(100);
    await store.checkIn('apt_1100_okafor');
    assert.deepEqual(arrivedIds(store), []);
    assert.equal((await decisionsAbout(world, 'apt_1100_okafor')).length, 1);
    wait(1000);
    await store.checkIn('apt_1100_okafor');
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor'], 'checking in again later works');
  });

  test('R10: every screen on the studio sees it at once — the other desk and, through the same change signal, the artist calendar', async () => {
    const world = createDemoWorld({ scenario: 'default', aiDelayMs: 0 });
    const computer = await desk({ world, shared: true });
    const phone = await desk({ world, shared: true, role: 'owner' });
    const changes: WorldChange[] = [];
    world.onChange((change) => changes.push(change));
    await computer.store.checkIn('apt_1100_okafor');
    await tick(20);
    assert.deepEqual(arrivedIds(phone.store), ['apt_1100_okafor']);
    computer.wait(1000);
    changes.length = 0;
    const statsBefore = phone.store.getState().brainStats!.generalRecords;
    await computer.store.undoCheckIn('apt_1100_okafor');
    await tick(20);
    assert.deepEqual(changes, ['visits']);
    assert.deepEqual(arrivedIds(phone.store), []);
    assert.equal(phone.store.getState().brainStats!.generalRecords, statsBefore + 1, 'the owner’s Brain count includes the new decision');
  });

  test('R3: an owner taking a check-in back sees the decision counted at once', async () => {
    const { store, wait } = await desk({ role: 'owner' });
    const before = store.getState().brainStats!.generalRecords;
    await store.checkIn('apt_1100_okafor');
    wait(1000);
    await store.undoCheckIn('apt_1100_okafor');
    assert.equal(store.getState().brainStats!.generalRecords, before + 1);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('GET ANSWER · one press is one question', () => {
  test('R5: double-clicking GET ANSWER with a question typed asks the question once — no extra brief', async () => {
    // First click sends the text and empties the box; the second finds it empty and would ask for a brief.
    const { store, wait } = await desk();
    store.setComposerText('Who is next?');
    await store.submitComposer();
    wait(120);
    await store.askForBrief();
    assert.deepEqual(
      store.getState().turns.map((t) => t.ask),
      ['Who is next?'],
    );
  });

  test('R5: double-clicking GET ANSWER on an open item with an empty box asks for one brief, so there is one draft', async () => {
    const { world, store, wait } = await desk();
    world.deliverPhoto();
    await tick();
    await store.openItem(PHOTO_EVENT_ID);
    await store.askForBrief();
    wait(120);
    await store.askForBrief();
    const turns = store.getState().turns;
    assert.equal(turns.length, 1);
    assert.equal(turns[0]!.draftStatus, 'draft');
  });

  test('R5: with an instant provider (no delay) a double press is still one question', async () => {
    const { store, wait } = await desk({ aiDelayMs: 0 });
    await store.askForBrief();
    assert.equal(store.getState().turns[0]!.status, 'answered', 'already answered before the second press');
    wait(PRESS_GAP_MS - 1);
    await store.askForBrief();
    assert.equal(store.getState().turns.length, 1);
    // The gap runs from the last press, held or not (a debounce), so 1 ms later is still the same press.
    wait(1);
    await store.askForBrief();
    assert.equal(store.getState().turns.length, 1, 'a press right after a held one is still held');
    wait(PRESS_GAP_MS);
    await store.askForBrief();
    assert.equal(store.getState().turns.length, 2, 'a press a full gap after the last one is a new question');
  });

  test('R5: Enter held down in the composer (a repeat every 33 ms for 2 s) asks the question once — no brief slips through', async () => {
    const { store, wait } = await desk({ aiDelayMs: 0 });
    store.setComposerText('Who is next?');
    await store.submitComposer();
    // The box is empty after the first send, so every repeat after it asks for a brief.
    for (let held = 0; held < 2000; held += 33) {
      wait(33);
      await store.askForBrief();
    }
    assert.deepEqual(
      store.getState().turns.map((t) => t.ask),
      ['Who is next?'],
    );
  });

  test('R5: Enter held down on GET ANSWER on an open item gives one brief, not one every 800 ms', async () => {
    const { world, store, wait } = await desk({ aiDelayMs: 0 });
    world.deliverPhoto();
    await tick();
    await store.openItem(PHOTO_EVENT_ID);
    await store.askForBrief();
    for (let held = 0; held < 2500; held += 33) {
      wait(33);
      await store.askForBrief();
    }
    assert.equal(store.getState().turns.length, 1);
  });

  test('R5/R9: a question held while UPLIFT AI is still answering is shown in the dock and said aloud; typing or the answer clears it', async () => {
    const { world, store, wait } = await desk({ aiDelayMs: 60 });
    world.deliverPhoto();
    await tick();
    await store.openItem(PHOTO_EVENT_ID);
    const first = store.askForBrief();
    wait(2000);
    assert.equal(store.getState().dockNotice, null);
    store.setComposerText('Is the photo for the consult?');
    await store.submitComposer();
    const held = 'UPLIFT AI is still answering. Your question is kept in the box. Send it when the answer is in.';
    assert.equal(store.getState().dockNotice, held, 'visible, not only in the live region');
    assert.equal(store.getState().announcement.trim(), held);
    store.setComposerText('Is the photo for the consult today?');
    assert.equal(store.getState().dockNotice, null, 'the next input clears it');
    wait(2000);
    await store.submitComposer();
    assert.equal(store.getState().dockNotice, held);
    await first;
    assert.equal(store.getState().dockNotice, null, 'the answer clears it');
    assert.equal(store.getState().composerText, 'Is the photo for the consult today?', 'the question is still in the box');
    // GET ANSWER with the box empty while answering: the same, in the dock.
    wait(2000);
    store.setComposerText('');
    const second = store.askForBrief();
    wait(2000);
    await store.askForBrief();
    assert.equal(store.getState().dockNotice, 'UPLIFT AI is still answering. The answer shows on this page when it is in.');
    await second;
    assert.equal(store.getState().dockNotice, null);
  });

  test('R5/R9: while an answer about the item is still being read, another ask about it is held — a typed question stays in the box', async () => {
    const { world, store, wait } = await desk({ aiDelayMs: 60 });
    world.deliverPhoto();
    await tick();
    await store.openItem(PHOTO_EVENT_ID);
    const first = store.askForBrief();
    wait(2000);
    assert.equal(store.getState().turns[0]!.status, 'thinking');
    await store.askForBrief();
    assert.equal(store.getState().turns.length, 1);
    assert.match(store.getState().announcement, /still answering/i);
    store.setComposerText('Is the photo for the consult?');
    await store.submitComposer();
    assert.equal(store.getState().turns.length, 1);
    assert.equal(store.getState().composerText, 'Is the photo for the consult?', 'nothing typed is lost');
    assert.match(store.getState().announcement, /kept in the box/i);
    // A question about something else is not held up.
    store.closeItem();
    store.setComposerText('Who is next?');
    await store.submitComposer();
    assert.deepEqual(
      store.getState().turns.map((t) => t.ask),
      ['Brief and next step', 'Who is next?'],
    );
    await first;
    wait(2000);
    await store.openItem(PHOTO_EVENT_ID);
    store.setComposerText('Is the photo for the consult?');
    await store.submitComposer();
    assert.equal(store.getState().turns.filter((t) => t.aboutItemId === PHOTO_EVENT_ID).length, 2, 'once the answer is in, the question goes');
  });
});

describe('QUEUE FOR REVIEW · the same draft is queued once', () => {
  async function twoBriefsOfThePhoto(options: { shared?: boolean } = {}) {
    const d = await desk(options);
    d.world.deliverPhoto();
    await tick();
    await d.store.openItem(PHOTO_EVENT_ID);
    await d.store.askForBrief();
    d.wait(1000);
    await d.store.askForBrief();
    const [a, b] = d.store.getState().turns;
    assert.ok(a && b && a.draftStatus === 'draft' && b.draftStatus === 'draft');
    return { ...d, a: a!, b: b! };
  }

  for (const shared of [false, true]) {
    test(`R6: the same draft from the same source queued twice is one proposal; the second points to the first${shared ? ' (shared review book)' : ''}`, async () => {
      const { world, store, a, b } = await twoBriefsOfThePhoto({ shared });
      const before = store.getState().proposals.length;
      await store.queueDraft(a.id);
      const made = store.getState().turns.find((t) => t.id === a.id)!.proposalId!;
      assert.ok(made);
      await store.queueDraft(b.id);
      const state = store.getState();
      assert.equal(state.proposals.length, before + 1, 'no second proposal');
      const second = state.turns.find((t) => t.id === b.id)!;
      assert.equal(second.draftStatus, 'queued');
      assert.equal(second.proposalId, made);
      assert.equal(second.alreadyQueued, true);
      assert.equal(state.turns.find((t) => t.id === a.id)!.alreadyQueued, false);
      assert.match(state.announcement, /already in Review/);
      assert.equal(state.proposals.filter((p) => p.sourceEventId === PHOTO_EVENT_ID).length, 1);
      if (shared) assert.equal(world.review.all().filter((p) => p.sourceEventId === PHOTO_EVENT_ID).length, 1);
      assert.equal(state.outboundAttempts, 0);
    });
  }

  test('R6: a draft edited to say something else is its own proposal', async () => {
    const { store, a, b } = await twoBriefsOfThePhoto();
    await store.queueDraft(a.id);
    store.editDraft(b.id, `${b.draftText} Mika is in from noon.`);
    await store.queueDraft(b.id);
    const ids = store.getState().turns.map((t) => t.proposalId);
    assert.equal(new Set(ids).size, 2);
    assert.equal(store.getState().turns.find((t) => t.id === b.id)!.alreadyQueued, false);
  });

  test('R6: once the first is decided, the same draft can be queued again as a new proposal', async () => {
    const { store, a, b } = await twoBriefsOfThePhoto();
    await store.queueDraft(a.id);
    const first = store.getState().turns.find((t) => t.id === a.id)!.proposalId!;
    await store.decide(first, 'dismiss');
    await store.queueDraft(b.id);
    const second = store.getState().turns.find((t) => t.id === b.id)!.proposalId!;
    assert.notEqual(second, first);
  });

  test('R6: the live aftercare draft, queued as it stands, points to the same reply already waiting in Review', async () => {
    const { store } = await desk();
    await store.openItem('evt_mail_park');
    await store.askForBrief();
    const turn = store.getState().turns.at(-1)!;
    const waiting = store.getState().proposals.find((p) => p.id === 'prp_aftercare_park')!;
    assert.equal(turn.draftText, waiting.text, 'the provider drafts the same reply that waits in Review');
    await store.queueDraft(turn.id);
    const after = store.getState().turns.at(-1)!;
    assert.equal(after.proposalId, 'prp_aftercare_park');
    assert.equal(after.alreadyQueued, true);
    assert.equal(store.getState().proposals.filter((p) => p.sourceEventId === 'evt_mail_park').length, 1);
  });

  test('R5: a queued draft is credited to the scripted provider, with no doubled "demo"', async () => {
    const { store, a } = await twoBriefsOfThePhoto();
    await store.queueDraft(a.id);
    const proposal = store.getState().proposals.find((p) => p.id === store.getState().turns[0]!.proposalId)!;
    assert.equal(proposal.draftedWith, 'UPLIFT AI, scripted provider');
  });
});

/* ------------------------------------------------------------------------------------------ */

describe('A sender not linked to a client record · a possible match, never a link', () => {
  async function requestFromVidalsPhone(world: DemoWorld): Promise<string> {
    // The customer's booking page knows nothing about client records: it sends the request as typed.
    const sent = await world.booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: null, name: 'Tomás Vidal', contact: '(555) 0177', note: '' });
    assert.ok(sent.ok, 'the booking page took the request');
    assert.equal(sent.event.from.personId, null, 'the booking page links nobody');
    return sent.event.id;
  }

  test('R2/R10: a booking event from (555) 0177 opens as not linked, with Tomás Vidal’s record shown as the same phone — and stays unlinked', async () => {
    const { world, store } = await desk({ shared: true });
    const id = await requestFromVidalsPhone(world);
    await tick();
    await store.openItem(id);
    const item = store.getState().item!;
    assert.equal(item.id, id);
    assert.equal(item.person, null, 'not linked to a client record');
    assert.deepEqual(
      item.handleMatches.map((p) => p.id),
      ['psn_vidal'],
      'the client record holding the same phone is offered as a possible match',
    );
    assert.deepEqual(item.relatedEvents, [], 'nothing of Tomás Vidal’s is treated as this sender’s');
    // Looking it up linked nothing: the event is as the booking page sent it.
    const { events } = await world.ports.motherboard.listEvents({ role: 'staff' });
    const event = events.find((e) => e.id === id)!;
    assert.equal(event.from.personId, null);
    assert.deepEqual(event.linkedRecordIds, []);
    assert.equal(store.getState().events.find((e) => e.id === id)!.from.personId, null);
  });

  test('R2: a linked arrival, and an unlinked one from a number on no record, get no possible match', async () => {
    const { world, store } = await desk({ shared: true });
    world.deliverPhoto();
    await tick();
    await store.openItem(PHOTO_EVENT_ID);
    assert.equal(store.getState().item!.person?.id, 'psn_vidal');
    assert.deepEqual(store.getState().item!.handleMatches, [], 'already on the client record: nothing to suggest');
    const sent = await world.booking.message({ name: 'Lou Brandt', contact: '(555) 0100', text: 'Can I bring my dog to my consult next week?' });
    assert.ok(sent.ok);
    await tick();
    await store.openItem(sent.event.id);
    assert.equal(store.getState().item!.person, null);
    assert.deepEqual(store.getState().item!.handleMatches, []);
  });

  test('R10: a booking event is announced as one, never as a booking, a booking request or a place', async () => {
    const { world, store } = await desk({ shared: true });
    const sent = await world.booking.message({ name: 'Lou Brandt', contact: '(555) 0100', text: 'Can I bring my dog to my consult next week?' });
    assert.ok(sent.ok);
    await tick(20);
    assert.match(store.getState().announcement, /^New booking event from Lou Brandt at /);
    assert.doesNotMatch(store.getState().announcement, /new booking from|booking request|booking page|booking app/i);
  });
});
