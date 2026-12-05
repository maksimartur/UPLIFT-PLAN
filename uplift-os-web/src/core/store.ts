/**
 * The workspace store. It owns `AppState`, talks to the three internals through their ports,
 * and is the only thing views call. Nothing in here sends anything anywhere: the outbound
 * seam is never called, and `outboundAttempts` exists so a test can prove it.
 */
import type { Stamp } from './time.ts';
import { dayOf, formatClock } from './time.ts';
import type { Actor, DataMode, Role } from './types.ts';
import type { AiTurn, AppState, FocusTarget, ItemContext, Proposal, ReviewAction, View } from './workspace.ts';
import type { AppointmentRecord, BrainPort, HandoffRecord, PersonRecord } from '../seams/brain.ts';
import type { Channel, DeliveryOutcome, IntakeEvent, MotherboardPort } from '../seams/motherboard.ts';
import type { AiPort, AiResult } from '../seams/ai.ts';
import { BRIEF_ASK, visitOfCheckInRef } from '../seams/ai.ts';
import type { OutboundPort } from '../seams/outbound.ts';
import type { ReviewBook } from './review-book.ts';
import { VIEW_LABEL } from './selectors.ts';

/**
 * What a new arrival is called when it is announced. The booking channel carries booking-app
 * events and booking page entries (requests and messages), so its word names neither the place
 * nor the kind, never says a booking was made, and matches the desk's and UPLIFT AI's word.
 */
export const ANNOUNCED: Record<Channel, string> = {
  text: 'text',
  photo: 'photo',
  mail: 'mail',
  dm: 'direct message',
  booking: 'booking event',
};

export interface Ports {
  brain: BrainPort;
  motherboard: MotherboardPort;
  ai: AiPort;
  outbound: OutboundPort;
}

export interface StoreConfig {
  ports: Ports;
  now: () => Stamp;
  role: Role;
  /** Who is signed in for each role. */
  viewers: Record<Role, Actor>;
  mode: DataMode;
  /** Proposals already waiting when the workspace opens. Ignored when `review` is given. */
  proposals?: Proposal[];
  /** A review queue shared with other screens on the same studio. */
  review?: ReviewBook;
  /** Be told when Brain changed because of another screen (a check-in, a decision). */
  changes?: (listener: (change: string) => void) => () => void;
  /**
   * A steady clock in milliseconds, used only to tell one press from the next (see PRESS_GAP_MS).
   * Defaults to `performance.now()`. Tests pass their own so they can let time pass.
   */
  clock?: () => number;
}

/**
 * Presses closer together than this are one press: a double-click, a double tap, or Enter held
 * or pressed twice. Without it, the second click of a double-click on CHECK IN lands on the
 * CHECK IN that has just taken its place, and checks in a client who has not arrived.
 *
 * It is a debounce, not a throttle: the gap is measured from the last press seen, held or not,
 * so a key held down keeps extending it and never gets a press through.
 */
export const PRESS_GAP_MS = 800;

/**
 * Two pointer presses inside the gap that land closer together than this, in screen pixels, are
 * one gesture: a double-click or a double tap, whatever control is under the pointer by the second.
 */
export const SAME_SPOT_PX = 24;

/** Where on the screen a pointer press landed (the click's clientX and clientY). */
export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * Where and how a CHECK IN or NOT HERE YET was pressed.
 *
 * A pointer press is judged by where it landed on the screen, never by which control it hit:
 * after a check-in the layout can move another visit's control under the pointer (a list grows,
 * a row goes, the page scrolls), so a second press on the same spot is the same gesture, whatever
 * it lands on. A keyboard press lands on the focused control, so it is judged by where focus went.
 *
 * place  today-next  the next visit's CHECK IN on Today: one slot, which the next visit's CHECK IN takes over
 *        today-here  NOT HERE YET in Today's "Here" list
 *        calendar    a visit's row on the Calendar: its CHECK IN and NOT HERE YET take each other's place
 *        visit-page  the visit's own page: likewise
 * by     pointer     a click or a tap (the click counts at least one press: `detail` > 0)
 *        keyboard    Enter or Space: focus has moved to the control that took the pressed one's place
 * point  where a pointer press landed; null for a keyboard press, or when the screen position is not known
 */
export interface PressOrigin {
  place: 'today-next' | 'today-here' | 'calendar' | 'visit-page';
  by: 'pointer' | 'keyboard';
  point?: ScreenPoint | null;
}

type VisitAction = 'check-in' | 'not-here';

/** The last CHECK IN or NOT HERE YET that went through, and when the last press of its run was seen. */
interface VisitPress {
  /** When the last press of this run was seen, held or not. The gap is measured from here. */
  at: number;
  visitId: string;
  action: VisitAction;
  origin: PressOrigin | null;
  /** After a CHECK IN, the visit whose CHECK IN keyboard focus moves to (the one that took its place in the order). */
  focusHeir: string | null;
}

export interface Store {
  getState(): AppState;
  subscribe(listener: () => void): () => void;
  /**
   * Be told when a view should move keyboard focus after the next render. `by` says how the press
   * that asked for it was made: focus moved after a pointer press must not scroll the page.
   */
  onFocus(listener: (target: FocusTarget, by: PressOrigin['by'] | null) => void): () => void;
  init(): Promise<void>;
  dispose(): void;

  go(view: View): void;
  openItem(id: string, inView?: View): Promise<void>;
  closeItem(): void;
  /**
   * Mark a visit as arrived. A press within PRESS_GAP_MS of the last CHECK IN or NOT HERE YET is held
   * when it is the second half of that press: a pointer press on the same spot of the screen, or a
   * keyboard press on the control focus moved to (see PressOrigin). Without an origin, any press
   * inside the gap is held.
   */
  checkIn(appointmentId: string, origin?: PressOrigin): Promise<void>;
  /** NOT HERE YET: take back a check-in made by mistake. Kept as a Brain decision; the booking app is not changed. Same guard as checkIn. */
  undoCheckIn(appointmentId: string, origin?: PressOrigin): Promise<void>;
  /**
   * A pointer press on any other control (OPEN CALENDAR, a name, a link): true when it lands on the
   * spot of the last CHECK IN or NOT HERE YET inside the gap. It is then the second half of that
   * press, on whatever the re-render put there, and the caller ignores it. It extends the gap.
   */
  landsOnLastPress(point: ScreenPoint): boolean;

  focusComposer(): void;
  setComposerText(text: string): void;
  submitComposer(): Promise<void>;
  /** Ask for a factual brief and suggested next step about the open item (or Today). */
  askForBrief(): Promise<void>;
  retryTurn(turnId: string): Promise<void>;
  editDraft(turnId: string, text: string): void;
  /**
   * Put the edited draft in Review. Nothing is sent. If the same draft (same source, same text)
   * is already waiting in Review, nothing new is queued and the turn points to that proposal.
   */
  queueDraft(turnId: string): Promise<void>;

  openProposal(id: string | null): void;
  /** A reviewer approves, returns or dismisses a queued proposal. No external effects. */
  decide(proposalId: string, action: ReviewAction, note?: string): Promise<void>;
  /** The proposer edits a returned proposal. */
  editProposal(proposalId: string, text: string): void;
  requeueProposal(proposalId: string): Promise<void>;
  /** Owner only: jump to the proposal's source event in SYSTEM. */
  inspectSource(proposalId: string): void;

  toggle(id: string, open?: boolean): void;
  setRole(role: Role): Promise<void>;
  refreshProvider(): Promise<void>;
}

export function createStore(config: StoreConfig): Store {
  const { ports } = config;
  const clock = config.clock ?? (() => performance.now());
  const listeners = new Set<() => void>();
  const focusListeners = new Set<(target: FocusTarget, by: PressOrigin['by'] | null) => void>();
  let disposed = false;
  let unsubscribeIntake: (() => void) | null = null;
  let unsubscribeShared: Array<() => void> = [];
  let turnCounter = 0;
  let proposalCounter = 0;
  /** The last CHECK IN or NOT HERE YET that went through. One guard for both, so neither undoes the other by accident. */
  let lastVisitPress: VisitPress | null = null;
  /** When UPLIFT AI was last asked about each item ('' is Today). */
  const lastAskAt = new Map<string, number>();

  let state: AppState = {
    ready: false,
    role: config.role,
    viewer: config.viewers[config.role],
    mode: config.mode,
    now: config.now(),
    view: 'today',
    itemId: null,
    item: null,
    proposalId: null,
    visits: [],
    events: [],
    unseenEventIds: [],
    notices: [],
    proposals: config.review ? config.review.all() : (config.proposals ?? []).map((p) => ({ ...p, history: p.history.slice(), evidence: p.evidence.slice() })),
    turns: [],
    composerText: '',
    provider: null,
    system: null,
    brainStats: null,
    systemFocusEventId: null,
    expanded: {},
    announcement: '',
    heldPress: null,
    dockNotice: null,
    outboundAttempts: 0,
  };

  function set(patch: Partial<AppState>): void {
    if (disposed) return;
    state = { ...state, ...patch, now: config.now(), outboundAttempts: ports.outbound.log().length };
    for (const listener of Array.from(listeners)) listener();
  }

  function requestFocus(target: FocusTarget, by: PressOrigin['by'] | null = null): void {
    for (const listener of Array.from(focusListeners)) listener(target, by);
  }

  function announce(text: string): void {
    // Re-announcing identical text is not spoken again, so alternate a trailing space.
    set({ announcement: state.announcement === text ? `${text} ` : text });
  }

  /** Keep a proposal: in the shared review book when there is one, so every screen sees it. */
  function saveProposal(proposal: Proposal): void {
    if (config.review) {
      config.review.save(proposal);
      return;
    }
    const exists = state.proposals.some((p) => p.id === proposal.id);
    set({ proposals: exists ? state.proposals.map((p) => (p.id === proposal.id ? proposal : p)) : [proposal, ...state.proposals] });
  }

  /* ---------- loading ---------- */

  async function loadVisits(): Promise<AppointmentRecord[]> {
    const result = await ports.brain.query({
      role: state.role,
      purpose: 'workspace',
      kinds: ['appointment'],
      day: dayOf(config.now()),
    });
    return result.records.filter((r): r is AppointmentRecord => r.kind === 'appointment');
  }

  async function loadOwnerData(role: Role): Promise<Pick<AppState, 'system' | 'brainStats'>> {
    if (role !== 'owner') return { system: null, brainStats: null };
    const [system, brainStats] = await Promise.all([ports.motherboard.system(role), ports.brain.stats(role)]);
    return { system: system.ok ? system.value : null, brainStats };
  }

  async function loadItem(id: string, events: IntakeEvent[]): Promise<ItemContext | null> {
    const role = state.role;
    const event = events.find((e) => e.id === id) ?? null;

    let visit: AppointmentRecord | null = null;
    let personId: string | null = null;

    if (event) {
      personId = event.from.personId;
      if (event.linkedRecordIds.length > 0) {
        const linked = await ports.brain.query({ role, purpose: 'workspace', ids: event.linkedRecordIds, kinds: ['appointment'] });
        visit = (linked.records[0] as AppointmentRecord | undefined) ?? null;
      }
    } else {
      const found = await ports.brain.query({ role, purpose: 'workspace', ids: [id], kinds: ['appointment'] });
      visit = (found.records[0] as AppointmentRecord | undefined) ?? null;
      if (!visit) return null;
      personId = visit.personId;
    }

    let person: PersonRecord | null = null;
    const duplicates: ItemContext['duplicates'] = [];
    if (personId) {
      const found = await ports.brain.query({ role, purpose: 'workspace', ids: [personId], kinds: ['person'] });
      person = (found.records[0] as PersonRecord | undefined) ?? null;
      if (person) {
        const otherIds = found.possibleDuplicates.flatMap((pair) => pair.recordIds).filter((rid) => rid !== person!.id);
        if (otherIds.length > 0) {
          const others = await ports.brain.query({ role, purpose: 'workspace', ids: otherIds, kinds: ['person'] });
          for (const record of others.records) {
            if (record.kind !== 'person') continue;
            const pair = found.possibleDuplicates.find((p) => p.recordIds.includes(record.id));
            duplicates.push({ record, reason: pair?.reason ?? 'Same name, different source.' });
          }
        }
      }
    }

    // Not linked to a client record: ask Brain who holds the same handle, so a person can decide.
    // Only shown. The arrival stays unlinked until someone links it.
    let handleMatches: PersonRecord[] = [];
    if (event && !person && event.from.handle.trim() !== '') {
      const found = await ports.brain.query({ role, purpose: 'workspace', kinds: ['person'], handle: event.from.handle });
      handleMatches = found.records.filter((r): r is PersonRecord => r.kind === 'person');
    }

    const relatedEvents = events.filter((e) => {
      if (e.id === id) return false;
      if (visit && e.linkedRecordIds.includes(visit.id)) return true;
      return personId !== null && e.from.personId === personId;
    });

    let handoffs: HandoffRecord[] = [];
    if (visit) {
      const found = await ports.brain.query({ role, purpose: 'workspace', linkedTo: visit.id, kinds: ['handoff'] });
      handoffs = found.records.filter((r): r is HandoffRecord => r.kind === 'handoff');
    }

    return { id, kind: event ? 'event' : 'visit', event, visit, person, handleMatches, relatedEvents, handoffs, duplicates };
  }

  async function refreshItem(events: IntakeEvent[] = state.events): Promise<void> {
    const id = state.itemId;
    if (!id) return;
    const item = await loadItem(id, events);
    if (state.itemId === id) set({ item });
  }

  function onDelivery(outcome: DeliveryOutcome): void {
    void (async () => {
      const { events } = await ports.motherboard.listEvents({ role: state.role });
      if (disposed) return;
      if (outcome.outcome === 'added') {
        const event = outcome.event;
        const unseen = state.itemId === event.id ? state.unseenEventIds : [...state.unseenEventIds, event.id];
        set({ events, unseenEventIds: unseen });
        announce(`New ${ANNOUNCED[event.channel]} from ${event.from.displayName} at ${formatClock(event.provenance.observedAt)}.`);
      } else {
        // Same source ID again: the row is updated, never repeated.
        set({ events });
      }
      await refreshItem(events);
    })();
  }

  /** Another screen changed Brain (a check-in, a decision): reload what this screen shows from it. */
  function onSharedChange(change: string): void {
    void (async () => {
      if (change === 'visits') {
        const visits = await loadVisits();
        if (disposed) return;
        set({ visits });
      }
      // A note or decision may belong to the item that is open.
      if (!disposed) await refreshItem();
      if (state.role === 'owner' && !disposed) set({ brainStats: await ports.brain.stats('owner') });
    })();
  }

  /* ---------- UPLIFT AI ---------- */

  function patchTurn(id: string, patch: Partial<AiTurn>): void {
    set({ turns: state.turns.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  }

  function applyResult(turnId: string, result: AiResult): void {
    // A question held while this was being answered can be sent now: the notice has done its job.
    if (state.dockNotice) set({ dockNotice: null });
    if (result.ok) {
      const suggestion = result.answer.suggestion;
      patchTurn(turnId, {
        status: 'answered',
        answer: result.answer,
        provider: result.answer.provider,
        draftText: suggestion ? suggestion.text : '',
        draftStatus: suggestion ? 'draft' : 'none',
      });
      set({ provider: result.answer.provider });
      announce(suggestion ? 'UPLIFT AI answered with sources and a draft.' : 'UPLIFT AI answered with sources.');
    } else {
      patchTurn(turnId, { status: result.reason, provider: result.provider });
      set({ provider: result.provider });
      announce(
        result.reason === 'busy'
          ? 'UPLIFT AI is busy. Your question is kept. Everything else still works.'
          : 'UPLIFT AI is not available. Your question is kept. Everything else still works.',
      );
    }
  }

  /**
   * Why a new question about the open item would be a repeat, or null when it is not: it came
   * within PRESS_GAP_MS of the last press about the same item (a double press, or a key held
   * down), or an answer about the same item is still being read. A press that is held extends the
   * gap, so a key held down never gets a second question through.
   */
  function askRepeat(): 'same-press' | 'still-thinking' | null {
    const key = state.itemId ?? '';
    const at = clock();
    const last = lastAskAt.get(key);
    let repeat: 'same-press' | 'still-thinking' | null = null;
    if (last !== undefined && at - last < PRESS_GAP_MS) repeat = 'same-press';
    else if (stillThinking()) repeat = 'still-thinking';
    if (repeat) lastAskAt.set(key, at);
    return repeat;
  }

  /** An answer about the open item (or Today) is still being read. */
  function stillThinking(): boolean {
    return state.turns.some((t) => t.aboutItemId === state.itemId && t.status === 'thinking');
  }

  /** Say why a question was held, in the dock and aloud. Cleared by the next input or the answer. */
  function sayAskHeld(text: string): void {
    set({ dockNotice: text });
    announce(text);
  }

  /** Today's visits waiting to be checked in, in start order: the Calendar's CHECK IN buttons, top to bottom. */
  function waitingInOrder(): string[] {
    return state.visits
      .filter((v) => v.status === 'expected')
      .sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0))
      .map((v) => v.id);
  }

  /**
   * After a CHECK IN on the Calendar, keyboard focus moves to the CHECK IN that took the pressed
   * one's place in the order: the one after it, else the one before it (see mount.ts).
   */
  function focusHeirOf(visitId: string, action: VisitAction, origin: PressOrigin | null): string | null {
    if (action !== 'check-in' || origin?.place !== 'calendar') return null;
    const waiting = waitingInOrder();
    const index = waiting.indexOf(visitId);
    const rest = waiting.filter((id) => id !== visitId);
    if (index < 0 || rest.length === 0) return null;
    return rest[Math.min(index, rest.length - 1)] ?? null;
  }

  /** Did two pointer presses land on the same spot? Null when either has no screen position. */
  function sameSpot(a: PressOrigin, b: PressOrigin): boolean | null {
    if (!a.point || !b.point) return null;
    return Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y) <= SAME_SPOT_PX;
  }

  /**
   * How a press inside the gap relates to the last one that went through:
   *   same-press  the second half of that press, on the control that took the pressed one's place
   *               (the same visit's CHECK IN or NOT HERE YET, swapped in place): held without a word
   *   held        the second half of that press, on a control the layout moved there (another
   *               visit's, or the same visit's in another list), which may have been meant:
   *               held, shown and said, never acted on
   *   new         a press of its own: it goes through
   */
  function relation(last: VisitPress, visitId: string, action: VisitAction, origin: PressOrigin | null): 'same-press' | 'held' | 'new' {
    // Without an origin there is no telling where it landed, so anything inside the gap is the same press.
    if (!origin || !last.origin) return 'same-press';
    if (origin.by === 'keyboard') {
      // Enter lands on the focused control: the pressed one's successor on the same visit, Today's
      // one CHECK IN slot, or the CHECK IN that focus was moved to after a Calendar check-in.
      if (visitId === last.visitId) return 'same-press';
      if (origin.place === 'today-next' && last.origin.place === 'today-next') return 'same-press';
      return action === 'check-in' && visitId === last.focusHeir ? 'same-press' : 'new';
    }
    // A pointer press is judged by where it landed. On the same spot it is the same gesture,
    // whatever the re-render put under it; when either spot is not known, it is taken as the same.
    const spot = sameSpot(origin, last.origin);
    if (spot === false) return 'new';
    return visitId === last.visitId && origin.place === last.origin.place ? 'same-press' : 'held';
  }

  /** Is this CHECK IN or NOT HERE YET a press of its own? Records it when it is; extends the gap either way. */
  function judgeVisitPress(visitId: string, action: VisitAction, origin: PressOrigin | null): 'same-press' | 'held' | 'new' {
    const at = clock();
    const last = lastVisitPress;
    if (last !== null && at - last.at < PRESS_GAP_MS) {
      // Every press inside the gap extends it, so a key held down never gets a press through.
      last.at = at;
      const verdict = relation(last, visitId, action, origin);
      if (verdict !== 'new') return verdict;
    }
    lastVisitPress = { at, visitId, action, origin, focusHeir: focusHeirOf(visitId, action, origin) };
    return 'new';
  }

  /** "Tomás Vidal", "the 4:15 PM walk-in" */
  function visitName(visitId: string): string {
    const visit = state.visits.find((v) => v.id === visitId);
    if (!visit) return 'This visit';
    return visit.personId ? visit.clientName : `the ${formatClock(visit.startsAt)} walk-in`;
  }

  /** A held press that may have been meant: say what did not happen and what to do, on screen and aloud. */
  function sayHeld(visitId: string, action: VisitAction): void {
    const name = visitName(visitId);
    const Name = name[0]!.toUpperCase() + name.slice(1);
    const text =
      action === 'check-in'
        ? `${Name} was not checked in. Presses this close together count as one. If ${name} is here, press CHECK IN again.`
        : `${Name} is still checked in. Presses this close together count as one. If ${name} is not here, press NOT HERE YET again.`;
    set({ heldPress: { visitId, text } });
    announce(text);
  }

  async function ask(text: string): Promise<void> {
    lastAskAt.set(state.itemId ?? '', clock());
    turnCounter += 1;
    const turn: AiTurn = {
      id: `turn_${turnCounter}`,
      aboutItemId: state.itemId,
      ask: text,
      askedAt: config.now(),
      askedBy: state.viewer,
      status: 'thinking',
      answer: null,
      provider: state.provider,
      draftText: '',
      draftStatus: 'none',
      proposalId: null,
      alreadyQueued: false,
    };
    set({ turns: [...state.turns, turn] });
    requestFocus('answer');
    // Not awaited by the UI: the rest of the workspace stays usable while this runs.
    const result = await ports.ai.ask({ role: state.role, aboutItemId: turn.aboutItemId, text });
    if (disposed) return;
    applyResult(turn.id, result);
  }

  function sourceLabelFor(turn: AiTurn): { sourceEventId: string | null; sourceLabel: string } {
    const event = state.events.find((e) => e.id === turn.aboutItemId) ?? null;
    if (event) {
      return { sourceEventId: event.id, sourceLabel: `${event.provenance.sourceLabel}, ${formatClock(event.provenance.observedAt)}` };
    }
    const visit = state.visits.find((v) => v.id === turn.aboutItemId) ?? null;
    if (visit) return { sourceEventId: null, sourceLabel: `${visit.provenance.sourceLabel}, visit at ${formatClock(visit.startsAt)}` };
    return { sourceEventId: null, sourceLabel: 'Asked from Today' };
  }

  /* ---------- public API ---------- */

  const store: Store = {
    getState() {
      // The counter is a tripwire: read the seam's log whenever state is read, so an attempt made
      // as the very last step of a flow shows at once instead of after some later action.
      const attempts = ports.outbound.log().length;
      if (attempts !== state.outboundAttempts) state = { ...state, outboundAttempts: attempts };
      return state;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    onFocus(listener) {
      focusListeners.add(listener);
      return () => {
        focusListeners.delete(listener);
      };
    },

    async init() {
      const role = state.role;
      const [visits, eventResult, notices, provider, owner] = await Promise.all([
        loadVisits(),
        ports.motherboard.listEvents({ role }),
        ports.motherboard.listNotices(role),
        ports.ai.state(),
        loadOwnerData(role),
      ]);
      if (disposed) return;
      unsubscribeIntake?.();
      unsubscribeIntake = ports.motherboard.subscribe(onDelivery);
      for (const off of unsubscribeShared) off();
      unsubscribeShared = [];
      if (config.review) {
        const book = config.review;
        unsubscribeShared.push(book.subscribe(() => set({ proposals: book.all() })));
      }
      if (config.changes) unsubscribeShared.push(config.changes(onSharedChange));
      set({ ready: true, visits, events: eventResult.events, notices, provider, ...owner, proposals: config.review ? config.review.all() : state.proposals });
    },

    dispose() {
      disposed = true;
      unsubscribeIntake?.();
      unsubscribeIntake = null;
      for (const off of unsubscribeShared) off();
      unsubscribeShared = [];
      listeners.clear();
      focusListeners.clear();
    },

    go(view) {
      if (view === 'system' && state.role !== 'owner') return;
      set({ view, itemId: null, item: null, proposalId: null, systemFocusEventId: view === 'system' ? state.systemFocusEventId : null, heldPress: null, dockNotice: null });
      requestFocus('view-heading');
    },

    async openItem(id, inView) {
      const view = inView ?? (state.view === 'review' || state.view === 'system' ? 'today' : state.view);
      set({ view, itemId: id, item: null, proposalId: null, unseenEventIds: state.unseenEventIds.filter((e) => e !== id), heldPress: null, dockNotice: null });
      const item = await loadItem(id, state.events);
      if (disposed || state.itemId !== id) return;
      if (!item) {
        set({ itemId: null, item: null });
        announce('That item is no longer available.');
        return;
      }
      set({ item });
      requestFocus('item-heading');
    },

    closeItem() {
      if (!state.itemId) return;
      set({ itemId: null, item: null, heldPress: null, dockNotice: null });
      requestFocus('view-heading');
    },

    async checkIn(appointmentId, origin) {
      // Mouse, tap and keyboard all come through here, so the double-press guard lives here too.
      const verdict = judgeVisitPress(appointmentId, 'check-in', origin ?? null);
      if (verdict === 'held') sayHeld(appointmentId, 'check-in');
      if (verdict !== 'new') return;
      if (state.heldPress) set({ heldPress: null });
      const updated = await ports.brain.checkIn({ appointmentId, by: state.viewer, at: config.now() });
      if (disposed || !updated) return;
      const visits = await loadVisits();
      set({ visits });
      await refreshItem();
      requestFocus('after-check-in', origin?.by ?? null);
      announce(`${updated.clientName} checked in at ${formatClock(updated.checkedInAt ?? config.now())}. The booking app was not changed.`);
    },

    async undoCheckIn(appointmentId, origin) {
      const verdict = judgeVisitPress(appointmentId, 'not-here', origin ?? null);
      if (verdict === 'held') sayHeld(appointmentId, 'not-here');
      if (verdict !== 'new') return;
      if (state.heldPress) set({ heldPress: null });
      const result = await ports.brain.undoCheckIn({
        appointmentId,
        by: state.viewer,
        at: config.now(),
        // Where it was taken back: the open visit's own page, or the view it was listed in.
        source: state.itemId === appointmentId ? 'Visit page in UPLIFT OS' : `${VIEW_LABEL[state.view]} in UPLIFT OS`,
      });
      if (disposed || !result) return;
      const visits = await loadVisits();
      set({ visits });
      await refreshItem();
      requestFocus('after-not-here', origin?.by ?? null);
      announce(`${result.visit.clientName} is not checked in any more. The change is kept as a decision. The booking app was not changed.`);
      if (state.role === 'owner' && !disposed) set({ brainStats: await ports.brain.stats('owner') });
    },

    landsOnLastPress(point) {
      const last = lastVisitPress;
      if (!last?.origin?.point) return false;
      const at = clock();
      if (at - last.at >= PRESS_GAP_MS) return false;
      if (sameSpot({ ...last.origin, point }, last.origin) !== true) return false;
      last.at = at;
      return true;
    },

    focusComposer() {
      requestFocus('composer');
    },

    setComposerText(text) {
      set({ composerText: text, dockNotice: null });
    },

    async submitComposer() {
      const text = state.composerText.trim();
      if (text.length === 0) return;
      const repeat = askRepeat();
      if (repeat) {
        // The question stays in the composer, so nothing typed is lost.
        sayAskHeld(
          repeat === 'still-thinking' || stillThinking()
            ? 'UPLIFT AI is still answering. Your question is kept in the box. Send it when the answer is in.'
            : 'Your question is kept in the box. Send it again in a moment.',
        );
        return;
      }
      set({ composerText: '', dockNotice: null });
      await ask(text);
    },

    async askForBrief() {
      const repeat = askRepeat();
      // A double press is one question: the second half is dropped without a word.
      if (repeat === 'same-press') return;
      if (repeat === 'still-thinking') {
        sayAskHeld('UPLIFT AI is still answering. The answer shows on this page when it is in.');
        return;
      }
      if (state.dockNotice) set({ dockNotice: null });
      await ask(BRIEF_ASK);
    },

    async retryTurn(turnId) {
      const turn = state.turns.find((t) => t.id === turnId);
      if (!turn || turn.status === 'thinking' || turn.status === 'answered') return;
      patchTurn(turnId, { status: 'thinking' });
      const result = await ports.ai.ask({ role: state.role, aboutItemId: turn.aboutItemId, text: turn.ask });
      if (disposed) return;
      applyResult(turnId, result);
    },

    editDraft(turnId, text) {
      const turn = state.turns.find((t) => t.id === turnId);
      if (!turn || turn.draftStatus !== 'draft') return;
      patchTurn(turnId, { draftText: text });
    },

    async queueDraft(turnId) {
      const turn = state.turns.find((t) => t.id === turnId);
      const suggestion = turn?.answer?.suggestion;
      if (!turn || !turn.answer || !suggestion || turn.draftStatus !== 'draft') return;
      const text = turn.draftText.trim();
      if (text.length === 0) {
        announce('The draft is empty. Write something before queueing it.');
        return;
      }
      const source = sourceLabelFor(turn);
      // The same draft from the same source, already waiting: point to it instead of queueing it twice.
      const waiting = state.proposals.find(
        (p) => p.status === 'queued' && p.sourceEventId === source.sourceEventId && p.sourceLabel === source.sourceLabel && p.text.trim() === text,
      );
      if (waiting) {
        set({ turns: state.turns.map((t) => (t.id === turnId ? { ...t, draftText: text, draftStatus: 'queued', proposalId: waiting.id, alreadyQueued: true } : t)) });
        announce('This draft is already in Review. Nothing new was queued. Nothing was sent.');
        return;
      }
      proposalCounter += 1;
      const proposalId = config.review ? config.review.nextId() : `prp_new_${proposalCounter}`;
      const now = config.now();
      const edited = text !== suggestion.text.trim();
      const assistant: Actor = { id: 'uplift_ai', name: `UPLIFT AI, ${turn.answer.provider.label.toLowerCase()}`, kind: 'assistant' };
      const history: Proposal['history'] = [{ at: turn.answer.createdAt, by: assistant, action: 'drafted', note: null }];
      if (edited) history.push({ at: now, by: state.viewer, action: 'edited', note: null });
      history.push({ at: now, by: state.viewer, action: 'queued', note: null });
      const proposal: Proposal = {
        id: proposalId,
        title: suggestion.title,
        kind: suggestion.kind,
        audience: suggestion.audience,
        nextStep: suggestion.nextStep,
        text,
        aiText: suggestion.text,
        edited,
        status: 'queued',
        proposedBy: state.viewer,
        draftedWith: assistant.name,
        ...source,
        evidence: turn.answer.evidence.slice(),
        missing: turn.answer.missing.slice(),
        history,
        externalEffects: 'none',
        mode: turn.answer.mode,
      };
      set({ turns: state.turns.map((t) => (t.id === turnId ? { ...t, draftText: text, draftStatus: 'queued', proposalId: proposal.id, alreadyQueued: false } : t)) });
      saveProposal(proposal);
      announce('Draft queued for review. Nothing was sent.');
    },

    openProposal(id) {
      set({ proposalId: id, view: 'review', itemId: null, item: null });
      requestFocus(id ? 'proposal-heading' : 'view-heading');
    },

    async decide(proposalId, action, note) {
      const proposal = state.proposals.find((p) => p.id === proposalId);
      if (!proposal || proposal.status !== 'queued') return;
      const now = config.now();
      const status = action === 'approve' ? 'approved' : action === 'return' ? 'returned' : 'dismissed';
      const cleanNote = note && note.trim().length > 0 ? note.trim() : null;
      const next: Proposal = {
        ...proposal,
        status,
        history: [...proposal.history, { at: now, by: state.viewer, action: status, note: cleanNote }],
      };
      saveProposal(next);
      const verb = status === 'approved' ? 'Approved' : status === 'returned' ? 'Returned' : 'Dismissed';
      announce(
        status === 'approved'
          ? 'Approved. Nothing was sent: sending is not connected in this preview.'
          : status === 'returned'
            ? `Returned to ${proposal.proposedBy.name}. Nothing was sent.`
            : 'Dismissed. Nothing was sent.',
      );
      // The outcome is kept in Brain with who, when and what it relates to.
      await ports.brain.recordDecision({
        title: `${verb}: ${proposal.title}`,
        body: `${verb} in Review by ${state.viewer.name}.${cleanNote ? ` Note: ${cleanNote}` : ''} No external effect.`,
        by: state.viewer,
        at: now,
        // A check-in is kept on its visit's record, so the decision links to the visit.
        links: Array.from(new Set([...(proposal.sourceEventId ? [proposal.sourceEventId] : []), ...proposal.evidence.map((e) => visitOfCheckInRef(e.id) ?? e.id)])),
      });
      if (state.role === 'owner' && !disposed) set({ brainStats: await ports.brain.stats('owner') });
    },

    editProposal(proposalId, text) {
      const proposal = state.proposals.find((p) => p.id === proposalId);
      if (!proposal || proposal.status !== 'returned') return;
      saveProposal({ ...proposal, text });
    },

    async requeueProposal(proposalId) {
      const proposal = state.proposals.find((p) => p.id === proposalId);
      if (!proposal || proposal.status !== 'returned') return;
      const text = proposal.text.trim();
      if (text.length === 0) {
        announce('The draft is empty. Write something before queueing it.');
        return;
      }
      const now = config.now();
      const next: Proposal = {
        ...proposal,
        text,
        edited: proposal.aiText !== null ? text !== proposal.aiText.trim() : proposal.edited,
        status: 'queued',
        history: [...proposal.history, { at: now, by: state.viewer, action: 'queued', note: null }],
      };
      saveProposal(next);
      announce('Draft queued for review again. Nothing was sent.');
    },

    inspectSource(proposalId) {
      if (state.role !== 'owner') return;
      const proposal = state.proposals.find((p) => p.id === proposalId);
      if (!proposal) return;
      const eventId = proposal.sourceEventId;
      set({
        view: 'system',
        itemId: null,
        item: null,
        proposalId: null,
        systemFocusEventId: eventId,
        expanded: eventId ? { ...state.expanded, [`event:${eventId}`]: true } : state.expanded,
      });
      requestFocus('view-heading');
    },

    toggle(id, open) {
      const next = open ?? !state.expanded[id];
      set({ expanded: { ...state.expanded, [id]: next } });
    },

    async setRole(role) {
      if (role === state.role) return;
      const leavingSystem = role !== 'owner' && state.view === 'system';
      // Clear owner-only data first so it is never on screen for staff, even for a moment.
      set({
        role,
        viewer: config.viewers[role],
        system: null,
        brainStats: null,
        systemFocusEventId: null,
        view: leavingSystem ? 'today' : state.view,
      });
      const [notices, owner] = await Promise.all([ports.motherboard.listNotices(role), loadOwnerData(role)]);
      if (disposed || state.role !== role) return;
      set({ notices, ...owner });
    },

    async refreshProvider() {
      const provider = await ports.ai.state();
      if (!disposed) set({ provider });
    },
  };

  return store;
}
