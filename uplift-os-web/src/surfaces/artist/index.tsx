/**
 * The artist calendar (artist.uplifttattoo.app in the studio's plan): one artist's day from
 * Brain, what has arrived for their clients from Motherboard, handoff notes to them, and a
 * note back to the desk. It never edits bookings, checks anyone in or contacts anyone. Demo data.
 *
 * State lives in the small closure store below; the view (view.tsx) is a pure function of it.
 * Nothing here talks to the network, stores anything, or reads the clock: time is deps.now().
 */
import type { Stamp } from '../../core/time.ts';
import { dayOf } from '../../core/time.ts';
import type { AppointmentRecord, BrainPort, BrainRecord, HandoffRecord, RuleRecord } from '../../seams/brain.ts';
import type { MotherboardPort } from '../../seams/motherboard.ts';
import { bareClock } from '../../ui/words.ts';
import { focusIn, mountShadow } from '../host.ts';
import type { Actions, NotePlace, State } from './model.ts';
import { arrivalHead, savedAnnouncement, visitsFor } from './model.ts';
import { FOCUS_AT, drawPage } from './view.tsx';
import tokens from '../../ui/styles/tokens.css';
import base from '../../ui/styles/base.css';
import own from './artist.css';

/** The desk's tokens and primitives, then this surface's own sheet. Order matters. */
export const ARTIST_STYLES: string = [tokens, base, own].join('\n');

export interface ArtistCalendarDeps {
  brain: BrainPort;
  motherboard: MotherboardPort;
  now: () => Stamp;
  /** Be told when Brain changes (a check-in or a note from another screen). */
  changes: (listener: (change: string) => void) => () => void;
  /** Artist names on the studio's calendar, e.g. ['Mika', 'Jun']. */
  artists: string[];
  /** Whose calendar opens first. */
  artist?: string;
  /**
   * False when no desk is mounted on this demo studio (the calendar alone in its own window), so a
   * saved note does not say the desk sees it. Default true.
   */
  shared?: boolean;
}

export interface ArtistCalendarController {
  readonly root: ShadowRoot;
  setArtist(name: string): void;
  /**
   * Follow the desk: after a check-in or NOT HERE YET at the desk for another artist's visit, show
   * that artist's day and say why in the live line ("Showing Jun’s day: Rae Okafor was checked in
   * at the desk."). For the handoff page, where this calendar sits beside the desk; an artist's own
   * calendar stays on their own day. Off until turned on.
   */
  followDesk(on: boolean): void;
  settled(): Promise<void>;
  destroy(): void;
}

const NOTE_SOURCE_LABEL = 'Artist calendar (demo)';
const NOTE_TO = 'Front desk';
const NOTE_ID = /^hnd_artist_(\d+)$/;
const NOTE_SOURCE = /^artist_note_.+_(\d+)$/;

function isAppointment(record: BrainRecord): record is AppointmentRecord {
  return record.kind === 'appointment';
}

function isHandoff(record: BrainRecord): record is HandoffRecord {
  return record.kind === 'handoff';
}

function isRule(record: BrainRecord): record is RuleRecord {
  return record.kind === 'rule';
}

/** The next free note number, past every artist note Brain already holds (by ID or by source). */
function nextNoteNumber(records: BrainRecord[]): number {
  let highest = 0;
  for (const record of records) {
    const byId = NOTE_ID.exec(record.id);
    const bySource = NOTE_SOURCE.exec(record.provenance.sourceId);
    for (const match of [byId, bySource]) {
      if (match) highest = Math.max(highest, Number(match[1]));
    }
  }
  return highest + 1;
}

function sourceKey(artist: string): string {
  return artist
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function mountArtistCalendar(host: HTMLElement, deps: ArtistCalendarDeps): ArtistCalendarController {
  const pickName = (name: string | undefined): string => (name !== undefined && deps.artists.includes(name) ? name : (deps.artists[0] ?? ''));

  const state: State = {
    ready: false,
    loadError: null,
    artists: deps.artists.slice(),
    artist: pickName(deps.artist),
    shared: deps.shared ?? true,
    now: deps.now(),
    visits: [],
    handoffs: [],
    rules: [],
    events: [],
    newEventIds: new Set(),
    expanded: new Set(),
    drafts: {},
    noteErrors: {},
    saved: {},
    saving: new Set(),
    announce: '',
  };

  /** Arrivals present when the page first loaded. Anything later is "new". */
  let known: Set<string> | null = null;
  /** See followDesk. */
  let following = false;
  let loadSeq = 0;
  let destroyed = false;
  let pendingFocus: string | null = null;

  const actions: Actions = {
    pickArtist(name) {
      setArtist(name);
    },
    toggle(visitId) {
      const next = new Set(state.expanded);
      if (next.has(visitId)) next.delete(visitId);
      else next.add(visitId);
      state.expanded = next;
      handle.invalidate();
    },
    collapse(visitId) {
      if (!state.expanded.has(visitId)) return;
      const next = new Set(state.expanded);
      next.delete(visitId);
      state.expanded = next;
      pendingFocus = FOCUS_AT.toggle(visitId);
      handle.invalidate();
    },
    reveal(visitId) {
      const next = new Set(state.expanded);
      next.add(visitId);
      state.expanded = next;
      pendingFocus = FOCUS_AT.toggle(visitId);
      handle.invalidate();
    },
    setDraft(visitId, text) {
      state.drafts = { ...state.drafts, [visitId]: text };
      if (state.noteErrors[visitId]) {
        const errors = { ...state.noteErrors };
        delete errors[visitId];
        state.noteErrors = errors;
      }
      handle.invalidate();
    },
    saveNote(visitId, place) {
      void saveNote(visitId, place);
    },
  };

  const handle = mountShadow({
    host,
    name: 'artist',
    styles: ARTIST_STYLES,
    draw: () => drawPage(state, actions),
    afterRender: () => {
      if (pendingFocus === null) return;
      const target = pendingFocus;
      pendingFocus = null;
      focusIn(handle.container, target);
    },
  });

  function announce(text: string): void {
    // The same words twice in a row would not be read again, so the repeat differs by a space.
    state.announce = state.announce === text ? `${text} ` : text;
  }

  function setArtist(name: string): void {
    // Only artists on the studio's calendar; any other name changes nothing.
    if (!deps.artists.includes(name) || name === state.artist) return;
    const next = name;
    state.artist = next;
    announce(`Showing ${next}’s day.`);
    handle.invalidate();
  }

  async function load(): Promise<void> {
    const seq = ++loadSeq;
    const now = deps.now();
    try {
      const [visits, handoffs, rules, events] = await Promise.all([
        deps.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['appointment'], day: dayOf(now) }),
        deps.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['handoff'] }),
        deps.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['rule'] }),
        deps.motherboard.listEvents({ role: 'staff' }),
      ]);
      if (destroyed || seq !== loadSeq) return;
      // Every artist's visits, so a check-in for another artist's client is seen too (followDesk).
      const before = new Map(state.visits.map((visit) => [visit.id, visit.status]));
      state.now = now;
      state.visits = visits.records.filter(isAppointment);
      for (const visit of state.visits.filter((v) => dayOf(v.startsAt) === dayOf(now))) {
        const checkedIn = before.get(visit.id) === 'expected' && visit.status === 'arrived';
        const takenBack = before.get(visit.id) === 'arrived' && visit.status === 'expected';
        if (!checkedIn && !takenBack) continue;
        const who = visit.personId ? visit.clientName : 'The walk-in';
        if (visit.withStaff === state.artist) {
          // A check-in at the desk while this page is open is read out once, and so is a check-in
          // the desk took back with NOT HERE YET.
          if (checkedIn) announce(`${who} is checked in, at ${bareClock(visit.checkedInAt ?? now)} by ${visit.checkedInBy ?? 'the front desk'}.`);
          else announce(`${who} is not checked in any more. The desk took the check-in back.`);
        } else if (following && deps.artists.includes(visit.withStaff)) {
          // Beside the desk, the calendar turns to the day of the client the desk just changed.
          state.artist = visit.withStaff;
          const lead = `Showing ${visit.withStaff}’s day: ${visit.personId ? who : 'the walk-in'}`;
          if (checkedIn) announce(`${lead} was checked in at the desk.`);
          else announce(`${lead} is not checked in any more. The desk took the check-in back.`);
        }
      }
      state.handoffs = handoffs.records.filter(isHandoff);
      state.rules = rules.records.filter(isRule);
      state.events = events.events;
      state.loadError = null;

      if (known === null) {
        known = new Set(events.events.map((event) => event.id));
      } else {
        const fresh = new Set(state.newEventIds);
        const mine = new Set(visitsFor(state).map((visit) => visit.id));
        for (const event of events.events) {
          if (known.has(event.id) || fresh.has(event.id)) continue;
          fresh.add(event.id);
          const visitId = event.linkedRecordIds.find((id) => mine.has(id));
          const visit = visitId ? state.visits.find((v) => v.id === visitId) : undefined;
          if (visit) announce(`New for the ${bareClock(visit.startsAt)} visit: ${arrivalHead(event, now)}.`);
        }
        state.newEventIds = fresh;
      }
    } catch (error) {
      if (destroyed || seq !== loadSeq) return;
      state.loadError = `Brain or Motherboard did not answer (${error instanceof Error ? error.message : String(error)}).`;
    }
    state.ready = true;
    handle.invalidate();
  }

  async function saveNote(visitId: string, place: NotePlace): Promise<void> {
    if (state.saving.has(visitId)) return;
    const visit = state.visits.find((v) => v.id === visitId);
    if (!visit) return;
    const text = (state.drafts[visitId] ?? '').trim();
    if (text.length === 0) {
      state.noteErrors = { ...state.noteErrors, [visitId]: 'The note is empty. Write what the desk should know, then save.' };
      pendingFocus = FOCUS_AT.note(place, visitId);
      announce('Not saved. The note is empty.');
      handle.invalidate();
      return;
    }

    const artist = state.artist;
    const now = deps.now();
    state.saving = new Set(state.saving).add(visitId);
    handle.invalidate();

    let failure: string | null = null;
    let savedId: string | null = null;
    try {
      const existing = await deps.brain.query({ role: 'staff', purpose: 'workspace', kinds: ['handoff'] });
      let n = nextNoteNumber(existing.records);
      // Another screen on this studio may take the same number first; then try the next one.
      for (let attempt = 0; attempt < 5 && savedId === null && failure === null; attempt++, n++) {
        const record: HandoffRecord = {
          id: `hnd_artist_${n}`,
          kind: 'handoff',
          layer: 'general',
          title: `Note from ${artist}`,
          body: text,
          links: [visit.id],
          from: artist,
          to: NOTE_TO,
          provenance: {
            sourceId: `artist_note_${sourceKey(artist)}_${n}`,
            sourceLabel: NOTE_SOURCE_LABEL,
            observedAt: now,
            checkedAt: now,
            recordedBy: artist,
            mode: 'demo',
          },
        };
        const outcome = await deps.brain.ingest(record);
        if (outcome.outcome === 'added' || outcome.outcome === 'possible-duplicate') savedId = outcome.recordId;
        else if (outcome.outcome === 'refused' && !/already names/.test(outcome.reason)) failure = `Brain did not take it: ${outcome.reason}.`;
      }
      if (savedId === null && failure === null) failure = 'Brain did not take it. Try again.';
    } catch (error) {
      failure = `Brain did not answer (${error instanceof Error ? error.message : String(error)}).`;
    }
    if (destroyed) return;

    const saving = new Set(state.saving);
    saving.delete(visitId);
    state.saving = saving;
    if (savedId !== null) {
      state.saved = { ...state.saved, [visitId]: { at: now, recordId: savedId } };
      state.drafts = { ...state.drafts, [visitId]: '' };
      const errors = { ...state.noteErrors };
      delete errors[visitId];
      state.noteErrors = errors;
      announce(savedAnnouncement(visit, state.shared));
    } else {
      state.noteErrors = { ...state.noteErrors, [visitId]: failure ?? 'Try again.' };
      announce('Not saved.');
    }
    handle.invalidate();
    await load();
  }

  const offBoard = deps.motherboard.subscribe(() => void load());
  const offChanges = deps.changes(() => void load());
  void load();

  return {
    root: handle.root,
    setArtist,
    followDesk(on) {
      following = on;
    },
    settled: handle.settled,
    destroy() {
      destroyed = true;
      offBoard();
      offChanges();
      handle.destroy();
    },
  };
}
