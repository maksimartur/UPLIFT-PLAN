/**
 * The demo "photo". It is a flat line drawing, never a photograph, and it always carries a
 * visible "Demo photo" mark so nobody mistakes it for something a client sent.
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';
import type { Attachment } from '../../seams/motherboard.ts';
import { TID } from '../contract.ts';
import { Mark } from './icons.tsx';

function ForearmScript(): Child {
  return (
    <svg class="demo-photo__art" viewBox="0 0 320 220" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      {/* forearm: elbow at left, wrist and hand at right */}
      <path d="M-6 74C52 70 138 82 214 96c20 3.6 34 2 48-2.5 15-4.8 30-4 40 4.5" stroke-width="2.4" />
      <path d="M-6 170c64-2 142-12 214-28 18-4 32-2 46 4 16 6.8 34 7 52 1" stroke-width="2.4" />
      {/* fingers, loosely */}
      <path d="M302 98c9 3 15 9 17 17M306 147c8-1 13-6 15-13M300 116c7 1 13 5 16 11" stroke-width="2" />
      {/* the script */}
      <path
        d="M52 122c6-13 15-13 17-2 2 10-9 13-8 3 1-9 12-12 19-6 6 5 1 13-3 8-4-6 6-14 14-9 7 5 2 14-1 8-3-7 8-13 16-7 6 5 0 13-3 7-3-7 9-12 17-6 5 4 1 11-2 7"
        stroke-width="3"
      />
      <path d="M150 124c8-9 16-8 17 0 1 7-8 9-7 1 1-8 12-10 19-4" stroke-width="3" />
      <path d="M56 142c38 5 88 3 128-5" stroke-width="1.6" stroke-dasharray="1 7" />
    </svg>
  );
}

const ART: Record<string, () => Child> = {
  'forearm-script': ForearmScript,
};

export function DemoPhoto({ attachment, size = 'large' }: { attachment: Attachment; size?: 'large' | 'thumb' }): Child {
  const draw = ART[attachment.demoArt] ?? ForearmScript;
  return (
    <figure class={`demo-photo demo-photo--${size}`} data-testid={TID.photo} role="img" aria-label={attachment.alt}>
      <div class="demo-photo__frame">{draw()}</div>
      <figcaption class="demo-photo__mark">
        <Mark kind="hatched" />
        <span>Demo photo</span>
      </figcaption>
    </figure>
  );
}
