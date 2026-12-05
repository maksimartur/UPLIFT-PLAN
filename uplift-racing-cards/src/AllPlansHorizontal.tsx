import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CardFace } from './CardFace';
import { Headline } from './Headline';
import { ease, getCardAnim } from './anim';
import { PLANS, type Member, type PlanId } from './plans';
import { CARD_H, CARD_W, COLORS, FONTS, labelStyle } from './theme';

const SCALE = 0.62;
const GAP = 56;
const ORDER: PlanId[] = ['solo', 'buddies', 'founders'];
const STARTS = [10, 22, 34];

// The first version: all three horizontal cards side by side on 1920 x 1080.
export const AllPlansHorizontal: React.FC<{ member: Member }> = ({ member }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const w = CARD_W * SCALE;
  const h = CARD_H * SCALE;
  const total = w * 3 + GAP * 2;
  const left0 = (width - total) / 2;
  const top = 372;

  return (
    <AbsoluteFill style={{ background: COLORS.black, color: COLORS.ink, fontFamily: FONTS.body }}>
      <div
        style={{
          position: 'absolute',
          top: 120,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 20,
        }}
      >
        <span style={{ ...labelStyle, fontSize: 18, opacity: ease(frame, 4, 14) }}>UPLIFT Racing · Membership</span>
        <Headline
          frame={frame}
          start={8}
          size={120}
          words={[
            { text: 'Join', kind: 'solid' },
            { text: 'the', kind: 'outline' },
            { text: 'club.', kind: 'red' },
          ]}
        />
      </div>

      {ORDER.map((id, i) => {
        const plan = PLANS[id];
        const lf = frame - STARTS[i];
        const enter = spring({ frame: lf, fps, config: { damping: 15, stiffness: 90, mass: 0.9 } });
        const idle = interpolate(lf, [100, 130], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        const t = Math.max(0, lf - 100);
        const info = ease(lf, 90, 16);
        return (
          <React.Fragment key={id}>
            <div
              style={{
                position: 'absolute',
                top,
                left: left0 + i * (w + GAP),
                width: w,
                height: h,
                perspective: 1600,
              }}
            >
              <div
                style={{
                  width: w,
                  height: h,
                  opacity: interpolate(enter, [0, 0.25], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
                  transform: `translateY(${interpolate(enter, [0, 1], [320, 0])}px) rotateX(${
                    interpolate(enter, [0, 1], [45, 0]) + idle * 3 * Math.sin((t / 90 + i * 0.4) * Math.PI)
                  }deg) rotateY(${idle * 5 * Math.sin((t / 75 + i * 0.6) * Math.PI)}deg)`,
                }}
              >
                <div style={{ width: CARD_W, height: CARD_H, transform: `scale(${SCALE})`, transformOrigin: 'top left' }}>
                  <CardFace plan={plan} member={member} anim={getCardAnim(lf, fps)} />
                </div>
              </div>
            </div>
            <div
              style={{
                position: 'absolute',
                top: top + h + 44,
                left: left0 + i * (w + GAP),
                width: w,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                opacity: info,
                transform: `translateY(${(1 - info) * 14}px)`,
              }}
            >
              <span style={{ ...labelStyle, fontSize: 14, color: plan.featured ? COLORS.red : COLORS.muted }}>{plan.name}</span>
              <span style={{ fontFamily: FONTS.display, fontSize: 60, lineHeight: 1 }}>
                {plan.price}
                <span style={{ fontSize: 24, color: COLORS.muted }}>{plan.period.toUpperCase()}</span>
              </span>
              <span style={{ fontSize: 18, lineHeight: 1.6, color: COLORS.muted }}>
                {plan.perks.map((p) => (
                  <span key={p} style={{ display: 'block' }}>
                    {p}
                  </span>
                ))}
              </span>
            </div>
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};
