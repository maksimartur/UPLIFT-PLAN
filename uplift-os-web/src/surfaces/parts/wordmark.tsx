/**
 * The UPLIFT wordmark: a bold high-contrast serif with one diagonal stroke through it, as on
 * the studio's own booking page. Drawn as SVG so it keeps its width with whatever serif the
 * device has (Bodoni 72 and Didot on Apple devices).
 */
import { h } from '../../core/vdom.ts';
import type { Child } from '../../core/vdom.ts';

export interface WordmarkProps {
  /** Rendered width in CSS pixels; height follows. */
  width?: number;
  /** `ink` = black on light; `paper` = white on dark. */
  tone?: 'ink' | 'paper';
  /** Visually hidden label is still read: "UPLIFT". Set false when a heading already names it. */
  label?: boolean;
  class?: string;
}

export function Wordmark({ width = 140, tone = 'ink', label = true, class: className }: WordmarkProps): Child {
  const color = tone === 'ink' ? '#000000' : '#ffffff';
  return (
    <svg
      class={className ? `wordmark ${className}` : 'wordmark'}
      viewBox="0 0 200 84"
      width={String(width)}
      height={String(Math.round((width * 84) / 200))}
      role={label ? 'img' : null}
      aria-label={label ? 'UPLIFT' : null}
      aria-hidden={label ? null : 'true'}
      focusable="false"
    >
      <line x1="118" y1="2" x2="110" y2="20" stroke={color} stroke-width="2.4" stroke-linecap="round" />
      <text
        x="100"
        y="57"
        text-anchor="middle"
        textLength="184"
        lengthAdjust="spacingAndGlyphs"
        fill={color}
        style="font-family: 'Bodoni 72', 'Bodoni Moda', Didot, 'Playfair Display', 'Libre Bodoni', 'Times New Roman', serif; font-weight: 700; font-size: 46px; letter-spacing: -0.5px;"
      >
        UPLIFT
      </text>
      <line x1="95" y1="64" x2="87" y2="82" stroke={color} stroke-width="2.4" stroke-linecap="round" />
    </svg>
  );
}
