/**
 * An item in context: an arrival or a visit held open, with everything known about it on the
 * left and UPLIFT AI's answer beside it on the right (below it on an upright iPhone).
 *
 * Opening an arrival never loses the visit it belongs to: the visit is named, linked and one
 * tap away. Opening a visit shows what has arrived for it.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import { formatClock, formatWhen } from '../../core/time.ts';
import type { ItemContext } from '../../core/workspace.ts';
import type { AppointmentRecord } from '../../seams/brain.ts';
import type { IntakeEvent } from '../../seams/motherboard.ts';
import { visitPressKey } from '../../core/store.ts';
import { turnsFor, visitTiming, VIEW_LABEL } from '../../core/selectors.ts';
import type { ViewProps } from '../app.tsx';
import { FOCUS, TID } from '../contract.ts';
import { Answers } from '../parts/answer.tsx';
import { DemoPhoto } from '../parts/demo-photo.tsx';
import { Mark, STATE_MARK } from '../parts/icons.tsx';
import { HeldPress, ignoreHeldKey, pressOrigin } from '../parts/press.tsx';
import { NOT_LINKED, STATE_WORD, agoPhrase, bareClock, duePhrase, eventHeading, eventLabel, lowerFirst, sameHandleLine } from '../words.ts';

function visitHeading(visit: AppointmentRecord): string {
  const who = visit.personId ? visit.clientName : `A ${lowerFirst(visit.clientName)}`;
  if (visit.status === 'arrived') return `${who} is here.`;
  return `${who} is in at ${bareClock(visit.startsAt)}.`;
}

function RelatedArrivals({ events, props, label }: { events: IntakeEvent[]; props: ViewProps; label: string }): Child {
  if (events.length === 0) return null;
  return (
    <div class="context__block" key="related">
      <h2 class="context__label">{label}</h2>
      <ol class="times">
        {events.map((event) => (
          <li class="times__row" key={event.id} data-testid={TID.intakeRow} data-event-id={event.id} data-channel={event.channel} data-unseen="false">
            <span class="times__lead" />
            <span class="times__time">{bareClock(event.provenance.observedAt)}</span>
            <span class="times__what">
              <a href="#" class="link" onClick={() => void props.store.openItem(event.id)}>
                {eventLabel(event)}
              </a>
              : “{event.summary}”
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Duplicates({ item }: { item: ItemContext }): Child {
  if (item.duplicates.length === 0) return null;
  return (
    <div class="context__block duplicate" key="duplicates" data-testid={TID.duplicate}>
      <p class="state">
        <Mark kind="dashed" />
        Possible duplicate, not merged
      </p>
      {item.duplicates.map((hint) => (
        <p class="t-body" key={hint.record.id}>
          Another record is named {hint.record.displayName} ({hint.record.provenance.sourceLabel}, {hint.record.provenance.sourceId}). {hint.reason} A person has to decide
          whether they are the same client. Nothing was merged.
        </p>
      ))}
    </div>
  );
}

/**
 * The sender is not linked to a client record, but a client record holds the same handle. Said as
 * a possible match: a person decides whether it is the same client. Nothing is linked here.
 */
function HandleMatches({ item }: { item: ItemContext }): Child {
  const event = item.event;
  if (!event || item.person || item.handleMatches.length === 0) return null;
  return (
    <div class="context__block duplicate" key="handle-matches" data-testid={TID.handleMatch}>
      {item.handleMatches.map((record) => (
        <div class="context__block" key={record.id} data-person-id={record.id}>
          <p class="state">
            <Mark kind="dashed" />
            {sameHandleLine(record, event.from.handle)}
          </p>
          <p class="t-body">
            The client record for {record.displayName} ({record.provenance.sourceLabel}, {record.provenance.sourceId}) has {event.from.handle}. This was not linked to it.
            A person has to decide whether they are the same client.
          </p>
        </div>
      ))}
    </div>
  );
}

function EventSide({ item, props }: { item: ItemContext; props: ViewProps }): Child {
  const { state, store } = props;
  const event = item.event!;
  const visit = item.visit;
  const prov = event.provenance;
  // The channel this came by, when it is stale, offline or unknown: newer messages may not be here.
  const channel = state.notices.find((notice) => notice.connectionId === event.connectionId) ?? null;
  return (
    <div class="context__item">
      {event.attachment ? (
        <DemoPhoto key="photo" attachment={event.attachment} />
      ) : (
        <p class="quote" key="quote">
          “{event.summary}”
        </p>
      )}

      {visit ? (
        <div class="context__block linked" key="linked" data-testid={TID.linkedVisit} data-visit-id={visit.id}>
          <p class="t-body">
            Linked to the{' '}
            <a href="#" class="link" onClick={() => void store.openItem(visit.id)}>
              {formatClock(visit.startsAt)} visit
            </a>
            : {lowerFirst(visit.service)}, with {visit.withStaff}.
          </p>
          <button type="button" class="btn" data-testid={TID.openVisit} onClick={() => void store.openItem(visit.id)}>
            Open appointment
          </button>
        </div>
      ) : (
        <p class="context__block t-body" key="unlinked" data-testid={TID.linkedVisit} data-visit-id="">
          No appointment is linked to this.
        </p>
      )}

      <dl class="facts" data-testid={TID.provenance}>
        <dt>Channel</dt>
        <dd>{prov.sourceLabel}</dd>
        <dt>Received</dt>
        <dd>
          {formatWhen(prov.observedAt, state.now)}, {agoPhrase(prov.observedAt, state.now)}
        </dd>
        {event.attachment ? <dt key="note-dt">Note</dt> : null}
        {event.attachment ? <dd key="note-dd">“{event.summary}”</dd> : null}
        <dt>From</dt>
        <dd>
          {event.from.handle}
          {item.person ? `, on the client record for ${item.person.displayName}` : `, ${NOT_LINKED}`}
        </dd>
        <dt>Source ID</dt>
        <dd class="t-num">
          {prov.sourceId}, {event.deliveries > 1 ? `delivered ${event.deliveries} times, kept once` : 'kept once'}
        </dd>
        <dt>Checked</dt>
        <dd>
          {formatWhen(prov.checkedAt, state.now)} by {prov.recordedBy}
          {channel ? '.' : ''}
          {channel ? (
            <span class="facts__conn" key="connection" data-connection-id={channel.connectionId} data-connection-state={channel.state}>
              <span class="state">
                <Mark kind={STATE_MARK[channel.state]} />
                {STATE_WORD[channel.state]}
                <span class="vh">.</span>
              </span>{' '}
              {channel.affectsWork}
            </span>
          ) : null}
        </dd>
        <dt>Data</dt>
        <dd>{prov.mode === 'demo' ? 'Demo' : 'Live'}</dd>
      </dl>

      <HandleMatches item={item} />
      <Duplicates item={item} />

      <RelatedArrivals events={item.relatedEvents} props={props} label="Also from this client today" />
    </div>
  );
}

function VisitSide({ item, props }: { item: ItemContext; props: ViewProps }): Child {
  const { state, store } = props;
  const visit = item.visit!;
  const prov = visit.provenance;
  const arrived = visit.status === 'arrived';
  const timing = visitTiming(visit, state.now);
  return (
    <div class="context__item">
      <dl class="facts" data-testid={TID.provenance}>
        <dt>When</dt>
        <dd>
          {formatClock(visit.startsAt)} today, {duePhrase(visit.startsAt, state.now)}, {visit.durationMin} min
        </dd>
        <dt>Service</dt>
        <dd>{visit.service}</dd>
        <dt>With</dt>
        <dd>{visit.withStaff}</dd>
        <dt>Client</dt>
        <dd>
          {item.person ? `${item.person.displayName}, ${item.person.handles.map((handle) => handle.value).join(', ')}` : 'No client attached'}
        </dd>
        <dt>Status</dt>
        <dd>
          <span class="state" data-testid={TID.visitRow} data-visit-id={visit.id} data-status={visit.status} data-timing={timing}>
            <Mark kind={arrived ? 'solid' : 'hollow'} />
            {arrived ? `Checked in at ${formatClock(visit.checkedInAt ?? state.now)} by ${visit.checkedInBy ?? 'the front desk'}` : 'Not checked in'}
          </span>
        </dd>
        <dt>Source ID</dt>
        <dd class="t-num">
          {prov.sourceId}, {prov.sourceLabel}
        </dd>
        <dt>Checked</dt>
        <dd>
          {formatWhen(prov.checkedAt, state.now)} by {prov.recordedBy}
        </dd>
        <dt>Data</dt>
        <dd>{prov.mode === 'demo' ? 'Demo' : 'Live'}</dd>
      </dl>

      {arrived ? (
        // Takes a mistaken check-in back, in the place CHECK IN was. A double press that lands here
        // is held back by the store's guard, so it never undoes the check-in it just made.
        <div class="context__block linked" key="not-here">
          <p class="t-small">If this check-in was a mistake, take it back. It is kept as a decision in UPLIFT OS. The booking app is not changed.</p>
          <button
            type="button"
            class="btn"
            data-testid={TID.notHereYet}
            data-visit-id={visit.id}
            data-press-key={visitPressKey('visit-page', 'not-here', visit.id)}
            aria-label={visit.personId ? `Not here yet: ${visit.clientName}` : `Not here yet: the ${bareClock(visit.startsAt)} walk-in`}
            onKeyDown={ignoreHeldKey}
            onClick={(event: Event) => void store.undoCheckIn(visit.id, pressOrigin(event, 'visit-page'))}
          >
            Not here yet
          </button>
          <HeldPress state={state} visitId={visit.id} />
        </div>
      ) : (
        <div class="context__block linked" key="checkin">
          <p class="t-small">Check-in is kept in UPLIFT OS. The booking app is not changed.</p>
          <button
            type="button"
            class="btn btn--primary"
            data-testid={TID.checkIn}
            data-visit-id={visit.id}
            data-press-key={visitPressKey('visit-page', 'check-in', visit.id)}
            onKeyDown={ignoreHeldKey}
            onClick={(event: Event) => void store.checkIn(visit.id, pressOrigin(event, 'visit-page'))}
          >
            Check in
          </button>
          <HeldPress state={state} visitId={visit.id} />
        </div>
      )}

      <Duplicates item={item} />
      <RelatedArrivals events={item.relatedEvents} props={props} label="Arrived for this visit" />

      {item.handoffs.length > 0 ? (
        <div class="context__block" key="handoffs">
          <h2 class="context__label">Handoff notes</h2>
          {item.handoffs.map((note) => (
            <p class="t-body" key={note.id}>
              {note.body} <span class="t-quiet">From {note.from} to {note.to}, {formatWhen(note.provenance.observedAt, state.now)}.</span>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ItemView(props: ViewProps): Child {
  const { state, store } = props;
  const item = state.item;
  const back = (
    <p class="t-small context__back" key="back">
      <a href="#" class="link link--fine" data-testid={TID.itemClose} onClick={() => store.closeItem()}>
        Back to {VIEW_LABEL[state.view]}
      </a>
    </p>
  );

  if (!item) {
    return (
      <div class="context-page" data-testid={TID.item} data-item-id={state.itemId ?? ''} data-kind="loading">
        {back}
        <p class="t-body t-quiet">Opening.</p>
      </div>
    );
  }

  const heading = item.kind === 'event' && item.event ? eventHeading(item.event) : item.visit ? visitHeading(item.visit) : 'Item';
  const turns = turnsFor(state, item.id);

  return (
    <div class="context-page" data-testid={TID.item} data-item-id={item.id} data-kind={item.kind}>
      {back}
      <h1 class="say say--2 context__title" tabindex="-1" data-focus={FOCUS.itemHeading}>
        {heading}
      </h1>
      <div class="context">
        {item.kind === 'event' ? <EventSide key="event" item={item} props={props} /> : <VisitSide key="visit" item={item} props={props} />}

        <section class="context__ai" aria-label="UPLIFT AI">
          {turns.length === 0 ? (
            <div class="context__ask" key="ask">
              <p class="t-body">
                <b>No brief yet.</b> UPLIFT AI can state what is on record, with sources, and suggest a next step as a draft.
              </p>
              <button type="button" class="btn" data-testid={TID.askBrief} onKeyDown={ignoreHeldKey} onClick={() => void store.askForBrief()}>
                Get brief
              </button>
            </div>
          ) : (
            <Answers key="answers" turns={turns} state={state} store={store} />
          )}
        </section>
      </div>
    </div>
  );
}
