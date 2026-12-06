/**
 * Layout at the widths the desk is used at: nothing is clipped and nothing is squeezed.
 *
 * On every desk page, as staff and as the owner:
 *   - no visible button is narrower than its label (scrollWidth > clientWidth means the label is
 *     cut off, as when CHECK IN read "HECK")
 *   - no text that sits beside a button is squeezed into a column narrower than about 120px
 *     (one or two words to a line, as "Linked to the 12:30 PM visit" was at tablet widths)
 *
 * The desktop project checks 1440×900, 1366×768, 1280×800, 1024×768, 900×900 and 768×1024. The iPhone
 * projects check their own screens, upright and on its side.
 */
import { test, expect, tid, openDesk, deliverPhoto, goTo, isPhone, PHOTO_EVENT_ID, PHOTO_VISIT_ID } from './fixtures.ts';
import type { Page } from 'playwright/test';

const DESK_SIZES = [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 900, height: 900 },
  { width: 768, height: 1024 },
];

/** Text beside a button is a column when it wraps; narrower than this, it reads a word to a line. */
const MIN_TEXT_COLUMN = 120;

/** Every clipped button and every squeezed text column on the desk as it is drawn now. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate((minColumn) => {
    const root = window.__uplift!.root;
    const problems: string[] = [];
    const shown = (el: Element): boolean => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.width > 0 && box.height > 0 && style.visibility !== 'hidden';
    };
    const name = (el: Element): string => {
      const hook = el.getAttribute('data-testid');
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 48);
      return `${hook ? `[${hook}] ` : ''}"${text}"`;
    };

    for (const button of Array.from(root.querySelectorAll<HTMLElement>('button, .btn')).filter(shown)) {
      if (button.scrollWidth > button.clientWidth + 1) {
        problems.push(`button ${name(button)} is clipped: ${button.clientWidth}px wide, its label needs ${button.scrollWidth}px`);
      }

      // The button's own box: the button, or a wrapper that holds nothing else.
      let box: HTMLElement = button;
      while (box.parentElement && box.parentElement.children.length === 1) box = box.parentElement;
      const row = box.parentElement;
      if (!row) continue;
      const b = box.getBoundingClientRect();
      for (const sibling of Array.from(row.children)) {
        if (sibling === box || !shown(sibling) || sibling.matches('button, .btn')) continue;
        if ((sibling.textContent ?? '').trim().length === 0) continue;
        const s = sibling.getBoundingClientRect();
        const beside = Math.min(s.bottom, b.bottom) - Math.max(s.top, b.top) > 0 && (s.right <= b.left + 1 || s.left >= b.right - 1);
        if (!beside) continue;
        const style = getComputedStyle(sibling);
        const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4;
        const wraps = s.height > line * 1.6;
        if (wraps && s.width < minColumn) {
          problems.push(`text ${name(sibling)} beside button ${name(button)} is squeezed into ${Math.round(s.width)}px`);
        }
      }
    }
    return problems;
  }, MIN_TEXT_COLUMN);
}

async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

/** Check the page as it is at every size this project covers. */
async function expectTidy(page: Page, projectName: string, where: string): Promise<void> {
  const sizes = isPhone(projectName) ? [page.viewportSize()!] : DESK_SIZES;
  const found: string[] = [];
  for (const size of sizes) {
    if (!isPhone(projectName)) await page.setViewportSize(size);
    await nextFrame(page);
    for (const problem of await layoutProblems(page)) found.push(`${size.width}×${size.height}: ${problem}`);
  }
  expect(found, `${where}: nothing clipped, nothing squeezed`).toEqual([]);
}

async function openItemById(page: Page, id: string): Promise<void> {
  await page.evaluate((itemId) => window.__uplift!.store().openItem(itemId), id);
  await expect(tid(page, 'item')).toHaveAttribute('data-item-id', id);
}

const PAGES: Array<{ name: string; owner?: true; open: (page: Page) => Promise<void> }> = [
  {
    name: 'Today',
    open: async (page) => {
      await deliverPhoto(page);
      await expect(tid(page, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID);
    },
  },
  {
    name: 'the open photo, with its brief and draft',
    open: async (page) => {
      await deliverPhoto(page);
      await openItemById(page, PHOTO_EVENT_ID);
      await tid(page, 'ask-brief').first().click();
      const turn = tid(page, 'ai-turn').last();
      await expect(turn).toHaveAttribute('data-status', 'answered');
      await expect(tid(turn, 'draft')).toHaveAttribute('data-draft-status', 'draft');
      await expect(tid(turn, 'queue-draft')).toBeVisible();
    },
  },
  {
    name: 'the visit',
    open: async (page) => {
      await deliverPhoto(page);
      await openItemById(page, PHOTO_VISIT_ID);
      await expect(tid(tid(page, 'item'), 'check-in')).toBeVisible();
    },
  },
  {
    name: 'Inbox',
    open: async (page) => {
      await deliverPhoto(page);
      await goTo(page, 'inbox');
    },
  },
  {
    name: 'the Review list',
    open: async (page) => {
      await goTo(page, 'review');
      await expect(tid(page, 'proposal-row').first()).toBeVisible();
    },
  },
  {
    name: 'an open proposal',
    open: async (page) => {
      await goTo(page, 'review');
      const id = await page.evaluate(() => window.__uplift!.getState().proposals[0]!.id);
      await page.evaluate((pid) => window.__uplift!.store().openProposal(pid), id);
      await expect(tid(page, 'proposal')).toHaveAttribute('data-proposal-id', id);
      await expect(tid(page, 'approve')).toBeVisible();
    },
  },
  {
    name: 'SYSTEM',
    owner: true,
    open: async (page) => {
      await tid(page, 'system-entry').click();
      await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'system');
      await expect(tid(page, 'integration').first()).toBeVisible();
    },
  },
];

for (const role of ['staff', 'owner'] as const) {
  test.describe(`Layout on the desk as ${role}`, () => {
    for (const where of PAGES.filter((p) => role === 'owner' || !p.owner)) {
      test(`${where.name}: no button is clipped and no text beside a button is squeezed`, async ({ page }, info) => {
        await openDesk(page, `role=${role}`);
        await where.open(page);
        await expectTidy(page, info.project.name, where.name);
      });
    }
  });
}

test.describe('Narrow columns that once were squeezed', () => {
  test('Inbox at 320 and 360 px: the photo row keeps its sentence about 170 px wide or more, new and seen, staff and owner', async ({ page }) => {
    for (const [role, width] of [['staff', 320], ['owner', 320], ['staff', 360], ['owner', 360]] as const) {
      await openDesk(page, `role=${role}`);
      await page.setViewportSize({ width, height: width === 320 ? 568 : 740 });
      await deliverPhoto(page);
      await goTo(page, 'inbox');
      const row = page.locator(`[data-testid="intake-row"][data-event-id="${PHOTO_EVENT_ID}"]`);
      for (const variant of ['new', 'seen'] as const) {
        if (variant === 'seen') {
          await page.evaluate((id) => window.__uplift!.store().openItem(id), PHOTO_EVENT_ID);
          await page.evaluate(() => window.__uplift!.store().closeItem());
        }
        await expect(row).toHaveAttribute('data-unseen', variant === 'new' ? 'true' : 'false');
        const m = await row.evaluate((el) => {
          const what = el.querySelector('.intake__what')!.getBoundingClientRect();
          const thumb = el.querySelector('.intake__thumb')!.getBoundingClientRect();
          const view = el.closest('[data-testid="view"]')!.getBoundingClientRect();
          return { what: what.width, thumbLeft: thumb.left, thumbRight: thumb.right, viewRight: view.right };
        });
        expect(m.what, `${width} px, ${role}, ${variant}: the sentence column`).toBeGreaterThanOrEqual(170);
        expect(m.thumbRight, `${width} px, ${role}, ${variant}: the picture stays on screen`).toBeLessThanOrEqual(m.viewRight);
      }
    }
  });

  test('Calendar: a check-in never moves the rows under it — the next waiting row’s CHECK IN stays within 4 px, and the page does not scroll', async ({ page }, info) => {
    const phone = isPhone(info.project.name);
    const sizes = phone ? [null] : DESK_SIZES;
    const checkInOf = (id: string) => page.locator(`[data-testid="visit-row"][data-visit-id="${id}"] [data-testid="check-in"]`);
    const centreY = async (id: string): Promise<number> => {
      const box = (await checkInOf(id).boundingBox())!;
      return box.y + box.height / 2;
    };
    for (const size of sizes) {
      if (size) await page.setViewportSize(size);
      await openDesk(page);
      await goTo(page, 'calendar');
      const where = size ? `${size.width}×${size.height}` : info.project.name;
      // Rae Okafor is due (her row says how soon); then Tomás Vidal, who is not due yet.
      for (const [above, below] of [['apt_1100_okafor', 'apt_1230_vidal'], ['apt_1230_vidal', 'apt_1400_park']] as const) {
        const pressed = checkInOf(above);
        await pressed.scrollIntoViewIfNeeded();
        const before = await centreY(below);
        const box = (await pressed.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        if (phone) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y);
        await expect(page.locator(`[data-testid="visit-row"][data-visit-id="${above}"]`)).toHaveAttribute('data-status', 'arrived');
        await page.waitForTimeout(100);
        const after = await centreY(below);
        expect(Math.abs(after - before), `${where}: ${below}’s CHECK IN moved from ${before} to ${after} when ${above} was checked in`).toBeLessThanOrEqual(4);
        await page.waitForTimeout(900);
      }
    }
  });

  test('Calendar rows keep their place and height at every width: check in every row, take every row back, check in again — no other row moves more than 1 px', async ({ page }, info) => {
    test.setTimeout(240_000);
    const sizes: Array<{ width: number; height: number }> =
      info.project.name === 'iphone-portrait'
        ? [360, 375, 390, 414, 430].map((width) => ({ width, height: 844 }))
        : info.project.name === 'iphone-landscape'
          ? [
              { width: 740, height: 360 },
              { width: 844, height: 390 },
              { width: 932, height: 430 },
            ]
          : // 700 to 1440 px in steps of 20 (740×900 among them, where the walk-in's row once grew).
            Array.from({ length: 38 }, (_, i) => ({ width: 700 + i * 20, height: 900 }));
    const VISITS = ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park', 'apt_1615_walkin'];
    const rowOf = (id: string) => page.locator(`[data-testid="visit-row"][data-visit-id="${id}"]`);
    const rows = () =>
      page.evaluate(() => {
        const out: Record<string, { top: number; height: number }> = {};
        for (const el of window.__uplift!.root.querySelectorAll('[data-testid="visit-row"]')) {
          const r = el.getBoundingClientRect();
          out[el.getAttribute('data-visit-id')!] = { top: r.top, height: r.height };
        }
        return out;
      });
    // The visit's state changes as it would from CHECK IN or NOT HERE YET; the press guard is tested elsewhere.
    const setArrived = async (id: string, arrived: boolean) => {
      await page.evaluate(
        async ({ id, arrived }) => {
          const world = window.__uplift!.world();
          const by = window.__uplift!.getState().viewer;
          if (arrived) await world.ports.brain.checkIn({ appointmentId: id, by, at: world.now() });
          else await world.ports.brain.undoCheckIn({ appointmentId: id, by, at: world.now(), source: 'Calendar in UPLIFT OS' });
        },
        { id, arrived },
      );
      await expect(rowOf(id)).toHaveAttribute('data-status', arrived ? 'arrived' : 'expected');
    };
    const steps = [...VISITS.map((id) => [id, true] as const), ...VISITS.map((id) => [id, false] as const), ...[...VISITS].reverse().map((id) => [id, true] as const)];
    const problems: string[] = [];
    for (const size of sizes) {
      await page.setViewportSize(size);
      await openDesk(page);
      await goTo(page, 'calendar');
      for (const [id, arrived] of steps) {
        const before = await rows();
        await setArrived(id, arrived);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
        const after = await rows();
        for (const other of VISITS) {
          const moved = after[other]!.top - after[id]!.top - (before[other]!.top - before[id]!.top);
          const grew = after[other]!.height - before[other]!.height;
          if (Math.abs(moved) > 1 || Math.abs(grew) > 1) {
            problems.push(`${size.width}×${size.height}, ${arrived ? 'check in' : 'take back'} ${id}: ${other} moved ${moved.toFixed(1)} px, its height changed ${grew.toFixed(1)} px`);
          }
        }
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('Today with everyone in, on an iPhone on its side and a short desk window: the Here list keeps a readable column, each NOT HERE YET stays in its row, and the view stays about two screens tall', async ({ page }, info) => {
    test.setTimeout(120_000);
    const VISITS = ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park', 'apt_1615_walkin'];
    const sizes = [
      { width: 844, height: 390 },
      { width: 740, height: 360 },
      { width: 932, height: 430 },
      { width: 1024, height: 500 },
      { width: 1440, height: 900 },
      ...(isPhone(info.project.name) ? [page.viewportSize()!] : []),
    ];
    const problems: string[] = [];
    for (const size of sizes) {
      await page.setViewportSize(size);
      await openDesk(page);
      // Everyone checked in by a press each, as at the desk; the last one turns the row into "Everyone booked today is in".
      for (let i = 0; i < VISITS.length; i += 1) {
        await tid(tid(page, 'next-visit'), 'check-in').click();
        await page.waitForTimeout(900);
      }
      await expect(tid(page, 'next-visit')).toHaveAttribute('data-timing', 'none');
      await nextFrame(page);
      const at = `${size.width}×${size.height}`;
      const seen = await page.evaluate(() => {
        const root = window.__uplift!.root;
        const view = root.querySelector<HTMLElement>('main.view')!;
        const lines = Array.from(root.querySelectorAll<HTMLElement>('.times--here .times__what')).map((el) => {
          const box = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const text = box.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
          return { width: box.width, lines: text / parseFloat(style.lineHeight), text: (el.textContent ?? '').trim().slice(0, 30) };
        });
        const outside = Array.from(root.querySelectorAll<HTMLElement>('.times--here [data-testid="not-here-yet"]'))
          .filter((button) => {
            const row = button.closest('.times__row')!.getBoundingClientRect();
            const box = button.getBoundingClientRect();
            const x = (box.left + box.right) / 2;
            const y = (box.top + box.bottom) / 2;
            return !(x >= row.left && x <= row.right && y >= row.top && y <= row.bottom);
          })
          .map((button) => button.getAttribute('data-visit-id'));
        return { scrollHeight: view.scrollHeight, clientHeight: view.clientHeight, lines, outside };
      });
      expect(seen.lines.length, `${at}: everyone is in the Here list`).toBe(VISITS.length);
      for (const line of seen.lines) {
        if (line.width < 120) problems.push(`${at}: “${line.text}” is ${Math.round(line.width)} px wide`);
        if (line.lines > 3.2) problems.push(`${at}: “${line.text}” takes ${line.lines.toFixed(1)} lines`);
      }
      for (const id of seen.outside) problems.push(`${at}: NOT HERE YET for ${id} is outside its row`);
      // Four rows, each with its own NOT HERE YET, in a view a few hundred px tall: a little over two screens at 740×360, never the 4,000 px of one letter to a line.
      if (seen.scrollHeight >= 2.5 * seen.clientHeight) problems.push(`${at}: the view is ${seen.scrollHeight} px tall in a ${seen.clientHeight} px window`);
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('Today’s Here list: each NOT HERE YET stays inside its own row, with room between it and the next one, and beside its sentence it is centred on the first line', async ({ page }, info) => {
    test.setTimeout(120_000);
    const VISITS = ['apt_1100_okafor', 'apt_1230_vidal', 'apt_1400_park', 'apt_1615_walkin'];
    const sizes = [
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
      { width: 667, height: 375 },
      { width: 568, height: 320 },
      { width: 844, height: 390 },
      { width: 390, height: 844 },
      page.viewportSize()!,
    ];
    const problems: string[] = [];
    for (const size of sizes) {
      await page.setViewportSize(size);
      await openDesk(page);
      for (let i = 0; i < VISITS.length; i += 1) {
        await tid(tid(page, 'next-visit'), 'check-in').click();
        await page.waitForTimeout(900);
      }
      await expect(page.locator('.times--here [data-testid="not-here-yet"]')).toHaveCount(VISITS.length);
      await nextFrame(page);
      const at = `${size.width}×${size.height}`;
      const rows = await page.evaluate(() =>
        Array.from(window.__uplift!.root.querySelectorAll<HTMLElement>('.times--here .times__row')).map((row) => {
          const r = row.getBoundingClientRect();
          const button = row.querySelector<HTMLElement>('[data-testid="not-here-yet"]')!.getBoundingClientRect();
          const time = row.querySelector<HTMLElement>('.times__time')!;
          const t = time.getBoundingClientRect();
          const style = getComputedStyle(time);
          const what = row.querySelector<HTMLElement>('.times__what')!.getBoundingClientRect();
          return {
            id: row.getAttribute('data-visit-id'),
            row: { top: r.top, bottom: r.bottom },
            button: { top: button.top, bottom: button.bottom, left: button.left },
            firstLine: t.top + parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2,
            beside: button.left >= what.right - 0.5,
          };
        }),
      );
      rows.forEach((r, i) => {
        if (r.button.top < r.row.top - 0.5 || r.button.bottom > r.row.bottom + 0.5) problems.push(`${at}: NOT HERE YET for ${r.id} reaches ${Math.round(Math.max(r.row.top - r.button.top, r.button.bottom - r.row.bottom))} px out of its row`);
        const next = rows[i + 1];
        if (next && next.button.top - r.button.bottom < 4) problems.push(`${at}: NOT HERE YET for ${r.id} and ${next.id} are ${Math.round(next.button.top - r.button.bottom)} px apart`);
        const centre = (r.button.top + r.button.bottom) / 2;
        if (r.beside && Math.abs(centre - r.firstLine) > 3) problems.push(`${at}: NOT HERE YET for ${r.id} is ${Math.round(centre - r.firstLine)} px off its sentence’s first line`);
      });
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('the top row at 320 to 414 px: UPLIFT, the demo mark, the time, System for the owner and the cloud never overlap, and none is dropped', async ({ page }) => {
    const found: string[] = [];
    for (const role of ['staff', 'owner'] as const) {
      await openDesk(page, `role=${role}`);
      for (const width of [320, 340, 359, 360, 375, 390, 414]) {
        await page.setViewportSize({ width, height: 640 });
        await nextFrame(page);
        const bar = await page.evaluate(() => {
          const root = window.__uplift!.root;
          const parts = ['.bar__mark', '.bar__demo', '.bar__clock', '.bar__system', '.cloud-btn']
            .map((selector) => ({ selector, el: root.querySelector<HTMLElement>(selector) }))
            .filter((p): p is { selector: string; el: HTMLElement } => !!p.el)
            .map(({ selector, el }) => ({ selector, box: el.getBoundingClientRect().toJSON() as DOMRect }));
          const demo = root.querySelector<HTMLElement>('.bar__demo')!;
          return { parts, demoWords: (demo.textContent ?? '').replace(/\s+/g, ' ').trim(), width: window.innerWidth };
        });
        const where = `${role} at ${width}px`;
        expect(bar.demoWords, `${where}: the demo mark still says "Demo data" to a screen reader`).toBe('Demo data');
        expect(bar.parts.map((p) => p.selector), `${where}: every part of the top row is there`).toEqual(
          role === 'owner' ? ['.bar__mark', '.bar__demo', '.bar__clock', '.bar__system', '.cloud-btn'] : ['.bar__mark', '.bar__demo', '.bar__clock', '.cloud-btn'],
        );
        for (const { selector, box } of bar.parts) {
          if (box.width <= 0) found.push(`${where}: ${selector} is not shown`);
          if (box.right > bar.width + 0.5) found.push(`${where}: ${selector} runs off the right edge`);
        }
        for (let i = 0; i < bar.parts.length; i++)
          for (let j = i + 1; j < bar.parts.length; j++) {
            const a = bar.parts[i]!.box;
            const b = bar.parts[j]!.box;
            const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (across > 0.5 && down > 0.5) found.push(`${where}: ${bar.parts[i]!.selector} and ${bar.parts[j]!.selector} overlap by ${across.toFixed(1)}px`);
          }
      }
    }
    expect(found).toEqual([]);
  });

  test('the composer label on a booking event is never cut, from tablet to desk widths and on the iPhone', async ({ page }, info) => {
    await openDesk(page);
    await page.evaluate(() => window.__uplift!.store().openItem('evt_booking_reyes'));
    await expect(tid(page, 'item')).toHaveAttribute('data-item-id', 'evt_booking_reyes');
    // The field's own label always carries the whole sentence, for a screen reader.
    await expect(page.locator('label[for="uos-composer"]')).toHaveText('Write to UPLIFT AI about this booking event');
    const sizes = isPhone(info.project.name) ? [page.viewportSize()!] : [768, 1024, 1100, 1179, 1180, 1240, 1280, 1300, 1365, 1366, 1440].map((width) => ({ width, height: 800 }));
    const cut: string[] = [];
    for (const size of sizes) {
      if (!isPhone(info.project.name)) await page.setViewportSize(size);
      await nextFrame(page);
      const label = await page.evaluate(() => {
        const el = window.__uplift!.root.querySelector<HTMLElement>('.dock__about-text')!;
        const shown = el.getBoundingClientRect().width > 0;
        return { shown, text: (el.textContent ?? '').trim(), cut: shown && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) };
      });
      expect(label.text).toBe('UPLIFT AI about this booking event');
      if (label.cut) cut.push(`${size.width}×${size.height}`);
    }
    expect(cut, 'sizes where "UPLIFT AI about this booking event" ends in an ellipsis').toEqual([]);
  });
});

test.describe('Layout check', () => {
  test('catches a clipped button and a squeezed text column', async ({ page }) => {
    await openDesk(page);
    await page.evaluate(() => {
      const root = window.__uplift!.root;
      const view = root.querySelector('[data-testid="view"]')!;
      const row = document.createElement('div');
      row.setAttribute('style', 'display:grid;grid-template-columns:minmax(0,1fr) auto;width:290px');
      row.innerHTML = '<p>Words that wrap one or two to a line beside a wide button</p><button type="button" class="btn">Open appointment</button>';
      const clipped = document.createElement('div');
      clipped.setAttribute('style', 'display:grid;grid-template-columns:minmax(0,1fr) auto;width:300px');
      clipped.innerHTML = '<button type="button" class="btn btn--primary" data-testid="probe">Check in</button><p>Check-in is kept in UPLIFT OS. The booking app is not changed.</p>';
      view.prepend(row, clipped);
    });
    const problems = await layoutProblems(page);
    expect(problems.some((p) => /\[probe\].*is clipped/.test(p)), problems.join('\n')).toBe(true);
    expect(problems.some((p) => /squeezed/.test(p) && /OPEN APPOINTMENT|Open appointment/i.test(p)), problems.join('\n')).toBe(true);
  });
});
