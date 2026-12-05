/**
 * The states the brief asks to test before widening: fresh, empty, duplicate, stale/offline and
 * busy AI. A busy or unavailable provider must never blank or lock Today.
 */
import { test, expect, tid, openDesk, deliverPhoto, goTo, outboundAttempts, PHOTO_EVENT_ID } from './fixtures.ts';

test.describe('Demo days', () => {
  test('fresh: every connection is current, so Today shows no connection notice', async ({ page }) => {
    await openDesk(page, 'scenario=fresh');
    await expect(tid(page, 'next-visit')).toBeVisible();
    await expect(tid(page, 'notice')).toHaveCount(0);
  });

  test('empty: nothing booked or arrived reads as an invitation, not a blank page', async ({ page }) => {
    await openDesk(page, 'scenario=empty');
    await expect(tid(page, 'next-visit')).toContainText(/nobody is booked today/i);
    await expect(tid(page, 'empty').first()).toBeVisible();
    await expect(tid(page, 'check-in')).toHaveCount(0);
    await goTo(page, 'inbox');
    await expect(tid(page, 'empty').first()).toBeVisible();
    await goTo(page, 'review');
    await expect(tid(page, 'empty').first()).toBeVisible();
    await goTo(page, 'calendar');
    await expect(tid(page, 'empty').first()).toBeVisible();
  });

  test('empty: the photo still arrives; it matches no client, and the brief says so', async ({ page }) => {
    await openDesk(page, 'scenario=empty');
    await deliverPhoto(page);
    await expect(tid(page, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await expect(tid(page, 'linked-visit')).toHaveAttribute('data-visit-id', '');
    await tid(page, 'ask-brief').first().click();
    const turn = tid(page, 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered');
    await expect(tid(turn, 'ai-missing')).toBeVisible();
  });

  test('duplicate: the photo delivered twice is listed once, and a same-named record is shown, not merged', async ({ page }) => {
    await openDesk(page, 'scenario=duplicate');
    await deliverPhoto(page);
    await deliverPhoto(page);
    await goTo(page, 'inbox');
    await expect(page.locator(`[data-testid="intake-row"][data-event-id="${PHOTO_EVENT_ID}"]`)).toHaveCount(1);
    const deliveries = await page.evaluate((id) => window.__uplift!.getState().events.filter((e) => e.id === id).map((e) => e.deliveries), PHOTO_EVENT_ID);
    expect(deliveries.length).toBe(1);
    expect(deliveries[0]).toBeGreaterThanOrEqual(2);
    await page.evaluate((id) => window.__uplift!.store().openItem(id), PHOTO_EVENT_ID);
    await expect(tid(page, 'duplicate')).toBeVisible();
    await expect(tid(page, 'duplicate')).toContainText(/not merged/i);
  });

  test('stale and offline: each problem that affects the work is named on Today with what to do', async ({ page }) => {
    await openDesk(page, 'scenario=stale');
    const notices = tid(page, 'notice');
    expect(await notices.count()).toBeGreaterThanOrEqual(2);
    const states = await notices.evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
    for (const s of states) expect(['stale', 'offline', 'unknown']).toContain(s);
    expect(states).toContain('offline');
    await expect(tid(page, 'next-visit')).toBeVisible();
    await expect(page.getByRole('button', { name: /reconnect/i })).toHaveCount(0);
  });
});

test.describe('UPLIFT AI busy or unavailable', () => {
  for (const status of ['busy', 'unavailable'] as const) {
    test(`${status}: Today stays whole and usable; the answer says so and offers a retry`, async ({ page }) => {
      await openDesk(page, `ai=${status}`);
      await expect(tid(page, 'cloud')).toHaveAttribute('data-ai', status);
      await expect(tid(page, 'next-visit')).toBeVisible();
      await expect(tid(page, 'check-in').first()).toBeEnabled();
      await expect(tid(page, 'dock-state')).toContainText(new RegExp(status === 'busy' ? 'busy' : 'unavailable|not available', 'i'));
      await deliverPhoto(page);
      await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
      await tid(page, 'ask-brief').first().click();
      const turn = tid(page, 'ai-turn').last();
      await expect(turn).toHaveAttribute('data-status', status);
      await expect(tid(turn, 'retry-turn')).toBeVisible();
      await expect(tid(turn, 'ai-fact')).toHaveCount(0);
      // The rest of the workspace keeps working.
      await tid(page, 'item-close').click();
      await expect(tid(page, 'next-visit')).toBeVisible();
      await tid(page, 'check-in').first().click();
      await expect(tid(page, 'live')).toContainText(/checked in/i);
      expect(await outboundAttempts(page)).toBe(0);
    });
  }

  test('a slow answer does not lock anything: check in and move between views while it thinks', async ({ page }) => {
    await openDesk(page, 'aiDelay=4000');
    await page.evaluate(() => window.__uplift!.setAiStatus('ready'));
    await deliverPhoto(page);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await tid(page, 'ask-brief').first().click();
    await expect(tid(page, 'ai-turn').last()).toHaveAttribute('data-status', 'thinking');
    await expect(tid(page, 'cloud')).toHaveAttribute('data-ai', 'thinking');
    await tid(page, 'item-close').click();
    await tid(page, 'check-in').first().click();
    await expect(tid(page, 'live')).toContainText(/checked in/i);
    await goTo(page, 'calendar');
    await goTo(page, 'today');
    await expect(tid(page, 'next-visit')).toBeVisible();
  });

  test('switching to ready and retrying gets the answer', async ({ page }) => {
    await openDesk(page, 'ai=busy');
    await deliverPhoto(page);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    await tid(page, 'ask-brief').first().click();
    await expect(tid(page, 'ai-turn').last()).toHaveAttribute('data-status', 'busy');
    await page.evaluate(() => window.__uplift!.setAiStatus('ready'));
    await tid(page, 'retry-turn').first().click();
    await expect(tid(page, 'ai-turn').last()).toHaveAttribute('data-status', 'answered');
  });
});

test.describe('From the booking page, at the desk', () => {
  test('a request from (555) 0177 is "not linked to a client record", with Tomás Vidal shown as the same phone for a person to decide', async ({ page }) => {
    await openDesk(page);
    // Sent through the studio's own booking page port, as a customer would.
    const id = await page.evaluate(() =>
      window.__uplift!
        .world()
        .booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: null, name: 'Tomás Vidal', contact: '(555) 0177', note: '' })
        .then((r) => (r.ok ? r.event.id : null)),
    );
    expect(id).toBeTruthy();
    await expect(tid(page, 'newest-intake')).toHaveAttribute('data-event-id', id!);
    await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
    const item = tid(page, 'item');
    await expect(item).toHaveAttribute('data-item-id', id!);
    await expect(tid(item, 'provenance')).toContainText('(555) 0177, not linked to a client record');
    const match = tid(item, 'handle-match');
    await expect(match).toBeVisible();
    await expect(match).toContainText('Same phone as Tomás Vidal, not linked');
    await expect(match).toContainText(/a person has to decide/i);
    await tid(page, 'ask-brief').first().click();
    const turn = tid(page, 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered');
    await expect(tid(turn, 'ai-missing')).toContainText('(555) 0177 is not linked to a client record.');
    await expect(page.locator('body')).not.toContainText(/no client record matches/i);
    // Nothing was linked by looking.
    expect(await page.evaluate((eid) => window.__uplift!.getState().events.find((e) => e.id === eid)?.from.personId, id)).toBeNull();
    await goTo(page, 'inbox');
    const row = page.locator(`[data-testid="intake-row"][data-event-id="${id}"]`);
    await expect(row).toContainText('Not linked to a client record.');
    await expect(tid(page, 'view')).not.toContainText(/no client record matches/i);
  });

  test('a message from the booking page is not called a booking request', async ({ page }) => {
    await openDesk(page);
    const id = await page.evaluate(() =>
      window.__uplift!
        .world()
        .booking.message({ name: 'Lou Brandt', contact: '(555) 0100', text: 'Can I bring my dog to my consult next week?' })
        .then((r) => (r.ok ? r.event.id : null)),
    );
    expect(id).toBeTruthy();
    await expect(tid(page, 'newest-intake')).toHaveAttribute('data-event-id', id!);
    await expect(tid(page, 'newest-intake')).toContainText('A booking event came in from Lou Brandt');
    await expect(tid(page, 'live')).toContainText('New booking event from Lou Brandt at 10:44 AM.');
    await goTo(page, 'inbox');
    const row = page.locator(`[data-testid="intake-row"][data-event-id="${id}"]`);
    await expect(row).toContainText('Booking event from Lou Brandt');
    await expect(tid(page, 'view')).toContainText(/\btwo booking events\./);
    await expect(tid(page, 'view')).not.toContainText(/booking request|booking page entr/i);
    await row.getByRole('link', { name: /Booking event from Lou Brandt/ }).click();
    await expect(tid(page, 'item')).toHaveAttribute('data-item-id', id!);
    await expect(page.locator('[data-focus="item-heading"]')).toHaveText('A booking event from Lou Brandt came in at 10:44.');
    await expect(tid(page, 'view')).not.toContainText(/booking request/i);
    // Where it came from is its provenance.
    await expect(tid(tid(page, 'item'), 'provenance').first()).toContainText('Booking page (demo)');
  });

  test('the booking-app event is not said to come through the booking page: its heading names neither, its provenance names the app', async ({ page }) => {
    await openDesk(page);
    await page.evaluate(() => window.__uplift!.store().openItem('evt_booking_reyes'));
    const item = tid(page, 'item');
    await expect(item).toHaveAttribute('data-item-id', 'evt_booking_reyes');
    await expect(page.locator('[data-focus="item-heading"]')).toHaveText('A booking event from Sam Reyes came in at 10:05.');
    await expect(tid(item, 'provenance').first()).toContainText('Booking app (separate system)');
    await expect(item).not.toContainText(/booking page/i);
    await expect(tid(page, 'dock')).toContainText('UPLIFT AI about this booking event');
    await expect(tid(page, 'dock')).not.toContainText(/booking page/i);
  });
});
