/**
 * Today and the everyday navigation, on all three screens.
 *   - Today opens on who is coming in, what just arrived, what needs approval and connection problems
 *   - CHECK IN, OPEN INBOX and REVIEW are within reach without scrolling
 *   - Calendar, Inbox and Review are reachable without an infrastructure screen
 *   - SYSTEM is owner-only and never part of the everyday navigation
 */
import { test, expect, tid, openDesk, deliverPhoto, goTo, isPhone, inWindow, focusedHook, ARTIFACT, PHOTO_EVENT_ID, PHOTO_VISIT_ID } from './fixtures.ts';
import type { Locator, Page } from 'playwright/test';

/** Who is checked in, by visit ID. */
async function arrived(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__uplift!.getState().visits.filter((v) => v.status === 'arrived').map((v) => v.id));
}

async function statusOf(page: Page, visitId: string | null): Promise<string | undefined> {
  return page.evaluate((id) => window.__uplift!.getState().visits.find((v) => v.id === id)?.status, visitId);
}

/**
 * Two real presses at the same spot, `gap` ms apart: a double-click with the mouse, or a double
 * tap on an iPhone. The second press lands on whatever is under it by then.
 */
async function pressTwice(page: Page, target: Locator, phone: boolean, gap = 120): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  for (let i = 0; i < 2; i += 1) {
    if (i > 0) await page.waitForTimeout(gap);
    if (phone) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
}

/** Two real presses at one spot on the screen, `gap` ms apart, whatever is under it by the second. */
async function pressTwiceAt(page: Page, x: number, y: number, phone: boolean, gap = 120): Promise<void> {
  for (let i = 0; i < 2; i += 1) {
    if (i > 0) await page.waitForTimeout(gap);
    if (phone) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
}

/** One real press at a spot on the screen. */
async function pressAt(page: Page, x: number, y: number, phone: boolean): Promise<void> {
  if (phone) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** The centre of a control, and four spots inside its edges: where a thumb may land. */
async function spotsOn(target: Locator): Promise<Array<{ x: number; y: number; where: string }>> {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = box.width * 0.35;
  const dy = box.height * 0.3;
  return [
    { x: cx, y: cy, where: 'centre' },
    { x: cx, y: cy - dy, where: 'upper edge' },
    { x: cx, y: cy + dy, where: 'lower edge' },
    { x: cx - dx, y: cy, where: 'left side' },
    { x: cx + dx, y: cy, where: 'right side' },
  ];
}

/** The top of a visit's row on screen: if it moves while nothing above it changed, the page scrolled. */
async function rowTop(page: Page, visitId: string): Promise<number> {
  return (await page.locator(`[data-testid="visit-row"][data-visit-id="${visitId}"]`).first().boundingBox())!.y;
}

/** Long enough for the store to take the next press as a new one. */
const A_MOMENT = 900;

/** The store's gap: presses closer together than this are one press (store.ts, PRESS_GAP_MS). */
const PRESS_GAP_MS = 800;

/**
 * A real finger drag, as an iPhone sends it (touch events through the browser): the finger goes
 * down at (x, y), moves `dy` px (negative is up, which scrolls the view down) and holds still
 * before it lifts, so the view stops where the finger left it.
 */
async function touchDrag(page: Page, x: number, y: number, dy: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const steps = 8;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * i) / steps }] });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(80);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** How far the view is scrolled. */
async function viewTop(page: Page): Promise<number> {
  return tid(page, 'view').evaluate((el) => el.scrollTop);
}

/** Put visits in as CHECK IN would, without a press (the press guard is what the test is about, not this). */
async function checkedIn(page: Page, ids: string[]): Promise<void> {
  for (const id of ids) {
    await page.evaluate(async (visit) => {
      const world = window.__uplift!.world();
      await world.ports.brain.checkIn({ appointmentId: visit, by: window.__uplift!.getState().viewer, at: world.now() });
    }, id);
  }
  await expect.poll(() => arrived(page)).toEqual(expect.arrayContaining(ids));
}

/** A control's box, which must be wholly inside the view (not under the top row or the dock). */
async function shownBox(page: Page, target: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = (await target.boundingBox())!;
  const view = (await tid(page, 'view').boundingBox())!;
  expect(box.y >= view.y && box.y + box.height <= view.y + view.height, 'the control is on the screen, inside the view').toBe(true);
  return box;
}

/**
 * Hold a key down for `ms`, the way a keyboard repeats it: one keydown, then after 500 ms a
 * repeated keydown (event.repeat) every 33 ms, then the keyup.
 */
async function holdKey(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(500);
  for (let held = 500; held < ms; held += 33) {
    await page.keyboard.down(key);
    await page.waitForTimeout(33);
  }
  await page.keyboard.up(key);
}

test.describe('Today', () => {
  test('opens on the next visit, the newest arrival, what needs approval and connection problems', async ({ page }) => {
    await openDesk(page);
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'today');
    await expect(tid(page, 'next-visit')).toBeVisible();
    await expect(tid(page, 'next-visit')).toHaveAttribute('data-visit-id', /apt_/);
    await expect(tid(page, 'newest-intake')).toHaveCount(1);
    await expect(tid(page, 'open-review')).toContainText(/review/i);
    await expect(tid(page, 'notice').first()).toHaveAttribute('data-state', 'stale');
    await expect(tid(page, 'demo-mark').first()).toBeVisible();
  });

  test('the demo photo arrives on Today with its channel', async ({ page }) => {
    await openDesk(page);
    await deliverPhoto(page);
    await expect(tid(page, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID);
    await expect(tid(page, 'newest-intake')).toContainText(/photo/i);
  });

  test('CHECK IN, OPEN INBOX and REVIEW are reachable without scrolling', async ({ page }, info) => {
    await openDesk(page);
    await deliverPhoto(page);
    const checkIn = tid(page, 'check-in').first();
    await expect(checkIn).toBeVisible();
    await expect(checkIn).toHaveText(/^\s*CHECK IN\s*$/i);
    expect(await inWindow(checkIn), 'CHECK IN is in the first screen').toBe(true);
    if (isPhone(info.project.name)) {
      // On an iPhone the everyday navigation is always on screen; Inbox and Review are one tap away.
      expect(await inWindow(tid(page, 'nav-inbox').first())).toBe(true);
      expect(await inWindow(tid(page, 'nav-review').first())).toBe(true);
    } else {
      expect(await inWindow(tid(page, 'open-inbox').first()), 'OPEN INBOX is in the first screen').toBe(true);
      expect(await inWindow(tid(page, 'open-review').first()), 'REVIEW is in the first screen').toBe(true);
    }
  });

  test('buttons are single-line capitals at a readable size', async ({ page }) => {
    await openDesk(page);
    const report = await page.evaluate(() => {
      const root = document.querySelector('#uplift-root')!.shadowRoot!;
      return Array.from(root.querySelectorAll('button.btn'))
        .filter((b) => (b as HTMLElement).offsetParent !== null)
        .map((b) => {
          const style = getComputedStyle(b);
          const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
          const range = document.createRange();
          range.selectNodeContents(b);
          const lines = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
          return { text: (b.textContent || '').trim(), transform: style.textTransform, size: parseFloat(style.fontSize), lines, height: b.getBoundingClientRect().height, lineHeight };
        });
    });
    expect(report.length).toBeGreaterThan(0);
    for (const b of report) {
      expect(b.transform === 'uppercase' || b.text === b.text.toUpperCase(), `${b.text} is in capitals`).toBe(true);
      expect(b.size, `${b.text} is at least 13px`).toBeGreaterThanOrEqual(13);
      expect(b.lines, `${b.text} sits on one line`).toBeLessThanOrEqual(1);
    }
  });

  test('a check-in is recorded and Today moves on', async ({ page }) => {
    await openDesk(page);
    const visitId = await tid(page, 'next-visit').getAttribute('data-visit-id');
    await tid(page, 'check-in').first().click();
    await expect.poll(() => page.evaluate((id) => window.__uplift!.getState().visits.find((v) => v.id === id)?.status, visitId)).toBe('arrived');
    await expect(tid(page, 'live')).toContainText(/checked in/i);
  });
});

test.describe('One press, one action', () => {
  test('a double-click (or double tap) on CHECK IN checks in one client, not the next one too', async ({ page }, info) => {
    await openDesk(page);
    const first = await tid(page, 'next-visit').getAttribute('data-visit-id');
    await pressTwice(page, tid(tid(page, 'next-visit'), 'check-in'), isPhone(info.project.name));
    await expect.poll(() => statusOf(page, first)).toBe('arrived');
    await page.waitForTimeout(400);
    expect(await arrived(page)).toEqual([first]);
    // The second press landed on the next visit's CHECK IN, which is still there and still waiting.
    await expect(tid(page, 'next-visit')).not.toHaveAttribute('data-visit-id', first!);
    await expect(tid(tid(page, 'next-visit'), 'check-in')).toBeVisible();
  });

  test('Enter pressed twice on CHECK IN checks in one client; focus waits on the next CHECK IN', async ({ page }) => {
    await openDesk(page);
    const first = await tid(page, 'next-visit').getAttribute('data-visit-id');
    await tid(tid(page, 'next-visit'), 'check-in').focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await focusedHook(page)).testid).toBe('check-in');
    await page.waitForTimeout(120);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    expect(await arrived(page)).toEqual([first]);
    expect((await focusedHook(page)).testid).toBe('check-in');
  });

  test('Enter held down on CHECK IN for 2 s checks in exactly one client', async ({ page }) => {
    await openDesk(page);
    const first = await tid(page, 'next-visit').getAttribute('data-visit-id');
    await tid(tid(page, 'next-visit'), 'check-in').focus();
    await holdKey(page, 'Enter', 2000);
    await page.waitForTimeout(300);
    expect(await arrived(page)).toEqual([first]);
    await expect(tid(page, 'live')).toContainText(/checked in at/);
    await expect(tid(page, 'held-press')).toHaveCount(0);
  });

  test('Enter held down on a Calendar CHECK IN checks in one client: neither its NOT HERE YET nor the next row’s CHECK IN is pressed', async ({ page }) => {
    await openDesk(page);
    await goTo(page, 'calendar');
    await page.locator('[data-testid="visit-row"][data-visit-id="apt_1100_okafor"] [data-testid="check-in"]').focus();
    await holdKey(page, 'Enter', 2000);
    await page.waitForTimeout(300);
    expect(await arrived(page)).toEqual(['apt_1100_okafor']);
  });

  test('on the Calendar a quick click on another row’s CHECK IN goes through: two clients arriving together are both checked in', async ({ page }) => {
    await openDesk(page);
    await goTo(page, 'calendar');
    await page.locator('[data-testid="visit-row"][data-visit-id="apt_1100_okafor"] [data-testid="check-in"]').click();
    await expect.poll(() => statusOf(page, 'apt_1100_okafor')).toBe('arrived');
    await page.waitForTimeout(250);
    await page.locator('[data-testid="visit-row"][data-visit-id="apt_1230_vidal"] [data-testid="check-in"]').click();
    await expect.poll(() => arrived(page)).toEqual(['apt_1100_okafor', 'apt_1230_vidal']);
    await expect(tid(page, 'live')).toContainText('Tomás Vidal checked in');
  });

  test('on the Calendar a tap on another row’s CHECK IN 120 ms after the first goes through: two clients arriving together are both checked in', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    await openDesk(page);
    await goTo(page, 'calendar');
    const okafor = page.locator('[data-testid="visit-row"][data-visit-id="apt_1100_okafor"] [data-testid="check-in"]');
    const vidal = page.locator('[data-testid="visit-row"][data-visit-id="apt_1230_vidal"] [data-testid="check-in"]');
    await vidal.scrollIntoViewIfNeeded();
    const a = (await okafor.boundingBox())!;
    const b = (await vidal.boundingBox())!;
    await pressAt(page, a.x + a.width / 2, a.y + a.height / 2, phone);
    await page.waitForTimeout(120);
    await pressAt(page, b.x + b.width / 2, b.y + b.height / 2, phone);
    await expect.poll(() => arrived(page)).toEqual(['apt_1100_okafor', 'apt_1230_vidal']);
    await expect(tid(page, 'live')).toContainText('Tomás Vidal checked in');
    await expect(tid(page, 'held-press')).toHaveCount(0);
  });

  test('in Today’s Here list a second NOT HERE YET straight after the first is held, and the screen says so beside that visit', async ({ page }) => {
    await openDesk(page);
    await tid(tid(page, 'next-visit'), 'check-in').click();
    await page.waitForTimeout(A_MOMENT);
    await tid(tid(page, 'next-visit'), 'check-in').click();
    await expect.poll(() => arrived(page)).toEqual(['apt_1100_okafor', 'apt_1230_vidal']);
    await page.waitForTimeout(A_MOMENT);
    await page.locator('[data-testid="not-here-yet"][data-visit-id="apt_1100_okafor"]').click();
    await page.locator('[data-testid="not-here-yet"][data-visit-id="apt_1230_vidal"]').click();
    await expect.poll(() => arrived(page)).toEqual(['apt_1230_vidal']);
    const said = 'Tomás Vidal is still checked in. Presses this close together count as one. If Tomás Vidal is not here, press NOT HERE YET again.';
    const held = page.locator('[data-testid="visit-row"][data-visit-id="apt_1230_vidal"] [data-testid="held-press"]');
    await expect(held).toBeVisible();
    await expect(held).toHaveText(said);
    await expect(tid(page, 'live')).toHaveText(said);
    await page.waitForTimeout(A_MOMENT);
    await page.locator('[data-testid="not-here-yet"][data-visit-id="apt_1230_vidal"]').click();
    await expect.poll(() => arrived(page)).toEqual([]);
    await expect(tid(page, 'held-press')).toHaveCount(0);
  });

  test('a tapped NOT HERE YET never moves the page, even with Today scrolled to its end and the Here list one row shorter: the next row’s NOT HERE YET takes its place under the finger', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    await openDesk(page);
    await tid(tid(page, 'next-visit'), 'check-in').click();
    await page.waitForTimeout(A_MOMENT);
    await tid(tid(page, 'next-visit'), 'check-in').click();
    await expect.poll(() => arrived(page)).toEqual(['apt_1100_okafor', 'apt_1230_vidal']);
    await page.waitForTimeout(A_MOMENT);
    const view = tid(page, 'view');
    // Scrolled to its end, as a short screen is after reaching the Here list.
    await view.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const undo = page.locator('[data-testid="not-here-yet"][data-visit-id="apt_1100_okafor"]');
    await undo.scrollIntoViewIfNeeded();
    const scrolled = await view.evaluate((el) => el.scrollTop);
    const box = (await undo.boundingBox())!;
    await pressAt(page, box.x + box.width / 2, box.y + box.height / 2, phone);
    await expect.poll(() => arrived(page)).toEqual(['apt_1230_vidal']);
    expect(await view.evaluate((el) => el.scrollTop), 'the view kept its place').toBe(scrolled);
    const next = (await page.locator('[data-testid="not-here-yet"][data-visit-id="apt_1230_vidal"]').boundingBox())!;
    expect(Math.abs(next.y - box.y), 'Tomás Vidal’s NOT HERE YET is where the finger is').toBeLessThanOrEqual(4);
    // The room kept below goes as the page is scrolled back up.
    const room = () => page.evaluate(() => window.__uplift!.root.querySelector<HTMLElement>('.uos')!.style.getPropertyValue('--room-below'));
    await view.evaluate((el) => el.scrollTo(0, 0));
    await expect.poll(room, 'no room is left once the page is scrolled back up').toBe('');
    await view.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.waitForTimeout(100);
    expect(await room()).toBe('');
  });

  test('CHECK IN on Today, then the same client’s NOT HERE YET in the Here list: where nothing was drawn, or once the view is scrolled to it, it takes the check-in back; where CHECK IN was drawn it is held and said', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    await openDesk(page);
    const checkIn = tid(tid(page, 'next-visit'), 'check-in');
    await checkIn.scrollIntoViewIfNeeded();
    const box = (await checkIn.boundingBox())!;
    await pressAt(page, box.x + box.width / 2, box.y + box.height / 2, phone);
    await expect.poll(() => arrived(page)).toEqual(['apt_1100_okafor']);
    const undo = page.locator('[data-testid="not-here-yet"][data-visit-id="apt_1100_okafor"]');
    const view = tid(page, 'view');
    const top = await view.evaluate((el) => el.scrollTop);
    // On an iPhone on its side NOT HERE YET appears under the dock: the person drags the view up to it.
    const vb = (await view.boundingBox())!;
    const hidden = async () => {
      const b = (await undo.boundingBox())!;
      return b.y + b.height > vb.y + vb.height;
    };
    if (await hidden()) {
      if (phone) await touchDrag(page, vb.x + vb.width - 30, vb.y + vb.height - 20, -120);
      else {
        await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2);
        await page.mouse.wheel(0, 120);
      }
      await expect.poll(hidden).toBe(false);
    }
    const scrolled = (await view.evaluate((el) => el.scrollTop)) !== top;
    expect(scrolled, 'the view was scrolled to reach NOT HERE YET').toBe(info.project.name === 'iphone-landscape');
    const ub = (await undo.boundingBox())!;
    const second = { x: ub.x + ub.width / 2, y: ub.y + ub.height / 2 };
    const onCheckIn = !scrolled && second.x >= box.x && second.x <= box.x + box.width && second.y >= box.y && second.y <= box.y + box.height;
    // On the iPhone held upright the Here list grows where CHECK IN was; on the desk it appears in an empty part of Today.
    expect(onCheckIn, 'NOT HERE YET is where CHECK IN was drawn').toBe(info.project.name === 'iphone-portrait');
    if (!scrolled) await page.waitForTimeout(300);
    await pressAt(page, second.x, second.y, phone);
    await page.waitForTimeout(300);
    if (!onCheckIn) {
      expect(await arrived(page), 'a correction where nothing was drawn, or after scrolling, goes through').toEqual([]);
      await expect(tid(page, 'live')).toContainText('Rae Okafor is not checked in any more');
      await expect(tid(page, 'held-press')).toHaveCount(0);
    } else {
      // Pressed where CHECK IN was drawn: this may be the second tap of a double tap.
      expect(await arrived(page)).toEqual(['apt_1100_okafor']);
      const said = 'Rae Okafor is still checked in. Presses this close together count as one. If Rae Okafor is not here, press NOT HERE YET again.';
      await expect(page.locator('[data-testid="held-press"][data-visit-id="apt_1100_okafor"]')).toHaveText(said);
      await expect(tid(page, 'live')).toHaveText(said);
    }
  });

  test('a double press whose second press lands 26, 32 or 40 px to the side, or 20 px lower, is one press: on the Calendar and on Today’s CHECK IN', async ({ page }, info) => {
    test.setTimeout(120_000);
    const phone = isPhone(info.project.name);
    for (const [dx, dy] of [[26, 0], [32, 0], [40, 0], [0, 20]] as const) {
      for (const where of ['calendar', 'today'] as const) {
        const label = `${where}, second press ${dx ? `${dx} px to the side` : `${dy} px lower`}`;
        await openDesk(page);
        if (where === 'calendar') await goTo(page, 'calendar');
        const button =
          where === 'calendar' ? page.locator('[data-testid="visit-row"][data-visit-id="apt_1230_vidal"] [data-testid="check-in"]') : tid(tid(page, 'next-visit'), 'check-in');
        await button.scrollIntoViewIfNeeded();
        const box = (await button.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await pressAt(page, x, y, phone);
        await page.waitForTimeout(120);
        await pressAt(page, x + dx, y + dy, phone);
        await page.waitForTimeout(400);
        const intended = where === 'calendar' ? 'apt_1230_vidal' : 'apt_1100_okafor';
        expect(await arrived(page), `${label}: only the visit pressed is checked in`).toEqual([intended]);
        await expect(tid(page, 'shell'), label).toHaveAttribute('data-view', where);
        await expect(tid(page, 'live'), `${label}: nothing was taken back`).not.toContainText('not checked in any more');
        const held = tid(page, 'held-press');
        if ((await held.count()) > 0) await expect(tid(page, 'live'), `${label}: a held press is said`).toHaveText((await held.first().textContent())!);
        else await expect(tid(page, 'live'), label).toContainText(where === 'calendar' ? 'Tomás Vidal checked in' : 'Rae Okafor checked in');
      }
    }
  });

  test('Today, Ines Park already in: a second tap 20 px below the first, which Chrome moves onto Tomás Vidal’s CHECK IN, or 48 px above it, checks in Okafor only and leaves Park in', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    for (const dy of [20, -48]) {
      await openDesk(page);
      await goTo(page, 'calendar');
      await page.locator('[data-testid="visit-row"][data-visit-id="apt_1400_park"] [data-testid="check-in"]').click();
      await expect.poll(() => arrived(page)).toEqual(['apt_1400_park']);
      await goTo(page, 'today');
      await page.waitForTimeout(A_MOMENT);
      const button = tid(tid(page, 'next-visit'), 'check-in');
      await button.scrollIntoViewIfNeeded();
      const box = (await button.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await pressAt(page, x, y, phone);
      await page.waitForTimeout(120);
      await pressAt(page, x, y + dy, phone);
      await page.waitForTimeout(400);
      expect((await arrived(page)).sort(), `${dy} px: Okafor in, Park still in, Vidal not in`).toEqual(['apt_1100_okafor', 'apt_1400_park']);
      await expect(tid(page, 'live')).not.toContainText('Tomás Vidal checked in');
      await expect(tid(page, 'live')).not.toContainText('not checked in any more');
    }
  });

  test('a quick press aimed at another row, where the layout moved a different control, never reverses the first press: it does what was aimed at, or is held and said', async ({ page }, info) => {
    test.setTimeout(120_000);
    const phone = isPhone(info.project.name);
    const NHY = (id: string) => `[data-testid="not-here-yet"][data-visit-id="${id}"]`;
    const NEXT = '[data-testid="next-visit"] [data-testid="check-in"]';
    const cases: Array<{ name: string; pre: string[]; first: string; firstDoes: [string, string]; second: string; aimed: [string, string] }> = [
      { name: 'Okafor and Vidal in: Okafor’s NOT HERE YET, then where Vidal’s was', pre: ['apt_1100_okafor', 'apt_1230_vidal'], first: NHY('apt_1100_okafor'), firstDoes: ['apt_1100_okafor', 'expected'], second: NHY('apt_1230_vidal'), aimed: ['apt_1230_vidal', 'expected'] },
      { name: 'Okafor, Vidal and Park in: Vidal’s NOT HERE YET, then where Park’s was', pre: ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park'], first: NHY('apt_1230_vidal'), firstDoes: ['apt_1230_vidal', 'expected'], second: NHY('apt_1400_park'), aimed: ['apt_1400_park', 'expected'] },
      { name: 'Okafor and Vidal in: CHECK IN (Park), then where Vidal’s NOT HERE YET was', pre: ['apt_1100_okafor', 'apt_1230_vidal'], first: NEXT, firstDoes: ['apt_1400_park', 'arrived'], second: NHY('apt_1230_vidal'), aimed: ['apt_1230_vidal', 'expected'] },
      { name: 'Okafor and Vidal in: Okafor’s NOT HERE YET, then where CHECK IN (Park) was', pre: ['apt_1100_okafor', 'apt_1230_vidal'], first: NHY('apt_1100_okafor'), firstDoes: ['apt_1100_okafor', 'expected'], second: NEXT, aimed: ['apt_1400_park', 'arrived'] },
    ];
    let ran = 0;
    for (const c of cases) {
      await openDesk(page);
      for (const id of c.pre) {
        await page.evaluate((visit) => window.__uplift!.store().checkIn(visit), id);
        await page.waitForTimeout(A_MOMENT);
      }
      const first = page.locator(c.first).first();
      const second = page.locator(c.second).first();
      await first.scrollIntoViewIfNeeded();
      const fb = (await first.boundingBox())!;
      const sb = (await second.boundingBox())!;
      const height = page.viewportSize()!.height;
      // On an iPhone on its side the two are not on the screen together, so there is nothing to aim at.
      if (sb.y < 0 || sb.y + sb.height > height) {
        expect(info.project.name, `${c.name}: both on screen`).toBe('iphone-landscape');
        continue;
      }
      ran += 1;
      const before = await page.evaluate(() => Object.fromEntries(window.__uplift!.getState().visits.map((v) => [v.id, v.status])));
      // Which CHECK IN or NOT HERE YET each click reached, if any.
      await page.evaluate(() => {
        const w = window as unknown as { __reached: Array<string | null> };
        w.__reached = [];
        window.__uplift!.root.addEventListener(
          'click',
          (event) => w.__reached.push((event.target as Element).closest('[data-press-key]')?.getAttribute('data-press-key') ?? null),
          true,
        );
      });
      await pressAt(page, fb.x + fb.width / 2, fb.y + fb.height / 2, phone);
      await page.waitForTimeout(300);
      await pressAt(page, sb.x + sb.width / 2, sb.y + sb.height / 2, phone);
      await page.waitForTimeout(400);
      const reached = await page.evaluate(() => (window as unknown as { __reached: Array<string | null> }).__reached);
      const after = await page.evaluate(() => Object.fromEntries(window.__uplift!.getState().visits.map((v) => [v.id, v.status])));
      expect(after[c.firstDoes[0]], `${c.name}: the first press stands`).toBe(c.firstDoes[1]);
      const changed = Object.keys(after).filter((id) => after[id] !== before[id]);
      const held = tid(page, 'held-press');
      if (after[c.aimed[0]] === c.aimed[1]) {
        expect(changed.sort(), `${c.name}: the aimed press went through, nothing else changed`).toEqual([c.firstDoes[0], c.aimed[0]].sort());
      } else if (reached[1]) {
        // It reached a CHECK IN or NOT HERE YET the layout moved there: held, shown and said.
        expect(changed, `${c.name}: only the first press acted`).toEqual([c.firstDoes[0]]);
        await expect(held, `${c.name}: the second press is held and shown`).toHaveCount(1);
        await expect(tid(page, 'live'), `${c.name}: and said`).toHaveText((await held.textContent())!);
      } else {
        // The aimed control moved away and nothing that acts on a visit was there.
        expect(changed, `${c.name}: only the first press acted`).toEqual([c.firstDoes[0]]);
        await expect(held, c.name).toHaveCount(0);
      }
    }
    expect(ran, 'sequences aimed').toBeGreaterThanOrEqual(info.project.name === 'iphone-landscape' ? 0 : 4);
  });

  test('Calendar, nobody in: a double tap on Tomás Vidal’s CHECK IN checks in Vidal only, at every spot on the button, and the page does not scroll', async ({ page }, info) => {
    test.setTimeout(90_000);
    const phone = isPhone(info.project.name);
    await openDesk(page);
    await goTo(page, 'calendar');
    const spots = await spotsOn(page.locator('[data-testid="visit-row"][data-visit-id="apt_1230_vidal"] [data-testid="check-in"]'));
    for (const spot of spots) {
      await openDesk(page);
      await goTo(page, 'calendar');
      const button = page.locator('[data-testid="visit-row"][data-visit-id="apt_1230_vidal"] [data-testid="check-in"]');
      await button.scrollIntoViewIfNeeded();
      const top = await rowTop(page, 'apt_1230_vidal');
      await pressTwiceAt(page, spot.x, spot.y, phone);
      await page.waitForTimeout(400);
      expect(await arrived(page), `${spot.where}: only the visit pressed is checked in`).toEqual(['apt_1230_vidal']);
      expect(Math.abs((await rowTop(page, 'apt_1230_vidal')) - top), `${spot.where}: the page did not scroll`).toBeLessThanOrEqual(1);
      await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'calendar');
      await expect(tid(page, 'live')).toContainText('Tomás Vidal checked in');
    }
  });

  test('Today, Ines Park already in: a double tap on CHECK IN for Rae Okafor checks in Okafor and leaves Park checked in, at every spot on the button', async ({ page }, info) => {
    test.setTimeout(90_000);
    const phone = isPhone(info.project.name);
    await openDesk(page);
    await page.evaluate(() => window.__uplift!.store().checkIn('apt_1400_park'));
    await expect.poll(() => arrived(page)).toEqual(['apt_1400_park']);
    const spots = await spotsOn(tid(tid(page, 'next-visit'), 'check-in'));
    for (const spot of spots) {
      await openDesk(page);
      await page.evaluate(() => window.__uplift!.store().checkIn('apt_1400_park'));
      await expect.poll(() => arrived(page)).toEqual(['apt_1400_park']);
      await page.waitForTimeout(A_MOMENT);
      await expect(tid(page, 'next-visit')).toHaveAttribute('data-visit-id', 'apt_1100_okafor');
      await tid(tid(page, 'next-visit'), 'check-in').scrollIntoViewIfNeeded();
      await pressTwiceAt(page, spot.x, spot.y, phone);
      await page.waitForTimeout(400);
      expect((await arrived(page)).sort(), `${spot.where}: Okafor is in and Park is still in`).toEqual(['apt_1100_okafor', 'apt_1400_park']);
      await expect(tid(page, 'live'), `${spot.where}: nothing says Park was taken back`).not.toContainText('not checked in any more');
      const held = tid(page, 'held-press');
      if ((await held.count()) > 0) await expect(tid(page, 'live')).toHaveText((await held.first().textContent())!);
    }
  });

  test('Today, Tomás Vidal in and Rae Okafor next: a double tap on Vidal’s NOT HERE YET takes Vidal back and does not check in Okafor, at every spot on the button', async ({ page }, info) => {
    test.setTimeout(90_000);
    const phone = isPhone(info.project.name);
    await openDesk(page);
    await page.evaluate(() => window.__uplift!.store().checkIn('apt_1230_vidal'));
    await expect.poll(() => arrived(page)).toEqual(['apt_1230_vidal']);
    const spots = await spotsOn(page.locator('[data-testid="not-here-yet"][data-visit-id="apt_1230_vidal"]'));
    for (const spot of spots) {
      await openDesk(page);
      await page.evaluate(() => window.__uplift!.store().checkIn('apt_1230_vidal'));
      await expect.poll(() => arrived(page)).toEqual(['apt_1230_vidal']);
      await page.waitForTimeout(A_MOMENT);
      await expect(tid(page, 'next-visit')).toHaveAttribute('data-visit-id', 'apt_1100_okafor');
      await page.locator('[data-testid="not-here-yet"][data-visit-id="apt_1230_vidal"]').scrollIntoViewIfNeeded();
      await pressTwiceAt(page, spot.x, spot.y, phone);
      await page.waitForTimeout(400);
      expect(await arrived(page), `${spot.where}: Vidal is taken back and Okafor, who has not arrived, is not checked in`).toEqual([]);
      await expect(tid(page, 'live'), `${spot.where}: nothing says Okafor was checked in`).not.toContainText('Rae Okafor checked in');
      const held = tid(page, 'held-press');
      if ((await held.count()) > 0) await expect(tid(page, 'live')).toHaveText((await held.first().textContent())!);
    }
  });

  test('a double-click on the last CHECK IN on Today checks that visit in and stays on Today: OPEN CALENDAR, which takes its place, is not pressed', async ({ page }, info) => {
    await openDesk(page);
    for (const id of ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park']) {
      await page.evaluate((visit) => window.__uplift!.store().checkIn(visit), id);
      await page.waitForTimeout(A_MOMENT);
    }
    expect(await arrived(page)).toEqual(['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park']);
    await expect(tid(page, 'next-visit')).toHaveAttribute('data-visit-id', 'apt_1615_walkin');
    await pressTwice(page, tid(tid(page, 'next-visit'), 'check-in'), isPhone(info.project.name));
    await page.waitForTimeout(400);
    expect(await arrived(page)).toEqual(['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park', 'apt_1615_walkin']);
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'today');
    await expect(tid(page, 'next-visit')).toHaveAttribute('data-visit-id', '');
    // A moment later OPEN CALENDAR works as it should.
    await page.waitForTimeout(A_MOMENT);
    await tid(page, 'next-visit').getByRole('button', { name: /open calendar/i }).click();
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'calendar');
  });

  test('a double-click on the last CHECK IN on Today with the second click 26 px off checks that visit in and stays on Today', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    await openDesk(page);
    for (const id of ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park']) {
      await page.evaluate((visit) => window.__uplift!.store().checkIn(visit), id);
      await page.waitForTimeout(A_MOMENT);
    }
    const button = tid(tid(page, 'next-visit'), 'check-in');
    await button.scrollIntoViewIfNeeded();
    const box = (await button.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await pressAt(page, x, y, phone);
    await page.waitForTimeout(120);
    await pressAt(page, x + 26, y, phone);
    await page.waitForTimeout(400);
    expect(await arrived(page)).toEqual(['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park', 'apt_1615_walkin']);
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'today');
    expect(await page.evaluate(() => window.__uplift!.getState().itemId)).toBeNull();
    await page.waitForTimeout(A_MOMENT);
    await tid(page, 'open-calendar').click();
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'calendar');
  });

  test('Enter on Today’s CHECK IN, then Shift+Tab to that client’s NOT HERE YET and Enter straight away takes the check-in back: the person moved focus there', async ({ page }) => {
    await openDesk(page);
    await tid(tid(page, 'next-visit'), 'check-in').focus();
    const started = Date.now();
    await page.keyboard.press('Enter');
    await expect.poll(() => statusOf(page, 'apt_1100_okafor')).toBe('arrived');
    await page.keyboard.press('Shift+Tab');
    const focused = await page.evaluate(() => {
      let el: Element | null = document.activeElement;
      while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
      return `${el?.getAttribute('data-testid')}:${el?.getAttribute('data-visit-id')}`;
    });
    expect(focused, 'Shift+Tab from CHECK IN reaches the client’s NOT HERE YET').toBe('not-here-yet:apt_1100_okafor');
    await page.keyboard.press('Enter');
    expect(Date.now() - started, 'inside the gap').toBeLessThan(300);
    await expect.poll(() => arrived(page)).toEqual([]);
    await expect(tid(page, 'live')).toContainText('Rae Okafor is not checked in any more');
    await expect(tid(page, 'held-press')).toHaveCount(0);
  });

  test('NOT HERE YET takes a check-in back: the visit is waiting again, it is said, and focus goes to its CHECK IN', async ({ page }) => {
    await openDesk(page);
    const first = await tid(page, 'next-visit').getAttribute('data-visit-id');
    await tid(tid(page, 'next-visit'), 'check-in').click();
    await expect.poll(() => statusOf(page, first)).toBe('arrived');
    const undo = page.locator(`[data-testid="not-here-yet"][data-visit-id="${first}"]`);
    await expect(undo).toBeVisible();
    await expect(undo).toHaveText(/^\s*not here yet\s*$/i);
    await page.waitForTimeout(A_MOMENT);
    await undo.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => statusOf(page, first)).toBe('expected');
    await expect(tid(page, 'live')).toContainText(/not checked in any more/i);
    await expect(tid(page, 'live')).toContainText(/booking app was not changed/i);
    await expect(tid(page, 'next-visit')).toHaveAttribute('data-visit-id', first!);
    await expect(tid(page, 'not-here-yet')).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => {
          let el: Element | null = document.activeElement;
          while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
          return `${el?.getAttribute('data-testid')}:${el?.getAttribute('data-visit-id')}`;
        }),
      )
      .toBe(`check-in:${first}`);
    // Enter again straight away lands on that CHECK IN and is held back: still not checked in.
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    expect(await arrived(page)).toEqual([]);
  });

  test('NOT HERE YET after a double-click mistake puts the wrong client back and keeps the right one', async ({ page }) => {
    await openDesk(page);
    const first = await tid(page, 'next-visit').getAttribute('data-visit-id');
    await tid(tid(page, 'next-visit'), 'check-in').click();
    await page.waitForTimeout(A_MOMENT);
    const second = await tid(page, 'next-visit').getAttribute('data-visit-id');
    await tid(tid(page, 'next-visit'), 'check-in').click(); // checked in by mistake
    await expect.poll(() => arrived(page)).toEqual([first, second]);
    await page.waitForTimeout(A_MOMENT);
    await page.locator(`[data-testid="not-here-yet"][data-visit-id="${second}"]`).click();
    await expect.poll(() => arrived(page)).toEqual([first]);
    await expect(tid(page, 'next-visit')).toHaveAttribute('data-visit-id', second!);
    await expect(page.locator(`[data-testid="not-here-yet"][data-visit-id="${first}"]`)).toBeVisible();
  });

  test('on the Calendar a checked-in visit offers NOT HERE YET; a double-click on CHECK IN there still checks in once', async ({ page }, info) => {
    await openDesk(page);
    await goTo(page, 'calendar');
    const row = page.locator('[data-testid="visit-row"][data-visit-id="apt_1100_okafor"]');
    // CHECK IN turns into NOT HERE YET in the same place: the second press must not undo the first.
    await pressTwice(page, tid(row, 'check-in'), isPhone(info.project.name));
    await expect(row).toHaveAttribute('data-status', 'arrived');
    await page.waitForTimeout(400);
    await expect(row).toHaveAttribute('data-status', 'arrived');
    expect(await arrived(page)).toEqual(['apt_1100_okafor']);
    await expect(tid(row, 'check-in')).toHaveCount(0);
    await page.waitForTimeout(A_MOMENT);
    await tid(row, 'not-here-yet').click();
    await expect(row).toHaveAttribute('data-status', 'expected');
    await expect(tid(row, 'check-in')).toBeVisible();
    await expect(tid(row, 'not-here-yet')).toHaveCount(0);
    await expect(tid(page, 'live')).toContainText(/not checked in any more/i);
  });

  test('on the visit page CHECK IN gives way to NOT HERE YET in its place; a double-click checks in once, and NOT HERE YET takes it back', async ({ page }, info) => {
    await openDesk(page);
    await page.evaluate((id) => window.__uplift!.store().openItem(id), PHOTO_VISIT_ID);
    const item = tid(page, 'item');
    await expect(item).toHaveAttribute('data-item-id', PHOTO_VISIT_ID);
    await pressTwice(page, tid(item, 'check-in'), isPhone(info.project.name));
    await expect.poll(() => statusOf(page, PHOTO_VISIT_ID)).toBe('arrived');
    await page.waitForTimeout(400);
    // The second press is held back, wherever it landed: still checked in, once.
    expect(await arrived(page)).toEqual([PHOTO_VISIT_ID]);
    await expect(tid(item, 'check-in')).toHaveCount(0);
    const undo = page.locator(`[data-testid="item"] [data-testid="not-here-yet"][data-visit-id="${PHOTO_VISIT_ID}"]`);
    await expect(undo).toBeVisible();
    await expect(undo).toHaveText(/^\s*not here yet\s*$/i);
    const report = await undo.evaluate((b) => {
      const style = getComputedStyle(b);
      const range = document.createRange();
      range.selectNodeContents(b);
      const lines = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
      return { transform: style.textTransform, size: parseFloat(style.fontSize), lines, clipped: b.scrollWidth > b.clientWidth + 1 };
    });
    expect(report).toEqual({ transform: 'uppercase', size: report.size, lines: 1, clipped: false });
    expect(report.size).toBeGreaterThanOrEqual(13);
    await page.waitForTimeout(A_MOMENT);
    await undo.click();
    await expect.poll(() => statusOf(page, PHOTO_VISIT_ID)).toBe('expected');
    await expect(tid(item, 'not-here-yet')).toHaveCount(0);
    await expect(tid(item, 'check-in')).toBeVisible();
    await expect(tid(page, 'live')).toContainText(/not checked in any more/i);
    const source = await page.evaluate(async (id) => {
      const r = await window.__uplift!.world().ports.brain.query({ role: 'staff', purpose: 'workspace' });
      return r.records.filter((rec) => rec.kind === 'decision' && rec.links.includes(id)).map((rec) => rec.provenance.sourceLabel);
    }, PHOTO_VISIT_ID);
    expect(source).toEqual(['Visit page in UPLIFT OS']);
  });

  test('NOT HERE YET is a single-line capital verb at a readable size, on Today and the Calendar', async ({ page }) => {
    await openDesk(page);
    await tid(tid(page, 'next-visit'), 'check-in').click();
    await expect(tid(page, 'not-here-yet')).toHaveCount(1);
    for (const view of ['today', 'calendar'] as const) {
      if (view === 'calendar') await goTo(page, 'calendar');
      const report = await tid(page, 'not-here-yet').first().evaluate((b) => {
        const style = getComputedStyle(b);
        const range = document.createRange();
        range.selectNodeContents(b);
        const lines = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
        return { transform: style.textTransform, size: parseFloat(style.fontSize), lines, clipped: b.scrollWidth > b.clientWidth + 1 };
      });
      expect(report.transform, view).toBe('uppercase');
      expect(report.size, view).toBeGreaterThanOrEqual(13);
      expect(report.lines, view).toBe(1);
      expect(report.clipped, view).toBe(false);
    }
  });

  test('a double-click on GET ANSWER with a question typed asks it once, with no extra brief', async ({ page }, info) => {
    await openDesk(page);
    await tid(page, 'composer').fill('Who is next?');
    await pressTwice(page, tid(page, 'composer-send'), isPhone(info.project.name));
    await expect(tid(page, 'ai-turn')).toHaveCount(1);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__uplift!.getState().turns.map((t) => t.ask))).toEqual(['Who is next?']);
  });

  test('Enter pressed twice in the composer asks once', async ({ page }) => {
    await openDesk(page);
    await tid(page, 'composer').fill('Who is next?');
    await tid(page, 'composer').press('Enter');
    await page.waitForTimeout(120);
    await tid(page, 'composer').press('Enter');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__uplift!.getState().turns.map((t) => t.ask))).toEqual(['Who is next?']);
  });

  test('Enter held down in the composer asks once: one turn, no brief after it', async ({ page }) => {
    await openDesk(page);
    await tid(page, 'composer').fill('Who is next?');
    await tid(page, 'composer').focus();
    await holdKey(page, 'Enter', 2000);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__uplift!.getState().turns.map((t) => t.ask))).toEqual(['Who is next?']);
    await expect(tid(page, 'ai-turn')).toHaveCount(1);
  });

  test('Space held down in the composer types spaces: only a held Enter is held back there', async ({ page }) => {
    await openDesk(page);
    const composer = tid(page, 'composer');
    await composer.click();
    await page.keyboard.type('Who is');
    await holdKey(page, ' ', 1000);
    await page.keyboard.type('next');
    const value = await composer.inputValue();
    expect(value).toMatch(/^Who is {2,}next$/);
    expect(await page.evaluate(() => window.__uplift!.getState().turns.length), 'nothing was asked').toBe(0);
  });

  test('a question sent while UPLIFT AI is still answering is held: the dock says so, aloud and on screen, until the answer is in', async ({ page }) => {
    await openDesk(page, 'aiDelay=1500');
    await tid(page, 'composer').fill('Who is next?');
    await tid(page, 'composer').press('Enter');
    await expect(tid(page, 'ai-turn').first()).toHaveAttribute('data-status', 'thinking');
    await page.waitForTimeout(A_MOMENT);
    await tid(page, 'composer').fill('Is Ines in today?');
    await tid(page, 'composer').press('Enter');
    const said = 'UPLIFT AI is still answering. Your question is kept in the box. Send it when the answer is in.';
    await expect(tid(page, 'dock-notice')).toBeVisible();
    await expect(tid(page, 'dock-notice')).toHaveText(said);
    await expect(tid(page, 'live')).toHaveText(said);
    await expect(tid(page, 'composer')).toHaveValue('Is Ines in today?');
    await expect(tid(page, 'ai-turn')).toHaveCount(1);
    await expect(tid(page, 'ai-turn').first()).toHaveAttribute('data-status', 'answered', { timeout: 5000 });
    await expect(tid(page, 'dock-notice')).toHaveCount(0);
    // Now it goes. A question held again is cleared by typing as well.
    await page.waitForTimeout(A_MOMENT);
    await tid(page, 'composer').press('Enter');
    await expect(tid(page, 'ai-turn')).toHaveCount(2);
    await page.waitForTimeout(A_MOMENT);
    await tid(page, 'composer').fill('And after that?');
    await tid(page, 'composer').press('Enter');
    await expect(tid(page, 'dock-notice')).toBeVisible();
    await tid(page, 'composer').pressSequentially('!');
    await expect(tid(page, 'dock-notice')).toHaveCount(0);
  });

  test('a double-click on GET ANSWER on the open photo gives one brief and one draft', async ({ page }, info) => {
    await openDesk(page, 'aiDelay=300');
    await deliverPhoto(page);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await expect(tid(page, 'item')).toHaveAttribute('data-item-id', PHOTO_EVENT_ID);
    await pressTwice(page, tid(page, 'composer-send'), isPhone(info.project.name));
    await expect(tid(page, 'ai-turn')).toHaveCount(1);
    await expect(tid(page, 'ai-turn').first()).toHaveAttribute('data-status', 'answered');
    await page.waitForTimeout(400);
    await expect(tid(page, 'ai-turn')).toHaveCount(1);
    await expect(tid(page, 'queue-draft')).toHaveCount(1);
  });

  test('the same draft queued from two answers is one proposal in Review; the second answer points to it', async ({ page }) => {
    await openDesk(page);
    await deliverPhoto(page);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await tid(page, 'ask-brief').first().click();
    await expect(tid(page, 'ai-turn').first()).toHaveAttribute('data-status', 'answered');
    await page.waitForTimeout(A_MOMENT);
    await tid(page, 'composer-send').click(); // empty box: another brief of the same photo
    const turns = tid(page, 'ai-turn');
    await expect(turns).toHaveCount(2);
    await expect(turns.nth(1)).toHaveAttribute('data-status', 'answered');
    await tid(turns.nth(0), 'queue-draft').click();
    await expect(tid(turns.nth(0), 'draft')).toHaveAttribute('data-draft-status', 'queued');
    await tid(turns.nth(1), 'queue-draft').click();
    await expect(tid(turns.nth(1), 'draft')).toHaveAttribute('data-draft-status', 'queued');
    await expect(tid(turns.nth(1), 'draft')).toContainText(/already in Review/i);
    await expect(tid(page, 'live')).toContainText(/already in Review/i);
    const fromPhoto = await page.evaluate((id) => window.__uplift!.getState().proposals.filter((p) => p.sourceEventId === id).length, PHOTO_EVENT_ID);
    expect(fromPhoto).toBe(1);
  });

  test('a typed question is answered with the brief and says plainly that the question was not answered', async ({ page }) => {
    await openDesk(page, 'role=owner');
    await tid(page, 'composer').fill('How much did we take in deposits this week?');
    await tid(page, 'composer-send').click();
    const turn = tid(page, 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered');
    await expect(tid(turn, 'ai-missing')).toContainText(/does not answer typed questions/i);
    await expect(tid(turn, 'ai-missing')).not.toContainText(/nothing needed is missing/i);
    await expect(tid(turn, 'provider')).toContainText(/Scripted provider/);
    await expect(tid(turn, 'provider')).not.toContainText(/demo\s+demo/i);
  });
});

test.describe('One press, one action, in a scrolled view', () => {
  const NEXT = '[data-testid="next-visit"] [data-testid="check-in"]';
  const NHY = (id: string) => `[data-testid="not-here-yet"][data-visit-id="${id}"]`;

  /**
   * The person scrolls Today themselves: a finger dragged up on the iPhone (`drag` px, of which the
   * browser keeps about 15 before it scrolls), the mouse wheel on the desk (`wheel` px), or a key
   * that scrolls (`key`, pressed on whatever has focus).
   */
  async function personScrolls(page: Page, phone: boolean, by: { drag: number; wheel: number; key?: string }): Promise<void> {
    const view = (await tid(page, 'view').boundingBox())!;
    const before = await viewTop(page);
    if (phone) await touchDrag(page, view.x + view.width - 30, view.y + view.height - 30, -by.drag);
    else if (by.key) await page.keyboard.press(by.key);
    else {
      await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2);
      await page.mouse.wheel(0, by.wheel);
    }
    await expect.poll(() => viewTop(page), 'the view scrolled').toBeGreaterThan(before + 10);
  }

  /** Wait until the view has stopped moving. */
  async function settledTop(page: Page): Promise<number> {
    let last = await viewTop(page);
    for (;;) {
      await page.waitForTimeout(150);
      const now = await viewTop(page);
      if (Math.abs(now - last) < 0.5) return now;
      last = now;
    }
  }

  test('Today scrolled by the person (a finger drag to about 250 on the iPhone held upright): a double press on the next CHECK IN checks in one client, and the second press is held and said', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const portrait = info.project.name === 'iphone-portrait';
    await openDesk(page);
    // Upright, a 260 px drag scrolls Today 245 px, or nearer 260 when a busy browser skips the
    // touch slop. Either way the next CHECK IN stays wholly in the view: from 270 it is under the top row.
    await personScrolls(page, phone, { drag: portrait ? 260 : 75, wheel: 40 });
    const top = await settledTop(page);
    if (portrait) expect(top, 'the finger scrolled the view to about 250').toBeGreaterThan(220);
    if (portrait) expect(top).toBeLessThan(300);
    const box = await shownBox(page, page.locator(NEXT));
    await pressTwiceAt(page, box.x + box.width / 2, box.y + box.height / 2, phone);
    await page.waitForTimeout(400);
    expect(await arrived(page), 'Rae Okafor only').toEqual(['apt_1100_okafor']);
    expect(Math.abs((await viewTop(page)) - top), 'the view did not move by itself').toBeLessThanOrEqual(1);
    await expect(tid(page, 'live')).not.toContainText('Tomás Vidal checked in');
    const held = tid(page, 'held-press');
    await expect(held, 'the second press is held and shown').toHaveCount(1);
    await expect(tid(page, 'live'), 'and said').toHaveText((await held.textContent())!);
  });

  test('Okafor and Vidal in, Today scrolled by the person (to about 260 on the iPhone held upright): a double press on either one’s NOT HERE YET takes that client back and reverses nothing', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const portrait = info.project.name === 'iphone-portrait';
    for (const [pressed, stays] of [['apt_1100_okafor', 'apt_1230_vidal'], ['apt_1230_vidal', 'apt_1100_okafor']] as const) {
      await openDesk(page);
      await checkedIn(page, ['apt_1100_okafor', 'apt_1230_vidal']);
      await personScrolls(page, phone, { drag: portrait ? 275 : 215, wheel: 60 });
      const top = await settledTop(page);
      if (portrait) expect(top, `${pressed}: the finger scrolled the view to about 260`).toBeGreaterThan(220);
      const box = await shownBox(page, page.locator(NHY(pressed)));
      await pressTwiceAt(page, box.x + box.width / 2, box.y + box.height / 2, phone);
      await page.waitForTimeout(400);
      expect(await arrived(page), `${pressed} is taken back, ${stays} stays in, nothing is reversed`).toEqual([stays]);
      expect(Math.abs((await viewTop(page)) - top), 'the view did not move by itself').toBeLessThanOrEqual(1);
      await expect(tid(page, 'live')).not.toContainText('checked in at');
      const held = tid(page, 'held-press');
      if ((await held.count()) > 0) await expect(tid(page, 'live'), 'a held press is said').toHaveText((await held.first().textContent())!);
    }
  });

  test('Okafor, Vidal and Park in, Today scrolled (to 200 on the iPhone held upright): Vidal’s NOT HERE YET, then 300 ms later a press where Park’s was drawn, never reverses the first; where it reaches a CHECK IN or NOT HERE YET it is held and said', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const portrait = info.project.name === 'iphone-portrait';
    await openDesk(page);
    await checkedIn(page, ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park']);
    const at = portrait || info.project.name === 'iphone-landscape' ? 200 : 40;
    await tid(page, 'view').evaluate((el, to) => (el.scrollTop = to), at);
    await page.waitForTimeout(200);
    expect(await viewTop(page)).toBe(at);
    const first = await shownBox(page, page.locator(NHY('apt_1230_vidal')));
    const second = await shownBox(page, page.locator(NHY('apt_1400_park')));
    await page.evaluate(() => {
      const w = window as unknown as { __reached: Array<string | null> };
      w.__reached = [];
      window.__uplift!.root.addEventListener('click', (event) => w.__reached.push((event.target as Element).closest('[data-press-key]')?.getAttribute('data-press-key') ?? null), true);
    });
    await pressAt(page, first.x + first.width / 2, first.y + first.height / 2, phone);
    await page.waitForTimeout(300);
    await pressAt(page, second.x + second.width / 2, second.y + second.height / 2, phone);
    await page.waitForTimeout(400);
    const reached = await page.evaluate(() => (window as unknown as { __reached: Array<string | null> }).__reached);
    expect(await statusOf(page, 'apt_1230_vidal'), 'Vidal’s take-back stands').toBe('expected');
    await expect(tid(page, 'live')).not.toContainText('Tomás Vidal checked in');
    expect(await viewTop(page), 'the view did not move by itself').toBe(at);
    const held = tid(page, 'held-press');
    if ((await statusOf(page, 'apt_1400_park')) === 'arrived' && reached[1]) {
      await expect(held, 'held and shown').toHaveCount(1);
      await expect(tid(page, 'live'), 'and said').toHaveText((await held.textContent())!);
    }
    if (portrait) {
      // Upright, Vidal's own CHECK IN moves under the second tap.
      expect(reached[1]).toBe('today-next:check-in:apt_1230_vidal');
      expect((await arrived(page)).sort()).toEqual(['apt_1100_okafor', 'apt_1400_park']);
      await expect(held).toHaveCount(1);
    }
  });

  test('the person scrolls between two presses (a finger drag, the mouse wheel, PageDown): the second press is on what they see now and goes through — Tomás Vidal’s CHECK IN, where it is now', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const portrait = info.project.name === 'iphone-portrait';
    for (const key of phone ? [undefined] : [undefined, 'PageDown']) {
      const how = phone ? 'a finger drag' : key ?? 'the mouse wheel';
      await openDesk(page);
      const okafor = await shownBox(page, page.locator(NEXT));
      const spot = { x: okafor.x + okafor.width / 2, y: okafor.y + okafor.height / 2 };
      const started = Date.now();
      await pressAt(page, spot.x, spot.y, phone);
      await page.waitForTimeout(100);
      // Upright, Vidal's CHECK IN is lower down by now, under the grown Here list: the person drags it up to where they tapped.
      const vidal = (await page.locator(NEXT).boundingBox())!;
      const rise = vidal.y + vidal.height / 2 - spot.y;
      if (portrait) expect(rise, 'the layout moved the next CHECK IN down').toBeGreaterThan(20);
      await personScrolls(page, phone, { drag: portrait ? rise + 15 : 60, wheel: 50, ...(key ? { key } : {}) });
      const now = await shownBox(page, page.locator(NEXT));
      await pressAt(page, now.x + now.width / 2, now.y + now.height / 2, phone);
      const took = Date.now() - started;
      await page.waitForTimeout(400);
      expect(took, `${how}: the second press came inside the gap after the first`).toBeLessThan(PRESS_GAP_MS);
      expect(await arrived(page), `${how}: two clients arriving together, both in`).toEqual(['apt_1100_okafor', 'apt_1230_vidal']);
      await expect(tid(page, 'live')).toContainText('Tomás Vidal checked in');
      await expect(tid(page, 'held-press')).toHaveCount(0);
    }
  });

  test('scrolled for the person without their own input (a screen reader moving to a control, find in page): the next press is on what the view shows now — Rae Okafor’s NOT HERE YET, 300 ms after Tomás Vidal’s CHECK IN, takes her back', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    await openDesk(page);
    await tid(tid(page, 'next-visit'), 'check-in').click();
    await expect.poll(() => arrived(page)).toEqual(['apt_1100_okafor']);
    await page.waitForTimeout(A_MOMENT);
    const vidal = await shownBox(page, page.locator(NEXT));
    await expect(page.locator(NEXT)).toHaveAttribute('data-visit-id', 'apt_1230_vidal');
    const started = Date.now();
    await pressAt(page, vidal.x + vidal.width / 2, vidal.y + vidal.height / 2, phone);
    await page.waitForTimeout(300);
    // No wheel, finger or key reaches the workspace: the view is scrolled for the person, 90 px down
    // (on an iPhone on its side, that brings Rae Okafor's NOT HERE YET up from under the dock).
    const top = await viewTop(page);
    await tid(page, 'view').evaluate((el) => (el.scrollTop += 90));
    await expect.poll(() => viewTop(page), 'the view was scrolled').toBeGreaterThan(top + 60);
    const undo = await shownBox(page, page.locator(NHY('apt_1100_okafor')));
    await page.evaluate(() => {
      const w = window as unknown as { __reached: Array<string | null> };
      w.__reached = [];
      window.__uplift!.root.addEventListener('click', (event) => w.__reached.push((event.target as Element).closest('[data-press-key]')?.getAttribute('data-press-key') ?? null), true);
    });
    await pressAt(page, undo.x + undo.width / 2, undo.y + undo.height / 2, phone);
    const took = Date.now() - started;
    await page.waitForTimeout(400);
    expect(took, 'the second press came inside the gap after the first').toBeLessThan(PRESS_GAP_MS);
    expect(await page.evaluate(() => (window as unknown as { __reached: Array<string | null> }).__reached)).toEqual(['today-here:not-here:apt_1100_okafor']);
    expect(await arrived(page), 'Rae Okafor is taken back; Tomás Vidal stays in').toEqual(['apt_1230_vidal']);
    await expect(tid(page, 'live')).toContainText('Rae Okafor is not checked in any more');
    await expect(tid(page, 'held-press')).toHaveCount(0);
  });

  test('the last CHECK IN on a scrolled Today: a double press checks it in, the view stays where it was, and the second press opens nothing', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const portrait = info.project.name === 'iphone-portrait';
    const tops = portrait ? [240, 300] : phone ? [60, 120] : [20, 40];
    for (const top of tops) {
      await openDesk(page);
      // Three clients in by a press each, as at the desk.
      for (let i = 0; i < 3; i += 1) {
        await tid(tid(page, 'next-visit'), 'check-in').click();
        await page.waitForTimeout(A_MOMENT);
      }
      expect(await arrived(page)).toHaveLength(3);
      await tid(page, 'view').evaluate((el, to) => (el.scrollTop = to), top);
      await page.waitForTimeout(200);
      expect(await viewTop(page)).toBe(top);
      const box = await shownBox(page, page.locator(NEXT));
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await pressAt(page, x, y, phone);
      await page.waitForTimeout(120);
      expect(Math.abs((await viewTop(page)) - top), `at ${top}: the view stays where it was after the first press`).toBeLessThanOrEqual(1);
      // Upright, the second press lands where the first did; on its side and on the desk, 26 px to the side.
      await pressAt(page, portrait ? x : x + 26, y, phone);
      await page.waitForTimeout(400);
      expect(await arrived(page), `at ${top}: all four are in`).toHaveLength(4);
      await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'today');
      expect(await page.evaluate(() => window.__uplift!.getState().itemId), `at ${top}: no visit page opened`).toBeNull();
      expect(Math.abs((await viewTop(page)) - top), `at ${top}: the view stays where it was`).toBeLessThanOrEqual(1);
      await expect(tid(page, 'live')).not.toContainText('not checked in any more');
    }
  });

  test('a second press 54 or 60 px below Today’s CHECK IN, where nothing was drawn, checks in one client: another client’s CHECK IN the layout moved there is held and said', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    for (const dy of [54, 60]) {
      await openDesk(page);
      const box = await shownBox(page, page.locator(NEXT));
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      // Which CHECK IN or NOT HERE YET each click reached, if any.
      await page.evaluate(() => {
        const w = window as unknown as { __reached: Array<string | null> };
        w.__reached = [];
        window.__uplift!.root.addEventListener('click', (event) => w.__reached.push((event.target as Element).closest('[data-press-key]')?.getAttribute('data-press-key') ?? null), true);
      });
      await pressAt(page, x, y, phone);
      await page.waitForTimeout(120);
      await pressAt(page, x, y + dy, phone);
      await page.waitForTimeout(400);
      const reached = await page.evaluate(() => (window as unknown as { __reached: Array<string | null> }).__reached);
      expect(await arrived(page), `${dy} px lower: Rae Okafor only`).toEqual(['apt_1100_okafor']);
      await expect(tid(page, 'live')).not.toContainText('Tomás Vidal checked in');
      // On the iPhone held upright the Here list grows and moves Tomás Vidal's CHECK IN down under the second tap.
      if (info.project.name === 'iphone-portrait') expect(reached[1], `${dy} px lower reaches Vidal’s CHECK IN`).toBe('today-next:check-in:apt_1230_vidal');
      const held = tid(page, 'held-press');
      if (reached[1]) {
        await expect(held, `${dy} px lower: held and shown`).toHaveCount(1);
        await expect(tid(page, 'live'), 'and said').toHaveText((await held.textContent())!);
      }
    }
  });

  test('on the Calendar, a second tap that slides 54 or 60 px off Tomás Vidal’s CHECK IN, onto the edge of the next row’s CHECK IN or just beside it, checks in one client; the other is held and said', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const VIDAL = '[data-testid="visit-row"][data-visit-id="apt_1230_vidal"] [data-testid="check-in"]';
    let reachedOther = 0;
    for (const dy of [54, 60, -54, -60]) {
      await openDesk(page);
      await goTo(page, 'calendar');
      const box = await shownBox(page, page.locator(VIDAL));
      const view = (await tid(page, 'view').boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      expect(y + dy > view.y && y + dy < view.y + view.height, `${dy} px away is inside the view`).toBe(true);
      await page.evaluate(() => {
        const w = window as unknown as { __reached: Array<string | null> };
        w.__reached = [];
        window.__uplift!.root.addEventListener('click', (event) => w.__reached.push((event.target as Element).closest('[data-press-key]')?.getAttribute('data-press-key') ?? null), true);
      });
      await pressAt(page, x, y, phone);
      await page.waitForTimeout(120);
      await pressAt(page, x, y + dy, phone);
      await page.waitForTimeout(400);
      const reached = await page.evaluate(() => (window as unknown as { __reached: Array<string | null> }).__reached);
      expect(reached[0], 'the first tap is on Tomás Vidal’s CHECK IN').toBe('calendar:check-in:apt_1230_vidal');
      expect(await arrived(page), `${dy} px away: Tomás Vidal only`).toEqual(['apt_1230_vidal']);
      const other = reached[1] && /^calendar:(check-in|not-here):/.test(reached[1]) && !reached[1].endsWith('apt_1230_vidal') ? reached[1] : null;
      if (other) {
        reachedOther += 1;
        const held = tid(page, 'held-press');
        await expect(held, `${dy} px away, on ${other}: held and shown`).toHaveCount(1);
        await expect(held).toContainText('was not checked in. Presses this close together count as one.');
        await expect(tid(page, 'live'), 'and said').toHaveText((await held.textContent())!);
      }
    }
    // On an iPhone on its side the rows are 82 px apart, so the slid tap reaches the next row's CHECK IN.
    if (info.project.name === 'iphone-landscape') expect(reachedOther, 'some slid taps reached another row’s CHECK IN').toBeGreaterThan(0);
  });
});

test.describe('One press, one action, when nothing moved between the presses', () => {
  const NEXT = '[data-testid="next-visit"] [data-testid="check-in"]';
  const NHY = (id: string) => `[data-testid="not-here-yet"][data-visit-id="${id}"]`;
  const CAL = (id: string) => `[data-testid="visit-row"][data-visit-id="${id}"] [data-testid="check-in"]`;

  /** Which control each click reached, by press key (null for none). */
  async function watchClicks(page: Page): Promise<void> {
    await page.evaluate(() => {
      const w = window as unknown as { __reached: Array<string | null> };
      w.__reached = [];
      window.__uplift!.root.addEventListener('click', (event) => w.__reached.push((event.target as Element).closest('[data-press-key]')?.getAttribute('data-press-key') ?? null), true);
    });
  }

  async function reached(page: Page): Promise<Array<string | null>> {
    return page.evaluate(() => (window as unknown as { __reached: Array<string | null> }).__reached);
  }

  /**
   * A double press at one spot with the person's input between the two presses that moves nothing.
   * On the desk: a click, a sideways wheel and a wheel up at the top, a click. On an iPhone: a tap,
   * then a second tap whose finger slides 12 px down before it lifts (Chrome still clicks it, and
   * sends no pointercancel: cancelprobe in the review notes). The view must not have moved.
   */
  async function pressTwiceStill(page: Page, x: number, y: number, phone: boolean): Promise<void> {
    const before = await viewTop(page);
    const cdp = phone ? await page.context().newCDPSession(page) : null;
    if (phone) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await page.waitForTimeout(60);
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 12 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    } else {
      await page.mouse.wheel(6, 0);
      await page.mouse.wheel(0, -40);
      await page.waitForTimeout(60);
      expect(await viewTop(page), 'the wheels moved nothing').toBe(before);
      await page.mouse.click(x, y);
    }
    await page.waitForTimeout(400);
    expect(await viewTop(page), 'the view did not move').toBe(before);
  }

  test('a wheel that moves nothing, or a second tap that slides 12 px, between the two presses of a double press: one action on Today’s next CHECK IN, the Here list’s NOT HERE YET and a Calendar CHECK IN, and the second press is held', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const how = phone ? 'a second tap that slides 12 px' : 'a sideways wheel and a wheel up at the top';

    // Today's next CHECK IN: Tomás Vidal's takes Rae Okafor's place under the second press.
    await openDesk(page);
    await watchClicks(page);
    const next = await shownBox(page, page.locator(NEXT));
    await pressTwiceStill(page, next.x + next.width / 2, next.y + next.height / 2, phone);
    expect(await reached(page), `${how}: Chrome clicked twice`).toHaveLength(2);
    expect(await arrived(page), `${how}: Rae Okafor only`).toEqual(['apt_1100_okafor']);
    const held = tid(page, 'held-press');
    await expect(held, `${how}: the second press is held and shown`).toHaveCount(1);
    await expect(tid(page, 'live'), 'and said').toHaveText((await held.textContent())!);
    // Where the layout put Tomás Vidal's CHECK IN or Rae Okafor's NOT HERE YET under it.
    await expect(held).toHaveText(/^(Tomás Vidal was not checked in|Rae Okafor is still checked in)\./);

    // The Here list, Okafor and Vidal in: Okafor's NOT HERE YET, then the same spot.
    await openDesk(page);
    await checkedIn(page, ['apt_1100_okafor', 'apt_1230_vidal']);
    const undo = page.locator(NHY('apt_1100_okafor'));
    await undo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await watchClicks(page);
    const spot = await shownBox(page, undo);
    await pressTwiceStill(page, spot.x + spot.width / 2, spot.y + spot.height / 2, phone);
    const clicks = await reached(page);
    expect(clicks, `${how}: Chrome clicked twice`).toHaveLength(2);
    expect(await arrived(page), `${how}: Okafor is taken back and Vidal stays in`).toEqual(['apt_1230_vidal']);
    await expect(tid(page, 'live')).not.toContainText('Tomás Vidal is not checked in');
    if (clicks[1] === 'today-here:not-here:apt_1230_vidal') {
      await expect(held, `${how}: Vidal's NOT HERE YET, moved under the second press, is held and shown`).toHaveCount(1);
      await expect(tid(page, 'live'), 'and said').toHaveText((await held.textContent())!);
    }
    if (!phone || info.project.name === 'iphone-portrait') expect(clicks[1], 'Vidal’s NOT HERE YET moved under the second press').toBe('today-here:not-here:apt_1230_vidal');

    // The Calendar: Vidal's CHECK IN, then the same spot, where his NOT HERE YET took its place.
    await openDesk(page);
    await goTo(page, 'calendar');
    const cal = page.locator(CAL('apt_1230_vidal'));
    await cal.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await watchClicks(page);
    const row = await shownBox(page, cal);
    await pressTwiceStill(page, row.x + row.width / 2, row.y + row.height / 2, phone);
    expect(await reached(page), `${how}: the second press reached his NOT HERE YET`).toEqual(['calendar:check-in:apt_1230_vidal', 'calendar:not-here:apt_1230_vidal']);
    expect(await arrived(page), `${how}: Vidal is checked in, and not taken back`).toEqual(['apt_1230_vidal']);
    await expect(tid(page, 'live')).toContainText('Tomás Vidal checked in');
    await expect(tid(page, 'held-press'), 'the same press, held without a word').toHaveCount(0);
  });

  test('the Calendar scrolled to its end, and a wheel of 30 between the two presses of a double press on the last row’s CHECK IN: the view stays at its end and the walk-in is checked in once', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    // At 1440×900 the day fits without scrolling; 200 px shorter, the Calendar scrolls.
    if (!phone) await page.setViewportSize({ width: 1440, height: 700 });
    await openDesk(page);
    await goTo(page, 'calendar');
    await expect(page.locator(CAL('apt_1615_walkin'))).toBeAttached();
    expect(await tid(page, 'view').evaluate((el) => el.scrollHeight - el.clientHeight), 'the Calendar scrolls').toBeGreaterThan(40);
    const view = (await tid(page, 'view').boundingBox())!;
    if (phone) await touchDrag(page, view.x + view.width - 30, view.y + view.height - 30, -(view.height - 60));
    else {
      await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2);
      await page.mouse.wheel(0, 2000);
    }
    let end = 0;
    await expect
      .poll(async () => {
        const [top, left] = await tid(page, 'view').evaluate((el) => [el.scrollTop, el.scrollHeight - el.clientHeight - el.scrollTop]);
        end = top!;
        return left;
      }, 'the person scrolled the Calendar to its end')
      .toBeLessThan(1);
    await page.waitForTimeout(300);
    const walkin = await shownBox(page, page.locator(CAL('apt_1615_walkin')));
    const x = walkin.x + walkin.width / 2;
    const y = walkin.y + walkin.height / 2;
    await pressAt(page, x, y, phone);
    await page.waitForTimeout(50);
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 30);
    await page.waitForTimeout(60);
    expect(await viewTop(page), 'the wheel moved nothing: the view is at its end').toBe(end);
    await pressAt(page, x, y, phone);
    await page.waitForTimeout(400);
    expect(await viewTop(page)).toBe(end);
    expect(await arrived(page), 'checked in once, not taken back').toEqual(['apt_1615_walkin']);
    await expect(tid(page, 'live')).toContainText('checked in at');
    await expect(tid(page, 'live')).not.toContainText('is not checked in any more');
  });
});

test.describe('One press, one action, on the handoff page', () => {
  test('the iPhone frame with its Today scrolled to 260: a double press on the next CHECK IN (a mouse double-click at 1440×900) checks in one client', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    await page.goto(ARTIFACT);
    const frame = '(window.__preview && window.__preview.phone)';
    await page.waitForFunction(`!!${frame} && ${frame}.getState().ready`);
    // The frame's Today scrolled to 260, and the page around it scrolled so its CHECK IN is in the middle of the window.
    const box = (await page.evaluate(`(() => {
      const c = ${frame};
      const view = c.root.querySelector('main.view');
      view.scrollTop = 260;
      const button = c.root.querySelector('[data-testid="next-visit"] [data-testid="check-in"]');
      const page = c.root.host.closest('.ho');
      const r0 = button.getBoundingClientRect();
      page.scrollTop += r0.top + r0.height / 2 - innerHeight / 2;
      const r = button.getBoundingClientRect();
      const v = view.getBoundingClientRect();
      return { top: view.scrollTop, x: r.left + r.width / 2, y: r.top + r.height / 2, shown: r.top >= v.top && r.bottom <= v.bottom && r.top >= 0 && r.bottom <= innerHeight };
    })()`)) as { top: number; x: number; y: number; shown: boolean };
    expect(box.top).toBe(260);
    expect(box.shown, 'the CHECK IN is on the screen inside the frame').toBe(true);
    await page.waitForTimeout(300);
    await pressTwiceAt(page, box.x, box.y, phone);
    await page.waitForTimeout(500);
    const after = (await page.evaluate(`(() => {
      const c = ${frame};
      return { arrived: c.getState().visits.filter((v) => v.status === 'arrived').map((v) => v.id), top: c.root.querySelector('main.view').scrollTop, live: c.root.querySelector('[data-testid="live"]').textContent };
    })()`)) as { arrived: string[]; top: number; live: string };
    expect(after.arrived, 'one client checked in').toEqual(['apt_1100_okafor']);
    expect(after.live).not.toContain('Tomás Vidal checked in');
    expect(Math.abs(after.top - 260), 'the frame’s view did not move by itself').toBeLessThanOrEqual(1);
  });

  test('the page scrolls the desk frame between two presses at the same spot on the screen: a second press on the edge of another visit’s CHECK IN, now under that spot, is held and said', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    await page.goto(ARTIFACT);
    const frame = '(window.__preview && window.__preview.desk)';
    await page.waitForFunction(`!!${frame} && ${frame}.getState().ready`);
    await page.evaluate(`${frame}.store().go('calendar')`);
    await page.waitForTimeout(300);
    // Rae Okafor's CHECK IN a third of the way down the window. The other visit's CHECK IN is the
    // first one whose bottom edge, less 3 px, is more than AIM_DRIFT_PX (64) + 8 px below its centre:
    // scrolled up by that much, the page puts 3 px inside that edge under the same spot on the screen.
    const plan = (await page.evaluate(`(() => {
      const c = ${frame};
      const rect = (el) => el.getBoundingClientRect();
      const okafor = c.root.querySelector('[data-testid="visit-row"][data-visit-id="apt_1100_okafor"] [data-testid="check-in"]');
      const ho = c.root.host.closest('.ho');
      const r0 = rect(okafor);
      ho.scrollTop += r0.top + r0.height / 2 - innerHeight / 3;
      const r = rect(okafor);
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const other = Array.from(c.root.querySelectorAll('[data-testid="visit-row"] [data-testid="check-in"]'))
        .filter((el) => el.getAttribute('data-visit-id') !== 'apt_1100_okafor')
        .map((el) => ({ id: el.getAttribute('data-visit-id'), r: rect(el) }))
        .find((o) => o.r.left <= x && x <= o.r.right && o.r.bottom - 3 - y > 72);
      return { x, y, shown: r.top >= 0 && r.bottom <= innerHeight, id: other ? other.id : null, by: other ? other.r.bottom - 3 - y : 0, room: ho.scrollHeight - ho.clientHeight - ho.scrollTop };
    })()`)) as { x: number; y: number; shown: boolean; id: string | null; by: number; room: number };
    expect(plan.shown, 'Rae Okafor’s CHECK IN is on the screen').toBe(true);
    expect(plan.id, 'another visit’s CHECK IN farther than AIM_DRIFT_PX below it').not.toBeNull();
    expect(plan.room, 'the page can scroll that far').toBeGreaterThan(plan.by);
    await page.waitForTimeout(300);

    await pressAt(page, plan.x, plan.y, phone);
    await page.waitForTimeout(80);
    // The page around the frame scrolls; nothing inside the frame does.
    const under = (await page.evaluate(`(() => {
      const c = ${frame};
      c.root.host.closest('.ho').scrollTop += ${plan.by};
      const r = c.root.querySelector('[data-testid="visit-row"][data-visit-id="${plan.id}"] [data-testid="check-in"]').getBoundingClientRect();
      return { inside: Math.min(${plan.x} - r.left, r.right - ${plan.x}, ${plan.y} - r.top, r.bottom - ${plan.y}) };
    })()`)) as { inside: number };
    expect(under.inside, 'the same spot on the screen is now 3 px inside the other CHECK IN, on its bottom edge').toBeGreaterThan(1);
    expect(under.inside).toBeLessThan(5);
    await page.waitForTimeout(80);
    await pressAt(page, plan.x, plan.y, phone);
    await page.waitForTimeout(500);

    const after = (await page.evaluate(`(() => {
      const c = ${frame};
      const held = c.root.querySelector('[data-testid="held-press"]');
      return { arrived: c.getState().visits.filter((v) => v.status === 'arrived').map((v) => v.id), held: held ? held.textContent : null, live: c.root.querySelector('[data-testid="live"]').textContent };
    })()`)) as { arrived: string[]; held: string | null; live: string };
    expect(after.arrived, 'one client checked in').toEqual(['apt_1100_okafor']);
    expect(after.held).toContain('was not checked in. Presses this close together count as one.');
    expect(after.live).toContain('was not checked in. Presses this close together count as one.');
  });

  test('the person scrolls the page so the walk-in’s CHECK IN in the desk frame, or the next row’s, comes under the spot just pressed: a press at its centre checks that visit in, however small the frame is drawn', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const frame = '(window.__preview && window.__preview.desk)';
    // The walk-in's CHECK IN, farther below than a double tap drifts (AIM_DRIFT_PX, 64 px) on every
    // screen; then Tomás Vidal's, the next row, nearer than that in the small frame at 390 × 844.
    for (const [id, who] of [['apt_1615_walkin', 'the walk-in'], ['apt_1230_vidal', 'Tomás Vidal']] as const) {
      await page.goto(ARTIFACT);
      await page.waitForFunction(`!!${frame} && ${frame}.getState().ready`);
      await page.evaluate(`${frame}.store().go('calendar')`);
      await page.waitForTimeout(300);
      // Rae Okafor's CHECK IN a third of the way down the window, and how far below it the other one is.
      const plan = (await page.evaluate(`(() => {
        const c = ${frame};
        const q = (id) => c.root.querySelector('[data-testid="visit-row"][data-visit-id="' + id + '"] [data-testid="check-in"]');
        const ho = c.root.host.closest('.ho');
        const r0 = q('apt_1100_okafor').getBoundingClientRect();
        ho.scrollTop += r0.top + r0.height / 2 - innerHeight / 3;
        const r = q('apt_1100_okafor').getBoundingClientRect();
        const w = q('${id}').getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        return { x, y, by: w.top + w.height / 2 - y, height: w.height, shown: r.top >= 0 && r.bottom <= innerHeight, room: ho.scrollHeight - ho.clientHeight - ho.scrollTop };
      })()`)) as { x: number; y: number; by: number; height: number; shown: boolean; room: number };
      expect(plan.shown, 'Rae Okafor’s CHECK IN is on the screen').toBe(true);
      if (id === 'apt_1615_walkin') expect(plan.by, 'the walk-in’s CHECK IN is farther below than a double tap drifts (AIM_DRIFT_PX, 64)').toBeGreaterThan(64);
      expect(plan.room, 'the page can scroll that far').toBeGreaterThan(plan.by);
      await page.waitForTimeout(300);

      const t0 = Date.now();
      await pressAt(page, plan.x, plan.y, phone);
      await page.waitForTimeout(80);
      // The page around the frame scrolls; nothing inside the frame does.
      const target = (await page.evaluate(`(() => {
        const c = ${frame};
        c.root.host.closest('.ho').scrollTop += ${plan.by};
        const button = c.root.querySelector('[data-testid="visit-row"][data-visit-id="${id}"] [data-testid="check-in"]');
        const r = button.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        let el = document.elementFromPoint(x, y);
        while (el && el.shadowRoot) { const inner = el.shadowRoot.elementFromPoint(x, y); if (!inner || inner === el) break; el = inner; }
        return { x, y, onIt: !!el && button.contains(el) };
      })()`)) as { x: number; y: number; onIt: boolean };
      expect(Math.abs(target.y - plan.y), `${who}’s CHECK IN centre is under the spot pressed first`).toBeLessThanOrEqual(1);
      expect(target.onIt, 'nothing covers it').toBe(true);
      await page.waitForTimeout(80);
      await pressAt(page, target.x, target.y, phone);
      expect(Date.now() - t0, 'both presses inside the store’s gap, so the press guard judges the second').toBeLessThan(PRESS_GAP_MS);
      await page.waitForTimeout(500);

      const after = (await page.evaluate(`(() => {
        const c = ${frame};
        return { arrived: c.getState().visits.filter((v) => v.status === 'arrived').map((v) => v.id), held: c.root.querySelectorAll('[data-testid="held-press"]').length, live: c.root.querySelector('[data-testid="live"]').textContent };
      })()`)) as { arrived: string[]; held: number; live: string };
      expect(after.arrived, `a deliberate press on ${who}’s ${plan.height.toFixed(1)} px CHECK IN, ${plan.by.toFixed(0)} px below, which the person scrolled to, goes through`).toEqual(['apt_1100_okafor', id]);
      expect(after.held, 'nothing is held').toBe(0);
      expect(after.live).not.toContain('Presses this close together count as one.');
    }
  });

  test('the iPhone frame on Today: after Rae Okafor’s CHECK IN, the person scrolls the page until Tomás Vidal’s CHECK IN, drawn lower by her check-in, is under the spot just pressed: a press at its centre checks him in', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const frame = '(window.__preview && window.__preview.phone)';
    await page.goto(ARTIFACT);
    await page.waitForFunction(`!!${frame} && ${frame}.getState().ready`);
    await page.evaluate(`${frame}.store().go('today')`);
    await page.waitForTimeout(300);
    // Rae Okafor's CHECK IN (Today's one slot) a third of the way down the window.
    const plan = (await page.evaluate(`(() => {
      const c = ${frame};
      const ho = c.root.host.closest('.ho');
      const button = c.root.querySelector('[data-testid="next-visit"] [data-testid="check-in"]');
      const r0 = button.getBoundingClientRect();
      ho.scrollTop += r0.top + r0.height / 2 - innerHeight / 3;
      const r = button.getBoundingClientRect();
      return { id: button.getAttribute('data-visit-id'), x: r.left + r.width / 2, y: r.top + r.height / 2, shown: r.top >= 0 && r.bottom <= innerHeight };
    })()`)) as { id: string; x: number; y: number; shown: boolean };
    expect(plan.id).toBe('apt_1100_okafor');
    expect(plan.shown, 'Rae Okafor’s CHECK IN is on the screen').toBe(true);
    await page.waitForTimeout(300);

    const t0 = Date.now();
    await pressAt(page, plan.x, plan.y, phone);
    await page.waitForTimeout(100);
    // Her check-in grew the Here list: Tomás Vidal's CHECK IN, the next one now, is drawn lower. The page
    // around the frame scrolls until its centre is under the spot pressed first; nothing inside the frame moves.
    const target = (await page.evaluate(`(() => {
      const c = ${frame};
      const ho = c.root.host.closest('.ho');
      const button = c.root.querySelector('[data-testid="next-visit"] [data-testid="check-in"][data-visit-id="apt_1230_vidal"]');
      if (!button) return null;
      const r0 = button.getBoundingClientRect();
      const lower = r0.top + r0.height / 2 - ${plan.y};
      const top = ho.scrollTop;
      ho.scrollTop += lower;
      const r = button.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      let el = document.elementFromPoint(x, y);
      while (el && el.shadowRoot) { const inner = el.shadowRoot.elementFromPoint(x, y); if (!inner || inner === el) break; el = inner; }
      return { lower, scrolled: ho.scrollTop - top, x, y, onIt: !!el && button.contains(el) };
    })()`)) as { lower: number; scrolled: number; x: number; y: number; onIt: boolean } | null;
    expect(target, 'Tomás Vidal’s CHECK IN is the next one').not.toBeNull();
    expect(target!.lower, 'her check-in drew his CHECK IN farther below than a press can be nudged (AIM_NEAR_PX, 12)').toBeGreaterThan(12);
    expect(Math.abs(target!.scrolled - target!.lower), 'the page scrolled that far').toBeLessThanOrEqual(1);
    expect(Math.abs(target!.y - plan.y), 'his CHECK IN’s centre is under the spot pressed first').toBeLessThanOrEqual(1);
    expect(target!.onIt, 'nothing covers it').toBe(true);
    await page.waitForTimeout(80);
    await pressAt(page, target!.x, target!.y, phone);
    expect(Date.now() - t0, 'both presses inside the store’s gap, so the press guard judges the second').toBeLessThan(PRESS_GAP_MS);
    await page.waitForTimeout(500);

    const after = (await page.evaluate(`(() => {
      const c = ${frame};
      return { arrived: c.getState().visits.filter((v) => v.status === 'arrived').map((v) => v.id), held: c.root.querySelectorAll('[data-testid="held-press"]').length, live: c.root.querySelector('[data-testid="live"]').textContent };
    })()`)) as { arrived: string[]; held: number; live: string };
    expect(after.arrived, `a deliberate press on the CHECK IN the person scrolled the page ${target!.lower.toFixed(0)} px to`).toEqual(['apt_1100_okafor', 'apt_1230_vidal']);
    expect(after.held, 'nothing is held').toBe(0);
    expect(after.live).toContain('Tomás Vidal checked in');
  });

  test('the desk frame on Today: after the last CHECK IN, the person scrolls the page and presses OPEN CALENDAR, drawn in its place, at its centre: the Calendar opens; at the same spot with nothing scrolled it does not', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const frame = '(window.__preview && window.__preview.desk)';
    for (const scroll of [150, 0]) {
      await page.goto(ARTIFACT);
      await page.waitForFunction(`!!${frame} && ${frame}.getState().ready`);
      await page.evaluate(`${frame}.store().go('today')`);
      // Everyone but the walk-in is in, as CHECK IN would put them (the press guard is what the test is about, not this).
      await page.evaluate(`(async () => {
        const c = ${frame};
        const world = c.world();
        for (const id of ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park']) await world.ports.brain.checkIn({ appointmentId: id, by: c.getState().viewer, at: world.now() });
      })()`);
      await page.waitForFunction(`${frame}.root.querySelector('[data-testid="next-visit"] [data-testid="check-in"][data-visit-id="apt_1615_walkin"]') !== null`);
      await page.waitForTimeout(300);
      // The walk-in's CHECK IN, the last one, two thirds of the way down the window.
      const plan = (await page.evaluate(`(() => {
        const c = ${frame};
        const ho = c.root.host.closest('.ho');
        const button = c.root.querySelector('[data-testid="next-visit"] [data-testid="check-in"]');
        const r0 = button.getBoundingClientRect();
        ho.scrollTop += r0.top + r0.height / 2 - innerHeight * 2 / 3;
        const r = button.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, shown: r.top >= 0 && r.bottom <= innerHeight, room: ho.scrollHeight - ho.clientHeight - ho.scrollTop };
      })()`)) as { x: number; y: number; shown: boolean; room: number };
      expect(plan.shown, 'the last CHECK IN is on the screen').toBe(true);
      expect(plan.room, 'the page can scroll that far').toBeGreaterThan(scroll);
      await page.waitForTimeout(300);

      const t0 = Date.now();
      await pressAt(page, plan.x, plan.y, phone);
      await page.waitForTimeout(100);
      // OPEN CALENDAR took its place. The page around the frame scrolls by `scroll` px; nothing inside the frame moves.
      const target = (await page.evaluate(`(() => {
        const c = ${frame};
        c.root.host.closest('.ho').scrollTop += ${scroll};
        const button = c.root.querySelector('[data-testid="open-calendar"]');
        if (!button) return null;
        const r = button.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        let el = document.elementFromPoint(x, y);
        while (el && el.shadowRoot) { const inner = el.shadowRoot.elementFromPoint(x, y); if (!inner || inner === el) break; el = inner; }
        return { x, y, onIt: !!el && button.contains(el) };
      })()`)) as { x: number; y: number; onIt: boolean } | null;
      expect(target, 'OPEN CALENDAR in place of the last CHECK IN').not.toBeNull();
      expect(target!.onIt, 'nothing covers it').toBe(true);
      expect(Math.abs(target!.y - (plan.y - scroll)), 'it moved with the page').toBeLessThanOrEqual(12);
      await page.waitForTimeout(80);
      await pressAt(page, target!.x, target!.y, phone);
      expect(Date.now() - t0, 'both presses inside the store’s gap').toBeLessThan(PRESS_GAP_MS);
      await page.waitForTimeout(400);
      const view = await page.evaluate(`${frame}.getState().view`);
      if (scroll > 0) expect(view, `scrolled ${scroll} px, a press at its centre opens the Calendar`).toBe('calendar');
      else expect(view, 'nothing scrolled, a press where the last CHECK IN was is the second half of that press').toBe('today');
      expect(await page.evaluate(`${frame}.getState().visits.filter((v) => v.status === 'arrived').length`), 'everyone is in, once each').toBe(4);
    }
  });
});

test.describe('Everyday navigation', () => {
  test('Calendar, Inbox and Review are each one step from Today', async ({ page }) => {
    await openDesk(page);
    await goTo(page, 'calendar');
    await expect(tid(page, 'view')).toHaveAttribute('data-view', 'calendar');
    await expect(tid(page, 'visit-row').first()).toBeVisible();
    await goTo(page, 'inbox');
    await expect(tid(page, 'intake-row').first()).toBeVisible();
    await goTo(page, 'review');
    await expect(tid(page, 'proposal-row').first()).toBeVisible();
    await goTo(page, 'today');
    await expect(tid(page, 'next-visit')).toBeVisible();
  });

  test('OPEN INBOX and REVIEW on Today go to their views', async ({ page }) => {
    await openDesk(page);
    await deliverPhoto(page);
    await tid(page, 'open-inbox').first().click();
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'inbox');
    await goTo(page, 'today');
    await tid(page, 'open-review').first().click();
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'review');
  });

  test('staff never see SYSTEM; owners reach it outside the everyday navigation', async ({ page }) => {
    await openDesk(page, 'role=staff');
    await expect(tid(page, 'shell')).toHaveAttribute('data-role', 'staff');
    await expect(tid(page, 'system-entry')).toHaveCount(0);
    await expect(tid(tid(page, 'nav'), 'system-entry')).toHaveCount(0);
    await expect(tid(page, 'nav')).not.toContainText(/system/i);

    await page.evaluate(() => window.__uplift!.setRole('owner'));
    await expect(tid(page, 'shell')).toHaveAttribute('data-role', 'owner');
    await expect(tid(page, 'system-entry')).toHaveCount(1);
    await expect(tid(tid(page, 'nav'), 'system-entry')).toHaveCount(0);
    await tid(page, 'system-entry').click();
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'system');
    await expect(tid(page, 'system-map')).toBeVisible();
  });

  test('a staff member cannot open SYSTEM by asking the workspace directly', async ({ page }) => {
    await openDesk(page, 'role=staff');
    await page.evaluate(() => window.__uplift!.store().go('system'));
    await expect(tid(page, 'shell')).not.toHaveAttribute('data-view', 'system');
    await expect(tid(page, 'system-map')).toHaveCount(0);
  });
});
