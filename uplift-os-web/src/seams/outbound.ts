/**
 * OUTBOUND seam — the only place anything could ever leave the workspace.
 *
 * In this build it is BLOCKED: every attempt is refused and written to a log. Nothing in the
 * workspace calls it; the port exists so the boundary is explicit and testable, and so a
 * future live build has exactly one door to open deliberately.
 */
import type { Stamp } from '../core/time.ts';
import type { Integration } from '../core/types.ts';

export type OutboundKind = 'send' | 'charge' | 'reschedule' | 'restart' | 'reconnect' | 'booking-edit' | 'import';

export interface OutboundAttempt {
  kind: OutboundKind;
  description: string;
  at: Stamp;
}

export interface OutboundRefusal {
  ok: false;
  blocked: true;
  reason: string;
}

export interface OutboundPort {
  readonly integration: Integration;
  attempt(attempt: OutboundAttempt): OutboundRefusal;
  /** Every attempt ever made. Stays empty when the workspace behaves. */
  log(): OutboundAttempt[];
}

/**
 * The log is the record of what was attempted: it keeps its own copy and only ever hands out
 * copies. A malformed attempt is still recorded (as much of it as can be read) and never throws.
 */
function copyAttempt(attempt: OutboundAttempt): OutboundAttempt {
  if (typeof attempt !== 'object' || attempt === null) {
    return { kind: undefined, description: String(attempt), at: undefined } as unknown as OutboundAttempt;
  }
  return { kind: attempt.kind, description: attempt.description, at: attempt.at };
}

export function createBlockedOutbound(): OutboundPort {
  const attempts: OutboundAttempt[] = [];
  return {
    integration: 'BLOCKED',
    attempt(attempt) {
      attempts.push(copyAttempt(attempt));
      return { ok: false, blocked: true, reason: 'Outbound actions are not connected in this build.' };
    },
    log() {
      return attempts.map(copyAttempt);
    },
  };
}
