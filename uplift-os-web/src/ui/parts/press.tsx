/**
 * One press, one action: what CHECK IN and NOT HERE YET tell the store about a press, what was
 * drawn on the screen when it landed, and the line shown when the store held a press that may have
 * been meant (see store.ts, PressOrigin and relation).
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import type { DrawnControl, PressOrigin, ScreenPoint, ScreenRect } from '../../core/store.ts';
import type { AppState } from '../../core/workspace.ts';
import { TID } from '../contract.ts';

/** Everything in the workspace a person can press. */
export const PRESSABLE = 'button, a[href], input, select, textarea, summary, [role="button"]';

/** The record a control acts on, when it says. */
const RECORD_ATTRS = ['data-visit-id', 'data-event-id', 'data-proposal-id', 'data-turn-id'];

/**
 * A control's press key: the same whenever the same control is drawn, wherever the layout puts it.
 * CHECK IN and NOT HERE YET carry theirs (data-press-key, place:action:visitId). Any other control
 * is known by its data-testid, with the record it acts on when several share the hook; else by its
 * tag and its text (or its label when it has no text).
 */
export function pressKeyOf(el: Element): string {
  const own = el.getAttribute('data-press-key');
  if (own) return own;
  const testid = el.getAttribute('data-testid');
  if (testid) {
    const record = RECORD_ATTRS.map((name) => el.getAttribute(name)).find((value) => value);
    return record ? `${testid}:${record}` : testid;
  }
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim() || (el.getAttribute('aria-label') ?? '').trim();
  return `${el.tagName.toLowerCase()}:${text}`;
}

function intersect(a: ScreenRect, b: ScreenRect): ScreenRect {
  return { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
}

function boxOf(el: Element): ScreenRect {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

/**
 * The area each box's descendants can be seen in, inside `root`: the window, cut by every scrolling
 * or clipping box on the way down. Remembered for one reading of the screen.
 */
function clipper(root: Element, win: Window): (el: Element | null) => ScreenRect {
  const screen: ScreenRect = { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
  const clips = new Map<Element, ScreenRect>();
  const clipOf = (el: Element | null): ScreenRect => {
    if (!el) return screen;
    const known = clips.get(el);
    if (known) return known;
    const outer = el === root ? screen : clipOf(el.parentElement);
    const style = win.getComputedStyle(el);
    const clipped = style.overflowX !== 'visible' || style.overflowY !== 'visible' ? intersect(outer, boxOf(el)) : outer;
    clips.set(el, clipped);
    return clipped;
  };
  return clipOf;
}

/**
 * Every control a person could press in `root` right now, with its press key and the part of it
 * that can be seen: clipped by the window and by every scrolling or clipping box it sits in, so a
 * control scrolled out of the view is not taken for one under the pointer.
 */
export function drawnControls(root: Element): DrawnControl[] {
  const win = root.ownerDocument.defaultView;
  if (!win) return [];
  const clipOf = clipper(root, win);
  const drawn: DrawnControl[] = [];
  for (const el of Array.from(root.querySelectorAll(PRESSABLE))) {
    if (el.getClientRects().length === 0) continue;
    if (win.getComputedStyle(el).visibility !== 'visible') continue;
    const rect = intersect(boxOf(el), clipOf(el.parentElement));
    if (rect.right - rect.left < 1 || rect.bottom - rect.top < 1) continue;
    drawn.push({ key: pressKeyOf(el), rect });
  }
  return drawn;
}

/**
 * The part of one control in `root` that can be seen now, clipped as drawnControls clips it; null
 * when none of it can. The store asks whether a press is squarely on it (store.ts, strayPress).
 */
export function seenRect(root: Element, el: Element): ScreenRect | null {
  const win = root.ownerDocument.defaultView;
  if (!win || el.getClientRects().length === 0) return null;
  const rect = intersect(boxOf(el), clipper(root, win)(el.parentElement));
  return rect.right - rect.left < 1 || rect.bottom - rect.top < 1 ? null : rect;
}

/**
 * Where the workspace's top left corner sits on the screen. It moves when the page around the
 * workspace moves it (the handoff page scrolled, a frame moved), and everything drawn inside moves
 * with it; the store looks a later press up that much back (store.ts, rootShift). Scrolling inside
 * the workspace does not move it: the workspace tells the person's scrolling from its own and the
 * browser's (mount.ts), and the browser never anchors a view there (overflow-anchor: none, shell.css).
 */
export function rootAt(root: Element): ScreenPoint {
  const r = root.getBoundingClientRect();
  return { x: r.left, y: r.top };
}

/** The workspace a control is drawn in. */
function workspaceOf(event: Event): Element | null {
  const target = event.currentTarget ?? event.target;
  if (!target || typeof (target as Element).closest !== 'function') return null;
  return (target as Element).closest('.uos');
}

/** Where the last finger or pen came down in each workspace, as the touch reported it. */
const touchDowns = new WeakMap<Element, { x: number; y: number; at: number }>();

/** A pointer came down in the workspace (mount.ts listens). Only a finger's or a pen's spot is kept. */
export function notePointerDown(root: Element, event: PointerEvent): void {
  if (event.pointerType === 'mouse') touchDowns.delete(root);
  else touchDowns.set(root, { x: event.clientX, y: event.clientY, at: event.timeStamp });
}

/**
 * Where the person pressed. For a mouse, where the click landed. For a tap, where the finger came
 * down: Chrome moves a tap that falls beside a control onto it, and reports the click there, so the
 * click's own position can be on a control the finger was never on.
 */
export function pressPoint(root: Element | null, event: MouseEvent): ScreenPoint {
  const down = root ? touchDowns.get(root) : undefined;
  if (down && event.timeStamp - down.at < 1000 && Math.hypot(down.x - event.clientX, down.y - event.clientY) <= 64) return { x: down.x, y: down.y };
  return { x: event.clientX, y: event.clientY };
}

/**
 * Where and how a CHECK IN or NOT HERE YET was pressed. Enter or Space reaches a button as a click
 * with no pointer count (`detail` 0); a click or a tap counts at least one, says where on the
 * screen it was pressed, and takes note of every control drawn at that moment. It runs in the click
 * handler, before the store acts and before anything is drawn again.
 */
export function pressOrigin(event: Event, place: PressOrigin['place']): PressOrigin {
  if (typeof MouseEvent !== 'undefined' && event instanceof MouseEvent) {
    if (event.detail === 0) return { place, by: 'keyboard', point: null };
    const root = workspaceOf(event);
    return { place, by: 'pointer', point: pressPoint(root, event), drawn: root ? drawnControls(root) : null, rootAt: root ? rootAt(root) : null };
  }
  return { place, by: 'pointer', point: null };
}

/** A field that takes typed text, where a held key is meant to repeat. */
function isTextField(target: EventTarget | null): boolean {
  const tag = (target as { tagName?: unknown } | null)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

/**
 * A key held down repeats its keydown, and each repeat of Enter would press the focused button or
 * send the form again. Only the first press counts. In a text field only Enter is held back:
 * a held Space types spaces there, as anywhere else.
 */
export function ignoreHeldKey(event: KeyboardEvent): void {
  if (!event.repeat) return;
  if (event.key === 'Enter' || (event.key === ' ' && !isTextField(event.target))) event.preventDefault();
}

/** "Tomás Vidal is still checked in. Presses this close together count as one. …", beside that visit's control. */
export function HeldPress({ state, visitId }: { state: AppState; visitId: string }): Child {
  const held = state.heldPress;
  if (!held || held.visitId !== visitId) return null;
  return (
    <p class="held-press" key="held" data-testid={TID.heldPress} data-visit-id={visitId}>
      {held.text}
    </p>
  );
}
