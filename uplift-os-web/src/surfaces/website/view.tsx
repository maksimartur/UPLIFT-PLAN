/**
 * The studio website, drawn from the store's state. Pure functions: no state lives here.
 *
 * Order on the page: opening, services, artists, prepaid cards, visit, aftercare, footer.
 * Every "Book" control opens the visit request on the booking page through `book()`; the prepaid
 * cards link opens the booking page on the cards through `cards()`. A walk-in service has no BOOK:
 * it says no booking is needed, and MESSAGE THE STUDIO opens the booking page's message form through
 * `message()`. Nothing here is sent anywhere.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import type { Stamp } from '../../core/time.ts';
import type { Artist, Service, StudioInfo } from '../../seams/booking.ts';
import { WALK_IN_LINE } from '../../seams/booking.ts';
import { SURFACE_TID } from '../../ui/contract.ts';
import { Wordmark } from '../parts/wordmark.tsx';
import { KIND_ORDER, artistNames, joinWords, kindWord, lengthText, offerLine, todayLine } from './words.ts';
import type { TodayLine } from './words.ts';

export type SectionId = 'services' | 'artists' | 'cards' | 'visit' | 'aftercare';

/** `label` is the short name in the top bar; `title` is the section's heading. */
export const SECTIONS: ReadonlyArray<{ id: SectionId; label: string; title: string }> = [
  { id: 'services', label: 'Services', title: 'Services' },
  { id: 'artists', label: 'Artists', title: 'Artists' },
  { id: 'cards', label: 'Cards', title: 'Prepaid cards' },
  { id: 'visit', label: 'Visit', title: 'Visit' },
  { id: 'aftercare', label: 'Aftercare', title: 'Aftercare' },
];

function titleOf(id: SectionId): string {
  return SECTIONS.find((s) => s.id === id)?.title ?? id;
}

export interface SiteState {
  phase: 'loading' | 'ready' | 'error';
  studio: StudioInfo | null;
  services: Service[];
  artists: Artist[];
  /** The section under the top bar, for aria-current in the bar. */
  current: SectionId | null;
  /** The page has moved off the very top. */
  scrolled: boolean;
  /** The opening's BOOK A VISIT has scrolled under the top bar. */
  pastOpening: boolean;
}

export interface SiteActions {
  now: () => Stamp;
  /** BOOK and BOOK A VISIT: open the visit request, with this service chosen when one is given. */
  book: (serviceId?: string) => void;
  /** See your cards: the booking page's cards, with no request open. */
  cards: () => void;
  /** MESSAGE THE STUDIO beside a walk-in service: the booking page's message form, about that service. */
  message: (serviceId: string) => void;
  jump: (id: SectionId) => void;
  top: () => void;
  retry: () => void;
  onScroll: () => void;
  ref: (name: string) => (el: Element | null) => void;
}

interface ViewProps {
  state: SiteState;
  act: SiteActions;
}

/** Visually hidden, still read aloud. */
function Hidden({ children }: { children?: Child }): Child {
  return <span class="vh">{children}</span>;
}

/* ---------- top bar ---------- */

function TopBar({ state, act }: ViewProps): Child {
  return (
    <header class="bar">
      <div class="bar__in">
        <a href="#" class="bar__home" aria-label="UPLIFT, back to the top" onClick={() => act.top()}>
          <Wordmark width={84} label={false} />
        </a>
        <span class="demo-tag" data-testid={SURFACE_TID.surfaceDemo}>
          Demo site
        </span>
        {state.phase === 'ready' ? (
          <nav class="bar__nav" aria-label="On this page" key="nav">
            <ul class="bar__links" role="list">
              {SECTIONS.map((section) => (
                <li key={section.id}>
                  <a
                    href="#"
                    class="bar__link"
                    aria-current={state.current === section.id ? 'location' : null}
                    onClick={() => act.jump(section.id)}
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <button type="button" class="btn bar__book" data-testid={SURFACE_TID.bookVisit} onClick={() => act.book()} key="book">
          Book a visit
        </button>
      </div>
    </header>
  );
}

/* ---------- opening ---------- */

function Opening({ studio, services, today, act }: { studio: StudioInfo; services: Service[]; today: TodayLine | null; act: SiteActions }): Child {
  return (
    <section class="open" aria-label="UPLIFT">
      <h1 class="open__mark">
        <Wordmark width={640} class="wordmark--hero" />
      </h1>
      <div class="open__strip">
        <p class="open__line">
          {offerLine(services)} at {studio.address}.
        </p>
        <nav class="open__index" aria-label="On this page" key="index">
          <ul class="open__links" role="list">
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a href="#" class="open__link" onClick={() => act.jump(section.id)}>
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {today ? (
          <div class="open__hours" key="hours">
            <p class="open__today">
              <span class={today.open ? 'open__dot open__dot--open' : 'open__dot'} aria-hidden="true" />
              {today.main}
            </p>
            {today.note ? (
              <p class="open__note" key="note">
                {today.note}
              </p>
            ) : null}
          </div>
        ) : null}
        <div class="open__go" ref={act.ref('openGo')} key="go">
          <button type="button" class="btn btn--primary btn--big" data-testid={SURFACE_TID.bookVisit} onClick={() => act.book()}>
            Book a visit
          </button>
        </div>
      </div>
    </section>
  );
}

/* ---------- sections ---------- */

function Section({ id, testid, act, children }: { id: SectionId; testid?: string; act: SiteActions; children?: Child }): Child {
  return (
    <section class={`sec sec--${id}`} aria-labelledby={`uw-${id}`} data-section={id} data-testid={testid ?? null} ref={act.ref(`sec:${id}`)}>
      <h2 class="sec__title" id={`uw-${id}`} tabindex="-1">
        {titleOf(id)}
      </h2>
      <div class="sec__body">{children}</div>
    </section>
  );
}

function ServiceRow({ service, artists, act }: { service: Service; artists: Artist[]; act: SiteActions }): Child {
  const names = artistNames(service, artists);
  return (
    <li class={service.walkIn ? 'svc svc--walkin' : 'svc'} data-testid={SURFACE_TID.siteService} data-service-id={service.id}>
      <h4 class="svc__name">{service.name}</h4>
      <div class="svc__facts">
        <p class="svc__len">
          <Hidden>Length: </Hidden>
          {lengthText(service.durationMin)}
        </p>
        <p class="svc__price">
          <Hidden>Price: </Hidden>
          {service.price}
        </p>
      </div>
      <p class="svc__desc">{service.description}</p>
      {names.length > 0 ? (
        <p class="svc__who" key="who">
          With {joinWords(names)}
        </p>
      ) : null}
      {service.walkIn ? (
        // The studio takes it without a booking: no BOOK, and a quiet way to ask a question instead.
        <div class="svc__go svc__go--walkin" key="walk-in">
          <p class="svc__walkin" data-testid={SURFACE_TID.walkIn} data-service-id={service.id}>
            {WALK_IN_LINE}
          </p>
          <button type="button" class="btn btn--quiet" data-testid={SURFACE_TID.walkInMessage} onClick={() => act.message(service.id)}>
            Message the studio<Hidden> about a {service.name.toLowerCase()}</Hidden>
          </button>
        </div>
      ) : (
        <div class="svc__go" key="go">
          <button type="button" class="btn btn--line" data-testid={SURFACE_TID.bookVisit} onClick={() => act.book(service.id)}>
            Book<Hidden> {service.name.toLowerCase()}</Hidden>
          </button>
        </div>
      )}
    </li>
  );
}

function Services({ state, act }: ViewProps): Child {
  const groups = KIND_ORDER.map((kind) => ({ kind, list: state.services.filter((s) => s.kind === kind) })).filter((g) => g.list.length > 0);
  return (
    <Section id="services" act={act}>
      {groups.map((group) => (
        <div class="group" key={group.kind}>
          <div class="group__head">
            <h3 class="group__title">{kindWord(group.kind)}</h3>
            <span class="group__col group__col--len" aria-hidden="true">
              Length
            </span>
            <span class="group__col group__col--price" aria-hidden="true">
              Price
            </span>
          </div>
          <ul class="services" role="list">
            {group.list.map((service) => (
              <ServiceRow key={service.id} service={service} artists={state.artists} act={act} />
            ))}
          </ul>
        </div>
      ))}
    </Section>
  );
}

function Artists({ state, act }: ViewProps): Child {
  return (
    <Section id="artists" act={act}>
      <ul class="artists" role="list">
        {state.artists.map((artist) => (
          <li class="artist" key={artist.id} data-testid={SURFACE_TID.siteArtist} data-artist-id={artist.id}>
            <h3 class="artist__name">{artist.name}</h3>
            <p class="artist__does">{artist.does}</p>
            <p class="artist__bio">{artist.bio}</p>
            <p class="artist__days">
              <span class="artist__label">In the studio</span> {artist.days}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Cards({ act }: { act: SiteActions }): Child {
  return (
    <Section id="cards" act={act}>
      <div class="cards">
        <div class="cards__text">
          <p class="cards__lead">You can hold prepaid UPLIFT cards for tattoo, piercing and more, and see them on the booking page.</p>
          <p class="cards__more">
            <a href="#" class="link" onClick={() => act.cards()}>
              See your cards on the booking page
            </a>
          </p>
        </div>
        <div class="cards__art" aria-hidden="true">
          <div class="card-face">
            <Wordmark width={150} tone="paper" label={false} />
          </div>
        </div>
      </div>
    </Section>
  );
}

function Visit({ studio, today, act }: { studio: StudioInfo; today: TodayLine | null; act: SiteActions }): Child {
  return (
    <Section id="visit" testid={SURFACE_TID.siteHours} act={act}>
      <div class="visit">
        <div class="visit__where">
          <address class="visit__address">{studio.address}</address>
          <h3 class="visit__sub">Hours</h3>
          <dl class="hours">
            {studio.hours.map((row, index) => (
              <div class="hours__row" key={`${index}-${row.days}`} data-today={today?.rowIndex === index ? 'true' : null}>
                <dt class="hours__days">
                  {row.days}
                  {today?.rowIndex === index ? (
                    <span class="tag" key="today">
                      Today
                    </span>
                  ) : null}
                </dt>
                <dd class="hours__time">{row.time}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div class="visit__rules">
          <h3 class="visit__sub">Before you come</h3>
          <ul class="rules" role="list">
            {studio.policies.map((line, index) => (
              <li class="rules__item" key={`${index}`}>
                {line}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}

function Aftercare({ studio, act }: { studio: StudioInfo; act: SiteActions }): Child {
  return (
    <Section id="aftercare" testid={SURFACE_TID.siteAftercare} act={act}>
      <ol class="care" role="list">
        {studio.aftercare.map((line, index) => (
          <li class="care__item" key={`${index}`}>
            <span class="care__n" aria-hidden="true">
              {index + 1}
            </span>
            <span class="care__text">{line}</span>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Footer({ studio }: { studio: StudioInfo }): Child {
  return (
    <footer class="foot" key="foot">
      <div class="foot__in">
        <div class="foot__mark">
          <Wordmark width={120} tone="paper" />
        </div>
        <div class="foot__where">
          <address class="foot__address">{studio.address}</address>
          <ul class="foot__hours" role="list">
            {studio.hours.map((row, index) => (
              <li key={`${index}`}>
                {row.days}: {row.time}
              </li>
            ))}
          </ul>
        </div>
        <p class="foot__demo">Demo website for UPLIFT OS. This is not the live site; nothing here is sent anywhere.</p>
      </div>
    </footer>
  );
}

/* ---------- states ---------- */

function Waiting({ state, act }: ViewProps): Child {
  const failed = state.phase === 'error';
  return (
    <main class="wait" key={failed ? 'error' : 'loading'}>
      <h1 class="wait__mark">
        <Wordmark width={220} class="wordmark--hero" />
      </h1>
      {failed ? (
        <div class="wait__fail" key="fail">
          <p class="wait__text" role="alert">
            The studio details did not load on this demo page.
          </p>
          <button type="button" class="btn btn--line" onClick={() => act.retry()}>
            Try again
          </button>
        </div>
      ) : (
        <p class="wait__text" role="status" key="status">
          Loading the studio…
        </p>
      )}
    </main>
  );
}

export function SiteView({ state, act }: ViewProps): Child {
  const studio = state.studio;
  const ready = state.phase === 'ready' && studio !== null;
  const today = studio ? todayLine(studio.hours, act.now()) : null;
  return (
    <div
      class="site"
      data-testid={SURFACE_TID.surface}
      data-surface="website"
      data-ready={ready ? 'true' : 'false'}
      data-state={state.phase}
      aria-busy={state.phase === 'loading' ? 'true' : null}
      data-scroll=""
      data-scrolled={state.scrolled ? 'true' : 'false'}
      data-past={state.pastOpening ? 'true' : 'false'}
      ref={act.ref('scroller')}
      onScroll={() => act.onScroll()}
    >
      <TopBar state={state} act={act} />
      {ready && studio ? (
        [
          <main class="page" key="page">
            <Opening studio={studio} services={state.services} today={today} act={act} />
            <Services state={state} act={act} />
            <Artists state={state} act={act} />
            <Cards act={act} />
            <Visit studio={studio} today={today} act={act} />
            <Aftercare studio={studio} act={act} />
          </main>,
          <Footer studio={studio} />,
        ]
      ) : (
        <Waiting state={state} act={act} />
      )}
    </div>
  );
}
