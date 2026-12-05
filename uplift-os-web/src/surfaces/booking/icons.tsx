/**
 * Line icons for the booking page. Decorative: every control that uses one has its own
 * accessible name, so the SVGs are hidden from assistive tech.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';

export type IconName =
  | 'close'
  | 'chat'
  | 'more'
  | 'plus'
  | 'stack'
  | 'one'
  | 'cards'
  | 'prev'
  | 'next'
  | 'check'
  | 'chevron'
  | 'pin'
  | 'info';

function paths(name: IconName): Child {
  switch (name) {
    case 'close':
      return [<path d="M6 6l12 12" />, <path d="M18 6L6 18" />];
    case 'chat':
      return <path d="M12 4.5c4.4 0 8 2.9 8 6.6s-3.6 6.6-8 6.6c-.9 0-1.8-.1-2.6-.3L5 19.5l1.1-3.6C4.8 14.7 4 13 4 11.1 4 7.4 7.6 4.5 12 4.5z" />;
    case 'more':
      return [
        <circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none" />,
        <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />,
        <circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none" />,
      ];
    case 'plus':
      return [<path d="M12 5v14" />, <path d="M5 12h14" />];
    case 'stack':
      return [<rect x="4.5" y="10" width="15" height="10" rx="3" />, <path d="M6.5 6.75h11" />, <path d="M8.5 3.75h7" />];
    case 'one':
      return [<rect x="5" y="11.5" width="14" height="8.5" rx="4.25" />, <rect x="7.5" y="4" width="9" height="5" rx="2.5" />];
    case 'cards':
      return [<rect x="8" y="8" width="11" height="11" rx="2.5" />, <path d="M16 5.5V5a1.5 1.5 0 0 0-1.5-1.5h-9A1.5 1.5 0 0 0 4 5v9a1.5 1.5 0 0 0 1.5 1.5H6" />];
    case 'prev':
      return <path d="M14.5 6l-6 6 6 6" />;
    case 'next':
      return <path d="M9.5 6l6 6-6 6" />;
    case 'chevron':
      return <path d="M7 9.5l5 5 5-5" />;
    case 'check':
      return <path d="M5.5 12.5l4 4 9-9" />;
    case 'pin':
      return [<path d="M12 20.5s-6.5-5.6-6.5-10.4a6.5 6.5 0 0 1 13 0c0 4.8-6.5 10.4-6.5 10.4z" />, <circle cx="12" cy="10" r="2.3" />];
    case 'info':
      return [<circle cx="12" cy="12" r="8.5" />, <path d="M12 11v5" />, <circle cx="12" cy="7.8" r="1.1" fill="currentColor" stroke="none" />];
  }
}

export function Icon({ name, size = 24, stroke = 2 }: { name: IconName; size?: number; stroke?: number }): Child {
  return (
    <svg
      class={`icon icon--${name}`}
      viewBox="0 0 24 24"
      width={String(size)}
      height={String(size)}
      fill="none"
      stroke="currentColor"
      stroke-width={String(stroke)}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths(name)}
    </svg>
  );
}
