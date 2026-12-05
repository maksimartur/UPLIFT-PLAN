import React from 'react';
import { interpolate } from 'remotion';
import type { CardAnim } from './anim';
import { fitSize, rise } from './CardFace';
import type { Member, Plan } from './plans';
import { CARD_TALL_H, CARD_TALL_W, COLORS, FONTS, labelStyle } from './theme';

// Portrait version of the driving license, worn like a lanyard pass:
// slot at the top, the race number as the hero, details stacked below.
export const CardFaceTall: React.FC<{ plan: Plan; member: Member; anim: CardAnim }> = ({
  plan,
  member,
  anim,
}) => {
  const featured = plan.featured;
  const faint = featured ? '#3A1512' : '#262626';
  const nameSize = fitSize(member.name, 470, 58, 0.5);
  const numberText = `#${member.raceNumber}`;
  // Measured: "#[00]" is about 2.17 em wide in Anton, so 0.45 per character keeps it inside 470 px.
  const numberSize = fitSize(numberText, 470, 240, 0.45);
  const driverLabel = plan.drivers > 1 ? `Driver ${member.driverSlot} of ${plan.drivers}` : 'Driver';

  const fields: Array<[string, string]> = [
    ['Member no.', member.memberNumber],
    ['Member since', member.memberSince],
    ['Valid thru', member.validThru],
    ['Track time', plan.discount],
  ];

  return (
    <div
      style={{
        position: 'relative',
        width: CARD_TALL_W,
        height: CARD_TALL_H,
        boxSizing: 'border-box',
        borderRadius: 32,
        overflow: 'hidden',
        background: featured ? COLORS.foundersCard : COLORS.card,
        border: featured ? `2px solid ${COLORS.red}` : `1px solid ${COLORS.cardBorder}`,
        boxShadow: featured
          ? `0 0 ${70 * anim.glow}px rgba(225, 37, 27, ${0.38 * anim.glow})`
          : '0 30px 80px rgba(0, 0, 0, 0.6)',
        color: COLORS.ink,
        fontFamily: FONTS.body,
      }}
    >
      {/* Giant outline plan name running down the right edge */}
      <div
        style={{
          position: 'absolute',
          top: 170 - anim.drift * 110,
          right: -30,
          writingMode: 'vertical-rl',
          fontFamily: FONTS.display,
          fontSize: 250,
          lineHeight: 0.8,
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
          color: 'transparent',
          WebkitTextStroke: `2px ${faint}`,
          opacity: anim.logo,
        }}
      >
        {plan.name}
      </div>

      {/* Lanyard slot */}
      <div
        style={{
          position: 'absolute',
          top: 26,
          left: '50%',
          width: 84,
          height: 14,
          marginLeft: -42,
          borderRadius: 7,
          background: COLORS.black,
          boxShadow: `inset 0 0 0 1px ${featured ? '#3A1512' : '#2A2A2A'}`,
        }}
      />

      {/* Header: wordmark left, license label right */}
      <div
        style={{
          position: 'absolute',
          top: 66,
          left: 44,
          right: 44,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, ...rise(anim.logo, 16) }}>
          <span style={{ fontFamily: FONTS.logo, fontWeight: 900, fontSize: 52, lineHeight: 1, letterSpacing: '0.02em' }}>
            UPLIFT
          </span>
          <span style={{ ...labelStyle, fontSize: 11, letterSpacing: '0.42em' }}>Racing club</span>
        </div>
        <span
          style={{
            ...labelStyle,
            marginTop: 8,
            opacity: anim.label,
            transform: `translateX(${(1 - anim.label) * 20}px)`,
          }}
        >
          Driving license
        </span>
      </div>

      {/* Race number, the hero of the portrait card */}
      <div
        style={{
          position: 'absolute',
          top: 196,
          left: 40,
          fontFamily: FONTS.display,
          fontSize: numberSize,
          lineHeight: 0.85,
          color: COLORS.red,
          whiteSpace: 'nowrap',
          opacity: Math.min(1, anim.number * 1.4),
          transform: `scale(${interpolate(anim.number, [0, 1], [1.8, 1])})`,
          transformOrigin: 'left bottom',
        }}
      >
        {numberText}
      </div>

      {/* Plan badge */}
      <span
        style={{
          position: 'absolute',
          top: 424,
          left: 44,
          display: 'flex',
          alignItems: 'center',
          height: 36,
          padding: '0 16px',
          borderRadius: 999,
          boxSizing: 'border-box',
          fontWeight: 600,
          fontSize: 13,
          letterSpacing: '0.22em',
          textTransform: 'uppercase',
          background: featured ? COLORS.red : 'transparent',
          color: featured ? '#FFFFFF' : COLORS.ink,
          border: featured ? 'none' : `1px solid ${COLORS.ink}`,
          opacity: Math.min(1, anim.badge * 1.5),
          transform: `scale(${interpolate(anim.badge, [0, 1], [0.6, 1])})`,
          transformOrigin: 'left center',
        }}
      >
        {plan.name} member
      </span>

      {/* Driver name and car */}
      <div style={{ position: 'absolute', left: 44, right: 44, top: 496 }}>
        <span style={{ ...labelStyle, display: 'block', lineHeight: '16px', opacity: anim.name }}>{driverLabel}</span>
        <div style={{ overflow: 'hidden', marginTop: 10, height: Math.round(nameSize * 1.08) }}>
          <div
            style={{
              fontFamily: FONTS.display,
              fontSize: nameSize,
              lineHeight: 1.08,
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
              transform: `translateY(${(1 - anim.name) * 105}%)`,
            }}
          >
            {member.name}
          </div>
        </div>
        <div style={{ marginTop: 8, fontSize: 20, fontWeight: 500, color: COLORS.muted, whiteSpace: 'nowrap', ...rise(anim.car, 10) }}>
          {member.car}
        </div>
      </div>

      {/* Divider and detail fields, two by two */}
      <div
        style={{
          position: 'absolute',
          left: 44,
          right: 44,
          top: 660,
          height: 1,
          background: faint,
          transform: `scaleX(${anim.divider})`,
          transformOrigin: 'left center',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 44,
          right: 44,
          top: 684,
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: '26px 24px',
        }}
      >
        {fields.map(([label, value], i) => (
          <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 8, ...rise(anim.fields[i] ?? 1, 12) }}>
            <span style={{ ...labelStyle, fontSize: 11, lineHeight: '14px' }}>{label}</span>
            <span
              style={{
                fontSize: 20,
                lineHeight: '24px',
                fontWeight: 600,
                letterSpacing: '0.04em',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {value}
            </span>
          </div>
        ))}
      </div>

      {/* Checkered strip along the bottom edge */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 24,
          background: featured
            ? 'repeating-conic-gradient(#3A1512 0% 25%, #1A0909 0% 50%) 0 0 / 24px 24px'
            : 'repeating-conic-gradient(#2A2A2A 0% 25%, #171717 0% 50%) 0 0 / 24px 24px',
          clipPath: `inset(0 ${(1 - anim.checker) * 100}% 0 0)`,
        }}
      />

      {/* Light sweep */}
      <div
        style={{
          position: 'absolute',
          top: -300,
          bottom: -300,
          width: 240,
          left: interpolate(anim.sheen, [0, 1], [-520, 900]),
          transform: 'rotate(18deg)',
          background:
            'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.10) 50%, rgba(255,255,255,0) 100%)',
          opacity: anim.sheen > 0 && anim.sheen < 1 ? 1 : 0,
        }}
      />
    </div>
  );
};
