/**
 * Today and the everyday navigation, on all three screens.
 *   - Today opens on who is coming in, what just arrived, what needs approval and connection problems
 *   - CHECK IN, OPEN INBOX and REVIEW are within reach without scrolling
 *   - Calendar, Inbox and Review are reachable without an infrastructure screen
 *   - SYSTEM is owner-only and never part of the everyday navigation
 */
import { test, expect, tid, openDesk, deliverPhoto, goTo, isPhone, inWindow, focusedHook, PHOTO_EVENT_ID, PHOTO_VISIT_ID } from './fixtures.ts';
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
    // On an iPhone on its side NOT HERE YET appears under the dock: the person scrolls to it.
    await undo.scrollIntoViewIfNeeded();
    const scrolled = (await view.evaluate((el) => el.scrollTop)) !== top;
    expect(scrolled, 'the view was scrolled to reach NOT HERE YET').toBe(info.project.name === 'iphone-landscape');
    const ub = (await undo.boundingBox())!;
    const second = { x: ub.x + ub.width / 2, y: ub.y + ub.height / 2 };
    const onCheckIn = !scrolled && second.x >= box.x && second.x <= box.x + box.width && second.y >= box.y && second.y <= box.y + box.height;
    // On the iPhone held upright the Here list grows where CHECK IN was; on the desk it appears in an empty part of Today.
    expect(onCheckIn, 'NOT HERE YET is where CHECK IN was drawn').toBe(info.project.name === 'iphone-portrait');
    await page.waitForTimeout(scrolled ? 100 : 300);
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
