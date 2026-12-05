import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { CardFaceTall } from './CardFaceTall';
import { Headline } from './Headline';
import { ease, getCardAnim, getTallCardMotion } from './anim';
import { PLANS, type CardProps } from './plans';
import { CARD_TALL_H, CARD_TALL_W, COLORS, FONTS, labelStyle } from './theme';

// 1080 x 1920. Everything that matters stays between y 220 and y 1690,
// clear of the bars that Instagram and TikTok draw over stories and reels.
const SCALE = 1.08;
const W = CARD_TALL_W * SCALE;
const H = CARD_TALL_H * SCALE;
const CARD_TOP = 560;

// Dashed lane line beside the card, always moving, like the track passing under you.
const Lane: React.FC<{ x: number; frame: number }> = ({ x, frame }) => (
  <div
    style={{
      position: 'absolute',
      top: CARD_TOP - 40,
      height: H + 80,
      left: x,
      width: 2,
      background: 'repeating-linear-gradient(180deg, #1C1C1C 0 48px, transparent 48px 96px)',
      backgroundPosition: `0 ${frame * 10}px`,
    }}
  />
);

// One member's portrait card in a tall phone video: a red streak shoots up,
// the card rises after it, its details land one by one, a light sweep, then a slow idle tilt.
export const MembershipCard: React.FC<CardProps> = ({ plan: planId, member, showPrice }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const plan = PLANS[planId];
  const anim = getCardAnim(frame, fps);
  const motion = getTallCardMotion(frame, fps);
  const left = (width - W) / 2;

  const streakY = interpolate(frame, [0, 18], [height + 60, -620], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.in(Easing.quad),
  });
  const footer = ease(frame, 96, 16);
  const perks = ease(frame, 104, 16);

  return (
    <AbsoluteFill style={{ background: COLORS.black, color: COLORS.ink, fontFamily: FONTS.body }}>
      <Lane x={left - 40} frame={frame} />
      <Lane x={left + W + 38} frame={frame} />

      {/* Red streak that the card rides up on */}
      <div
        style={{
          position: 'absolute',
          left: width / 2 - 3,
          top: streakY,
          width: 6,
          height: 560,
          borderRadius: 3,
          background: COLORS.red,
          opacity: frame < 20 ? 1 : 0,
        }}
      />

      {/* Header */}
      <div
        style={{
          position: 'absolute',
          top: 220,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 20,
        }}
      >
        <span style={{ ...labelStyle, fontSize: 17, opacity: ease(frame, 18, 14) }}>
          UPLIFT Racing · {plan.name} membership
        </span>
        <Headline
          frame={frame}
          start={24}
          size={120}
          maxWidth={640}
          words={[
            { text: 'Welcome', kind: 'solid' },
            { text: 'to the', kind: 'outline' },
            { text: 'club.', kind: 'red' },
          ]}
        />
      </div>

      {/* The card */}
      <div style={{ position: 'absolute', top: CARD_TOP, left, width: W, height: H, perspective: 2200 }}>
        <div
          style={{
            width: W,
            height: H,
            opacity: motion.opacity,
            transform: `translateY(${motion.translateY}px) rotateX(${motion.rotateX}deg) rotateY(${motion.rotateY}deg)`,
          }}
        >
          <div style={{ width: CARD_TALL_W, height: CARD_TALL_H, transform: `scale(${SCALE})`, transformOrigin: 'top left' }}>
            <CardFaceTall plan={plan} member={member} anim={anim} />
          </div>
        </div>
      </div>

      {/* Price and perks */}
      <div
        style={{
          position: 'absolute',
          top: CARD_TOP + H + 60,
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
            fontSize: 22,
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
