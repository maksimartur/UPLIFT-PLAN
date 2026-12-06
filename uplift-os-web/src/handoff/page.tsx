/**
 * The handoff page: every UPLIFT OS surface running side by side on one demo studio, with
 * the controls a reviewer needs, a diagram of the three internals, the integration labels,
 * the real test results and what comes next.
 *
 * Every frame is a real mounted surface (not a picture). They share one `DemoWorld`, so what
 * happens in one shows in the others.
 */
import { h } from '../core/vdom.ts';
import type { Child } from '../core/vdom.ts';
import type { Role } from '../core/types.ts';
import type { ProviderStatus } from '../seams/ai.ts';
import type { Controller } from '../mount.ts';
import type { DemoWorld, Scenario } from '../sample/world.ts';
import { SCENARIOS, createDemoWorld } from '../sample/world.ts';
import type { MountedSurface, SurfaceKind } from '../surfaces.ts';
import { mountSurface } from '../surfaces.ts';
import { mountShadow } from '../surfaces/host.ts';
import type { BookingPageController } from '../surfaces/booking/index.tsx';
import { Mark } from '../ui/parts/icons.tsx';
import type { Integration } from '../core/types.ts';
import { STUDIO_SURFACES } from '../core/studio-surfaces.ts';
import { DIAGRAM_WORDS, Diagram } from './diagram.tsx';
import { Results, readBuildInfo, readResults } from './results.tsx';
import styles from './handoff.css';

type FrameId = 'desk-desktop' | 'desk-phone' | 'website' | 'booking' | 'artist';

interface FrameSpec {
  id: FrameId;
  surface: SurfaceKind;
  device: 'desktop' | 'phone';
}

const FRAMES: FrameSpec[] = [
  { id: 'desk-desktop', surface: 'desk', device: 'desktop' },
  { id: 'desk-phone', surface: 'desk', device: 'phone' },
  { id: 'website', surface: 'website', device: 'desktop' },
  { id: 'booking', surface: 'booking', device: 'phone' },
  { id: 'artist', surface: 'artist', device: 'desktop' },
];

const DESKTOP = { w: 1440, h: 900 };
const PHONE_UP = { w: 390, h: 844 };
const PHONE_SIDE = { w: 844, h: 390 };

const SCENARIO_WORDS: Record<Scenario, string> = {
  default: 'A normal Saturday. Instagram DMs are stale.',
  fresh: 'Every connection is current.',
  empty: 'Nothing booked, nothing arrived, and the photo matches no client.',
  duplicate: 'The photo is delivered twice and a second record has the same name.',
  stale: 'Several connections are stale, offline or unknown. The studio line is not confirmed, so the photo does not come through.',
};

const SCENARIO_NAME: Record<Scenario, string> = {
  default: 'Normal day',
  fresh: 'All current',
  empty: 'Empty day',
  duplicate: 'Duplicates',
  stale: 'Connection trouble',
};

export interface Preview {
  world: DemoWorld;
  desk: Controller | null;
  phone: Controller | null;
  surfaces: Partial<Record<FrameId, MountedSurface>>;
  setScenario(scenario: Scenario): void;
  setRole(role: Role): void;
  setAi(status: ProviderStatus): void;
  setOrientation(orientation: 'upright' | 'side'): void;
  deliverPhoto(): void;
}

declare global {
  interface Window {
    /** Preview-only handle on the handoff page, used by the browser tests. */
    __preview?: Preview;
  }
}

interface PageState {
  scenario: Scenario;
  role: Role;
  ai: ProviderStatus;
  orientation: 'upright' | 'side';
  /** Width available to each frame, measured. */
  slots: Partial<Record<FrameId, number>>;
  /** Why the photo did not arrive, after it was due or Deliver the photo was pressed; null otherwise. */
  photoNote: string | null;
}

function sizeOf(spec: FrameSpec, state: PageState): { w: number; h: number } {
  if (spec.device === 'desktop') return DESKTOP;
  if (spec.id === 'desk-phone' && state.orientation === 'side') return PHONE_SIDE;
  return PHONE_UP;
}

export function mountHandoff(rootEl: HTMLElement): void {
  rootEl.style.height = '100dvh';
  document.documentElement.style.height = '100%';
  document.body.style.height = '100%';
  document.body.style.overflow = 'hidden';

  const results = readResults();
  const buildInfo = readBuildInfo();
  const state: PageState = { scenario: 'default', role: 'staff', ai: 'ready', orientation: 'upright', slots: {}, photoNote: null };
  const hosts: Partial<Record<FrameId, HTMLElement>> = {};
  const slotEls = new Map<Element, FrameId>();
  let mounted: Partial<Record<FrameId, MountedSurface>> = {};
  let world: DemoWorld = createDemoWorld({ scenario: state.scenario });
  let arrivalTimer: ReturnType<typeof setTimeout> | null = null;
  let mountScheduled = false;

  const resize = new ResizeObserver((entries) => {
    let changed = false;
    for (const entry of entries) {
      const id = slotEls.get(entry.target);
      if (!id) continue;
      const width = Math.floor(entry.contentRect.width);
      if (width > 0 && state.slots[id] !== width) {
        state.slots[id] = width;
        changed = true;
      }
    }
    if (changed) handle.invalidate();
  });

  // Ref callbacks are created once per frame so the virtual DOM never re-runs them.
  const hostRefs = {} as Record<FrameId, (el: Element | null) => void>;
  const slotRefs = {} as Record<FrameId, (el: Element | null) => void>;
  for (const spec of FRAMES) {
    hostRefs[spec.id] = (el) => {
      if (el instanceof HTMLElement) {
        hosts[spec.id] = el;
        scheduleMount();
      } else delete hosts[spec.id];
    };
    slotRefs[spec.id] = (el) => {
      if (el) {
        slotEls.set(el, spec.id);
        resize.observe(el);
      }
    };
  }

  function deskControllers(): Controller[] {
    const list: Controller[] = [];
    for (const id of ['desk-desktop', 'desk-phone'] as const) {
      const m = mounted[id];
      if (m && m.kind === 'desk') list.push(m.controller);
    }
    return list;
  }

  /**
   * Bring a frame into view in the page: centred in the room below the controls (which stay at the
   * top on a wide page), or from its top when it is taller than that room. On an iPhone held on its
   * side (844 × 390) the booking page's upright frame is taller than the window: centred, the heading
   * of the sheet it opens would sit above the window.
   */
  function scrollToFrame(id: FrameId): void {
    const el = hosts[id]?.closest('figure');
    const page = el?.closest<HTMLElement>('.ho');
    if (!el || !page) return;
    const controls = page.querySelector<HTMLElement>('.ho-controls');
    const covered = controls && getComputedStyle(controls).position === 'sticky' ? controls.getBoundingClientRect().height : 0;
    const room = page.clientHeight - covered;
    const box = el.getBoundingClientRect();
    const into = box.top - page.getBoundingClientRect().top - covered;
    const offset = box.height < room ? (room - box.height) / 2 : 0;
    page.scrollTo({ top: page.scrollTop + into - offset, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  /**
   * The website frame's BOOK, See your cards and MESSAGE THE STUDIO: the booking frame does what
   * was asked first, then the page brings it into view. In that order, because the booking page
   * moves focus to the sheet it opens, and a focus move stops a smooth scroll that is under way:
   * on a phone that left the sheet below the bottom of the window.
   */
  function onBookingFrame(act: (booking: BookingPageController) => void): void {
    const booking = mounted.booking;
    if (!booking || booking.kind !== 'booking') return;
    act(booking.controller);
    void booking.settled().then(() => {
      if (mounted.booking === booking) scrollToFrame('booking');
    });
  }

  function mountAll(): void {
    for (const m of Object.values(mounted)) m?.destroy();
    mounted = {};
    if (arrivalTimer !== null) clearTimeout(arrivalTimer);
    state.photoNote = null;
    world = createDemoWorld({ scenario: state.scenario, aiStatus: state.ai });
    for (const spec of FRAMES) {
      const host = hosts[spec.id];
      if (!host) continue;
      mounted[spec.id] = mountSurface(spec.surface, host, world, {
        role: state.role,
        aiStatus: state.ai,
        artist: 'Mika',
        onBook: (serviceId) => onBookingFrame((booking) => booking.openRequest(serviceId)),
        onCards: () => onBookingFrame((booking) => booking.showCards()),
        onMessage: (serviceId) => onBookingFrame((booking) => booking.openMessage(serviceId)),
      });
    }
    // Beside the desk, the artist calendar follows it: a check-in or NOT HERE YET in either desk
    // frame turns it to that client's artist (Rae Okafor's 11:00 is with Jun, not Mika) and says so.
    const artist = mounted.artist;
    if (artist && artist.kind === 'artist') artist.controller.followDesk(true);
    const current = world;
    // The photo arrives a moment after the page opens, as it would at the desk.
    arrivalTimer = setTimeout(() => {
      arrivalTimer = null;
      if (world === current) deliver();
    }, 2600);
    publish();
  }

  function scheduleMount(): void {
    if (mountScheduled) return;
    mountScheduled = true;
    queueMicrotask(() => {
      mountScheduled = false;
      if (FRAMES.every((spec) => hosts[spec.id]) && Object.keys(mounted).length === 0) mountAll();
    });
  }

  const preview: Preview = {
    get world() {
      return world;
    },
    get desk() {
      const m = mounted['desk-desktop'];
      return m && m.kind === 'desk' ? m.controller : null;
    },
    get phone() {
      const m = mounted['desk-phone'];
      return m && m.kind === 'desk' ? m.controller : null;
    },
    get surfaces() {
      return mounted;
    },
    setScenario(scenario) {
      state.scenario = scenario;
      mountAll();
      handle.invalidate();
    },
    setRole(role) {
      state.role = role;
      for (const c of deskControllers()) void c.setRole(role);
      handle.invalidate();
    },
    setAi(status) {
      state.ai = status;
      for (const c of deskControllers()) void c.setAiStatus(status);
      handle.invalidate();
    },
    setOrientation(orientation) {
      state.orientation = orientation;
      handle.invalidate();
    },
    deliverPhoto() {
      if (arrivalTimer !== null) clearTimeout(arrivalTimer);
      arrivalTimer = null;
      deliver();
    },
  };

  /** Deliver the photo; where the scenario holds it, say why nothing arrived. */
  function deliver(): void {
    const outcomes = world.deliverPhoto();
    const note = outcomes.length === 0 && world.photoHeld ? `Nothing arrived. ${world.photoHeld}` : null;
    if (note !== state.photoNote) {
      state.photoNote = note;
      handle.invalidate();
    }
  }

  function publish(): void {
    window.__preview = preview;
    window.__uplift = preview.desk ?? undefined;
  }

  function Frame({ spec, title, note }: { spec: FrameSpec; title: string; note: string }): Child {
    const size = sizeOf(spec, state);
    const slot = state.slots[spec.id] ?? 0;
    const scale = slot > 0 ? Math.min(1, slot / size.w) : 0.5;
    const percent = Math.round(scale * 100);
    const query = spec.surface === 'desk' ? `?view=app&scenario=${state.scenario}&role=${state.role}&ai=${state.ai}` : `?view=app&surface=${spec.surface}&scenario=${state.scenario}`;
    return (
      <figure class={`ho-frame ho-frame--${spec.device}`} data-testid="frame" data-frame={spec.id} data-surface={spec.surface}>
        <div class="ho-frame__slot" ref={slotRefs[spec.id]}>
          <div class="ho-frame__viewport" style={`width:${Math.round(size.w * scale)}px;height:${Math.round(size.h * scale)}px`}>
            <div
              class="ho-frame__host"
              ref={hostRefs[spec.id]}
              data-testid="frame-host"
              data-frame={spec.id}
              style={`width:${size.w}px;height:${size.h}px;transform:scale(${scale})`}
            />
          </div>
        </div>
        <figcaption class="ho-frame__caption">
          <b>{title}</b>{' '}
          <span class="ho-quiet">
            {note}, {size.w} × {size.h}
            {percent < 100 ? `, shown at ${percent}%` : ''}.
          </span>{' '}
          <a class="ho-link" href={query} target="_blank" rel="noopener">
            Open full window
          </a>
        </figcaption>
      </figure>
    );
  }

  function Choice<T extends string>({ name, label, value, options, words, onPick }: { name: string; label: string; value: T; options: readonly T[]; words: Record<T, string>; onPick: (v: T) => void }): Child {
    return (
      <fieldset class="ho-choice" data-testid={`control-${name}`}>
        <legend>{label}</legend>
        <div class="ho-choice__options">
          {options.map((option) => (
            <label class="ho-choice__option" key={option}>
              <input type="radio" name={`ho-${name}`} value={option} checked={option === value} onChange={() => onPick(option)} />
              <span>{words[option]}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  function Controls(): Child {
    return (
      <div class="ho-controls" role="group" aria-label="Preview controls">
        <div class="ho-controls__row">
          <label class="ho-select">
            <span>Demo day</span>
            <select data-testid="control-scenario" value={state.scenario} onChange={(e: Event) => preview.setScenario((e.target as HTMLSelectElement).value as Scenario)}>
              {SCENARIOS.map((s) => (
                <option key={s} value={s}>
                  {SCENARIO_NAME[s]}
                </option>
              ))}
            </select>
          </label>
          <Choice name="role" label="Signed in as" value={state.role} options={['staff', 'owner'] as const} words={{ staff: 'Front desk', owner: 'Owner' }} onPick={(v) => preview.setRole(v)} />
          <Choice
            name="ai"
            label="UPLIFT AI"
            value={state.ai}
            options={['ready', 'busy', 'unavailable'] as const}
            words={{ ready: 'Ready', busy: 'Busy', unavailable: 'Unavailable' }}
            onPick={(v) => preview.setAi(v)}
          />
          <Choice
            name="orientation"
            label="iPhone"
            value={state.orientation}
            options={['upright', 'side'] as const}
            words={{ upright: 'Upright', side: 'On its side' }}
            onPick={(v) => preview.setOrientation(v)}
          />
          <div class="ho-controls__verbs">
            <button type="button" class="ho-btn" data-testid="control-photo" onClick={() => preview.deliverPhoto()}>
              Deliver the photo
            </button>
            <button type="button" class="ho-btn" data-testid="control-restart" onClick={() => preview.setScenario(state.scenario)}>
              Start over
            </button>
          </div>
        </div>
        <p class="ho-controls__note ho-quiet" data-testid="control-scenario-note">
          {SCENARIO_WORDS[state.scenario]}
          {/* Only where the photo can arrive: in Connection trouble nothing comes through, so nothing is kept. */}
          {world.photoHeld ? '' : ' Delivering the photo again sends the same source ID, so it is kept once.'}
        </p>
        <p class="ho-controls__note" role="status" data-testid="control-photo-note">
          {state.photoNote ?? ''}
        </p>
      </div>
    );
  }

  /*
   * Every row carries the same key as its row in SYSTEM. The studio's surfaces and the live
   * services they stand in for come from one shared list, so the two screens cannot disagree.
   */
  const INTEGRATIONS: Array<{ key: string; name: string; label: Integration; words: string }> = [
    { key: 'brain', name: 'Brain', label: 'DEMO', words: 'Sample records, rules, decisions and handoffs behind the Brain port. Replace the sample with a real store without touching the screens.' },
    { key: 'motherboard', name: 'Motherboard', label: 'DEMO', words: 'Sample connections (studio line, studio mail, Instagram DMs, booking app events), two devices and intake events. No device or service is contacted.' },
    { key: 'uplift-ai', name: 'UPLIFT AI provider', label: 'DEMO', words: 'A scripted demo provider. No model is called. Busy and unavailable can be switched above.' },
    { key: 'desk', name: 'Front desk workspace', label: 'DEMO', words: 'Runs in this file on demo data.' },
    ...STUDIO_SURFACES.map((row) => ({ key: row.key, name: row.name, label: row.value, words: row.words })),
    { key: 'outbound', name: 'Outbound: send, charge, reschedule, restart, reconnect', label: 'BLOCKED', words: 'Not built. The seam refuses every attempt and counts it; the tests check the count stays at zero.' },
  ];

  function draw(): Child {
    const spec = (id: FrameId) => FRAMES.find((f) => f.id === id)!;
    return (
      <div class="ho" data-testid="handoff" data-scroll>
        <header class="ho-head">
          <div>
            <p class="ho-kicker">UPLIFT, 497 Broome</p>
            <h1 class="ho-title">A new UPLIFT OS.</h1>
          </div>
          <p class="ho-intro">
            The front desk, the artist calendar, the website and the booking page, built from scratch on one demo studio. Brain, Motherboard and UPLIFT AI are the internals. Everything below is
            running, not a picture. All data is labeled demo data. Nothing is sent, charged, booked or reconnected.
          </p>
        </header>

        <Controls />

        <section class="ho-section" aria-labelledby="ho-desk">
          <div class="ho-section__head">
            <h2 class="ho-h2" id="ho-desk">
              The front desk
            </h2>
            <p class="ho-body">
              Today opens on who is coming in, what just arrived, what needs approval and any connection problem that affects the work. The same workspace on the desk computer and on an
              iPhone, sharing one studio: queue a draft on one and it is in Review on the other.
            </p>
          </div>
          <div class={state.orientation === 'side' ? 'ho-pair ho-pair--side' : 'ho-pair'}>
            <Frame spec={spec('desk-desktop')} title="Desk computer" note="Front desk" />
            <Frame spec={spec('desk-phone')} title="iPhone" note={state.orientation === 'side' ? 'On its side' : 'Upright'} />
          </div>
          <h3 class="ho-h3">The first slice: intake to Review</h3>
          <ol class="ho-steps">
            <li>A demo photo arrives on Today with its channel and time.</li>
            <li>Open it. The photo stays beside the 12:30 visit it belongs to, one tap from the appointment.</li>
            <li>
              Tap the cloud or GET BRIEF. UPLIFT AI states what is on record, each line with its source, says what is missing, and writes the next step as a draft. While a
              connection is stale, offline or unknown, it says what may be missing because of it.
            </li>
            <li>Edit the draft and QUEUE FOR REVIEW. Nothing is sent.</li>
            <li>In Review, see who proposed it and where it came from, then approve, return or dismiss it. Nothing is sent; the decision is kept in Brain.</li>
            <li>Signed in as owner, INSPECT SOURCE opens the photo’s full provenance in System.</li>
          </ol>
        </section>

        <section class="ho-section" aria-labelledby="ho-studio">
          <div class="ho-section__head">
            <h2 class="ho-h2" id="ho-studio">
              The rest of the studio
            </h2>
            <p class="ho-body" data-testid="studio-words">
              {state.scenario === 'empty'
                ? 'The website, the booking page and the artist calendar run on the same demo studio as the desk above. Request a visit on the booking page and it arrives in Today. ' +
                  'On a normal day, check in a client on Today and their artist’s calendar shows them here, and a note an artist saves appears on the visit at the desk. Today nothing is booked.'
                : 'The website, the booking page and the artist calendar run on the same demo studio as the desk above. Request a visit on the booking page and it arrives in Today. ' +
                  'Check in Rae Okafor on Today and Jun’s calendar shows her here. A note an artist saves appears on the visit at the desk.'}
            </p>
          </div>
          <div class="ho-pair">
            <Frame spec={spec('website')} title="Website" note="Public studio pages" />
            <Frame spec={spec('booking')} title="Booking page" note="Customer’s iPhone" />
          </div>
          <div class="ho-pair ho-pair--wide">
            <Frame spec={spec('artist')} title="Artist calendar" note="artist.uplifttattoo.app, rebuilt on demo data" />
            <div class="ho-aside">
              <h3 class="ho-h3">What each one is for</h3>
              <dl class="ho-facts ho-facts--stack">
                <dt>Website</dt>
                <dd>What the studio does, who does it, hours, aftercare, and BOOK A VISIT.</dd>
                <dt>Booking page</dt>
                <dd data-testid="facts-booking">
                  The customer’s prepaid UPLIFT cards, a visit request and a message to the studio. A request is not a booking. The desk sees it and UPLIFT AI drafts a reply for Review;
                  the request is confirmed in the booking app. UPLIFT OS does not book.
                </dd>
                <dt>Artist calendar</dt>
                <dd>One artist’s day: the next client, what arrived for them, handoff notes and studio rules, and a note back to the desk. It never edits bookings.</dd>
              </dl>
            </div>
          </div>
        </section>

        <section class="ho-section" aria-labelledby="ho-diagram">
          <h2 class="ho-h2" id="ho-diagram">
            How it fits together
          </h2>
          <figure class="ho-figure">
            {/* In a narrow window the diagram keeps a readable size and scrolls sideways inside this region. */}
            {/* The region's own name is short: the image inside it is named by the SVG's title. */}
            <div class="ho-diagram" role="region" aria-label="Diagram" tabindex="0" data-testid="diagram">
              <Diagram />
            </div>
            <p class="ho-diagram__hint ho-quiet">Scroll sideways to see the whole diagram.</p>
            {/* Read once, after the image: the SVG has a name (its title) and no description of its own. */}
            <figcaption class="ho-body ho-measure ho-diagram__words" data-testid="diagram-words">
              {DIAGRAM_WORDS}
            </figcaption>
          </figure>
          <p class="ho-body ho-measure">
            Each internal sits behind a port with a sample implementation that can be replaced by a real one without changing the screens. Every record and event carries a stable source ID, the time
            it was seen and checked, who recorded it, and whether it is demo or live. Duplicates are found by source ID, never by name, and are shown, never merged.
          </p>
        </section>

        <section class="ho-section" aria-labelledby="ho-integrations">
          <h2 class="ho-h2" id="ho-integrations">
            Integrations
          </h2>
          <p class="ho-body ho-measure">Nothing is CONNECTED in this build.</p>
          <table class="ho-table ho-table--integrations" data-testid="integrations">
            <thead>
              <tr>
                <th scope="col">Part</th>
                <th scope="col">State</th>
                <th scope="col">What that means</th>
              </tr>
            </thead>
            <tbody>
              {INTEGRATIONS.map((row) => (
                <tr key={row.key} data-integration={row.key}>
                  <th scope="row">{row.name}</th>
                  <td>
                    <span class={`ho-label ho-label--${row.label.toLowerCase()}`} data-testid="integration-label">
                      {row.label === 'DEMO' ? <Mark kind="hatched" /> : null}
                      {row.label}
                    </span>
                  </td>
                  <td>{row.words}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section class="ho-section" aria-labelledby="ho-tests">
          <h2 class="ho-h2" id="ho-tests">
            Test results
          </h2>
          <Results results={results} build={buildInfo} />
        </section>

        <section class="ho-section" aria-labelledby="ho-next">
          <h2 class="ho-h2" id="ho-next">
            What comes next
          </h2>
          <ol class="ho-steps ho-steps--next">
            <li>
              <b>Calendar.</b> A week view read from the real booking app, read only first. The booking app stays the place bookings change.
            </li>
            <li>
              <b>Front-desk check-in.</b> Arrival at the door on the iPhone, with consent form status, kept in UPLIFT OS without editing the booking app.
            </li>
            <li>
              <b>Artist workspace.</b> Grow the artist calendar started here: reference photos, session prep and notes, then connect artist.uplifttattoo.app once its access is set up.
            </li>
            <li>
              <b>Owner operations.</b> System with real local monitoring on the iMac (automations) and build status from the Air, and the owner financial screens kept apart from everything else.
            </li>
            <li data-testid="next-history">
              <b>Work history, deferred.</b> Searchable work history behind Today: past arrivals and decided proposals, the To decide, Approved, Returned and Dismissed filters, and the
              Tattoo and Piercing categories. This first slice shows today’s work only and has no search.
            </li>
          </ol>
          <p class="ho-body ho-measure">Before any of it goes live: one real adapter at a time behind its port, each labeled CONNECTED only after it has been checked against the real service.</p>
        </section>

        <section class="ho-section" aria-labelledby="ho-assume">
          <h2 class="ho-h2" id="ho-assume">
            Assumptions and what was not checked
          </h2>
          <ul class="ho-list ho-measure">
            <li>Clients, artists (Mika, Jun), services, prices, times and card balances are invented demo values.</li>
            <li>
              The five cards (Racing, Piercing, UPLIFT, Tattoo, Shared) come from the work categories in the brief and the five dots in the booking page screenshot. The Tattoo balance is a guess
              because it is cut off in the screenshot.
            </li>
            <li>The booking page keeps the screenshot’s layout with a matte finish instead of the metallic sheen, because the brief asks for no gloss.</li>
            <li data-testid="assume-font">
              Inter Tight could not be downloaded where this file was built, so Inter Display, from the same Inter project (SIL Open Font License), is embedded as a stand-in. A locally
              installed Inter Tight is used first. With Inter Tight installed, headings and line breaks may shift slightly.
            </li>
            <li>No existing UPLIFT code, service, device, website or production behavior was looked at or verified.</li>
          </ul>
        </section>

        <footer class="ho-foot">PRIVATE DESIGN HANDOFF / LOCAL BUILD ONLY</footer>
      </div>
    );
  }

  const handle = mountShadow({ host: rootEl, name: 'handoff', styles, draw });
  publish();
}
