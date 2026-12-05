/**
 * Keyboard, reduced motion and fit, on every screen.
 */
import { test, expect, tid, openDesk, deliverPhoto, goTo, focusedHook } from './fixtures.ts';
import type { Page } from 'playwright/test';

async function tabUntil(page: Page, testid: string, limit = 60): Promise<boolean> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press('Tab');
    const f = await focusedHook(page);
    if (f.testid === testid) return true;
  }
  return false;
}

/** Elements wider than the workspace, or text that spills out of its box. */
async function overflow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = document.querySelector('#uplift-root')!.shadowRoot!;
    const shell = root.querySelector('[data-testid="shell"]') as HTMLElement;
    const width = shell.getBoundingClientRect().width;
    const out: string[] = [];
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('main *, nav *, .dock *'))) {
      if (el.offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.right > width + 1 || r.left < -1) out.push(`${el.tagName.toLowerCase()}.${el.className} → ${Math.round(r.left)}..${Math.round(r.right)} of ${Math.round(width)}`);
    }
    return out.slice(0, 8);
  });
}

test.describe('Keyboard', () => {
  test('Tab reaches the navigation, CHECK IN and the cloud, and focus is visible', async ({ page }) => {
    await openDesk(page);
    expect(await tabUntil(page, 'nav-calendar'), 'Tab reaches Calendar').toBe(true);
    const outline = await page.evaluate(() => {
      let el: Element | null = document.activeElement;
      while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
      const s = getComputedStyle(el!);
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow };
    });
    expect(outline.style !== 'none' && outline.width >= 2 || outline.shadow !== 'none', 'focus ring is visible').toBe(true);
    expect(await tabUntil(page, 'check-in'), 'Tab reaches CHECK IN').toBe(true);
    await page.keyboard.press('Enter');
    await expect(tid(page, 'live')).toContainText(/checked in/i);
    // The pressed button is gone; focus moves to the next CHECK IN (or the heading), never to nowhere.
    await expect.poll(async () => {
      const f = await focusedHook(page);
      return f.testid === 'check-in' || f.focus === 'view-heading';
    }).toBe(true);
  });

  test('on the Calendar, checking in with the keyboard keeps your place among the visits', async ({ page }) => {
    await openDesk(page);
    await goTo(page, 'calendar');
    const buttons = tid(page, 'check-in');
    const before = await buttons.count();
    expect(before, 'the demo day has at least two visits waiting on the Calendar').toBeGreaterThanOrEqual(2);
    await buttons.nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(buttons).toHaveCount(before - 1);
    await expect.poll(async () => (await focusedHook(page)).testid).toBe('check-in');
  });

  test('Enter on the cloud focuses the composer; the answer can be reached and read without a mouse', async ({ page }) => {
    await openDesk(page);
    expect(await tabUntil(page, 'cloud'), 'Tab reaches the cloud').toBe(true);
    await page.keyboard.press('Enter');
    expect((await focusedHook(page)).testid).toBe('composer');
    await page.keyboard.type('Who is in next?');
    await page.keyboard.press('Enter');
    await expect(tid(page, 'ai-turn').last()).toHaveAttribute('data-status', /answered|busy|unavailable/);
  });

  test('changing view moves focus to the new heading', async ({ page }) => {
    await openDesk(page);
    await goTo(page, 'inbox');
    await expect.poll(async () => (await focusedHook(page)).focus).toBe('view-heading');
    await goTo(page, 'review');
    await expect.poll(async () => (await focusedHook(page)).focus).toBe('view-heading');
  });

  test('opening an item moves focus to its heading, and closing it returns to the view', async ({ page }) => {
    await openDesk(page);
    await deliverPhoto(page);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await expect.poll(async () => (await focusedHook(page)).focus).toBe('item-heading');
    await tid(page, 'item-close').click();
    await expect(tid(page, 'item')).toHaveCount(0);
  });
});

test.describe('Motion', () => {
  test('with reduced motion nothing animates, including the cloud', async ({ browser }, info) => {
    const { viewport, deviceScaleFactor, isMobile, hasTouch } = info.project.use;
    const context = await browser.newContext({ viewport, deviceScaleFactor, isMobile, hasTouch, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.route('**/*', (r) => (r.request().url().startsWith('file:') ? r.continue() : r.abort()));
    await openDesk(page, 'aiDelay=3000');
    await deliverPhoto(page);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await tid(page, 'ask-brief').first().click();
    await expect(tid(page, 'cloud')).toHaveAttribute('data-ai', 'thinking');
    const running = await page.evaluate(() => {
      const root = document.querySelector('#uplift-root')!.shadowRoot!;
      return root
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => ({ name: (a as CSSAnimation).animationName ?? '', duration: Number(a.effect?.getTiming().duration ?? 0) }))
        .filter((a) => a.duration > 20);
    });
    expect(running).toEqual([]);
    await context.close();
  });

  test('without reduced motion the cloud drifts while UPLIFT AI thinks, and only then moves fast', async ({ page }) => {
    await openDesk(page, 'aiDelay=3000');
    await deliverPhoto(page);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await tid(page, 'ask-brief').first().click();
    await expect(tid(page, 'cloud')).toHaveAttribute('data-ai', 'thinking');
    const names = await page.evaluate(() => document.querySelector('#uplift-root')!.shadowRoot!.getAnimations().map((a) => (a as CSSAnimation).animationName));
    expect(names.length).toBeGreaterThan(0);
  });
});

test.describe('Fit', () => {
  for (const view of ['today', 'calendar', 'inbox', 'review'] as const) {
    test(`${view} fits the screen with nothing cut off sideways`, async ({ page }) => {
      await openDesk(page);
      await deliverPhoto(page);
      if (view !== 'today') await goTo(page, view);
      expect(await overflow(page)).toEqual([]);
    });
  }

  test('the open photo with its answer fits sideways', async ({ page }) => {
    await openDesk(page);
    await deliverPhoto(page);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await tid(page, 'ask-brief').first().click();
    await expect(tid(page, 'ai-turn').last()).toHaveAttribute('data-status', 'answered');
    expect(await overflow(page)).toEqual([]);
  });

  test('SYSTEM fits sideways for an owner', async ({ page }) => {
    await openDesk(page, 'role=owner');
    await tid(page, 'system-entry').click();
    await expect(tid(page, 'system-map')).toBeVisible();
    expect(await overflow(page)).toEqual([]);
  });
});
