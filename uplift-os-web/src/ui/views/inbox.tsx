/**
 * Inbox — everything that came in today, newest first, one row per source ID.
 *
 * The heading says how many things arrived and the line under it says through which channels.
 * Any connection problem that changes how to read the list is stated before the list. The
 * newest arrival nobody has opened yet is the next useful action: it is the only row with a
 * verb, and it is set one step larger. Every other row opens from its noun.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import { formatShortDay, sameDay } from '../../core/time.ts';
import type { AppState } from '../../core/workspace.ts';
import type { AppointmentRecord } from '../../seams/brain.ts';
import type { IntakeEvent } from '../../seams/motherboard.ts';
import { CHANNELS } from '../../seams/motherboard.ts';
import { isUnseen } from '../../core/selectors.ts';
import type { ViewProps } from '../app.tsx';
import { FOCUS, TID } from '../contract.ts';
import { DemoPhoto } from '../parts/demo-photo.tsx';
import { Mark, STATE_MARK } from '../parts/icons.tsx';
import { CHANNEL_NOUN, NOT_LINKED, STATE_WORD, bareClock, countWord, eventLabel, lowerFirst, plural } from '../words.ts';

/** "a, b and c" */
function joinWords(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function capitalFirst(text: string): string {
  return text.length > 0 ? text[0]!.toUpperCase() + text.slice(1) : text;
}

/** "Two texts, one photo, one mail, one DM and one booking event." */
function breakdown(events: IntakeEvent[]): string {
  const parts: string[] = [];
  for (const channel of CHANNELS) {
    const n = events.filter((event) => event.channel === channel).length;
    if (n > 0) parts.push(`${countWord(n).toLowerCase()} ${plural(n, CHANNEL_NOUN[channel][0], CHANNEL_NOUN[channel][1])}`);
  }
  return `${capitalFirst(joinWords(parts))}.`;
}

/** "twice", "three times" */
function timesWord(n: number): string {
  return n === 2 ? 'twice' : `${countWord(n).toLowerCase()} times`;
}

/** A sender known only by a phone number keeps it on one line: "(555) 0177", never "(555) / 0177". */
function keepTogether(name: string): string {
  return /^[+()\d\s.-]+$/.test(name) ? name.replace(/ /g, ' ') : name;
}

/** "Photo from Tomás Vidal", with a phone-number sender kept on one line. */
function rowLabel(event: IntakeEvent): string {
  const name = event.from.displayName;
  return eventLabel(event).replace(name, keepTogether(name));
}

/** "photo from Tomás Vidal", keeping "DM" in capitals. */
function labelInSentence(event: IntakeEvent): string {
  const label = eventLabel(event);
  return event.channel === 'dm' ? label : lowerFirst(label);
}

function linkedVisit(state: AppState, event: IntakeEvent): AppointmentRecord | null {
  return state.visits.find((visit) => event.linkedRecordIds.includes(visit.id)) ?? null;
}

function ArrivalRow({ event, next, props }: { event: IntakeEvent; next: boolean; props: ViewProps }): Child {
  const { state, store } = props;
  const unseen = isUnseen(state, event.id);
  const visit = linkedVisit(state, event);
  const seen = event.provenance.observedAt;
  const open = () => void store.openItem(event.id);
  const classes = ['intake__row'];
  if (unseen) classes.push('intake__row--new');
  if (next) classes.push('intake__row--next');
  if (event.attachment) classes.push('intake__row--photo');

  return (
    <li class={classes.join(' ')} key={event.id} data-testid={TID.intakeRow} data-event-id={event.id} data-channel={event.channel} data-unseen={String(unseen)}>
      {unseen ? (
        <p class="intake__state state" key="state">
          <Mark kind="dot" />
          New
        </p>
      ) : null}
      <time class="intake__time" key="time" datetime={seen}>
        {sameDay(seen, state.now) ? bareClock(seen) : formatShortDay(seen)}
      </time>
      <div class="intake__what" key="what">
        <p class="intake__line">
          <a href="#" class="link" onClick={open}>
            {rowLabel(event)}
          </a>
          : “{event.summary}”
        </p>
        <p class="intake__meta t-small t-quiet">
          {event.provenance.sourceLabel}
          {visit ? (
            <span key="visit">
              , for the{' '}
              <a href="#" class="link" onClick={() => void store.openItem(visit.id)}>
                {bareClock(visit.startsAt)} visit
              </a>
            </span>
          ) : null}
          .{event.from.personId === null ? ` ${capitalFirst(NOT_LINKED)}.` : ''}
          {event.deliveries > 1 ? ` Delivered ${timesWord(event.deliveries)}, kept once.` : ''}
        </p>
      </div>
      {event.attachment ? (
        <button type="button" class="thumb intake__thumb" key="thumb" aria-label={`Open the photo from ${event.from.displayName}`} onClick={open}>
          <DemoPhoto attachment={event.attachment} size="thumb" />
        </button>
      ) : null}
      {next ? (
        <div class="intake__verb" key="verb">
          <button type="button" class="btn btn--primary btn--block" aria-label={`Open ${labelInSentence(event)}`} onClick={open}>
            Open
          </button>
        </div>
      ) : null}
    </li>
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

export function InboxView(props: ViewProps): Child {
  const { state } = props;
  const today = state.events.filter((event) => sameDay(event.provenance.observedAt, state.now));
  const older = state.events.length - today.length;
  const n = today.length;
  const nextId = state.events.find((event) => isUnseen(state, event.id))?.id ?? null;

  return (
    <div class="sheet sheet--inbox">
      <div class="inbox__top">
        <section class="row inbox__head">
          <div class="row__when" />
          <h1 class="say say--1 row__say" tabindex="-1" data-focus={FOCUS.viewHeading}>
            <span class="vh">Inbox. </span>
            {n > 0 ? `${countWord(n)} ${plural(n, 'thing', 'things')} came in today.` : 'Nothing has arrived today.'}
          </h1>
          <div class="row__state" />
          <div class="row__detail">
            {n > 0 ? (
              <p class="t-body" key="breakdown">
                {breakdown(today)}
              </p>
            ) : (
              <p class="t-body" key="empty" data-testid={TID.empty}>
                Texts and photos to the studio line, studio mail, Instagram DMs and booking events show here as they come in, newest first.
              </p>
            )}
            {older > 0 ? (
              <p class="t-body" key="older">
                {countWord(older)} older {plural(older, 'arrival is', 'arrivals are')} listed after today’s.
              </p>
            ) : null}
          </div>
        </section>
        <Notices {...props} />
      </div>

      {state.events.length > 0 ? (
        <ol class="intake" key="list" aria-label="Arrivals, newest first">
          {state.events.map((event) => (
            <ArrivalRow key={event.id} event={event} next={event.id === nextId} props={props} />
          ))}
        </ol>
      ) : null}

      <p class="sheet__foot t-small t-quiet" key="foot">
        Demo data. A message delivered more than once is listed once. Opening an arrival sends nothing.
      </p>
    </div>
  );
}
