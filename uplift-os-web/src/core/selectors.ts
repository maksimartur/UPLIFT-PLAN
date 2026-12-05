/**
 * Read-only helpers over AppState. Views use these instead of re-deriving the same answers.
 */
import type { Stamp } from './time.ts';
import { minutesBetween } from './time.ts';
import type { ConnState, Role } from './types.ts';
import type { AiTurn, AppState, Proposal, View } from './workspace.ts';
import type { AppointmentRecord } from '../seams/brain.ts';
import type { Channel, IntakeEvent } from '../seams/motherboard.ts';

/** A visit is still "next" for an hour after its start if nobody has checked in. */
const LATE_GRACE_MIN = 60;
/** "Due" means it starts within this many minutes. */
const DUE_WINDOW_MIN = 20;

/** How a visit stands against the clock. */
export type VisitTiming = 'arrived' | 'late' | 'due' | 'later' | 'done';

export function visitTiming(visit: AppointmentRecord, now: Stamp): VisitTiming {
  if (visit.status === 'arrived') return 'arrived';
  if (visit.status === 'done') return 'done';
  const untilStart = minutesBetween(now, visit.startsAt);
  if (untilStart < 0) return 'late';
  if (untilStart <= DUE_WINDOW_MIN) return 'due';
  return 'later';
}

/** The visit the desk should be looking at: the earliest one nobody has checked in. */
export function nextVisit(state: AppState): AppointmentRecord | null {
  for (const visit of state.visits) {
    if (visit.status !== 'expected') continue;
    if (minutesBetween(visit.startsAt, state.now) > LATE_GRACE_MIN) continue;
    return visit;
  }
  return null;
}

/** Visits after the next one, in time order, plus anyone already checked in. */
export function otherVisits(state: AppState): AppointmentRecord[] {
  const next = nextVisit(state);
  return state.visits.filter((v) => v.id !== next?.id);
}

export function newestEvent(state: AppState): IntakeEvent | null {
  return state.events[0] ?? null;
}

export function isUnseen(state: AppState, eventId: string): boolean {
  return state.unseenEventIds.includes(eventId);
}

/**
 * Proposals waiting for a reviewer, oldest first so the longest wait is on top.
 *
 * Stamps carry only the minute, so two drafts queued in the same minute tie on time. Proposals
 * are held newest first (see ReviewBook.all and the store), so of two that tie, the one held
 * further down was queued earlier and goes on top.
 */
export function queuedProposals(state: AppState): Proposal[] {
  return state.proposals
    .map((proposal, held) => ({ proposal, held, at: lastQueuedAt(proposal) }))
    .filter((entry) => entry.proposal.status === 'queued')
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : b.held - a.held))
    .map((entry) => entry.proposal);
}

/** Proposals sent back to the person looking. */
export function returnedToViewer(state: AppState): Proposal[] {
  return state.proposals.filter((p) => p.status === 'returned' && p.proposedBy.id === state.viewer.id);
}

/** Proposals a reviewer has finished with (approved, dismissed, or returned to someone else). */
export function closedProposals(state: AppState): Proposal[] {
  return state.proposals.filter((p) => p.status === 'approved' || p.status === 'dismissed' || (p.status === 'returned' && p.proposedBy.id !== state.viewer.id));
}

export function lastQueuedAt(proposal: Proposal): Stamp {
  for (let i = proposal.history.length - 1; i >= 0; i--) {
    if (proposal.history[i]!.action === 'queued') return proposal.history[i]!.at;
  }
  return proposal.history[0]?.at ?? '';
}

export function openProposal(state: AppState): Proposal | null {
  return state.proposals.find((p) => p.id === state.proposalId) ?? null;
}

/** AI turns about the open item (or about Today when nothing is open), oldest first. */
export function turnsFor(state: AppState, itemId: string | null): AiTurn[] {
  return state.turns.filter((t) => t.aboutItemId === itemId);
}

export function eventsByChannel(events: IntakeEvent[], channel: Channel): IntakeEvent[] {
  return events.filter((e) => e.channel === channel);
}

export function canSee(view: View, role: Role): boolean {
  return view !== 'system' || role === 'owner';
}

/** True while UPLIFT AI is working on at least one question. */
export function aiThinking(state: AppState): boolean {
  return state.turns.some((t) => t.status === 'thinking');
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  text: 'Text',
  photo: 'Photo',
  mail: 'Mail',
  dm: 'DM',
  booking: 'Booking',
};

export const CHANNEL_PLURAL: Record<Channel, string> = {
  text: 'Texts',
  photo: 'Photos',
  mail: 'Mail',
  dm: 'DMs',
  booking: 'Booking events',
};

export const STATE_LABEL: Record<ConnState, string> = {
  connected: 'Connected',
  stale: 'Stale',
  offline: 'Offline',
  unknown: 'Unknown',
};

export const VIEW_LABEL: Record<View, string> = {
  today: 'Today',
  calendar: 'Calendar',
  inbox: 'Inbox',
  review: 'Review',
  system: 'System',
};
