/**
 * Shared vocabulary for the three internals and the workspace.
 *
 * The rule that shapes everything here: a record or event never loses its identity, its source,
 * or its times. Anything shown on screen can be traced back through these fields.
 */
import type { Stamp } from './time.ts';

/** Who is looking. `staff` is the front desk; `owner` also sees SYSTEM. */
export type Role = 'staff' | 'owner';

/** Whether a value is sample data or comes from a live source. This build only produces `demo`. */
export type DataMode = 'demo' | 'live';

/** The label every integration carries on the handoff page and in SYSTEM. */
export type Integration = 'CONNECTED' | 'DEMO' | 'BLOCKED';

/** How fresh a connection or device is. `unknown` means nothing has ever confirmed it. */
export type ConnState = 'connected' | 'stale' | 'offline' | 'unknown';

export interface Actor {
  id: string;
  name: string;
  /** `assistant` is UPLIFT AI; `system` is an adapter or device acting without a person. */
  kind: Role | 'artist' | 'assistant' | 'system';
}

/** Carried by every Brain record and every Motherboard event. */
export interface Provenance {
  /** Stable ID given by the originating system. This — never a name — is the dedupe key. */
  sourceId: string;
  /** Plain words for where it came from, e.g. "Text message, studio line". */
  sourceLabel: string;
  /** When the originating system saw it. */
  observedAt: Stamp;
  /** When UPLIFT last confirmed it against the source. */
  checkedAt: Stamp;
  /** The person, device or adapter that recorded it. */
  recordedBy: string;
  mode: DataMode;
}

/** A pointer from an answer or a proposal back to the thing that supports it. */
export interface EvidenceRef {
  /** The Brain record ID or Motherboard event ID. */
  id: string;
  from: 'brain' | 'motherboard';
  kind: string;
  label: string;
  sourceId: string;
  sourceLabel: string;
  observedAt: Stamp;
  checkedAt: Stamp;
  mode: DataMode;
}

/** Result wrapper for calls that can be refused by permission. */
export type Permitted<T> = { ok: true; value: T } | { ok: false; reason: 'owner-only' };
