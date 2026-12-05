# UPLIFT Racing animated membership cards

Remotion project with one animated "driving license" card per plan, in the
site's look (black, Anton caps, Inter labels, red accent, pill badges).
The cards are portrait, like a lanyard pass, in tall phone videos. The first,
horizontal version is still here, in the Studio folder `Horizontal`.

| Composition            | Size        | Length       | What it is                                           |
| ---------------------- | ----------- | ------------ | ---------------------------------------------------- |
| `Solo`                 | 1080 x 1920 | 6 s @ 30 fps | Solo portrait card ($100/yr) rises in, details land  |
| `Buddies`              | 1080 x 1920 | 6 s @ 30 fps | Buddies card ($200/yr), "Driver [1] of 3"            |
| `Founders`             | 1080 x 1920 | 6 s @ 30 fps | Founders card ($1000/yr), red border and glow        |
| `AllPlans`             | 1920 x 1080 | 6 s @ 30 fps | "Join the club." with all three portrait cards       |
| `Solo-Card` …          | 640 x 968   | still        | Finished portrait card as a transparent PNG          |
| `Solo-Horizontal` …    | 1080 x 1080 | 6 s @ 30 fps | First version: horizontal card on a square           |
| `AllPlans-Horizontal`  | 1920 x 1080 | 6 s @ 30 fps | First version: three horizontal cards                |
| `Solo-Card-Horizontal` | 920 x 610   | still        | First version as a transparent PNG                   |

The tall videos keep everything between y 220 and y 1690, clear of the bars
Instagram and TikTok draw over stories and reels.

## Placeholders

Everything in `[brackets]` is a placeholder, set in `src/plans.ts`
(`PLACEHOLDER_MEMBER`):

- `name` `[Member name]`
- `car` `[Member car]`
- `raceNumber` `[00]` (shown as `#[00]`)
- `memberNumber` `[0000-0000]`
- `memberSince` `[MM/YY]`
- `validThru` `[MM/YY]`
- `driverSlot` `[1]` (Buddies only: "Driver [1] of 3")

Plan names, prices and perks come from the Members screen and live in
`PLANS` in `src/plans.ts`.

## Run it

Needs Node 18 or newer.

```
npm install
npm run studio
```

`npm run studio` opens Remotion Studio in your browser, where you can scrub
each card and edit its props.

## Render videos

```
npm run render
```

That writes to `out/`: `solo.mp4`, `buddies.mp4`, `founders.mp4`,
`allplans.mp4`, a 540 x 960 GIF of each plan, and a transparent PNG of each
finished card. Add `--horizontal` to render the first, horizontal version too.
The first render downloads Remotion's headless Chrome once.

For a real member, copy `member.example.json`, fill it in, and pass it:

```
npm run render -- member.json
```

Or render a single one from the command line:

```
npx remotion render Founders out/founders.mp4 --props='{"plan":"founders","showPrice":true,"member":{"name":"Alex Rivera","car":"Honda NSX","raceNumber":"18","memberNumber":"0001-0042","memberSince":"11/26","validThru":"11/27","driverSlot":"1"}}'
```

## Files

- `src/CardFaceTall.tsx` the portrait card (layout and what each part does as it animates)
- `src/CardFace.tsx` the horizontal card
- `src/anim.ts` the timeline: when each part lands, the rise-in, fly-in and idle tilt
- `src/MembershipCard.tsx` the 1080 x 1920 video around one portrait card
- `src/AllPlans.tsx` the 1920 x 1080 video with three portrait cards
- `src/MembershipCardHorizontal.tsx`, `src/AllPlansHorizontal.tsx` the first, horizontal versions
- `src/plans.ts` plans and placeholder member details
- `src/theme.ts` colours, fonts, card size
- `src/load-fonts.ts` loads Anton, Inter and Playfair Display from `public/fonts`
- `render.mjs` renders everything to `out/`
- `web/entry.tsx` the browser preview built with `@remotion/player`

## License note

Remotion is free for individuals and for-profit companies with up to 3
employees. Larger companies need a Remotion Company License; see
https://www.remotion.dev/license.

Fonts are from Fontsource (Anton, Inter, Playfair Display, all SIL Open Font
License).

## Browser preview

`web/index.html` with `web/dist/player.js` plays all four compositions live
with `@remotion/player`. Rebuild the script after changing the cards:

```
npm run build:preview
```
