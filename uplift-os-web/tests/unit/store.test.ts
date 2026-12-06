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
import { createScrollJudge, createStore, AIM_DRIFT_PX, AIM_LAST_PX, AIM_NEAR_PX, AIM_SURE_PX, PERSON_INPUT_MS, PRESS_GAP_MS, visitPressKey } from '../../src/core/store.ts';
import type { DrawnControl, PressOrigin, ScreenPoint, ScreenRect, ScrollBox, ScrollJudge, Store } from '../../src/core/store.ts';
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
  /** The steady clock, as the store reads it. */
  clock(): number;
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
    clock: () => ms,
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
/** A control's box on the screen. */
const box = (left: number, top: number, width: number, height: number): ScreenRect => ({ left, top, right: left + width, bottom: top + height });
/** What was drawn when a press landed: press keys and boxes. */
const controls = (...list: Array<[string, ScreenRect]>): DrawnControl[] => list.map(([key, rect]) => ({ key, rect }));
/** A click or a tap, with what was on the screen when it landed (press.tsx, pressOrigin). */
const tap = (place: PressOrigin['place'], point: ScreenPoint, drawn: DrawnControl[]): PressOrigin => ({ place, by: 'pointer', point, drawn });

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

  test(`R10: with nothing drawn near it, a pointer press within ${AIM_LAST_PX} px of the last is the same press; one clearly elsewhere goes through`, async () => {
    const inside = await desk();
    inside.store.go('calendar');
    await inside.store.checkIn('apt_1100_okafor', pointer('calendar', SPOT.a));
    inside.wait(200);
    await inside.store.checkIn('apt_1230_vidal', pointer('calendar', near(SPOT.a, 0, AIM_LAST_PX)));
    assert.deepEqual(arrivedIds(inside.store), ['apt_1100_okafor'], `${AIM_LAST_PX} px away is the same press`);

    const outside = await desk();
    outside.store.go('calendar');
    await outside.store.checkIn('apt_1100_okafor', pointer('calendar', SPOT.a));
    outside.wait(200);
    await outside.store.checkIn('apt_1230_vidal', pointer('calendar', near(SPOT.a, 0, AIM_LAST_PX + 40)));
    assert.deepEqual(arrivedIds(outside.store), ['apt_1100_okafor', 'apt_1230_vidal'], 'a press 88 px away, where nothing was drawn, is a press of its own');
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

  test('R10: any other control pressed where the last CHECK IN was drawn, inside the gap, is ignored — OPEN CALENDAR in place of the last CHECK IN', async () => {
    const { store, wait } = await desk();
    // Today on the desk, with the walk-in next: its CHECK IN, OPEN INBOX under it, and a name.
    const drawn = controls(
      [visitPressKey('today-next', 'check-in', 'apt_1615_walkin'), box(1160, 268, 216, 64)],
      ['open-inbox', box(1160, 480, 216, 48)],
      ['a:Rae Okafor', box(300, 200, 90, 30)],
    );
    assert.equal(store.strayPress({ x: 1268, y: 300 }, 'open-calendar'), false, 'nothing pressed yet');
    await store.checkIn('apt_1615_walkin', tap('today-next', { x: 1268, y: 300 }, drawn));
    wait(120);
    // OPEN CALENDAR took the CHECK IN's place: a second click 26 px off still aimed at the CHECK IN.
    assert.equal(store.strayPress({ x: 1294, y: 300 }, 'open-calendar'), true, 'the second click of a double-click, on what took its place');
    assert.equal(store.strayPress({ x: 1268, y: 500 }, 'open-inbox'), false, 'OPEN INBOX where it was drawn');
    assert.equal(store.strayPress({ x: 340, y: 215 }, 'a:Rae Okafor'), false, 'a name where it was drawn');
    assert.equal(store.strayPress({ x: 1268, y: 500 }, 'a:Ines Park'), true, 'a name the layout moved where OPEN INBOX was');
    assert.equal(store.strayPress({ x: 700, y: 700 }, 'a:Ines Park'), false, 'a press where nothing was drawn');
    wait(PRESS_GAP_MS - 1);
    assert.equal(store.strayPress({ x: 1268, y: 300 }, 'open-calendar'), true, 'every ignored press extends the gap');
    wait(PRESS_GAP_MS);
    assert.equal(store.strayPress({ x: 1268, y: 300 }, 'open-calendar'), false, 'a moment later it is a press of its own');

    // On another view nothing drawn at the last press is on the screen any more.
    const moved = await desk();
    await moved.store.checkIn('apt_1615_walkin', tap('today-next', { x: 1268, y: 300 }, drawn));
    moved.store.go('calendar');
    moved.wait(100);
    assert.equal(moved.store.strayPress({ x: 1268, y: 300 }, 'nav-today'), false);

    // After a keyboard press focus decides where Enter lands, so other controls are left alone.
    const keys = await desk();
    await keys.store.checkIn('apt_1100_okafor', keyboard('today-next'));
    keys.wait(100);
    assert.equal(keys.store.strayPress(SPOT.a, 'open-calendar'), false);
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

/**
 * The Calendar on the desk as drawn: each row's CHECK IN, or NOT HERE YET in its place once the
 * visit is in, and the client's name. Rows never move when one is checked in.
 */
function calendarDrawn(arrived: string[] = []): DrawnControl[] {
  const rows: Array<[string, number, string]> = [
    ['apt_1100_okafor', 250, 'Rae Okafor'],
    ['apt_1230_vidal', 359, 'Tomás Vidal'],
    ['apt_1400_park', 494, 'Ines Park'],
    ['apt_1615_walkin', 585, 'Walk-in hold'],
  ];
  return rows.flatMap(([id, top, name]): DrawnControl[] => [
    arrived.includes(id)
      ? { key: visitPressKey('calendar', 'not-here', id), rect: box(1160, top + 6, 216, 36) }
      : { key: visitPressKey('calendar', 'check-in', id), rect: box(1160, top, 216, 48) },
    { key: `a:${name}`, rect: box(420, top + 4, 110, 26) },
  ]);
}

/** Today on the desk with nobody in: Rae Okafor's CHECK IN, the later list's names, OPEN INBOX. */
const TODAY_DRAWN = controls(
  [visitPressKey('today-next', 'check-in', 'apt_1100_okafor'), box(1160, 268, 216, 64)],
  ['a:Rae Okafor', box(300, 180, 140, 40)],
  ['a:Tomás Vidal', box(400, 380, 110, 26)],
  ['a:Ines Park', box(400, 412, 90, 26)],
  ['open-inbox', box(1160, 560, 216, 48)],
);

describe('CHECK IN and NOT HERE YET · a pointer press is judged by what was drawn where it landed, at any distance', () => {
  test('R10 (a): nothing was drawn there — Rae Okafor’s NOT HERE YET, which appeared in an empty part of Today, takes her check-in back', async () => {
    const { world, store, wait } = await desk();
    await store.checkIn('apt_1100_okafor', tap('today-next', { x: 1268, y: 300 }, TODAY_DRAWN));
    wait(400);
    const after = controls([visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(1012, 452, 136, 36)]);
    await store.undoCheckIn('apt_1100_okafor', tap('today-here', { x: 1080, y: 470 }, after));
    assert.deepEqual(arrivedIds(store), []);
    assert.equal((await decisionsAbout(world, 'apt_1100_okafor')).length, 1);
    assert.equal(store.getState().heldPress, null);
  });

  test('R10 (b): the control pressed last, wherever on it — the same visit’s NOT HERE YET in its place is one press, said nothing; another visit in Today’s slot, or the same visit in another list, is held and said', async () => {
    // Calendar: CHECK IN at its left end, then 196 px to the right on the NOT HERE YET that took its place.
    const cal = await desk();
    cal.store.go('calendar');
    await cal.store.checkIn('apt_1230_vidal', tap('calendar', { x: 1170, y: 383 }, calendarDrawn()));
    cal.wait(120);
    await cal.store.undoCheckIn('apt_1230_vidal', tap('calendar', { x: 1366, y: 395 }, calendarDrawn(['apt_1230_vidal'])));
    // Off the button with nothing drawn near, but within AIM_LAST_PX of the first press.
    cal.wait(120);
    await cal.store.undoCheckIn('apt_1230_vidal', tap('calendar', { x: 1140, y: 413 }, calendarDrawn(['apt_1230_vidal'])));
    assert.deepEqual(arrivedIds(cal.store), ['apt_1230_vidal']);
    assert.deepEqual(await decisionsAbout(cal.world, 'apt_1230_vidal'), []);
    assert.equal(cal.store.getState().heldPress, null);
    assert.match(cal.store.getState().announcement, /Tomás Vidal checked in/);

    // Today: 183 px from the first press, still on the CHECK IN as drawn, now Tomás Vidal's.
    const today = await desk();
    await today.store.checkIn('apt_1100_okafor', tap('today-next', { x: 1180, y: 290 }, TODAY_DRAWN));
    today.wait(120);
    await today.store.checkIn('apt_1230_vidal', tap('today-next', { x: 1360, y: 320 }, []));
    assert.deepEqual(arrivedIds(today.store), ['apt_1100_okafor']);
    assert.equal(today.store.getState().heldPress?.visitId, 'apt_1230_vidal');
    assert.match(today.store.getState().announcement, /^Tomás Vidal was not checked in\. Presses this close together count as one\./);
    today.wait(120);
    await today.store.undoCheckIn('apt_1100_okafor', tap('today-here', { x: 1200, y: 330 }, []));
    assert.deepEqual(arrivedIds(today.store), ['apt_1100_okafor']);
    assert.equal(today.store.getState().heldPress?.visitId, 'apt_1100_okafor');
    assert.match(today.store.getState().announcement, /^Rae Okafor is still checked in\./);
  });

  test('R10 (c): another control was drawn there and the press is on it — two clients arriving together are both checked in, even with a tap just beside the button', async () => {
    const { store, wait } = await desk();
    store.go('calendar');
    await store.checkIn('apt_1100_okafor', tap('calendar', { x: 1268, y: 274 }, calendarDrawn()));
    wait(120);
    await store.checkIn('apt_1230_vidal', tap('calendar', { x: 1268, y: 383 }, calendarDrawn(['apt_1100_okafor'])));
    wait(120);
    // 8 px above Ines Park's CHECK IN, which has not moved.
    await store.checkIn('apt_1400_park', tap('calendar', { x: 1268, y: 494 - (AIM_NEAR_PX - 4) }, calendarDrawn(['apt_1100_okafor', 'apt_1230_vidal'])));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park']);
    assert.equal(store.getState().heldPress, null);

    // A control that shifted a little, pressed where the pointer is on it both then and now.
    const shifted = await desk();
    shifted.store.go('calendar');
    await shifted.store.checkIn('apt_1100_okafor', tap('calendar', { x: 1268, y: 274 }, calendarDrawn()));
    shifted.wait(120);
    const now = calendarDrawn(['apt_1100_okafor']).map((c) => (c.key.endsWith('apt_1230_vidal') ? { ...c, rect: box(1160, 365, 216, 48) } : c));
    await shifted.store.checkIn('apt_1230_vidal', tap('calendar', { x: 1268, y: 385 }, now));
    assert.deepEqual(arrivedIds(shifted.store), ['apt_1100_okafor', 'apt_1230_vidal']);
  });

  test('R10 (c): a control that moved since, reached only because the browser moved a tap beside it onto it, is held and said', async () => {
    // iPhone upright, Ines Park in. Rae Okafor's check-in puts her row above Park's, so Park's NOT HERE YET
    // moves down 50 px; a second tap just under where it was drawn is moved onto it by Chrome.
    const { world, store, wait } = await desk();
    await store.checkIn('apt_1400_park');
    wait(1000);
    const before = controls(
      [visitPressKey('today-here', 'not-here', 'apt_1400_park'), box(113, 362, 137, 40)],
      [visitPressKey('today-next', 'check-in', 'apt_1100_okafor'), box(16, 424, 358, 54)],
    );
    const after = controls(
      [visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(113, 312, 137, 40)],
      [visitPressKey('today-here', 'not-here', 'apt_1400_park'), box(113, 412, 137, 40)],
      [visitPressKey('today-next', 'check-in', 'apt_1230_vidal'), box(16, 474, 358, 54)],
    );
    await store.checkIn('apt_1100_okafor', tap('today-next', { x: 195, y: 451 }, before));
    wait(120);
    await store.undoCheckIn('apt_1400_park', tap('today-here', { x: 195, y: 403 }, after));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor', 'apt_1400_park']);
    assert.deepEqual(await decisionsAbout(world, 'apt_1400_park'), []);
    assert.equal(store.getState().heldPress?.visitId, 'apt_1400_park');
    assert.match(store.getState().announcement, /^Ines Park is still checked in\./);
  });

  test('R10 (d): another control was drawn there and the press is on something the layout moved under it — held, shown and said, never a reversal of the first press', async () => {
    // iPhone upright, Okafor and Vidal in: NOT HERE YET for Okafor, then a tap where Vidal's was drawn,
    // which Okafor's CHECK IN now fills.
    const phone = await desk();
    await phone.store.checkIn('apt_1100_okafor');
    phone.wait(1000);
    await phone.store.checkIn('apt_1230_vidal');
    phone.wait(1000);
    const here = controls(
      [visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(113, 312, 137, 40)],
      [visitPressKey('today-here', 'not-here', 'apt_1230_vidal'), box(113, 412, 137, 40)],
      [visitPressKey('today-next', 'check-in', 'apt_1400_park'), box(16, 474, 358, 54)],
    );
    await phone.store.undoCheckIn('apt_1100_okafor', tap('today-here', { x: 181, y: 332 }, here));
    phone.wait(300);
    await phone.store.checkIn('apt_1100_okafor', tap('today-next', { x: 181, y: 432 }, []));
    assert.deepEqual(arrivedIds(phone.store), ['apt_1230_vidal'], 'Okafor stays out, Vidal stays in');
    const said = 'Rae Okafor was not checked in. Presses this close together count as one. If Rae Okafor is here, press CHECK IN again.';
    assert.deepEqual(phone.store.getState().heldPress, { visitId: 'apt_1100_okafor', text: said });
    assert.equal(phone.store.getState().announcement.trim(), said);

    // Desk: NOT HERE YET for Okafor, then the next CHECK IN as drawn (Ines Park's), which Okafor now holds.
    const deskTop = await desk();
    await deskTop.store.checkIn('apt_1100_okafor');
    deskTop.wait(1000);
    await deskTop.store.checkIn('apt_1230_vidal');
    deskTop.wait(1000);
    const drawn = controls(
      [visitPressKey('today-next', 'check-in', 'apt_1400_park'), box(1160, 268, 216, 64)],
      [visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(1240, 470, 136, 36)],
      [visitPressKey('today-here', 'not-here', 'apt_1230_vidal'), box(1240, 510, 136, 36)],
    );
    await deskTop.store.undoCheckIn('apt_1100_okafor', tap('today-here', { x: 1308, y: 488 }, drawn));
    deskTop.wait(300);
    await deskTop.store.checkIn('apt_1100_okafor', tap('today-next', { x: 1268, y: 300 }, []));
    assert.deepEqual(arrivedIds(deskTop.store), ['apt_1230_vidal']);
    assert.equal(deskTop.store.getState().heldPress?.visitId, 'apt_1100_okafor');
  });

  test('R10 (e): the view or the open item changed, or the person scrolled, since the last press — a press of its own, wherever it lands', async () => {
    const { store, wait } = await desk();
    await store.checkIn('apt_1100_okafor', tap('today-next', { x: 1268, y: 300 }, TODAY_DRAWN));
    store.go('calendar');
    wait(120);
    await store.checkIn('apt_1230_vidal', tap('calendar', { x: 1268, y: 300 }, calendarDrawn(['apt_1100_okafor'])));
    assert.deepEqual(arrivedIds(store), ['apt_1100_okafor', 'apt_1230_vidal']);

    const page = await desk();
    await page.store.openItem('apt_1230_vidal');
    await page.store.checkIn('apt_1230_vidal', tap('visit-page', { x: 300, y: 400 }, controls([visitPressKey('visit-page', 'check-in', 'apt_1230_vidal'), box(250, 380, 160, 48)])));
    page.store.closeItem();
    page.wait(120);
    await page.store.checkIn('apt_1100_okafor', tap('today-next', { x: 300, y: 400 }, []));
    assert.deepEqual(arrivedIds(page.store), ['apt_1100_okafor', 'apt_1230_vidal']);

    // The person scrolled the view since (the workspace heard it: noteScrolled): what is under the finger is what they see.
    const scrolled = await desk();
    await scrolled.store.checkIn('apt_1100_okafor', tap('today-next', { x: 1268, y: 300 }, TODAY_DRAWN));
    scrolled.wait(300);
    assert.equal(scrolled.store.strayPress({ x: 1268, y: 300 }, 'open-inbox'), true, 'not scrolled: OPEN INBOX was not drawn there');
    scrolled.store.noteScrolled();
    assert.equal(scrolled.store.strayPress({ x: 1268, y: 300 }, 'open-inbox'), false, 'scrolled');
    await scrolled.store.undoCheckIn('apt_1100_okafor', tap('today-here', { x: 1268, y: 300 }, []));
    assert.deepEqual(arrivedIds(scrolled.store), [], 'scrolled down to her NOT HERE YET, which sits where CHECK IN was drawn');

    // Scrolled since, onto another visit's CHECK IN where the last one was drawn: a press of its own.
    const wheel = await desk();
    await wheel.store.checkIn('apt_1100_okafor', tap('today-next', { x: 1268, y: 300 }, TODAY_DRAWN));
    wheel.wait(200);
    wheel.store.noteScrolled();
    wheel.wait(200);
    await wheel.store.checkIn('apt_1230_vidal', tap('today-next', { x: 1268, y: 300 }, controls([visitPressKey('today-next', 'check-in', 'apt_1230_vidal'), box(1160, 268, 216, 64)])));
    assert.deepEqual(arrivedIds(wheel.store), ['apt_1100_okafor', 'apt_1230_vidal']);
    assert.equal(wheel.store.getState().heldPress, null);

    // Scrolling before a press is not scrolling since it.
    const before = await desk();
    before.store.noteScrolled();
    await before.store.checkIn('apt_1100_okafor', tap('today-next', { x: 1268, y: 300 }, TODAY_DRAWN));
    before.wait(120);
    await before.store.checkIn('apt_1230_vidal', tap('today-next', { x: 1268, y: 300 }, []));
    assert.deepEqual(arrivedIds(before.store), ['apt_1100_okafor']);
  });

  test('R10 (e): the view moved by itself between two presses (the browser kept a line in place as a list grew), with no scrolling heard — still the same gesture, judged by what was drawn', async () => {
    // iPhone upright, Today scrolled to 260. The first tap checks Rae Okafor in; the Here list grows above
    // the view's top and the view moves 78 px with it. The scroll positions differ (round 4 compared them
    // as viewAt and let the second tap through), but the person did not scroll.
    const drawnAt260 = controls(
      [visitPressKey('today-next', 'check-in', 'apt_1100_okafor'), box(16, 322, 358, 54)],
      ['a:Tomás Vidal', box(140, 420, 110, 26)],
    );
    const at338 = controls(
      [visitPressKey('today-next', 'check-in', 'apt_1230_vidal'), box(16, 322, 358, 54)],
      [visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(113, 244, 137, 40)],
    );
    const next = await desk();
    await next.store.checkIn('apt_1100_okafor', { ...tap('today-next', { x: 195, y: 349 }, drawnAt260), viewAt: '0,64,0,260' } as PressOrigin);
    next.wait(120);
    await next.store.checkIn('apt_1230_vidal', { ...tap('today-next', { x: 195, y: 349 }, at338), viewAt: '0,64,0,338' } as PressOrigin);
    assert.deepEqual(arrivedIds(next.store), ['apt_1100_okafor'], 'Tomás Vidal, who has not arrived, is not checked in');
    assert.equal(next.store.getState().heldPress?.visitId, 'apt_1230_vidal', 'held, shown and said');
    assert.equal(next.store.strayPress({ x: 195, y: 349 }, 'a:Tomás Vidal'), true, 'any other control there is still ignored');

    // Here list, Okafor and Vidal in: Okafor's NOT HERE YET, and the view moves 22 px up as her row leaves.
    const here = await desk();
    await here.store.checkIn('apt_1100_okafor');
    here.wait(1000);
    await here.store.checkIn('apt_1230_vidal');
    here.wait(1000);
    const list = controls(
      [visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(113, 300, 137, 40)],
      [visitPressKey('today-here', 'not-here', 'apt_1230_vidal'), box(113, 400, 137, 40)],
    );
    await here.store.undoCheckIn('apt_1100_okafor', { ...tap('today-here', { x: 181, y: 320 }, list), viewAt: '0,64,0,260' } as PressOrigin);
    here.wait(120);
    await here.store.checkIn('apt_1100_okafor', { ...tap('today-next', { x: 181, y: 320 }, []), viewAt: '0,64,0,238' } as PressOrigin);
    assert.deepEqual(arrivedIds(here.store), ['apt_1230_vidal'], 'the take-back stands');
    assert.equal(here.store.getState().heldPress?.visitId, 'apt_1100_okafor');
  });

  test('R10: when the page around the workspace moves it between two presses, a press is looked up where the workspace was — the handoff page scrolled 120 px', async () => {
    const drawn = controls(
      [visitPressKey('today-next', 'check-in', 'apt_1100_okafor'), box(1160, 268, 216, 64)],
      ['open-inbox', box(1160, 480, 216, 48)],
    );
    // The same spot on the workspace, now 120 px higher on the screen: the CHECK IN as drawn, Tomás Vidal's by now.
    const moved = await desk();
    await moved.store.checkIn('apt_1100_okafor', { ...tap('today-next', { x: 1268, y: 300 }, drawn), rootAt: { x: 0, y: 400 } });
    moved.wait(120);
    assert.equal(moved.store.strayPress({ x: 1268, y: 500 - 120 }, 'a:Ines Park', { x: 0, y: 280 }), true, 'where OPEN INBOX was drawn, moved with the workspace');
    assert.equal(moved.store.strayPress({ x: 1268, y: 500 - 120 }, 'open-inbox', { x: 0, y: 280 }), false, 'OPEN INBOX itself, moved with the workspace');
    await moved.store.checkIn('apt_1230_vidal', { ...tap('today-next', { x: 1268, y: 300 - 120 }, []), rootAt: { x: 0, y: 280 } });
    assert.deepEqual(arrivedIds(moved.store), ['apt_1100_okafor']);
    assert.equal(moved.store.getState().heldPress?.visitId, 'apt_1230_vidal');

    // Sideways as well: a frame that moved 40 px left and 10 px down.
    const side = await desk();
    await side.store.checkIn('apt_1100_okafor', { ...tap('today-next', { x: 1268, y: 300 }, drawn), rootAt: { x: 100, y: 0 } });
    side.wait(120);
    await side.store.checkIn('apt_1230_vidal', { ...tap('today-next', { x: 1268 - 40, y: 300 + 10 }, []), rootAt: { x: 60, y: 10 } });
    assert.deepEqual(arrivedIds(side.store), ['apt_1100_okafor']);

    // Without the shift, the press 120 px higher would be where nothing was drawn.
    const still = await desk();
    await still.store.checkIn('apt_1100_okafor', { ...tap('today-next', { x: 1268, y: 300 }, drawn), rootAt: { x: 0, y: 400 } });
    still.wait(120);
    assert.equal(still.store.strayPress({ x: 1268, y: 500 - 120 }, 'a:Ines Park', { x: 0, y: 400 }), false, 'the workspace did not move: nothing was drawn there');
  });

  test('R10: the page around the workspace scrolled 65 px between two taps at the same spot on the screen — a tap beside another visit’s CHECK IN, which the browser moves onto it, is held and said; squarely on it, it goes through', async () => {
    // The desk frame on the handoff page, drawn small: CHECK IN buttons 12 px tall. Rae Okafor's is
    // pressed at (120, 406); the page then scrolls the frame 65 px up. The second tap lands at the
    // same spot on the screen: 65 px lower on the workspace, 6 px below Ines Park's CHECK IN.
    const okafor = visitPressKey('calendar', 'check-in', 'apt_1100_okafor');
    const park = visitPressKey('calendar', 'check-in', 'apt_1400_park');
    const small = (shift: number, okaforKey: string): DrawnControl[] => controls([okaforKey, box(100, 400 - shift, 40, 12)], [park, box(100, 453 - shift, 40, 12)]);
    const beside = await desk();
    beside.store.go('calendar');
    await beside.store.checkIn('apt_1100_okafor', { ...tap('calendar', { x: 120, y: 406 }, small(0, okafor)), rootAt: { x: 0, y: 363 } });
    beside.wait(300);
    await beside.store.checkIn('apt_1400_park', { ...tap('calendar', { x: 120, y: 406 }, small(65, visitPressKey('calendar', 'not-here', 'apt_1100_okafor'))), rootAt: { x: 0, y: 298 } });
    assert.ok(65 > AIM_DRIFT_PX, 'farther than AIM_DRIFT_PX on the workspace, at the same spot on the screen');
    assert.deepEqual(arrivedIds(beside.store), ['apt_1100_okafor'], 'Ines Park is not checked in');
    assert.equal(beside.store.getState().heldPress?.visitId, 'apt_1400_park');
    assert.match(beside.store.getState().announcement, /^Ines Park was not checked in\. Presses this close together count as one\./);

    // Full-size buttons: the same spot on the screen, after the same scroll, is squarely on Ines Park's CHECK IN.
    const big = (shift: number, okaforKey: string): DrawnControl[] => controls([okaforKey, box(640, 163 - shift, 180, 44)], [park, box(640, 230 - shift, 180, 44)]);
    const squarely = await desk();
    squarely.store.go('calendar');
    await squarely.store.checkIn('apt_1100_okafor', { ...tap('calendar', { x: 730, y: 185 }, big(0, okafor)), rootAt: { x: 0, y: 363 } });
    squarely.wait(300);
    await squarely.store.checkIn('apt_1400_park', { ...tap('calendar', { x: 730, y: 185 }, big(65, visitPressKey('calendar', 'not-here', 'apt_1100_okafor'))), rootAt: { x: 0, y: 298 } });
    assert.deepEqual(arrivedIds(squarely.store), ['apt_1100_okafor', 'apt_1400_park'], 'two clients arriving together');
    assert.equal(squarely.store.getState().heldPress, null);
  });

  test('R10: the person scrolls the handoff page 80 or 27 px between two taps at the same spot on the screen — the centre of another visit’s 12 px CHECK IN, now under that spot, goes through; 3 px inside its edge or 6 px beside it, or reached by a sliding finger, it is held and said', async () => {
    // The desk frame on the handoff page at 390 × 844, drawn at a quarter of its size: CHECK IN buttons
    // 12 px tall, too small to be AIM_SURE_PX inside anywhere. Rae Okafor's is pressed at its centre; the
    // person then scrolls the page by `by` px, and the second tap lands at the same spot on the screen.
    const okafor = visitPressKey('calendar', 'check-in', 'apt_1100_okafor');
    const walkin = visitPressKey('calendar', 'check-in', 'apt_1615_walkin');
    const okaforIn = visitPressKey('calendar', 'not-here', 'apt_1100_okafor');
    /** Okafor's CHECK IN and the walk-in's, `gap` px lower, both `height` px tall, as drawn after the page scrolled `shift` px. */
    const rows = (height: number, gap: number, shift: number, first: string): DrawnControl[] => controls([first, box(100, 400 - shift, 40, height)], [walkin, box(100, 400 + gap - shift, 40, height)]);
    const scrolledBetween = async (height: number, gap: number, by: number): Promise<Store> => {
      const { store, wait } = await desk();
      store.go('calendar');
      const spot = { x: 120, y: 400 + height / 2 };
      await store.checkIn('apt_1100_okafor', { ...tap('calendar', spot, rows(height, gap, 0, okafor)), rootAt: { x: 0, y: 363 } });
      wait(300);
      await store.checkIn('apt_1615_walkin', { ...tap('calendar', spot, rows(height, gap, by, okaforIn)), rootAt: { x: 0, y: 363 - by } });
      return store;
    };
    const heldSaid = (store: Store, where: string): void => {
      assert.deepEqual(arrivedIds(store), ['apt_1100_okafor'], `${where}: the walk-in is not checked in`);
      assert.equal(store.getState().heldPress?.visitId, 'apt_1615_walkin', where);
      assert.match(store.getState().announcement, / was not checked in\. Presses this close together count as one\./, where);
    };
    assert.ok(12 < 3 * AIM_SURE_PX, 'a 12 px button is too small to be AIM_SURE_PX inside anywhere');

    // The walk-in's CHECK IN 80 px below Okafor's: scrolled 80 px, its centre (6 px inside) is under the spot.
    const centre = await scrolledBetween(12, 80, 80);
    assert.ok(80 > AIM_DRIFT_PX, 'farther than AIM_DRIFT_PX on the workspace, at the same spot on the screen');
    assert.deepEqual(arrivedIds(centre), ['apt_1100_okafor', 'apt_1615_walkin'], 'a deliberate press on the control the person scrolled to');
    assert.equal(centre.getState().heldPress, null);

    // Scrolled 83 or 77 px: 3 px inside its bottom or top edge. Scrolled 92 or 68 px: 6 px below or above it,
    // where the browser moves the tap onto it. A double tap that drifted there: held and said.
    heldSaid(await scrolledBetween(12, 80, 83), '3 px inside the bottom edge');
    heldSaid(await scrolledBetween(12, 80, 77), '3 px inside the top edge');
    heldSaid(await scrolledBetween(12, 80, 92), '6 px below it');
    heldSaid(await scrolledBetween(12, 80, 68), '6 px above it');

    // Full-size buttons (44 px) are still squarely pressed only AIM_SURE_PX inside: 6 px inside the edge is held.
    heldSaid(await scrolledBetween(44, 100, 100 + 44 - 22 - 6), 'full size, 6 px inside the bottom edge');
    const big = await scrolledBetween(44, 100, 100);
    assert.deepEqual(arrivedIds(big), ['apt_1100_okafor', 'apt_1615_walkin'], 'full size, at its centre');

    // Nearer than AIM_DRIFT_PX on the workspace as well: the next row's CHECK IN 27 px below, the page
    // scrolled 27 px. The person moved it under the finger: its centre goes through; 3 px inside its
    // edge, or 6 px beside it, is held.
    const nextRow = await scrolledBetween(12, 27, 27);
    assert.ok(27 < AIM_DRIFT_PX);
    assert.deepEqual(arrivedIds(nextRow), ['apt_1100_okafor', 'apt_1615_walkin'], 'the row below, at its centre');
    assert.equal(nextRow.getState().heldPress, null);
    heldSaid(await scrolledBetween(12, 27, 30), 'the row below, 3 px inside the bottom edge');
    heldSaid(await scrolledBetween(12, 27, 39), 'the row below, 6 px below it');

    // Nothing scrolled: the finger slides 27 px onto the centre of the next row's 12 px CHECK IN. The second
    // tap of a double tap that slid, not squarely on it (AIM_SURE_PX): held and said, as before.
    const slid = await desk();
    slid.store.go('calendar');
    await slid.store.checkIn('apt_1100_okafor', { ...tap('calendar', { x: 120, y: 406 }, rows(12, 27, 0, okafor)), rootAt: { x: 0, y: 363 } });
    slid.wait(300);
    await slid.store.checkIn('apt_1615_walkin', { ...tap('calendar', { x: 120, y: 433 }, rows(12, 27, 0, okaforIn)), rootAt: { x: 0, y: 363 } });
    heldSaid(slid.store, 'the finger slid 27 px, nothing scrolled');
  });

  test('R10 (f): on Today the person scrolls the handoff page between two presses — the centre of the next visit’s CHECK IN, which the page brought under the finger, goes through; a finger that moved to it with no scroll, a press on its edge or beside it, or at the same spot while the page moved a little, is held and said', async () => {
    // The iPhone frame on the handoff page, Today: Rae Okafor's CHECK IN (Today's one slot), 40 px tall,
    // pressed at its centre. Her check-in grows the Here list and draws Tomás Vidal's CHECK IN, now the
    // next one, 57 px lower on the workspace. The page then scrolls the frame `by` px up, and the second
    // press lands at `at` on the screen. Where it lands on the workspace (57 px below the first), nothing
    // was drawn at the first press, or a name was: never Vidal's CHECK IN.
    const okafor = visitPressKey('today-next', 'check-in', 'apt_1100_okafor');
    const vidal = visitPressKey('today-next', 'check-in', 'apt_1230_vidal');
    const okaforIn = visitPressKey('today-here', 'not-here', 'apt_1100_okafor');
    const spot = { x: 700, y: 300 };
    const second = async (by: number, at: ScreenPoint, under: Array<[string, ScreenRect]> = []): Promise<Store> => {
      const { store, wait } = await desk();
      await store.checkIn('apt_1100_okafor', { ...tap('today-next', spot, controls([okafor, box(600, 280, 200, 40)], ...under)), rootAt: { x: 500, y: 100 } });
      wait(200);
      const after = controls([okaforIn, box(650, 240 - by, 100, 30)], [vidal, box(600, 337 - by, 200, 40)]);
      await store.checkIn('apt_1230_vidal', { ...tap('today-next', at, after), rootAt: { x: 500, y: 100 - by } });
      return store;
    };
    const through = (store: Store, where: string): void => {
      assert.deepEqual(arrivedIds(store), ['apt_1100_okafor', 'apt_1230_vidal'], `${where}: Tomás Vidal is checked in`);
      assert.equal(store.getState().heldPress, null, where);
    };
    const heldSaid = (store: Store, where: string): void => {
      assert.deepEqual(arrivedIds(store), ['apt_1100_okafor'], `${where}: Tomás Vidal is not checked in`);
      assert.equal(store.getState().heldPress?.visitId, 'apt_1230_vidal', where);
      assert.match(store.getState().announcement, /^Tomás Vidal was not checked in\. Presses this close together count as one\./, where);
    };

    // Scrolled 57 px, which brings his CHECK IN under the spot pressed first: its centre goes through,
    // whether nothing or a name was drawn there on the workspace. Scrolled 150 px, its centre 93 px above
    // the first spot on the screen: the same.
    assert.ok(57 > AIM_NEAR_PX);
    through(await second(57, spot), 'scrolled 57 px, nothing drawn there');
    through(await second(57, spot, [['a:Tomás Vidal', box(620, 345, 160, 24)]]), 'scrolled 57 px, a name drawn there');
    through(await second(150, { x: 700, y: 207 }), 'scrolled 150 px');

    // Nothing scrolled: the finger moved 57 px onto the CHECK IN the layout put there. Scrolled only
    // AIM_NEAR_PX: not a scroll the person aimed by. Held and said, as before.
    heldSaid(await second(0, { x: 700, y: 357 }), 'nothing scrolled, the finger moved to it');
    heldSaid(await second(AIM_NEAR_PX, { x: 700, y: 357 - AIM_NEAR_PX }), `scrolled ${AIM_NEAR_PX} px`);

    // Scrolled 57 px, the press 3 px inside its bottom edge, or 6 px below it where the browser moves the
    // tap onto it: not squarely on it. Held and said.
    heldSaid(await second(57, { x: 700, y: 317 }), '3 px inside the bottom edge');
    heldSaid(await second(57, { x: 700, y: 326 }), '6 px below it');

    // The desk frame: Today's one slot, Vidal's CHECK IN (216 × 44) drawn where Okafor's was. The page
    // scrolled 150 px: its centre, 150 px from the first spot on the screen, goes through; 3 px inside its
    // edge, held. A double click while the page moves 13 px: the second click lands at the same spot on the
    // screen, which is now 9 px inside Vidal's CHECK IN, squarely on it. The second tap of a double tap,
    // within AIM_DRIFT_PX of the first on the screen: held and said.
    const slot = async (by: number, at: ScreenPoint): Promise<Store> => {
      const { store, wait } = await desk();
      await store.checkIn('apt_1100_okafor', { ...tap('today-next', { x: 1268, y: 300 }, controls([okafor, box(1160, 278, 216, 44)])), rootAt: { x: 900, y: 120 } });
      wait(200);
      await store.checkIn('apt_1230_vidal', { ...tap('today-next', at, controls([vidal, box(1160, 278 - by, 216, 44)])), rootAt: { x: 900, y: 120 - by } });
      return store;
    };
    through(await slot(150, { x: 1268, y: 150 }), 'the desk frame scrolled 150 px, at its centre');
    heldSaid(await slot(150, { x: 1268, y: 128 + 44 - 3 }), 'the desk frame scrolled 150 px, 3 px inside its bottom edge');
    assert.ok(278 - 13 + 44 - 300 >= AIM_SURE_PX, 'the same spot on the screen is squarely on it, 9 px inside its bottom edge');
    heldSaid(await slot(13, { x: 1268, y: 300 }), 'a double click while the page moved 13 px');
  });

  test('R10 (f): after the person scrolls the handoff page, any other control pressed squarely where it is drawn now goes through — OPEN CALENDAR in place of the last CHECK IN, OPEN INBOX the layout moved', async () => {
    // The desk frame, Today: the walk-in's CHECK IN (216 × 44) is the last one. Its check-in draws OPEN
    // CALENDAR (216 × 33) in its place, and OPEN INBOX 40 px lower than it was.
    const walkin = visitPressKey('today-next', 'check-in', 'apt_1615_walkin');
    const drawn = controls([walkin, box(1160, 278, 216, 44)], ['open-inbox', box(1160, 340, 216, 44)], ['open-review', box(1160, 384, 216, 44)]);
    const pressed = async (): Promise<Desk> => {
      const d = await desk();
      await d.store.checkIn('apt_1615_walkin', { ...tap('today-next', { x: 1268, y: 300 }, drawn), rootAt: { x: 900, y: 120 } });
      d.wait(200);
      return d;
    };
    const calendarAt = (by: number): ScreenRect => box(1160, 283.5 - by, 216, 33);
    const rootAt = (by: number): ScreenPoint => ({ x: 900, y: 120 - by });

    // Scrolled 150 px: OPEN CALENDAR's centre, 150 px above the first spot on the screen, goes through.
    // Without its box the store cannot tell, and ignores it as before.
    const far = await pressed();
    assert.equal(far.store.strayPress({ x: 1268, y: 150 }, 'open-calendar', rootAt(150), calendarAt(150)), false, 'scrolled 150 px, at its centre');
    assert.equal(far.store.strayPress({ x: 1268, y: 150 }, 'open-calendar', rootAt(150)), true, 'its box not known');
    // 3 px inside its edge: ignored.
    assert.equal((await pressed()).store.strayPress({ x: 1268, y: 133.5 + 3 }, 'open-calendar', rootAt(150), calendarAt(150)), true, '3 px inside its top edge');
    // A double click while the page moves 13 or 20 px, or a finger that follows it 20 px: within AIM_DRIFT_PX
    // of the first click on the screen, where the CHECK IN was drawn. The second click of a double click: ignored.
    assert.equal((await pressed()).store.strayPress({ x: 1268, y: 300 }, 'open-calendar', rootAt(13), calendarAt(13)), true, 'the page moved 13 px, the same spot');
    assert.equal((await pressed()).store.strayPress({ x: 1268, y: 300 }, 'open-calendar', rootAt(20), calendarAt(20)), true, 'the page moved 20 px, the same spot');
    assert.equal((await pressed()).store.strayPress({ x: 1268, y: 280 }, 'open-calendar', rootAt(20), calendarAt(20)), true, 'the page moved 20 px, the finger followed it');
    // Nothing scrolled: OPEN CALENDAR in the CHECK IN's place is ignored, wherever on it.
    assert.equal((await pressed()).store.strayPress({ x: 1268, y: 300 }, 'open-calendar', rootAt(0), calendarAt(0)), true, 'nothing scrolled');

    // OPEN INBOX, drawn 40 px lower after the check-in, where OPEN REVIEW was. The page scrolled 40 px
    // brings it under the spot where OPEN INBOX was: its centre goes through. Nothing scrolled, a press
    // at its centre where OPEN REVIEW was drawn: ignored, as before.
    assert.equal((await pressed()).store.strayPress({ x: 1268, y: 362 }, 'open-inbox', rootAt(40), box(1160, 340, 216, 44)), false, 'OPEN INBOX, scrolled 40 px');
    assert.equal((await pressed()).store.strayPress({ x: 1268, y: 402 }, 'open-inbox', rootAt(0), box(1160, 380, 216, 44)), true, 'OPEN INBOX, nothing scrolled');
  });

  test('R10 (a): nothing was drawn where the press landed — another visit’s CHECK IN the layout moved there is held and said; a control drawn where it is now goes through', async () => {
    // iPhone upright: Rae Okafor's CHECK IN at y 322–376, nothing drawn near y 403–409. Her check-in grows
    // the Here list and moves Tomás Vidal's CHECK IN (Today's one slot) down under a tap 54 or 60 px lower.
    for (const dy of [54, 60]) {
      const phone = await desk();
      const before = controls(
        [visitPressKey('today-next', 'check-in', 'apt_1100_okafor'), box(16, 322, 358, 54)],
        ['a:Tomás Vidal', box(150, 470, 110, 26)],
      );
      const after = controls(
        [visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(113, 330, 137, 40)],
        [visitPressKey('today-next', 'check-in', 'apt_1230_vidal'), box(16, 380, 358, 54)],
      );
      await phone.store.checkIn('apt_1100_okafor', tap('today-next', { x: 195, y: 349 }, before));
      phone.wait(120);
      await phone.store.checkIn('apt_1230_vidal', tap('today-next', { x: 195, y: 349 + dy }, after));
      assert.deepEqual(arrivedIds(phone.store), ['apt_1100_okafor'], `${dy} px lower: Tomás Vidal is not checked in`);
      assert.match(phone.store.getState().heldPress?.text ?? '', /^Tomás Vidal was not checked in\. Presses this close together count as one\./);
      assert.equal(phone.store.getState().announcement.trim(), phone.store.getState().heldPress?.text);
    }

    // Another visit's NOT HERE YET that moved into empty space: held as well.
    const moved = await desk();
    await moved.store.checkIn('apt_1400_park');
    moved.wait(1000);
    await moved.store.checkIn('apt_1100_okafor', tap('today-next', { x: 195, y: 349 }, controls(
      [visitPressKey('today-next', 'check-in', 'apt_1100_okafor'), box(16, 322, 358, 54)],
      [visitPressKey('today-here', 'not-here', 'apt_1400_park'), box(113, 250, 137, 40)],
    )));
    moved.wait(120);
    await moved.store.undoCheckIn('apt_1400_park', tap('today-here', { x: 181, y: 470 }, controls([visitPressKey('today-here', 'not-here', 'apt_1400_park'), box(113, 450, 137, 40)])));
    assert.deepEqual(arrivedIds(moved.store), ['apt_1100_okafor', 'apt_1400_park']);
    assert.equal(moved.store.getState().heldPress?.visitId, 'apt_1400_park');

    // A control drawn where it is now, reached from just beside it (a tap the browser moved onto it), goes through:
    // two clients arriving together on the Calendar.
    const cal = await desk();
    cal.store.go('calendar');
    await cal.store.checkIn('apt_1100_okafor', tap('calendar', { x: 1268, y: 274 }, calendarDrawn()));
    cal.wait(120);
    await cal.store.checkIn('apt_1400_park', tap('calendar', { x: 1268, y: 494 + 48 + 20 }, calendarDrawn(['apt_1100_okafor'])));
    assert.deepEqual(arrivedIds(cal.store), ['apt_1100_okafor', 'apt_1400_park']);
    assert.equal(cal.store.getState().heldPress, null);

    // A Calendar row's CHECK IN that widened in place when its visit became the next one: still where it was drawn.
    const wide = await desk();
    wide.store.go('calendar');
    const narrowRows = calendarDrawn().map((c) => (c.key === visitPressKey('calendar', 'check-in', 'apt_1230_vidal') ? { ...c, rect: box(1160, 359, 96, 48) } : c));
    await wide.store.checkIn('apt_1100_okafor', tap('calendar', { x: 1268, y: 274 }, narrowRows));
    wide.wait(250);
    await wide.store.checkIn('apt_1230_vidal', tap('calendar', { x: 1268, y: 383 }, calendarDrawn(['apt_1100_okafor'])));
    assert.deepEqual(arrivedIds(wide.store), ['apt_1100_okafor', 'apt_1230_vidal'], 'pressed beside where it was drawn, on the part it grew into');

    // The same visit's NOT HERE YET where nothing was drawn stays a correction (see R10 (a) above).
    const same = await desk();
    await same.store.checkIn('apt_1100_okafor', tap('today-next', { x: 195, y: 349 }, controls([visitPressKey('today-next', 'check-in', 'apt_1100_okafor'), box(16, 322, 358, 54)])));
    same.wait(300);
    await same.store.undoCheckIn('apt_1100_okafor', tap('today-here', { x: 181, y: 470 }, controls([visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(113, 450, 137, 40)])));
    assert.deepEqual(arrivedIds(same.store), []);
  });

  test('R10 (a), (c): a second tap that slid 54–60 px onto the edge of the next row’s CHECK IN, or just beside it, is held and said; squarely on it, it goes through', async () => {
    // iPhone on its side, the Calendar: CHECK IN buttons 180 × 44, rows 82 px apart, none of them moves.
    const rows = (vidalIn: boolean): DrawnControl[] => controls(
      [visitPressKey('calendar', 'check-in', 'apt_1100_okafor'), box(640, 163, 180, 44)],
      vidalIn ? [visitPressKey('calendar', 'not-here', 'apt_1230_vidal'), box(640, 249, 180, 36)] : [visitPressKey('calendar', 'check-in', 'apt_1230_vidal'), box(640, 245, 180, 44)],
      [visitPressKey('calendar', 'check-in', 'apt_1400_park'), box(640, 327, 180, 44)],
    );
    const vidal = { x: 730, y: 267 };
    const cases: Array<[string, string, ScreenPoint]> = [
      ['60 px lower, on the top edge of Ines Park’s CHECK IN', 'apt_1400_park', { x: 730, y: 327 }],
      ['54 px lower, 6 px above it (the browser moves the tap onto it)', 'apt_1400_park', { x: 730, y: 321 }],
      ['60 px higher, on the bottom edge of Rae Okafor’s', 'apt_1100_okafor', { x: 730, y: 207 }],
      ['64 px lower, half of AIM_SURE_PX into it', 'apt_1400_park', { x: 730, y: 327 + AIM_SURE_PX / 2 }],
    ];
    for (const [where, other, at] of cases) {
      const { store, wait } = await desk();
      store.go('calendar');
      await store.checkIn('apt_1230_vidal', tap('calendar', vidal, rows(false)));
      wait(120);
      await store.checkIn(other, tap('calendar', at, rows(true)));
      assert.deepEqual(arrivedIds(store), ['apt_1230_vidal'], `${where}: only Tomás Vidal is in`);
      assert.match(store.getState().heldPress?.text ?? '', / was not checked in\. Presses this close together count as one\./, where);
    }

    // A tap 54 px from a NOT HERE YET pressed last, with nothing drawn within AIM_NEAR_PX, that the browser
    // moves onto another visit's CHECK IN which did not move: held as well.
    const undo = await desk();
    undo.store.go('calendar');
    await undo.store.checkIn('apt_1100_okafor');
    undo.wait(1000);
    const okaforIn = controls(
      [visitPressKey('calendar', 'not-here', 'apt_1100_okafor'), box(640, 167, 180, 36)],
      [visitPressKey('calendar', 'check-in', 'apt_1230_vidal'), box(640, 245, 180, 44)],
    );
    await undo.store.undoCheckIn('apt_1100_okafor', tap('calendar', { x: 730, y: 185 }, okaforIn));
    undo.wait(120);
    await undo.store.checkIn('apt_1230_vidal', tap('calendar', { x: 760, y: 230 }, controls([visitPressKey('calendar', 'check-in', 'apt_1100_okafor'), box(640, 163, 180, 44)], [visitPressKey('calendar', 'check-in', 'apt_1230_vidal'), box(640, 245, 180, 44)])));
    assert.deepEqual(arrivedIds(undo.store), [], 'Rae Okafor taken back, Tomás Vidal not checked in');
    assert.equal(undo.store.getState().heldPress?.visitId, 'apt_1230_vidal');

    // Squarely on another visit's control near the last press: two clients arriving together, both in.
    // Today on the desk, the Here list's NOT HERE YET buttons 37 px apart.
    const here = (ids: string[]): DrawnControl[] => ids.map((id, i) => [visitPressKey('today-here', 'not-here', id), box(1012, 452 + 37 * i, 136, 36)] as [string, ScreenRect]).map(([key, rect]) => ({ key, rect }));
    const both = await desk();
    await both.store.checkIn('apt_1100_okafor');
    both.wait(1000);
    await both.store.checkIn('apt_1230_vidal');
    both.wait(1000);
    await both.store.undoCheckIn('apt_1100_okafor', tap('today-here', { x: 1080, y: 470 }, here(['apt_1100_okafor', 'apt_1230_vidal'])));
    both.wait(150);
    await both.store.undoCheckIn('apt_1230_vidal', tap('today-here', { x: 1080, y: 507 }, here(['apt_1230_vidal']).map((c) => ({ ...c, rect: box(1012, 489, 136, 36) }))));
    assert.deepEqual(arrivedIds(both.store), [], 'both taken back');
    assert.equal(both.store.getState().heldPress, null);
    // Beyond AIM_DRIFT_PX the edge of a control that has not moved is on it, as at any other time.
    const far = await desk();
    far.store.go('calendar');
    await far.store.checkIn('apt_1230_vidal', tap('calendar', vidal, rows(false)));
    far.wait(120);
    await far.store.checkIn('apt_1400_park', tap('calendar', { x: 730 + AIM_DRIFT_PX, y: 327 + 1 }, rows(true)));
    assert.deepEqual(arrivedIds(far.store), ['apt_1230_vidal', 'apt_1400_park']);
  });

  test('R10: keyboard — once the person moves focus after a press (Shift+Tab to the client’s NOT HERE YET), Enter there takes the check-in back', async () => {
    const moved = await desk();
    await moved.store.checkIn('apt_1100_okafor', keyboard('today-next'));
    moved.wait(100);
    moved.store.noteFocusMoved();
    moved.wait(100);
    await moved.store.undoCheckIn('apt_1100_okafor', keyboard('today-here'));
    assert.deepEqual(arrivedIds(moved.store), []);
    assert.equal((await decisionsAbout(moved.world, 'apt_1100_okafor')).length, 1);
    assert.match(moved.store.getState().announcement, /Rae Okafor is not checked in any more/);

    // Focus moved for them by the workspace, not by them: Enter again is the same press.
    const placed = await desk();
    await placed.store.checkIn('apt_1100_okafor', keyboard('today-next'));
    placed.wait(100);
    await placed.store.undoCheckIn('apt_1100_okafor', keyboard('today-here'));
    assert.deepEqual(arrivedIds(placed.store), ['apt_1100_okafor']);

    // Moved before the press does not count: it is the press itself.
    const early = await desk();
    early.store.noteFocusMoved();
    await early.store.checkIn('apt_1100_okafor', keyboard('today-next'));
    early.wait(100);
    await early.store.checkIn('apt_1230_vidal', keyboard('today-next'));
    assert.deepEqual(arrivedIds(early.store), ['apt_1100_okafor']);

    // Tabbed away and back to Today's CHECK IN: the next client is checked in.
    const back = await desk();
    await back.store.checkIn('apt_1100_okafor', keyboard('today-next'));
    back.wait(100);
    back.store.noteFocusMoved();
    await back.store.checkIn('apt_1230_vidal', keyboard('today-next'));
    assert.deepEqual(arrivedIds(back.store), ['apt_1100_okafor', 'apt_1230_vidal']);
  });
});

/** A scrolling box as the workspace reads it (mount.ts): the view, 900 px of lines in a 600 px window. */
interface Box {
  scrollTop: number;
  scrollLeft: number;
  scrollHeight: number;
  scrollWidth: number;
  clientHeight: number;
  clientWidth: number;
}

/** A desk whose view is watched as mount.ts watches its scrolling boxes, on the desk's own clock. */
async function watched(): Promise<Desk & { scrolls: ScrollJudge; view: Box }> {
  const d = await desk();
  const scrolls = createScrollJudge({ clock: d.clock, scrolled: () => d.store.noteScrolled() });
  const view: Box = { scrollTop: 0, scrollLeft: 0, scrollHeight: 900, scrollWidth: 400, clientHeight: 600, clientWidth: 400 };
  assert.equal(scrolls.seen(view satisfies ScrollBox), 'still', 'the view starts at its top');
  return { ...d, scrolls, view };
}

/** Where Today's next CHECK IN is drawn, and Tomás Vidal's CHECK IN once it has taken Rae Okafor's place there. */
const NEXT_SPOT = { x: 1268, y: 300 } satisfies ScreenPoint;
const VIDAL_NEXT = controls([visitPressKey('today-next', 'check-in', 'apt_1230_vidal'), box(1160, 268, 216, 64)]);
/** Today's Here list with Okafor and Vidal in, and once Okafor's row has gone, Vidal's NOT HERE YET where hers was. */
const HERE_SPOT = { x: 181, y: 320 } satisfies ScreenPoint;
const HERE_BOTH = controls([visitPressKey('today-here', 'not-here', 'apt_1100_okafor'), box(113, 300, 137, 40)], [visitPressKey('today-here', 'not-here', 'apt_1230_vidal'), box(113, 400, 137, 40)]);
const HERE_VIDAL = controls([visitPressKey('today-here', 'not-here', 'apt_1230_vidal'), box(113, 300, 137, 40)]);

describe('CHECK IN and NOT HERE YET · the person scrolled only when a box moved, and not by the workspace or the browser', () => {
  /**
   * The person's input that may scroll, and moves nothing: a wheel at the top or sideways, a key that
   * scrolls at the end, a press on the scrollbar, a finger the browser took for panning against the
   * top. Each tells the judge (personInput). A second tap that slides 12 px on the button tells it
   * nothing: Chrome still clicks it and sends no pointercancel.
   */
  const NOTHING_MOVES: Array<[string, (scrolls: ScrollJudge) => void]> = [
    ['a wheel that moves nothing', (scrolls) => scrolls.personInput()],
    ['a key that scrolls, at the end', (scrolls) => scrolls.personInput()],
    ['a press on the scrollbar', (scrolls) => scrolls.personInput()],
    ['a finger taken for panning against the top', (scrolls) => scrolls.personInput()],
    ['a second tap that slides 12 px', () => {}],
  ];

  test('R10 (e): the person’s input that moves nothing is not scrolling — the second press of a double press stays one press: held and said on Today and in the Here list, the same press on the Calendar', async () => {
    for (const [how, input] of NOTHING_MOVES) {
      // Today: the next CHECK IN, then the same spot, where Tomás Vidal's CHECK IN has taken its place.
      const today = await watched();
      await today.store.checkIn('apt_1100_okafor', tap('today-next', NEXT_SPOT, TODAY_DRAWN));
      today.wait(60);
      input(today.scrolls);
      today.wait(60);
      assert.equal(today.scrolls.seen(today.view), 'still', `${how}: the view did not move`);
      assert.equal(today.store.strayPress({ x: 1268, y: 584 }, 'a:Ines Park'), true, `${how}: where OPEN INBOX was drawn, another control is still ignored`);
      await today.store.checkIn('apt_1230_vidal', tap('today-next', NEXT_SPOT, VIDAL_NEXT));
      assert.deepEqual(arrivedIds(today.store), ['apt_1100_okafor'], `${how}: Tomás Vidal is not checked in`);
      assert.equal(today.store.getState().heldPress?.visitId, 'apt_1230_vidal', `${how}: held and said`);

      // The Here list: Okafor's NOT HERE YET, then the same spot, where Vidal's has moved up.
      const here = await watched();
      await here.store.checkIn('apt_1100_okafor');
      here.wait(1000);
      await here.store.checkIn('apt_1230_vidal');
      here.wait(1000);
      await here.store.undoCheckIn('apt_1100_okafor', tap('today-here', HERE_SPOT, HERE_BOTH));
      here.wait(60);
      input(here.scrolls);
      here.wait(60);
      assert.equal(here.scrolls.seen(here.view), 'still');
      await here.store.undoCheckIn('apt_1230_vidal', tap('today-here', HERE_SPOT, HERE_VIDAL));
      assert.deepEqual(arrivedIds(here.store), ['apt_1230_vidal'], `${how}: Vidal is not taken back`);
      assert.equal(here.store.getState().heldPress?.visitId, 'apt_1230_vidal', `${how}: held and said`);

      // The Calendar: Vidal's CHECK IN, then the same spot, where his NOT HERE YET has taken its place.
      const calendar = await watched();
      await calendar.store.checkIn('apt_1230_vidal', tap('calendar', SPOT.b, calendarDrawn()));
      calendar.wait(60);
      input(calendar.scrolls);
      calendar.wait(60);
      assert.equal(calendar.scrolls.seen(calendar.view), 'still');
      await calendar.store.undoCheckIn('apt_1230_vidal', tap('calendar', SPOT.b, calendarDrawn(['apt_1230_vidal'])));
      assert.deepEqual(arrivedIds(calendar.store), ['apt_1230_vidal'], `${how}: the check-in stands`);
      assert.equal(calendar.store.getState().heldPress, null, `${how}: the same press, held without a word`);
    }
  });

  test('R10 (e): a box that moved by 1 px or more since the last press — by the person’s wheel or finger, or for them with no input — makes the next press a press of its own', async () => {
    const cases: Array<[string, (d: Desk & { scrolls: ScrollJudge; view: Box }) => void]> = [
      ['the wheel scrolled 90 px', (d) => (d.scrolls.personInput(), (d.view.scrollTop = 90))],
      ['scrolled 1 px for the person, with no input (a screen reader)', (d) => (d.view.scrollTop = 1)],
      ['the wheel straight after the click, while the redraw may still move things', (d) => (d.scrolls.personInput(), d.scrolls.workspaceMoves(), (d.view.scrollTop = 50))],
      ['back up from the end, by the person', (d) => ((d.view.scrollTop = 300), d.scrolls.seen(d.view, false), (d.view.scrollTop = 200))],
    ];
    for (const [how, move] of cases) {
      const d = await watched();
      await d.store.checkIn('apt_1100_okafor', tap('today-next', NEXT_SPOT, TODAY_DRAWN));
      d.wait(120);
      move(d);
      // Read as the next press starts (mount.ts, catchUp), even when its scroll event has not come yet.
      assert.equal(d.scrolls.seen(d.view), 'scrolled', how);
      assert.equal(d.store.strayPress({ x: 1268, y: 584 }, 'a:Ines Park'), false, `${how}: what is there now is pressed`);
      await d.store.checkIn('apt_1230_vidal', tap('today-next', NEXT_SPOT, VIDAL_NEXT));
      assert.deepEqual(arrivedIds(d.store), ['apt_1100_okafor', 'apt_1230_vidal'], `${how}: Tomás Vidal, where he is now, is checked in`);
      assert.equal(d.store.getState().heldPress, null, how);
    }

    // Less than 1 px is not a move.
    const sub = await watched();
    await sub.store.checkIn('apt_1100_okafor', tap('today-next', NEXT_SPOT, TODAY_DRAWN));
    sub.wait(120);
    sub.view.scrollTop = 0.6;
    assert.equal(sub.scrolls.seen(sub.view), 'still');
    await sub.store.checkIn('apt_1230_vidal', tap('today-next', NEXT_SPOT, VIDAL_NEXT));
    assert.deepEqual(arrivedIds(sub.store), ['apt_1100_okafor']);
  });

  test('R10 (e): the workspace’s own moves and the browser’s are not scrolling — keepPlace, a move inside a press or redraw’s two frames, its smooth scroll, a box pulled back to its new end', async () => {
    const cases: Array<[string, (d: Desk & { scrolls: ScrollJudge; view: Box }) => void]> = [
      // A redraw moves the view and records where it leaves it; its scroll event comes a frame later.
      ['keepPlace after a wheel that moved nothing', (d) => (d.scrolls.personInput(), (d.view.scrollTop = 120), d.scrolls.seen(d.view, false))],
      [
        'a move inside the two frames after a press, with no input of the person’s',
        (d) => {
          const over = d.scrolls.workspaceMoves();
          d.view.scrollTop = 40;
          assert.equal(d.scrolls.seen(d.view), 'moved');
          over();
        },
      ],
      ['the workspace’s smooth scroll, even straight after a wheel', (d) => (d.scrolls.workspaceScrolls(1000), d.scrolls.personInput(), (d.view.scrollTop = 80))],
      // At its end (300 of 900 in 600), the view gets 60 px shorter: the browser pulls it back to 240.
      ['the browser pulling the view back to its new end, as a wheel at the end arrives', (d) => ((d.view.scrollHeight = 840), (d.view.scrollTop = 240), d.scrolls.personInput())],
    ];
    for (const [how, move] of cases) {
      const d = await watched();
      if (how.startsWith('the browser')) {
        d.view.scrollTop = 300;
        d.scrolls.seen(d.view);
      }
      await d.store.checkIn('apt_1100_okafor', tap('today-next', NEXT_SPOT, TODAY_DRAWN));
      d.wait(60);
      move(d);
      d.wait(60);
      assert.notEqual(d.scrolls.seen(d.view), 'scrolled', how);
      await d.store.checkIn('apt_1230_vidal', tap('today-next', NEXT_SPOT, VIDAL_NEXT));
      assert.deepEqual(arrivedIds(d.store), ['apt_1100_okafor'], `${how}: Tomás Vidal is not checked in`);
      assert.equal(d.store.getState().heldPress?.visitId, 'apt_1230_vidal', `${how}: held and said`);
    }

    // The person's input lets a move inside a redraw's frames count only for PERSON_INPUT_MS.
    const late = await watched();
    late.scrolls.personInput();
    late.wait(PERSON_INPUT_MS);
    await late.store.checkIn('apt_1100_okafor', tap('today-next', NEXT_SPOT, TODAY_DRAWN));
    const over = late.scrolls.workspaceMoves();
    late.view.scrollTop = 30;
    assert.equal(late.scrolls.seen(late.view), 'moved');
    over();
    late.wait(120);
    await late.store.checkIn('apt_1230_vidal', tap('today-next', NEXT_SPOT, VIDAL_NEXT));
    assert.deepEqual(arrivedIds(late.store), ['apt_1100_okafor']);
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
