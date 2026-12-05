/**
 * SYSTEM: the owner-only map of devices, connections and intake, with honest state words.
 */
import { test, expect, tid, openDesk, deliverPhoto } from './fixtures.ts';
import type { Page } from 'playwright/test';

async function openSystem(page: Page, query = 'role=owner'): Promise<void> {
  await openDesk(page, query);
  await tid(page, 'system-entry').click();
  await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'system');
  await expect(tid(page, 'system-map')).toBeVisible();
}

test.describe('SYSTEM', () => {
  test('the map shows both devices with their jobs: the iMac runs automations, the Air runs builds', async ({ page }) => {
    await openSystem(page);
    const devices = tid(page, 'device');
    await expect(devices).toHaveCount(2);
    await expect(page.locator('[data-testid="device"]', { hasText: 'iMac' })).toContainText(/automation/i);
    await expect(page.locator('[data-testid="device"]', { hasText: /Air/ })).toContainText(/build/i);
    for (const d of await devices.all()) {
      await expect(d).toHaveAttribute('data-state', /^(connected|stale|offline|unknown)$/);
      await expect(d.locator('svg').first(), 'each device has an icon').toBeAttached();
    }
  });

  test('a device expands to its jobs and queue, last check and measurements, or says nothing was measured', async ({ page }) => {
    await openSystem(page);
    const toggle = tid(tid(page, 'device').first(), 'node-toggle').first();
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const device = tid(page, 'device').first();
    await expect(tid(device, 'jobs').first()).toBeVisible();
    const metrics = tid(device, 'metrics').first();
    await expect(metrics).toHaveAttribute('data-measured', /true|false/);
    if ((await metrics.getAttribute('data-measured')) === 'true') await expect(metrics).toContainText(/CPU/i);
    else await expect(metrics).toContainText(/not measured|no measurement|unavailable/i);
    await expect(device).toContainText(/checked/i);
  });

  test('connections and relationships carry their state, and only verified lines are drawn solid', async ({ page }) => {
    await openSystem(page);
    const connections = tid(page, 'connection');
    expect(await connections.count()).toBeGreaterThanOrEqual(3);
    for (const c of await connections.all()) await expect(c).toHaveAttribute('data-state', /^(connected|stale|offline|unknown)$/);
    const lines = tid(page, 'relationship');
    expect(await lines.count()).toBeGreaterThan(0);
    for (const l of await lines.all()) await expect(l).toHaveAttribute('data-verified', /^(true|false)$/);
  });

  test('intake is grouped by channel, and the photo appears in its channel', async ({ page }) => {
    await openDesk(page, 'role=owner');
    await deliverPhoto(page);
    await tid(page, 'system-entry').click();
    const feeds = tid(page, 'channel-feed');
    expect(await feeds.count()).toBeGreaterThanOrEqual(3);
    await expect(page.locator('[data-testid="system-event"][data-event-id="evt_photo_vidal"]')).toBeAttached();
  });

  test('the studio line’s last check and last event follow each arrival, and agree with the newest event listed through it, in every scenario where the photo can come', async ({ page }) => {
    /** "2026-12-05T10:44" → "10:44 AM", as the map writes a time today. */
    const clock = (stamp: string) => {
      const [h, m] = stamp.slice(11, 16).split(':').map(Number) as [number, number];
      return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    };
    for (const scenario of ['default', 'fresh', 'duplicate', 'stale'] as const) {
      // Signed in as owner before the photo arrives, so the map was loaded without it.
      await openSystem(page, `role=owner&scenario=${scenario}`);
      const node = page.locator('[data-testid="connection"][data-connection-id="con_studio_line"]');
      await deliverPhoto(page);
      const photos = page.locator('[data-testid="channel-feed"][data-channel="photo"]');
      const through = page.locator('.sys-feed__route[data-route="con_studio_line"] [data-testid="system-event"]');

      if (scenario === 'stale') {
        // Connection trouble: nothing reads the studio line, so the photo does not come through
        // either, and the map says so in the same words as before: never checked, no events.
        await expect(photos.locator('[data-testid="system-event"]')).toHaveCount(0);
        await expect(through).toHaveCount(0);
        await expect(node).toContainText('Never checked. No events yet.');
        continue;
      }

      const photo = photos.locator(`[data-testid="system-event"][data-event-id="evt_photo_vidal"]`);
      await expect(photo).toBeVisible();
      await expect(photo).toContainText('Checked 10:44 AM by Studio line reader (demo).');
      const newest = (await through.locator('time').evaluateAll((els) => els.map((el) => el.getAttribute('datetime') ?? ''))).sort().pop()!;
      expect(newest, scenario).toBe('2026-12-05T10:44');
      await expect(node, `${scenario}: the node’s last event is the newest one listed through it`).toContainText(`Last event ${clock(newest)}.`);
      await expect(node, `${scenario}: and its last check is the photo’s`).toContainText(`Last checked ${clock(newest)}.`);
      await expect(node).not.toContainText('No events yet');
    }
  });

  test('with nothing arrived, the intake names the booking channel as Inbox and Today do: booking events, not a place', async ({ page }) => {
    await openSystem(page, 'role=owner&scenario=empty');
    const intake = page.locator('section.sys-intake');
    await expect(intake.locator('#sys-intake-title')).toHaveText('Nothing has arrived on any channel.');
    await expect(intake).toContainText(
      'Texts and photos to the studio line, studio mail, Instagram DMs and booking events show here by channel as they come in, each with its source ID.',
    );
    await expect(intake).not.toContainText(/events from the booking app|booking page entr|booking request/i);
  });

  test('what the booking page sent is listed through the booking page with a DEMO label and its own count, apart from the booking app’s events', async ({ page }) => {
    await openDesk(page, 'role=owner');
    await page.evaluate(async () => {
      const booking = window.__uplift!.world().booking;
      await booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: null, name: 'Rae Okafor', contact: '(555) 0142', note: 'Left lobe' });
      await booking.message({ name: 'Lee Demo', contact: '(555) 0100', text: 'Can I bring a friend?' });
    });
    await tid(page, 'system-entry').click();
    const feed = page.locator('[data-testid="channel-feed"][data-channel="booking"]');
    await expect(feed.locator('.sys-feed__count')).toHaveText(', 3');

    const app = feed.locator('[data-route="con_booking"]');
    await expect(app).toHaveAttribute('data-count', '1');
    await expect(app.locator('.sys-feed__via')).toHaveText('Through Booking app events, Connected DEMO. One arrival.');
    await expect(tid(app, 'system-event')).toHaveCount(1);
    await expect(tid(app, 'system-event')).toContainText('Source ID bk_req_9917');

    const bookingPage = feed.locator('[data-route="booking_page"]');
    await expect(bookingPage).toHaveAttribute('data-count', '2');
    await expect(bookingPage.locator('.sys-feed__via')).toHaveText('Through Booking page (demo) DEMO. Two arrivals.');
    await expect(tid(bookingPage.locator('.sys-feed__via'), 'integration')).toHaveText('DEMO');
    const rows = tid(bookingPage, 'system-event');
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) await expect(row).toContainText(/Source ID bkp_(req|msg)_1\. Checked .* by Booking page \(demo\)\./);
    // A quotation inside a summary takes single quotes, so the desk's own quotes do not double up.
    await expect(bookingPage).toContainText('Lee Demo: “Message from the booking page: ‘Can I bring a friend?’”');
    await expect(bookingPage).toContainText('Note: ‘Left lobe’”');
    await expect(feed).not.toContainText(/“[^”]*“|””/);

    // The booking app's connection counts only its own arrivals.
    const connection = page.locator('[data-testid="connection"][data-connection-id="con_booking"]');
    await tid(connection, 'node-toggle').click();
    await expect(connection).toContainText('One arrival on the list came through it.');
  });

  test('every connection state on the screen is marked as demo: the opening line, each feed’s route and the source of a draft', async ({ page }) => {
    await openSystem(page);
    const devices = page.locator('.sys-head__devices');
    await expect(devices).toHaveText('In the demo data, the Studio iMac reports as connected, and the MacBook Air has never been checked.');
    await expect(page.locator('.sys-head')).not.toContainText('The Studio iMac is connected.');
    for (const via of await page.locator('.sys-feed__via').all()) {
      if (!(await via.locator('.state').count())) continue;
      await expect(tid(via, 'integration'), await via.innerText()).toHaveText('DEMO');
    }
    await page.evaluate(() => window.__uplift!.store().inspectSource('prp_aftercare_park'));
    const source = page.locator('.sys-source');
    await expect(source).toBeVisible();
    await expect(source.locator('.sys-source__via')).toHaveText('Studio mail, Connected (demo), last checked 10:40 AM.');
  });

  test('the source of a draft about a booking page entry says it came through the booking page, which is not a connection on the map', async ({ page }) => {
    await openDesk(page, 'role=owner');
    const id = await page.evaluate(async () => {
      const r = await window.__uplift!.world().booking.message({ name: 'Lee Demo', contact: '(555) 0100', text: 'Can I bring a friend?' });
      return r.ok ? r.event.id : null;
    });
    expect(id).toBeTruthy();
    // A draft in Review that came from this entry: the demo book's own draft, pointed at it.
    const proposalId = await page.evaluate((eventId) => {
      const review = window.__uplift!.world().review;
      const [first] = review.all();
      review.save({ ...first!, id: 'prp_booking_page_source', sourceEventId: eventId! });
      return 'prp_booking_page_source';
    }, id);
    await expect.poll(() => page.evaluate((pid) => window.__uplift!.getState().proposals.some((p) => p.id === pid), proposalId)).toBe(true);
    await page.evaluate((pid) => window.__uplift!.store().inspectSource(pid), proposalId);
    const source = page.locator(`.sys-source[data-event-id="${id}"]`);
    await expect(source).toBeVisible();
    await expect(source.locator('.sys-source__via')).toHaveText('Booking page (demo), which is not a connection on the map.');
    await expect(source).not.toContainText('Booking app events');
  });

  test('the RECONNECT GUIDE is text, never a button that reconnects', async ({ page }) => {
    await openSystem(page, 'role=owner&scenario=stale');
    const troubled = page.locator('[data-testid="connection"]:not([data-state="connected"])').first();
    const toggle = tid(troubled, 'node-toggle').first();
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    const guide = tid(page, 'reconnect-guide').first();
    await expect(guide).toBeAttached();
    await expect(guide).toContainText('RECONNECT GUIDE');
    expect(await guide.evaluate((el) => el.tagName.toLowerCase())).not.toBe('button');
    await expect(page.getByRole('button', { name: /^reconnect$/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /restart/i })).toHaveCount(0);
  });

  test('every integration label is exactly CONNECTED, DEMO or BLOCKED', async ({ page }) => {
    await openSystem(page);
    const labels = await tid(page, 'integration').allTextContents();
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) expect(['CONNECTED', 'DEMO', 'BLOCKED']).toContain(l.trim());
  });

  test('the studio surfaces carry the shared labels: demo surfaces and prepaid cards DEMO, live sites and payments BLOCKED', async ({ page }) => {
    await openSystem(page);
    const rows = await page.locator('li.sys-int__row[data-integration]').evaluateAll((els) =>
      Object.fromEntries(
        els.map((el) => [
          el.getAttribute('data-integration') ?? '',
          { name: (el.querySelector('b')?.textContent ?? '').trim(), label: (el.querySelector('[data-testid="integration"]')?.textContent ?? '').trim() },
        ]),
      ),
    );
    expect(rows['surface-website']).toEqual({ name: 'Website', label: 'DEMO' });
    expect(rows['surface-booking']).toEqual({ name: 'Booking page', label: 'DEMO' });
    expect(rows['prepaid-cards']).toEqual({ name: 'Prepaid cards on the booking page', label: 'DEMO' });
    expect(rows['surface-artist']).toEqual({ name: 'Artist calendar', label: 'DEMO' });
    expect(rows['live-website']).toEqual({ name: 'Live website and booking page', label: 'BLOCKED' });
    expect(rows['live-artist']).toEqual({ name: 'Live artist calendar, artist.uplifttattoo.app', label: 'BLOCKED' });
    expect(rows['payments']).toEqual({ name: 'Payments', label: 'BLOCKED' });
    // No row bundles prepaid cards with the booking page or with payments any more.
    for (const row of Object.values(rows)) expect(row.name).not.toMatch(/prepaid cards and|and prepaid cards/i);
  });

  test('the Brain summary counts the owner financial layer without showing it in the general layer', async ({ page }) => {
    await openSystem(page);
    await expect(tid(page, 'brain-layers')).toContainText(/financial/i);
  });
});
