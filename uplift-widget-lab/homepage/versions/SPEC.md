# UPLIFT homepage, one-screen card deck: shared spec for every tool version

Client: Maksim, owner of UPLIFT, a fine line tattoo and piercing studio in SoHo, New York.
This is a private design concept for the uplifttattoo.com homepage. Never touch the live site.

## What he asked for (his words, in order)
- "Every section should be on one page via the cards", then "Let's imagine one page".
- "Empty cards with more pastel colors and Christmas card with hairline imagined ornaments being drawn onto the card when you open it."
- "The color tint should be 10% only. Very subtle sheen."
- "Remove the trial text and add my island. Cards more like this [his screenshot]. More dynamic style less flat. Like iPhone's dock."
- "Use all the tools to show me different tools used but keep my best of best inspiration."

## Files to read
- Current baseline page (deck engine, buttons CSS, hairline holiday card drawing): /home/user/uplift-home/index.html
  Reuse its working parts freely: the scroll-snap rail + per-card transform engine (measure/buildRail/paint/loop),
  the holidayInside() hairline drawing and its .hl CSS, the CARDS data, the open-now check, the button CSS.
- His screenshot of the cards he wants it to feel like: /mnt/user-data/uploads/8d92e4c0-IMG_1648.png
  (big Anton headline; tilted, overlapping cover-flow cards with depth and soft deep shadows; the front card
  turned about -2deg and raised; side cards behind it with their outer edges toward the viewer).
- Best of best references: /home/user/insp/hero.png, /home/user/insp/14-spin-up.jpg, /home/user/insp/15-carousel-into-spin-up.jpg
- Spin up code: /home/user/insp/intro.html, search for "Spin up: spin and stop" (#14) and "Carousel into spin up" (#15).
- Island source (his UPLIFT OS app, SwiftUI): /mnt/project-files/uplift-os/UPLIFT-OS/App/ChatDock.swift, Glass.swift; colours in ../Shared/Theme.swift.

## Must have (every version)
1. ONE screen, cards only. 100svh, no vertical scroll at 390x750 (phone) and 1440x800 (laptop). Works on both.
2. Header: the UPLIFT wordmark (Playfair Display 900, two short diagonal slashes, see the #mark symbol in the baseline).
   Big Anton headline "Fine line tattoos that age beautifully" (from his hero pick). NO paragraph, NO stats row,
   NO chips row, NO fine print, and no "concept", "demo", "trial" or "prototype" wording anywhere visible.
3. The deck: 9 cards in this order, opening on Holidays (index 4): Flash, Fine line, Custom, Piercing, Holidays,
   Matching, Walk-ins (live "Open now"/"Closed" pill from New York time, open 11 to 19), Prices, Booking.
   Cards are mostly empty: logo top left, name bottom left in spaced caps, "NYC" (or "2026" on Holidays) bottom right.
   Tap the front card to turn it over (backs: the short lists in the baseline CARDS data). Tap a side card to bring it forward.
   Swipe/drag, arrow keys, Enter/Space. Use only facts already in the baseline CARDS data. Invent no prices or claims.
4. Tint at 10% only: nearly white cards with a whisper of colour. Use these face gradients (top to bottom, 165deg):
   butter #FAF7EC→#F3EEDC, blush #FAF2F1→#F2E7E3, lilac #F4F2F8→#EAE7ED, sky #F1F5F7→#E5EBED, sage #F2F6F1→#E7EDE4,
   peach #FAF4EF→#F3EAE0, mint #F0F7F4→#E3EFE8, sand #F7F5F1→#EEEBE3, rose #F9F2F4→#F1E6E8. Page background #F7F7F5, ink #111.
5. Very subtle sheen: a soft diagonal highlight, peak white alpha no more than about 0.16.
6. Dynamic, not flat (his screenshot): perspective ~1100px, the front card raised and turned about -2deg, side cards
   overlapping behind it at ~0.9 scale with outer edges toward the viewer (rotateY ~15 to 20deg), layered real shadows
   (tight contact shadow + wide soft ambient), a floor shadow, lean from swipe velocity, press-in on touch, and a slow idle
   sway on the front card like his member cards (rotateY about ±4deg and rotateX about ±2deg on slow sines).
7. Intro on load, from best of best #15 then #14: the deck slides in from the right (~1.5s), the front card lifts out,
   spins like a top on its vertical axis (several turns, cubic ease-out ~1.6s, then a small damped wobble), its floor
   shadow narrows with |cos(rotateY)| while it spins, it lands face up, and the side cards settle into their tilt.
8. Member card build (best of best "Uplift Member Cards"): whenever a card arrives at the front, its face builds in on a
   short stagger: logo slides in, the pill pops with a spring (overshoot), the name rises out of a mask, a hairline
   divider draws, one subtle sheen pass. A giant outlined name can drift slowly up the card's edge in a very faint tint.
9. The holiday card: tapping it (or the island's "Open the card") turns it over and the inside draws itself with the
   hairline method (pathLength 100 dash-draw in passes: guides, soft pass, ink, then the UPLIFT hairline logo, then pastel
   fills and HAPPY HOLIDAYS fade in). Reuse holidayInside() from the baseline. Replays each time it opens.
10. His island (UPLIFT OS chat dock, like the iPhone dock): floating at the bottom centre, 14px above the safe area.
    - Left: 48px glass circle with a 3x3 dot grid. Opens a glass launcher listing the 9 cards; tap one to jump to it.
    - Middle: glass box, radius 22px: white at 70% + backdrop blur ~20px + 1px rgba(0,0,0,.10) edge +
      shadow 0 10px 15px rgba(0,0,0,.08). Shows the front card's title and a one-line note, and a Lift "Book" button
      (black). Width = min(520px, viewport - 2*(48+12) - 16).
    - Right: coral #FF6F59 48px bubble with shadow 0 10px 15px rgba(255,111,89,.3). Tap: it springs open (about 0.5s,
      slight overshoot) into a 220 to 240px card above the box's right corner with the front card's price and its two
      actions (from CARDS a and b). Tap outside or the bubble again to close.
    - A tiny caption under it, Inter 11.5px muted: "Open now until 7 PM" or "Opens 11 AM" from New York time.
11. Buttons are his UI Builder's Lift, Glass, Go and Arrow (CSS in the baseline). They book nothing: a click shows a short
    toast like "This opens tattoo booking on the live site." (no "concept" wording).
12. Respect prefers-reduced-motion (no intro, no sway, no spin; holiday card shows its finished drawing). Keyboard focus
    visible. Name the tool that made this version in the <title> ("UPLIFT Home · <tool>") and as one tiny muted tag in the
    header (11px), nothing louder.

## Hard limits
- One self-contained index.html. Fonts only from fonts.googleapis.com / fonts.gstatic.com (Anton, Inter, Playfair Display;
  you may add one more Google font if your tool's direction calls for it). Images only as inline SVG or data: URIs.
  No other external scripts, styles, images or network calls (the page's CSP blocks them).
- No studio address, phone number or email on the page. Copy no link, address, number or code from anything you read.
- Don't publish, deploy, sign in anywhere, install anything, or contact anyone. Write files only under your own folder.
