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
 * A later pointer press that lands this close to a control drawn at the last press, in screen
 * pixels, was aimed at that control (a finger is wider than a pointer, and Chrome moves a tap that
 * falls in a gap onto the nearest control). By the same measure, the page around the workspace
 * moving it this far or less between two presses (rootShift) is not a scroll the person aimed by:
 * the press is still judged by what was drawn there (rule (f) in relation).
 */
export const AIM_NEAR_PX = 12;

/**
 * A later pointer press with no control drawn near it, this close to the last press, was aimed at
 * the control pressed last: the second half of a double press that slid off the button.
 */
export const AIM_LAST_PX = 48;

/**
 * The second tap of a double tap can land this far from the first, in screen pixels: a finger rolls
 * or slides between taps. Inside this distance, a press counts on another visit's CHECK IN or NOT
 * HERE YET only when the finger is squarely on it (AIM_SURE_PX), not on its edge or beside it.
 * When the page around the workspace moved it between the two (rootShift), the distance counts on
 * the screen, where the finger was, as well as on the workspace, where the drawing was. A second
 * press this near the first on the screen, where the control pressed first was drawn, is still the
 * second tap of a double tap after the person scrolled the page (rule (f) in relation, pageAimed).
 */
export const AIM_DRIFT_PX = 64;

/**
 * A pointer press at least this far inside a control, in screen pixels, is squarely on it. When the
 * page around the workspace moved it between the two presses (rootShift beyond MOVED_PX), a control
 * drawn smaller than three times this is squarely pressed a third of its smaller side inside: the
 * centre of a 12 px CHECK IN in the desk frame on the handoff page is on it, its edge is not. One
 * measure for every rule that asks it (squarelyOn).
 */
export const AIM_SURE_PX = 8;

/** Where on the screen a pointer press landed (the click's clientX and clientY). */
export interface ScreenPoint {
  x: number;
  y: number;
}

/** A box on the screen, in the same coordinates as ScreenPoint. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * A control that could be pressed, as it was drawn when a press went through: its press key (the
 * same key whenever the same control is drawn, see press.tsx) and its box on the screen.
 */
export interface DrawnControl {
  key: string;
  rect: ScreenRect;
}

/** Where a CHECK IN or NOT HERE YET is drawn. */
export type PressPlace = 'today-next' | 'today-here' | 'calendar' | 'visit-page';

/** What a visit's press does. */
export type VisitAction = 'check-in' | 'not-here';

/**
 * The press key of a CHECK IN or NOT HERE YET, "calendar:check-in:apt_1230_vidal". Views put it on
 * the button as data-press-key, and the store gives the pressed control the same key.
 */
export function visitPressKey(place: PressPlace, action: VisitAction, visitId: string): string {
  return `${place}:${action}:${visitId}`;
}

/**
 * Where and how a CHECK IN or NOT HERE YET was pressed.
 *
 * A pointer press is judged by what was drawn where it landed when the last press went through:
 * after a check-in the layout can move another control under the pointer (a list grows, a row
 * goes, CHECK IN turns into NOT HERE YET), so the press is resolved to the control the person was
 * aiming at, not the one it hit. A keyboard press lands on the focused control, so it is judged by
 * where focus went, and whether the person moved it.
 *
 * place  today-next  the next visit's CHECK IN on Today: one slot, which the next visit's CHECK IN takes over
 *        today-here  NOT HERE YET in Today's "Here" list
 *        calendar    a visit's row on the Calendar: its CHECK IN and NOT HERE YET take each other's place
 *        visit-page  the visit's own page: likewise
 * by     pointer     a click or a tap (the click counts at least one press: `detail` > 0)
 *        keyboard    Enter or Space
 * point  where a pointer press landed; null for a keyboard press, or when the screen position is not known
 * drawn  every control drawn in the workspace when a pointer press landed, before the store acted
 * rootAt where the workspace's top left corner sat on the screen then (press.tsx, rootAt): when the
 *        page around the workspace moves it (the handoff page scrolled, a frame moved), everything
 *        drawn inside moved with it, so a later press is looked up that much back
 *
 * Whether the person scrolled the view between two presses is not part of the origin: the workspace
 * watches its scrolling boxes, and when one has moved since and the move was neither its own nor the
 * browser's, it says so (noteScrolled, ScrollJudge). That covers the person's own scrolling and
 * scrolling done for them (a screen reader, find in page). Their input alone (a wheel, a finger that
 * slides a little, a key, the scrollbar) is not scrolling: when nothing moved, nothing drawn moved.
 */
export interface PressOrigin {
  place: PressPlace;
  by: 'pointer' | 'keyboard';
  point?: ScreenPoint | null;
  drawn?: DrawnControl[] | null;
  rootAt?: ScreenPoint | null;
}

/** The last CHECK IN or NOT HERE YET that went through, what was on the screen then, and when the last press of its run was seen. */
interface VisitPress {
  /** When the last press of this run was seen, held or not. The gap is measured from here. */
  at: number;
  visitId: string;
  action: VisitAction;
  origin: PressOrigin | null;
  /** The pressed control's press key; null when the press came with no origin. */
  key: string | null;
  /** The view and open item it was pressed on (see whereNow). */
  where: string;
  /** After a CHECK IN, the visit whose CHECK IN keyboard focus moves to (the one that took its place in the order). */
  focusHeir: string | null;
  /** The person has moved keyboard focus since (Tab, Shift+Tab, a click): Enter now lands where they put it. */
  focusMoved: boolean;
  /** A scrolling box has moved since, by the person or for them (noteScrolled): nothing drawn then is where it was. */
  scrolled: boolean;
}

/** A control that moved less than this, in screen pixels, between two presses is where it was. */
const MOVED_PX = 2;

/** How far a box moved: the largest shift of any of its edges. */
function movedBy(a: ScreenRect, b: ScreenRect): number {
  return Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.right - b.right), Math.abs(a.bottom - b.bottom));
}

/**
 * A control drawn where it is now: in the same row (its top and bottom within MOVED_PX) and from the
 * same edge (its left or its right within MOVED_PX). It may have grown or shrunk along the row, as a
 * Calendar row's CHECK IN widens in place when its visit becomes the next one.
 */
function sameRowPlace(then: ScreenRect, now: ScreenRect): boolean {
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= MOVED_PX;
  return near(then.top, now.top) && near(then.bottom, now.bottom) && (near(then.left, now.left) || near(then.right, now.right));
}

/** How far the workspace itself moved on the screen since the last press (the page around it scrolled); 0 when either place is not known. */
function rootShift(last: VisitPress, rootAt: ScreenPoint | null | undefined): ScreenPoint {
  const then = last.origin?.rootAt;
  if (!then || !rootAt) return { x: 0, y: 0 };
  return { x: rootAt.x - then.x, y: rootAt.y - then.y };
}

/** A point on the screen now, where it was on the screen at the last press: the workspace moved by `shift` since. */
function back(point: ScreenPoint, shift: ScreenPoint): ScreenPoint {
  return { x: point.x - shift.x, y: point.y - shift.y };
}

/** A box on the screen now, where it was on the screen at the last press. */
function backRect(rect: ScreenRect, shift: ScreenPoint): ScreenRect {
  return { left: rect.left - shift.x, top: rect.top - shift.y, right: rect.right - shift.x, bottom: rect.bottom - shift.y };
}

/** How far inside a box a point is, to its nearest edge: 0 on the edge, below 0 outside. */
function insideBy(rect: ScreenRect, point: ScreenPoint): number {
  return Math.min(point.x - rect.left, rect.right - point.x, point.y - rect.top, rect.bottom - point.y);
}

/** How far a point is from a box: 0 inside it. */
function distanceTo(rect: ScreenRect, point: ScreenPoint): number {
  const dx = Math.max(rect.left - point.x, 0, point.x - rect.right);
  const dy = Math.max(rect.top - point.y, 0, point.y - rect.bottom);
  return Math.hypot(dx, dy);
}

/**
 * The finger is squarely on a control as it is drawn now (`rect`): AIM_SURE_PX inside it. Once the
 * page around the workspace has moved it since the last press (`shift` beyond MOVED_PX), the person
 * moved the control under the finger rather than the finger onto it, and a control drawn smaller
 * than three times AIM_SURE_PX (the desk frame on the handoff page) is squarely pressed a third of
 * its smaller side in. Its edge, or beside it, never is. One measure for every rule that asks it.
 */
function squarelyOn(rect: ScreenRect, point: ScreenPoint, shift: ScreenPoint): boolean {
  const side = Math.min(rect.right - rect.left, rect.bottom - rect.top);
  if (side <= 0) return false;
  const sure = Math.hypot(shift.x, shift.y) > MOVED_PX ? Math.min(AIM_SURE_PX, side / 3) : AIM_SURE_PX;
  return insideBy(rect, point) >= sure;
}

/**
 * Rule (f) of the press guard (see relation): the person scrolled the page around the workspace
 * farther than AIM_NEAR_PX between the two presses (`shift`), and this press at `point` is squarely
 * on the control it pressed, as drawn now (`rect`). They aimed at what the page shows now, not at
 * what was drawn there before. Except where the control pressed last was drawn (`onLastSpot`, rule
 * (b)) within AIM_DRIFT_PX of the last press on the screen: that is the second tap of a double tap
 * while the page moved, on the control that took the pressed one's place.
 */
function pageAimed(last: VisitPress, point: ScreenPoint, rect: ScreenRect, shift: ScreenPoint, onLastSpot: boolean): boolean {
  if (Math.hypot(shift.x, shift.y) <= AIM_NEAR_PX || !squarelyOn(rect, point, shift)) return false;
  if (!onLastSpot) return true;
  const from = last.origin?.point;
  return !!from && Math.hypot(point.x - from.x, point.y - from.y) > AIM_DRIFT_PX;
}

/**
 * The control a later pointer press at `point` was aimed at, by what was drawn when `last` went
 * through: the control drawn there; else the nearest within AIM_NEAR_PX; else, within AIM_LAST_PX
 * of the last press, the control pressed then; else nothing (null). `point` is where the press
 * landed as the screen was at the last press (see rootShift).
 */
function aimedAt(last: VisitPress, point: ScreenPoint): string | null {
  let best: DrawnControl | null = null;
  let bestDistance = Infinity;
  let bestArea = Infinity;
  for (const control of last.origin?.drawn ?? []) {
    const distance = distanceTo(control.rect, point);
    const area = (control.rect.right - control.rect.left) * (control.rect.bottom - control.rect.top);
    if (distance < bestDistance || (distance === bestDistance && area < bestArea)) {
      best = control;
      bestDistance = distance;
      bestArea = area;
    }
  }
  if (best && bestDistance <= AIM_NEAR_PX) return best.key;
  const from = last.origin?.point;
  if (from && Math.hypot(point.x - from.x, point.y - from.y) <= AIM_LAST_PX) return last.key;
  return null;
}

/**
 * For this long after the person's input that may scroll (a wheel, a key that scrolls, a press on a
 * scrollbar, a finger the browser took for panning), in ms, a box that moves moved for them, even
 * while the workspace may be moving something after a press (ScrollJudge).
 */
export const PERSON_INPUT_MS = 1000;

/** What is read of a box that scrolls (an element, in the browser). */
export interface ScrollBox {
  readonly scrollTop: number;
  readonly scrollLeft: number;
  readonly scrollHeight: number;
  readonly scrollWidth: number;
  readonly clientHeight: number;
  readonly clientWidth: number;
}

/**
 * Tells the person's scrolling from every other move of a scrolling box, and says when the person
 * scrolled (`scrolled`: the workspace points it at Store.noteScrolled).
 *
 * The person scrolled only when a box moved by 1 px or more since it was last seen, and the move was
 * neither the workspace's own nor the browser's:
 *   - the workspace's own: what a redraw, keepPlace or the focus it places move is seen as it happens
 *     and recorded without a verdict (seen, `judge` false). A move seen while the workspace, or the
 *     browser on a press, may still be moving something (workspaceMoves), or while a smooth scroll of
 *     the workspace's own runs (workspaceScrolls), is not the person's.
 *   - the browser's own: a box that got shorter than where it was scrolled to is pulled back to its
 *     new end. Scroll anchoring is off (shell.css), so the browser moves a box no other way.
 * The person's input is never scrolling by itself (personInput): a wheel at the end of a list, a
 * finger that slides a little on a button, a press on a scrollbar can move nothing, and then nothing
 * drawn has moved. It says only that for PERSON_INPUT_MS a move is theirs even inside workspaceMoves
 * (a wheel straight after a click). A smooth scroll of the workspace's own stays its own.
 */
export interface ScrollJudge {
  /** The person did something that may scroll. Nothing is marked until a box moves. */
  personInput(): void;
  /** The workspace, or the browser on a press, is about to move something. Call the returned function when that is over. */
  workspaceMoves(): () => void;
  /** The workspace starts a smooth scroll of its own, which runs at most `ms`. */
  workspaceScrolls(ms: number): void;
  /**
   * A box is where it is now. `still`: it has not moved by 1 px since it was last seen. `moved`: it
   * moved, and not by the person (or `judge` is false). `scrolled`: the person scrolled, and was said to.
   */
  seen(box: ScrollBox, judge?: boolean): 'still' | 'moved' | 'scrolled';
}

export function createScrollJudge(config: { clock: () => number; scrolled: () => void }): ScrollJudge {
  /** Where each box was when it was last seen to move; a box starts at its top left. */
  const lastSeen = new WeakMap<ScrollBox, { top: number; left: number }>();
  /** Moves of the workspace's own (or the browser's, on a press) that may still be under way. */
  let moving = 0;
  let smoothUntil = -Infinity;
  let personUntil = -Infinity;
  return {
    personInput() {
      personUntil = config.clock() + PERSON_INPUT_MS;
    },
    workspaceMoves() {
      moving += 1;
      let over = false;
      return () => {
        if (over) return;
        over = true;
        moving -= 1;
      };
    },
    workspaceScrolls(ms) {
      smoothUntil = Math.max(smoothUntil, config.clock() + ms);
    },
    seen(box, judge = true) {
      const was = lastSeen.get(box) ?? { top: 0, left: 0 };
      const now = { top: box.scrollTop, left: box.scrollLeft };
      const dy = now.top - was.top;
      const dx = now.left - was.left;
      const movedY = Math.abs(dy) >= 1;
      const movedX = Math.abs(dx) >= 1;
      if (!movedY && !movedX) return 'still';
      lastSeen.set(box, now);
      if (!judge) return 'moved';
      const at = config.clock();
      if (at < smoothUntil) return 'moved';
      if (moving > 0 && at >= personUntil) return 'moved';
      const pulledY = dy < 0 && now.top >= box.scrollHeight - box.clientHeight - 1;
      const pulledX = dx < 0 && now.left >= box.scrollWidth - box.clientWidth - 1;
      if ((movedY && !pulledY) || (movedX && !pulledX)) {
        config.scrolled();
        return 'scrolled';
      }
      return 'moved';
    },
  };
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
   * when it is the second half of that press, or when the layout moved it under the person's aim:
   * a pointer press is resolved to the control drawn where it landed at the last press, a keyboard
   * press to the control focus moved to (see PressOrigin and relation). Without an origin, any
   * press inside the gap is held.
   */
  checkIn(appointmentId: string, origin?: PressOrigin): Promise<void>;
  /** NOT HERE YET: take back a check-in made by mistake. Kept as a Brain decision; the booking app is not changed. Same guard as checkIn. */
  undoCheckIn(appointmentId: string, origin?: PressOrigin): Promise<void>;
  /**
   * A pointer press on any other control (OPEN CALENDAR, a name, a link), with that control's press
   * key: true when, inside the gap after a pointer CHECK IN or NOT HERE YET on the same view, it
   * landed where a different control was drawn at that press, and the person has not scrolled
   * since. The layout moved this control under the person's aim (OPEN CALENDAR in place of the
   * last CHECK IN), so the caller ignores it. It extends the gap. `rootAt` is where the workspace's
   * top left corner sits on the screen now (see PressOrigin). `rect` is the part of the control that
   * can be seen now: when the person scrolled the page around the workspace and pressed it squarely,
   * it goes through (rule (f), pageAimed).
   */
  strayPress(point: ScreenPoint, key: string, rootAt?: ScreenPoint | null, rect?: ScreenRect | null): boolean;
  /** The person moved keyboard focus (Tab, Shift+Tab, a click), not the workspace. Enter now lands where they put it. */
  noteFocusMoved(): void;
  /**
   * A scrolling box in the workspace moved, by the person (a wheel, a finger, a key, the scrollbar)
   * or for them (a screen reader, find in page). What was drawn at the last press is no longer where
   * it was: the next pointer press is on what they see now, and is a press of its own. Only a box
   * that moved counts, and never by the workspace's own move or the browser's (ScrollJudge).
   */
  noteScrolled(): void;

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
      await refreshOwnerMap();
    })();
  }

  /**
   * The owner's map follows each arrival, so a connection's last check and last event agree with
   * the arrivals listed under it. Owner only: the map is never asked for, or kept, for staff.
   */
  async function refreshOwnerMap(): Promise<void> {
    const role = state.role;
    if (role !== 'owner' || disposed) return;
    const map = await ports.motherboard.system(role);
    if (!disposed && state.role === role && map.ok) set({ system: map.value });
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
      await refreshOwnerMap();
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

  /** The view and the open item on screen: what a press's snapshot was drawn on. */
  function whereNow(): string {
    return `${state.view}|${state.itemId ?? ''}`;
  }

  /**
   * How a press inside the gap relates to the last one that went through:
   *   same-press  the second half of that press, on the control that took the pressed one's place
   *               (the same visit's CHECK IN or NOT HERE YET, swapped in place): held without a word
   *   held        the second half of that press on a control the layout moved there (another
   *               visit's, or the same visit's in another list), or a press aimed at one control
   *               that landed on another the layout moved under it. It may have been meant: held,
   *               shown and said, never acted on
   *   new         a press of its own: it goes through
   *
   * A pointer press is resolved to the control the person was aiming at, by what was drawn where it
   * landed when the last press went through (aimedAt), whatever the distance. Where the workspace
   * itself moved on the screen since (the page around it scrolled), the press is looked up that much
   * back (rootShift).
   *   (a) nothing was drawn there                              new when it is on the same visit as the
   *                                                            last press (a correction), or on a control
   *                                                            drawn where it is now; held when the
   *                                                            layout moved another visit's control there
   *   (b) the control pressed last: the same gesture           same-press on the same visit in the same place, else held
   *   (c) another control, and this press is on that control   new, unless that control moved and
   *                                                            the finger is not on it now (a tap
   *                                                            beside it that Chrome moved onto it): held
   *   (a), (c) on another visit's control, within AIM_DRIFT_PX  held, unless the finger is squarely on
   *       of the last press, on the workspace or on the screen it: the second tap of a double tap
   *                                                            slides onto an edge, or beside it
   *   (d) another control, and this press is on something else held
   *   (e) the view or the open item changed, or a scrolling    new
   *       box moved since, not by the workspace or the browser
   *       (noteScrolled, ScrollJudge)
   *   (f) the person scrolled the page around the workspace    new, in place of held in (a), (b) and (d):
   *       farther than AIM_NEAR_PX, and the finger is          they aimed at what the page shows now,
   *       squarely on another visit's control as drawn now     not at what was drawn there before. In (b)
   *                                                            only farther than AIM_DRIFT_PX from the last
   *                                                            press on the screen: nearer, it is the
   *                                                            second tap of a double tap while the page
   *                                                            moved, on the control that took the pressed
   *                                                            one's place
   * Squarely on a control is one measure for (a), (c) and (f) (squarelyOn): AIM_SURE_PX inside it as
   * it is drawn now. Once the page has moved the workspace at all (rootShift beyond MOVED_PX), the
   * person moved the control under the finger rather than the finger onto it, and a control drawn
   * smaller than three times AIM_SURE_PX (the desk frame on the handoff page) is squarely pressed a
   * third of its smaller side in. Its edge, or beside it, never is. Rule (f) is the same for a press
   * on any other control (strayPress, pageAimed).
   * A keyboard press lands on the focused control: once the person has moved focus it is new;
   * otherwise focus was moved for them, onto the pressed one's successor on the same visit, Today's
   * one CHECK IN slot, or the CHECK IN after a Calendar check-in, and that is the same press.
   */
  function relation(last: VisitPress, visitId: string, action: VisitAction, origin: PressOrigin | null): 'same-press' | 'held' | 'new' {
    // Without an origin there is no telling where it landed, so anything inside the gap is the same press.
    if (!origin || !last.origin) return 'same-press';
    // (e) Nothing drawn at the last press is on the screen any more.
    if (last.where !== whereNow()) return 'new';
    if (origin.by === 'keyboard') {
      if (last.focusMoved) return 'new';
      if (visitId === last.visitId) return 'same-press';
      if (origin.place === 'today-next' && last.origin.place === 'today-next') return 'same-press';
      return action === 'check-in' && visitId === last.focusHeir ? 'same-press' : 'new';
    }
    if (last.scrolled) return 'new';
    const shift = rootShift(last, origin.rootAt);
    const key = visitPressKey(origin.place, action, visitId);
    const then = last.origin.drawn?.find((control) => control.key === key);
    const now = origin.drawn?.find((control) => control.key === key);
    /** The pressed control is drawn where it was at the last press, give or take MOVED_PX. */
    const inPlace = (): boolean => !!then && !!now && movedBy(then.rect, backRect(now.rect, shift)) <= MOVED_PX;
    // When either screen position is not known, it is taken as the same gesture.
    const point = origin.point && last.origin.point ? back(origin.point, shift) : null;
    const aimed = point ? aimedAt(last, point) : last.key;
    const otherVisit = visitId !== last.visitId;
    /**
     * (a), (c) Another visit's control, pressed near where the last press landed (AIM_DRIFT_PX), on the
     * workspace or on the screen, and not squarely on it (squarelyOn): the second tap of a double tap
     * that slid onto its edge, or beside it where the browser moved the tap onto it. It may not have
     * been meant. Near on the screen as well as on the workspace: after the page moved the workspace,
     * a second tap at the same spot on the screen lands somewhere else on the workspace.
     */
    const drifted = (): boolean => {
      const from = last.origin?.point;
      if (!point || !from || !origin.point || !otherVisit) return false;
      const onWorkspace = Math.hypot(point.x - from.x, point.y - from.y);
      const onScreen = Math.hypot(origin.point.x - from.x, origin.point.y - from.y);
      if (Math.min(onWorkspace, onScreen) > AIM_DRIFT_PX) return false;
      return !now || !squarelyOn(now.rect, origin.point, shift);
    };
    /** (f) The person scrolled the page to another visit's control and pressed it squarely, as drawn now (pageAimed). */
    const scrolledTo = (): boolean => otherVisit && !!now && !!origin.point && pageAimed(last, origin.point, now.rect, shift, aimed === last.key);
    if (aimed === null) {
      // (a) Nothing was drawn there. A correction on the same visit goes through: its NOT HERE YET
      // appeared in an empty part of the screen. So does a control that was drawn where it is now.
      if (visitId === last.visitId) return 'new';
      // Nothing is known of what was drawn, or where the pressed control is now: as before, its own press.
      if (!last.origin.drawn || !origin.drawn) return 'new';
      if (then && now && sameRowPlace(then.rect, backRect(now.rect, shift)) && !drifted()) return 'new';
      // Another visit's CHECK IN or NOT HERE YET that the layout put there since, or reached by a
      // tap that slid off the last one: it may have been meant. Unless the person scrolled the page to it (f).
      return scrolledTo() ? 'new' : 'held';
    }
    if (aimed === last.key) {
      // (b) Where the pressed control was drawn: the second half of that press.
      if (visitId === last.visitId && origin.place === last.origin.place) return 'same-press';
      // (f) Unless the person scrolled the page and the finger followed what they scrolled, farther on the
      // screen than a double tap drifts: the control that took the pressed one's place, where it is now.
      return scrolledTo() ? 'new' : 'held';
    }
    // (d) Another control was drawn there, and this press is on something else, unless the person scrolled the page to it (f).
    if (aimed !== key) return scrolledTo() ? 'new' : 'held';
    // (c) Pressed where the person saw it. Unless it has moved since and the finger is not on it now:
    // then a tap beside it was moved onto it by the browser, and it was not aimed at where it is.
    if (then && now && origin.point && !inPlace() && distanceTo(now.rect, origin.point) > 0) return 'held';
    // Or it is another visit's, near the last press, and the finger is only on its edge or beside it.
    if (drifted()) return 'held';
    return 'new';
  }

  /** Is this CHECK IN or NOT HERE YET a press of its own? Records it, with what was drawn, when it is; extends the gap either way. */
  function judgeVisitPress(visitId: string, action: VisitAction, origin: PressOrigin | null): 'same-press' | 'held' | 'new' {
    const at = clock();
    const last = lastVisitPress;
    if (last !== null && at - last.at < PRESS_GAP_MS) {
      // Every press inside the gap extends it, so a key held down never gets a press through.
      last.at = at;
      const verdict = relation(last, visitId, action, origin);
      if (verdict !== 'new') return verdict;
    }
    lastVisitPress = {
      at,
      visitId,
      action,
      origin,
      key: origin ? visitPressKey(origin.place, action, visitId) : null,
      where: whereNow(),
      focusHeir: focusHeirOf(visitId, action, origin),
      focusMoved: false,
      scrolled: false,
    };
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

    strayPress(point, key, rootAt, rect) {
      const last = lastVisitPress;
      // After a keyboard press focus decides where Enter lands, so other controls are left alone.
      if (!last?.origin?.point || last.origin.by !== 'pointer') return false;
      const at = clock();
      if (at - last.at >= PRESS_GAP_MS) return false;
      if (last.where !== whereNow() || last.scrolled) return false;
      const shift = rootShift(last, rootAt);
      const aimed = aimedAt(last, back(point, shift));
      if (aimed === null || aimed === key) return false;
      // (f) The person scrolled the page to it and pressed it squarely, as it is drawn now.
      if (rect && pageAimed(last, point, rect, shift, aimed === last.key)) return false;
      last.at = at;
      return true;
    },

    noteFocusMoved() {
      if (lastVisitPress) lastVisitPress.focusMoved = true;
    },

    noteScrolled() {
      if (lastVisitPress) lastVisitPress.scrolled = true;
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
