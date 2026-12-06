/**
 * The handoff page itself: every surface running side by side on one demo studio, the diagram,
 * the integration labels, the test results, what comes next and the footer.
 */
import { test, expect, tid, ARTIFACT } from './fixtures.ts';
import type { Locator, Page, TestInfo } from 'playwright/test';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

async function openHandoff(page: Page, url = ARTIFACT): Promise<void> {
  await page.goto(url);
  await expect(tid(page, 'handoff')).toBeVisible();
  await expect(tid(page, 'frame')).toHaveCount(5);
  await page.waitForFunction(() => !!window.__preview?.desk);
}

/* ---------- embedded results, swapped in a copy of the built file ---------- */

interface Row {
  file: string;
  name: string;
  project?: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  error: string | null;
  reason?: string | null;
}

function suite(tests: Row[]) {
  return {
    total: tests.length,
    passed: tests.filter((t) => t.status === 'passed').length,
    failed: tests.filter((t) => t.status === 'failed').length,
    skipped: tests.filter((t) => t.status === 'skipped').length,
    flaky: 0,
    exitCode: tests.some((t) => t.status === 'failed') ? 1 : 0,
    durationMs: 1500,
    files: new Set(tests.map((t) => t.file)).size,
    tests,
  };
}

const PASS_UNIT: Row[] = [
  { file: 'tests/unit/a.test.ts', name: 'one', status: 'passed', durationMs: 1, error: null },
  { file: 'tests/unit/a.test.ts', name: 'two', status: 'passed', durationMs: 1, error: null },
];
const PASS_E2E: Row[] = [
  { file: 'tests/e2e/a.spec.ts', name: 'one', project: 'desktop', status: 'passed', durationMs: 10, error: null },
  { file: 'tests/e2e/a.spec.ts', name: 'one', project: 'iphone-portrait', status: 'passed', durationMs: 10, error: null },
];

function resultsFixture(sourceHash: string | undefined, e2eRows: Row[] = PASS_E2E) {
  const unit = suite(PASS_UNIT);
  const e2e = { ...suite(e2eRows), projects: ['desktop', 'iphone-portrait', 'iphone-landscape'], note: null };
  return {
    ranAt: '2026-12-05T14:32:59.160Z',
    ...(sourceHash === undefined ? {} : { sourceHash }),
    durationMs: 40000,
    environment: { node: 'v22', typescript: '6', playwright: '1', browser: 'Chromium (headless)', platform: 'linux x64' },
    typecheck: { ok: true, errors: 0, firstErrors: [], durationMs: 1 },
    build: { ok: true, error: null },
    unit,
    e2e,
    ok: unit.failed === 0 && e2e.failed === 0,
  };
}

function embedded(html: string, id: string): { match: RegExp; value: unknown } {
  const match = new RegExp(`(<script type="application/json" id="${id}">)([\\s\\S]*?)(</script>)`);
  const found = match.exec(html);
  if (!found) throw new Error(`the built file has no #${id}`);
  return { match, value: JSON.parse(found[2]) };
}

/**
 * Write a copy of the built file with other test results (and, optionally, other build info)
 * embedded, so the rendering can be checked without touching handoff/test-results.json.
 */
function variant(info: TestInfo, name: string, make: (build: { builtAt: string; sourceHash?: string }) => unknown, builtAt = '2026-12-05T15:10:00.000Z'): string {
  let html = fs.readFileSync(fileURLToPath(ARTIFACT), 'utf8');
  const buildInfo = embedded(html, 'uplift-build-info');
  const build = { ...(buildInfo.value as { builtAt: string; sourceHash?: string }), builtAt };
  const results = embedded(html, 'uplift-test-results');
  const put = (re: RegExp, value: unknown) => {
    html = html.replace(re, (_whole, open: string, _old: string, close: string) => `${open}${JSON.stringify(value).replace(/</g, '\\u003c')}${close}`);
  };
  put(buildInfo.match, build);
  put(results.match, make(build));
  const out = info.outputPath(`${name}.html`);
  fs.writeFileSync(out, html);
  return pathToFileURL(out).href;
}

/** The diagram never draws narrower than this (handoff.css), about 0.68 of its own width. */
const DIAGRAM_MIN = 834;

/** The diagram region's scroll size, the SVG's drawn width, its own width (viewBox) and the height of one line of its text. */
async function diagramSize(region: Locator): Promise<{ scrollWidth: number; clientWidth: number; svgWidth: number; designWidth: number; lineHeight: number }> {
  return region.evaluate((el) => {
    const svg = el.querySelector('svg')!;
    const label = svg.querySelector('.dg__line')!.getBoundingClientRect();
    return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, svgWidth: svg.getBoundingClientRect().width, designWidth: svg.viewBox.baseVal.width, lineHeight: label.height };
  });
}

/** Key, name and label of every row in an integration list that carries a row key. */
async function integrationRows(rows: Locator): Promise<Map<string, { name: string; label: string }>> {
  const list = await rows.evaluateAll((els) =>
    els.map((el) => ({
      key: el.getAttribute('data-integration') ?? '',
      name: (el.querySelector('th, b')?.textContent ?? '').trim(),
      label: (el.querySelector('[data-testid="integration-label"], [data-testid="integration"]')?.textContent ?? '').trim(),
    })),
  );
  return new Map(list.map((r) => [r.key, { name: r.name, label: r.label }]));
}

test.describe('Handoff page', () => {
  test('all five surfaces are mounted and running, desktop and iPhone side by side', async ({ page }) => {
    await openHandoff(page);
    for (const id of ['desk-desktop', 'desk-phone', 'website', 'booking', 'artist']) {
      const host = page.locator(`[data-testid="frame-host"][data-frame="${id}"]`);
      await expect(host).toBeAttached();
      expect(await host.evaluate((el) => !!el.shadowRoot && el.shadowRoot.childElementCount > 0), `${id} is mounted`).toBe(true);
    }
    await expect(tid(page, 'shell')).toHaveCount(2);
    await expect(tid(page, 'shell').first()).toHaveAttribute('data-ready', 'true');
  });

  test('the desk frames share one studio: a draft queued on the iPhone is in Review on the desk computer', async ({ page }) => {
    await openHandoff(page);
    await page.evaluate(() => window.__preview!.deliverPhoto());
    const queued = await page.evaluate(async () => {
      const phone = window.__preview!.phone!;
      await phone.store().openItem('evt_photo_vidal');
      await phone.store().askForBrief();
      await new Promise((r) => setTimeout(r, 1600));
      const turn = phone.getState().turns.find((t) => t.status === 'answered');
      if (!turn) return null;
      await phone.store().queueDraft(turn.id);
      return phone.getState().proposals.find((p) => p.status === 'queued' && p.sourceEventId === 'evt_photo_vidal')?.id ?? null;
    });
    expect(queued).toBeTruthy();
    await expect.poll(() => page.evaluate((id) => window.__preview!.desk!.getState().proposals.some((p) => p.id === id), queued)).toBe(true);
  });

  test('the role control switches both desk frames, and SYSTEM appears only for the owner', async ({ page }) => {
    await openHandoff(page);
    await expect(tid(page, 'system-entry')).toHaveCount(0);
    await tid(page, 'control-role').getByRole('radio', { name: 'Owner' }).check();
    await expect(tid(page, 'shell').first()).toHaveAttribute('data-role', 'owner');
    await expect(tid(page, 'shell').nth(1)).toHaveAttribute('data-role', 'owner');
    expect(await tid(page, 'system-entry').count()).toBeGreaterThanOrEqual(1);
  });

  test('busy UPLIFT AI does not blank Today in either frame', async ({ page }) => {
    await openHandoff(page);
    await tid(page, 'control-ai').getByRole('radio', { name: 'Busy' }).check();
    await expect(tid(page, 'cloud').first()).toHaveAttribute('data-ai', 'busy');
    await expect(tid(page, 'next-visit').first()).toBeVisible();
    await expect(tid(page, 'next-visit').nth(1)).toBeAttached();
  });

  test('CHECK IN on Today in the desk frame turns the artist calendar to that client’s artist, shows her here and says why; NOT HERE YET on the iPhone does the same', async ({ page }) => {
    const frame = (id: string) => page.locator(`[data-testid="frame-host"][data-frame="${id}"]`);
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      const where = `${width}×${height}`;
      await page.setViewportSize({ width, height });
      await openHandoff(page);
      await expect(tid(page, 'handoff')).toContainText('Check in Rae Okafor on Today and Jun’s calendar shows her here.');
      const desk = frame('desk-desktop');
      const artist = frame('artist');
      const calendar = tid(artist, 'surface');
      await expect(calendar, `${where}: the artist calendar opens on Mika’s day`).toHaveAttribute('data-artist', 'Mika');
      await expect(calendar).toHaveAttribute('data-ready', 'true');

      // Today's CHECK IN is for Rae Okafor's 11:00 helix piercing, with Jun.
      const checkIn = tid(tid(desk, 'next-visit'), 'check-in');
      await expect(checkIn).toHaveAttribute('data-visit-id', 'apt_1100_okafor');
      await checkIn.click();

      await expect(calendar, `${where}: the calendar turns to Jun’s day`).toHaveAttribute('data-artist', 'Jun');
      await expect(artist.locator('[data-testid="artist-picker"][aria-pressed="true"]')).toHaveAttribute('data-artist', 'Jun');
      const next = tid(artist, 'artist-next');
      await expect(next).toHaveAttribute('data-visit-id', 'apt_1100_okafor');
      await expect(next).toHaveAttribute('data-status', 'arrived');
      await expect(next).toContainText('Rae Okafor is here.');
      await expect(artist.locator('[role="status"]')).toHaveText('Showing Jun’s day: Rae Okafor was checked in at the desk.');
      expect(await page.evaluate(() => window.__preview!.desk!.getState().outboundAttempts)).toBe(0);
    }

    // Looking at Mika's day again, NOT HERE YET in the iPhone desk frame turns it back to Jun's.
    await tid(frame('artist'), 'artist-picker').filter({ hasText: 'Mika' }).click();
    await expect(tid(frame('artist'), 'surface')).toHaveAttribute('data-artist', 'Mika');
    await page.waitForTimeout(900); // a new press, not the second half of a double press
    const notHere = frame('desk-phone').locator('[data-testid="not-here-yet"][data-visit-id="apt_1100_okafor"]').first();
    await notHere.click();
    await expect(tid(frame('artist'), 'surface')).toHaveAttribute('data-artist', 'Jun');
    await expect(tid(frame('artist'), 'artist-next')).toHaveAttribute('data-status', 'expected');
    await expect(frame('artist').locator('[role="status"]')).toHaveText('Showing Jun’s day: Rae Okafor is not checked in any more. The desk took the check-in back.');
  });

  test('in Connection trouble the photo does not come through the unconfirmed studio line, and the page says why instead of showing nothing', async ({ page }) => {
    await openHandoff(page);
    const note = tid(page, 'control-photo-note');
    await expect(note).toHaveText('');
    await tid(page, 'control-role').getByRole('radio', { name: 'Owner' }).check();
    // On a normal day the photo can arrive, and delivering it again keeps it once.
    const scenarioNote = tid(page, 'control-scenario-note');
    await expect(scenarioNote).toContainText('Delivering the photo again sends the same source ID, so it is kept once.');
    await tid(page, 'control-scenario').selectOption('stale');
    await expect(tid(page, 'handoff')).toContainText('The studio line is not confirmed, so the photo does not come through.');
    // Nothing arrives here, so nothing is kept: the note does not say it is kept once.
    await expect(scenarioNote).toHaveText('Several connections are stale, offline or unknown. The studio line is not confirmed, so the photo does not come through.');
    await expect(scenarioNote).not.toContainText('kept once');
    await tid(page, 'control-photo').click();
    await expect(scenarioNote).not.toContainText('kept once');
    await expect(note).toHaveAttribute('role', 'status');
    await expect(note).toHaveText(
      'Nothing arrived. The studio line is not confirmed and its reader on the Studio iMac has been queued since 10:02 AM, so the photo sent to it does not come through. Today tells the desk to check the studio phone.',
    );
    const desk = page.locator('[data-testid="frame-host"][data-frame="desk-desktop"]');
    await expect(desk.locator('[data-testid="intake-row"][data-event-id="evt_photo_vidal"]')).toHaveCount(0);
    await expect(tid(desk, 'notice').filter({ hasText: 'Check the studio phone' })).toHaveCount(1);
    // SYSTEM agrees: the studio line was never checked and nothing came through it.
    await tid(desk, 'system-entry').first().click();
    await expect(desk.locator('[data-testid="connection"][data-connection-id="con_studio_line"]')).toContainText('Never checked. No events yet.');
    await expect(desk.locator('[data-testid="system-event"][data-event-id="evt_photo_vidal"]')).toHaveCount(0);

    // Start over on a normal day: the note goes, and the photo arrives in Today as before.
    await tid(page, 'control-scenario').selectOption('default');
    await expect(note).toHaveText('');
    await tid(page, 'control-photo').click();
    await expect(note).toHaveText('');
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', 'evt_photo_vidal');
  });

  test('on Empty day the rest of the studio does not tell the reader to check in a client who is not booked', async ({ page }) => {
    await openHandoff(page);
    const words = tid(page, 'studio-words');
    await expect(words).toContainText('Check in Rae Okafor on Today and Jun’s calendar shows her here.');
    await tid(page, 'control-scenario').selectOption('empty');
    await expect(tid(page, 'control-scenario-note')).toContainText('Nothing booked, nothing arrived');
    await expect(words).toContainText('On a normal day, check in a client on Today and their artist’s calendar shows them here');
    await expect(words).toContainText('Today nothing is booked.');
    await expect(words).not.toContainText('Rae Okafor');
    // Nothing to check in on Today, as the words say.
    const desk = page.locator('[data-testid="frame-host"][data-frame="desk-desktop"]');
    await expect(tid(desk, 'shell')).toHaveAttribute('data-ready', 'true');
    await expect(tid(desk, 'check-in')).toHaveCount(0);
    // Back on a normal day, the concrete sentence returns.
    await tid(page, 'control-scenario').selectOption('default');
    await expect(words).toContainText('Check in Rae Okafor on Today and Jun’s calendar shows her here.');
  });

  test('the diagram names the three internals and the blocked outbound path', async ({ page }) => {
    await openHandoff(page);
    const svg = page.locator('svg.dg');
    await expect(svg).toBeVisible();
    for (const name of ['Brain', 'Motherboard', 'UPLIFT AI', 'Outbound']) await expect(svg).toContainText(name);
  });

  test('the diagram can be read on an iPhone: it keeps a readable size, scrolls sideways in a labelled region, and is also written out', async ({ page }, info) => {
    await openHandoff(page);
    const region = tid(page, 'diagram');
    await expect(region).toHaveAttribute('role', 'region');
    await expect(region).toHaveAttribute('aria-label', /diagram/i);
    // The relationships are written out as visible text, at every size.
    const words = tid(page, 'diagram-words');
    await words.scrollIntoViewIfNeeded();
    await expect(words).toBeVisible();
    // Requests and messages both, named with the desk's one word for the booking channel (src/ui/words.ts).
    await expect(words).toContainText('The booking page sends visit requests and messages into Motherboard, and each reaches the front desk as a booking event.');
    await expect(words).toContainText('blocked and not built');

    const size = await diagramSize(region);
    expect(size.svgWidth, `the diagram keeps at least ${DIAGRAM_MIN}px, about 0.68 of its design size`).toBeGreaterThanOrEqual(DIAGRAM_MIN);
    expect(size.svgWidth / size.designWidth, 'the diagram is never drawn below about 0.68 of its size').toBeGreaterThanOrEqual(0.68);
    expect(size.lineHeight, 'diagram text is at least 9px tall').toBeGreaterThanOrEqual(9);
    if (info.project.name === 'desktop') {
      expect(size.scrollWidth, 'no sideways scrolling on a wide screen').toBeLessThanOrEqual(size.clientWidth + 1);
      await expect(page.locator('.ho-diagram__hint')).toBeHidden();
    } else {
      // Both iPhone sizes: the region is narrower than the diagram, so it scrolls and says so.
      expect(size.clientWidth).toBeLessThan(DIAGRAM_MIN);
      expect(size.scrollWidth, 'the region scrolls sideways').toBeGreaterThan(size.clientWidth);
      await expect(page.locator('.ho-diagram__hint')).toBeVisible();
      // Scrolling the region moves the diagram, not the page.
      await region.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
      expect(await region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    }
  });

  test('at every window width the diagram keeps its size; the hint shows exactly when there is at least a whole pixel to scroll', async ({ page }) => {
    await openHandoff(page);
    const region = tid(page, 'diagram');
    const hint = page.locator('.ho-diagram__hint');
    // 640 and 768 were scaled to about 0.49 and 0.58 before. 913 and 914 sit either side of the
    // point where the region is a whole pixel narrower than the diagram; at 899 the hint once
    // showed with nothing to scroll.
    for (const width of [390, 640, 768, 844, 890, 898, 899, 900, 910, 912, 913, 914, 915, 920, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await region.scrollIntoViewIfNeeded();
      const size = await diagramSize(region);
      expect(size.svgWidth, `${width}: the diagram keeps at least ${DIAGRAM_MIN}px`).toBeGreaterThanOrEqual(DIAGRAM_MIN);
      expect(size.svgWidth / size.designWidth, `${width}: the diagram is never drawn below about 0.68 of its size`).toBeGreaterThanOrEqual(0.68);
      expect(size.lineHeight, `${width}: diagram text is at least 9px tall`).toBeGreaterThanOrEqual(9);
      // How far the region really scrolls, measured by scrolling it to the end.
      const scrolled = await region.evaluate((el) => {
        el.scrollTo({ left: el.scrollWidth });
        const left = el.scrollLeft;
        el.scrollTo({ left: 0 });
        return left;
      });
      if (size.clientWidth < DIAGRAM_MIN - 1) {
        expect(size.scrollWidth, `${width}: a region narrower than the diagram scrolls sideways`).toBeGreaterThan(size.clientWidth);
      }
      if (scrolled >= 1) {
        await expect(hint, `${width}: the region scrolls ${scrolled}px, so the hint is shown`).toBeVisible();
      } else {
        expect(size.scrollWidth, `${width}: nothing to scroll`).toBeLessThanOrEqual(size.clientWidth + 1);
        await expect(hint, `${width}: no hint when there is not a whole pixel to scroll (${scrolled}px)`).toBeHidden();
      }
    }
  });

  test('a screen reader hears the diagram’s description once: the image has a name and no description, and the caption is read after it', async ({ page }) => {
    await openHandoff(page);
    const svg = page.locator('svg.dg');
    const words = tid(page, 'diagram-words');
    await expect(svg).toHaveAttribute('role', 'img');
    await expect(svg).toHaveAccessibleName('How UPLIFT OS fits together');
    await expect(svg).not.toHaveAttribute('aria-describedby');
    await expect(svg.locator('desc')).toHaveCount(0);
    await expect(svg).toHaveAccessibleDescription('');
    // The region's own name does not repeat the image's.
    await expect(tid(page, 'diagram')).not.toHaveAccessibleName(/fits together/i);

    // In the whole accessibility tree the caption's text is exposed exactly once: as the text of
    // the visible caption, not again as any name or description.
    const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
    const caption = flat(await words.innerText());
    expect(caption.length).toBeGreaterThan(200);
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as {
      nodes: Array<{ ignored?: boolean; role?: { value?: string }; name?: { value?: string }; description?: { value?: string } }>;
    };
    const exposed = nodes
      .filter((n) => !n.ignored && n.role?.value !== 'InlineTextBox')
      .flatMap((n) => [
        { role: n.role?.value, as: 'name', text: n.name?.value },
        { role: n.role?.value, as: 'description', text: n.description?.value },
      ])
      .filter((t) => typeof t.text === 'string' && flat(t.text).includes(caption.slice(0, 80)));
    expect(exposed.map((t) => `${t.role} ${t.as}`)).toEqual(['StaticText name']);
    expect(flat(exposed[0]!.text!)).toBe(caption);

    // Chrome's own computation, not Playwright's: the image node has the title as its name and an
    // empty description. (With aria-labelledby pointing at the <title>, Chrome also used the title
    // as the description, so the name was read twice; toHaveAccessibleDescription('') missed it.)
    const images = nodes.filter((n) => !n.ignored && n.role?.value === 'image' && /fits together/.test(n.name?.value ?? ''));
    expect(images.map((n) => n.name?.value)).toEqual(['How UPLIFT OS fits together']);
    expect(images[0]!.description?.value ?? '', 'the image has no description of its own').toBe('');
    // The name is exposed once: no other node carries it as a name or description.
    const named = nodes
      .filter((n) => !n.ignored && n.role?.value !== 'InlineTextBox')
      .flatMap((n) => [n.name?.value, n.description?.value])
      .filter((text) => typeof text === 'string' && text.includes('How UPLIFT OS fits together'));
    expect(named).toEqual(['How UPLIFT OS fits together']);
  });

  test('the diagram shows that the artist calendar reads arrivals from Motherboard, on a path that crosses no box and no label', async ({ page }) => {
    await openHandoff(page);
    const edge = page.locator('svg.dg [data-edge="motherboard-artist"]');
    await expect(edge).toHaveCount(1);
    await expect(edge.locator('text')).toHaveText('arrivals, read only');
    await expect(edge.locator('path')).toHaveAttribute('marker-end', 'url(#dg-arrow)');
    await expect(edge.locator('path')).not.toHaveAttribute('marker-start');

    const geometry = await page.locator('svg.dg').evaluate((svg) => {
      const d = svg.querySelector('[data-edge="motherboard-artist"] path')!.getAttribute('d')!;
      const points = [...d.matchAll(/[ML]\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
      const boxes = [...svg.querySelectorAll('.dg__box')].map((g) => {
        const r = g.querySelector('rect')!;
        return { name: g.querySelector('.dg__title')!.textContent!.trim(), x: Number(r.getAttribute('x')), y: Number(r.getAttribute('y')), w: Number(r.getAttribute('width')), h: Number(r.getAttribute('height')) };
      });
      const own = svg.querySelector('[data-edge="motherboard-artist"] text');
      const labels = [...svg.querySelectorAll('text')]
        .filter((t) => t !== own && !t.closest('.dg__box') && t.textContent!.trim())
        .map((t) => {
          const b = (t as SVGTextElement).getBBox();
          return { name: t.textContent!.trim(), x: b.x, y: b.y, w: b.width, h: b.height };
        });
      const ownBox = (own as SVGTextElement).getBBox();
      const view = svg.viewBox.baseVal;
      return { points, boxes, labels, own: { x: ownBox.x, y: ownBox.y, w: ownBox.width, h: ownBox.height }, view: { x: view.x, y: view.y, w: view.width, h: view.height } };
    });
    const { points, boxes, labels, own, view } = geometry;
    expect(points.length).toBeGreaterThanOrEqual(2);

    type Rect = { name: string; x: number; y: number; w: number; h: number };
    // Does the axis-aligned segment a–b pass through the rectangle (grown by `pad`)?
    const crosses = (a: { x: number; y: number }, b: { x: number; y: number }, r: Rect, pad: number): boolean => {
      const [x1, x2] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
      const [y1, y2] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      return x2 > r.x - pad && x1 < r.x + r.w + pad && y2 > r.y - pad && y1 < r.y + r.h + pad;
    };
    const start = points[0]!;
    const end = points[points.length - 1]!;
    const motherboard = boxes.find((b) => b.name === 'Motherboard')!;
    const artist = boxes.find((b) => b.name === 'Artist calendar')!;
    expect(start.x, 'it leaves from the Motherboard box').toBe(motherboard.x + motherboard.w);
    expect(start.y).toBeGreaterThan(motherboard.y);
    expect(start.y).toBeLessThan(motherboard.y + motherboard.h);
    expect(end.x, 'it arrives at the artist calendar').toBeGreaterThan(artist.x);
    expect(end.x).toBeLessThan(artist.x + artist.w);
    expect(artist.y - end.y, 'the arrow stops at the box edge').toBeGreaterThanOrEqual(0);
    expect(artist.y - end.y).toBeLessThanOrEqual(3);

    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      expect(a.x === b.x || a.y === b.y, `segment ${i} is straight across or straight up and down`).toBe(true);
      for (const box of boxes) {
        // Inside every box, its own two ends included, the line never goes.
        expect(crosses(a, b, box, -1), `segment ${i} crosses the ${box.name} box`).toBe(false);
      }
      for (const label of labels) expect(crosses(a, b, label, 4), `segment ${i} crosses the label “${label.name}”`).toBe(false);
      for (const p of [a, b]) {
        expect(p.x >= view.x + 8 && p.x <= view.x + view.w - 8 && p.y >= view.y + 8 && p.y <= view.y + view.h - 8, `point ${p.x},${p.y} sits inside the drawing`).toBe(true);
      }
    }
    // Its own label touches no box, no other label and the drawing's edge.
    for (const r of [...boxes, ...labels]) {
      const apart = own.x + own.w < r.x || own.x > r.x + r.w || own.y + own.h < r.y || own.y > r.y + r.h;
      expect(apart, `the label “arrivals, read only” overlaps ${r.name}`).toBe(true);
    }
    expect(own.y).toBeGreaterThan(view.y);

    // The same relationship, in words, under the diagram and in the Integrations table.
    const sentence = 'The artist calendar reads arrivals from Motherboard, read only.';
    await expect(tid(page, 'diagram-words')).toContainText(sentence);
    await expect(tid(page, 'integrations').locator('tr[data-integration="surface-artist"]')).toContainText(sentence);
  });

  test('the diagram shows that the booking page reads busy times from Brain, read only, on a path that crosses no box, no label and no other edge', async ({ page }) => {
    await openHandoff(page);
    const edge = page.locator('svg.dg [data-edge="brain-booking"]');
    await expect(edge).toHaveCount(1);
    await expect(edge.locator('text')).toHaveText('busy times, read only');
    // One way, from Brain to the booking page: read only.
    await expect(edge.locator('path')).toHaveAttribute('marker-end', 'url(#dg-arrow)');
    await expect(edge.locator('path')).not.toHaveAttribute('marker-start');

    const geometry = await page.locator('svg.dg').evaluate((svg) => {
      const pointsOf = (d: string) => [...d.matchAll(/[ML]\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
      const mine = svg.querySelector('[data-edge="brain-booking"] path')!;
      const points = pointsOf(mine.getAttribute('d')!);
      const others = [...svg.querySelectorAll('path')].filter((p) => p !== mine && !p.closest('defs')).map((p) => pointsOf(p.getAttribute('d')!));
      const boxes = [...svg.querySelectorAll('.dg__box')].map((g) => {
        const r = g.querySelector('rect')!;
        return { name: g.querySelector('.dg__title')!.textContent!.trim(), x: Number(r.getAttribute('x')), y: Number(r.getAttribute('y')), w: Number(r.getAttribute('width')), h: Number(r.getAttribute('height')) };
      });
      const own = svg.querySelector('[data-edge="brain-booking"] text');
      const labels = [...svg.querySelectorAll('text')]
        .filter((t) => t !== own && !t.closest('.dg__box') && t.textContent!.trim())
        .map((t) => {
          const b = (t as SVGTextElement).getBBox();
          return { name: t.textContent!.trim(), x: b.x, y: b.y, w: b.width, h: b.height };
        });
      const ownBox = (own as SVGTextElement).getBBox();
      const view = svg.viewBox.baseVal;
      return { points, others, boxes, labels, own: { x: ownBox.x, y: ownBox.y, w: ownBox.width, h: ownBox.height }, view: { x: view.x, y: view.y, w: view.width, h: view.height } };
    });
    const { points, others, boxes, labels, own, view } = geometry;
    expect(points.length).toBeGreaterThanOrEqual(2);
    type P = { x: number; y: number };
    type Rect = { name: string; x: number; y: number; w: number; h: number };
    const crosses = (a: P, b: P, r: Rect, pad: number): boolean => {
      const [x1, x2] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
      const [y1, y2] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      return x2 > r.x - pad && x1 < r.x + r.w + pad && y2 > r.y - pad && y1 < r.y + r.h + pad;
    };
    // Do segments a–b and c–d meet (touching counts)?
    const side = (p: P, q: P, r: P) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
    const within = (p: P, q: P, r: P) => Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) && Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
    const meet = (a: P, b: P, c: P, d: P): boolean => {
      const [d1, d2, d3, d4] = [side(c, d, a), side(c, d, b), side(a, b, c), side(a, b, d)];
      if (d1 !== d2 && d3 !== d4 && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0) return true;
      return (d1 === 0 && within(c, d, a)) || (d2 === 0 && within(c, d, b)) || (d3 === 0 && within(a, b, c)) || (d4 === 0 && within(a, b, d));
    };

    const start = points[0]!;
    const end = points[points.length - 1]!;
    const brain = boxes.find((b) => b.name === 'Brain')!;
    const booking = boxes.find((b) => b.name === 'Booking page')!;
    expect(start.y, 'it leaves from the top of the Brain box').toBe(brain.y);
    expect(start.x).toBeGreaterThan(brain.x);
    expect(start.x).toBeLessThan(brain.x + brain.w);
    expect(end.x, 'it arrives at the booking page').toBeGreaterThan(booking.x);
    expect(end.x).toBeLessThan(booking.x + booking.w);
    expect(booking.y - end.y, 'the arrow stops at the box edge').toBeGreaterThanOrEqual(0);
    expect(booking.y - end.y).toBeLessThanOrEqual(3);

    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      expect(a.x === b.x || a.y === b.y, `segment ${i} is straight across or straight up and down`).toBe(true);
      for (const box of boxes) expect(crosses(a, b, box, -1), `segment ${i} crosses the ${box.name} box`).toBe(false);
      for (const label of labels) expect(crosses(a, b, label, 4), `segment ${i} crosses the label “${label.name}”`).toBe(false);
      for (const other of others) {
        for (let j = 1; j < other.length; j++) {
          expect(meet(a, b, other[j - 1]!, other[j]!), `segment ${i} meets the edge ${JSON.stringify(other)}`).toBe(false);
        }
      }
      for (const p of [a, b]) {
        expect(p.x >= view.x + 8 && p.x <= view.x + view.w - 8 && p.y >= view.y + 8 && p.y <= view.y + view.h - 8, `point ${p.x},${p.y} sits inside the drawing`).toBe(true);
      }
    }
    for (const r of [...boxes, ...labels]) {
      const apart = own.x + own.w < r.x || own.x > r.x + r.w || own.y + own.h < r.y || own.y > r.y + r.h;
      expect(apart, `the label “busy times, read only” overlaps ${r.name}`).toBe(true);
    }
    expect(own.y).toBeGreaterThan(view.y);

    // The same relationship, in words, under the diagram and in the Integrations table.
    const sentence = 'The booking page works out open times from the visits booked in Brain, read only. No names, contacts or notes reach the page.';
    await expect(tid(page, 'diagram-words')).toContainText(sentence);
    await expect(tid(page, 'integrations').locator('tr[data-integration="surface-booking"]')).toContainText(sentence);
  });

  test('the booking page’s words say the desk drafts a reply for Review and the booking app confirms the request; UPLIFT OS does not book', async ({ page }) => {
    await openHandoff(page);
    const facts = tid(page, 'facts-booking');
    await expect(facts).toContainText('A request is not a booking. The desk sees it and UPLIFT AI drafts a reply for Review; the request is confirmed in the booking app. UPLIFT OS does not book.');
    await expect(facts).not.toContainText('the desk confirms it');
    const row = tid(page, 'integrations').locator('tr[data-integration="surface-booking"]');
    await expect(row).toContainText('The desk sees it and UPLIFT AI drafts a reply for Review. A request is confirmed in the booking app. UPLIFT OS does not book.');
    await expect(row).not.toContainText('to answer');
  });

  test('the Integrations table and SYSTEM say the healed piercing check needs no booking and that the message offered instead is about it, and nothing on the page says it can be booked', async ({ page }) => {
    await openHandoff(page);
    const table = tid(page, 'integrations');
    const website = 'The healed piercing check needs no booking: in place of BOOK its row says so and offers MESSAGE THE STUDIO, which opens a message about it.';
    const booking = 'The healed piercing check needs no booking: the page says so and offers a message about it instead, with no times and no request.';
    await expect(table.locator('tr[data-integration="surface-website"]')).toContainText(website);
    await expect(table.locator('tr[data-integration="surface-booking"]')).toContainText(booking);
    // The page's own words never invite booking one, outside the frames.
    const words = await page.evaluate(() => document.getElementById('uplift-root')!.shadowRoot?.textContent ?? document.body.textContent ?? '');
    expect(words).not.toMatch(/book (?:a )?healed|healed[^.]*(?:can be|is) booked/i);
    await tid(page, 'control-role').getByRole('radio', { name: 'Owner' }).check();
    const desk = page.locator('[data-testid="frame-host"][data-frame="desk-desktop"]');
    await expect(tid(desk, 'shell')).toHaveAttribute('data-role', 'owner');
    await tid(desk, 'system-entry').first().click();
    await expect(tid(desk, 'shell')).toHaveAttribute('data-view', 'system');
    await expect(desk.locator('li.sys-int__row[data-integration="surface-website"]')).toContainText(website);
    await expect(desk.locator('li.sys-int__row[data-integration="surface-booking"]')).toContainText(booking);
  });

  test('every integration is labeled CONNECTED, DEMO or BLOCKED, and nothing claims CONNECTED', async ({ page }) => {
    await openHandoff(page);
    const labels = (await tid(page, 'integration-label').allTextContents()).map((l) => l.trim());
    expect(labels.length).toBeGreaterThanOrEqual(6);
    for (const l of labels) expect(['CONNECTED', 'DEMO', 'BLOCKED']).toContain(l);
    expect(labels).toContain('BLOCKED');
    expect(labels).not.toContain('CONNECTED');
    await expect(tid(page, 'integrations')).toContainText('artist.uplifttattoo.app');
  });

  test('the live sites, prepaid cards and payments each have their own label', async ({ page }) => {
    await openHandoff(page);
    const rows = await integrationRows(tid(page, 'integrations').locator('tr[data-integration]'));
    expect(rows.get('live-website')).toEqual({ name: 'Live website and booking page', label: 'BLOCKED' });
    expect(rows.get('live-artist')?.label).toBe('BLOCKED');
    expect(rows.get('prepaid-cards')).toEqual({ name: 'Prepaid cards on the booking page', label: 'DEMO' });
    expect(rows.get('payments')).toEqual({ name: 'Payments', label: 'BLOCKED' });
    expect(rows.get('surface-website')?.label).toBe('DEMO');
    expect(rows.get('surface-booking')?.label).toBe('DEMO');
    expect(rows.get('surface-artist')?.label).toBe('DEMO');
    // Motherboard stays one row: every connection and device in it is demo data.
    expect(rows.get('motherboard')?.label).toBe('DEMO');
  });

  test('the handoff table and SYSTEM give every shared row the same label', async ({ page }) => {
    await openHandoff(page);
    const table = await integrationRows(tid(page, 'integrations').locator('tr[data-integration]'));

    // SYSTEM is owner-only.
    await tid(page, 'control-role').getByRole('radio', { name: 'Owner' }).check();
    const desk = page.locator('[data-testid="frame-host"][data-frame="desk-desktop"]');
    await expect(tid(desk, 'shell')).toHaveAttribute('data-role', 'owner');
    await tid(desk, 'system-entry').first().click();
    await expect(tid(desk, 'shell')).toHaveAttribute('data-view', 'system');
    const system = await integrationRows(desk.locator('li.sys-int__row[data-integration]'));

    const shared = [...table.keys()].filter((key) => system.has(key));
    for (const key of ['surface-website', 'surface-booking', 'prepaid-cards', 'surface-artist', 'live-website', 'live-artist', 'payments', 'brain', 'uplift-ai', 'outbound']) {
      expect(shared, `${key} is on both screens`).toContain(key);
    }
    for (const key of shared) {
      expect(system.get(key)!.label, `${key} has the same label on both screens`).toBe(table.get(key)!.label);
    }
    // The studio's surfaces also carry the same names on both screens.
    for (const key of ['surface-website', 'surface-booking', 'prepaid-cards', 'surface-artist', 'live-website', 'live-artist', 'payments']) {
      expect(system.get(key)!.name, `${key} has the same name on both screens`).toBe(table.get(key)!.name);
    }
  });

  test('the test results section and the footer are present', async ({ page }) => {
    await openHandoff(page);
    expect((await tid(page, 'results').count()) + (await tid(page, 'results-missing').count())).toBe(1);
    await expect(page.locator('.ho-foot')).toHaveText('PRIVATE DESIGN HANDOFF / LOCAL BUILD ONLY');
  });

  test('the results embedded in this file are judged by the code they ran on, not by the clock', async ({ page }) => {
    await openHandoff(page);
    const { results, build } = await page.evaluate(() => ({
      results: JSON.parse(document.getElementById('uplift-test-results')!.textContent || 'null') as { sourceHash?: string } | null,
      build: JSON.parse(document.getElementById('uplift-build-info')!.textContent || 'null') as { sourceHash?: string } | null,
    }));
    expect(build?.sourceHash, 'the build records the fingerprint of its code').toMatch(/^[0-9a-f]{16}$/);
    if (!results) {
      await expect(tid(page, 'results-missing')).toBeVisible();
      return;
    }
    const current = !!results.sourceHash && results.sourceHash === build?.sourceHash;
    await expect(tid(page, 'results')).toHaveAttribute('data-current', String(current));
    await expect(tid(page, 'results-stale')).toHaveCount(current ? 0 : 1);
    await expect(tid(page, 'results')).not.toContainText('when this file was built');
  });

  test('results from the same code say when the checks ran and when this file was built, separately', async ({ page }, info) => {
    await openHandoff(page, variant(info, 'current', (build) => resultsFixture(build.sourceHash)));
    const results = tid(page, 'results');
    await expect(results).toHaveAttribute('data-current', 'true');
    await expect(tid(page, 'results-stale')).toHaveCount(0);
    await expect(tid(page, 'results-ran')).toHaveText('Dec 5, 2026, 2:32 PM UTC');
    await expect(tid(page, 'results-built')).toHaveText('Dec 5, 2026, 3:10 PM UTC, from the same code the checks ran on');
    await expect(tid(page, 'results-lead')).toHaveText('Every check passed.');
    await expect(results).not.toContainText('when this file was built');
  });

  test('results from an earlier version of the code carry a visible warning', async ({ page }, info) => {
    for (const [name, hash] of [
      ['other-code', '0123456789abcdef'],
      ['no-fingerprint', undefined],
    ] as const) {
      await openHandoff(page, variant(info, name, () => resultsFixture(hash)));
      const warning = tid(page, 'results-stale');
      await warning.scrollIntoViewIfNeeded();
      await expect(warning, name).toBeVisible();
      await expect(warning).toContainText('These results are from an earlier version of the code.');
      await expect(warning).toContainText('npm run handoff');
      await expect(tid(page, 'results')).toHaveAttribute('data-current', 'false');
      await expect(tid(page, 'results-ran')).toHaveText('Dec 5, 2026, 2:32 PM UTC');
      await expect(tid(page, 'results-built')).toHaveText('Dec 5, 2026, 3:10 PM UTC');
    }
  });

  test('skipped tests are counted and explained, never rounded up to every check passing', async ({ page }, info) => {
    const rows: Row[] = [
      ...PASS_E2E,
      { file: 'tests/e2e/a.spec.ts', name: 'one', project: 'iphone-landscape', status: 'skipped', durationMs: 0, error: null, reason: 'covered on a short screen' },
    ];
    await openHandoff(page, variant(info, 'skipped', (build) => resultsFixture(build.sourceHash, rows)));
    await expect(tid(page, 'results-e2e')).toContainText('2 of 3 passed, 1 skipped');
    await expect(tid(page, 'results-lead')).toHaveText('No check failed. 1 test was skipped.');
    const skipped = tid(page, 'results-skipped');
    await expect(skipped).toContainText('Skipped tests (1)');
    await skipped.locator('summary').click();
    await expect(skipped).toContainText('Skipped: covered on a short screen.');
  });

  test('embedded results of another shape show that no results are embedded, and never break the page', async ({ page }, info) => {
    const shapes: Array<[string, unknown]> = [
      ['empty-suites', { unit: {}, e2e: {} }],
      ['counts-as-text', { unit: { passed: 'x' }, e2e: { passed: 'y' } }],
      ['no-typecheck', (() => {
        const r = resultsFixture(undefined) as Record<string, unknown>;
        delete r.typecheck;
        return r;
      })()],
      ['bad-test-row', (() => {
        const r = resultsFixture(undefined);
        return { ...r, e2e: { ...r.e2e, tests: [...r.e2e.tests, null] } };
      })()],
    ];
    for (const [name, value] of shapes) {
      await openHandoff(page, variant(info, name, () => value));
      const missing = tid(page, 'results-missing');
      await missing.scrollIntoViewIfNeeded();
      await expect(missing, name).toBeVisible();
      await expect(missing).toContainText('No test results are embedded in this copy.');
      await expect(tid(page, 'results'), name).toHaveCount(0);
      // The rest of the page is still there.
      await expect(page.locator('.ho-foot')).toHaveText('PRIVATE DESIGN HANDOFF / LOCAL BUILD ONLY');
    }
  });

  test('on an iPhone either way up, the table of every test file shows every count of every file, with long names wrapped', async ({ page }, info) => {
    const long = 'tests/e2e/a-file-name-far-longer-than-any-in-this-project-so-far.spec.ts';
    // 70 characters with no hyphen or space to break at: in the failure and skipped lists too it
    // must wrap rather than run past the right edge, where the page cannot be scrolled to it.
    const unbroken = 'tests/e2e/a_failing_spec_with_no_break_opportunity_anywhere_in.spec.ts';
    expect(unbroken).toHaveLength(70);
    const unitRows: Row[] = [
      ...PASS_UNIT,
      { file: 'tests/unit/handoff-build.test.ts', name: 'three', status: 'passed', durationMs: 1, error: null },
      { file: 'tests/unit/handoff-build.test.ts', name: 'four', status: 'skipped', durationMs: 0, error: null },
    ];
    const e2eRows: Row[] = [
      ...PASS_E2E,
      { file: 'tests/e2e/surfaces.spec.ts', name: 'one', project: 'iphone-landscape', status: 'failed', durationMs: 10, error: 'Expected 1, got 2' },
      { file: long, name: 'one', project: 'desktop', status: 'passed', durationMs: 10, error: null },
      { file: unbroken, name: 'two', project: 'iphone-portrait', status: 'failed', durationMs: 10, error: 'Expected 3, got 4' },
      { file: unbroken, name: 'three', project: 'iphone-landscape', status: 'skipped', durationMs: 0, error: null, reason: 'covered elsewhere' },
    ];
    const url = variant(info, 'files', (build) => ({ ...resultsFixture(build.sourceHash, e2eRows), unit: suite(unitRows) }));
    for (const [width, height] of [
      [390, 844],
      [844, 390],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openHandoff(page, url);
      const table = tid(page, 'results-files');
      const details = page.locator('details.ho-details', { has: table });
      await details.locator('summary').click();
      // The skipped list too, so its rows are laid out and measured.
      await tid(page, 'results-skipped').locator('summary').click();
      await table.scrollIntoViewIfNeeded();
      const where = `${width}×${height}`;
      const lists = await page.locator('.ho').evaluate((ho) => {
        const column = ho.querySelector('.ho-results')!.getBoundingClientRect();
        const spans = [...ho.querySelectorAll('.ho-results__fails .ho-quiet, .ho-results__skips .ho-quiet')].map((span) => {
          const r = span.getBoundingClientRect();
          return { text: span.textContent!.trim(), inside: r.left >= column.left - 0.5 && r.right <= column.right + 0.5 };
        });
        return { scrollWidth: ho.scrollWidth, clientWidth: ho.clientWidth, spans };
      });
      expect(lists.spans.map((s) => s.text).filter((t) => t.startsWith(unbroken))).toEqual([`${unbroken}, iphone-portrait`, `${unbroken}, iphone-landscape`]);
      for (const span of lists.spans) expect(span.inside, `${where}: ${span.text} stays inside the column`).toBe(true);
      expect(lists.scrollWidth, `${where}: the failure and skipped lists do not widen the page`).toBeLessThanOrEqual(lists.clientWidth);
      const layout = await table.evaluate((el) => {
        const column = el.closest('.ho-results')!.getBoundingClientRect();
        const page = el.closest('.ho')!;
        const visible = (node: Element) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
        const rows = [...el.querySelectorAll('tbody tr')].map((tr) => {
          const cells = [...tr.querySelectorAll('td')];
          return {
            file: cells[0]!.textContent!.trim(),
            // What a sighted reader sees in each cell, labels included when the rows stack.
            seen: cells.map((td) => (td as HTMLElement).innerText.replace(/\s+/g, ' ').trim()),
            shown: cells.map((td) => visible(td)),
            inside: cells.map((td) => {
              const r = td.getBoundingClientRect();
              return r.left >= column.left - 0.5 && r.right <= column.right + 0.5;
            }),
            clipped: cells.map((td) => td.scrollWidth > td.clientWidth + 1),
            fileLines: (() => {
              const range = document.createRange();
              range.selectNodeContents(cells[0]!.querySelector('code')!);
              return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
            })(),
          };
        });
        const heads = [...el.querySelectorAll('thead th')].filter(visible).map((th) => th.textContent!.trim());
        return { rows, heads, pageScroll: page.scrollWidth - page.clientWidth, tableRight: el.getBoundingClientRect().right, columnRight: column.right };
      });
      expect(layout.pageScroll, `${where}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
      expect(layout.tableRight, `${where}: the table stays inside its column`).toBeLessThanOrEqual(layout.columnRight + 0.5);
      expect(layout.rows.map((r) => r.file)).toEqual([long, 'tests/e2e/a.spec.ts', unbroken, 'tests/e2e/surfaces.spec.ts', 'tests/unit/a.test.ts', 'tests/unit/handoff-build.test.ts']);
      for (const row of layout.rows) {
        expect(row.shown, `${where}: every cell of ${row.file} is shown`).toEqual([true, true, true, true]);
        expect(row.inside, `${where}: every cell of ${row.file} is inside the column`).toEqual([true, true, true, true]);
        expect(row.clipped, `${where}: no cell of ${row.file} is cut off`).toEqual([false, false, false, false]);
      }
      // Each count can be told apart: by its column head, or by its own name when the rows stack.
      const counts = (file: string) => layout.rows.find((r) => r.file === file)!.seen.slice(1);
      if (layout.heads.length === 4) {
        expect(layout.heads).toEqual(['File', 'Passed', 'Failed', 'Skipped']);
        expect(counts('tests/e2e/surfaces.spec.ts')).toEqual(['0', '1', '0']);
        expect(counts('tests/unit/handoff-build.test.ts')).toEqual(['1', '0', '1']);
      } else {
        expect(layout.heads, `${where}: the column heads give way to a name on each count`).toEqual([]);
        expect(counts('tests/e2e/surfaces.spec.ts')).toEqual(['Passed 0', 'Failed 1', 'Skipped 0']);
        expect(counts('tests/unit/handoff-build.test.ts')).toEqual(['Passed 1', 'Failed 0', 'Skipped 1']);
      }
      expect(layout.rows.find((r) => r.file === long)!.fileLines, `${where}: the long file name wraps instead of running out`).toBeGreaterThanOrEqual(width < 600 ? 2 : 1);
    }
  });

  test('what comes next names the searchable work history behind Today as deferred', async ({ page }) => {
    await openHandoff(page);
    const item = tid(page, 'next-history');
    await expect(item).toContainText('deferred');
    await expect(item).toContainText('Searchable work history behind Today');
    for (const words of ['past arrivals', 'decided proposals', 'To decide', 'Approved', 'Returned', 'Dismissed', 'Tattoo', 'Piercing']) await expect(item).toContainText(words);
  });

  test('the stand-in font is embedded, loads, and is used inside the shadow roots', async ({ page }) => {
    await openHandoff(page);
    const faces = await page.evaluate(async () => {
      await Promise.all([400, 500, 600, 700, 800].map((w) => document.fonts.load(`${w} 16px "Inter Display Embedded"`)));
      return [...document.fonts].filter((f) => f.family.replace(/"/g, '') === 'Inter Display Embedded').map((f) => `${f.weight}:${f.status}`);
    });
    expect(faces.sort()).toEqual(['400:loaded', '500:loaded', '600:loaded', '700:loaded', '800:loaded']);

    // Inside a shadow root, a stack that offers only the embedded face draws differently from
    // the fallback alone, so the embedded face is what draws the text.
    const widths = await page.evaluate(() => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const root = host.attachShadow({ mode: 'open' });
      const measure = (stack: string) => {
        const span = document.createElement('span');
        span.style.cssText = `position:absolute;white-space:nowrap;font-size:40px;font-family:${stack}`;
        span.textContent = 'Rae Okafor checked in at 10:44 AM';
        root.appendChild(span);
        return span.getBoundingClientRect().width;
      };
      const out = { embedded: measure("'Inter Display Embedded', monospace"), monospace: measure('monospace') };
      host.remove();
      return out;
    });
    expect(Math.abs(widths.embedded - widths.monospace)).toBeGreaterThan(20);

    // Every surface asks for Inter Tight first, then the embedded stand-in.
    const stacks = await page.evaluate(() =>
      ['desk-desktop', 'website', 'booking', 'artist'].map((id) => {
        // The frames live inside the handoff page's own shadow root.
        const page = document.getElementById('uplift-root')!.shadowRoot!;
        const root = page.querySelector(`[data-testid="frame-host"][data-frame="${id}"]`)!.shadowRoot!;
        const el = root.querySelector('.srf, .uos') as HTMLElement;
        return getComputedStyle(el.querySelector('p, h1, h2, button') ?? el).fontFamily;
      }),
    );
    for (const stack of stacks) expect(stack).toMatch(/^"?Inter Tight"?, "?Inter Display Embedded"?/);
  });

  test('the assumptions say what the font is: a stand-in for Inter Tight, with Inter Tight used first', async ({ page }) => {
    await openHandoff(page);
    const line = tid(page, 'assume-font');
    await expect(line).toContainText('Inter Tight could not be downloaded');
    await expect(line).toContainText('Inter Display');
    await expect(line).toContainText('stand-in');
    await expect(line).toContainText('installed Inter Tight is used first');
  });
});
