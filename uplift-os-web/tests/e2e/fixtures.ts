/**
 * Shared browser-test setup. Every test runs with a network guard: any request that is not
 * the local file itself (or inline data) fails the test, so "no outbound calls" is checked
 * everywhere, not in one place.
 */
import { test as base, expect } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** UPLIFT_ARTIFACT points the suite at another build (e.g. a private copy made with `build.mjs --out`). */
export const ARTIFACT = pathToFileURL(path.resolve(process.env.UPLIFT_ARTIFACT || 'dist/uplift-os.html')).href;

export const PHOTO_EVENT_ID = 'evt_photo_vidal';
export const PHOTO_VISIT_ID = 'apt_1230_vidal';

interface Fixtures {
  outbound: string[];
  errors: string[];
}

export const test = base.extend<Fixtures>({
  outbound: [
    async ({ page }, use) => {
      const seen: string[] = [];
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('file:') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
        seen.push(url);
        return route.abort('blockedbyclient');
      });
      await use(seen);
      expect(seen, 'no request may leave this file').toEqual([]);
    },
    { auto: true },
  ],
  errors: [
    async ({ page }, use) => {
      const seen: string[] = [];
      page.on('pageerror', (e) => seen.push(String(e)));
      page.on('console', (m) => {
        if (m.type() === 'error') seen.push(m.text());
      });
      await use(seen);
      expect(seen, 'no script errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const tid = (scope: Page | Locator, id: string): Locator => scope.locator(`[data-testid="${id}"]`);

export function isPhone(projectName: string): boolean {
  return projectName.startsWith('iphone');
}

/** Open the desk workspace alone. The photo is delivered by the test, never on a timer. */
export async function openDesk(page: Page, query = ''): Promise<Locator> {
  const delay = /(^|&)aiDelay=/.test(query) ? '' : '&aiDelay=0';
  await page.goto(`${ARTIFACT}?view=app&arrival=manual${delay}${query ? `&${query}` : ''}`);
  const shell = tid(page, 'shell');
  await expect(shell).toHaveAttribute('data-ready', 'true');
  return shell;
}

export async function openSurface(page: Page, surface: 'website' | 'booking' | 'artist', query = ''): Promise<Locator> {
  await page.goto(`${ARTIFACT}?view=app&surface=${surface}${query ? `&${query}` : ''}`);
  const root = tid(page, 'surface');
  await expect(root).toHaveAttribute('data-ready', 'true');
  return root;
}

export async function deliverPhoto(page: Page): Promise<void> {
  await page.evaluate(() => window.__uplift!.deliverPhoto());
}

export async function outboundAttempts(page: Page): Promise<number> {
  return page.evaluate(() => window.__uplift!.getState().outboundAttempts);
}

/** Go to an everyday view the way a person would: through the navigation. */
export async function goTo(page: Page, view: 'today' | 'calendar' | 'inbox' | 'review'): Promise<void> {
  await tid(page, `nav-${view}`).first().click();
  await expect(tid(page, 'shell')).toHaveAttribute('data-view', view);
}

/** The element focused inside the workspace's shadow root, by test id or data-focus. */
export async function focusedHook(page: Page): Promise<{ testid: string | null; focus: string | null; tag: string | null }> {
  return page.evaluate(() => {
    let el: Element | null = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    if (!el) return { testid: null, focus: null, tag: null };
    return { testid: el.getAttribute('data-testid'), focus: el.getAttribute('data-focus'), tag: el.tagName.toLowerCase() };
  });
}

/** True when the element's box is fully inside the window. */
export async function inWindow(locator: Locator): Promise<boolean> {
  const box = await locator.boundingBox();
  if (!box) return false;
  const size = locator.page().viewportSize()!;
  return box.y >= 0 && box.x >= 0 && box.y + box.height <= size.height + 1 && box.x + box.width <= size.width + 1;
}
