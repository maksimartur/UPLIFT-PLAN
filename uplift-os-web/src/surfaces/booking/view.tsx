/**
 * The booking page view: a pure function of the store's state.
 *
 * Top to bottom, as on the studio's own booking page: the round X and the message / more
 * group, the black summary bar, the wordmark, the black balance chip, the card carousel with
 * its dots, and the white action bar with ACTIVATE CARD. Sheets slide up inside the surface.
 */
import { cx, h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import { formatClock } from '../../core/time.ts';
import type { CustomerCard, Service } from '../../seams/booking.ts';
import { WALK_IN_LINE, formatCents } from '../../seams/booking.ts';
import { SURFACE_TID } from '../../ui/contract.ts';
import { keptOnThisPage } from '../../ui/words.ts';
import { Wordmark } from '../parts/wordmark.tsx';
import { cardPosition, formatLength, groupSlots, stateWord, summaryLine } from './format.ts';
import { Icon } from './icons.tsx';
import type { Actions, SentInfo, State } from './state.ts';

const T = SURFACE_TID;

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}

/* ---------------- top ---------------- */

function TopBar(s: State, a: Actions): Child {
  return (
    <header class="bk-top">
      {a.hasClose ? (
        <button key="x" type="button" class="bk-round" aria-label="Close" onClick={() => a.close()}>
          <Icon name="close" />
        </button>
      ) : (
        <span key="x-none" class="bk-round bk-round--none" aria-hidden="true" />
      )}
      <p key="demo" class="bk-demo" data-testid={T.surfaceDemo}>
        Demo data
      </p>
      <div key="group" class="bk-group" role="group" aria-label="Studio">
        <button
          type="button"
          class="bk-icon"
          aria-label="Message the studio"
          aria-haspopup="dialog"
          data-testid={T.messageStudio}
          data-focus="opener-message"
          onClick={() => a.openMessage('opener-message', null)}
        >
          <Icon name="chat" />
        </button>
        <button
          type="button"
          class="bk-icon"
          aria-label="More"
          aria-haspopup="dialog"
          aria-expanded={s.sheet === 'more' ? 'true' : 'false'}
          data-focus="opener-more"
          onClick={() => a.openSheet('more', 'opener-more')}
        >
          <Icon name="more" />
        </button>
      </div>
    </header>
  );
}

function Summary(s: State): Child {
  const summary = s.summary;
  return (
    <p
      class="bk-summary"
      data-testid={T.cardSummary}
      data-active={summary ? String(summary.active) : null}
      data-total={summary ? String(summary.total) : null}
      data-spendable-cents={summary ? String(summary.spendableCents) : null}
    >
      <span class="bk-summary__icon" aria-hidden="true">
        <Icon name="cards" size={18} />
      </span>
      <span class="bk-summary__text">{summary ? summaryLine(summary) : s.loadError ? 'Cards did not load' : 'Loading your cards'}</span>
    </p>
  );
}

function Brand(s: State): Child {
  const cents = s.summary?.spendableCents ?? 0;
  return (
    <div class="bk-brand">
      <h1 class="bk-h1">
        <Wordmark width={84} />
        <span class="sr"> cards</span>
      </h1>
      <p class="bk-chip" data-testid={T.spendable} data-spendable-cents={String(cents)}>
        <span class={cx('bk-chip__dot', cents > 0 && 'is-on')} aria-hidden="true" />
        <span class="sr">To spend: </span>
        {s.summary ? formatCents(cents) : '$–.––'}
      </p>
    </div>
  );
}

/* ---------------- cards ---------------- */

function Pill({ card }: { card: CustomerCard }): Child {
  return (
    <span class="card__pill" data-state={card.state}>
      {card.state === 'active' ? <Icon name="check" size={14} stroke={2.5} /> : null}
      {stateWord(card)}
    </span>
  );
}

function CardItem(card: CustomerCard, i: number, s: State, a: Actions): Child {
  const offset = i - s.index;
  const pos = Math.max(-2, Math.min(2, offset));
  const side = pos === -1 || pos === 1;
  const far = pos === -2 || pos === 2;
  return (
    <li
      key={card.id}
      class={cx('card', `card--${card.face}`)}
      data-testid={T.card}
      data-card-id={card.id}
      data-state={card.state}
      data-current={offset === 0 ? 'true' : 'false'}
      data-pos={String(pos)}
      aria-hidden={far ? 'true' : null}
    >
      {card.face === 'light' ? (
        <span key="mark" class="card__mark">
          <Wordmark width={150} />
          <span class="sr"> card</span>
        </span>
      ) : (
        <span key="label" class="card__label">
          {card.label}
          <span class="sr"> card</span>
        </span>
      )}
      <span key="foot" class="card__foot">
        <span class="card__cap">Balance</span>
        <span class="card__amount">{formatCents(card.balanceCents)}</span>
        <Pill card={card} />
      </span>
      {side ? (
        <button key="go" type="button" class="card__go" tabindex="-1" aria-label={`Show ${card.label} card`} onClick={() => a.sideClick(i)} />
      ) : null}
    </li>
  );
}

function Carousel(s: State, a: Actions): Child {
  const total = s.cards.length;
  const last = total - 1;
  return (
    <section
      key="carousel"
      class="bk-carousel"
      aria-roledescription="carousel"
      aria-label="Your UPLIFT cards"
      tabindex="0"
      data-focus="carousel"
      onKeyDown={a.carouselKey}
    >
      <div
        class="bk-stage"
        ref={a.stageRef}
        onPointerDown={a.pointerDown}
        onPointerMove={a.pointerMove}
        onPointerUp={a.pointerUp}
        onPointerCancel={a.pointerCancel}
      >
        {total === 0 ? (
          <div key="empty" class="card card--ghost" data-pos="0" aria-hidden="true" />
        ) : (
          <ul key="cards" class="bk-cards">
            {s.cards.map((card, i) => CardItem(card, i, s, a))}
          </ul>
        )}
      </div>
      <div class="bk-nav">
        <button
          type="button"
          class="bk-arrow"
          aria-label="Previous card"
          aria-disabled={s.index <= 0 ? 'true' : 'false'}
          data-testid={T.cardPrev}
          onClick={() => a.step(-1)}
        >
          <Icon name="prev" size={20} />
        </button>
        <ul class="bk-dots">
          {s.cards.map((card, i) => (
            <li key={card.id}>
              <button
                type="button"
                class="bk-dot"
                aria-label={cardPosition(card, i, total)}
                aria-current={i === s.index ? 'true' : null}
                tabindex={i === s.index ? '0' : '-1'}
                data-testid={T.cardDot}
                data-focus={i === s.index ? 'dot-current' : null}
                onClick={() => a.go(i)}
              >
                <span class="bk-dot__mark" />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          class="bk-arrow"
          aria-label="Next card"
          aria-disabled={s.index >= last ? 'true' : 'false'}
          data-testid={T.cardNext}
          onClick={() => a.step(1)}
        >
          <Icon name="next" size={20} />
        </button>
      </div>
    </section>
  );
}

function CardList(s: State, a: Actions): Child {
  return (
    <section key="list" class="bk-listwrap" aria-labelledby="bk-list-title">
      <h2 id="bk-list-title" class="sr">
        All cards
      </h2>
      <ul class="bk-list">
        {s.cards.map((card, i) => {
          const current = i === s.index;
          return (
            <li key={card.id}>
              <button
                type="button"
                class={cx('bk-row', current && 'is-current')}
                data-testid={T.card}
                data-card-id={card.id}
                data-state={card.state}
                data-current={current ? 'true' : 'false'}
                aria-current={current ? 'true' : null}
                data-focus={current ? 'row-current' : null}
                onClick={() => a.selectFromList(i)}
              >
                <span class={cx('bk-row__swatch', `bk-row__swatch--${card.face}`)} aria-hidden="true" />
                <span class="bk-row__text">
                  <span class="bk-row__label">
                    {card.label}
                    <span class="sr"> card</span>
                  </span>
                  <span class="bk-row__balance">Balance {formatCents(card.balanceCents)}</span>
                </span>
                <Pill card={card} />
                <span class="bk-row__tick" aria-hidden="true">
                  {current ? <Icon name="check" size={18} stroke={2.5} /> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Notice(s: State): Child {
  if (s.activateError) {
    return (
      <p key="notice-error" class="bk-notice bk-notice--error" data-testid={T.cardNotice} role="alert" tabindex="-1" data-focus="notice">
        <span class="bk-notice__mark" aria-hidden="true">!</span>
        <span>{s.activateError}</span>
      </p>
    );
  }
  if (!s.notice) return null;
  return (
    <p key="notice" class="bk-notice" data-testid={T.cardNotice} tabindex="-1" data-focus="notice">
      <span class="bk-notice__mark" aria-hidden="true">
        <Icon name="check" size={16} stroke={2.5} />
      </span>
      <span>{s.notice}</span>
    </p>
  );
}

function ActionBar(s: State, a: Actions): Child {
  const card = s.cards[s.index];
  const active = card?.state === 'active';
  return (
    <div class="bk-actions" role="group" aria-label="Cards and visits">
      <button
        type="button"
        class="bk-icon"
        aria-label="Request a visit"
        aria-haspopup="dialog"
        data-testid={T.newBooking}
        data-focus="opener-new"
        onClick={() => a.openSheet('request', 'opener-new')}
      >
        <Icon name="plus" />
      </button>
      <button
        type="button"
        class="bk-icon bk-toggle"
        aria-label="All cards"
        aria-pressed={s.view === 'all' ? 'true' : 'false'}
        data-testid={T.allCards}
        data-focus="view-all"
        onClick={() => a.setView('all')}
      >
        <Icon name="stack" />
      </button>
      <button
        type="button"
        class="bk-icon bk-toggle"
        aria-label="One card"
        aria-pressed={s.view === 'one' ? 'true' : 'false'}
        data-testid={T.oneCard}
        data-focus="view-one"
        onClick={() => a.setView('one')}
      >
        <Icon name="one" />
      </button>
      <button
        type="button"
        class={cx('btn btn--primary bk-activate', active && 'is-active')}
        data-testid={T.activateCard}
        data-card-id={card?.id ?? null}
        disabled={!s.ready || !card || active || s.activating}
        aria-describedby={card ? 'bk-activate-for' : null}
        onClick={() => a.activate()}
      >
        {active ? <Icon name="check" size={18} stroke={2.5} /> : null}
        {active ? 'Card active' : s.activating ? 'Activating' : 'Activate card'}
      </button>
      {card ? (
        <span key="for" id="bk-activate-for" class="sr">
          {card.label} card
        </span>
      ) : null}
    </div>
  );
}

/* ---------------- sheets ---------------- */

/** Where what was sent went. Only the handoff page puts the desk on the same studio as this page. */
function demoWhere(noun: 'request' | 'message', shared: boolean): string {
  // Each window builds its own demo studio when it loads, so what is sent here lasts until the page reloads or closes.
  if (!shared) return keptOnThisPage(noun);
  return noun === 'request'
    ? 'Demo: it went to the demo front desk in this preview and nowhere else.'
    : 'Demo: message sent to the demo front desk in this preview and nowhere else.';
}

function SentBlock(sent: SentInfo, kind: 'request' | 'message', s: State, a: Actions): Child {
  const noun = kind === 'request' ? 'request' : 'message';
  return (
    <div
      key={`sent-${sent.requestId}-${sent.duplicate ? 'dup' : 'new'}`}
      class="bk-sent"
      data-testid={T.bookingSent}
      data-request-id={sent.requestId}
      data-duplicate={sent.duplicate ? 'true' : 'false'}
      data-settling={s.sentSettling ? 'true' : 'false'}
      data-shared={a.shared ? 'true' : 'false'}
    >
      <span class="bk-sent__mark" aria-hidden="true">
        <Icon name="check" size={22} stroke={2.5} />
      </span>
      <h3 class="bk-sent__title" tabindex="-1" data-focus="sent-title">
        {sent.duplicate ? 'Already sent' : kind === 'request' ? 'Request sent' : 'Message sent'}
      </h3>
      {sent.duplicate ? (
        <p key="dup" class="bk-sent__lead">
          You already sent this {noun}. It was not sent twice.
        </p>
      ) : kind === 'request' ? (
        <p key="new" class="bk-sent__lead">
          Request sent at {formatClock(sent.at)}. The studio will confirm by text or email.
        </p>
      ) : (
        <p key="new" class="bk-sent__lead">
          Message sent at {formatClock(sent.at)}. The studio will reply by text or email.
        </p>
      )}
      <dl class="bk-asked">
        {sent.lines.map((line) => (
          <div key={line.label} class="bk-asked__row">
            <dt>{line.label}</dt>
            <dd>{line.value}</dd>
          </div>
        ))}
      </dl>
      <p class="bk-fine bk-fine--demo">{demoWhere(noun, a.shared)}</p>
      <div class="bk-sent__actions">
        <button type="button" class="btn btn--primary btn--block" onClick={() => a.sentDone()}>
          Done
        </button>
        <button type="button" class="btn btn--block" onClick={() => (kind === 'request' ? a.requestAgain() : a.messageAgain())}>
          {kind === 'request' ? 'Send another request' : 'Write another message'}
        </button>
      </div>
    </div>
  );
}

function Step({ n, id, title, children }: { n: number; id: string; title: string; children?: Child }): Child {
  return (
    <section class="bk-step" aria-labelledby={id}>
      <h3 id={id} class="bk-step__title">
        <span class="bk-step__num" aria-hidden="true">
          {n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Tick({ on }: { on: boolean }): Child {
  return <span class={cx('bk-tick', on && 'is-on')} aria-hidden="true">{on ? <Icon name="check" size={16} stroke={2.75} /> : null}</span>;
}

function DetailsFields(s: State, a: Actions, prefix: string): Child {
  return [
    <div key={`${prefix}-name`} class="bk-field">
      <label class="bk-label" for={`${prefix}-name`}>
        Your name
      </label>
      <input
        id={`${prefix}-name`}
        class="bk-input"
        type="text"
        autocomplete="name"
        autocapitalize="words"
        enterkeyhint="next"
        data-testid={T.bookingName}
        value={s.name}
        onInput={(e: Event) => a.setName(inputValue(e))}
      />
    </div>,
    <div key={`${prefix}-contact`} class="bk-field">
      <label class="bk-label" for={`${prefix}-contact`}>
        Phone or email
      </label>
      <input
        id={`${prefix}-contact`}
        class="bk-input"
        type="text"
        inputmode="email"
        autocomplete="email"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="next"
        aria-describedby={`${prefix}-contact-hint`}
        data-testid={T.bookingContact}
        value={s.contact}
        onInput={(e: Event) => a.setContact(inputValue(e))}
      />
      <p id={`${prefix}-contact-hint`} class="bk-hint">
        So the studio can reply.
      </p>
    </div>,
  ];
}

function serviceMeta(service: Service): string {
  const base = `${formatLength(service.durationMin)} · ${service.price}`;
  return service.walkIn ? `${base} · No booking needed` : base;
}

/**
 * In place of WHO, WHEN, your details and REQUEST VISIT when the service chosen is walk-in: the
 * studio takes it without a booking, so there is no time to pick and nothing to request. The
 * open hours, when the page has them, and a way to ask the studio a question instead.
 */
function WalkInPanel(service: Service, s: State, a: Actions): Child {
  const studio = s.studio;
  return (
    <section key="walk-in" class="bk-walkin" aria-labelledby="bk-walkin-line" data-testid={T.walkIn} data-service-id={service.id}>
      <h3 id="bk-walkin-line" class="bk-walkin__line">
        {WALK_IN_LINE}
      </h3>
      {studio && studio.hours.length > 0 ? (
        <ul key="hours" class="bk-hours bk-walkin__hours" aria-label="Open hours">
          {studio.hours.map((row) => (
            <li key={row.days}>
              <span>{row.days}</span>
              <span>{row.time}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p class="bk-fine">A question before you come? Send the studio a message.</p>
      <button
        type="button"
        class="btn btn--block btn--tall"
        aria-haspopup="dialog"
        data-testid={T.walkInMessage}
        onClick={() => a.openMessage(null, service.id)}
      >
        Message the studio
      </button>
    </section>
  );
}

function RequestSheet(s: State, a: Actions): Child {
  const r = s.request;
  if (r.sent) return SentBlock(r.sent, 'request', s, a);
  const service = s.services.find((x) => x.id === r.serviceId) ?? null;
  return (
    <div key="form" class="bk-form" data-testid={T.bookingForm}>
      <p class="bk-lede">Pick what it is for and, if you like, a time. The studio confirms every request.</p>
      <Step n={1} id="bk-step-what" title="What for">
        <ul class="bk-options">
          {s.services.map((svc) => (
            <li key={svc.id}>
              <button
                type="button"
                class="bk-option"
                aria-pressed={svc.id === r.serviceId ? 'true' : 'false'}
                data-testid={T.serviceOption}
                data-service-id={svc.id}
                onClick={() => a.chooseService(svc.id)}
              >
                <span class="bk-option__text">
                  <span class="bk-option__name">{svc.name}</span>
                  <span class="bk-option__meta">{serviceMeta(svc)}</span>
                </span>
                <Tick on={svc.id === r.serviceId} />
              </button>
            </li>
          ))}
        </ul>
      </Step>
      {service?.walkIn ? WalkInPanel(service, s, a) : BookedSteps(s, a)}
    </div>
  );
}

/** WHO, WHEN, your details and REQUEST VISIT, for a service that is booked. */
function BookedSteps(s: State, a: Actions): Child {
  const r = s.request;
  const service = s.services.find((x) => x.id === r.serviceId) ?? null;
  const artists = service ? s.artists.filter((x) => service.artistIds.includes(x.id)) : [];
  const groups = r.slots ? groupSlots(r.slots, a.now()) : [];
  const nameOf = (id: string) => s.artists.find((x) => x.id === id)?.name ?? '';
  return [
    <Step n={2} id="bk-step-who" title="Who">
      {service ? (
        <ul key="artists" class="bk-options bk-options--compact">
          <li key="any">
            <button
              type="button"
              class="bk-option"
              aria-pressed={r.artistId === '' ? 'true' : 'false'}
              data-testid={T.artistOption}
              data-artist-id=""
              onClick={() => a.chooseArtist('')}
            >
              <span class="bk-option__text">
                <span class="bk-option__name">Any artist</span>
                <span class="bk-option__meta">Whoever has the time</span>
              </span>
              <Tick on={r.artistId === ''} />
            </button>
          </li>
          {artists.map((artist) => (
            <li key={artist.id}>
              <button
                type="button"
                class="bk-option"
                aria-pressed={r.artistId === artist.id ? 'true' : 'false'}
                data-testid={T.artistOption}
                data-artist-id={artist.id}
                onClick={() => a.chooseArtist(artist.id)}
              >
                <span class="bk-option__text">
                  <span class="bk-option__name">{artist.name}</span>
                  <span class="bk-option__meta">{artist.does}</span>
                </span>
                <Tick on={r.artistId === artist.id} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p key="wait" class="bk-wait">
          Choose what the visit is for first.
        </p>
      )}
    </Step>,
    <Step n={3} id="bk-step-when" title="When">
      {!service ? (
        <p key="wait" class="bk-wait">
          Open times show once you choose what it is for.
        </p>
      ) : r.slotsLoading && !r.slots ? (
        <p key="loading" class="bk-wait">
          Finding open times
        </p>
      ) : groups.length === 0 ? (
        <p key="none" class="bk-wait">
          No open times in the next week. Send the request anyway and the studio suggests one.
        </p>
      ) : (
        <div key="days" class="bk-days" aria-busy={r.slotsLoading ? 'true' : 'false'}>
          <p key="hint" class="bk-hint" aria-live="polite">
            {r.slotHint ?? 'Optional. Leave it open and the studio suggests a time.'}
          </p>
          {groups.map((group) => (
            <div key={group.day} class="bk-day">
              <h4 class="bk-day__title">{group.heading}</h4>
              <ul class="bk-slots">
                {group.slots.map((slot) => {
                  const on = slot.id === r.slotId;
                  return (
                    <li key={slot.id}>
                      <button
                        type="button"
                        class="bk-slot"
                        aria-pressed={on ? 'true' : 'false'}
                        data-testid={T.slotOption}
                        data-slot-id={slot.id}
                        onClick={() => a.chooseSlot(slot.id)}
                      >
                        <span class="bk-slot__time">
                          {on ? <Icon name="check" size={15} stroke={2.75} /> : null}
                          {formatClock(slot.startsAt)}
                        </span>
                        {r.artistId === '' ? <span class="bk-slot__who">with {nameOf(slot.artistId)}</span> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Step>,
    <Step n={4} id="bk-step-you" title="Your details">
      {DetailsFields(s, a, 'bk-req')}
      <div class="bk-field">
        <label class="bk-label" for="bk-req-note">
          Note <span class="bk-optional">(optional)</span>
        </label>
        <textarea
          id="bk-req-note"
          class="bk-input bk-input--area"
          rows="3"
          autocomplete="off"
          data-testid={T.bookingNote}
          value={r.note}
          onInput={(e: Event) => a.setNote(inputValue(e))}
        />
      </div>
    </Step>,
    <div key="send" class="bk-send">
      <p class="bk-fine">This sends a request. The studio confirms it before anything is booked. Nothing is charged.</p>
      {r.error ? (
        <p key="error" class="bk-error" data-testid={T.bookingError} role="alert" tabindex="-1" data-focus="form-error">
          <span class="bk-error__mark" aria-hidden="true">!</span>
          <span>{r.error}</span>
        </p>
      ) : null}
      <button
        type="button"
        class="btn btn--primary btn--block btn--tall"
        data-testid={T.requestBooking}
        disabled={r.sending}
        onClick={() => a.sendRequest()}
      >
        {r.sending ? 'Sending' : 'Request visit'}
      </button>
    </div>,
  ];
}

function MessageSheet(s: State, a: Actions): Child {
  const m = s.message;
  if (m.sent) return SentBlock(m.sent, 'message', s, a);
  // Written from a service (MESSAGE THE STUDIO beside the healed piercing check): it goes with the message.
  const about = m.aboutServiceId ? (s.services.find((x) => x.id === m.aboutServiceId) ?? null) : null;
  return (
    <div key="form" class="bk-form">
      <p class="bk-lede">Ask about a visit, aftercare or your cards.</p>
      {about ? (
        <p key="about" id="bk-msg-about" class="bk-about" data-service-id={about.id}>
          <span class="bk-about__label">About: </span>
          <span class="bk-about__name">{about.name}</span>
        </p>
      ) : null}
      <div class="bk-step bk-step--plain">
        {DetailsFields(s, a, 'bk-msg')}
        <div class="bk-field">
          <label class="bk-label" for="bk-msg-text">
            Message
          </label>
          <textarea
            id="bk-msg-text"
            class="bk-input bk-input--area"
            rows="4"
            autocomplete="off"
            data-testid={T.messageText}
            aria-describedby={about ? 'bk-msg-about' : null}
            value={m.text}
            onInput={(e: Event) => a.setMessageText(inputValue(e))}
          />
        </div>
      </div>
      <div class="bk-send">
        <p class="bk-fine">This sends a message to the studio. Nothing is booked or charged.</p>
        {m.error ? (
          <p key="error" class="bk-error" data-testid={T.bookingError} role="alert" tabindex="-1" data-focus="form-error">
            <span class="bk-error__mark" aria-hidden="true">!</span>
            <span>{m.error}</span>
          </p>
        ) : null}
        <button
          type="button"
          class="btn btn--primary btn--block btn--tall"
          data-testid={T.sendMessage}
          disabled={m.sending}
          onClick={() => a.sendMessage()}
        >
          {m.sending ? 'Sending' : 'Send message'}
        </button>
      </div>
    </div>
  );
}

function MoreSheet(s: State, a: Actions): Child {
  const studio = s.studio;
  return (
    <ul key="menu" class="bk-menu">
      <li>
        <button type="button" class="bk-menu__item" aria-haspopup="dialog" onClick={() => a.openSheet('request', null)}>
          <span class="bk-menu__icon" aria-hidden="true">
            <Icon name="plus" size={20} />
          </span>
          <span class="bk-menu__text">Request a visit</span>
          <Icon name="next" size={20} />
        </button>
      </li>
      <li>
        <button
          type="button"
          class="bk-menu__item"
          aria-expanded={s.moreOpen.hours ? 'true' : 'false'}
          aria-controls="bk-more-hours"
          onClick={() => a.toggleMore('hours')}
        >
          <span class="bk-menu__icon" aria-hidden="true">
            <Icon name="pin" size={20} />
          </span>
          <span class="bk-menu__text">Studio hours and address</span>
          <span class={cx('bk-menu__chev', s.moreOpen.hours && 'is-open')}>
            <Icon name="chevron" size={20} />
          </span>
        </button>
        {s.moreOpen.hours ? (
          <div key="hours" id="bk-more-hours" class="bk-menu__panel">
            {studio ? (
              <div key="info">
                <p class="bk-menu__strong">
                  {studio.name}, {studio.address}
                </p>
                <ul class="bk-hours">
                  {studio.hours.map((row) => (
                    <li key={row.days}>
                      <span>{row.days}</span>
                      <span>{row.time}</span>
                    </li>
                  ))}
                </ul>
                <p class="bk-hint">Demo studio details for this preview.</p>
              </div>
            ) : (
              <p key="none">Studio details did not load.</p>
            )}
          </div>
        ) : null}
      </li>
      <li>
        <button
          type="button"
          class="bk-menu__item"
          aria-expanded={s.moreOpen.about ? 'true' : 'false'}
          aria-controls="bk-more-about"
          onClick={() => a.toggleMore('about')}
        >
          <span class="bk-menu__icon" aria-hidden="true">
            <Icon name="info" size={20} />
          </span>
          <span class="bk-menu__text">About these cards</span>
          <span class={cx('bk-menu__chev', s.moreOpen.about && 'is-open')}>
            <Icon name="chevron" size={20} />
          </span>
        </button>
        {s.moreOpen.about ? (
          <div key="about" id="bk-more-about" class="bk-menu__panel">
            <p>UPLIFT cards hold prepaid credit that you can spend on tattoo and piercing services at the studio. In this demo nothing is charged and no card is activated anywhere else.</p>
          </div>
        ) : null}
      </li>
    </ul>
  );
}

const SHEET_TITLE = { more: 'More', request: 'Request a visit', message: 'Message the studio' } as const;

function Sheet(s: State, a: Actions): Child {
  const kind = s.sheet;
  if (!kind) return null;
  return (
    <div key={`layer-${kind}`} class="bk-layer">
      <div class="bk-scrim" aria-hidden="true" onClick={() => a.closeSheet()} />
      <section
        class={cx('bk-sheet', `bk-sheet--${kind}`)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bk-sheet-title"
        onKeyDown={a.sheetKey}
      >
        <header class="bk-sheet__head">
          <button type="button" class="bk-round" aria-label="Close" data-testid={T.closeSheet} onClick={() => a.closeSheet()}>
            <Icon name="close" />
          </button>
          <h2 id="bk-sheet-title" class="bk-sheet__title" tabindex="-1" data-focus="sheet-title">
            {SHEET_TITLE[kind]}
          </h2>
          <span class="bk-demo bk-demo--sheet">Demo</span>
        </header>
        <div class="bk-sheet__body" data-scroll="">
          {kind === 'request' ? RequestSheet(s, a) : kind === 'message' ? MessageSheet(s, a) : MoreSheet(s, a)}
        </div>
      </section>
    </div>
  );
}

/* ---------------- page ---------------- */

export function drawPage(s: State, a: Actions): Child {
  const open = s.sheet !== null;
  return (
    <main
      class="bk"
      data-testid={T.surface}
      data-surface="booking"
      data-ready={s.ready ? 'true' : 'false'}
      data-view={s.view}
      data-sheet={s.sheet ?? ''}
      onKeyDown={a.rootKey}
    >
      <div key="col" class="bk-col">
        <div key="page" class="bk-page" inert={open} data-scroll={open ? null : ''}>
          {TopBar(s, a)}
          {Summary(s)}
          {Brand(s)}
          {s.view === 'all' && s.cards.length > 0 ? CardList(s, a) : Carousel(s, a)}
          {Notice(s)}
          <div key="spacer" class="bk-spacer" />
          {ActionBar(s, a)}
        </div>
        {Sheet(s, a)}
      </div>
      <p key="live" class="sr" aria-live="polite" aria-atomic="true">
        {s.announce}
      </p>
    </main>
  );
}
