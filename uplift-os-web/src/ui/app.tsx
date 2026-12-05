/**
 * The shell: name, everyday navigation, the cloud, the current view, and the bottom dock.
 * UPLIFT AI has no room of its own — the cloud focuses the dock, answers appear in the view.
 */
import { h } from '../core/vdom.ts';
import type { Child } from '../core/vdom.ts';
import { formatClock, weekdayOf } from '../core/time.ts';
import type { AppState, View } from '../core/workspace.ts';
import { EVERYDAY_VIEWS } from '../core/workspace.ts';
import type { Store } from '../core/store.ts';
import { aiThinking, queuedProposals, returnedToViewer, turnsFor, VIEW_LABEL } from '../core/selectors.ts';
import { FOCUS, TID } from './contract.ts';
import { Cloud, Mark } from './parts/icons.tsx';
import { Answers } from './parts/answer.tsx';
import { thisThing } from './words.ts';
import { ignoreHeldKey } from './parts/press.tsx';
import { TodayView } from './views/today.tsx';
import { ItemView } from './views/item.tsx';
import { InboxView } from './views/inbox.tsx';
import { CalendarView } from './views/calendar.tsx';
import { ReviewView } from './views/review.tsx';
import { SystemView } from './views/system.tsx';

export interface ViewProps {
  state: AppState;
  store: Store;
}

type CloudState = 'ready' | 'thinking' | 'busy' | 'unavailable';

export function cloudState(state: AppState): CloudState {
  if (aiThinking(state)) return 'thinking';
  const status = state.provider?.status ?? 'ready';
  return status === 'ready' ? 'ready' : status;
}

const CLOUD_LABEL: Record<CloudState, string> = {
  ready: 'UPLIFT AI. Go to the composer.',
  thinking: 'UPLIFT AI is working. Go to the composer.',
  busy: 'UPLIFT AI is busy. Go to the composer.',
  unavailable: 'UPLIFT AI is not available. Go to the composer.',
};

function navCount(state: AppState, view: View): { count: number; words: string } | null {
  if (view === 'inbox' && state.unseenEventIds.length > 0) {
    return { count: state.unseenEventIds.length, words: `${state.unseenEventIds.length} new` };
  }
  if (view === 'review') {
    const waiting = queuedProposals(state).length + returnedToViewer(state).length;
    if (waiting > 0) return { count: waiting, words: `${waiting} waiting` };
  }
  return null;
}

function Nav({ state, store }: ViewProps): Child {
  return (
    <nav class="nav" data-testid={TID.nav} aria-label="Workspace">
      {EVERYDAY_VIEWS.map((view) => {
        const count = navCount(state, view);
        // An open item belongs to the view it was opened from.
        const current = state.view === view;
        return (
          <button
            key={view}
            type="button"
            class="nav__item"
            data-testid={TID.navItem(view)}
            aria-current={current ? 'page' : null}
            onClick={() => store.go(view)}
          >
            <span class="nav__label">{VIEW_LABEL[view]}</span>
            {count ? (
              <span class="nav__count" key="count">
                <span aria-hidden="true">{count.count}</span>
                <span class="vh">, {count.words}</span>
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}

/** What the composer is about, in words. */
function aboutWords(state: AppState): string {
  const item = state.item;
  if (state.itemId && item) {
    if (item.kind === 'event' && item.event) return thisThing(item.event);
    return 'this visit';
  }
  // A question with nothing open is about the studio's day, whichever view is showing.
  return 'today';
}

function Dock({ state, store }: ViewProps): Child {
  const about = aboutWords(state);
  const status = state.provider?.status ?? 'ready';
  const empty = state.composerText.trim().length === 0;
  return (
    <form
      class="dock"
      data-testid={TID.dock}
      aria-label="UPLIFT AI"
      onSubmit={(event: Event) => {
        event.preventDefault();
        if (empty) void store.askForBrief();
        else void store.submitComposer();
      }}
    >
      <div class="dock__about">
        <Cloud state={cloudState(state)} size={24} />
        <span class="dock__about-text">
          <b>UPLIFT AI</b> about {about}
        </span>
      </div>
      <label class="vh" for="uos-composer">
        Write to UPLIFT AI about {about}
      </label>
      <input
        id="uos-composer"
        class="field dock__field"
        data-testid={TID.composer}
        data-focus={FOCUS.composer}
        type="text"
        autocomplete="off"
        autocapitalize="sentences"
        enterkeyhint="send"
        value={state.composerText}
        onKeyDown={ignoreHeldKey}
        onInput={(event: Event) => store.setComposerText((event.target as HTMLInputElement).value)}
      />
      <button type="submit" class="btn dock__send" data-testid={TID.composerSend} aria-label={empty ? `Get a brief of ${about}` : 'Get answer'} onKeyDown={ignoreHeldKey}>
        Get answer
      </button>
      {state.dockNotice ? (
        // Said aloud by the store through the live region; shown here so it can be seen too.
        <p class="dock__state dock__state--notice" data-testid={TID.dockNotice} key="notice">
          {state.dockNotice}
        </p>
      ) : null}
      {status !== 'ready' ? (
        <p class="dock__state" data-testid={TID.dockState} key="state">
          {status === 'busy' ? 'UPLIFT AI is busy.' : 'UPLIFT AI is not available.'} Questions are kept. Everything else here still works.
        </p>
      ) : null}
    </form>
  );
}

function CurrentView(props: ViewProps): Child {
  const { state } = props;
  if (!state.ready) {
    return (
      <p class="t-body t-quiet" key="opening">
        Opening today.
      </p>
    );
  }
  if (state.itemId) return <ItemView key="item" {...props} />;
  switch (state.view) {
    case 'today':
      return <TodayView key="today" {...props} />;
    case 'calendar':
      return <CalendarView key="calendar" {...props} />;
    case 'inbox':
      return <InboxView key="inbox" {...props} />;
    case 'review':
      return <ReviewView key="review" {...props} />;
    case 'system':
      // The store never lets staff reach this view; the check is repeated so it cannot render for them.
      return state.role === 'owner' ? <SystemView key="system" {...props} /> : <TodayView key="today" {...props} />;
  }
}

/** Answers to questions asked with nothing open. They sit at the end of whatever view is showing. */
function DeskAnswers({ state, store }: ViewProps): Child {
  if (state.itemId) return null;
  const turns = turnsFor(state, null);
  if (turns.length === 0) return null;
  return (
    <section class="desk-answers" key="desk-answers" data-testid={TID.deskAnswers} aria-label="UPLIFT AI about today">
      <Answers turns={turns} state={state} store={store} />
    </section>
  );
}

export function App(props: ViewProps): Child {
  const { state, store } = props;
  const ai = cloudState(state);
  const owner = state.role === 'owner';
  return (
    <div
      class="shell"
      data-testid={TID.shell}
      data-view={state.view}
      data-role={state.role}
      data-ready={String(state.ready)}
      data-item={state.itemId ?? ''}
    >
      <div class="bar__name">
        <span class="bar__mark">UPLIFT</span>
        <span class="bar__place">497 Broome</span>
      </div>
      <Nav {...props} />
      <div class="bar__right">
        <span class="bar__demo" data-testid={TID.demoMark}>
          <Mark kind="hatched" />
          {/* On the narrowest phones the screen shows "Demo"; a screen reader still hears "Demo data". */}
          <span>
            {'Demo '}
            <span class="bar__demo-more">data</span>
          </span>
        </span>
        <span class="bar__clock">
          <span class="bar__clock-day">{weekdayOf(state.now)} </span>
          {formatClock(state.now)}
        </span>
        <span class="bar__who">
          <span class="bar__who-name">{state.viewer.name}</span>
          {owner ? (
            <button
              type="button"
              key="system"
              class="link link--fine bar__system"
              data-testid={TID.systemEntry}
              aria-current={state.view === 'system' ? 'page' : null}
              onClick={() => store.go('system')}
            >
              System
            </button>
          ) : null}
        </span>
        <button type="button" class="cloud-btn" data-testid={TID.cloud} data-ai={ai} aria-label={CLOUD_LABEL[ai]} onClick={() => store.focusComposer()}>
          <Cloud state={ai} />
        </button>
      </div>
      <main class="view" data-testid={TID.view} data-view={state.view}>
        <CurrentView {...props} />
        <DeskAnswers {...props} />
      </main>
      <Dock {...props} />
      <div class="live" role="status" aria-live="polite" data-testid={TID.live}>
        {state.announcement}
      </div>
    </div>
  );
}
