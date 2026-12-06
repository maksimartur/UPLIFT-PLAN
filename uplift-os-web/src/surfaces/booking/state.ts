/**
 * The booking page's state and the actions the view can call. State lives in one small
 * closure store (index.tsx); the view is a pure function of it.
 */
import type { Stamp } from '../../core/time.ts';
import type { Artist, CardSummary, CustomerCard, Service, Slot, StudioInfo } from '../../seams/booking.ts';

export type SheetKind = 'more' | 'request' | 'message';
export type CardView = 'one' | 'all';

export interface SentLine {
  label: string;
  value: string;
}

export interface SentInfo {
  requestId: string;
  duplicate: boolean;
  at: Stamp;
  lines: SentLine[];
}

export interface RequestForm {
  serviceId: string | null;
  /** '' = any artist. */
  artistId: string;
  slotId: string | null;
  note: string;
  slots: Slot[] | null;
  slotsLoading: boolean;
  /** Why a time the customer had chosen is no longer chosen, shown with the open times. */
  slotHint: string | null;
  error: string | null;
  sending: boolean;
  sent: SentInfo | null;
}

export interface MessageForm {
  /**
   * The service the message is about, shown as "About: …" above it and sent with it: set when the
   * form is opened from a walk-in service's MESSAGE THE STUDIO, null from the chat button.
   */
  aboutServiceId: string | null;
  text: string;
  error: string | null;
  sending: boolean;
  sent: SentInfo | null;
}

export interface State {
  ready: boolean;
  loadError: string | null;
  cards: CustomerCard[];
  summary: CardSummary | null;
  services: Service[];
  artists: Artist[];
  studio: StudioInfo | null;
  /** The current card. */
  index: number;
  view: CardView;
  notice: string | null;
  activateError: string | null;
  activating: boolean;
  /** Polite live region text. */
  announce: string;
  sheet: SheetKind | null;
  /** True for a moment after "Request sent" or "Message sent" appears: its buttons ignore clicks. */
  sentSettling: boolean;
  moreOpen: { hours: boolean; about: boolean };
  /** Shared by both sheets so the customer types them once. */
  name: string;
  contact: string;
  request: RequestForm;
  message: MessageForm;
}

export interface Actions {
  now(): Stamp;
  hasClose: boolean;
  /** False when this window has a demo studio of its own, so nothing sent here reaches a desk. */
  shared: boolean;
  close(): void;
  go(index: number, focusDot?: boolean): void;
  step(delta: number): void;
  sideClick(index: number): void;
  setView(view: CardView): void;
  selectFromList(index: number): void;
  activate(): void;
  openSheet(kind: SheetKind, opener: string | null): void;
  /** The message form, about this service (MESSAGE THE STUDIO beside a walk-in service) or, with null, about nothing in particular. */
  openMessage(opener: string | null, aboutServiceId: string | null): void;
  closeSheet(): void;
  /** DONE on the confirmation. */
  sentDone(): void;
  toggleMore(part: 'hours' | 'about'): void;
  chooseService(id: string): void;
  chooseArtist(id: string): void;
  chooseSlot(id: string): void;
  setName(value: string): void;
  setContact(value: string): void;
  setNote(value: string): void;
  setMessageText(value: string): void;
  sendRequest(): void;
  sendMessage(): void;
  requestAgain(): void;
  messageAgain(): void;
  rootKey(event: Event): void;
  carouselKey(event: Event): void;
  sheetKey(event: Event): void;
  stageRef(el: Element | null): void;
  pointerDown(event: Event): void;
  pointerMove(event: Event): void;
  pointerUp(event: Event): void;
  pointerCancel(event: Event): void;
}
