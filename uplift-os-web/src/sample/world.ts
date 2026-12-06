/**
 * The demo world: one demo studio behind every surface mounted on the page — the desk on a
 * computer and on an iPhone, the artist calendar, the website and the booking page. They
 * share these sample ports, so a check-in at the desk shows on the artist's calendar and a
 * request from the booking page arrives in Today.
 *
 * A live build would construct the ports from real adapters instead and would have no
 * equivalent of this file.
 */
import type { Stamp } from '../core/time.ts';
import type { Ports } from '../core/store.ts';
import type { ReviewBook } from '../core/review-book.ts';
import { createReviewBook } from '../core/review-book.ts';
import type { Proposal } from '../core/workspace.ts';
import type { ProviderStatus } from '../seams/ai.ts';
import type { BookingPort } from '../seams/booking.ts';
import type { BrainPort } from '../seams/brain.ts';
import type { DeliveryOutcome } from '../seams/motherboard.ts';
import { createBlockedOutbound } from '../seams/outbound.ts';
import type { Scenario } from './data.ts';
import { buildDataset } from './data.ts';
import { createSampleAi } from './sample-ai.ts';
import { createSampleBooking } from './sample-booking.ts';
import { createSampleBrain } from './sample-brain.ts';
import { createSampleMotherboard } from './sample-motherboard.ts';

// The composition root (mount.ts, main.ts, surfaces) reaches demo data only through this file.
export type { Scenario } from './data.ts';
export { DEMO_OWNER, DEMO_STAFF, SCENARIOS } from './data.ts';
export { ARTIST_NAMES } from './sample-booking.ts';

export interface DemoWorldOptions {
  scenario: Scenario;
  aiStatus?: ProviderStatus;
  /** Milliseconds the demo provider takes to answer. */
  aiDelayMs?: number;
}

/** What changed in Brain, so every screen on this studio can refresh. */
export type WorldChange = 'visits' | 'records' | 'decisions';

export interface DemoWorld {
  scenario: Scenario;
  ports: Ports;
  /** The customer booking app (website and booking page). */
  booking: BookingPort;
  /** The review queue every workspace on this studio shares. */
  review: ReviewBook;
  now: () => Stamp;
  /** The proposals waiting when the studio opens (also in `review`). */
  proposals: Proposal[];
  /** Be told when Brain changes. */
  onChange(listener: (change: WorldChange) => void): () => void;
  /**
   * Deliver the demo photo through the studio-line connection. Safe to call again: same source ID.
   * Delivers nothing, and returns no outcome, in a scenario where it does not come through.
   */
  deliverPhoto(): DeliveryOutcome[];
  /** Why the photo does not come through in this scenario; null when it does. */
  photoHeld: string | null;
  setAiStatus(status: ProviderStatus): void;
  getAiStatus(): ProviderStatus;
  setAiDelay(ms: number): void;
}

export function createDemoWorld(options: DemoWorldOptions): DemoWorld {
  const data = buildDataset(options.scenario);
  const now = () => data.now;
  let aiStatus: ProviderStatus = options.aiStatus ?? 'ready';
  let aiDelayMs = options.aiDelayMs ?? 900;
  const changeListeners = new Set<(change: WorldChange) => void>();

  function emit(change: WorldChange): void {
    for (const listener of Array.from(changeListeners)) listener(change);
  }

  const sampleBrain = createSampleBrain({ records: data.records, now });
  // Same Brain, with a change signal after each write.
  const brain: BrainPort = {
    query: (query) => sampleBrain.query(query),
    busyTimes: (query) => sampleBrain.busyTimes(query),
    stats: (role) => sampleBrain.stats(role),
    async ingest(record) {
      const outcome = await sampleBrain.ingest(record);
      if (outcome.outcome === 'added' || outcome.outcome === 'possible-duplicate') emit('records');
      return outcome;
    },
    async checkIn(input) {
      const updated = await sampleBrain.checkIn(input);
      if (updated) emit('visits');
      return updated;
    },
    async undoCheckIn(input) {
      const result = await sampleBrain.undoCheckIn(input);
      // One signal: every screen reloads the visits, and with them the decision that explains the change.
      if (result) emit('visits');
      return result;
    },
    async recordDecision(input) {
      const record = await sampleBrain.recordDecision(input);
      emit('decisions');
      return record;
    },
  };
  const motherboard = createSampleMotherboard({
    deliveries: data.deliveries,
    devices: data.devices,
    connections: data.connections,
    relationships: data.relationships,
    now,
  });
  const ai = createSampleAi({
    brain,
    motherboard,
    now,
    status: () => aiStatus,
    delayMs: () => aiDelayMs,
    scripts: data.scripts,
    serviceScripts: data.serviceScripts,
    connectionWords: data.connectionWords,
  });
  const outbound = createBlockedOutbound();
  // The booking page is handed busy times alone: it has no way to ask Brain for a record.
  const booking = createSampleBooking({ brain: { busyTimes: (query) => brain.busyTimes(query) }, motherboard, now });
  const review = createReviewBook(data.proposals);

  return {
    scenario: options.scenario,
    ports: { brain, motherboard, ai, outbound },
    booking,
    review,
    now,
    proposals: data.proposals,
    photoHeld: data.photoHeld,
    onChange(listener) {
      changeListeners.add(listener);
      return () => {
        changeListeners.delete(listener);
      };
    },
    deliverPhoto() {
      const outcomes: DeliveryOutcome[] = [];
      for (let i = 0; i < data.photoDeliveries; i++) outcomes.push(motherboard.deliver(data.photo));
      return outcomes;
    },
    setAiStatus(status) {
      aiStatus = status;
    },
    getAiStatus() {
      return aiStatus;
    },
    setAiDelay(ms) {
      aiDelayMs = ms;
    },
  };
}
