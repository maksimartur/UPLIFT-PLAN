/**
 * Calendar — today's visits on a time spine.
 *
 * A read-only agenda of today, written in the same three alignments as Today:
 *
 *   state            | time   sentence ................................ | verb
 *   Not checked in   | 11:00  Rae Okafor, helix piercing, with Jun.     | CHECK IN
 *   due in 16 min    | 45 min Text at 10:38: “On my way…”               |
 *
 * A "now" rule sits between the visits that started before the clock and the ones still ahead,
 * so the desk sees where the day stands. Check-in is kept in UPLIFT OS; the booking app is a
 * separate system and nothing here edits, moves or reschedules a booking. A checked-in visit
 * offers NOT HERE YET, which takes a mistaken check-in back and keeps a record of it in Brain.
 *
 * A check-in never moves the rows under it: each row keeps room for the state it would show
 * after a check-in (or a take-back), and the line about what check-in does sits once, under the
 * statement. So a quick second press aimed at the next row lands where that row was drawn.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import { formatClock, formatDay } from '../../core/time.ts';
import type { Stamp } from '../../core/time.ts';
import type { AppState } from '../../core/workspace.ts';
import type { AppointmentRecord } from '../../seams/brain.ts';
import type { ConnectionNotice, IntakeEvent } from '../../seams/motherboard.ts';
import { visitPressKey } from '../../core/store.ts';
import { isUnseen, nextVisit, visitTiming } from '../../core/selectors.ts';
import type { VisitTiming } from '../../core/selectors.ts';
import type { ViewProps } from '../app.tsx';
import { FOCUS, TID } from '../contract.ts';
import { Mark, STATE_MARK } from '../parts/icons.tsx';
import { HeldPress, ignoreHeldKey, pressOrigin } from '../parts/press.tsx';
import type { MarkKind } from '../parts/icons.tsx';
import { CHANNEL_WORD, STATE_WORD, bareClock, countWord, duePhrase, lowerFirst, plural } from '../words.ts';

/** Shared by every check-in button so a screen reader hears what checking in does. Shown once, under the statement. */
const NOTE_ID = 'cal-checkin-note';

/**
 * Connection problems that make the visits on this page doubtful: the connection that brings
 * booking events. A notice does not say which channels it covers, so the connection is found
 * from today's booking events, or by its label when none has come in yet.
 */
function bookingNotices(state: AppState): ConnectionNotice[] {
  const bookingConnections = new Set(state.events.filter((event) => event.channel === 'booking').map((event) => event.connectionId));
  return state.notices.filter((notice) => bookingConnections.has(notice.connectionId) || /\bbooking\b/i.test(notice.label));
}

/**
 * Pressing CHECK IN removes that button, so keyboard focus would fall back to the page. Once
 * the calendar has redrawn, focus goes to the check-in button that took its place in the order
 * (the one after it, else the one before it), or to the heading when none is left. Nothing
 * moves if focus is already somewhere else.
 */
/**
 * "45 min", "1 hr", "1 hr 30 min". Each number is held to its unit with a no-break space, so a
 * long visit breaks in the narrow time column as "1 hr / 30 min", never "1 hr 30 / min".
 */
function lengthWords(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** Visits in start order. Studio stamps sort as plain strings. */
function byStart(visits: AppointmentRecord[]): AppointmentRecord[] {
  return visits.slice().sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0));
}

/** Arrivals linked to a visit, newest first (the order Motherboard keeps them in). */
function arrivalsFor(events: IntakeEvent[], visit: AppointmentRecord): IntakeEvent[] {
  return events.filter((event) => event.linkedRecordIds.includes(visit.id));
}

/** The service without the client name repeated: "Walk-in hold, piercing" → "piercing". */
function serviceWords(visit: AppointmentRecord): string {
  const lead = `${visit.clientName.toLowerCase()}, `;
  const service = visit.service.toLowerCase().startsWith(lead) ? visit.service.slice(lead.length) : visit.service;
  return lowerFirst(service);
}

interface StateWords {
  mark: MarkKind;
  word: string;
  /** A second line under the state: timing or who checked in. */
  sub: string | null;
  /** True when the second line needs the desk's attention. */
  urgent: boolean;
  quiet: boolean;
}

/** "Checked in at 10:44 AM" / "by Dana, front desk". */
function checkedInWords(at: Stamp, by: string): StateWords {
  return {
    mark: 'solid',
    // No-break spaces keep "at 10:58 AM" together when the margin is narrow.
    word: `Checked in at\u00a0${formatClock(at).replace(' ', '\u00a0')}`,
    sub: `by ${by}`,
    urgent: false,
    quiet: false,
  };
}

/** "Not checked in" / "due in 16 min", "5 min late", or nothing when the visit is later. */
function waitingWords(visit: AppointmentRecord, timing: VisitTiming, now: Stamp): StateWords {
  const due = duePhrase(visit.startsAt, now);
  if (timing === 'late') return { mark: 'hollow', word: 'Not checked in', sub: due, urgent: true, quiet: false };
  if (timing === 'due') return { mark: 'hollow', word: 'Not checked in', sub: `due ${due}`, urgent: false, quiet: false };
  return { mark: 'hollow', word: 'Not checked in', sub: null, urgent: false, quiet: false };
}

function stateWords(visit: AppointmentRecord, timing: VisitTiming, now: Stamp): StateWords {
  if (visit.status === 'arrived') return checkedInWords(visit.checkedInAt ?? now, visit.checkedInBy ?? 'the front desk');
  if (visit.status === 'done') return { mark: 'solid', word: 'Done', sub: null, urgent: false, quiet: true };
  return waitingWords(visit, timing, now);
}

/**
 * The state this row would show after the one thing the desk can do to it here: checking it in
 * now, by the person signed in, or taking a check-in back. The row keeps room for it, so pressing
 * CHECK IN or NOT HERE YET never changes the row's height and the rows under it stay put.
 */
function otherStateWords(visit: AppointmentRecord, state: AppState): StateWords | null {
  if (visit.status === 'expected') return checkedInWords(state.now, state.viewer.name);
  if (visit.status === 'arrived') return waitingWords(visit, visitTiming({ ...visit, status: 'expected' }, state.now), state.now);
  return null;
}

function Arrivals({ visit, props }: { visit: AppointmentRecord; props: ViewProps }): Child {
  const { state, store } = props;
  const arrivals = arrivalsFor(state.events, visit);
  if (arrivals.length === 0) return null;
  return (
    <ul class="cal-arrivals" key="arrivals" aria-label={`Arrived for the ${bareClock(visit.startsAt)} visit`}>
      {arrivals.map((event) => {
        const unseen = isUnseen(state, event.id);
        return (
          <li key={event.id} data-testid={TID.intakeRow} data-event-id={event.id} data-channel={event.channel} data-unseen={String(unseen)}>
            {unseen ? (
              <span class="cal-new" key="new">
                <Mark kind="dot" size={10} />
                New.
              </span>
            ) : null}
            {unseen ? ' ' : null}
            <a href="#" class="link" onClick={() => void store.openItem(event.id)}>
              {CHANNEL_WORD[event.channel]} at {bareClock(event.provenance.observedAt)}
            </a>
            : “{event.summary}”
          </li>
        );
      })}
    </ul>
  );
}

interface RowProps {
  visit: AppointmentRecord;
  props: ViewProps;
  isNext: boolean;
}

function VisitRow({ visit, props, isNext }: RowProps): Child {
  const { state, store } = props;
  const timing = visitTiming(visit, state.now);
  const words = stateWords(visit, timing, state.now);
  const other = otherStateWords(visit, state);
  const walkIn = visit.personId === null;
  const expected = visit.status === 'expected';
  const open = () => void store.openItem(visit.id);

  const classes = ['cal-visit', `cal-visit--${visit.status}`];
  if (isNext) classes.push('cal-visit--next');

  return (
    <li class={classes.join(' ')} key={visit.id} data-testid={TID.visitRow} data-visit-id={visit.id} data-status={visit.status} data-timing={timing}>
      <p class="cal-visit__state">
        <span class="cal-visit__words" key="words">
          <span class={words.quiet ? 'cal-state cal-state--quiet' : 'cal-state'}>
            <Mark kind={words.mark} />
            <span>{words.word}</span>
          </span>
          {words.sub ? ' ' : null}
          {words.sub ? (
            <span class={words.urgent ? 'cal-visit__sub cal-visit__sub--urgent' : 'cal-visit__sub'} key="sub">
              {words.sub}
            </span>
          ) : null}
        </span>
        {/* Room for the other state, drawn by the stylesheet from these attributes and never shown or read. */}
        {other ? (
          <span
            class={['cal-visit__room', other.sub ? '' : 'cal-visit__room--one', other.urgent ? 'cal-visit__room--urgent' : ''].filter(Boolean).join(' ')}
            key="room"
            aria-hidden="true"
            data-word={other.word}
            data-sub={other.sub ?? ''}
          />
        ) : null}
      </p>
      <p class="cal-visit__when">
        <span class="cal-visit__time">{bareClock(visit.startsAt)}</span>{' '}
        <span class="cal-visit__length">
          <span class="vh">for </span>
          {lengthWords(visit.durationMin)}
        </span>
      </p>
      <div class="cal-visit__body">
        <p class="cal-visit__say">
          <a href="#" class="link" onClick={open}>
            {visit.clientName}
          </a>
          , {serviceWords(visit)}, with {visit.withStaff}.
        </p>
        {walkIn ? (
          <p class="t-body t-quiet" key="walk-in">
            Kept open for a walk-in. No client is attached yet.
          </p>
        ) : null}
        <Arrivals visit={visit} props={props} />
        <HeldPress state={state} visitId={visit.id} />
      </div>
      <div class="cal-visit__verb">
        {expected ? (
          <button
            type="button"
            key="check-in"
            class={isNext ? 'btn btn--primary' : 'btn'}
            data-testid={TID.checkIn}
            data-visit-id={visit.id}
            data-press-key={visitPressKey('calendar', 'check-in', visit.id)}
            aria-label={walkIn ? `Check in the ${bareClock(visit.startsAt)} walk-in` : `Check in ${visit.clientName}`}
            aria-describedby={NOTE_ID}
            onKeyDown={ignoreHeldKey}
            onClick={(event: Event) => void store.checkIn(visit.id, pressOrigin(event, 'calendar'))}
          >
            Check in
          </button>
        ) : null}
        {visit.status === 'arrived' ? (
          <button
            type="button"
            key="not-here"
            class="btn btn--small"
            data-testid={TID.notHereYet}
            data-visit-id={visit.id}
            data-press-key={visitPressKey('calendar', 'not-here', visit.id)}
            aria-label={walkIn ? `Not here yet: the ${bareClock(visit.startsAt)} walk-in` : `Not here yet: ${visit.clientName}`}
            onKeyDown={ignoreHeldKey}
            onClick={(event: Event) => void store.undoCheckIn(visit.id, pressOrigin(event, 'calendar'))}
          >
            Not here yet
          </button>
        ) : null}
      </div>
    </li>
  );
}

function NowLine({ now }: { now: Stamp }): Child {
  return (
    <p class="cal-now" key="now" data-now={now}>
      <span class="cal-now__word">Now</span>{' '}
      <span class="cal-now__time">{bareClock(now)}</span>
      <span class="cal-now__rule" aria-hidden="true" />
    </p>
  );
}

export function CalendarView(props: ViewProps): Child {
  const { state } = props;
  const visits = byStart(state.visits);
  const n = visits.length;
  const today = formatDay(state.now);

  const head = (
    <header class="cal-head" key="head">
      <h1 class="say say--2" tabindex="-1" data-focus={FOCUS.viewHeading}>
        <span class="vh">Calendar. </span>
        {n === 0 ? 'Nobody is booked today.' : `${countWord(n)} ${plural(n, 'visit', 'visits')} today, ${today}.`}
      </h1>
      {n === 0 ? (
        <p class="t-body" key="empty" data-testid={TID.empty}>
          Visits come from the booking app. When one is booked for today, it shows here.
        </p>
      ) : null}
      <p class="t-body t-quiet" key="scope">
        Today only. Other days and changes stay in the booking app.
      </p>
      {n > 0 ? (
        <p class="cal-head__note t-small t-quiet" key="note" id={NOTE_ID}>
          Check-in is kept in UPLIFT OS. The booking app is not changed.
        </p>
      ) : null}
    </header>
  );

  const foot = (
    <p class="cal-foot t-small t-quiet" key="foot">
      Demo data. Nothing on this calendar reschedules a visit or contacts anyone.
    </p>
  );

  // When the booking connection is in doubt, the list above may be wrong: say so before it.
  const doubts = bookingNotices(state);
  const notices =
    doubts.length > 0 ? (
      <ul class="cal-notices" key="notices">
        {doubts.map((notice) => (
          <li class="cal-notice" key={notice.connectionId} data-testid={TID.notice} data-state={notice.state}>
            <p class="cal-notice__state state">
              <Mark kind={STATE_MARK[notice.state]} />
              {STATE_WORD[notice.state]}
            </p>
            <p class="say say--4 cal-notice__say">{notice.affectsWork}</p>
          </li>
        ))}
      </ul>
    ) : null;

  if (n === 0) {
    return (
      <div class="cal" data-count="0">
        {head}
        {notices}
        {foot}
      </div>
    );
  }

  const next = nextVisit(state);

  // Visits that started before the clock sit above the now rule; the rest below it.
  const before = visits.filter((visit) => visit.startsAt < state.now);
  const after = visits.filter((visit) => visit.startsAt >= state.now);
  const clock = bareClock(state.now);

  const row = (visit: AppointmentRecord): Child => (
    <VisitRow key={visit.id} visit={visit} props={props} isNext={visit.id === next?.id} />
  );

  return (
    <div class="cal" data-count={String(n)}>
      {head}
      {notices}
      {before.length > 0 ? (
        <ol class="cal-day cal-day--before" key="before" aria-label={`Visits that started before ${clock}`}>
          {before.map(row)}
        </ol>
      ) : null}
      <NowLine now={state.now} />
      {after.length > 0 ? (
        <ol class="cal-day cal-day--after" key="after" aria-label={`Visits from ${clock} on`}>
          {after.map(row)}
        </ol>
      ) : null}
      {foot}
    </div>
  );
}
