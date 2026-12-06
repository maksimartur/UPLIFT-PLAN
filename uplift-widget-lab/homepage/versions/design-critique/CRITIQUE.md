## Design critique: UPLIFT one-screen deck (baseline /home/user/uplift-home/index.html)

Measured against Maksim's newest asks: remove the trial text, add his island, cards like his screenshot, more dynamic and less flat, like the iPhone dock, keep his best-of-best references.

### Overall impression
The engine is right: the scroll-snap rail, the exact 10% tint gradients and the hairline holiday drawing all work. But the screen still reads as a web page with a carousel in it. Three stacked text rows and a white caption panel push the cards down, and the cards sit flat and still. The biggest opportunity is to give that space to the deck and move the controls into his island.

### Findings, most important first
| # | Finding | Severity | Fix in the revised page |
|---|---------|----------|-------------------------|
| 1 | The "trial" wording is still on screen. The fine print says "Design concept: buttons don't book anything yet.", the toast says "Concept only: ...", and the title is "Uplift Homepage Concept". He asked for this to go. | 🔴 Critical | The fine print line is gone. The toast now reads "This opens tattoo booking on the live site." The title is "UPLIFT Home · design-critique". |
| 2 | His island is missing. The same job is split across a header Book and Text us pair, a 9-chip row and a white caption panel with two more buttons, so three primary CTAs compete on one screen. | 🔴 Critical | All three are replaced with his UPLIFT OS dock. It has a 48px glass apps circle that opens a 3x3 launcher of the 9 cards, a glass box (radius 22, white 70%, 20px blur) with the front card's title, a one-line note and the only Book button, and a coral bubble that springs open (0.5s, with overshoot) into a price card holding the card's two actions. An 11.5px hours caption sits underneath. |
| 3 | The deck reads flat next to his screenshot. Side cards are at 0.78 scale and turned 32°, and they are pushed out to 0.66 to 0.86 of the card width, so they barely tuck behind the front card. The front card never moves. The floor shadow is static. Every card has the same shadow, and the sheen is switched off on the front card. | 🔴 Critical | Side cards now sit at 0.9 scale, turned 18° with their outer edges toward the viewer, tucked to 0.56W. The front card is raised (z +24, y −8) at −2°. It sways on slow sines (±4° Y, ±2° X) and gets a deeper contact and ambient shadow pair. The floor shadow tracks the front card. The sheen follows each card's angle. Lean from swipe and press-in are kept. |
| 4 | The header breaks the brief and buries the headline. It has a reviews and stats line, a chips row and fine print, and the headline is only 26 to 44px and centered. | 🔴 Critical | The header now holds only the wordmark and the tiny tool tag. The Anton headline runs about 40px on a phone (two lines, left-aligned like his hero pick) and 72px on one line on a laptop. |
| 5 | Nothing happens when a card arrives at the front. Best-of-best #15 and #14 (slide in, then spin up) and the member-card build are both absent. | 🟡 Moderate | On load the deck slides in from the right, the front card lifts and spins four turns (with the floor shadow scaling by \|cos\|), wobbles, lands, and the side cards settle into their tilt. Each time a card arrives, its face builds: the logo slides in, the pill springs, the name rises out of a mask, a hairline draws, and one sheen pass runs (≤0.16). A faint outlined name drifts up the card's edge. |
| 6 | The cards get whatever height is left after five stacked rows, about 218×305 at 390×750. | 🟡 Moderate | With the chips, caption and fine print gone, the cards are 250×350 on a phone and 320×448 on a laptop, and the page still fits on one screen with no scroll. |
| 7 | Accessibility. Light grey text at 11 to 13px drops below AA. Popovers need a way out. | 🟢 Minor | Small muted text uses #6E6E6A (about 4.8:1). The launcher and price card close with Escape and on an outside tap, and focus returns to their button. Focus rings are visible. Reduced motion turns off the intro, the sway and the spin, and shows the finished holiday drawing. |

### What works, kept
- The hairline holiday card: holidayInside(), drawn in passes and replayed on every open.
- The tint gradients and the 0.16 sheen ceiling, already exact to the brief.
- The rail with measure, buildRail and paint: native swipe, snap, keys and tap-to-turn.
- His Lift, Glass, Go and Arrow buttons.
