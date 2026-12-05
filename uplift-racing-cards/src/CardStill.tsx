import React from 'react';
import { AbsoluteFill } from 'remotion';
import { CardFace } from './CardFace';
import { CardFaceTall } from './CardFaceTall';
import { RESTING_ANIM } from './anim';
import { PLANS, type CardProps } from './plans';

// The finished card on a transparent background, for a PNG.
export const CardStill: React.FC<CardProps> = ({ plan, member }) => (
  <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
    <CardFaceTall plan={PLANS[plan]} member={member} anim={RESTING_ANIM} />
  </AbsoluteFill>
);

export const CardStillHorizontal: React.FC<CardProps> = ({ plan, member }) => (
  <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
    <CardFace plan={PLANS[plan]} member={member} anim={RESTING_ANIM} />
  </AbsoluteFill>
);
