import { Easing, interpolate, spring } from 'remotion';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// 0 -> 1 over `duration` frames starting at `start`, eased out.
export const ease = (frame: number, start: number, duration: number) =>
  interpolate(frame, [start, start + duration], [0, 1], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });

export const pop = (frame: number, fps: number, start: number) =>
  spring({ frame: frame - start, fps, config: { damping: 12, stiffness: 160, mass: 0.7 } });

// Everything that moves inside the card, as 0..1 progress values.
// `frame` is the card's own frame (0 = the moment the card starts entering).
export type CardAnim = {
  logo: number;
  label: number;
  badge: number;
  name: number;
  car: number;
  divider: number;
  fields: number[];
  number: number;
  checker: number;
  sheen: number;
  drift: number;
  glow: number;
};

export const getCardAnim = (frame: number, fps: number): CardAnim => ({
  logo: ease(frame, 24, 16),
  label: ease(frame, 30, 14),
  badge: pop(frame, fps, 36),
  name: ease(frame, 42, 18),
  car: ease(frame, 50, 14),
  divider: ease(frame, 54, 20),
  fields: [60, 64, 68, 72].map((s) => ease(frame, s, 14)),
  number: pop(frame, fps, 76),
  checker: ease(frame, 82, 22),
  sheen: interpolate(frame, [92, 124], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) }),
  drift: interpolate(frame, [0, 180], [0, 1], clamp),
  glow:
    ease(frame, 80, 20) *
    (0.65 + 0.35 * Math.sin(((frame - 80) / 45) * Math.PI)),
});

// Fully revealed card, for stills and thumbnails.
export const RESTING_ANIM: CardAnim = {
  logo: 1,
  label: 1,
  badge: 1,
  name: 1,
  car: 1,
  divider: 1,
  fields: [1, 1, 1, 1],
  number: 1,
  checker: 1,
  sheen: 0,
  drift: 0.5,
  glow: 1,
};

// How the whole card flies in and then idles, in the card's own frames.
export const getCardMotion = (frame: number, fps: number) => {
  const enter = spring({
    frame: frame - 4,
    fps,
    config: { damping: 15, stiffness: 90, mass: 0.9 },
  });
  const idle = interpolate(frame, [100, 130], [0, 1], clamp);
  const t = Math.max(0, frame - 100);
  return {
    enter,
    rotateY: interpolate(enter, [0, 1], [-55, 0]) + idle * 7 * Math.sin((t / 80) * Math.PI),
    rotateX: idle * 4 * Math.sin((t / 110) * Math.PI),
    skewX: interpolate(enter, [0, 1], [-12, 0]),
    opacity: interpolate(enter, [0, 0.25], [0, 1], clamp),
  };
};

// The portrait card rises up from below, tipped back, then idles.
export const getTallCardMotion = (frame: number, fps: number) => {
  const enter = spring({
    frame: frame - 4,
    fps,
    config: { damping: 15, stiffness: 90, mass: 0.9 },
  });
  const idle = interpolate(frame, [100, 130], [0, 1], clamp);
  const t = Math.max(0, frame - 100);
  return {
    enter,
    translateY: interpolate(enter, [0, 1], [1300, 0]),
    rotateX: interpolate(enter, [0, 1], [50, 0]) + idle * 4 * Math.sin((t / 110) * Math.PI),
    rotateY: idle * 8 * Math.sin((t / 80) * Math.PI),
    opacity: interpolate(enter, [0, 0.2], [0, 1], clamp),
  };
};
