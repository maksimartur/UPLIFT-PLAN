/**
 * Mount one UPLIFT OS workspace inside any element.
 *
 * The workspace lives in a shadow root and sizes itself to its host (container queries, no
 * viewport units, nothing fixed to the window), so the same code runs full-screen and inside
 * the desktop and iPhone frames of the handoff page.
 */
import { render } from './core/vdom.ts';
import type { Role } from './core/types.ts';
import type { AppState, FocusTarget } from './core/workspace.ts';
import type { Store } from './core/store.ts';
import { PRESS_GAP_MS, createStore } from './core/store.ts';
import type { ProviderStatus } from './seams/ai.ts';
import type { DemoWorld, Scenario } from './sample/world.ts';
import { DEMO_OWNER, DEMO_STAFF, createDemoWorld } from './sample/world.ts';
import { App } from './ui/app.tsx';
import { PRESSABLE, notePointerDown, pressKeyOf, pressPoint, rootAt } from './ui/parts/press.tsx';
import { STYLES } from './ui/styles/index.ts';

export interface MountOptions {
  scenario?: Scenario;
  role?: Role;
  aiStatus?: ProviderStatus;
  /** Milliseconds the demo provider takes to answer. */
  aiDelayMs?: number;
  /** `auto` delivers the demo photo shortly after load; `manual` waits for `deliverPhoto()`. */
  arrival?: 'auto' | 'manual';
  arrivalDelayMs?: number;
  /**
   * Mount on a studio that other surfaces already share (the handoff page does this). The
   * caller owns it: arrival is then manual, and loading a scenario starts a private studio.
   */
  world?: DemoWorld;
}

/** Preview controls. A live build would not have these. */
export interface Controller {
  readonly root: ShadowRoot;
  getState(): AppState;
  store(): Store;
  scenario(): Scenario;
  setRole(role: Role): Promise<void>;
  loadScenario(scenario: Scenario): Promise<void>;
  setAiStatus(status: ProviderStatus): Promise<void>;
  getAiStatus(): ProviderStatus;
  /** Deliver the demo photo now. Calling it again delivers the same source ID again. */
  deliverPhoto(): void;
  /** The demo studio behind this desk, so a test can send through its booking page. */
  world(): DemoWorld;
  /** Resolves after pending renders have been applied. */
  settled(): Promise<void>;
  destroy(): void;
}

let sharedSheet: CSSStyleSheet | null = null;

function adoptStyles(root: ShadowRoot): void {
  try {
    if (!sharedSheet) {
      sharedSheet = new CSSStyleSheet();
      sharedSheet.replaceSync(STYLES);
    }
    root.adoptedStyleSheets = [sharedSheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = STYLES;
    root.appendChild(style);
  }
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function mountUpliftOS(host: HTMLElement, options: MountOptions = {}): Controller {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  adoptStyles(root);
  const container = document.createElement('div');
  container.className = 'uos';
  root.appendChild(container);

  // Nouns are links (`<a href="#">`) so they wrap like text. They open things inside the
  // workspace; they never navigate the page that hosts it.
  container.addEventListener('click', (event) => {
    for (const node of event.composedPath()) {
      if (node === container) break;
      if (node instanceof HTMLAnchorElement && node.getAttribute('href') === '#') {
        event.preventDefault();
        break;
      }
    }
  });

  let world: DemoWorld;
  let store: Store;
  let role: Role = options.role ?? 'staff';
  let destroyed = false;
  let scheduled = false;
  let pendingFocus: FocusTarget | null = null;
  /** How the press that asked for the pending focus move was made. */
  let pendingBy: 'pointer' | 'keyboard' | null = null;
  let arrivalTimer: ReturnType<typeof setTimeout> | null = null;
  let settleWaiters: Array<() => void> = [];

  const CHECK_IN = '[data-testid="check-in"]';
  const NOT_HERE = '[data-testid="not-here-yet"]';
  /** Where the focused CHECK IN sat among the others at the last render; -1 when focus was elsewhere. */
  let focusedCheckIn = -1;
  /** The visit whose NOT HERE YET had focus at the last render; null when focus was elsewhere. */
  let focusedNotHere: string | null = null;
  /** When a CHECK IN or NOT HERE YET was last clicked or tapped (performance.now), or -Infinity. */
  let visitPressedAt = -Infinity;
  /** Room kept below the view's last line, in px. */
  let roomBelow = 0;
  /** The view and open item drawn at the last render. */
  let renderedKey = '';
  /** True while applyFocus moves focus, so the focus tracker knows the person did not. */
  let placingFocus = false;

  // One press, one action, for every control. After a CHECK IN or NOT HERE YET the view redraws,
  // and a quick second press can land on a control the redraw moved under the pointer: OPEN CALENDAR
  // in place of Today's last CHECK IN, a name, a link. Inside the gap, a press on another control
  // is resolved by what was drawn where it landed when that CHECK IN or NOT HERE YET went through
  // (store.ts, strayPress): aimed at a different control, it is ignored; aimed at this one, or at
  // nothing, it goes through. CHECK IN and NOT HERE YET themselves go to the store, which holds the
  // press and says so where it may have been meant (store.ts, relation).
  container.addEventListener(
    'click',
    (event) => {
      if (!(event instanceof MouseEvent) || event.detail === 0) return;
      const target = event.target instanceof Element ? event.target : null;
      const control = target?.closest(PRESSABLE) ?? null;
      if (!control) return;
      if (control.matches(`${CHECK_IN}, ${NOT_HERE}`)) {
        visitPressedAt = performance.now();
        return;
      }
      if (!store.strayPress(pressPoint(container, event), pressKeyOf(control), rootAt(container))) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );

  // The person's own scrolling, and only theirs: after it, what was drawn at the last CHECK IN or NOT
  // HERE YET is somewhere else, and the next press is on what they see now (store.ts, noteScrolled).
  // Scroll positions are not compared: the browser can move a view by itself, and a double tap must
  // stay one press then. A wheel; a finger or pen dragged more than DRAG_PX; a key that scrolls,
  // outside a text field (Space only away from a control, where it would press it); the scrollbar.
  const DRAG_PX = 10;
  const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown']);
  /** Where the finger or pen that is down came down; null when none is. */
  let dragFrom: { x: number; y: number } | null = null;

  function dragged(x: number, y: number): void {
    if (dragFrom && Math.hypot(x - dragFrom.x, y - dragFrom.y) > DRAG_PX) store.noteScrolled();
  }

  /** A press on a scrolling box's own scrollbar: past its padding box, inside its border box. */
  function onScrollbar(event: PointerEvent): boolean {
    const el = event.target;
    if (!(el instanceof HTMLElement)) return false;
    const scrolls = (overflow: string): boolean => overflow === 'auto' || overflow === 'scroll';
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const x = event.clientX - box.left - el.clientLeft;
    const y = event.clientY - box.top - el.clientTop;
    return (scrolls(style.overflowY) && el.scrollHeight > el.clientHeight && x >= el.clientWidth) || (scrolls(style.overflowX) && el.scrollWidth > el.clientWidth && y >= el.clientHeight);
  }

  // Where a finger came down, before Chrome moves the tap onto the nearest control (press.tsx, pressPoint).
  container.addEventListener(
    'pointerdown',
    (event) => {
      notePointerDown(container, event);
      if (event.pointerType !== 'mouse') dragFrom = { x: event.clientX, y: event.clientY };
      if (onScrollbar(event)) store.noteScrolled();
    },
    true,
  );

  container.addEventListener('wheel', () => store.noteScrolled(), { capture: true, passive: true });
  container.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      if (touch) dragFrom = { x: touch.clientX, y: touch.clientY };
    },
    { capture: true, passive: true },
  );
  container.addEventListener(
    'touchmove',
    (event) => {
      const touch = event.touches[0];
      if (touch) dragged(touch.clientX, touch.clientY);
    },
    { capture: true, passive: true },
  );
  container.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' && event.buttons !== 0) dragged(event.clientX, event.clientY);
    },
    { capture: true, passive: true },
  );
  container.addEventListener(
    'touchend',
    (event) => {
      if (event.touches.length === 0) dragFrom = null;
    },
    { capture: true, passive: true },
  );
  container.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerType !== 'mouse') dragFrom = null;
    },
    true,
  );
  container.addEventListener(
    'keydown',
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const typing = !!target?.closest('input, textarea, select, [contenteditable]');
      if (SCROLL_KEYS.has(event.key) ? !typing : event.key === ' ' && !target?.closest(PRESSABLE)) store.noteScrolled();
    },
    true,
  );

  // Scrolling done for the person, with none of their input reaching the workspace: a screen reader
  // moving to a control off the screen, find in page, a page driven for them. The view then shows
  // something else, and their next press is on what it shows, as after their own scrolling. Two
  // kinds of scrolling are never theirs, and never let a double tap through:
  //  - the workspace's own: a redraw, keepPlace, the focus it places (ownMoves). A scroll it causes
  //    is reported in one of the next two frames. The same holds at each step of a press (pointer
  //    down, mouse down, focus, click), as the browser may scroll a control into view as it takes
  //    focus.
  //  - the browser's own: a box that got shorter than where it was scrolled to is pulled back to
  //    its new end. Scroll anchoring is off (shell.css), so the browser moves a view no other way.
  // A scroll is often reported only after the press that follows it, so when a press starts the
  // scrolling boxes are read as they are (catchUp), before the store judges it.
  /** Longest a smooth scroll of the workspace's own runs, in ms (Chrome's take at most about 700). */
  const SMOOTH_SCROLL_MS = 1000;
  /** The last scroll position seen of each box that scrolled; a box starts at the top left. */
  const scrolledTo = new WeakMap<Element, { top: number; left: number }>();
  /** The boxes that have scrolled, while they are drawn. */
  const scrollers = new Set<Element>();
  /** Moves of the workspace's own whose scrolls may not have been reported yet. */
  let ownMoves = 0;
  /** Until when (performance.now) a smooth scroll of the workspace's own may still be running. */
  let ownMovesUntil = -Infinity;

  /** The workspace, or the browser on a press, is about to move something: what scrolls in the next two frames is not the person's doing. */
  function workspaceMoves(smoothMs = 0): void {
    if (smoothMs > 0) ownMovesUntil = Math.max(ownMovesUntil, performance.now() + smoothMs);
    if (typeof requestAnimationFrame !== 'function') return;
    ownMoves += 1;
    requestAnimationFrame(() => requestAnimationFrame(() => (ownMoves -= 1)));
  }

  /**
   * A box is where it is now. When it scrolled since it was last seen and `judge` is set, and
   * neither the workspace nor the browser did it, the person's view moved (store.noteScrolled).
   */
  function scrolledBox(box: Element, judge = true): void {
    const was = scrolledTo.get(box) ?? { top: 0, left: 0 };
    const now = { top: box.scrollTop, left: box.scrollLeft };
    const dy = now.top - was.top;
    const dx = now.left - was.left;
    const movedY = Math.abs(dy) >= 1;
    const movedX = Math.abs(dx) >= 1;
    if (!movedY && !movedX) return;
    scrolledTo.set(box, now);
    scrollers.add(box);
    if (!judge || ownMoves > 0 || performance.now() < ownMovesUntil) return;
    const pulledY = dy < 0 && now.top >= box.scrollHeight - box.clientHeight - 1;
    const pulledX = dx < 0 && now.left >= box.scrollWidth - box.clientWidth - 1;
    if ((movedY && !pulledY) || (movedX && !pulledX)) store.noteScrolled();
  }

  /** Read every scrolling box as it is now: the view, the boxes around `from`, and any that scrolled before (see scrolledBox). */
  function catchUp(from: EventTarget | null, judge = true): void {
    const boxes = new Set<Element>(scrollers);
    for (let el = from instanceof Element ? from : null; el && el !== container; el = el.parentElement) boxes.add(el);
    const view = viewElement();
    if (view) boxes.add(view);
    for (const box of boxes) {
      if (box.isConnected) scrolledBox(box, judge);
      else scrollers.delete(box);
    }
  }

  container.addEventListener(
    'pointerdown',
    (event) => {
      catchUp(event.target);
      workspaceMoves();
    },
    true,
  );
  for (const type of ['mousedown', 'focusin', 'click'] as const) container.addEventListener(type, () => workspaceMoves(), true);
  container.addEventListener('scroll', (event) => event.target instanceof Element && scrolledBox(event.target), { capture: true, passive: true });

  // Enter lands on the focused control. When the person moves focus themselves (Tab, Shift+Tab, a
  // click) after a CHECK IN or NOT HERE YET, the next Enter is a press of its own; focus the
  // workspace moved for them (applyFocus) is not theirs.
  container.addEventListener('focusin', () => {
    if (!placingFocus) store.noteFocusMoved();
  });

  // A tapped CHECK IN or NOT HERE YET redraws the view, and nothing may move under the finger before
  // a second tap. The view can get shorter (a row leaves the Here list): scrolled to its end, the
  // browser would pull everything down to fill the gap. Or a redraw can move it some other way.
  // Inside the gap after the press the view keeps the place it had, with room left below the last
  // line when it is needed; the room goes as the person scrolls back up, and when the view or the
  // open item changes.

  function setRoom(px: number): void {
    roomBelow = Math.max(0, Math.ceil(px));
    if (roomBelow > 0) container.style.setProperty('--room-below', `${roomBelow}px`);
    else container.style.removeProperty('--room-below');
  }

  function viewElement(): HTMLElement | null {
    return container.querySelector<HTMLElement>('main.view');
  }

  /** The view and the open item: the view keeps its place only while these stay the same. */
  function placeKey(): string {
    const s = store.getState();
    return `${s.view}|${s.itemId ?? ''}`;
  }

  function keepPlace(before: { top: number; key: string } | null): void {
    const view = viewElement();
    if (!view || !before) return;
    if (before.key !== renderedKey) {
      setRoom(0);
      return;
    }
    if (performance.now() - visitPressedAt >= PRESS_GAP_MS) return;
    if (Math.abs(view.scrollTop - before.top) < 0.5) return;
    // The redraw moved the view. Put it back; when the old place is out of reach (the view got
    // shorter under a view scrolled to its end), first add the room it needs below the last line.
    const reach = view.scrollHeight - view.clientHeight;
    if (before.top > reach + 0.5) setRoom(roomBelow + (before.top - reach));
    view.scrollTop = before.top;
  }

  container.addEventListener(
    'scroll',
    (event) => {
      if (roomBelow === 0) return;
      const view = event.target instanceof HTMLElement && event.target.matches('main.view') ? event.target : null;
      if (!view) return;
      const needed = view.scrollTop + view.clientHeight - (view.scrollHeight - roomBelow);
      if (needed < roomBelow - 0.5) setRoom(needed);
    },
    true,
  );

  function noteFocusedCheckIn(): void {
    const active = root.activeElement;
    if (!(active instanceof HTMLElement) || !active.isConnected) return; // focus already lost: keep the last place
    focusedCheckIn = active.matches(CHECK_IN) ? Array.from(container.querySelectorAll<HTMLElement>(CHECK_IN)).indexOf(active) : -1;
    focusedNotHere = active.matches(NOT_HERE) ? active.getAttribute('data-visit-id') : null;
  }

  function headingFocus(): HTMLElement | null {
    return container.querySelector<HTMLElement>('[data-focus="item-heading"]') ?? container.querySelector<HTMLElement>('[data-focus="view-heading"]');
  }

  /** Move focus for the person: the focus tracker does not count it as theirs. */
  function placeFocus(el: HTMLElement | null, options: FocusOptions): void {
    if (!el) return;
    placingFocus = true;
    try {
      el.focus(options);
    } finally {
      placingFocus = false;
    }
  }

  function applyFocus(target: FocusTarget, by: 'pointer' | 'keyboard' | null): void {
    // After a click or a tap the page must not move: a second tap would land on whatever scrolled
    // under the finger. Keyboard focus still goes to the next control, and scrolls it into view.
    const preventScroll = by === 'pointer';
    if (target === 'after-check-in') {
      // Only step in when the pressed button is gone and keyboard focus went with it.
      const active = root.activeElement;
      const pressed = focusedCheckIn;
      focusedCheckIn = -1;
      if ((active instanceof HTMLElement && active.isConnected) || pressed === -1) return;
      const left = Array.from(container.querySelectorAll<HTMLElement>(CHECK_IN));
      const next = left[Math.min(pressed, left.length - 1)] ?? null;
      placeFocus(next ?? headingFocus(), { preventScroll });
      return;
    }
    if (target === 'after-not-here') {
      // The pressed NOT HERE YET is gone. The visit's own CHECK IN is where it was, when the view
      // shows one; a second press of Enter there is held back by the store's double-press guard.
      const active = root.activeElement;
      const visitId = focusedNotHere;
      focusedNotHere = null;
      if ((active instanceof HTMLElement && active.isConnected) || visitId === null) return;
      const own = Array.from(container.querySelectorAll<HTMLElement>(CHECK_IN)).find((el) => el.getAttribute('data-visit-id') === visitId) ?? null;
      placeFocus(own ?? headingFocus(), { preventScroll });
      return;
    }
    const all = container.querySelectorAll<HTMLElement>(`[data-focus="${target}"]`);
    const el = all.length > 0 ? all[all.length - 1]! : null;
    if (!el) return;
    if (target === 'answer') {
      // Reveal the newest answer without taking focus away from the composer.
      workspaceMoves(prefersReducedMotion() ? 0 : SMOOTH_SCROLL_MS);
      el.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      return;
    }
    placeFocus(el, { preventScroll: false });
  }

  function flush(): void {
    scheduled = false;
    if (destroyed) return;
    // Whatever scrolled since the last redraw was not this one; whatever this one scrolls is its own.
    catchUp(null);
    workspaceMoves();
    noteFocusedCheckIn();
    const view = viewElement();
    const before = view ? { top: view.scrollTop, key: renderedKey } : null;
    render(App({ state: store.getState(), store }), container);
    renderedKey = placeKey();
    keepPlace(before);
    if (pendingFocus) {
      const target = pendingFocus;
      const by = pendingBy;
      pendingFocus = null;
      pendingBy = null;
      applyFocus(target, by);
    }
    catchUp(null, false);
    const waiters = settleWaiters;
    settleWaiters = [];
    for (const done of waiters) done();
  }

  function schedule(): void {
    if (scheduled || destroyed) return;
    scheduled = true;
    queueMicrotask(flush);
  }

  function clearArrival(): void {
    if (arrivalTimer !== null) clearTimeout(arrivalTimer);
    arrivalTimer = null;
  }

  let shared: DemoWorld | null = options.world ?? null;

  async function start(scenario: Scenario, aiStatus: ProviderStatus): Promise<void> {
    clearArrival();
    if (store) store.dispose();
    setRoom(0);
    world = shared ?? createDemoWorld({ scenario, aiStatus, aiDelayMs: options.aiDelayMs });
    const current = world;
    store = createStore({
      ports: world.ports,
      now: world.now,
      role,
      viewers: { staff: DEMO_STAFF, owner: DEMO_OWNER },
      mode: 'demo',
      review: world.review,
      changes: (listener) => current.onChange(listener),
    });
    store.subscribe(schedule);
    store.onFocus((target, by) => {
      pendingFocus = target;
      pendingBy = by;
      schedule();
    });
    schedule();
    await store.init();
    if (destroyed) return;
    if (!shared && (options.arrival ?? 'auto') === 'auto') {
      arrivalTimer = setTimeout(() => {
        arrivalTimer = null;
        if (!destroyed && world === current) current.deliverPhoto();
      }, options.arrivalDelayMs ?? 2600);
    }
  }

  // Escape closes the open item, unless the person is in the middle of typing something.
  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const active = root.activeElement as HTMLElement | null;
    const typing = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement;
    if (typing) {
      active.blur();
      const back = container.querySelector<HTMLElement>('[data-testid="cloud"]');
      if (active.getAttribute('data-focus') === 'composer' && back) back.focus();
      return;
    }
    if (store.getState().itemId) store.closeItem();
  }
  container.addEventListener('keydown', onKeyDown);

  void start(options.world?.scenario ?? options.scenario ?? 'default', options.aiStatus ?? 'ready');

  return {
    root,
    getState: () => store.getState(),
    store: () => store,
    scenario: () => world.scenario,
    async setRole(next) {
      role = next;
      await store.setRole(next);
    },
    async loadScenario(scenario) {
      shared = null;
      await start(scenario, world.getAiStatus());
    },
    async setAiStatus(status) {
      world.setAiStatus(status);
      await store.refreshProvider();
    },
    getAiStatus: () => world.getAiStatus(),
    deliverPhoto() {
      clearArrival();
      world.deliverPhoto();
    },
    world: () => world,
    settled() {
      return new Promise<void>((resolve) => {
        // Two macrotask turns let async store actions and their renders finish.
        setTimeout(() => {
          if (!scheduled) resolve();
          else settleWaiters.push(resolve);
        }, 0);
      });
    },
    destroy() {
      destroyed = true;
      clearArrival();
      store.dispose();
      container.removeEventListener('keydown', onKeyDown);
      render(null, container);
      container.remove();
    },
  };
}
