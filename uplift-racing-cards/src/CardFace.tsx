import React from 'react';
import { interpolate } from 'remotion';
import type { CardAnim } from './anim';
import type { Member, Plan } from './plans';
import { CARD_H, CARD_W, COLORS, FONTS, labelStyle } from './theme';

// Shrinks long text so the name never runs into the race number.
// charWidth is Anton's average caps width (measured: about 0.43 to 0.48 em).
export const fitSize = (text: string, maxWidth: number, base: number, charWidth: number) =>
  Math.min(base, Math.floor(maxWidth / Math.max(1, text.length * charWidth)));

export const rise = (p: number, distance = 14): React.CSSProperties => ({
  opacity: Math.min(1, p),
  transform: `translateY(${(1 - p) * distance}px)`,
});

export const CardFace: React.FC<{ plan: Plan; member: Member; anim: CardAnim }> = ({
  plan,
  member,
  anim,
}) => {
  const featured = plan.featured;
  const faint = featured ? '#3A1512' : '#262626';
  const nameSize = fitSize(member.name, 390, 64, 0.5);
  const numberText = `#${member.raceNumber}`;
  const numberSize = fitSize(numberText, 320, 180, 0.45);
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
        width: CARD_W,
        height: CARD_H,
        boxSizing: 'border-box',
        borderRadius: 28,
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
      {/* Giant outline plan name, drifting slowly behind everything */}
      <div
        style={{
          position: 'absolute',
          top: 46,
          left: 290 - anim.drift * 90,
          fontFamily: FONTS.display,
          fontSize: 360,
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

      {/* Header: wordmark left, license label and plan badge right */}
      <div
        style={{
          position: 'absolute',
          top: 40,
          left: 44,
          right: 44,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, ...rise(anim.logo, 16) }}>
          <span
            style={{
              fontFamily: FONTS.logo,
              fontWeight: 900,
              fontSize: 46,
              lineHeight: 1,
              letterSpacing: '0.02em',
            }}
          >
            UPLIFT
          </span>
          <span style={{ ...labelStyle, fontSize: 11, letterSpacing: '0.42em' }}>Racing club</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 12 }}>
          <span
            style={{
              ...labelStyle,
              opacity: anim.label,
              transform: `translateX(${(1 - anim.label) * 20}px)`,
            }}
          >
            Driving license
          </span>
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              height: 36,
              padding: '0 16px',
              borderRadius: 999,
              boxSizing: 'border-box',
              fontFamily: FONTS.body,
              fontWeight: 600,
              fontSize: 13,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              background: featured ? COLORS.red : 'transparent',
              color: featured ? '#FFFFFF' : COLORS.ink,
              border: featured ? 'none' : `1px solid ${COLORS.ink}`,
              opacity: Math.min(1, anim.badge * 1.5),
              transform: `scale(${interpolate(anim.badge, [0, 1], [0.6, 1])})`,
              transformOrigin: 'right center',
            }}
          >
            {plan.name} member
          </span>
        </div>
      </div>

      {/* Driver name and car */}
      <div style={{ position: 'absolute', left: 44, top: 178, width: 420 }}>
        <span style={{ ...labelStyle, display: 'block', opacity: anim.name }}>{driverLabel}</span>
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
        <div
          style={{
            marginTop: 10,
            fontSize: 20,
            fontWeight: 500,
            color: COLORS.muted,
            whiteSpace: 'nowrap',
            ...rise(anim.car, 10),
          }}
        >
          {member.car}
        </div>
      </div>

      {/* Race number */}
      <div
        style={{
          position: 'absolute',
          right: 40,
          bottom: 190,
          fontFamily: FONTS.display,
          fontSize: numberSize,
          lineHeight: 0.8,
          color: COLORS.red,
          whiteSpace: 'nowrap',
          opacity: Math.min(1, anim.number * 1.4),
          transform: `scale(${interpolate(anim.number, [0, 1], [1.8, 1])})`,
          transformOrigin: 'right bottom',
        }}
      >
        {numberText}
      </div>

      {/* Divider and detail fields */}
      <div
        style={{
          position: 'absolute',
          left: 44,
          right: 44,
          top: 372,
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
          top: 394,
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 24,
        }}
      >
        {fields.map(([label, value], i) => (
          <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 8, ...rise(anim.fields[i] ?? 1, 12) }}>
            <span style={{ ...labelStyle, fontSize: 11 }}>{label}</span>
            <span
              style={{
                fontSize: 20,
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
          height: 20,
          background: featured
            ? 'repeating-conic-gradient(#3A1512 0% 25%, #1A0909 0% 50%) 0 0 / 20px 20px'
            : 'repeating-conic-gradient(#2A2A2A 0% 25%, #171717 0% 50%) 0 0 / 20px 20px',
          clipPath: `inset(0 ${(1 - anim.checker) * 100}% 0 0)`,
        }}
      />

      {/* Light sweep */}
      <div
        style={{
          position: 'absolute',
          top: -200,
          bottom: -200,
          width: 220,
          left: interpolate(anim.sheen, [0, 1], [-380, 1100]),
          transform: 'rotate(18deg)',
          background:
            'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.10) 50%, rgba(255,255,255,0) 100%)',
          opacity: anim.sheen > 0 && anim.sheen < 1 ? 1 : 0,
        }}
      />
    </div>
  );
};
