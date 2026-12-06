/**
 * Today — the front-desk sheet.
 *
 * Four statements in plain sentences, ranked by size: who is coming in, what just arrived,
 * what needs approval, and any connection problem that affects the work. Each statement has
 * one verb. Nouns open the thing they name.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import { formatClock } from '../../core/time.ts';
import type { AppointmentRecord } from '../../seams/brain.ts';
import type { IntakeEvent } from '../../seams/motherboard.ts';
import { visitPressKey } from '../../core/store.ts';
import { isUnseen, lastQueuedAt, newestEvent, nextVisit, otherVisits, queuedProposals, returnedToViewer, visitTiming } from '../../core/selectors.ts';
import type { ViewProps } from '../app.tsx';
import { FOCUS, TID } from '../contract.ts';
import { DemoPhoto } from '../parts/demo-photo.tsx';
import { HeldPress, ignoreHeldKey, pressOrigin } from '../parts/press.tsx';
import { Mark, STATE_MARK } from '../parts/icons.tsx';
import { CHANNEL_THING, CHANNEL_WORD, STATE_WORD, agoPhrase, bareClock, countWord, duePhrase, eventLabel, lowerFirst, plural } from '../words.ts';

const LIST_LIMIT = 3;

/** Arrivals linked to a visit, newest first. */
function arrivalsFor(events: IntakeEvent[], visit: AppointmentRecord): IntakeEvent[] {
  return events.filter((event) => event.linkedRecordIds.includes(visit.id));
}

/**
 * A desk screen lists three rows; an iPhone lists one. Rows past the first are marked so the
 * stylesheet can drop them in a small box, and the "more" line is written for both counts.
 */
const COMPACT_LIMIT = 1;

function rowClass(index: number): string {
  return index < COMPACT_LIMIT ? 'times__row' : 'times__row times__row--roomy';
}

function MoreRows({ total, where, onOpen }: { total: number; where: string; onOpen: () => void }): Child {
  const line = (limit: number, variant: string): Child =>
    total > limit ? (
      <li class={`times__row times__row--${variant}`} key={`more-${variant}`}>
        <span class="times__lead" />
        <span class="times__time" />
        <span class="times__what">
          <a href="#" class="link" onClick={onOpen}>
            {total - limit} more {where}
          </a>
        </span>
      </li>
    ) : null;
  return [line(LIST_LIMIT, 'roomy'), line(COMPACT_LIMIT, 'compact')];
}

function VisitStatement({ state, store }: ViewProps): Child {
  const next = nextVisit(state);
  const others = otherVisits(state);
  const later = others.filter((visit) => visit.status === 'expected');
  const here = others.filter((visit) => visit.status === 'arrived');

  const lists = (
    <div class="row__lists" key="lists">
      {later.length > 0 ? (
        <ol class="times" key="then" aria-label="Later today">
          {later.slice(0, LIST_LIMIT).map((visit, index) => (
            <li class={rowClass(index)} key={visit.id} data-testid={TID.visitRow} data-visit-id={visit.id} data-status={visit.status}>
              <span class="times__lead">{index === 0 ? 'Then' : ''}</span>
              <span class="times__time">{bareClock(visit.startsAt)}</span>
              <span class="times__what">
                <a href="#" class="link" onClick={() => void store.openItem(visit.id)}>
                  {visit.clientName}
                </a>
                , {lowerFirst(visit.service)}, with {visit.withStaff}.
              </span>
            </li>
          ))}
          <MoreRows total={later.length} where="on the calendar" onOpen={() => store.go('calendar')} />
        </ol>
      ) : null}
      {here.length > 0 ? (
        <ol class="times times--here" key="here" aria-label="Here now">
          {here.map((visit, index) => (
            <li class="times__row" key={visit.id} data-testid={TID.visitRow} data-visit-id={visit.id} data-status={visit.status}>
              <span class="times__lead">{index === 0 ? 'Here' : ''}</span>
              <span class="times__time">{bareClock(visit.checkedInAt ?? visit.startsAt)}</span>
              <span class="times__what">
                <a href="#" class="link" onClick={() => void store.openItem(visit.id)}>
                  {visit.clientName}
                </a>
                , checked in, {lowerFirst(visit.service)}, with {visit.withStaff}.
              </span>
              <span class="times__verb">
                {/* Takes a mistaken check-in back. Kept as a decision in UPLIFT OS; the booking app is not changed. */}
                <button
                  type="button"
                  class="btn btn--small"
                  data-testid={TID.notHereYet}
                  data-visit-id={visit.id}
                  data-press-key={visitPressKey('today-here', 'not-here', visit.id)}
                  aria-label={visit.personId ? `Not here yet: ${visit.clientName}` : `Not here yet: the ${bareClock(visit.startsAt)} walk-in`}
                  onKeyDown={ignoreHeldKey}
                  onClick={(event: Event) => void store.undoCheckIn(visit.id, pressOrigin(event, 'today-here'))}
                >
                  Not here yet
                </button>
              </span>
              <HeldPress state={state} visitId={visit.id} />
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );

  // Both forms of this row keep the same parts, by key and tag, so the last check-in patches them in
  // place: the Here list and the heading stay the elements they were, and nothing on the screen
  // around them is rebuilt or moved under the finger (see mount.ts, keepPlace).
  if (!next) {
    const anyVisits = state.visits.length > 0;
    return (
      <section class="row row--1" data-testid={TID.nextVisit} data-visit-id="" data-timing="none">
        <p class="row__when" key="when" />
        <h1 class="say say--1 row__say" key="say" tabindex="-1" data-focus={FOCUS.viewHeading}>
          <span class="vh">Today. </span>
          {anyVisits ? 'Everyone booked today is in.' : 'Nobody is booked today.'}
        </h1>
        <p class="row__state" key="state" />
        <div class="row__detail" key="detail">
          {anyVisits ? null : (
            <p class="t-body" key="empty" data-testid={TID.empty}>
              Visits come from the booking app. When one is booked for today, it shows here.
            </p>
          )}
          {lists}
        </div>
        <div class="row__verb" key="verb">
          <button type="button" class="btn btn--block" key="open-calendar" data-testid={TID.openCalendar} onClick={() => store.go('calendar')}>
            Open calendar
          </button>
        </div>
      </section>
    );
  }

  const timing = visitTiming(next, state.now);
  const linked = arrivalsFor(state.events, next);
  const name = next.personId ? next.clientName : `A ${lowerFirst(next.clientName)}`;
  return (
    <section class="row row--1" data-testid={TID.nextVisit} data-visit-id={next.id} data-timing={timing}>
      <p class="row__when t-body" key="when">
        {duePhrase(next.startsAt, state.now)}
      </p>
      <h1 class="say say--1 row__say" key="say" tabindex="-1" data-focus={FOCUS.viewHeading}>
        <span class="vh">Today. </span>
        <a href="#" class="link" onClick={() => void store.openItem(next.id)}>
          {name}
        </a>{' '}
        {timing === 'late' ? 'was due at' : 'is in at'} {bareClock(next.startsAt)}.
      </h1>
      <p class="row__state state" key="state">
        <Mark kind="hollow" />
        Not checked in
      </p>
      <div class="row__detail" key="detail">
        <p class="t-body" key="about">
          {next.service} with {next.withStaff}.
          {linked.map((event) => (
            <span key={event.id}>
              {' '}
              <a href="#" class="link" onClick={() => void store.openItem(event.id)}>
                {CHANNEL_WORD[event.channel]} at {bareClock(event.provenance.observedAt)}
              </a>
              : “{event.summary}”
            </span>
          ))}
        </p>
        <HeldPress state={state} visitId={next.id} />
        {lists}
      </div>
      <div class="row__verb" key="verb">
        <button
          type="button"
          class="btn btn--primary btn--block btn--tall"
          key="check-in"
          data-testid={TID.checkIn}
          data-visit-id={next.id}
          data-press-key={visitPressKey('today-next', 'check-in', next.id)}
          onKeyDown={ignoreHeldKey}
          onClick={(event: Event) => void store.checkIn(next.id, pressOrigin(event, 'today-next'))}
        >
          Check in
        </button>
      </div>
    </section>
  );
}

function ArrivalStatement({ state, store }: ViewProps): Child {
  const newest = newestEvent(state);

  if (!newest) {
    return (
      <section class="row row--2" key="none" data-testid={TID.newestIntake} data-event-id="">
        <div class="row__when" />
        <h2 class="say say--2 row__say">Nothing has arrived today.</h2>
        <div class="row__state" />
        <div class="row__detail">
          <p class="t-body" data-testid={TID.empty}>
            Texts, photos, mail, DMs and booking events show here as they come in.
          </p>
        </div>
        <div class="row__verb">
          <button type="button" class="btn btn--block" data-testid={TID.openInbox} onClick={() => store.go('inbox')}>
            Open inbox
          </button>
        </div>
      </section>
    );
  }

  const unseen = isUnseen(state, newest.id);
  const earlier = state.events.slice(1);
  const linkedVisit = state.visits.find((visit) => newest.linkedRecordIds.includes(visit.id)) ?? null;
  const open = () => void store.openItem(newest.id);

  return (
    // Keyed by event so a new arrival is a new element and animates in once.
    <section class={unseen ? 'row row--2 arrive' : 'row row--2'} key={newest.id} data-testid={TID.newestIntake} data-event-id={newest.id} data-unseen={String(unseen)}>
      <p class="row__when state">
        {unseen ? <Mark kind="dot" /> : null}
        {unseen ? `New at ${bareClock(newest.provenance.observedAt)}` : formatClock(newest.provenance.observedAt)}
      </p>
      <h2 class="say say--2 row__say">
        <a href="#" class="link" data-testid={TID.intakeRow} data-event-id={newest.id} data-channel={newest.channel} data-unseen={String(unseen)} onClick={open}>
          {CHANNEL_THING[newest.channel]}
        </a>{' '}
        came in from{' '}
        {linkedVisit ? (
          <a href="#" class="link" onClick={() => void store.openItem(linkedVisit.id)}>
            {newest.from.displayName}
          </a>
        ) : (
          newest.from.displayName
        )}{' '}
        {agoPhrase(newest.provenance.observedAt, state.now)}.
      </h2>
      <div class="row__state">
        {newest.attachment ? (
          <button type="button" class="thumb" aria-label={`Open the photo from ${newest.from.displayName}`} onClick={open}>
            <DemoPhoto attachment={newest.attachment} size="thumb" />
          </button>
        ) : null}
      </div>
      <div class="row__detail">
        <p class="t-body">
          {newest.provenance.sourceLabel}, {formatClock(newest.provenance.observedAt)}: “{newest.summary}”
          {linkedVisit ? ` Linked to the ${bareClock(linkedVisit.startsAt)} visit.` : ''}
        </p>
        {earlier.length > 0 ? (
          <ol class="times" aria-label="Earlier arrivals">
            {earlier.slice(0, LIST_LIMIT).map((event, index) => (
              <li class={rowClass(index)} key={event.id} data-testid={TID.intakeRow} data-event-id={event.id} data-channel={event.channel} data-unseen={String(isUnseen(state, event.id))}>
                <span class="times__lead">{index === 0 ? 'Earlier' : ''}</span>
                <span class="times__time">{bareClock(event.provenance.observedAt)}</span>
                <span class="times__what">
                  <a href="#" class="link" onClick={() => void store.openItem(event.id)}>
                    {eventLabel(event)}
                  </a>
                  : “{event.summary}”
                </span>
              </li>
            ))}
            <MoreRows total={earlier.length} where="in the inbox" onOpen={() => store.go('inbox')} />
          </ol>
        ) : null}
      </div>
      <div class="row__verb">
        <button type="button" class="btn btn--block" data-testid={TID.openInbox} onClick={() => store.go('inbox')}>
          Open inbox
        </button>
      </div>
    </section>
  );
}

function ReviewStatement({ state, store }: ViewProps): Child {
  const queued = queuedProposals(state);
  const returned = returnedToViewer(state);
  const oldest = queued[0] ? lastQueuedAt(queued[0]) : null;
  const n = queued.length;

  return (
    <section class="row row--3">
      <p class="row__when t-body">{oldest ? `since ${bareClock(oldest)}` : ''}</p>
      <h2 class="say say--3 row__say">
        {n > 0 ? (
          <span>
            <a href="#" class="link" onClick={() => store.go('review')}>
              {countWord(n)} {plural(n, 'draft', 'drafts')}
            </a>{' '}
            {plural(n, 'needs', 'need')} approval.
          </span>
        ) : (
          'Nothing needs approval.'
        )}
      </h2>
      <div class="row__state" />
      <div class="row__detail">
        {n > 0 ? (
          <ol class="times" aria-label="Drafts waiting for review">
            {queued.slice(0, LIST_LIMIT).map((proposal) => (
              <li class="times__row" key={proposal.id} data-testid={TID.proposalRow} data-proposal-id={proposal.id} data-status={proposal.status}>
                <span class="times__lead" />
                <span class="times__time">{bareClock(lastQueuedAt(proposal))}</span>
                <span class="times__what">
                  <a href="#" class="link" onClick={() => store.openProposal(proposal.id)}>
                    {proposal.title}
                  </a>
                  . Proposed by {proposal.proposedBy.name}
                  {proposal.draftedWith ? ', drafted with UPLIFT AI' : ''}.
                </span>
              </li>
            ))}
          </ol>
        ) : null}
        {returned.length > 0 ? (
          <p class="t-body" key="returned">
            <a href="#" class="link" onClick={() => store.openProposal(returned[0]!.id)}>
              {countWord(returned.length)} {plural(returned.length, 'draft', 'drafts')}
            </a>{' '}
            came back to you.
          </p>
        ) : null}
      </div>
      <div class="row__verb">
        <button type="button" class="btn btn--block" data-testid={TID.openReview} onClick={() => store.go('review')}>
          Review
        </button>
      </div>
    </section>
  );
}

function Notices({ state, store }: ViewProps): Child {
  if (state.notices.length === 0) return null;
  return (
    <div class="notices" key="notices">
      {state.notices.map((notice) => (
        <section class="row row--4" key={notice.connectionId} data-testid={TID.notice} data-state={notice.state}>
          <p class="row__when state">
            <Mark kind={STATE_MARK[notice.state]} />
            {STATE_WORD[notice.state]}
          </p>
          <p class="say say--4 row__say">{notice.affectsWork}</p>
          {state.role === 'owner' ? (
            <p class="row__detail t-small" key="owner">
              <a href="#" class="link link--fine" onClick={() => store.go('system')}>
                See {notice.label} in System
              </a>
            </p>
          ) : null}
        </section>
      ))}
    </div>
  );
}

export function TodayView(props: ViewProps): Child {
  return (
    <div class="sheet sheet--today">
      <VisitStatement {...props} />
      <ArrivalStatement {...props} />
      <ReviewStatement {...props} />
      <Notices {...props} />
      <p class="sheet__foot t-small t-quiet">Demo data. Nothing on this sheet is sent, charged, rescheduled or reconnected.</p>
    </div>
  );
}
