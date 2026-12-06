/**
 * The rest of the studio: the website, the booking page (with the customer's prepaid cards)
 * and the artist calendar, each alone and all together on one demo studio.
 *   - a visit requested on the booking page arrives in the desk's Today, as the newest arrival
 *     even when it comes in the same demo minute as the photo
 *   - a check-in at the desk shows on the artist's calendar
 *   - a note an artist saves appears on the visit at the desk
 *   - cards change on the page only; nothing is charged and nothing goes out
 */
import { test, expect, tid, openSurface, openDesk, deliverPhoto, goTo, isPhone, outboundAttempts, focusedHook, ARTIFACT, PHOTO_EVENT_ID } from './fixtures.ts';
import type { Locator, Page } from 'playwright/test';

/** Every visit request the standalone page's demo studio holds, in the order they were first sent. */
async function bookingEvents(page: Page): Promise<Array<{ id: string; from: string; summary: string }>> {
  return page.evaluate(async () => {
    const { events } = await window.__surface!.world.ports.motherboard.listEvents({ role: 'staff' });
    return events
      .filter((e) => e.id.startsWith('evt_bkp_'))
      .map((e) => ({ id: e.id, from: e.from.displayName, summary: e.summary }))
      .sort((a, b) => Number(a.id.slice(8)) - Number(b.id.slice(8)));
  });
}

/** One line of the confirmation, by its label ("When", "Who"). */
async function sentLine(sent: Locator, label: string): Promise<string> {
  return (await sent.locator('.bk-asked__row', { has: sent.page().locator('dt', { hasText: label }) }).locator('dd').innerText()).trim();
}

/** What the customer was told and what the desk got name the same time and the same artist. */
async function expectAgreement(sent: Locator, summary: string): Promise<void> {
  const when = await sentLine(sent, 'When');
  const who = await sentLine(sent, 'Who');
  if (/^Any time/.test(when)) {
    expect(summary).toContain('any time that suits the studio');
  } else {
    const clock = when.match(/\d{1,2}:\d{2} [AP]M/)?.[0];
    expect(clock, `a time in "${when}"`).toBeTruthy();
    expect(summary).toContain(`at ${clock}`);
  }
  const artist = who.match(/that time is with (\w+)/)?.[1] ?? (/^Any artist$/.test(who) ? null : who);
  if (artist) expect(summary).toContain(`with ${artist}.`);
  else expect(summary).not.toMatch(/, with \w+\./);
}

/** Click where a control is, twice, 120 ms apart, as a person double-clicking would. */
async function doubleClickAt(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await page.waitForTimeout(120);
  await page.mouse.click(x, y);
}

async function requestVisit(scope: Locator, name: string): Promise<void> {
  await tid(scope, 'new-booking').first().click();
  const form = tid(scope, 'booking-form');
  await expect(form).toBeVisible();
  await tid(form, 'service-option').first().click();
  await tid(form, 'slot-option').first().click();
  await tid(form, 'booking-name').fill(name);
  await tid(form, 'booking-contact').fill('(555) 0100');
  await tid(form, 'booking-note').fill('First piercing, left lobe.');
  await tid(form, 'request-booking').click();
}

test.describe('Website', () => {
  test('says what the studio does, who does it, when it is open and how to heal, with BOOK A VISIT', async ({ page }) => {
    const root = await openSurface(page, 'website');
    await expect(root).toHaveAttribute('data-surface', 'website');
    await expect(tid(page, 'surface-demo').first()).toBeVisible();
    expect(await tid(page, 'site-service').count()).toBeGreaterThanOrEqual(3);
    expect(await tid(page, 'site-artist').count()).toBeGreaterThanOrEqual(2);
    await expect(tid(page, 'site-hours').first()).toContainText(/11/);
    await expect(tid(page, 'site-aftercare').first()).toBeAttached();
    await expect(tid(page, 'book-visit').first()).toHaveText(/BOOK A VISIT/i);
  });

  test('BOOK beside a service opens the visit request with that service chosen', async ({ page }) => {
    await openSurface(page, 'website');
    await page.locator('[data-testid="site-service"][data-service-id="svc_piercing"] [data-testid="book-visit"]').click();
    await expect(tid(page, 'surface')).toHaveAttribute('data-surface', 'booking');
    await expect(tid(page, 'booking-form')).toBeVisible();
    await expect(page.locator('[data-testid="service-option"][data-service-id="svc_piercing"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(tid(page, 'slot-option').first()).toBeVisible();
  });

  test('BOOK A VISIT opens the booking page, in this file', async ({ page }) => {
    await openSurface(page, 'website');
    await tid(page, 'book-visit').first().click();
    await expect(tid(page, 'surface')).toHaveAttribute('data-surface', 'booking');
    expect(page.url().startsWith('file:')).toBe(true);
  });

  test('alone in its own window, the top bar’s and the opening’s BOOK A VISIT open the visit request with no service chosen', async ({ page }) => {
    // The top bar's BOOK A VISIT comes first in the page, the opening's second; the services' BOOK follow.
    for (const [which, index] of [
      ['top bar', 0],
      ['opening', 1],
    ] as const) {
      await openSurface(page, 'website');
      await tid(page, 'book-visit').nth(index).click();
      const root = tid(page, 'surface');
      await expect(root, which).toHaveAttribute('data-surface', 'booking');
      await expect(root, which).toHaveAttribute('data-ready', 'true');
      await expect(tid(page, 'booking-form'), `${which}: the request is open`).toBeVisible();
      await expect(root, which).toHaveAttribute('data-sheet', 'request');
      await expect(page.locator('[data-testid="service-option"][aria-pressed="true"]'), `${which}: no service is chosen for the customer`).toHaveCount(0);
      expect(new URL(page.url()).searchParams.get('open'), which).toBe('request');
      expect(new URL(page.url()).searchParams.has('service'), which).toBe(false);
    }
  });

  test('alone in its own window, See your cards opens the booking page on the cards, with no request open', async ({ page }) => {
    await openSurface(page, 'website');
    const cards = page.getByRole('link', { name: 'See your cards on the booking page' });
    await expect(cards).not.toHaveAttribute('data-testid', 'book-visit');
    await cards.click();
    const root = tid(page, 'surface');
    await expect(root).toHaveAttribute('data-surface', 'booking');
    await expect(root).toHaveAttribute('data-ready', 'true');
    await expect(tid(page, 'card-summary')).toBeVisible();
    await expect(tid(page, 'card')).toHaveCount(5);
    await expect(root).toHaveAttribute('data-sheet', '');
    await expect(tid(page, 'booking-form')).toHaveCount(0);
    const url = new URL(page.url());
    expect(url.searchParams.has('open')).toBe(false);
    expect(url.searchParams.has('service')).toBe(false);
  });
});

test.describe('Website: a walk-in service', () => {
  const WALK_IN = 'No booking needed: come by during open hours.';

  test('the healed piercing check has no BOOK: its row says no booking is needed and offers MESSAGE THE STUDIO; every other service keeps its BOOK', async ({ page }) => {
    await openSurface(page, 'website');
    const healed = page.locator('[data-testid="site-service"][data-service-id="svc_healed_check"]');
    await expect(healed).toContainText('Healed piercing check');
    await expect(tid(healed, 'book-visit'), 'no BOOK for a service that needs no booking').toHaveCount(0);
    await expect(healed.getByRole('button', { name: /book/i })).toHaveCount(0);
    const line = tid(healed, 'walk-in');
    await expect(line).toHaveText(WALK_IN);
    await expect(line).toHaveAttribute('data-service-id', 'svc_healed_check');
    await expect(line).toBeVisible();
    const ask = tid(healed, 'walk-in-message');
    await expect(ask).toBeVisible();
    await expect(ask).toHaveAccessibleName('Message the studio about a healed piercing check');
    expect(await ask.evaluate((el) => getComputedStyle(el).textTransform)).toBe('uppercase');
    expect(await ask.evaluate((el) => (el as HTMLElement).getClientRects().length), 'MESSAGE THE STUDIO sits on one line').toBe(1);
    // The line comes before the button, in reading and tab order.
    expect(await line.evaluate((el, other) => !!(el.compareDocumentPosition(other!) & Node.DOCUMENT_POSITION_FOLLOWING), await ask.elementHandle())).toBe(true);
    // Every other service still has its BOOK, and nothing else says no booking is needed.
    for (const id of ['svc_tattoo_consult', 'svc_tattoo_session', 'svc_piercing']) {
      const row = page.locator(`[data-testid="site-service"][data-service-id="${id}"]`);
      await expect(tid(row, 'book-visit'), id).toHaveCount(1);
      await expect(tid(row, 'walk-in'), id).toHaveCount(0);
    }
    await expect(tid(page, 'walk-in')).toHaveCount(1);
    await expect(tid(page, 'book-visit').first()).toHaveText(/BOOK A VISIT/i);
  });

  test('alone in its own window, MESSAGE THE STUDIO beside the healed piercing check opens the booking page’s message form about it, with no request open; sent, the message says what it is about and UPLIFT AI answers with the studio decision', async ({ page }) => {
    await openSurface(page, 'website');
    await tid(page.locator('[data-testid="site-service"][data-service-id="svc_healed_check"]'), 'walk-in-message').click();
    const root = tid(page, 'surface');
    await expect(root).toHaveAttribute('data-surface', 'booking');
    await expect(root).toHaveAttribute('data-ready', 'true');
    await expect(root).toHaveAttribute('data-sheet', 'message');
    await expect(tid(page, 'message-text')).toBeVisible();
    await expect(tid(page, 'booking-form')).toHaveCount(0);
    await expect(page.locator('.bk-sheet__title')).toHaveText('Message the studio');
    // The link carries what the message is about, and the form says so above the text.
    const url = new URL(page.url());
    expect(url.protocol).toBe('file:');
    expect(url.searchParams.get('open')).toBe('message');
    expect(url.searchParams.get('service')).toBe('svc_healed_check');
    const about = page.locator('.bk-sheet .bk-about');
    await expect(about).toHaveText('About: Healed piercing check');
    await expect(about).toHaveAttribute('data-service-id', 'svc_healed_check');
    await expect(tid(page, 'message-text')).toHaveAccessibleDescription('About: Healed piercing check');
    expect(await about.evaluate((el, text) => !!(el.compareDocumentPosition(text!) & Node.DOCUMENT_POSITION_FOLLOWING), await tid(page, 'message-text').elementHandle()), 'the subject is above the text').toBe(true);
    // Closing it goes back to the chat button that opens it; that button opens a message about nothing in particular.
    await tid(page, 'close-sheet').click();
    await expect(root).toHaveAttribute('data-sheet', '');
    expect((await focusedHook(page)).testid).toBe('message-studio');
    await tid(page, 'message-studio').click();
    await expect(root).toHaveAttribute('data-sheet', 'message');
    await expect(page.locator('.bk-sheet .bk-about')).toHaveCount(0);
    await tid(page, 'close-sheet').click();

    // Opened again from the link, it is about the healed check; sent, the subject goes with it.
    await openSurface(page, 'booking', 'open=message&service=svc_healed_check');
    await expect(page.locator('.bk-sheet .bk-about')).toHaveText('About: Healed piercing check');
    await tid(page, 'message-text').fill('Can I come by at 3?');
    await tid(page, 'booking-name').first().fill('Kim Ode');
    await tid(page, 'booking-contact').first().fill('(555) 0123');
    await tid(page, 'send-message').click();
    const sent = tid(page, 'booking-sent');
    await expect(sent).toContainText('Message sent');
    expect(await sentLine(sent, 'About')).toBe('Healed piercing check');
    expect(await sentLine(sent, 'Message')).toBe('Can I come by at 3?');
    const answer = await page.evaluate(async () => {
      const world = window.__surface!.world;
      const event = (await world.ports.motherboard.listEvents({ role: 'staff' })).events.find((e) => e.id.startsWith('evt_bkm_'))!;
      const result = await world.ports.ai.ask({ role: 'staff', aboutItemId: event.id, text: 'Brief and next step' });
      return { about: event.about ?? null, summary: event.summary, answer: result.ok ? { facts: result.answer.facts.map((f) => f.text), missing: result.answer.missing, draft: result.answer.suggestion?.text ?? null } : null };
    });
    expect(answer.about).toEqual({ service: 'Healed piercing check' });
    expect(answer.summary).toBe('Message from the booking page about a healed piercing check: ‘Can I come by at 3?’');
    expect(answer.answer?.facts).toContain('Studio decision: Healed-piercing checks do not need a booking. Clients can come by during open hours.');
    expect(answer.answer?.draft).toBe('Hi Kim, thanks for your message. No booking is needed for a healed piercing check: you can come by any time we are open.');
    expect(answer.answer?.missing.join(' ')).not.toMatch(/nothing on record/i);
  });

  test('alone in its own window, a message link naming a service that is not on the page opens a message about nothing in particular, and an old link with no service still opens one', async ({ page }) => {
    for (const query of ['open=message&service=svc_nope', 'open=message']) {
      const root = await openSurface(page, 'booking', query);
      await expect(root, query).toHaveAttribute('data-sheet', 'message');
      await expect(tid(page, 'booking-form'), query).toHaveCount(0);
      await expect(page.locator('.bk-sheet .bk-about'), query).toHaveCount(0);
      await tid(page, 'message-text').fill('Do you pierce on Sundays?');
      await tid(page, 'booking-name').first().fill('Lee Demo');
      await tid(page, 'booking-contact').first().fill('(555) 0100');
      await tid(page, 'send-message').click();
      await expect(tid(page, 'booking-sent'), query).toContainText('Message sent');
      const event = await page.evaluate(async () => (await window.__surface!.world.ports.motherboard.listEvents({ role: 'staff' })).events.find((e) => e.id.startsWith('evt_bkm_'))!);
      expect(event.about, query).toBeUndefined();
      expect(event.summary, query).toBe('Message from the booking page: ‘Do you pierce on Sundays?’');
    }
  });
});

test.describe('Booking page: a walk-in service', () => {
  const WALK_IN = 'No booking needed: come by during open hours.';

  test('choosing the healed piercing check says no booking is needed, with the open hours, and offers no WHO, WHEN, times or REQUEST VISIT', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'new-booking').first().click();
    const form = tid(page, 'booking-form');
    const healed = form.locator('[data-testid="service-option"][data-service-id="svc_healed_check"]');
    // It stays in What for, so customers learn about it, and says so before it is chosen.
    await expect(healed).toContainText('Healed piercing check');
    await expect(healed).toContainText('No booking needed');
    await healed.click();
    await expect(healed).toHaveAttribute('aria-pressed', 'true');
    const panel = tid(form, 'walk-in');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute('data-service-id', 'svc_healed_check');
    await expect(panel.getByRole('heading', { name: WALK_IN })).toBeVisible();
    const hours = panel.getByRole('list', { name: 'Open hours' });
    await expect(hours).toContainText('Tuesday to Saturday');
    await expect(hours).toContainText('11:00 AM to 7:00 PM');
    await expect(hours).toContainText('Sunday and Monday');
    for (const hidden of ['artist-option', 'slot-option', 'request-booking', 'booking-name', 'booking-contact', 'booking-note']) {
      await expect(tid(form, hidden), `${hidden} is not offered for a walk-in service`).toHaveCount(0);
    }
    await expect(form.getByRole('heading', { name: /^(2\s*)?Who$/i })).toHaveCount(0);
    await expect(form.getByRole('heading', { name: /^(3\s*)?When$/i })).toHaveCount(0);
    await expect(form).not.toContainText(/open times|Request visit/i);
    const ask = tid(form, 'walk-in-message');
    await expect(ask).toHaveText(/Message the studio/i);
    expect(await ask.evaluate((el) => getComputedStyle(el).textTransform)).toBe('uppercase');
    // A screen reader hears it once it is chosen.
    const live = tid(page, 'surface').locator('p.sr[aria-live="polite"]');
    await expect(live).toHaveText(`Healed piercing check. ${WALK_IN}`);
    // Keyboard order: from the last service choice straight to MESSAGE THE STUDIO.
    await healed.focus();
    await page.keyboard.press('Tab');
    expect((await focusedHook(page)).testid).toBe('walk-in-message');
    // Another service brings WHO, WHEN and REQUEST VISIT back, with its times, and the walk-in line
    // leaves the live region: it is not about the service chosen now.
    await form.locator('[data-testid="service-option"][data-service-id="svc_piercing"]').click();
    await expect(tid(form, 'walk-in')).toHaveCount(0);
    await expect(tid(form, 'slot-option').first()).toBeVisible();
    await expect(tid(form, 'request-booking')).toBeVisible();
    await expect(live).toHaveText('');
    // Chosen again, it is said again: the live region changes, so a screen reader reads it.
    await live.evaluate((el) => {
      const seen: string[] = [];
      new MutationObserver(() => seen.push(el.textContent ?? '')).observe(el, { childList: true, characterData: true, subtree: true });
      (window as unknown as { __liveSeen: string[] }).__liveSeen = seen;
    });
    await healed.click();
    await expect(tid(form, 'walk-in')).toBeVisible();
    await expect(tid(form, 'slot-option')).toHaveCount(0);
    await expect(live).toHaveText(`Healed piercing check. ${WALK_IN}`);
    expect(await page.evaluate(() => (window as unknown as { __liveSeen: string[] }).__liveSeen)).toContain(`Healed piercing check. ${WALK_IN}`);
    // By keyboard as well: Tattoo consult empties it, the healed check fills it again.
    await form.locator('[data-testid="service-option"][data-service-id="svc_tattoo_consult"]').focus();
    await page.keyboard.press('Enter');
    await expect(live).toHaveText('');
    await healed.focus();
    await page.keyboard.press('Enter');
    await expect(live).toHaveText(`Healed piercing check. ${WALK_IN}`);
    // Nothing was sent, and the page has no time to offer for it.
    expect(await bookingEvents(page)).toEqual([]);
    expect(await page.evaluate(async () => (await window.__surface!.world.booking.openSlots({ serviceId: 'svc_healed_check' })).length)).toBe(0);
  });

  test('MESSAGE THE STUDIO beside it opens the message form; closing that goes back to the control that opened the request', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'new-booking').first().click();
    await tid(page, 'booking-form').locator('[data-testid="service-option"][data-service-id="svc_healed_check"]').click();
    await tid(page, 'walk-in-message').click();
    const root = tid(page, 'surface');
    await expect(root).toHaveAttribute('data-sheet', 'message');
    await expect(page.locator('.bk-sheet__title')).toHaveText('Message the studio');
    expect((await focusedHook(page)).focus).toBe('sheet-title');
    // It is about the healed piercing check, and says so above the text.
    await expect(page.locator('.bk-sheet .bk-about')).toHaveText('About: Healed piercing check');
    await tid(page, 'message-text').fill('Is my helix ready for a new ring?');
    await tid(page, 'booking-name').first().fill('Kim Ode');
    await tid(page, 'booking-contact').first().fill('(555) 0123');
    await tid(page, 'send-message').click();
    const sent = tid(page, 'booking-sent');
    await expect(sent).toContainText('Message sent');
    expect(await sentLine(sent, 'About')).toBe('Healed piercing check');
    await page.waitForTimeout(600);
    // WRITE ANOTHER MESSAGE stays on the same subject.
    await sent.getByRole('button', { name: 'Write another message' }).click();
    await expect(page.locator('.bk-sheet .bk-about')).toHaveText('About: Healed piercing check');
    await tid(page, 'close-sheet').click();
    await expect(root).toHaveAttribute('data-sheet', '');
    expect((await focusedHook(page)).testid).toBe('new-booking');
    // A message, not a request: the desk gets no visit request, and the message names its subject.
    expect(await bookingEvents(page)).toEqual([]);
    const messages = await page.evaluate(async () => (await window.__surface!.world.ports.motherboard.listEvents({ role: 'staff' })).events.filter((e) => e.id.startsWith('evt_bkm_')).map((e) => ({ about: e.about ?? null, summary: e.summary })));
    expect(messages).toEqual([{ about: { service: 'Healed piercing check' }, summary: 'Message from the booking page about a healed piercing check: ‘Is my helix ready for a new ring?’' }]);
    // The chat button still opens a message about nothing in particular.
    await tid(page, 'message-studio').click();
    await expect(root).toHaveAttribute('data-sheet', 'message');
    await expect(page.locator('.bk-sheet .bk-about')).toHaveCount(0);
  });

  test('a customer who opened the message from the healed piercing check but asks about something else closes it and uses the chat button: the subject goes, what they typed stays, and the message sent names no service', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'new-booking').first().click();
    await tid(page, 'booking-form').locator('[data-testid="service-option"][data-service-id="svc_healed_check"]').click();
    await tid(page, 'walk-in-message').click();
    const root = tid(page, 'surface');
    const about = page.locator('.bk-sheet .bk-about');
    await expect(about).toHaveText('About: Healed piercing check');
    await tid(page, 'message-text').fill('Do you sell gift cards?');
    await tid(page, 'booking-name').first().fill('Kim Ode');
    await tid(page, 'booking-contact').first().fill('(555) 0123');
    // Closed unsent, the typed words are kept; the chat button opens them about nothing in particular.
    await tid(page, 'close-sheet').click();
    await expect(root).toHaveAttribute('data-sheet', '');
    await tid(page, 'message-studio').click();
    await expect(root).toHaveAttribute('data-sheet', 'message');
    await expect(about).toHaveCount(0);
    await expect(tid(page, 'message-text')).toHaveValue('Do you sell gift cards?');
    await expect(tid(page, 'message-text')).not.toHaveAttribute('aria-describedby', /.+/);
    await tid(page, 'send-message').click();
    const sent = tid(page, 'booking-sent');
    await expect(sent).toContainText('Message sent');
    await expect(sent.locator('.bk-asked__row dt', { hasText: 'About' })).toHaveCount(0);
    expect(await sentLine(sent, 'Message')).toBe('Do you sell gift cards?');
    const messages = await page.evaluate(async () => (await window.__surface!.world.ports.motherboard.listEvents({ role: 'staff' })).events.filter((e) => e.id.startsWith('evt_bkm_')).map((e) => ({ about: e.about ?? null, summary: e.summary })));
    expect(messages).toEqual([{ about: null, summary: 'Message from the booking page: ‘Do you sell gift cards?’' }]);
  });

  test('opened with the healed piercing check already chosen, as an old link would, it says no booking is needed and shows no times', async ({ page }) => {
    await openSurface(page, 'booking', 'open=request&service=svc_healed_check');
    const form = tid(page, 'booking-form');
    await expect(form.locator('[data-testid="service-option"][data-service-id="svc_healed_check"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(tid(form, 'walk-in')).toContainText(WALK_IN);
    await expect(tid(form, 'slot-option')).toHaveCount(0);
    await expect(tid(form, 'request-booking')).toHaveCount(0);
  });
});

test.describe('Booking page: prepaid cards', () => {
  test('opens on the cards: none active, nothing to spend', async ({ page }) => {
    await openSurface(page, 'booking');
    const summary = tid(page, 'card-summary');
    await expect(summary).toHaveAttribute('data-active', '0');
    await expect(summary).toHaveAttribute('data-total', '5');
    await expect(summary).toContainText(/0 of 5 cards active/i);
    await expect(summary).toContainText('$0.00');
    await expect(tid(page, 'spendable').first()).toContainText('$0.00');
    await expect(tid(page, 'card')).toHaveCount(5);
    await expect(tid(page, 'card-dot')).toHaveCount(5);
    await expect(tid(page, 'surface-demo').first()).toBeVisible();
  });

  test('moving between cards changes the current one', async ({ page }) => {
    await openSurface(page, 'booking');
    const current = () => page.locator('[data-testid="card"][data-current="true"]').getAttribute('data-card-id');
    const first = await current();
    await tid(page, 'card-next').first().click();
    await expect.poll(current).not.toBe(first);
    await tid(page, 'card-prev').first().click();
    await expect.poll(current).toBe(first);
  });

  test('activating a card changes this page only: nothing is charged', async ({ page }) => {
    await openSurface(page, 'booking');
    const current = page.locator('[data-testid="card"][data-current="true"]');
    await expect(current).toHaveAttribute('data-state', 'locked');
    await tid(page, 'activate-card').first().click();
    await expect(current).toHaveAttribute('data-state', 'active');
    await expect(tid(page, 'card-notice').first()).toContainText(/charge|money|payment/i);
    await expect(tid(page, 'card-summary')).toHaveAttribute('data-active', '1');
    const outbound = await page.evaluate(() => window.__surface!.world.ports.outbound?.log?.().length ?? 0);
    expect(outbound).toBe(0);
  });
});

test.describe('Booking page: requesting a visit', () => {
  test('a request is confirmed as a request, not a booking', async ({ page }) => {
    await openSurface(page, 'booking');
    await requestVisit(tid(page, 'surface'), 'Lee Demo');
    const sent = tid(page, 'booking-sent');
    await expect(sent).toBeVisible();
    await expect(sent).toHaveAttribute('data-duplicate', 'false');
    await expect(sent).toContainText(/confirm/i);
  });

  test('a request without a way to reply is refused in plain words', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'new-booking').first().click();
    const form = tid(page, 'booking-form');
    await tid(form, 'service-option').first().click();
    await tid(form, 'slot-option').first().click();
    await tid(form, 'booking-name').fill('Lee Demo');
    await tid(form, 'request-booking').click();
    await expect(tid(page, 'booking-error').first()).toBeVisible();
    await expect(tid(page, 'booking-sent')).toHaveCount(0);
  });

  test('sending another request: the time already asked for is cleared, and each confirmation matches what the desk got', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'new-booking').first().click();
    const form = tid(page, 'booking-form');
    await page.locator('[data-testid="service-option"][data-service-id="svc_piercing"]').click();
    const slot = tid(form, 'slot-option').first();
    const slotId = await slot.getAttribute('data-slot-id');
    await slot.click();
    await tid(form, 'booking-name').fill('Lee Demo');
    await tid(form, 'booking-contact').fill('(555) 0100');
    await tid(form, 'booking-note').fill('Left lobe');
    await tid(form, 'request-booking').click();
    const sent = tid(page, 'booking-sent');
    await expect(sent).toHaveAttribute('data-duplicate', 'false');
    await expect.poll(async () => (await bookingEvents(page)).length).toBe(1);
    await expectAgreement(sent, (await bookingEvents(page))[0]!.summary);

    await expect(sent).not.toHaveAttribute('data-settling', 'true');
    await page.getByRole('button', { name: 'Send another request' }).click();
    await expect(form).toBeVisible();
    // The time went with the first request: it is no longer offered or chosen, and the page says why.
    await expect(page.locator(`[data-testid="slot-option"][data-slot-id="${slotId}"]`)).toHaveCount(0);
    await expect(page.locator('[data-testid="slot-option"][aria-pressed="true"]')).toHaveCount(0);
    await expect(form).toContainText('That time went with your last request. Choose another or leave it open.');
    await expect(tid(form, 'booking-note')).toHaveValue('Left lobe');
    await tid(form, 'booking-note').fill('Left lobe, and a second hole');
    await tid(form, 'request-booking').click();
    await expect(sent).toHaveAttribute('data-duplicate', 'false');
    await expect.poll(async () => (await bookingEvents(page)).length).toBe(2);
    expect(await sentLine(sent, 'When')).toBe('Any time that suits the studio');
    await expectAgreement(sent, (await bookingEvents(page))[1]!.summary);
  });

  test('a time another request took while it was chosen is refused in plain words, and the open times reload', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'new-booking').first().click();
    const form = tid(page, 'booking-form');
    await page.locator('[data-testid="service-option"][data-service-id="svc_piercing"]').click();
    const slot = tid(form, 'slot-option').first();
    const slotId = await slot.getAttribute('data-slot-id');
    await slot.click();
    await tid(form, 'booking-name').fill('Lee Demo');
    await tid(form, 'booking-contact').fill('(555) 0100');
    // Someone else asks for the same time first.
    const other = await page.evaluate(
      (id) => window.__surface!.world.booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: id, name: 'Rae Okafor', contact: '(555) 0142', note: '' }).then((r) => r.ok),
      slotId,
    );
    expect(other).toBe(true);
    await tid(form, 'request-booking').click();
    await expect(tid(page, 'booking-error')).toHaveText(/That time was just requested\. Choose another\./);
    await expect(tid(page, 'booking-sent')).toHaveCount(0);
    await expect(page.locator(`[data-testid="slot-option"][data-slot-id="${slotId}"]`)).toHaveCount(0);
    await expect(page.locator('[data-testid="slot-option"][aria-pressed="true"]')).toHaveCount(0);
    expect((await bookingEvents(page)).map((e) => e.from)).toEqual(['Rae Okafor']);
  });

  test('a double click on REQUEST VISIT sends once and leaves the confirmation on screen', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'new-booking').first().click();
    const form = tid(page, 'booking-form');
    await tid(form, 'service-option').first().click();
    await tid(form, 'slot-option').first().click();
    await tid(form, 'booking-name').fill('Lee Demo');
    await tid(form, 'booking-contact').fill('(555) 0100');
    await doubleClickAt(page, tid(form, 'request-booking'));
    const sent = tid(page, 'booking-sent');
    await expect(sent).toBeVisible();
    await expect(form).toHaveCount(0);
    await expect(sent).not.toHaveAttribute('data-settling', 'true');
    await expect(sent).toBeVisible();
    expect(await bookingEvents(page)).toHaveLength(1);
    // Once settled, the buttons answer as usual.
    await page.getByRole('button', { name: 'Send another request' }).click();
    await expect(form).toBeVisible();
  });

  test('a double click on SEND MESSAGE leaves the confirmation on screen; WRITE ANOTHER MESSAGE then works', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'message-studio').first().click();
    await tid(page, 'message-text').fill('Do you pierce on Sundays?');
    await tid(page, 'booking-name').first().fill('Lee Demo');
    await tid(page, 'booking-contact').first().fill('(555) 0100');
    await doubleClickAt(page, tid(page, 'send-message'));
    const sent = tid(page, 'booking-sent');
    await expect(sent).toBeVisible();
    await expect(tid(page, 'message-text')).toHaveCount(0);
    await expect(sent).not.toHaveAttribute('data-settling', 'true');
    await expect(sent).toBeVisible();
    await page.getByRole('button', { name: 'Write another message' }).click();
    await expect(tid(page, 'message-text')).toBeVisible();
  });

  test('a confirmation opens at its top: the mark and the title show, even when the form was scrolled down to its button', async ({ page }) => {
    /** Where the confirmation's mark sits in the sheet, once settled. */
    async function sentPlace(): Promise<{ scrollTop: number; markTop: number; markBottom: number; bodyHeight: number }> {
      const sent = tid(page, 'booking-sent');
      await expect(sent).not.toHaveAttribute('data-settling', 'true');
      return sent.evaluate((el) => {
        const body = el.closest('.bk-sheet__body')!;
        const b = body.getBoundingClientRect();
        const m = el.querySelector('.bk-sent__mark')!.getBoundingClientRect();
        return { scrollTop: body.scrollTop, markTop: m.top - b.top, markBottom: m.bottom - b.top, bodyHeight: b.height };
      });
    }
    async function scrollFormToBottom(): Promise<void> {
      await page.locator('.bk-sheet__body').last().evaluate((body) => body.scrollTo({ top: body.scrollHeight }));
    }

    await openSurface(page, 'booking');
    await tid(page, 'new-booking').first().click();
    const form = tid(page, 'booking-form');
    await tid(form, 'service-option').first().click();
    await tid(form, 'slot-option').first().click();
    await tid(form, 'booking-name').fill('Lee Demo');
    await tid(form, 'booking-contact').fill('(555) 0100');
    await tid(form, 'booking-note').fill('First piercing, left lobe.');
    await scrollFormToBottom();
    await tid(form, 'request-booking').click();
    const request = await sentPlace();
    expect(request.scrollTop, 'request: the sheet starts at its top').toBe(0);
    expect(request.markTop, 'request: the mark is not above the sheet').toBeGreaterThanOrEqual(0);
    expect(request.markBottom, 'request: the mark is inside the sheet').toBeLessThanOrEqual(request.bodyHeight);
    await expect(tid(page, 'booking-sent').locator('[data-focus="sent-title"]')).toBeFocused();

    await page.getByRole('button', { name: 'Done' }).click();
    await tid(page, 'message-studio').first().click();
    await tid(page, 'message-text').fill('Do you pierce on Sundays?');
    await scrollFormToBottom();
    await tid(page, 'send-message').click();
    const message = await sentPlace();
    expect(message.scrollTop, 'message: the sheet starts at its top').toBe(0);
    expect(message.markTop, 'message: the mark is not above the sheet').toBeGreaterThanOrEqual(0);
    expect(message.markBottom, 'message: the mark is inside the sheet').toBeLessThanOrEqual(message.bodyHeight);
    await expect(tid(page, 'booking-sent').locator('[data-focus="sent-title"]')).toBeFocused();
  });

  test('alone in its own window, the confirmation says the request and the message are kept on this page only, until it reloads or closes', async ({ page }) => {
    await openSurface(page, 'booking');
    await requestVisit(tid(page, 'surface'), 'Lee Demo');
    const sent = tid(page, 'booking-sent');
    await expect(sent).toContainText(
      'Demo: this request is kept on this page only, until the page is reloaded or closed. On the handoff page, where every surface shares one studio, it arrives at the desk.',
    );
    await expect(sent).not.toContainText('went to the demo front desk');
    await expect(sent).not.toContainText('stays in this window');
    await expect(sent).toHaveAttribute('data-shared', 'false');
    await expect(sent).not.toHaveAttribute('data-settling', 'true');
    await page.getByRole('button', { name: 'Done' }).click();
    await tid(page, 'message-studio').first().click();
    await tid(page, 'message-text').fill('Do you pierce on Sundays?');
    await tid(page, 'send-message').click();
    await expect(sent).toContainText(
      'Demo: this message is kept on this page only, until the page is reloaded or closed. On the handoff page, where every surface shares one studio, it arrives at the desk.',
    );
  });

  test('the same message again with the name in other letters is already sent, and the confirmation shows the name the desk has', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'message-studio').first().click();
    await tid(page, 'message-text').fill('Can I bring a friend?');
    await tid(page, 'booking-name').first().fill('Desk Match');
    await tid(page, 'booking-contact').first().fill('desk@example.com');
    await tid(page, 'send-message').click();
    const sent = tid(page, 'booking-sent');
    await expect(sent).toHaveAttribute('data-duplicate', 'false');
    await expect(sent).not.toHaveAttribute('data-settling', 'true');
    await page.getByRole('button', { name: 'Write another message' }).click();
    await tid(page, 'message-text').fill('Can I bring a friend?');
    await tid(page, 'booking-name').first().fill('DESK MATCH');
    await tid(page, 'send-message').click();
    await expect(sent).toHaveAttribute('data-duplicate', 'true');
    await expect(sent).toContainText('Already sent');
    expect(await sentLine(sent, 'Name')).toBe('Desk Match');
    const kept = await page.evaluate(async () => {
      const { events } = await window.__surface!.world.ports.motherboard.listEvents({ role: 'staff' });
      return events.filter((e) => e.id.startsWith('evt_bkm_')).map((e) => e.from.displayName);
    });
    expect(kept).toEqual(['Desk Match']);
  });

  test('a message to the studio can be written and sent', async ({ page }) => {
    await openSurface(page, 'booking');
    await tid(page, 'message-studio').first().click();
    await tid(page, 'message-text').fill('Do you pierce on Sundays?');
    const name = tid(page, 'booking-name');
    if (await name.count()) await name.first().fill('Lee Demo');
    const contact = tid(page, 'booking-contact');
    if (await contact.count()) await contact.first().fill('(555) 0100');
    await tid(page, 'send-message').click();
    await expect.poll(() => page.evaluate(async () => (await window.__surface!.world.ports.motherboard.listEvents({ role: 'staff' })).events.some((e) => e.id.startsWith('evt_bkm_')))).toBe(true);
  });
});

test.describe('Artist calendar', () => {
  test('one artist’s day: the next client, the visits, a now line', async ({ page }) => {
    await openSurface(page, 'artist', 'artist=Mika');
    await expect(page.locator('[data-testid="artist-picker"][aria-pressed="true"]')).toContainText('Mika');
    await expect(tid(page, 'artist-next')).toBeVisible();
    expect(await tid(page, 'artist-visit').count()).toBeGreaterThanOrEqual(1);
    await expect(tid(page, 'now-line').first()).toBeAttached();
    await expect(tid(page, 'surface-demo').first()).toBeVisible();
  });

  test('alone in its own window, a saved note says it is kept on this page only, until it reloads or closes, not that the desk sees it', async ({ page }) => {
    await openSurface(page, 'artist', 'artist=Mika');
    await tid(page, 'artist-note-field').first().fill('Stencil ready.');
    await tid(page, 'artist-note-save').first().click();
    const saved = tid(page, 'artist-note-saved');
    await expect(saved).toBeVisible();
    await expect(saved).toHaveAttribute('data-shared', 'false');
    const kept = 'Demo: this note is kept on this page only, until the page is reloaded or closed. On the handoff page, where every surface shares one studio, it arrives at the desk.';
    await expect(saved).toContainText(kept);
    await expect(saved).toContainText('Nothing is sent to the client.');
    await expect(saved).not.toContainText('stays in this window');
    const said = page.locator('[role="status"]').filter({ hasText: 'Note saved' });
    await expect(said).toHaveText(`Note saved. ${kept} Nothing is sent to the client.`);
  });

  test('switching artist shows that artist’s day', async ({ page }) => {
    await openSurface(page, 'artist', 'artist=Mika');
    const mika = await tid(page, 'artist-visit').evaluateAll((els) => els.map((e) => e.getAttribute('data-visit-id')));
    await page.locator('[data-testid="artist-picker"]', { hasText: 'Jun' }).click();
    await expect(page.locator('[data-testid="artist-picker"][aria-pressed="true"]')).toContainText('Jun');
    await expect.poll(() => tid(page, 'artist-visit').evaluateAll((els) => els.map((e) => e.getAttribute('data-visit-id')))).not.toEqual(mika);
  });
});

test.describe('One studio, every surface', () => {
  async function openHandoff(page: Page): Promise<void> {
    await page.goto(ARTIFACT);
    await expect(tid(page, 'frame')).toHaveCount(5);
    await page.waitForFunction(() => !!window.__preview?.desk && Object.keys(window.__preview.surfaces).length === 5);
  }
  const frame = (page: Page, id: string) => page.locator(`[data-testid="frame-host"][data-frame="${id}"]`);

  test('a visit requested through the booking page after the photo is Today’s newest arrival and first in Inbox', async ({ page }) => {
    await openDesk(page);
    await deliverPhoto(page);
    await expect(tid(page, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID);
    // Sent through this studio's own booking page port, in the same demo minute as the photo.
    const id = await page.evaluate(() =>
      window.__uplift!
        .world()
        .booking.requestBooking({ serviceId: 'svc_piercing', artistId: null, slotId: null, name: 'Lee Demo', contact: '(555) 0100', note: '' })
        .then((r) => (r.ok ? r.event.id : null)),
    );
    expect(id).toBeTruthy();
    await expect(tid(page, 'newest-intake')).toHaveAttribute('data-event-id', id!);
    await expect(tid(page, 'newest-intake')).toContainText('A booking event came in from Lee Demo');
    await goTo(page, 'inbox');
    const rows = tid(page, 'intake-row');
    await expect(rows.first()).toHaveAttribute('data-event-id', id!);
    await expect(rows.nth(1)).toHaveAttribute('data-event-id', PHOTO_EVENT_ID);
  });

  test('a visit requested on the booking page after the photo arrives is the newest arrival on the desk', async ({ page }) => {
    await openHandoff(page);
    const desk = frame(page, 'desk-desktop');
    // The photo arrives on its own 2.6 s after the page opens. The demo clock stands still, so the
    // request below is seen in the same minute: it must still come first, because it came later.
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID, { timeout: 10_000 });
    await requestVisit(frame(page, 'booking'), 'Lee Demo');
    await expect(tid(frame(page, 'booking'), 'booking-sent')).toBeVisible();
    const id = await page.evaluate(async () => {
      const { events } = await window.__preview!.world.ports.motherboard.listEvents({ role: 'staff' });
      return events.find((e) => e.id.startsWith('evt_bkp_'))?.id ?? null;
    });
    expect(id).toBeTruthy();
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', id!);
    await expect(tid(desk, 'newest-intake')).toContainText('A booking event came in from Lee Demo');
    await expect(tid(frame(page, 'desk-phone'), 'newest-intake')).toHaveAttribute('data-event-id', id!);
    await tid(desk, 'nav-inbox').first().click();
    const rows = tid(desk, 'intake-row');
    await expect(rows.first()).toHaveAttribute('data-event-id', id!);
    await expect(rows.nth(1)).toHaveAttribute('data-event-id', PHOTO_EVENT_ID);
  });

  test('a visit requested on the booking page gets a brief and a reply draft at the desk; queued, Review shows who proposed it and where it came from, and approving sends nothing', async ({ page }, info) => {
    await openHandoff(page);
    // The desk on the screen this project stands for: the desk computer, or the iPhone.
    const desk = frame(page, isPhone(info.project.name) ? 'desk-phone' : 'desk-desktop');
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID, { timeout: 10_000 });

    // The customer asks for a tattoo consult at the first open time, leaving "Any artist" pressed:
    // that time is with Mika, but Mika was not asked for.
    const booking = frame(page, 'booking');
    await tid(booking, 'new-booking').first().click();
    const form = tid(booking, 'booking-form');
    await tid(form, 'service-option').filter({ hasText: 'Tattoo consult' }).first().click();
    await tid(form, 'slot-option').first().click();
    await tid(form, 'booking-name').fill('Lena Cruz');
    await tid(form, 'booking-contact').fill('(555) 0199');
    await tid(form, 'request-booking').click();
    await expect(tid(booking, 'booking-sent')).toBeVisible();
    const id = await page.evaluate(async () => {
      const { events } = await window.__preview!.world.ports.motherboard.listEvents({ role: 'staff' });
      return events.find((e) => e.id.startsWith('evt_bkp_'))?.id ?? null;
    });
    expect(id).toBeTruthy();

    // At the desk: open it and ask for the brief.
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', id!);
    await tid(tid(desk, 'newest-intake'), 'intake-row').first().click();
    const item = tid(desk, 'item');
    await expect(item).toHaveAttribute('data-item-id', id!);
    await tid(item, 'ask-brief').click();
    const turn = tid(item, 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered', { timeout: 10_000 });
    for (const text of ['Service asked for: tattoo consult.', 'Artist asked for: any artist. The time asked for is with Mika.', 'Contact: Lena Cruz, (555) 0199.']) {
      const fact = tid(turn, 'ai-fact').filter({ hasText: text });
      await expect(fact, `“${text}” is on record`).toHaveCount(1);
      await expect(tid(fact, 'ai-source'), `“${text}” is sourced to the booking-page event`).toHaveAttribute('data-evidence-id', id!);
    }
    await expect(tid(turn, 'ai-fact').filter({ hasText: /^Day and time asked for: Saturday, Dec 5 at \d{1,2}:\d{2} [AP]M/ })).toHaveCount(1);
    const missing = tid(turn, 'ai-missing');
    await expect(missing).toContainText('(555) 0199 is not linked to a client record.');
    await expect(missing).toContainText('Confirming books it in the booking app. UPLIFT OS does not book.');
    await expect(turn).not.toContainText('No suggestion.');

    // The next step and its draft: labelled, sourced, editable.
    const draft = tid(turn, 'draft');
    await expect(draft).toHaveAttribute('data-draft-status', 'draft');
    await expect(draft).toContainText('Confirm the request in the booking app, then reply to Lena.');
    await expect(draft).toContainText('Suggested by UPLIFT AI for Lena Cruz, by text.');
    await expect(tid(draft, 'ai-source').first()).toHaveAttribute('data-evidence-id', id!);
    const text = tid(draft, 'draft-text');
    await expect(text).toHaveValue(/^Hi Lena, thanks for your request for a tattoo consult on Saturday, Dec 5 at \d{1,2}:\d{2} [AP]M with Mika\. We will confirm it shortly\.$/);
    const edited = 'Hi Lena, thanks for your request for a tattoo consult with Mika. We will confirm it by text shortly.';
    await text.fill(edited);
    await tid(draft, 'queue-draft').click();
    await expect(tid(turn, 'draft')).toHaveAttribute('data-draft-status', 'queued');
    await expect(tid(turn, 'draft')).toContainText('Nothing was sent.');

    // Review: who proposed it, where it came from, and what is missing; APPROVE has no external effect.
    const proposalId = await page.evaluate((text) => window.__preview!.desk!.getState().proposals.find((p) => p.text === text)?.id ?? null, edited);
    expect(proposalId).toBeTruthy();
    await tid(desk, 'nav-review').first().click();
    await expect(tid(desk, 'shell')).toHaveAttribute('data-view', 'review');
    const row = desk.locator(`[data-testid="proposal-row"][data-proposal-id="${proposalId}"]`);
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /open/i }).click();
    const proposal = tid(desk, 'proposal');
    await expect(proposal).toHaveAttribute('data-proposal-id', proposalId!);
    await expect(tid(proposal, 'proposed-by')).toContainText('Dana, front desk');
    await expect(tid(proposal, 'proposal-source')).toContainText('Booking page (demo)');
    await expect(proposal).toContainText(edited);
    await expect(proposal).toContainText('Confirming books it in the booking app. UPLIFT OS does not book.');
    await tid(proposal, 'approve').click();
    await expect(tid(desk, 'proposal')).toHaveAttribute('data-status', 'approved');
    await expect(tid(desk, 'no-effect')).toContainText(/nothing was sent/i);
    expect(await outboundAttempts(page)).toBe(0);
    expect(await page.evaluate(() => window.__preview!.phone!.getState().outboundAttempts)).toBe(0);
    // Approving booked nothing: Brain holds no visit for Lena Cruz.
    const booked = await page.evaluate(async () => {
      const r = await window.__preview!.world.ports.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'] });
      return r.records.some((v) => v.kind === 'appointment' && v.clientName === 'Lena Cruz');
    });
    expect(booked).toBe(false);
  });

  /** Ask for a visit on the booking frame, then open it at the desk and get its brief. Returns the answered turn. */
  async function requestAndBrief(page: Page, desk: Locator, ask: { service: string; artistId?: string; name: string; contact: string }): Promise<{ id: string; turn: Locator }> {
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID, { timeout: 10_000 });
    const booking = frame(page, 'booking');
    await tid(booking, 'new-booking').first().click();
    const form = tid(booking, 'booking-form');
    await tid(form, 'service-option').filter({ hasText: ask.service }).first().click();
    if (ask.artistId) {
      const artist = form.locator(`[data-testid="artist-option"][data-artist-id="${ask.artistId}"]`);
      await artist.click();
      await expect(artist).toHaveAttribute('aria-pressed', 'true');
    } else {
      await expect(form.locator('[data-testid="artist-option"][data-artist-id=""]')).toHaveAttribute('aria-pressed', 'true');
    }
    await tid(form, 'slot-option').first().click();
    await tid(form, 'booking-name').fill(ask.name);
    await tid(form, 'booking-contact').fill(ask.contact);
    await tid(form, 'request-booking').click();
    await expect(tid(booking, 'booking-sent')).toBeVisible();
    const id = await page.evaluate(async () => {
      const { events } = await window.__preview!.world.ports.motherboard.listEvents({ role: 'staff' });
      return events.find((e) => e.id.startsWith('evt_bkp_'))?.id ?? null;
    });
    expect(id).toBeTruthy();
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', id!);
    await tid(tid(desk, 'newest-intake'), 'intake-row').first().click();
    const item = tid(desk, 'item');
    await expect(item).toHaveAttribute('data-item-id', id!);
    await tid(item, 'ask-brief').click();
    const turn = tid(item, 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered', { timeout: 10_000 });
    return { id: id!, turn };
  }

  test('a request with Mika picked by name is briefed as asked for Mika, and nothing says any artist', async ({ page }, info) => {
    await openHandoff(page);
    const desk = frame(page, isPhone(info.project.name) ? 'desk-phone' : 'desk-desktop');
    const { id, turn } = await requestAndBrief(page, desk, { service: 'Tattoo consult', artistId: 'art_mika', name: 'Lena Cruz', contact: '(555) 0199' });
    const fact = tid(turn, 'ai-fact').filter({ hasText: /^Artist asked for/ });
    await expect(fact).toHaveCount(1);
    await expect(fact).toContainText('Artist asked for: Mika.');
    await expect(tid(fact, 'ai-source')).toHaveAttribute('data-evidence-id', id);
    await expect(turn).not.toContainText(/any artist/i);
    await expect(tid(turn, 'ai-missing')).not.toContainText('The request names no artist.');
    await expect(tid(tid(turn, 'draft'), 'draft-text')).toHaveValue(/ with Mika\. We will confirm it shortly\.$/);
  });

  test('the booking frame sends no request for a healed piercing check; one that reaches the desk some other way is answered with the studio decision, not with “we will confirm it”', async ({ page }, info) => {
    await openHandoff(page);
    const desk = frame(page, isPhone(info.project.name) ? 'desk-phone' : 'desk-desktop');
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID, { timeout: 10_000 });
    // On the booking frame: no times and no REQUEST VISIT for it, so the page cannot make the request.
    const booking = frame(page, 'booking');
    await tid(booking, 'new-booking').first().click();
    const form = tid(booking, 'booking-form');
    await form.locator('[data-testid="service-option"][data-service-id="svc_healed_check"]').click();
    await expect(tid(form, 'walk-in')).toContainText('No booking needed: come by during open hours.');
    await expect(tid(form, 'slot-option')).toHaveCount(0);
    await expect(tid(form, 'request-booking')).toHaveCount(0);
    // One could still arrive from the real booking app: built directly, as the booking page used to send it.
    const id = await page.evaluate(async () => {
      const world = window.__preview!.world;
      const service = (await world.booking.services()).find((s) => s.walkIn)!;
      const now = world.now();
      const label = 'Booking page (demo)';
      return world.ports.motherboard.deliver({
        id: 'evt_bkp_walkin',
        channel: 'booking',
        connectionId: 'booking_page',
        from: { displayName: 'Kim Ode', handle: '(555) 0123', personId: null },
        summary: `New request from the booking page: ${service.name.toLowerCase()}, Saturday, Dec 5 at 12:00 PM, any artist. That time is with Jun.`,
        attachment: null,
        linkedRecordIds: [],
        provenance: { sourceId: 'bkp_req_walkin', sourceLabel: label, observedAt: now, checkedAt: now, recordedBy: label, mode: 'demo' },
        request: { service: service.name, startsAt: `${now.slice(0, 10)}T12:00`, withStaff: null, timeWith: 'Jun', note: '' },
      }).event.id;
    });
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', id);
    await tid(tid(desk, 'newest-intake'), 'intake-row').first().click();
    const item = tid(desk, 'item');
    await expect(item).toHaveAttribute('data-item-id', id);
    await tid(item, 'ask-brief').click();
    const turn = tid(item, 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered', { timeout: 10_000 });
    const decision = tid(turn, 'ai-fact').filter({ hasText: 'Studio decision: Healed-piercing checks do not need a booking. Clients can come by during open hours.' });
    await expect(decision).toHaveCount(1);
    await expect(tid(decision, 'ai-source'), 'the decision is sourced to Brain').toHaveAttribute('data-evidence-id', 'dec_healed_checks');
    await expect(tid(turn, 'ai-fact').filter({ hasText: 'Artist asked for: any artist. The time asked for is with Jun.' })).toHaveCount(1);
    await expect(tid(tid(turn, 'ai-fact').filter({ hasText: 'Service asked for: healed piercing check.' }), 'ai-source')).toHaveAttribute('data-evidence-id', id);
    await expect(tid(turn, 'ai-missing')).not.toContainText('Confirming books it in the booking app.');
    const draft = tid(turn, 'draft');
    await expect(draft).toHaveAttribute('data-draft-status', 'draft');
    await expect(draft).toContainText('Answer with the studio decision on healed-piercing checks.');
    await expect(draft).not.toContainText('Confirm the request in the booking app');
    await expect(tid(draft, 'draft-text')).toHaveValue('Hi Kim, thanks for your request. No booking is needed for a healed piercing check: you can come by any time we are open.');
    // The booking page itself sent nothing.
    expect(await page.evaluate(async () => (await window.__preview!.world.ports.motherboard.listEvents({ role: 'staff' })).events.filter((e) => /^evt_bkp_\d/.test(e.id)).length)).toBe(0);
    expect(await outboundAttempts(page)).toBe(0);
  });

  test('a message sent from the booking page with a client’s phone gets an acknowledging draft, and the not-linked caveat is in what is missing', async ({ page }, info) => {
    await openHandoff(page);
    const desk = frame(page, isPhone(info.project.name) ? 'desk-phone' : 'desk-desktop');
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID, { timeout: 10_000 });
    const booking = frame(page, 'booking');
    await tid(booking, 'message-studio').first().click();
    await tid(booking, 'message-text').fill('Running 10 min late now, sorry!');
    await tid(booking, 'booking-name').first().fill('Rae Okafor');
    await tid(booking, 'booking-contact').first().fill('(555) 0142');
    await tid(booking, 'send-message').click();
    const messageId = () => page.evaluate(async () => (await window.__preview!.world.ports.motherboard.listEvents({ role: 'staff' })).events.find((e) => e.id.startsWith('evt_bkm_'))?.id ?? null);
    await expect.poll(messageId).toBeTruthy();
    const id = (await messageId())!;
    await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', id);
    await tid(tid(desk, 'newest-intake'), 'intake-row').first().click();
    const item = tid(desk, 'item');
    await expect(item).toHaveAttribute('data-item-id', id);
    await tid(item, 'ask-brief').click();
    const turn = tid(item, 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered', { timeout: 10_000 });
    const missing = tid(turn, 'ai-missing');
    await expect(missing).toContainText('Same phone as Rae Okafor, not linked. A person has to decide whether they are the same client.');
    await expect(missing).toContainText('The demo provider does not read what a customer writes, so it offers no answer. Someone at the studio has to answer it.');
    await expect(missing).not.toContainText('Nothing on record answers this message.');
    const draft = tid(turn, 'draft');
    await expect(draft).toHaveAttribute('data-draft-status', 'draft');
    await expect(tid(draft, 'draft-text')).toHaveValue('Hi Rae, thanks for your message. The studio has it and will get back to you shortly.');
    expect(await outboundAttempts(page)).toBe(0);
  });

  for (const from of ['the website frame’s MESSAGE THE STUDIO', 'the booking frame’s walk-in panel'] as const) {
    test(`a message about the healed piercing check from ${from} says what it is about; at the desk GET BRIEF cites the studio decision and the draft answers with it`, async ({ page }, info) => {
      await openHandoff(page);
      const desk = frame(page, isPhone(info.project.name) ? 'desk-phone' : 'desk-desktop');
      await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', PHOTO_EVENT_ID, { timeout: 10_000 });
      const booking = frame(page, 'booking');
      if (from === 'the website frame’s MESSAGE THE STUDIO') {
        await tid(frame(page, 'website').locator('[data-testid="site-service"][data-service-id="svc_healed_check"]'), 'walk-in-message').click();
      } else {
        await tid(booking, 'new-booking').first().click();
        await tid(booking, 'booking-form').locator('[data-testid="service-option"][data-service-id="svc_healed_check"]').click();
        await tid(booking, 'walk-in-message').click();
      }
      await expect(tid(booking, 'surface')).toHaveAttribute('data-sheet', 'message');
      await expect(booking.locator('.bk-sheet .bk-about')).toHaveText('About: Healed piercing check');
      // The same words as the seeded Instagram DM the desk answers with the decision.
      await tid(booking, 'message-text').fill('Do I need to book for a healed piercing check, or can I just come by?');
      await tid(booking, 'booking-name').first().fill('Kim Ode');
      await tid(booking, 'booking-contact').first().fill('(555) 0123');
      await tid(booking, 'send-message').click();
      await expect(tid(booking, 'booking-sent')).toContainText('Message sent');
      const messageId = () => page.evaluate(async () => (await window.__preview!.world.ports.motherboard.listEvents({ role: 'staff' })).events.find((e) => e.id.startsWith('evt_bkm_'))?.id ?? null);
      await expect.poll(messageId).toBeTruthy();
      const id = (await messageId())!;
      await expect(tid(desk, 'newest-intake')).toHaveAttribute('data-event-id', id);
      await tid(tid(desk, 'newest-intake'), 'intake-row').first().click();
      const item = tid(desk, 'item');
      await expect(item).toHaveAttribute('data-item-id', id);
      await expect(item).toContainText('Message from the booking page about a healed piercing check');
      await tid(item, 'ask-brief').click();
      const turn = tid(item, 'ai-turn').last();
      await expect(turn).toHaveAttribute('data-status', 'answered', { timeout: 10_000 });
      await expect(tid(tid(turn, 'ai-fact').filter({ hasText: 'Service it is about: healed piercing check.' }), 'ai-source')).toHaveAttribute('data-evidence-id', id);
      const decision = tid(turn, 'ai-fact').filter({ hasText: 'Studio decision: Healed-piercing checks do not need a booking. Clients can come by during open hours.' });
      await expect(decision).toHaveCount(1);
      await expect(tid(decision, 'ai-source'), 'the decision is sourced to Brain').toHaveAttribute('data-evidence-id', 'dec_healed_checks');
      const missing = tid(turn, 'ai-missing');
      await expect(missing).not.toContainText('Nothing on record answers this message.');
      await expect(missing).not.toContainText('so it offers no answer');
      await expect(missing).toContainText('The demo provider does not read what a customer writes, so the draft answers only what the message is about. Check that it asks nothing more.');
      const draft = tid(turn, 'draft');
      await expect(draft).toHaveAttribute('data-draft-status', 'draft');
      await expect(draft).toContainText('Answer with the studio decision on healed-piercing checks.');
      await expect(tid(draft, 'draft-text')).toHaveValue('Hi Kim, thanks for your message. No booking is needed for a healed piercing check: you can come by any time we are open.');
      expect(await outboundAttempts(page)).toBe(0);
    });
  }

  test('BOOK on the website frame opens the request on the booking frame', async ({ page }) => {
    await openHandoff(page);
    await frame(page, 'website').locator('[data-testid="site-service"][data-service-id="svc_tattoo_consult"] [data-testid="book-visit"]').click();
    const booking = frame(page, 'booking');
    await expect(tid(booking, 'booking-form')).toBeVisible();
    await expect(booking.locator('[data-testid="service-option"][data-service-id="svc_tattoo_consult"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('BOOK A VISIT on the website frame opens the request on the booking frame with no service chosen', async ({ page }) => {
    await openHandoff(page);
    await tid(frame(page, 'website'), 'book-visit').nth(1).click();
    const booking = frame(page, 'booking');
    await expect(tid(booking, 'booking-form')).toBeVisible();
    await expect(booking.locator('[data-testid="service-option"][aria-pressed="true"]')).toHaveCount(0);
  });

  test('See your cards on the website frame shows the booking frame’s cards: it opens no request and closes a sheet that is open', async ({ page }) => {
    await openHandoff(page);
    const website = frame(page, 'website');
    const booking = frame(page, 'booking');
    const root = tid(booking, 'surface');
    const cards = website.getByRole('link', { name: 'See your cards on the booking page' });

    // Nothing open: the link brings the booking frame into view and leaves the cards showing.
    await cards.click();
    await expect(booking).toBeInViewport();
    await page.waitForTimeout(300);
    await expect(tid(booking, 'booking-form')).toHaveCount(0);
    await expect(root).toHaveAttribute('data-sheet', '');
    await expect(tid(booking, 'card-summary')).toBeVisible();

    // A request open on the booking page: the link closes it, and focus stays with the link.
    await tid(booking, 'new-booking').first().click();
    await expect(tid(booking, 'booking-form')).toBeVisible();
    await cards.click();
    await expect(tid(booking, 'booking-form')).toHaveCount(0);
    await expect(root).toHaveAttribute('data-sheet', '');
    await expect(cards).toBeFocused();

    // A message open: closed the same way.
    await tid(booking, 'message-studio').first().click();
    await expect(tid(booking, 'message-text')).toBeVisible();
    await cards.click();
    await expect(tid(booking, 'message-text')).toHaveCount(0);
    await expect(root).toHaveAttribute('data-sheet', '');
    await expect(tid(booking, 'card')).toHaveCount(5);
  });

  test('MESSAGE THE STUDIO beside the healed piercing check on the website frame opens the booking frame’s message form, from the cards, a request or a sent message', async ({ page }) => {
    await openHandoff(page);
    const website = frame(page, 'website');
    const booking = frame(page, 'booking');
    const root = tid(booking, 'surface');
    const healed = website.locator('[data-testid="site-service"][data-service-id="svc_healed_check"]');
    await expect(tid(healed, 'book-visit')).toHaveCount(0);
    await expect(tid(healed, 'walk-in')).toHaveText('No booking needed: come by during open hours.');
    const ask = tid(healed, 'walk-in-message');

    // From the cards: the message form opens, about the healed check, and the booking frame comes into view.
    await ask.click();
    await expect(booking).toBeInViewport();
    await expect(root).toHaveAttribute('data-sheet', 'message');
    await expect(tid(booking, 'message-text')).toBeVisible();
    const about = booking.locator('.bk-sheet .bk-about');
    await expect(about).toHaveText('About: Healed piercing check');
    await tid(booking, 'close-sheet').click();
    await expect(root).toHaveAttribute('data-sheet', '');

    // The booking frame's own chat button opens a message about nothing in particular; the website's
    // MESSAGE THE STUDIO, asked while it is open, makes it about the healed check and keeps what was typed.
    await tid(booking, 'message-studio').first().click();
    await expect(root).toHaveAttribute('data-sheet', 'message');
    await expect(about).toHaveCount(0);
    await tid(booking, 'message-text').fill('Can I come by at 3?');
    await ask.click();
    await expect(about).toHaveText('About: Healed piercing check');
    await expect(tid(booking, 'message-text')).toHaveValue('Can I come by at 3?');
    await tid(booking, 'message-text').fill('');
    await tid(booking, 'close-sheet').click();
    await expect(root).toHaveAttribute('data-sheet', '');

    // From an open request: the message form takes its place.
    await tid(booking, 'new-booking').first().click();
    await expect(tid(booking, 'booking-form')).toBeVisible();
    await ask.click();
    await expect(root).toHaveAttribute('data-sheet', 'message');
    await expect(tid(booking, 'booking-form')).toHaveCount(0);

    // After a message was sent: a new message form, not the old confirmation; name and contact are kept.
    await tid(booking, 'message-text').fill('Can I come by Tuesday?');
    await tid(booking, 'booking-name').first().fill('Kim Ode');
    await tid(booking, 'booking-contact').first().fill('(555) 0123');
    await tid(booking, 'send-message').click();
    await expect(tid(booking, 'booking-sent')).toContainText('Message sent');
    await ask.click();
    await expect(tid(booking, 'booking-sent')).toHaveCount(0);
    await expect(tid(booking, 'message-text')).toHaveValue('');
    await expect(tid(booking, 'booking-name').first()).toHaveValue('Kim Ode');
    await expect(about).toHaveText('About: Healed piercing check');
    expect(await outboundAttempts(page)).toBe(0);
  });

  test('BOOK and MESSAGE THE STUDIO on the website frame bring the booking frame into view with the sheet they open: all of it where it fits below the controls, else from its top', async ({ page }) => {
    for (const [what, control] of [
      ['BOOK', '[data-testid="site-service"][data-service-id="svc_piercing"] [data-testid="book-visit"]'],
      ['MESSAGE THE STUDIO', '[data-testid="site-service"][data-service-id="svc_healed_check"] [data-testid="walk-in-message"]'],
    ] as const) {
      await openHandoff(page);
      const booking = frame(page, 'booking');
      await frame(page, 'website').locator(control).click();
      const title = booking.locator('[role="dialog"] #bk-sheet-title');
      await expect(title).toBeVisible();
      // The page scrolls smoothly: wait until it has stopped.
      const scroller = page.locator('[data-testid="handoff"]');
      await page.waitForTimeout(150);
      let last = -1;
      await expect
        .poll(
          async () => {
            const now = await scroller.evaluate((el) => el.scrollTop);
            const still = now === last;
            last = now;
            return still;
          },
          { intervals: [200], timeout: 5000 },
        )
        .toBe(true);

      const viewport = page.viewportSize()!;
      const controls = page.locator('.ho-controls');
      const sticky = (await controls.evaluate((el) => getComputedStyle(el).position)) === 'sticky';
      const bar = (await controls.boundingBox())!;
      // Below the controls where they stay at the top of a wide page; the whole window otherwise.
      const top = sticky ? bar.y + bar.height : 0;
      const room = viewport.height - top;
      const figure = (await page.locator('[data-testid="frame"][data-frame="booking"]').boundingBox())!;
      if (figure.height < room) {
        expect(figure.y, `${what}: the booking frame is not under the controls`).toBeGreaterThanOrEqual(top - 1);
        expect(figure.y + figure.height, `${what}: all of the booking frame is in the window`).toBeLessThanOrEqual(viewport.height + 1);
      } else {
        expect(Math.abs(figure.y - top), `${what}: the booking frame, taller than the window, shows from its top`).toBeLessThanOrEqual(1);
      }
      const heading = (await title.boundingBox())!;
      expect(heading.y, `${what}: the sheet's heading is not under the controls`).toBeGreaterThanOrEqual(top - 1);
      expect(heading.y + heading.height, `${what}: the sheet's heading is in the window`).toBeLessThanOrEqual(viewport.height + 1);
    }
  });

  test('here every surface shares one studio, so the confirmation says the request reached the desk', async ({ page }) => {
    await openHandoff(page);
    const booking = frame(page, 'booking');
    await requestVisit(booking, 'Lee Demo');
    const sent = tid(booking, 'booking-sent');
    await expect(sent).toHaveAttribute('data-shared', 'true');
    await expect(sent).toContainText('Demo: it went to the demo front desk in this preview and nowhere else.');
    await expect(sent).not.toContainText('stays in this window');
    await expect(sent).not.toContainText('kept on this page only');
  });

  test('BOOK on the website after a request was sent starts a new request with that service', async ({ page }) => {
    await openHandoff(page);
    const booking = frame(page, 'booking');
    await requestVisit(booking, 'Lee Demo');
    await expect(tid(booking, 'booking-sent')).toBeVisible();
    await frame(page, 'website').locator('[data-testid="site-service"][data-service-id="svc_piercing"] [data-testid="book-visit"]').click();
    await expect(tid(booking, 'booking-form')).toBeVisible();
    await expect(tid(booking, 'booking-sent')).toHaveCount(0);
    await expect(booking.locator('[data-testid="service-option"][data-service-id="svc_piercing"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(tid(booking, 'booking-note')).toHaveValue('');
    await expect(tid(booking, 'booking-name')).toHaveValue('Lee Demo');
  });

  test('BOOK on the website while a message confirmation is open starts the request; the next message starts with a new form', async ({ page }) => {
    await openHandoff(page);
    const booking = frame(page, 'booking');
    await tid(booking, 'message-studio').first().click();
    await tid(booking, 'message-text').fill('Do you do septum?');
    await tid(booking, 'booking-name').first().fill('Lee Demo');
    await tid(booking, 'booking-contact').first().fill('(555) 0100');
    await tid(booking, 'send-message').click();
    const sent = tid(booking, 'booking-sent');
    await expect(sent).toContainText('Message sent');
    await frame(page, 'website').locator('[data-testid="site-service"][data-service-id="svc_piercing"] [data-testid="book-visit"]').click();
    await expect(tid(booking, 'booking-form')).toBeVisible();
    await expect(sent).toHaveCount(0);
    await tid(booking, 'close-sheet').click();
    await expect(tid(booking, 'booking-form')).toHaveCount(0);
    await tid(booking, 'message-studio').first().click();
    // A new message form, not the old confirmation; the name and contact are kept.
    await expect(tid(booking, 'message-text')).toBeVisible();
    await expect(tid(booking, 'message-text')).toHaveValue('');
    await expect(sent).toHaveCount(0);
    await expect(tid(booking, 'booking-name').first()).toHaveValue('Lee Demo');
    await expect(tid(booking, 'booking-contact').first()).toHaveValue('(555) 0100');
  });

  test('a check-in at the desk shows on the artist’s calendar', async ({ page }) => {
    await openHandoff(page);
    const visit = frame(page, 'artist').locator('[data-testid="artist-visit"][data-status="expected"]').first();
    const id = await visit.getAttribute('data-visit-id');
    expect(id).toBeTruthy();
    await page.evaluate((v) => window.__preview!.desk!.store().checkIn(v!), id);
    await expect(frame(page, 'artist').locator(`[data-testid="artist-visit"][data-visit-id="${id}"]`)).toHaveAttribute('data-status', 'arrived');
  });

  test('NOT HERE YET at the desk puts the visit back on the artist’s calendar, and the calendar says so', async ({ page }) => {
    await openHandoff(page);
    const artist = frame(page, 'artist');
    const visit = artist.locator('[data-testid="artist-visit"][data-status="expected"]').first();
    const id = await visit.getAttribute('data-visit-id');
    expect(id).toBeTruthy();
    const row = artist.locator(`[data-testid="artist-visit"][data-visit-id="${id}"]`);
    await page.evaluate((v) => window.__preview!.desk!.store().checkIn(v!), id);
    await expect(row).toHaveAttribute('data-status', 'arrived');
    await page.waitForTimeout(900); // a new press, not the second half of a double-click
    await page.evaluate((v) => window.__preview!.desk!.store().undoCheckIn(v!), id);
    await expect(row).toHaveAttribute('data-status', 'expected');
    await expect(artist.locator('[role="status"]').filter({ hasText: 'not checked in any more' })).toContainText('The desk took the check-in back.');
  });

  test('a note an artist saves appears on the visit at the desk', async ({ page }) => {
    await openHandoff(page);
    const artist = frame(page, 'artist');
    const field = tid(artist, 'artist-note-field').first();
    await field.fill('Stencil ready. Needs 15 more minutes for placement.');
    await tid(artist, 'artist-note-save').first().click();
    const saved = tid(artist, 'artist-note-saved');
    await expect(saved).toHaveAttribute('data-shared', 'true');
    await expect(saved).toContainText('The front desk sees it on the visit.');
    await expect(saved).not.toContainText('stays in this window');
    await expect(saved).not.toContainText('kept on this page only');
    await expect.poll(() =>
      page.evaluate(async () => {
        const r = await window.__preview!.world.ports.brain.query({ role: 'staff', purpose: 'workspace' });
        return r.records.some((rec) => rec.body.includes('Stencil ready'));
      }),
    ).toBe(true);
  });
});

test.describe('A long link in a booking-page message', () => {
  // 70 characters with nothing to break at, as a pasted reference link usually is.
  const LINK = 'https://www.instagram.com/p/C8xYzAbCdEfGhIjK/?igsh=MWQ1ZGUxMzBkMQ==xyz';

  /**
   * What is wider than it should be inside `scope`: an element whose content is wider than its own
   * box (and that does not scroll sideways on purpose), or one that reaches past the scope's right
   * edge or the window's. Empty when nothing overflows.
   */
  async function sideways(scope: Locator): Promise<string[]> {
    return scope.evaluate((el) => {
      const right = Math.min(el.getBoundingClientRect().right, document.documentElement.clientWidth);
      const out: string[] = [];
      for (const node of [el, ...el.querySelectorAll('*')]) {
        const style = getComputedStyle(node);
        if (node.closest('.vh') || node.getClientRects().length === 0 || style.visibility === 'hidden') continue;
        const name = `${node.tagName.toLowerCase()}.${String(node.getAttribute('class') ?? '').trim().split(/\s+/)[0]}`;
        const scrolls = style.overflowX === 'auto' || style.overflowX === 'scroll';
        if (node.clientWidth > 0 && !scrolls && node.scrollWidth > node.clientWidth + 1) out.push(`${name} is ${node.scrollWidth}px wide in ${node.clientWidth}px`);
        const box = node.getBoundingClientRect();
        if (box.right > right + 1) out.push(`${name} reaches ${Math.round(box.right)}px, past ${Math.round(right)}px`);
      }
      return out;
    });
  }

  test('wraps on Today, in Inbox, on the item and in the brief on an iPhone either way up, and never covers GET BRIEF', async ({ page }) => {
    expect(LINK).toHaveLength(70);
    const text = `Here is my reference ${LINK}`;
    for (const [width, height] of [
      [390, 844],
      [844, 390],
    ] as const) {
      const where = `${width}×${height}`;
      await page.setViewportSize({ width, height });
      await openDesk(page);
      const sent = await page.evaluate((t) => window.__uplift!.world().booking.message({ name: 'Ana Ruiz', contact: 'ana@example.com', text: t }), text);
      expect(sent.ok, where).toBe(true);

      // Today: the newest arrival's detail line quotes the message.
      const newest = tid(page, 'newest-intake');
      await expect(newest).toHaveAttribute('data-event-id', /^evt_bkm_/);
      await expect(newest).toContainText(LINK);
      await expect.poll(() => sideways(newest), `${where}: Today’s row`).toEqual([]);

      // Inbox: the row for it.
      await goTo(page, 'inbox');
      const row = tid(page, 'intake-row').first();
      await expect(row).toContainText('Ana Ruiz');
      await expect.poll(() => sideways(row), `${where}: the Inbox row`).toEqual([]);

      // The item: the message is quoted in full, and nothing is drawn over GET BRIEF.
      await row.locator('a').first().click();
      const item = tid(page, 'item');
      await expect(item).toContainText(LINK);
      const brief = tid(page, 'ask-brief').first();
      await brief.scrollIntoViewIfNeeded();
      const onTop = await brief.evaluate((btn) => {
        const r = btn.getBoundingClientRect();
        const hit = (btn.getRootNode() as ShadowRoot).elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit === btn || (hit !== null && btn.contains(hit)) ? 'GET BRIEF' : `${hit?.tagName.toLowerCase()}.${hit?.getAttribute('class') ?? ''}`;
      });
      expect(onTop, `${where}: GET BRIEF is the topmost element at its centre`).toBe('GET BRIEF');
      // Nor is any other text drawn across it, above or below: the link once ran on under the button.
      const across = await brief.evaluate((btn) => {
        const b = btn.getBoundingClientRect();
        const walker = document.createTreeWalker(btn.getRootNode(), NodeFilter.SHOW_TEXT);
        const out: string[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent!.trim() || btn.contains(node)) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const hits = [...range.getClientRects()].some((r) => r.width > 0 && r.right > b.left + 1 && r.left < b.right - 1 && r.bottom > b.top + 1 && r.top < b.bottom - 1);
          if (hits) out.push(node.textContent!.trim().slice(0, 60));
        }
        return out;
      });
      expect(across, `${where}: no other text crosses GET BRIEF`).toEqual([]);
      await expect.poll(() => sideways(item), `${where}: the item`).toEqual([]);

      // The brief: UPLIFT AI quotes the message too.
      await brief.click();
      const turn = tid(page, 'ai-turn').last();
      await expect(turn).toHaveAttribute('data-status', 'answered');
      await expect(turn).toContainText(LINK);
      await expect.poll(() => sideways(turn), `${where}: the brief`).toEqual([]);
      expect(await page.evaluate(() => window.__uplift!.getState().outboundAttempts)).toBe(0);
    }
  });
});
