/**
 * The DOM contract: stable hooks that views must render and that browser tests rely on.
 *
 * Put `data-testid={TID.x}` on the element described. Layout, tag names and class names are
 * free to change; these hooks are not. Where an entry says "data-…", add that attribute too.
 */
export const TID = {
  /* ---- shell ---- */
  /** Root of one mounted workspace. data-view = current view, data-role = staff|owner, data-ready = true|false. */
  shell: 'shell',
  /** Quiet, always-present "demo data" mark. */
  demoMark: 'demo-mark',
  /** Everyday navigation container. Never contains SYSTEM. */
  nav: 'nav',
  /** One per everyday view: nav-today, nav-calendar, nav-inbox, nav-review. aria-current="page" on the active one. */
  navItem: (view: string) => `nav-${view}`,
  /** Owner-only entry to SYSTEM. Not rendered at all for staff. Must not be inside `nav`. */
  systemEntry: 'system-entry',
  /** Polite live region. */
  live: 'live',
  /** The `<main>` of the current view. data-view. Its heading has data-focus="view-heading". */
  view: 'view',

  /* ---- UPLIFT AI ---- */
  /** The small cloud button at the top right. data-ai = ready|thinking|busy|unavailable. */
  cloud: 'cloud',
  /** The bottom dock that holds the composer. */
  dock: 'dock',
  /** The composer textarea. Blank: no placeholder text. data-focus="composer". */
  composer: 'composer',
  /** Sends the composer text. */
  composerSend: 'composer-send',
  /** Asks for a factual brief and suggested next step about the open item (or Today). */
  askBrief: 'ask-brief',
  /** One per question. data-status = thinking|answered|busy|unavailable, data-turn-id. */
  turn: 'ai-turn',
  /** One per fact in an answer. */
  fact: 'ai-fact',
  /** A fact's or draft's source reference. data-evidence-id. */
  source: 'ai-source',
  /** The "evidence missing" block of an answer. */
  missing: 'ai-missing',
  /** The suggestion block. data-draft-status = draft|queued. Shows the word "Draft". */
  draft: 'draft',
  /** The editable draft textarea. */
  draftText: 'draft-text',
  /** Puts the draft in Review. */
  queueDraft: 'queue-draft',
  /** Retry after busy/unavailable. */
  retryTurn: 'retry-turn',
  /** Provider state line (label and ready/busy/unavailable). */
  provider: 'provider',
  /** Line under the composer when the provider is busy or unavailable. */
  dockState: 'dock-state',
  /** Line under the composer saying why the last question or GET ANSWER was held (UPLIFT AI is still answering). */
  dockNotice: 'dock-notice',
  /** Answers to questions asked with no item open. Rendered at the end of the current view. */
  deskAnswers: 'desk-answers',

  /* ---- Today ---- */
  /** The next visit block. data-visit-id, data-timing = arrived|late|due|later. */
  nextVisit: 'next-visit',
  /**
   * Check-in button for a visit. data-visit-id, and data-press-key = place:check-in:visitId
   * (place = today-next | calendar | visit-page; see store.ts, visitPressKey).
   */
  checkIn: 'check-in',
  /**
   * NOT HERE YET on a checked-in visit: takes the check-in back (a Brain record, not a booking edit).
   * data-visit-id, and data-press-key = place:not-here:visitId (place = today-here | calendar | visit-page).
   */
  notHereYet: 'not-here-yet',
  /**
   * Beside a visit's CHECK IN or NOT HERE YET: says a press there was held as part of a double press
   * although it may have been meant, and what to do. data-visit-id.
   */
  heldPress: 'held-press',
  /** The newest intake block on Today. data-event-id. */
  newestIntake: 'newest-intake',
  /** Goes to Inbox. */
  openInbox: 'open-inbox',
  /** OPEN CALENDAR on Today, in place of CHECK IN once everyone booked today is in. Goes to Calendar. */
  openCalendar: 'open-calendar',
  /** Goes to Review. Shows how many drafts are waiting. */
  openReview: 'open-review',
  /** One per connection problem that affects the work. data-state = stale|offline|unknown. */
  notice: 'notice',
  /** Empty-state block of a view or section. */
  empty: 'empty',

  /* ---- lists ---- */
  /** A visit in any list. data-visit-id, data-status = expected|arrived|done. */
  visitRow: 'visit-row',
  /** An intake event in any list. data-event-id, data-channel, data-unseen = true|false. */
  intakeRow: 'intake-row',

  /* ---- item in context ---- */
  /** The open item. data-item-id, data-kind = event|visit. Its heading has data-focus="item-heading". */
  item: 'item',
  /** Closes the open item. */
  itemClose: 'item-close',
  /** The demo line drawing standing in for a photo. Carries a visible "Demo photo" mark. */
  photo: 'photo',
  /** Channel, time, source ID and checked time of an event or record. */
  provenance: 'provenance',
  /** The linked visit shown beside an event. data-visit-id. */
  linkedVisit: 'linked-visit',
  /** Opens the linked visit as the item. */
  openVisit: 'open-visit',
  /** "Possible duplicate — not merged" block. */
  duplicate: 'duplicate',
  /**
   * "Same phone as …, not linked": a client record holds the handle of an arrival that is not linked
   * to one. One child per record, data-person-id. A possible match for a person to decide; never a link.
   */
  handleMatch: 'handle-match',

  /* ---- Review ---- */
  /** A proposal in a list. data-proposal-id, data-status. */
  proposalRow: 'proposal-row',
  /** The open proposal. data-proposal-id, data-status. Its heading has data-focus="proposal-heading". */
  proposal: 'proposal',
  /** Who proposed it. */
  proposedBy: 'proposed-by',
  /** Where it came from. */
  proposalSource: 'proposal-source',
  approve: 'approve',
  returnIt: 'return',
  dismiss: 'dismiss',
  /** Optional note for the reviewer's decision. */
  reviewNote: 'review-note',
  /** Text saying nothing was sent. */
  noEffect: 'no-effect',
  /** Owner-only: opens the proposal's source in SYSTEM. Not rendered for staff. */
  inspectSource: 'inspect-source',
  /** Editable text of a returned proposal, and its re-queue button. */
  returnedText: 'returned-text',
  requeue: 'requeue',

  /* ---- SYSTEM (owner only) ---- */
  /** The expandable map. */
  systemMap: 'system-map',
  /** A device node. data-device-id, data-state = connected|stale|offline|unknown. */
  device: 'device',
  /** A connection node. data-connection-id, data-state. */
  connection: 'connection',
  /** Expand/collapse control of a node. aria-expanded. */
  nodeToggle: 'node-toggle',
  /** Measured CPU / memory / swap, or the words that nothing was measured. data-measured = true|false. */
  metrics: 'metrics',
  /** Jobs and queue of a device. */
  jobs: 'jobs',
  /** A relationship line. data-verified = true|false. */
  relationship: 'relationship',
  /** Intake grouped by channel. data-channel = text|photo|mail|dm|booking. */
  channelFeed: 'channel-feed',
  /** An event inside SYSTEM. data-event-id, data-focused = true|false. */
  systemEvent: 'system-event',
  /** The guide titled "RECONNECT GUIDE". It is text, not a control that reconnects. */
  reconnectGuide: 'reconnect-guide',
  /** Integration label. Text is exactly CONNECTED, DEMO or BLOCKED. */
  integration: 'integration',
  /** Brain layer summary incl. the owner-financial count. */
  brainLayers: 'brain-layers',
} as const;

/** Elements that receive focus on request carry `data-focus` with one of these values. */
export const FOCUS = {
  composer: 'composer',
  viewHeading: 'view-heading',
  itemHeading: 'item-heading',
  /** The newest AI turn. Scrolled into view when a question is asked; not focused. */
  answer: 'answer',
  proposalHeading: 'proposal-heading',
} as const;

/**
 * Hooks for the surfaces outside the desk workspace: the public website, the booking page
 * (with the customer's prepaid cards) and the artist calendar. Same rules as `TID`.
 */
export const SURFACE_TID = {
  /* ---- shared ---- */
  /** Root of a mounted surface. data-surface = website|booking|artist, data-ready = true|false. */
  surface: 'surface',
  /** Visible "demo" mark on every surface. */
  surfaceDemo: 'surface-demo',

  /* ---- website ---- */
  /** Goes to the booking page. Every "Book a visit" control carries it. */
  bookVisit: 'book-visit',
  /** A service on the website. data-service-id. */
  siteService: 'site-service',
  /** An artist on the website. data-artist-id. */
  siteArtist: 'site-artist',
  siteHours: 'site-hours',
  siteAftercare: 'site-aftercare',
  /**
   * A walk-in service, on the website's service row and on the booking page's visit request once
   * it is chosen: "No booking needed: come by during open hours.", in place of BOOK, WHO, WHEN and
   * REQUEST VISIT. data-service-id.
   */
  walkIn: 'walk-in',
  /** Beside it, MESSAGE THE STUDIO: opens the booking page's message form, about that service ("About: …", .bk-about). */
  walkInMessage: 'walk-in-message',

  /* ---- booking page: cards ---- */
  /** "0 of 5 cards active, $0.00 to spend". data-active, data-total, data-spendable-cents. */
  cardSummary: 'card-summary',
  /** The spendable amount near the wordmark. */
  spendable: 'spendable',
  /** One card. data-card-id, data-state = locked|active, data-current = true|false. */
  card: 'card',
  /** Previous / next card, and one dot per card (aria-current on the current one). */
  cardPrev: 'card-prev',
  cardNext: 'card-next',
  cardDot: 'card-dot',
  /** Activates the current card (demo only). Disabled or absent once it is active. */
  activateCard: 'activate-card',
  /** Text shown after activating: says nothing was charged. */
  cardNotice: 'card-notice',
  /** Shows all cards as a list / back to one card. */
  allCards: 'all-cards',
  oneCard: 'one-card',

  /* ---- booking page: request a visit ---- */
  /** The "+" control that opens the booking request. */
  newBooking: 'new-booking',
  bookingForm: 'booking-form',
  /** A service choice. data-service-id, aria-pressed or checked. */
  serviceOption: 'service-option',
  /** An artist choice. data-artist-id ("" = any). */
  artistOption: 'artist-option',
  /** An open time. data-slot-id. */
  slotOption: 'slot-option',
  bookingName: 'booking-name',
  bookingContact: 'booking-contact',
  bookingNote: 'booking-note',
  /** Sends the request. */
  requestBooking: 'request-booking',
  /**
   * Confirmation after sending. data-request-id, data-duplicate = true|false. Says a person confirms it.
   * data-shared = true|false: false when the page is alone in its own window, so it says the request
   * stays there. data-settling = true|false: true for a moment after it appears, while its buttons
   * ignore the second click of a double-click.
   */
  bookingSent: 'booking-sent',
  /** A plain-words problem with the form. */
  bookingError: 'booking-error',
  /** Message the studio: open, text field, send. */
  messageStudio: 'message-studio',
  messageText: 'message-text',
  sendMessage: 'send-message',
  /** Closes a sheet (the X). */
  closeSheet: 'close-sheet',

  /* ---- artist calendar ---- */
  /** Choose whose calendar: one per artist, data-artist, aria-pressed. */
  artistPicker: 'artist-picker',
  /** The next client block at the top. data-visit-id ("" when none). */
  artistNext: 'artist-next',
  /** A visit on the artist's day. data-visit-id, data-status = expected|arrived|done. */
  artistVisit: 'artist-visit',
  /** Something that arrived for one of the artist's visits. data-event-id. */
  artistArrival: 'artist-arrival',
  /** A handoff note to this artist. data-handoff-id. */
  artistHandoff: 'artist-handoff',
  /** A free stretch of the day. */
  freeBlock: 'free-block',
  /** The line that marks the current time. */
  nowLine: 'now-line',
  /** Note to the desk about a visit: field and save. */
  artistNoteField: 'artist-note-field',
  artistNoteSave: 'artist-note-save',
  /**
   * Says a note was saved. data-record-id, data-shared = true|false: false when the calendar is alone
   * in its own window, so it says the note stays there instead of saying the desk sees it.
   */
  artistNoteSaved: 'artist-note-saved',
} as const;
