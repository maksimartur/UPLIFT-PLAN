# UPLIFT Home · DESIGN.md (website-design landing-page)

Direction: a quiet SoHo studio handing you a fan of nearly white cards. One screen, one deck,
one island. Calm and tactile, with depth that comes from light and shadow, not from colour.

Source of the direction: the client's own references (his card screenshot, his best-of-best
spin-up and member-card picks, the UPLIFT OS island). The optional UXKIN library of real
websites was not connected, so nothing here is copied from, or measured on, another site.

## Colour (light only; the studio site has no dark mode)

| Token | Value | Role |
|---|---|---|
| `--bg` | #F7F7F5 | page |
| `--ink` | #111111 | headline, card names, primary button |
| `--mut` | #5E5E63 | captions, notes, tool tag (6.3:1 on page) |
| `--soft` | #9A9A96 | hairline guides inside the holiday card only |
| `--edge` | rgba(0,0,0,.10) | 1px edge of every glass surface |
| `--glass` | rgba(255,255,255,.70) | island box, apps button, launcher (with 20px blur) |
| `--coral` | #FF6F59 | the island bubble and its card, nothing else |
| `--on-coral` | #2A0D08 | text on coral |
| `--green` | #1E9E55 | "open now" dot and the Go button |

Card faces are a 10% tint, top to bottom at 165deg: butter #FAF7EC→#F3EEDC, blush #FAF2F1→#F2E7E3,
lilac #F4F2F8→#EAE7ED, sky #F1F5F7→#E5EBED, sage #F2F6F1→#E7EDE4, peach #FAF4EF→#F3EAE0,
mint #F0F7F4→#E3EFE8, sand #F7F5F1→#EEEBE3, rose #F9F2F4→#F1E6E8. Each tint also has a
`--tk`, the same hue deeper at 30% alpha, used only for the faint outlined ghost name and the
launcher swatch edge. Sheen is white, peak alpha 0.16, never more.

## Typography

| Token | Font | Size / line | Use |
|---|---|---|---|
| `--t-h1` | Anton 400, caps | clamp(32px, min(10.4vw, 10.6svh), 92px) / .92 | the one headline, always two lines |
| `--t-price` | Anton 400 | 28px / 1.1 | price on the coral card |
| `--t-btn` | Inter 600 | 15px / 1 | buttons |
| `--t-title` | Inter 600 | 15px / 1.25 | island title |
| `--t-body` | Inter 400 | 15px / 1.2 | launcher rows |
| `--t-note` | Inter 400 | 13px / 1.3 | island note |
| `--t-cap` | Inter 400 | 11.5px / 1.3 | hours caption under the island |
| `--t-tag` | Inter 500 | 11px / 1 | tool tag, coral card label |

Wordmark: the slashed UPLIFT mark in Playfair Display 900 (inline SVG symbol). Card text scales
with the card width (`--cw`): name in spaced caps at 6.2% of the card width, letter-spacing .16em.

## Spacing

4px base: `--s1` 4, `--s2` 8, `--s3` 12, `--s4` 16, `--s5` 24, `--s6` 32. Page gutter
max(5vw, 20px). Island sits 14px above the safe area; its parts are 12px apart.

## Shape and depth

Radii: card 7.5% of its width, island box and coral card 22px, launcher rows 16px, pills and
buttons 999px. Shadows, all warm (rgb 40 30 20):
- `--sh-card`: hairline + tight contact (1px, 2-4px) + wide ambient (18-40px blur, negative spread)
- `--sh-raise`: a deeper ambient that fades in only on the front card
- floor: one radial ellipse under the front card, one very faint wide one under the fan
- `--sh-glass`: 0 10px 15px rgba(0,0,0,.08); `--sh-coral`: 0 10px 15px rgba(255,111,89,.3)

## Components

- Buttons (his UI Builder): Lift (black gradient, raised), Glass (white 65% + blur),
  Go (green), Arrow (adds a moving arrow). 44px tall, label says what happens. All book nothing:
  a click shows a toast naming what it opens on the live site.
- Card: logo top left, name bottom left, NYC or 2026 bottom right, hairline divider above the
  name, optional status pill top right. Back: title and a short list from the card data.
- Island: apps button (glass circle, 3x3 dots) · glass box (title, one-line note, Lift "Book")
  · coral bubble that springs into a 220-240px card with the price and two actions.
  Caption under it with today's hours from New York time.
- Launcher: glass panel of the 9 cards above the apps button, one 44px row each.

## Motion

Perspective 1100px. Front card raised, turned -2deg, idle sway rotateY ±4 / rotateX ±2 on
7.4s and 5.6s sines. Side cards 0.9 scale, rotateY 18deg outer edge forward. Lean follows swipe
speed; press-in 4% on touch. Intro: deck slides in from the right (1.5s), front card lifts and
spins three turns (1.6s cubic ease-out) with a damped wobble, floor shadow narrows with
|cos(rotateY)|, side cards settle into their tilt. Card build on arrival: logo 0.05s, pill
spring 0.18s, name rises 0.26s, divider draws 0.34s, one sheen pass 0.5s. Reduced motion: none
of this; the holiday card shows its finished drawing.

## Imagery

No photos. Inline SVG only: the wordmark, the hairline holiday drawing, two small icons
(dot grid, tag). Paper grain is generated in the page as a data: image.
