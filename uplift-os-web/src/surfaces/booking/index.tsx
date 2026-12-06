/**
 * The booking page — the customer's side of UPLIFT: their prepaid UPLIFT cards and a way to
 * request a visit or message the studio. A separate app from the staff workspace; what it
 * sends arrives at the desk as a booking event. Demo only: no payment, no booking is made.
 *
 * State lives in the small closure store below; the view (view.tsx) is a pure function of it.
 * Nothing here talks to the network, stores anything, or reads the clock: time is deps.now().
 */
import type { Stamp } from '../../core/time.ts';
import type { AcceptedRequest, BookingPort, MessageResult, TakenMessage, VisitRequestResult } from '../../seams/booking.ts';
import { WALK_IN_LINE } from '../../seams/booking.ts';
import { focusIn, mountShadow } from '../host.ts';
import { cardAnnouncement, formatLength, slotWhen } from './format.ts';
import type { Actions, CardView, SentLine, SheetKind, State } from './state.ts';
import { drawPage } from './view.tsx';
import styles from './booking.css';

export interface BookingPageDeps {
  booking: BookingPort;
  now: () => Stamp;
  /** Called by the X when the page sits inside something that can close it. */
  onClose?: () => void;
  /** Open the visit request with this service already chosen (from the website's BOOK). */
  service?: string;
  /** Open the message form as the page opens (from the website's MESSAGE THE STUDIO). */
  message?: boolean;
  /**
   * With `message`: the service the message is about (the website's MESSAGE THE STUDIO beside the
   * walk-in healed piercing check). Used only when it is on the page's service list.
   */
  messageAbout?: string;
  /**
   * True (the default) when the desk is on the same demo studio, as on the handoff page. False
   * when this window has a studio of its own, so what is sent here reaches no desk.
   */
  shared?: boolean;
}

export interface BookingPageController {
  readonly root: ShadowRoot;
  /** Open the visit request, with a service already chosen when one is given. */
  openRequest(serviceId?: string): void;
  /**
   * Open the message form (the website's MESSAGE THE STUDIO beside a walk-in service), about that
   * service when one on the page's list is given, else about nothing in particular.
   */
  openMessage(serviceId?: string): void;
  /**
   * Show the cards (the website's "See your cards"): close any open sheet, as its close button
   * would, and drop a request still waiting to open. Focus stays with the control that asked.
   */
  showCards(): void;
  settled(): Promise<void>;
  destroy(): void;
}

/** Pixels a drag must travel before it counts as a swipe to the next card. */
const SWIPE_MIN = 44;
/** Pixels of sideways movement before a press becomes a drag. */
const DRAG_START = 8;
/**
 * After "Request sent" or "Message sent" appears, its buttons ignore clicks this long. The
 * confirmation takes the place of the send button, so the second click of a double-click would
 * otherwise land on it before the customer has seen it.
 */
const SENT_SETTLE_MS = 500;

interface Drag {
  id: number;
  x0: number;
  y0: number;
  dx: number;
  active: boolean;
}

function initialState(): State {
  return {
    ready: false,
    loadError: null,
    cards: [],
    summary: null,
    services: [],
    artists: [],
    studio: null,
    index: 0,
    view: 'one',
    notice: null,
    activateError: null,
    activating: false,
    announce: '',
    sheet: null,
    sentSettling: false,
    moreOpen: { hours: false, about: false },
    name: '',
    contact: '',
    request: {
      serviceId: null,
      artistId: '',
      slotId: null,
      note: '',
      slots: null,
      slotsLoading: false,
      slotHint: null,
      error: null,
      sending: false,
      sent: null,
    },
    message: freshMessage(),
  };
}

/** An empty message form, about nothing in particular until it is opened from a service. */
function freshMessage(): State['message'] {
  return { aboutServiceId: null, text: '', error: null, sending: false, sent: null };
}

export function mountBookingPage(host: HTMLElement, deps: BookingPageDeps): BookingPageController {
  const state = initialState();
  let destroyed = false;
  let pendingFocus: string | null = null;
  /** data-focus key of the control that opened the current sheet. */
  let opener: string | null = null;
  let slotsToken = 0;
  let stageEl: HTMLElement | null = null;
  let drag: Drag | null = null;
  let justDragged = false;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;

  function focusLater(target: string): void {
    pendingFocus = target;
  }

  /** The next frame's live-region text, when the same words have to be said again. */
  let announceFrame = 0;

  /**
   * Put these words in the polite live region so they are read now. The same words already there
   * are no change a screen reader hears, so they are cleared first and said again on the next frame.
   */
  function announceAfresh(text: string): void {
    if (announceFrame) cancelAnimationFrame(announceFrame);
    announceFrame = 0;
    if (text === '' || state.announce !== text) {
      state.announce = text;
      return;
    }
    state.announce = '';
    handle.invalidate();
    announceFrame = requestAnimationFrame(() => {
      announceFrame = 0;
      if (destroyed) return;
      state.announce = text;
      handle.invalidate();
    });
  }

  /* ---------- cards ---------- */

  function announceCurrent(): void {
    const card = state.cards[state.index];
    if (announceFrame) cancelAnimationFrame(announceFrame);
    announceFrame = 0;
    state.announce = card ? cardAnnouncement(card, state.index, state.cards.length) : '';
  }

  function go(index: number, focusDot = false): void {
    const last = state.cards.length - 1;
    if (last < 0) return;
    const next = Math.max(0, Math.min(last, index));
    if (focusDot) focusLater('dot-current');
    if (next === state.index) {
      handle.invalidate();
      return;
    }
    state.index = next;
    state.notice = null;
    state.activateError = null;
    announceCurrent();
    handle.invalidate();
  }

  async function reloadCards(): Promise<void> {
    const [cards, summary] = await Promise.all([deps.booking.cards(), deps.booking.summary()]);
    if (destroyed) return;
    const currentId = state.cards[state.index]?.id;
    state.cards = cards;
    state.summary = summary;
    const found = cards.findIndex((c) => c.id === currentId);
    state.index = found >= 0 ? found : Math.max(0, Math.min(cards.length - 1, state.index));
    handle.invalidate();
  }

  async function activate(): Promise<void> {
    const card = state.cards[state.index];
    if (!card || card.state === 'active' || state.activating) return;
    state.activating = true;
    state.activateError = null;
    handle.invalidate();
    const result = await deps.booking.activateCard(card.id);
    if (destroyed) return;
    state.activating = false;
    if (!result.ok) {
      state.notice = null;
      state.activateError = result.reason;
    } else {
      state.cards = state.cards.map((c) => (c.id === result.card.id ? result.card : c));
      state.summary = result.summary;
      state.notice = `${result.card.label} card active on this page. Demo: no payment was taken and no card was activated anywhere else.`;
    }
    focusLater('notice');
    handle.invalidate();
  }

  /* ---------- sheets ---------- */

  function openSheet(kind: SheetKind, from: string | null): void {
    // Opening one sheet from another keeps the first opener, so focus goes back there.
    if (from !== null || state.sheet === null) opener = from;
    state.sheet = kind;
    if (kind === 'more') state.moreOpen = { hours: false, about: false };
    focusLater('sheet-title');
    handle.invalidate();
  }

  /**
   * The message form, about this service when it is on the page's list, else about nothing in
   * particular. Already open, it stays open with what was typed and only its subject changes.
   */
  function openMessageSheet(from: string | null, aboutServiceId: string | null): void {
    state.message.aboutServiceId = aboutServiceId !== null && state.services.some((s) => s.id === aboutServiceId) ? aboutServiceId : null;
    if (state.sheet !== 'message') openSheet('message', from);
    else handle.invalidate();
  }

  /** `refocus` false when the close was asked from outside this page: focus stays where it is. */
  function closeSheet(refocus = true): void {
    if (!state.sheet) return;
    const wasRequest = state.sheet === 'request';
    const wasMessage = state.sheet === 'message';
    state.sheet = null;
    // A finished request or message starts fresh next time; typed details are kept.
    if (wasRequest && state.request.sent) resetRequest();
    if (wasMessage && state.message.sent) state.message = freshMessage();
    if (wasRequest) state.request.error = null;
    if (wasMessage) state.message.error = null;
    if (refocus) focusLater(opener ?? 'opener-new');
    opener = null;
    handle.invalidate();
  }

  function resetRequest(): void {
    slotsToken++;
    state.request = {
      serviceId: null,
      artistId: '',
      slotId: null,
      note: '',
      slots: null,
      slotsLoading: false,
      slotHint: null,
      error: null,
      sending: false,
      sent: null,
    };
  }

  /** The confirmation just appeared: its buttons wait a moment before they take a click. */
  function settleSent(): void {
    state.sentSettling = true;
    if (settleTimer !== null) clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      settleTimer = null;
      state.sentSettling = false;
      handle.invalidate();
    }, SENT_SETTLE_MS);
  }

  /* ---------- request a visit ---------- */

  /** Reload the open times. Resolves true when a chosen time was cleared because it is no longer offered. */
  async function loadSlots(): Promise<boolean> {
    const r = state.request;
    const token = ++slotsToken;
    if (!r.serviceId) {
      r.slots = null;
      r.slotsLoading = false;
      handle.invalidate();
      return false;
    }
    r.slotsLoading = true;
    handle.invalidate();
    const slots = await deps.booking.openSlots({ serviceId: r.serviceId, artistId: r.artistId || null });
    if (destroyed || token !== slotsToken) return false;
    const fresh = state.request;
    fresh.slots = slots;
    fresh.slotsLoading = false;
    const gone = fresh.slotId !== null && !slots.some((s) => s.id === fresh.slotId);
    if (gone) fresh.slotId = null;
    handle.invalidate();
    return gone;
  }

  /** The confirmation, from the request as the studio took it: the desk has the same time and artist. */
  function requestLines(taken: AcceptedRequest): SentLine[] {
    const service = state.services.find((s) => s.id === taken.serviceId);
    const artistName = (id: string) => state.artists.find((a) => a.id === id)?.name ?? '';
    const slot = taken.slot;
    const lines: SentLine[] = [];
    if (service) lines.push({ label: 'What for', value: `${service.name}, ${formatLength(service.durationMin)}, ${service.price}` });
    const who = taken.artistId ? artistName(taken.artistId) : slot ? `Any artist (that time is with ${artistName(slot.artistId)})` : 'Any artist';
    lines.push({ label: 'Who', value: who });
    lines.push({ label: 'When', value: slot ? slotWhen(slot.startsAt, deps.now()) : 'Any time that suits the studio' });
    lines.push({ label: 'Name', value: taken.name });
    lines.push({ label: 'Phone or email', value: taken.contact });
    if (taken.note) lines.push({ label: 'Note', value: taken.note });
    return lines;
  }

  async function sendRequest(): Promise<void> {
    const r = state.request;
    if (r.sending) return;
    r.sending = true;
    r.error = null;
    r.slotHint = null;
    handle.invalidate();
    let result: VisitRequestResult;
    try {
      result = await deps.booking.requestBooking({
        serviceId: r.serviceId ?? '',
        artistId: r.artistId || null,
        slotId: r.slotId,
        name: state.name,
        contact: state.contact,
        note: r.note,
      });
    } catch {
      result = { ok: false, reason: 'The request could not be sent from this page. Nothing was sent.' };
    }
    if (destroyed) return;
    r.sending = false;
    if (!result.ok) {
      r.error = result.reason;
      focusLater('form-error');
      // The time may have just gone to another request: show the times that are still open.
      if (r.slotId && state.request === r) void loadSlots();
    } else {
      r.sent = { requestId: result.requestId, duplicate: result.duplicate, at: deps.now(), lines: requestLines(result.request) };
      settleSent();
      focusLater('sent-title');
    }
    handle.invalidate();
  }

  /** The confirmation, from the message as the studio took it: the desk has the same subject, words and name. */
  function messageLines(taken: TakenMessage): SentLine[] {
    const about = taken.aboutServiceId ? state.services.find((s) => s.id === taken.aboutServiceId) : undefined;
    return [
      ...(about ? [{ label: 'About', value: about.name }] : []),
      { label: 'Message', value: taken.text },
      { label: 'Name', value: taken.name },
      { label: 'Phone or email', value: taken.contact },
    ];
  }

  async function sendMessage(): Promise<void> {
    const m = state.message;
    if (m.sending) return;
    m.sending = true;
    m.error = null;
    handle.invalidate();
    let result: MessageResult;
    try {
      result = await deps.booking.message({ name: state.name, contact: state.contact, text: m.text, aboutServiceId: m.aboutServiceId });
    } catch {
      result = { ok: false, reason: 'The message could not be sent from this page. Nothing was sent.' };
    }
    if (destroyed) return;
    m.sending = false;
    if (!result.ok) {
      m.error = result.reason;
      focusLater('form-error');
    } else {
      m.sent = { requestId: result.requestId, duplicate: result.duplicate, at: deps.now(), lines: messageLines(result.message) };
      settleSent();
      focusLater('sent-title');
    }
    handle.invalidate();
  }

  /* ---------- keyboard ---------- */

  function focusables(root: Element): HTMLElement[] {
    const all = root.querySelectorAll<HTMLElement>('button, [href], input, textarea, select, [tabindex]');
    return Array.from(all).filter((el) => {
      if (el.hasAttribute('disabled')) return false;
      if (el.getAttribute('tabindex') === '-1') return false;
      return el.getClientRects().length > 0;
    });
  }

  function arrowStep(event: KeyboardEvent): number | 'home' | 'end' | null {
    if (event.altKey || event.ctrlKey || event.metaKey) return null;
    if (event.key === 'ArrowLeft') return -1;
    if (event.key === 'ArrowRight') return 1;
    if (event.key === 'Home') return 'home';
    if (event.key === 'End') return 'end';
    return null;
  }

  /* ---------- swipe ---------- */

  function setDrag(px: number | null): void {
    if (!stageEl) return;
    if (px === null) {
      stageEl.style.removeProperty('--drag');
      delete stageEl.dataset.dragging;
    } else {
      stageEl.style.setProperty('--drag', `${px}px`);
      stageEl.dataset.dragging = 'true';
    }
  }

  function endDrag(event: PointerEvent, commit: boolean): void {
    if (!drag || event.pointerId !== drag.id) return;
    const { active, dx } = drag;
    drag = null;
    if (!active) return;
    justDragged = true;
    if (stageEl?.hasPointerCapture(event.pointerId)) stageEl.releasePointerCapture(event.pointerId);
    setDrag(null);
    if (commit && Math.abs(dx) >= SWIPE_MIN) go(state.index + (dx < 0 ? 1 : -1));
  }

  const actions: Actions = {
    now: deps.now,
    hasClose: typeof deps.onClose === 'function',
    shared: deps.shared !== false,
    close() {
      deps.onClose?.();
    },
    go,
    step(delta) {
      go(state.index + delta);
    },
    sideClick(index) {
      if (justDragged) {
        justDragged = false;
        return;
      }
      go(index);
    },
    setView(view: CardView) {
      if (state.view === view) return;
      state.view = view;
      focusLater(view === 'all' ? 'view-all' : 'view-one');
      handle.invalidate();
    },
    selectFromList(index) {
      focusLater('row-current');
      go(index);
    },
    activate() {
      void activate();
    },
    openSheet,
    openMessage: openMessageSheet,
    closeSheet: () => closeSheet(),
    sentDone() {
      if (state.sentSettling) return;
      closeSheet();
    },
    toggleMore(part) {
      state.moreOpen = { ...state.moreOpen, [part]: !state.moreOpen[part] };
      handle.invalidate();
    },
    chooseService(id) {
      const r = state.request;
      if (r.serviceId === id) return;
      const service = state.services.find((s) => s.id === id);
      r.serviceId = id;
      if (r.artistId && !(service?.artistIds ?? []).includes(r.artistId)) r.artistId = '';
      r.slotId = null;
      r.slots = null;
      r.slotHint = null;
      r.error = null;
      if (service?.walkIn) {
        // No booking, so no times to read: the sheet says so in place of WHO, WHEN and REQUEST VISIT.
        slotsToken++;
        r.slotsLoading = false;
        announceAfresh(`${service.name}. ${WALK_IN_LINE}`);
        handle.invalidate();
        return;
      }
      // The walk-in line is about the service that was chosen before: it does not stay in the live region.
      announceAfresh('');
      void loadSlots();
    },
    chooseArtist(id) {
      const r = state.request;
      if (r.artistId === id) return;
      r.artistId = id;
      r.slotId = null;
      r.slotHint = null;
      void loadSlots();
    },
    chooseSlot(id) {
      const r = state.request;
      r.slotId = r.slotId === id ? null : id;
      r.slotHint = null;
      handle.invalidate();
    },
    setName(value) {
      state.name = value;
      handle.invalidate();
    },
    setContact(value) {
      state.contact = value;
      handle.invalidate();
    },
    setNote(value) {
      state.request.note = value;
      handle.invalidate();
    },
    setMessageText(value) {
      state.message.text = value;
      handle.invalidate();
    },
    sendRequest() {
      void sendRequest();
    },
    sendMessage() {
      void sendMessage();
    },
    requestAgain() {
      if (state.sentSettling) return;
      // Back to the same details. The open times are read again: a time the last request asked
      // for is no longer offered, so it is cleared and the customer chooses another or none.
      const r = state.request;
      r.sent = null;
      r.error = null;
      r.slotHint = null;
      focusLater('sheet-title');
      handle.invalidate();
      void loadSlots().then((gone) => {
        if (!gone || destroyed || state.request !== r || r.sent) return;
        r.slotHint = 'That time went with your last request. Choose another or leave it open.';
        handle.invalidate();
      });
    },
    messageAgain() {
      if (state.sentSettling) return;
      state.message.sent = null;
      state.message.error = null;
      focusLater('sheet-title');
      handle.invalidate();
    },
    rootKey(event) {
      const e = event as KeyboardEvent;
      if (e.key === 'Escape' && state.sheet) {
        e.preventDefault();
        e.stopPropagation();
        closeSheet();
      }
    },
    carouselKey(event) {
      const e = event as KeyboardEvent;
      const step = arrowStep(e);
      if (step === null) return;
      e.preventDefault();
      const onDot = (e.target as HTMLElement | null)?.classList?.contains('bk-dot') ?? false;
      if (step === 'home') go(0, onDot);
      else if (step === 'end') go(state.cards.length - 1, onDot);
      else go(state.index + step, onDot);
    },
    sheetKey(event) {
      const e = event as KeyboardEvent;
      if (e.key !== 'Tab') return;
      const dialog = e.currentTarget as HTMLElement;
      const list = focusables(dialog);
      if (list.length === 0) return;
      const first = list[0]!;
      const last = list[list.length - 1]!;
      const active = (dialog.getRootNode() as ShadowRoot).activeElement;
      if (e.shiftKey && (active === first || !dialog.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    stageRef(el) {
      stageEl = el as HTMLElement | null;
    },
    pointerDown(event) {
      const e = event as PointerEvent;
      justDragged = false;
      if (!e.isPrimary || e.button !== 0 || state.cards.length === 0) return;
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, active: false };
    },
    pointerMove(event) {
      const e = event as PointerEvent;
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.active) {
        if (Math.abs(dx) < DRAG_START) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          drag = null;
          return;
        }
        drag.active = true;
        stageEl?.setPointerCapture(e.pointerId);
      }
      const last = state.cards.length - 1;
      // Past the first or last card the cards resist instead of following the finger.
      const atEdge = (state.index === 0 && dx > 0) || (state.index === last && dx < 0);
      drag.dx = atEdge ? dx / 4 : dx;
      setDrag(drag.dx);
    },
    pointerUp(event) {
      endDrag(event as PointerEvent, true);
    },
    pointerCancel(event) {
      endDrag(event as PointerEvent, false);
    },
  };

  const handle = mountShadow({
    host,
    name: 'booking',
    styles,
    draw: () => drawPage(state, actions),
    afterRender: () => {
      if (pendingFocus === null) return;
      const target = pendingFocus;
      pendingFocus = null;
      // A confirmation takes the form's place: show it from its top, so its mark is not left
      // above the sheet where the form had been scrolled.
      if (target === 'sent-title') {
        const titles = handle.container.querySelectorAll<HTMLElement>('[data-focus="sent-title"]');
        titles[titles.length - 1]?.closest('.bk-sheet__body')?.scrollTo({ top: 0 });
      }
      focusIn(handle.container, target);
      // A form problem sits just above its button: show both.
      if (target === 'form-error') handle.container.querySelector('.bk-send')?.scrollIntoView({ block: 'nearest' });
    },
  });

  async function load(): Promise<void> {
    try {
      const [cards, summary, services, artists, studio] = await Promise.all([
        deps.booking.cards(),
        deps.booking.summary(),
        deps.booking.services(),
        deps.booking.artists(),
        deps.booking.studio(),
      ]);
      if (destroyed) return;
      state.cards = cards;
      state.summary = summary;
      state.services = services;
      state.artists = artists;
      state.studio = studio;
      // The page opens on the light UPLIFT card, as on the studio's own page.
      const light = cards.findIndex((c) => c.face === 'light');
      state.index = light >= 0 ? light : Math.floor(cards.length / 2);
    } catch {
      if (destroyed) return;
      state.loadError = 'The demo cards did not load on this page.';
    }
    state.ready = true;
    handle.invalidate();
    if (pendingRequest !== null) {
      const service = pendingRequest;
      pendingRequest = null;
      openRequest(service || undefined);
    } else if (pendingMessage) {
      pendingMessage = false;
      openMessage(pendingAbout ?? undefined);
      pendingAbout = null;
    }
  }

  /** '' = open the request with no service chosen; null = nothing waiting. */
  let pendingRequest: string | null = deps.service !== undefined ? deps.service : null;
  /** True when the message form waits to open (and no request does). */
  let pendingMessage = deps.message === true && pendingRequest === null;
  /** What the message waiting to open is about; null for nothing in particular. */
  let pendingAbout: string | null = pendingMessage ? (deps.messageAbout ?? null) : null;

  function openRequest(serviceId?: string): void {
    if (destroyed) return;
    if (!state.ready) {
      pendingRequest = serviceId ?? '';
      pendingMessage = false;
      pendingAbout = null;
      return;
    }
    // A confirmation still on screen is finished: BOOK starts a new request, as closing would.
    if (state.request.sent) {
      resetRequest();
      focusLater('sheet-title');
      handle.invalidate();
    }
    // A finished message also starts fresh next time, as closing its sheet would; typed details are kept.
    if (state.message.sent) state.message = freshMessage();
    if (state.sheet !== 'request') openSheet('request', null);
    if (serviceId && state.services.some((s) => s.id === serviceId)) actions.chooseService(serviceId);
  }

  /**
   * The message form, about the service given (MESSAGE THE STUDIO beside a walk-in service) or about
   * nothing in particular; a finished request or message starts fresh, as closing would.
   */
  function openMessage(serviceId?: string): void {
    if (destroyed) return;
    if (!state.ready) {
      pendingMessage = true;
      pendingAbout = serviceId ?? null;
      pendingRequest = null;
      return;
    }
    if (state.request.sent) resetRequest();
    if (state.message.sent) {
      state.message = freshMessage();
      focusLater('sheet-title');
      handle.invalidate();
    }
    // Asked from outside with no sheet open, focus comes back to the chat button when it closes.
    openMessageSheet(state.sheet === null ? 'opener-message' : null, serviceId ?? null);
  }

  function showCards(): void {
    if (destroyed) return;
    pendingRequest = null;
    pendingMessage = false;
    pendingAbout = null;
    closeSheet(false);
  }

  const unsubscribe = deps.booking.subscribe(() => {
    if (!destroyed) void reloadCards();
  });
  void load();

  return {
    root: handle.root,
    openRequest,
    openMessage,
    showCards,
    settled: handle.settled,
    destroy() {
      destroyed = true;
      if (settleTimer !== null) clearTimeout(settleTimer);
      if (announceFrame) cancelAnimationFrame(announceFrame);
      unsubscribe();
      handle.destroy();
    },
  };
}
