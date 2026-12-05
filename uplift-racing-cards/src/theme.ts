// UPLIFT Racing look, taken from the site's style rules:
// pure black, off-white text, one red accent, Anton headlines,
// Inter labels and body, Playfair Display for the UPLIFT wordmark.

export const COLORS = {
  black: '#000000',
  ink: '#F2F2F2',
  muted: '#A3A3A3',
  line: '#1F1F1F',
  card: '#111111',
  cardBorder: '#333333',
  red: '#E1251B',
  foundersCard: '#0D0606',
} as const;

export const FONTS = {
  display: 'Anton, Impact, sans-serif',
  body: 'Inter, system-ui, sans-serif',
  logo: "'Playfair Display', Georgia, serif",
} as const;

// Small caps labels used everywhere on the site.
export const labelStyle: React.CSSProperties = {
  fontFamily: FONTS.body,
  fontWeight: 600,
  fontSize: 13,
  letterSpacing: '0.22em',
  textTransform: 'uppercase',
  color: COLORS.muted,
};

// Card size: a standard ID-1 card ratio (85.6 x 54 mm).
export const CARD_W = 840;
export const CARD_H = 530;

// Portrait card: the same ID-1 ratio, turned upright like a lanyard pass.
export const CARD_TALL_W = 560;
export const CARD_TALL_H = 888;
