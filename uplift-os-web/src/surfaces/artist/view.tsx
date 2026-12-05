/**
 * The artist calendar, drawn from its state. A typeset sheet in the desk's language:
 * marks | sentences | verbs, size is rank, nouns are links, verbs are buttons.
 *
 *   top row   UPLIFT Artist calendar | Mika  Jun | Demo data  Saturday 10:44 AM
 *   lead      the next client, what arrived, notes, rules     | note to the desk
 *   the day   state | time  visit or free stretch             | DETAILS
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import { formatClock, weekdayOf } from '../../core/time.ts';
import type { AppointmentRecord } from '../../seams/brain.ts';
import type { IntakeEvent } from '../../seams/motherboard.ts';
import { SURFACE_TID } from '../../ui/contract.ts';
import { DemoPhoto } from '../../ui/parts/demo-photo.tsx';
import { Chevron, Mark } from '../../ui/parts/icons.tsx';
import { bareClock, countWord, plural } from '../../ui/words.ts';
import type { Actions, DayItem, NotePlace, State, StateWords } from './model.ts';
import {
  arrivalHead,
  arrivalsFor,
  buildDay,
  countLine,
  handoffsTo,
  isWalkIn,
  leadTail,
  leadWhen,
  lengthWords,
  noteHead,
  notesFrom,
  ownNoteHead,
  pickNext,
  ruleLines,
  savedLine,
  serviceLine,
  serviceWords,
  stateWords,
  stretch,
  visitsFor,
  whoWords,
} from './model.ts';

/** Focus targets (data-focus) the controller moves focus to. */
export const FOCUS_AT = {
  heading: 'art-heading',
  toggle: (visitId: string) => `art-toggle-${visitId}`,
  note: (place: NotePlace, visitId: string) => `art-note-${place}-${visitId}`,
} as const;

/** "11:00 AM" stays on one line. */
function keepTogether(text: string): string {
  return text.replace(/ /g, '\u00a0');
}

function possessive(name: string): string {
  return `${name}’s`;
}

/* ---------- top row ---------- */

function Bar({ s, a }: { s: State; a: Actions }): Child {
  return [
    <p class="art-bar__name" key="name">
      <span class="art-bar__mark">UPLIFT</span>
      <span class="art-bar__place">Artist calendar</span>
    </p>,
    <div class="art-pick" key="pick" role="group" aria-label="Whose calendar">
      {s.artists.map((name) => {
        const current = name === s.artist;
        return (
          <button
            type="button"
            key={name}
            class="art-pick__item"
            data-testid={SURFACE_TID.artistPicker}
            data-artist={name}
            aria-pressed={current ? 'true' : 'false'}
            onClick={() => a.pickArtist(name)}
          >
            <span class="vh">Show the day for </span>
            {name}
          </button>
        );
      })}
    </div>,
    <p class="art-bar__right" key="right">
      <span class="art-bar__demo" data-testid={SURFACE_TID.surfaceDemo}>
        <Mark kind="hatched" />
        <span>Demo data</span>
      </span>
      <span class="art-bar__clock">
        <span class="art-bar__day">{weekdayOf(s.now)} </span>
        {formatClock(s.now)}
      </span>
    </p>,
  ];
}

/* ---------- pieces shared by the lead and an opened visit ---------- */

/** Section labels sit under the h1 in the lead and under the day's h2 in an opened visit. */
function Label({ place, children, key }: { place: NotePlace; children?: Child; key?: string | number | null }): Child {
  // Function components get the key as a prop; it is passed on so conditional siblings stay keyed.
  return place === 'lead' ? (
    <h2 class="art-label" key={key ?? null}>
      {children}
    </h2>
  ) : (
    <h3 class="art-label" key={key ?? null}>
      {children}
    </h3>
  );
}

function ArrivalItem({ event, s, place }: { event: IntakeEvent; s: State; place: NotePlace }): Child {
  const fresh = s.newEventIds.has(event.id);
  // A new arrival eases in once, in the lead; opening a visit later does not replay it.
  const animate = fresh && place === 'lead';
  return (
    <li
      key={event.id}
      class={['art-item', event.attachment ? 'art-item--photo' : '', animate ? 'arrive' : ''].filter(Boolean).join(' ')}
      data-testid={SURFACE_TID.artistArrival}
      data-event-id={event.id}
      data-channel={event.channel}
      data-new={String(fresh)}
    >
      {event.attachment ? (
        <div class="art-item__photo" key="photo">
          <DemoPhoto attachment={event.attachment} size="thumb" />
        </div>
      ) : null}
      <div class="art-item__text">
        <p class="art-item__head">
          {fresh ? (
            <span class="art-new" key="new">
              <Mark kind="dot" size={10} />
              New.
            </span>
          ) : null}
          {fresh ? ' ' : null}
          {arrivalHead(event, s.now)}
        </p>
        <p class="art-item__body">
          {event.attachment ? <span class="vh" key="caption">Caption: </span> : null}“{event.summary}”
        </p>
      </div>
    </li>
  );
}

function Arrivals({ visit, s, place }: { visit: AppointmentRecord; s: State; place: NotePlace }): Child {
  const arrivals = arrivalsFor(s.events, visit.id);
  return [
    <Label key="arrivals-label" place={place}>
      Arrived
    </Label>,
    arrivals.length > 0 ? (
      <ul class="art-list" key="arrivals" aria-label={`Arrived for the ${bareClock(visit.startsAt)} visit`}>
        {arrivals.map((event) => (
          <ArrivalItem key={event.id} event={event} s={s} place={place} />
        ))}
      </ul>
    ) : (
      <p class="art-list art-quiet" key="arrivals-none">
        Nothing has arrived for this visit.
      </p>
    ),
  ];
}

function Handoffs({ visit, s, place }: { visit: AppointmentRecord; s: State; place: NotePlace }): Child {
  const notes = handoffsTo(s, visit.id);
  if (notes.length === 0) return null;
  return [
    <Label key="handoffs-label" place={place}>
      From the desk
    </Label>,
    <ul class="art-list" key="handoffs" aria-label={`Notes to ${s.artist} about this visit`}>
      {notes.map((note) => (
        <li class="art-item" key={note.id} data-testid={SURFACE_TID.artistHandoff} data-handoff-id={note.id}>
          <div class="art-item__text">
            <p class="art-item__head">{noteHead(note, s.now)}</p>
            <p class="art-item__body">{note.body}</p>
          </div>
        </li>
      ))}
    </ul>,
  ];
}

function OwnNotes({ visit, s, place }: { visit: AppointmentRecord; s: State; place: NotePlace }): Child {
  const notes = notesFrom(s, visit.id);
  if (notes.length === 0) return null;
  return [
    <Label key="own-label" place={place}>
      Your notes
    </Label>,
    <ul class="art-list" key="own" aria-label={`Notes from ${s.artist} to the desk`}>
      {notes.map((note) => (
        <li class="art-item" key={note.id} data-note-id={note.id}>
          <div class="art-item__text">
            <p class="art-item__head">{ownNoteHead(note, s.now)}</p>
            <p class="art-item__body">{note.body}</p>
          </div>
        </li>
      ))}
    </ul>,
  ];
}

function Rules({ visit, s, place }: { visit: AppointmentRecord; s: State; place: NotePlace }): Child {
  const lines = ruleLines(visit, s.rules, arrivalsFor(s.events, visit.id), s.now);
  if (lines.length === 0) return null;
  return [
    <Label key="rules-label" place={place}>
      Studio rules
    </Label>,
    <ul class="art-list art-rules" key="rules">
      {lines.map((line) => (
        <li class="art-rule" key={line.id} data-rule-id={line.id} data-on-record={String(line.mark === 'solid')}>
          <Mark kind={line.mark} />
          <span class="art-rule__text">
            <span class="art-rule__state">{line.state}</span> <span class="art-rule__rule">{line.rule}</span>
          </span>
        </li>
      ))}
    </ul>,
  ];
}

function Composer({ visit, place, s, a }: { visit: AppointmentRecord; place: NotePlace; s: State; a: Actions }): Child {
  const id = `art-note-${place}-${visit.id}`;
  const msgId = `${id}-msg`;
  const error = s.noteErrors[visit.id] ?? null;
  const saved = s.saved[visit.id] ?? null;
  const saving = s.saving.has(visit.id);
  const about = isWalkIn(visit) ? `the ${bareClock(visit.startsAt)} walk-in hold` : `${visit.clientName}, ${bareClock(visit.startsAt)}`;
  return (
    <div class="art-compose" data-visit-id={visit.id}>
      <label class="art-compose__label" for={id}>
        Note to the desk<span class="vh"> about {about}</span>
      </label>
      <textarea
        id={id}
        class="field art-compose__field"
        rows="3"
        data-testid={SURFACE_TID.artistNoteField}
        data-visit-id={visit.id}
        data-focus={FOCUS_AT.note(place, visit.id)}
        autocapitalize="sentences"
        aria-invalid={error ? 'true' : null}
        aria-describedby={error || saved ? msgId : null}
        value={s.drafts[visit.id] ?? ''}
        onInput={(event: Event) => a.setDraft(visit.id, (event.target as HTMLTextAreaElement).value)}
      />
      <button
        type="button"
        class={place === 'lead' ? 'btn btn--primary btn--block' : 'btn btn--block'}
        data-testid={SURFACE_TID.artistNoteSave}
        data-visit-id={visit.id}
        aria-disabled={saving ? 'true' : null}
        onClick={() => a.saveNote(visit.id, place)}
      >
        Save note
      </button>
      {error ? (
        <p class="art-compose__msg art-compose__msg--error" id={msgId} key="error">
          <Mark kind="hollow" />
          <span>
            <b>Not saved.</b> {error}
          </span>
        </p>
      ) : saved ? (
        <p
          class="art-compose__msg"
          id={msgId}
          key={`saved-${saved.recordId}`}
          data-testid={SURFACE_TID.artistNoteSaved}
          data-record-id={saved.recordId}
          data-shared={s.shared ? 'true' : 'false'}
        >
          <Mark kind="solid" />
          <span>{savedLine(saved, s.shared)}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Mark and word, then who checked the client in (or "next") on a quieter second line. */
function StateMark({ words }: { words: StateWords }): Child {
  return [
    <span class={words.quiet ? 'art-state art-state--quiet' : 'art-state'} key="word">
      <Mark kind={words.mark} />
      <span>{words.word}</span>
    </span>,
    words.sub ? ' ' : null,
    words.sub ? (
      <span class="art-state__sub" key="sub">
        {words.sub}
      </span>
    ) : null,
  ];
}

/* ---------- the lead statement ---------- */

function Lead({ s, a, visits }: { s: State; a: Actions; visits: AppointmentRecord[] }): Child {
  const next = pickNext(visits, s.now);
  const hidden = <span class="vh">{possessive(s.artist)} calendar. </span>;

  if (!next) {
    const none = visits.length === 0;
    return (
      <section class="art-lead art-lead--none" key="lead-none" data-testid={SURFACE_TID.artistNext} data-visit-id="" data-status="">
        <p class="art-lead__when" />
        <h1 class="say say--1 art-lead__say" tabindex="-1" data-focus={FOCUS_AT.heading}>
          {hidden}
          No more clients today.
        </h1>
        <div class="art-lead__body">
          <p class="art-lead__state state state--quiet">
            <Mark kind="hollow" />
            {none ? 'Nothing booked' : 'Nothing ahead'}
          </p>
          <p class="art-lead__what t-body">
            {none
              ? `Nothing is booked for ${s.artist} today. Visits come from the booking app; when one is booked, it shows here.`
              : `Nothing else is booked for ${s.artist} today. The day is below.`}
          </p>
        </div>
      </section>
    );
  }

  const state = stateWords(next, s.now, false);
  return (
    <section class="art-lead" key={`lead-${next.id}`} data-testid={SURFACE_TID.artistNext} data-visit-id={next.id} data-status={next.status}>
      <p class="art-lead__when">{leadWhen(next, s.now)}</p>
      <h1 class="say say--1 art-lead__say" tabindex="-1" data-focus={FOCUS_AT.heading}>
        {hidden}
        <a href="#" class="link" onClick={() => a.reveal(next.id)}>
          {whoWords(next)}
        </a>
        {leadTail(next, s.now)}
      </h1>
      <div class="art-lead__body">
        <p class="art-lead__state" data-status={next.status}>
          <StateMark words={state} />
          {next.status === 'expected' ? (
            <span class="art-lead__due" key="due">
              {' '}
              {leadWhen(next, s.now)}
            </span>
          ) : null}
        </p>
        <p class="art-lead__what t-body">
          {serviceLine(next)}
          {isWalkIn(next) ? ' Kept open for a walk-in. No client is attached yet.' : ''}
        </p>
        <Arrivals visit={next} s={s} place="lead" />
        <Handoffs visit={next} s={s} place="lead" />
        <OwnNotes visit={next} s={s} place="lead" />
        <Rules visit={next} s={s} place="lead" />
      </div>
      <div class="art-lead__note">
        <Composer visit={next} place="lead" s={s} a={a} />
      </div>
    </section>
  );
}

/* ---------- the day ---------- */

function VisitRow({ visit, s, a, isNext }: { visit: AppointmentRecord; s: State; a: Actions; isNext: boolean }): Child {
  const open = s.expanded.has(visit.id);
  const words = stateWords(visit, s.now, isNext);
  const arrivals = arrivalsFor(s.events, visit.id);
  const fresh = arrivals.filter((event) => s.newEventIds.has(event.id)).length;
  const notes = handoffsTo(s, visit.id).length;
  const panelId = `art-visit-${visit.id}`;
  const classes = ['art-visit', `art-visit--${visit.status}`];
  if (isNext) classes.push('art-visit--next');
  if (open) classes.push('art-visit--open');

  return (
    <li
      class={classes.join(' ')}
      key={visit.id}
      data-testid={SURFACE_TID.artistVisit}
      data-visit-id={visit.id}
      data-status={visit.status}
      data-expanded={String(open)}
      data-arrivals={String(arrivals.length)}
      onClick={(event: Event) => {
        // A click on the row's time or sentence opens it too; the button stays the keyboard way in.
        const target = event.target as Element | null;
        if (!target || target.closest('button, a, textarea, input, label, .art-visit__panel, .art-visit__note')) return;
        a.toggle(visit.id);
      }}
      onKeyDown={
        open
          ? (event: Event) => {
              const key = (event as KeyboardEvent).key;
              if (key === 'Escape') {
                event.preventDefault();
                a.collapse(visit.id);
              }
            }
          : null
      }
    >
      <p class="art-visit__state">
        <StateMark words={words} />
      </p>
      <p class="art-visit__when">
        <span class="art-visit__time">{bareClock(visit.startsAt)}</span>{' '}
        <span class="art-visit__length">
          <span class="vh">for </span>
          {lengthWords(visit.durationMin)}
        </span>
      </p>
      <div class="art-visit__body">
        <p class="art-visit__say">
          {visit.clientName}, {serviceWords(visit)}.
        </p>
        <p class="art-visit__count">
          {fresh > 0 ? (
            <span class="art-new" key="new">
              <Mark kind="dot" size={10} />
              {countWord(fresh)} new.
            </span>
          ) : null}
          {fresh > 0 ? ' ' : null}
          {countLine(arrivals.length, notes)}
        </p>
      </div>
      <div class="art-visit__verb">
        <button
          type="button"
          class="btn art-toggle"
          aria-expanded={open ? 'true' : 'false'}
          aria-controls={open ? panelId : null}
          aria-label={`Details, ${bareClock(visit.startsAt)} ${isWalkIn(visit) ? 'walk-in hold' : visit.clientName}`}
          data-focus={FOCUS_AT.toggle(visit.id)}
          onClick={() => a.toggle(visit.id)}
        >
          Details
          <Chevron open={open} />
        </button>
      </div>
      {open ? (
        <div class="art-visit__panel" id={panelId} key="panel" role="group" aria-label={`${bareClock(visit.startsAt)}, ${visit.clientName}`}>
          <Arrivals visit={visit} s={s} place="day" />
          <Handoffs visit={visit} s={s} place="day" />
          <OwnNotes visit={visit} s={s} place="day" />
          <Rules visit={visit} s={s} place="day" />
        </div>
      ) : null}
      {open ? (
        <div class="art-visit__note" key="note">
          <Composer visit={visit} place="day" s={s} a={a} />
        </div>
      ) : null}
    </li>
  );
}

function FreeRow({ start, end }: { start: string; end: string }): Child {
  return (
    <li class="art-free" key={`free-${start}`} data-testid={SURFACE_TID.freeBlock} data-start={start} data-end={end}>
      <p class="art-free__say">
        Free {bareClock(start)} to {bareClock(end)}
        <span class="art-free__length">, {lengthWords(stretch(start, end))}</span>
      </p>
    </li>
  );
}

function NowLine({ s }: { s: State }): Child {
  return (
    <p class="art-now" key="now" data-testid={SURFACE_TID.nowLine} data-now={s.now}>
      <span class="art-now__word">Now</span> <span class="art-now__time">{bareClock(s.now)}</span>
      <span class="art-now__rule" aria-hidden="true" />
    </p>
  );
}

function Day({ s, a, visits }: { s: State; a: Actions; visits: AppointmentRecord[] }): Child {
  const spine = buildDay(visits, s.now);
  const next = pickNext(visits, s.now);
  const booked = visits.length;
  const clock = bareClock(s.now);
  const item = (entry: DayItem): Child =>
    entry.kind === 'visit' ? (
      <VisitRow key={entry.visit.id} visit={entry.visit} s={s} a={a} isNext={entry.visit.id === next?.id} />
    ) : (
      <FreeRow key={`free-${entry.start}`} start={entry.start} end={entry.end} />
    );

  return (
    <section class="art-day" key={`day-${s.artist}`} aria-labelledby="art-day-say" data-artist={s.artist}>
      <header class="art-day__head">
        <h2 class="say say--3" id="art-day-say">
          {possessive(s.artist)} day, {keepTogether(formatClock(spine.opens))} to {keepTogether(formatClock(spine.closes))}.
        </h2>
        <p class="t-body t-quiet">
          {booked === 0 ? 'Nothing booked.' : `${countWord(booked)} ${plural(booked, 'visit', 'visits')} booked.`} Times come from the booking app.
        </p>
      </header>
      {spine.before.length > 0 ? (
        <ol class="art-spine art-spine--before" key="before" aria-label={`Before ${clock}`}>
          {spine.before.map(item)}
        </ol>
      ) : null}
      <NowLine s={s} />
      {spine.after.length > 0 ? (
        <ol class="art-spine art-spine--after" key="after" aria-label={`From ${clock} on`}>
          {spine.after.map(item)}
        </ol>
      ) : null}
    </section>
  );
}

/* ---------- the page ---------- */

export function drawPage(s: State, a: Actions): Child {
  const visits = visitsFor(s);
  let body: Child;
  if (!s.ready) {
    body = (
      <p class="t-body t-quiet" key="opening">
        Opening the day.
      </p>
    );
  } else if (s.loadError) {
    body = (
      <section class="art-lead art-lead--none" key="error" data-testid={SURFACE_TID.artistNext} data-visit-id="">
        <p class="art-lead__when" />
        <h1 class="say say--2 art-lead__say">The day could not be read.</h1>
        <div class="art-lead__body">
          <p class="art-lead__state state">
            <Mark kind="dashed" />
            Not read
          </p>
          <p class="art-lead__what t-body">{s.loadError} Nothing was changed.</p>
        </div>
      </section>
    );
  } else {
    body = [<Lead key="lead" s={s} a={a} visits={visits} />, <Day key="day" s={s} a={a} visits={visits} />];
  }

  return (
    <div class="uos art" data-testid={SURFACE_TID.surface} data-surface="artist" data-ready={String(s.ready)} data-artist={s.artist}>
      <Bar s={s} a={a} />
      <main class="art-view" key="view" data-scroll="true" aria-label={`${possessive(s.artist)} calendar`}>
        <div class="art-sheet">
          {body}
          <p class="art-foot t-small t-quiet" key="foot">
            Demo data. Bookings are changed in the booking app, not here.
          </p>
        </div>
      </main>
      <div class="art-live" key="live" role="status" aria-live="polite">
        {s.announce}
      </div>
    </div>
  );
}
