// Browser preview: the same compositions, played live with @remotion/player.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Player } from '@remotion/player';
import { MembershipCard } from '../src/MembershipCard';
import { AllPlans } from '../src/AllPlans';
import { PLACEHOLDER_MEMBER, type PlanId } from '../src/plans';

const mount = (id: string, el: React.ReactElement) => {
  const node = document.getElementById(id);
  if (node) createRoot(node).render(el);
};

// With reduced motion, start paused on the finished card.
const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const common = {
  durationInFrames: 180,
  fps: 30,
  controls: true,
  loop: true,
  autoPlay: !still,
  initialFrame: still ? 179 : 0,
  clickToPlay: true,
} as const;

const frame = (ratio: string): React.CSSProperties => ({
  width: '100%',
  aspectRatio: ratio,
  borderRadius: 16,
  overflow: 'hidden',
  background: '#000',
});

(['solo', 'buddies', 'founders'] as PlanId[]).forEach((plan) =>
  mount(
    `player-${plan}`,
    <Player
      {...common}
      component={MembershipCard}
      inputProps={{ plan, member: PLACEHOLDER_MEMBER, showPrice: true }}
      compositionWidth={1080}
      compositionHeight={1920}
      style={frame('9 / 16')}
      initiallyMuted
    />,
  ),
);

mount(
  'player-all',
  <Player
    {...common}
    component={AllPlans}
    inputProps={{ member: PLACEHOLDER_MEMBER }}
    compositionWidth={1920}
    compositionHeight={1080}
    style={frame('16 / 9')}
    initiallyMuted
  />,
);
