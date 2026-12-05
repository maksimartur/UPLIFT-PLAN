/**
 * Line icons and state marks. Everything draws in `currentColor`, so state is carried by shape
 * and fill — never by hue.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import type { ConnState } from '../../core/types.ts';

/**
 * The UPLIFT AI cloud. `state` changes the drawing, not the colour:
 *  ready       — outline, slow drift
 *  thinking    — three drops fall in turn
 *  busy        — drops held still
 *  unavailable — dashed outline
 */
export function Cloud({ state = 'ready', size = 30 }: { state?: 'ready' | 'thinking' | 'busy' | 'unavailable'; size?: number }): Child {
  return (
    <svg class={`cloud cloud--${state}`} width={size} height={Math.round((size * 26) / 32)} viewBox="0 0 32 26" fill="none" aria-hidden="true" focusable="false">
      <path
        class="cloud__body"
        d="M8.6 17.2a5.3 5.3 0 0 1-.8-10.5 7.6 7.6 0 0 1 14.6 1.4 4.6 4.6 0 0 1 .9 9.1z"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linejoin="round"
      />
      <g class="cloud__drops" fill="currentColor">
        <circle class="cloud__drop cloud__drop--1" cx="11" cy="22.6" r="1.25" />
        <circle class="cloud__drop cloud__drop--2" cx="16" cy="22.6" r="1.25" />
        <circle class="cloud__drop cloud__drop--3" cx="21" cy="22.6" r="1.25" />
      </g>
    </svg>
  );
}

/**
 * A 12px square whose fill says how sure the workspace is.
 *  solid   — confirmed now
 *  half    — was confirmed, getting old
 *  hollow  — confirmed absent
 *  dashed  — never confirmed
 *  hatched — sample data
 */
export type MarkKind = 'solid' | 'half' | 'hollow' | 'dashed' | 'hatched' | 'dot';

export function Mark({ kind, size = 12 }: { kind: MarkKind; size?: number }): Child {
  const common = { width: size, height: size, viewBox: '0 0 12 12', 'aria-hidden': 'true', focusable: 'false', class: `mark mark--${kind}` };
  switch (kind) {
    case 'solid':
      return (
        <svg {...common}>
          <rect x="0.75" y="0.75" width="10.5" height="10.5" fill="currentColor" stroke="currentColor" stroke-width="1.5" />
        </svg>
      );
    case 'half':
      return (
        <svg {...common}>
          <rect x="0.75" y="0.75" width="10.5" height="10.5" fill="none" stroke="currentColor" stroke-width="1.5" />
          <rect x="0.75" y="0.75" width="5.25" height="10.5" fill="currentColor" />
        </svg>
      );
    case 'hollow':
      return (
        <svg {...common}>
          <rect x="0.75" y="0.75" width="10.5" height="10.5" fill="none" stroke="currentColor" stroke-width="1.5" />
        </svg>
      );
    case 'dashed':
      return (
        <svg {...common}>
          <rect x="0.75" y="0.75" width="10.5" height="10.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.1 2.1" />
        </svg>
      );
    case 'hatched':
      return (
        <svg {...common}>
          <rect x="0.75" y="0.75" width="10.5" height="10.5" fill="none" stroke="currentColor" stroke-width="1.5" />
          <path d="M1 8.5 8.5 1M3.5 11 11 3.5M6.5 11 11 6.5" stroke="currentColor" stroke-width="1.2" />
        </svg>
      );
    case 'dot':
      return (
        <svg {...common}>
          <circle cx="6" cy="6" r="4.5" fill="currentColor" />
        </svg>
      );
  }
}

export const STATE_MARK: Record<ConnState, MarkKind> = {
  connected: 'solid',
  stale: 'half',
  offline: 'hollow',
  unknown: 'dashed',
};

export function DeviceIcon({ kind, size = 40 }: { kind: 'imac' | 'macbook-air'; size?: number }): Child {
  if (kind === 'imac') {
    return (
      <svg class="device-icon" width={size} height={size} viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" focusable="false">
        <rect x="4" y="5" width="32" height="22" rx="1.5" />
        <path d="M4 22.5h32" />
        <path d="M16.5 27 15 34h10l-1.5-7" />
        <path d="M12.5 34.5h15" />
      </svg>
    );
  }
  return (
    <svg class="device-icon" width={size} height={size} viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" focusable="false">
      <rect x="8" y="9" width="24" height="16" rx="1.5" />
      <path d="M3.5 29.5h33l-2.2 2.2a1.6 1.6 0 0 1-1.1.5H6.8a1.6 1.6 0 0 1-1.1-.5z" />
      <path d="M17 29.5h6" />
    </svg>
  );
}

export function Chevron({ open, size = 14 }: { open: boolean; size?: number }): Child {
  return (
    <svg class={open ? 'chevron chevron--open' : 'chevron'} width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      <path d="M5 2.5 9.5 7 5 11.5" />
    </svg>
  );
}

export function CloseIcon({ size = 16 }: { size?: number }): Child {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false">
      <path d="M3 3l10 10M13 3 3 13" />
    </svg>
  );
}
