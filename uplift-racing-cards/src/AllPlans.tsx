import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CardFaceTall } from './CardFaceTall';
import { Headline } from './Headline';
import { ease, getCardAnim } from './anim';
import { PLANS, type Member, type PlanId } from './plans';
import { CARD_TALL_H, CARD_TALL_W, COLORS, FONTS, labelStyle } from './theme';

const SCALE = 0.64;
const GAP = 44;
const ORDER: PlanId[] = ['solo', 'buddies', 'founders'];
const STARTS = [10, 22, 34];
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// All three portrait cards on 1920 x 1080: the headline on the left,
// the cards rising one after another on the right, each with its price and perks.
export const AllPlans: React.FC<{ member: Member }> = ({ member }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const w = CARD_TALL_W * SCALE;
  const h = CARD_TALL_H * SCALE;
  const right = width - 110;
  const left0 = right - (w * 3 + GAP * 2);
  const top = 170;
  const sub = ease(frame, 30, 16);

  return (
    <AbsoluteFill style={{ background: COLORS.black, color: COLORS.ink, fontFamily: FONTS.body }}>
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 110,
          width: left0 - 110 - 60,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 24,
        }}
      >
        <span style={{ ...labelStyle, fontSize: 18, opacity: ease(frame, 4, 14) }}>UPLIFT Racing · Membership</span>
        <Headline
          frame={frame}
          start={8}
          size={150}
          stack
          align="left"
          lineHeight={0.92}
          words={[
            { text: 'Join', kind: 'solid' },
            { text: 'the', kind: 'outline' },
            { text: 'club.', kind: 'red' },
          ]}
        />
        <span
          style={{
            fontSize: 22,
            lineHeight: 1.5,
            color: COLORS.muted,
            opacity: sub,
            transform: `translateY(${(1 - sub) * 12}px)`,
          }}
        >
          Up to 25% off track time.
          <br />
          Pay at the studio.
        </span>
      </div>

      {ORDER.map((id, i) => {
        const plan = PLANS[id];
        const lf = frame - STARTS[i];
        const enter = spring({ frame: lf, fps, config: { damping: 15, stiffness: 90, mass: 0.9 } });
        const idle = interpolate(lf, [100, 130], [0, 1], clamp);
        const t = Math.max(0, lf - 100);
        const info = ease(lf, 90, 16);
        const x = left0 + i * (w + GAP);
        return (
          <React.Fragment key={id}>
            <div style={{ position: 'absolute', top, left: x, width: w, height: h, perspective: 1600 }}>
              <div
                style={{
                  width: w,
                  height: h,
                  opacity: interpolate(enter, [0, 0.2], [0, 1], clamp),
                  transform: `translateY(${interpolate(enter, [0, 1], [760, 0])}px) rotateX(${
                    interpolate(enter, [0, 1], [50, 0]) + idle * 3 * Math.sin((t / 90 + i * 0.4) * Math.PI)
                  }deg) rotateY(${idle * 6 * Math.sin((t / 75 + i * 0.6) * Math.PI)}deg)`,
                }}
              >
                <div style={{ width: CARD_TALL_W, height: CARD_TALL_H, transform: `scale(${SCALE})`, transformOrigin: 'top left' }}>
                  <CardFaceTall plan={plan} member={member} anim={getCardAnim(lf, fps)} />
                </div>
              </div>
            </div>
            <div
              style={{
                position: 'absolute',
                top: top + h + 36,
                left: x,
                width: w,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                opacity: info,
                transform: `translateY(${(1 - info) * 14}px)`,
              }}
            >
              <span style={{ ...labelStyle, fontSize: 14, color: plan.featured ? COLORS.red : COLORS.muted }}>{plan.name}</span>
              <span style={{ fontFamily: FONTS.display, fontSize: 56, lineHeight: 1 }}>
                {plan.price}
                <span style={{ fontSize: 22, color: COLORS.muted }}>{plan.period.toUpperCase()}</span>
              </span>
              <span style={{ fontSize: 17, lineHeight: 1.5, color: COLORS.muted }}>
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
