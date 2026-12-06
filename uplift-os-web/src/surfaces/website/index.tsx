/**
 * The studio's public website. Reads the studio, services and artists from the booking app
 * and sends people to the booking page. Demo content; nothing on it is live.
 *
 * State lives in the small store below; the view (view.tsx) is pure and re-drawn on
 * `invalidate()`. The page scrolls inside its own box (`data-scroll`), with a sticky top bar.
 */
import { h } from '../../core/vdom.ts';
import type { Stamp } from '../../core/time.ts';
import type { BookingPort } from '../../seams/booking.ts';
import { mountShadow } from '../host.ts';
import { SECTIONS, SiteView } from './view.tsx';
import type { SectionId, SiteActions, SiteState } from './view.tsx';
import styles from './website.css';

export interface WebsiteDeps {
  booking: BookingPort;
  now: () => Stamp;
  /** BOOK and BOOK A VISIT: open the visit request on the booking page, with this service chosen when one is given. */
  onBook: (serviceId?: string) => void;
  /** See your cards: open the booking page on the customer's cards, with no request open. */
  onCards: () => void;
  /** MESSAGE THE STUDIO beside a walk-in service: open the booking page's message form, about that service. */
  onMessage: (serviceId: string) => void;
}

export interface WebsiteController {
  readonly root: ShadowRoot;
  settled(): Promise<void>;
  destroy(): void;
}

export function mountWebsite(host: HTMLElement, deps: WebsiteDeps): WebsiteController {
  const state: SiteState = {
    phase: 'loading',
    studio: null,
    services: [],
    artists: [],
    current: null,
    scrolled: false,
    pastOpening: false,
  };

  let destroyed = false;
  let frame = 0;
  let loadRun = 0;

  /* ---- element refs (cached so the view's ref callbacks keep their identity) ---- */
  const elements = new Map<string, Element>();
  const refs = new Map<string, (el: Element | null) => void>();
  function ref(name: string): (el: Element | null) => void {
    let fn = refs.get(name);
    if (!fn) {
      fn = (el) => {
        if (el) elements.set(name, el);
        else elements.delete(name);
      };
      refs.set(name, fn);
    }
    return fn;
  }

  function set(patch: Partial<SiteState>): void {
    let changed = false;
    for (const [key, value] of Object.entries(patch) as Array<[keyof SiteState, unknown]>) {
      if (state[key] !== value) {
        (state as unknown as Record<string, unknown>)[key] = value;
        changed = true;
      }
    }
    if (changed) handle.invalidate();
  }

  /* ---- scroll: top-bar state and the current section ---- */
  function measure(): void {
    const scroller = elements.get('scroller') as HTMLElement | undefined;
    if (!scroller || destroyed) return;
    const box = scroller.getBoundingClientRect();
    const bar = scroller.querySelector<HTMLElement>('.bar');
    const barHeight = bar ? bar.getBoundingClientRect().height : 0;
    const go = elements.get('openGo');
    const pastOpening = go ? go.getBoundingClientRect().bottom - box.top < barHeight : false;

    let current: SectionId | null = null;
    const atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
    const line = box.top + barHeight + scroller.clientHeight * 0.3;
    for (const section of SECTIONS) {
      const el = elements.get(`sec:${section.id}`);
      if (el && el.getBoundingClientRect().top <= line) current = section.id;
    }
    if (atEnd) current = SECTIONS[SECTIONS.length - 1]!.id;
    set({ scrolled: scroller.scrollTop > 2, pastOpening, current });
  }

  function onScroll(): void {
    if (frame || destroyed) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  }

  /* ---- actions ---- */
  const act: SiteActions = {
    now: deps.now,
    book: (serviceId) => deps.onBook(serviceId),
    cards: () => deps.onCards(),
    message: (serviceId) => deps.onMessage(serviceId),
    jump(id) {
      const section = elements.get(`sec:${id}`) as HTMLElement | undefined;
      if (!section) return;
      section.querySelector<HTMLElement>('.sec__title')?.focus({ preventScroll: true });
      // Smooth only when motion is welcome: the stylesheet sets scroll-behavior under that query.
      section.scrollIntoView({ block: 'start' });
      set({ current: id });
    },
    top() {
      const scroller = elements.get('scroller') as HTMLElement | undefined;
      scroller?.scrollTo({ top: 0 });
    },
    retry() {
      void load();
    },
    onScroll,
    ref,
  };

  async function load(): Promise<void> {
    const run = ++loadRun;
    set({ phase: 'loading' });
    try {
      const [studio, services, artists] = await Promise.all([deps.booking.studio(), deps.booking.services(), deps.booking.artists()]);
      if (destroyed || run !== loadRun) return;
      set({ phase: 'ready', studio, services, artists });
    } catch {
      if (destroyed || run !== loadRun) return;
      set({ phase: 'error' });
    }
  }

  const handle = mountShadow({
    host,
    name: 'website',
    styles,
    draw: () => <SiteView state={state} act={act} />,
  });

  void load();

  return {
    root: handle.root,
    settled: handle.settled,
    destroy() {
      destroyed = true;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      handle.destroy();
    },
  };
}
