import React from 'react';
import { COLORS, FONTS } from './theme';
import { ease } from './anim';

export type Word = { text: string; kind: 'solid' | 'outline' | 'red' };

// Site headline style: Anton caps, solid and outline words, last word red.
// Each word rises out of a mask, one after another. Words wrap to new lines
// when maxWidth is set; `stack` puts every word on its own line.
export const Headline: React.FC<{
  words: Word[];
  frame: number;
  start: number;
  size: number;
  stagger?: number;
  align?: 'center' | 'left';
  maxWidth?: number;
  stack?: boolean;
  lineHeight?: number;
}> = ({ words, frame, start, size, stagger = 6, align = 'center', maxWidth, stack = false, lineHeight = 1 }) => (
  <h1
    style={{
      margin: 0,
      display: 'flex',
      flexDirection: stack ? 'column' : 'row',
      flexWrap: 'wrap',
      gap: `0 ${size * 0.22}px`,
      justifyContent: align === 'center' ? 'center' : 'flex-start',
      alignItems: stack ? (align === 'center' ? 'center' : 'flex-start') : undefined,
      maxWidth,
      fontFamily: FONTS.display,
      fontWeight: 400,
      fontSize: size,
      lineHeight,
      textTransform: 'uppercase',
    }}
  >
    {words.map((w, i) => {
      const p = ease(frame, start + i * stagger, 16);
      return (
        <span key={i} style={{ display: 'inline-block', overflow: 'hidden', paddingBottom: size * 0.04 }}>
          <span
            style={{
              display: 'inline-block',
              transform: `translateY(${(1 - p) * 110}%)`,
              color: w.kind === 'red' ? COLORS.red : w.kind === 'outline' ? 'transparent' : COLORS.ink,
              WebkitTextStroke: w.kind === 'outline' ? `2px ${COLORS.ink}` : undefined,
              whiteSpace: 'nowrap',
            }}
          >
            {w.text}
          </span>
        </span>
      );
    })}
  </h1>
);
