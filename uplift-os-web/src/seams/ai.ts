/**
 * UPLIFT AI seam — produce a sourced answer and, when there is enough evidence, a draft.
 *
 * A provider can only read through the Brain and Motherboard ports it is handed, with the
 * `assistant` purpose. It has no way to send, charge, reschedule, restart or reconnect:
 * the port returns text and evidence, nothing else.
 */
import type { Stamp } from '../core/time.ts';
import type { DataMode, EvidenceRef, Integration, Role } from '../core/types.ts';

export type ProviderStatus = 'ready' | 'busy' | 'unavailable';

/** The words sent when someone asks for a factual brief and next step instead of typing a question. */
export const BRIEF_ASK = 'Brief and next step';

/*
 * A check-in is made in UPLIFT OS and kept on the visit record in Brain; the visit record itself
 * comes from the booking app, which is never changed. So "checked in at …" cites the check-in, not
 * the booking app: evidence of kind CHECK_IN_KIND, ID checkInRefId(visit), source CHECK_IN_SOURCE,
 * seen at the check-in time. It points at the visit record's check-in, so it resolves to that record.
 */
export const CHECK_IN_KIND = 'check-in';
export const CHECK_IN_SOURCE = 'Check-in in UPLIFT OS';
const CHECK_IN_SUFFIX = ':check-in';

/** "apt_1100_okafor:check-in" */
export function checkInRefId(visitId: string): string {
  return `${visitId}${CHECK_IN_SUFFIX}`;
}

/** The visit a check-in reference is about, or null when the ID is not one. */
export function visitOfCheckInRef(id: string): string | null {
  return id.endsWith(CHECK_IN_SUFFIX) && id.length > CHECK_IN_SUFFIX.length ? id.slice(0, -CHECK_IN_SUFFIX.length) : null;
}

export interface ProviderState {
  id: string;
  label: string;
  status: ProviderStatus;
  checkedAt: Stamp;
  integration: Integration;
  /** Plain words about what this provider is. */
  note: string;
}

/** One factual statement and the evidence that supports it. Never empty of evidence. */
export interface Fact {
  text: string;
  evidenceIds: string[];
}

export type DraftKind = 'reply' | 'handoff' | 'note';

/** A suggestion is always a draft. It becomes a proposal only when a person queues it. */
export interface Suggestion {
  kind: DraftKind;
  title: string;
  /** The suggested next step in one sentence. */
  nextStep: string;
  /** The draft text a person can edit. */
  text: string;
  /** Who the draft would be for, in plain words. Nothing is addressed or sent by this build. */
  audience: string;
  status: 'draft';
}

export interface AiAnswer {
  id: string;
  /** Event or appointment the question was about; null when asked about Today as a whole. */
  aboutItemId: string | null;
  ask: string;
  facts: Fact[];
  /** Evidence that would be needed but was not found, in plain words. */
  missing: string[];
  /** Null when there is not enough evidence to suggest anything. */
  suggestion: Suggestion | null;
  evidence: EvidenceRef[];
  provider: ProviderState;
  createdAt: Stamp;
  mode: DataMode;
}

export interface AiRequest {
  role: Role;
  aboutItemId: string | null;
  text: string;
}

export type AiResult =
  | { ok: true; answer: AiAnswer }
  | { ok: false; reason: 'busy' | 'unavailable'; provider: ProviderState };

export interface AiPort {
  state(): Promise<ProviderState>;
  ask(request: AiRequest): Promise<AiResult>;
}
