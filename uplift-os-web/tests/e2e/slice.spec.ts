/**
 * The first slice, Intake to Review, end to end on every screen:
 *   a demo photo arrives → open it in context, beside its appointment → ask for a factual brief
 *   and next step → the suggestion is a labeled draft with its sources, and missing evidence is
 *   stated → staff edit and queue it → Review shows who proposed it and where it came from, with
 *   approve / return / dismiss and no external effect → an owner inspects the source in SYSTEM.
 */
import { test, expect, tid, openDesk, deliverPhoto, goTo, outboundAttempts, focusedHook, PHOTO_EVENT_ID, PHOTO_VISIT_ID } from './fixtures.ts';
import type { Locator, Page } from 'playwright/test';

async function openPhoto(page: Page): Promise<void> {
  await deliverPhoto(page);
  await tid(tid(page, 'newest-intake'), 'intake-row').first().click();
  const item = tid(page, 'item');
  await expect(item).toHaveAttribute('data-item-id', PHOTO_EVENT_ID);
  await expect(item).toHaveAttribute('data-kind', 'event');
}

async function briefAndQueue(page: Page, edit: string): Promise<string> {
  await openPhoto(page);
  await tid(page, 'ask-brief').first().click();
  const turn = tid(page, 'ai-turn').last();
  await expect(turn).toHaveAttribute('data-status', 'answered');
  const draft = tid(turn, 'draft');
  await expect(draft).toHaveAttribute('data-draft-status', 'draft');
  const text = tid(draft, 'draft-text');
  await text.fill(edit);
  await tid(draft, 'queue-draft').click();
  await expect(tid(turn, 'draft')).toHaveAttribute('data-draft-status', 'queued');
  const proposals = await page.evaluate(() => window.__uplift!.getState().proposals);
  const mine = proposals.find((p) => p.text === edit);
  expect(mine, 'the edited draft is in Review').toBeTruthy();
  return mine!.id;
}

test.describe('Intake to Review', () => {
  test('the photo opens in context with its appointment one step away', async ({ page }) => {
    await openDesk(page);
    await openPhoto(page);
    const item = tid(page, 'item');
    await expect(tid(item, 'photo')).toBeVisible();
    await expect(tid(item, 'photo')).toContainText(/demo photo/i);
    await expect(tid(item, 'provenance').first()).toContainText(/src_|sms_|mms_|\w+_\w+/);
    await expect(tid(item, 'linked-visit')).toHaveAttribute('data-visit-id', PHOTO_VISIT_ID);
    await tid(item, 'open-visit').click();
    await expect(tid(page, 'item')).toHaveAttribute('data-item-id', PHOTO_VISIT_ID);
  });

  test('the brief is sourced, says what is missing, and the next step is a labeled draft', async ({ page }) => {
    await openDesk(page);
    await openPhoto(page);
    await tid(page, 'ask-brief').first().click();
    const turn = tid(page, 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered');
    const facts = tid(turn, 'ai-fact');
    expect(await facts.count()).toBeGreaterThan(0);
    for (const fact of await facts.all()) {
      await expect(tid(fact, 'ai-source').first(), 'every fact names its source').toHaveAttribute('data-evidence-id', /\S+/);
    }
    await expect(tid(turn, 'ai-missing')).toBeVisible();
    const draft = tid(turn, 'draft');
    await expect(draft).toHaveAttribute('data-draft-status', 'draft');
    await expect(draft).toContainText(/draft/i);
    await expect(tid(draft, 'ai-source').first()).toHaveAttribute('data-evidence-id', /\S+/);
    await expect(tid(draft, 'draft-text')).toBeEditable();
    expect(await outboundAttempts(page)).toBe(0);
  });

  test('staff edit and queue the draft; Review shows who proposed it and where it came from; approving sends nothing', async ({ page }) => {
    await openDesk(page, 'role=staff');
    const id = await briefAndQueue(page, 'Hi Tomás, thanks for the reference. We will look at it with Mika before 12:30.');
    await goTo(page, 'review');
    const row = page.locator(`[data-testid="proposal-row"][data-proposal-id="${id}"]`);
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /open/i }).click();
    const proposal = tid(page, 'proposal');
    await expect(proposal).toHaveAttribute('data-proposal-id', id);
    await expect(tid(proposal, 'proposed-by')).toContainText(/Dana/);
    await expect(tid(proposal, 'proposal-source')).toContainText(/photo/i);
    await expect(proposal).toContainText('We will look at it with Mika');
    await expect(tid(proposal, 'approve')).toHaveText(/APPROVE/i);
    await expect(tid(proposal, 'return')).toHaveText(/RETURN/i);
    await expect(tid(proposal, 'dismiss')).toHaveText(/DISMISS/i);
    await expect(tid(proposal, 'inspect-source'), 'staff cannot inspect the source in SYSTEM').toHaveCount(0);
    await tid(proposal, 'review-note').fill('Fine to send by hand.');
    await tid(proposal, 'approve').click();
    await expect(tid(page, 'proposal')).toHaveAttribute('data-status', 'approved');
    await expect(tid(page, 'no-effect')).toContainText(/nothing was sent/i);
    expect(await outboundAttempts(page)).toBe(0);
    const decisions = await page.evaluate(() => window.__uplift!.getState().proposals.find((p) => p.status === 'approved')?.history.map((h) => h.action));
    expect(decisions).toContain('approved');
  });

  test('returning and dismissing also have no external effect; a returned draft can be queued again', async ({ page }) => {
    await openDesk(page);
    const id = await briefAndQueue(page, 'First wording.');
    await page.evaluate((pid) => window.__uplift!.store().openProposal(pid), id);
    await tid(page, 'return').click();
    await expect(tid(page, 'proposal')).toHaveAttribute('data-status', 'returned');
    await tid(page, 'returned-text').fill('Second wording.');
    await tid(page, 'requeue').click();
    await expect(tid(page, 'proposal')).toHaveAttribute('data-status', 'queued');
    await tid(page, 'dismiss').click();
    await expect(tid(page, 'proposal')).toHaveAttribute('data-status', 'dismissed');
    await expect(tid(page, 'no-effect')).toContainText(/nothing was sent/i);
    expect(await outboundAttempts(page)).toBe(0);
  });

  test('the handoff to Jun waiting in Review is drafted from Rae Okafor’s 10:38 text; deciding it changes nothing Jun sees, and the page says what Jun’s calendar does show', async ({ page }) => {
    await openDesk(page, 'role=owner');
    // The note Jun was given at 9:20 is on Rae Okafor's visit page as a handoff note.
    await page.evaluate(() => window.__uplift!.store().openItem('apt_1100_okafor'));
    await expect(tid(page, 'item')).toContainText('Handoff notes');
    await expect(tid(page, 'item')).toContainText('implant-grade titanium');
    await expect(tid(page, 'item')).not.toContainText('running late');
    await goTo(page, 'review');
    const row = page.locator('[data-testid="proposal-row"][data-proposal-id="prp_handoff_jun"]');
    await expect(row).toContainText('Handoff to Jun: Rae Okafor is running late');
    await page.evaluate(() => window.__uplift!.store().openProposal('prp_handoff_jun'));
    const proposal = tid(page, 'proposal');
    await expect(proposal).toHaveAttribute('data-status', 'queued');
    await expect(tid(proposal, 'proposal-source')).toContainText(/text/i);
    await expect(proposal).toContainText('Tell Jun the 11:00 may start a few minutes late.');
    await expect(proposal).toContainText('The text does not say when she will arrive');
    // Jun's calendar already lists that text under Arrived, so Review says so, and that the handoff note is not there.
    await expect(tid(proposal, 'no-effect')).toContainText('Jun’s calendar shows Rae’s 10:38 text under Arrived. This handoff note is not shown there, before or after you decide.');
    await expect(tid(proposal, 'no-effect')).not.toContainText('does not show it');
    const before = await page.evaluate(async () => (await window.__uplift!.world().ports.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['handoff'] })).records.map((r) => r.id));
    await tid(proposal, 'dismiss').click();
    await expect(tid(page, 'proposal')).toHaveAttribute('data-status', 'dismissed');
    await expect(tid(page, 'no-effect')).toContainText(
      'Nothing was sent and nothing outside UPLIFT OS changed. Jun’s calendar shows Rae’s 10:38 text under Arrived. This handoff note is not shown there. Only handoff notes already given are.',
    );
    const after = await page.evaluate(async () => (await window.__uplift!.world().ports.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['handoff'] })).records.map((r) => r.id));
    expect(after).toEqual(before);
    expect(after).toEqual(['hnd_okafor_jewelry']);
    expect(await outboundAttempts(page)).toBe(0);
  });

  test('an owner inspects the source of a proposal in SYSTEM', async ({ page }) => {
    await openDesk(page, 'role=owner');
    const id = await briefAndQueue(page, 'Owner check.');
    await page.evaluate((pid) => window.__uplift!.store().openProposal(pid), id);
    await tid(page, 'inspect-source').click();
    await expect(tid(page, 'shell')).toHaveAttribute('data-view', 'system');
    const focused = page.locator(`[data-testid="system-event"][data-event-id="${PHOTO_EVENT_ID}"][data-focused="true"]`).first();
    await expect(focused).toBeVisible();
    await expect(focused).toContainText(/src|source/i);
  });

  test('the cloud focuses a blank composer in the dock; there is no chat window or welcome', async ({ page }) => {
    await openDesk(page);
    const cloud = tid(page, 'cloud');
    await expect(cloud).toBeVisible();
    await cloud.click();
    const focused = await focusedHook(page);
    expect(focused.testid).toBe('composer');
    const composer = tid(page, 'composer');
    await expect(composer).toHaveValue('');
    expect(await composer.getAttribute('placeholder')).toBeFalsy();
    await expect(tid(page, 'dock')).toBeVisible();
    await expect(page.getByText(/ask uplift ai/i)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a question typed in the composer about the open item is answered beside it', async ({ page }) => {
    await openDesk(page);
    await openPhoto(page);
    await tid(page, 'cloud').click();
    await tid(page, 'composer').fill('What do we know about this photo?');
    await tid(page, 'composer-send').click();
    const turn = tid(tid(page, 'item'), 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered');
  });
});

test.describe('A connection that is not current is said beside the item, in the brief and in Review', () => {
  const IG_LINE = 'Instagram DMs were last checked at 9:58 AM. Newer DMs from @lowtide.ink may be missing. Check the Instagram app before this reply goes out.';

  async function openFromInbox(page: Page, eventId: string): Promise<void> {
    await goTo(page, 'inbox');
    const row = page.locator(`[data-testid="intake-row"][data-event-id="${eventId}"]`);
    await row.locator('a, button').first().click();
    await expect(tid(page, 'item')).toHaveAttribute('data-item-id', eventId);
  }

  async function brief(page: Page): Promise<Locator> {
    await tid(tid(page, 'item'), 'ask-brief').click();
    const turn = tid(tid(page, 'item'), 'ai-turn').last();
    await expect(turn).toHaveAttribute('data-status', 'answered');
    return turn;
  }

  test('on a normal day the Instagram DM shows its stale channel beside Checked; the brief and the proposal queued from it say newer DMs from the sender may be missing; approving sends nothing', async ({ page }) => {
    await openDesk(page, 'role=staff');
    await openFromInbox(page, 'evt_dm_lowtide');
    const facts = tid(tid(page, 'item'), 'provenance');
    const channel = facts.locator('[data-connection-state]');
    await expect(channel).toHaveAttribute('data-connection-state', 'stale');
    await expect(channel).toContainText('Stale');
    await expect(channel).toContainText('Instagram DMs were last checked at 9:58 AM. Newer DMs may be missing.');
    await expect(facts.locator('dt', { hasText: 'Checked' }).locator('xpath=following-sibling::dd[1]')).toContainText('9:58 AM by Instagram reader (demo).');

    const turn = await brief(page);
    await expect(tid(turn, 'ai-missing')).toContainText(IG_LINE);
    const draft = tid(turn, 'draft');
    await expect(draft).toHaveAttribute('data-draft-status', 'draft');
    await tid(draft, 'queue-draft').click();
    await expect(tid(turn, 'draft')).toHaveAttribute('data-draft-status', 'queued');
    const id = await page.evaluate(() => window.__uplift!.getState().proposals.find((p) => p.sourceEventId === 'evt_dm_lowtide')?.id ?? null);
    expect(id).toBeTruthy();
    await goTo(page, 'review');
    await page.locator(`[data-testid="proposal-row"][data-proposal-id="${id}"]`).getByRole('button', { name: /open/i }).click();
    const proposal = tid(page, 'proposal');
    await expect(proposal).toHaveAttribute('data-proposal-id', id!);
    await expect(proposal).toContainText(IG_LINE);
    await tid(proposal, 'approve').click();
    await expect(tid(page, 'proposal')).toHaveAttribute('data-status', 'approved');
    await expect(tid(page, 'no-effect')).toContainText(/nothing was sent/i);
    expect(await outboundAttempts(page)).toBe(0);
  });

  test('in Connection trouble, Today’s brief names the newest arrival that came through and lists each connection that is not current; Rae Okafor’s visit brief lists the unconfirmed studio line; the mail shows offline beside Checked', async ({ page }) => {
    await openDesk(page, 'scenario=stale');
    await tid(page, 'cloud').click();
    await tid(page, 'composer').fill('Brief me on today');
    await tid(page, 'composer-send').click();
    const today = tid(page, 'ai-turn').last();
    await expect(today).toHaveAttribute('data-status', 'answered');
    await expect(today).toContainText('Newest arrival that came through: a booking event from Sam Reyes at 10:05 AM.');
    const missing = tid(today, 'ai-missing');
    await expect(missing).toContainText('The studio line is not confirmed. Texts and photos sent to it may be missing.');
    await expect(missing).toContainText('Studio mail has been offline since 9:55 AM. Mail sent after that may be missing.');
    await expect(missing).toContainText('Instagram DMs were last checked at 9:58 AM. Newer DMs may be missing.');

    await page.evaluate(() => window.__uplift!.store().openItem('apt_1100_okafor'));
    await expect(tid(page, 'item')).toHaveAttribute('data-item-id', 'apt_1100_okafor');
    const rae = await brief(page);
    await expect(tid(rae, 'ai-missing')).toContainText('The studio line is not confirmed. Texts and photos sent to it may be missing.');
    await expect(tid(rae, 'ai-missing')).toContainText('No signed consent form is on file for this client.');

    await openFromInbox(page, 'evt_mail_park');
    const channel = tid(tid(page, 'item'), 'provenance').locator('[data-connection-state]');
    await expect(channel).toHaveAttribute('data-connection-state', 'offline');
    await expect(channel).toContainText('Offline');
    const mail = await brief(page);
    await expect(tid(mail, 'ai-missing')).toContainText('Studio mail has been offline since 9:55 AM. Mail from Ines Park sent after that may be missing. Check the mail app before this reply goes out.');
    // The reply to Ines waiting in Review says the same.
    await page.evaluate(() => window.__uplift!.store().openProposal('prp_aftercare_park'));
    await expect(tid(page, 'proposal')).toContainText('Studio mail has been offline since 9:55 AM. Mail from Ines Park sent after that may be missing.');
  });

  test('with every connection current nothing is said beside Checked, and the brief has no such line', async ({ page }) => {
    await openDesk(page, 'scenario=fresh');
    await openFromInbox(page, 'evt_dm_lowtide');
    await expect(tid(tid(page, 'item'), 'provenance').locator('[data-connection-state]')).toHaveCount(0);
    const turn = await brief(page);
    await expect(tid(turn, 'ai-missing')).not.toContainText('may be missing');
  });
});
