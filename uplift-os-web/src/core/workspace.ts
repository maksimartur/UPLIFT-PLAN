/**
 * Workspace state — what the screens render. Views read `AppState` and call store actions;
 * they never talk to Brain, Motherboard or UPLIFT AI directly.
 */
import type { Stamp } from './time.ts';
import type { Actor, DataMode, EvidenceRef, Role } from './types.ts';
import type { AppointmentRecord, BrainStats, HandoffRecord, PersonRecord } from '../seams/brain.ts';
import type { ConnectionNotice, IntakeEvent, SystemMap } from '../seams/motherboard.ts';
import type { AiAnswer, DraftKind, ProviderState } from '../seams/ai.ts';

/** Everyday views plus the owner-only SYSTEM view. */
export type View = 'today' | 'calendar' | 'inbox' | 'review' | 'system';

export const EVERYDAY_VIEWS: View[] = ['today', 'calendar', 'inbox', 'review'];

/**
 * draft     — exists only beside the item; nobody else sees it
 * queued    — a person put it in Review
 * approved  — a reviewer approved it (in this build nothing is sent)
 * returned  — a reviewer sent it back to the proposer with a note
 * dismissed — a reviewer closed it without action
 */
export type DraftStatus = 'draft' | 'queued' | 'approved' | 'returned' | 'dismissed';

export type ReviewAction = 'approve' | 'return' | 'dismiss';

export interface ProposalStep {
  at: Stamp;
  by: Actor;
  action: 'drafted' | 'edited' | 'queued' | 'approved' | 'returned' | 'dismissed';
  note: string | null;
}

/** A draft a person has put forward for review. */
export interface Proposal {
  id: string;
  title: string;
  kind: DraftKind;
  /** Who it would be for, in plain words. Nothing is addressed or sent by this build. */
  audience: string;
  nextStep: string;
  /** The text as it stands now. */
  text: string;
  /** What UPLIFT AI first drafted; null when a person wrote it. */
  aiText: string | null;
  /** True when a person changed the AI text before queueing. */
  edited: boolean;
  status: DraftStatus;
  /** The person who queued it. Always a person, never UPLIFT AI. */
  proposedBy: Actor;
  /** Provider label when UPLIFT AI drafted it. */
  draftedWith: string | null;
  /** The Motherboard event it came from, when there is one. */
  sourceEventId: string | null;
  /** Plain words for where it came from, e.g. "Text message, studio line, 10:44 AM". */
  sourceLabel: string;
  evidence: EvidenceRef[];
  missing: string[];
  history: ProposalStep[];
  /** This build has no outbound path, so the only possible value is `none`. */
  externalEffects: 'none';
  mode: DataMode;
}

/** One question to UPLIFT AI and what came back. Shown inline beside the item it is about. */
export interface AiTurn {
  id: string;
  aboutItemId: string | null;
  ask: string;
  askedAt: Stamp;
  askedBy: Actor;
  /** `thinking` while the provider works; `busy`/`unavailable` when it could not answer. */
  status: 'thinking' | 'answered' | 'busy' | 'unavailable';
  answer: AiAnswer | null;
  provider: ProviderState | null;
  /** The suggestion text as edited by staff. Empty when the answer has no suggestion. */
  draftText: string;
  /** `none` = no suggestion. `draft` = editable. `queued` = in Review as `proposalId`. */
  draftStatus: 'none' | 'draft' | 'queued';
  proposalId: string | null;
  /**
   * True when queueing found the same draft (same source, same text) already waiting in Review:
   * nothing new was queued and `proposalId` names the proposal that was already there.
   */
  alreadyQueued?: boolean;
}

/** A person record that might be the same person as another. Shown, never merged. */
export interface DuplicateHint {
  record: PersonRecord;
  reason: string;
}

/** Everything known about the item that is open, gathered from Brain and Motherboard. */
export interface ItemContext {
  id: string;
  kind: 'event' | 'visit';
  /** The intake event, when the item is one. */
  event: IntakeEvent | null;
  /** The visit itself, or the visit an event is linked to. */
  visit: AppointmentRecord | null;
  person: PersonRecord | null;
  /**
   * When an arrival is not linked to a client record: the client records that hold the same
   * handle (phone, mail, account), looked up in Brain by the desk. Shown as a possible match for a
   * person to decide on; the arrival is never linked because of it.
   */
  handleMatches: PersonRecord[];
  /** Other arrivals linked to the same visit or person, newest first. */
  relatedEvents: IntakeEvent[];
  handoffs: HandoffRecord[];
  duplicates: DuplicateHint[];
}

export interface AppState {
  /** False until the first load from the ports has finished. */
  ready: boolean;
  role: Role;
  viewer: Actor;
  mode: DataMode;
  now: Stamp;

  view: View;
  /** Event or appointment open in context; null when nothing is open. */
  itemId: string | null;
  item: ItemContext | null;
  /** Proposal open in Review. */
  proposalId: string | null;

  /** Today's visits by start time. */
  visits: AppointmentRecord[];
  /** Intake, newest first, one row per source ID. */
  events: IntakeEvent[];
  /** Events that arrived while the workspace was open and have not been opened yet. */
  unseenEventIds: string[];
  notices: ConnectionNotice[];
  proposals: Proposal[];

  turns: AiTurn[];
  composerText: string;
  provider: ProviderState | null;

  /** Owner only. Null for staff — the data is never loaded, not just hidden. */
  system: SystemMap | null;
  brainStats: BrainStats | null;
  /** Event to show in SYSTEM after "inspect source". */
  systemFocusEventId: string | null;
  /** Open/closed state of expandable parts, by ID. */
  expanded: Record<string, boolean>;

  /** Text for the polite live region (screen readers). */
  announcement: string;
  /**
   * A CHECK IN or NOT HERE YET that was held as part of a double press although it may have been
   * meant: shown beside that visit's control and said aloud. Cleared by the next press that goes
   * through, or by moving to another view or item.
   */
  heldPress: { visitId: string; text: string } | null;
  /**
   * Why the last question or GET ANSWER was held (UPLIFT AI is still answering, or a double press
   * with a question typed). Shown in the dock and said aloud. Cleared by the next input, when an
   * answer arrives, or by moving to another view or item.
   */
  dockNotice: string | null;
  /** Attempts recorded by the outbound seam. Stays 0. */
  outboundAttempts: number;
}

/**
 * Things a view can ask to be focused after the next render.
 *
 * `after-check-in`: the pressed CHECK IN disappears once the visit is checked in, so focus moves
 * to the CHECK IN that took its place, or to the view heading when none is left.
 * `after-not-here`: the pressed NOT HERE YET disappears once the check-in is taken back, so focus
 * moves to that visit's CHECK IN where the view shows one, or to the heading.
 */
export type FocusTarget = 'composer' | 'view-heading' | 'item-heading' | 'answer' | 'proposal-heading' | 'after-check-in' | 'after-not-here';
