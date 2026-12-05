/**
 * One press, one action: what CHECK IN and NOT HERE YET tell the store about a press, and the
 * line shown when the store held a press that may have been meant (see store.ts, PressOrigin).
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import type { PressOrigin } from '../../core/store.ts';
import type { AppState } from '../../core/workspace.ts';
import { TID } from '../contract.ts';

/**
 * Where and how a CHECK IN or NOT HERE YET was pressed. Enter or Space reaches a button as a click
 * with no pointer count (`detail` 0); a click or a tap counts at least one, and says where on the
 * screen it landed.
 */
export function pressOrigin(event: Event, place: PressOrigin['place']): PressOrigin {
  if (typeof MouseEvent !== 'undefined' && event instanceof MouseEvent) {
    if (event.detail === 0) return { place, by: 'keyboard', point: null };
    return { place, by: 'pointer', point: { x: event.clientX, y: event.clientY } };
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
