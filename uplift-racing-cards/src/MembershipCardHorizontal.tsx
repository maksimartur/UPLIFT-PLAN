import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { CardFace } from './CardFace';
import { Headline } from './Headline';
import { ease, getCardAnim, getCardMotion } from './anim';
import { PLANS, type CardProps } from './plans';
import { CARD_H, CARD_W, COLORS, FONTS, labelStyle } from './theme';

const CARD_TOP = 272;

// Dashed lane line that keeps moving, so the frame never sits dead still.
const Lane: React.FC<{ y: number; frame: number }> = ({ y, frame }) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      right: 0,
      top: y,
      height: 2,
      background: `repeating-linear-gradient(90deg, #1C1C1C 0 48px, transparent 48px 96px)`,
      backgroundPosition: `${-frame * 10}px 0`,
    }}
  />
);

// The first version: one horizontal card on a 1080 x 1080 square: a red streak, the card flying in,
// its details landing one by one, a light sweep, then a slow idle tilt.
export const MembershipCardHorizontal: React.FC<CardProps> = ({ plan: planId, member, showPrice }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const plan = PLANS[planId];
  const anim = getCardAnim(frame, fps);
  const motion = getCardMotion(frame, fps);

  const streakX = interpolate(frame, [0, 18], [-520, width + 80], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.in(Easing.quad),
  });
  const footer = ease(frame, 96, 16);
  const perks = ease(frame, 104, 16);

  return (
    <AbsoluteFill style={{ background: COLORS.black, color: COLORS.ink, fontFamily: FONTS.body }}>
      <Lane y={CARD_TOP - 30} frame={frame} />
      <Lane y={CARD_TOP + CARD_H + 30} frame={frame} />

      {/* Red streak that the card rides in on */}
      <div
        style={{
          position: 'absolute',
          top: CARD_TOP + CARD_H / 2 - 3,
          left: streakX,
          width: 480,
          height: 6,
          borderRadius: 3,
          background: COLORS.red,
          opacity: frame < 20 ? 1 : 0,
        }}
      />

      {/* Header */}
      <div
        style={{
          position: 'absolute',
          top: 86,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 18,
        }}
      >
        <span style={{ ...labelStyle, fontSize: 16, opacity: ease(frame, 18, 14) }}>
          UPLIFT Racing · {plan.name} membership
        </span>
        <Headline
          frame={frame}
          start={24}
          size={96}
          words={[
            { text: 'Welcome', kind: 'solid' },
            { text: 'to the', kind: 'outline' },
            { text: 'club.', kind: 'red' },
          ]}
        />
      </div>

      {/* The card */}
      <div
        style={{
          position: 'absolute',
          top: CARD_TOP,
          left: (width - CARD_W) / 2,
          width: CARD_W,
          height: CARD_H,
          perspective: 1800,
        }}
      >
        <div
          style={{
            opacity: motion.opacity,
            transform: `translateX(${interpolate(motion.enter, [0, 1], [-900, 0])}px) rotateY(${motion.rotateY}deg) rotateX(${motion.rotateX}deg) skewX(${motion.skewX}deg)`,
          }}
        >
          <CardFace plan={plan} member={member} anim={anim} />
        </div>
      </div>

      {/* Price and perks */}
      <div
        style={{
          position: 'absolute',
          top: CARD_TOP + CARD_H + 64,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
        }}
      >
        {showPrice ? (
          <span
            style={{
              fontFamily: FONTS.display,
              fontSize: 64,
              lineHeight: 1,
              opacity: footer,
              transform: `translateY(${(1 - footer) * 16}px)`,
            }}
          >
            {plan.price}
            <span style={{ fontSize: 26, color: COLORS.muted }}>{plan.period.toUpperCase()}</span>
          </span>
        ) : null}
        <span
          style={{
            fontSize: 20,
            fontWeight: 500,
            color: COLORS.muted,
            opacity: perks,
            transform: `translateY(${(1 - perks) * 12}px)`,
          }}
        >
          {plan.perks.join('  ·  ')}
        </span>
      </div>
    </AbsoluteFill>
  );
};
