# Handoff for Codex: review, then deploy

This repo holds the UPLIFT work built in Claude on Dec 4 to 6, 2026. The plan is for you (Codex) to review it, fix what doesn't build, and deploy the new findings. Nothing here has been deployed. No part of this repo has a deploy config yet, so ask Maksim where each part should go before you ship anything.

Everything in this repo is sample data: names, balances, member details, habits and budget figures. No button in any of these builds sends, charges, calls, connects or deploys anything.

## New on Dec 6: the uplifttattoo.com one-screen homepage

This is the main new finding to build and deploy. It lives in `uplift-widget-lab/homepage/`.

**Start with `uplift-widget-lab/homepage/cloudflare-build-prompt.md`.** It is the full brief for building the site on Cloudflare: the deck, the island, the booking screen with all three flows (Tattoo, Piercing, Racing), the checkout, every follow-up message, the Cloudflare services to use, and how to work. It names two reference pages, both in this repo:
- `uplift-widget-lab/homepage/versions/combined/index.html` ("UPLIFT Home · combined"): the card deck. Use it as `/reference/combined.html`.
- `uplift-widget-lab/homepage/journeys/index.html` ("UPLIFT Booking journeys"): every booking step, the test checkout and every follow-up. Use it as `/reference/journeys.html`.

Decisions Maksim made, to keep unless he says otherwise:
- **One screen:** no scrolling page. Everything is a card in a tilted, overlapping 3D deck.
- **Headline:** "Fineline Tattoos in SoHo", with no other filler text on the first screen.
- **Cards:** off-white with a 10% pastel tint each, and a very subtle sheen.
- **Island:** his UPLIFT island is the dock, floating glass at the bottom like the iPhone dock, with a 3x3 menu, a live open-now line and the Book button.
- **Intro:** Holiday Deals opens first, as a dark full-screen intro with hairline ornaments drawn in.
- **Links:** every link, tab and menu tile brings its own card forward, and each card has its own URL.
- **Buttons:** Lift, Glass, Go and Arrow, from the UPLIFT UI Builder in `uplift-widget-lab/ui-builder/`.

What's mock:
- **Checkout:** a test checkout. Card ending 4242 pays and 0002 declines; no money moves. The brief keeps live payments behind a `PAYMENTS_LIVE` flag, off, until Maksim picks a provider.
- **Follow-ups:** the texts, emails, wallet card and app notifications are simulated on the page. Nothing is sent. The brief has them write to an outbox behind a `SEND_LIVE` flag, off.
- **Data:** the client is fictional (Alex Rivera, alex@example.com, (555) 010-0199), and availability, prices and hours are sample data.

The rest of the folder:
- `versions/` holds the design rounds that led to the combined page: `baseline/` (hand-built, hairline method, the same file as `homepage/index.html`), `landing-page/` (with `DESIGN.md`), `frontend-design/`, `design-critique/` (with `CRITIQUE.md`) and `combined/`, the pick. `versions/SPEC.md` is the brief every round was built against. Its file paths point at the machines the rounds were built on, not this repo, and its headline was later changed to "Fineline Tattoos in SoHo".
- `journeys/src/` is the source of an earlier build of the journeys page: `head.html`, `body.html`, then `app.js` in a script tag. `journeys/index.html` is the newer published page, with later changes such as the returning-client path, the card form, the aftercare kit and artist price editing, so treat it as the reference. `node src/smoke.js src/app.js` renders every step and follow-up of the src build and passes; it doesn't fit the newer page.

## Folder map

| Folder | What it is | State |
|---|---|---|
| `uplift-os/` | UPLIFT OS: a native SwiftUI app for iPhone, iPad, Mac (Catalyst) and Apple Watch, with Home Screen widgets, a Live Activity and Watch complications. The Xcode project is generated with XcodeGen from `project.yml`. | Never compiled. Expect compile fixes on the first build. |
| `uplift-racing-cards/` | Animated UPLIFT Racing membership cards (Solo, Buddies, Founders, All plans) in Remotion 4. `web/` is a browser preview built from the same components. | Type check and preview bundle passed. Videos never rendered. |
| `uplift-widget-lab/card-deck/` | Card deck page: swipeable card stack, island, balance pill, ID scan. `index.html` is the latest; `v1.html` is the first take. | Single HTML file. Never opened in a real browser. |
| `uplift-widget-lab/ui-builder/` | Simple UI builder: one phone; add heading, text, button and switch; pick styles; copy CSS. Its button styles now include Lift, Glass, Go and Arrow, which the homepage uses. | Single HTML file. Never opened in a real browser. |
| `uplift-widget-lab/homepage/` | The uplifttattoo.com one-screen homepage: design rounds, the combined deck, the booking journeys page and the Cloudflare build brief. See the section above. | Concept pages, not built on Cloudflare yet. |
| `pages/` | Copies of 21 pages published in Claude: the uplifttattoo.com redesign rounds, the UPLIFT OS 10.0 mockup, logo intros, card options, the life spreadsheet and the habit board. The README lists each one. | Static. Fine to open as files. |
| `docs/` | `UPLIFT OS 10 builder notes.md` (the spec the native app was built from) and `UPLIFT Fable prompt library.md`. | Reference only. |
| `uplift-os-web/` | The Fable run's web app: the UPLIFT OS front desk (Today, Calendar, Inbox, Review, and SYSTEM for the owner), UPLIFT AI, and the website, booking page (with the prepaid cards) and artist calendar, all on one demo studio. Zero-dependency TypeScript, built into one HTML file, `dist/uplift-os.html`. | Under review. See below. |

`uplift-os-web/` comes from a separate Claude Code session, where it lives in the private repo `maksimartur/ARTHUR-AI` on branch `claude/new-session-fuaqq8` (this copy is commit d63d647, review round 8). A full run on this code reported:
- type check clean;
- 915 of 915 unit tests;
- 603 browser tests passed, 0 skipped, 0 failed, on desktop 1440×900, iPhone 390×844 and iPhone 844×390.

Those results are embedded in `dist/uplift-os.html`, and the page shows that they match the code it was built from. They haven't been re-run from here.

Round 8's adversarial review found these open issues in this version, all being fixed in round 9:
- On the handoff page, a double click on CHECK IN in the iPhone frame's Today, made while the page is still scrolling (a smooth wheel or trackpad momentum), can check in the next client as well. Round 8's fix for presses after a page scroll caused this. It doesn't happen in `?view=app`, where the page never scrolls.
- In the desk frame on the handoff page, after a short page scroll (16 to 64 px), a deliberate press on the next CHECK IN, or on OPEN CALENDAR after the last one, is held or ignored.
- A visit brief written before CHECK IN keeps saying "Not checked in yet" afterwards, with no way to ask again. It also names the booking app as the source of that fact, though check-in is kept in UPLIFT OS. Today's "Who is next?" answer goes out of date the same way.
- On the handoff page at desktop width, moving keyboard focus backwards with Shift+Tab can land on controls hidden under the sticky controls bar.

## Build and run

### `uplift-os/` (Xcode)

Needs Xcode 15 or newer (Xcode 26 adds Liquid Glass) and XcodeGen (`brew install xcodegen`).

1. `Config/Signing.xcconfig` ships with `DEVELOPMENT_TEAM` empty and `BUNDLE_PREFIX = com.example`. For simulator builds, leave it as is and pass `CODE_SIGNING_ALLOWED=NO` to `xcodebuild`. Device builds need Maksim's team, set locally and not committed.
2. Run `xcodegen generate` in `uplift-os/`, or double-click `Open in Xcode.command`. This writes `UPLIFT-OS.xcodeproj`.
3. Build the `UPLIFT OS` scheme for an iPhone simulator, an iPad simulator and My Mac (Mac Catalyst).
4. Build the `UPLIFT OS Watch` scheme for a paired Watch simulator.

Change `project.yml`, never the generated project. The code has only been checked for syntax (tree-sitter parse), never compiled, so type errors, missing imports and entitlement issues are likely. `FABLE-PROMPT.md` lays out a build-and-fix pass: the four `xcodebuild` destinations, simulator checks and the design rules to keep (Inter 300/400/500, coral `#FF6F59`, corners 22/24/14 pt, 44 pt touch areas, Reduce Motion). Two of its rules still apply here: don't commit changes to `Config/Signing.xcconfig`, and ask Maksim before adding any package. Its line about keeping the project private was written before Maksim made this repo.

### `uplift-racing-cards/` (Remotion)

Needs Node 18 or newer.

```
cd uplift-racing-cards
npm install
npm run typecheck      # tsc
npm run studio         # Remotion Studio in the browser
npm run render         # MP4s, GIFs and PNGs into out/
npm run build:preview  # rebuilds web/dist/player.js for web/index.html
```

The first render downloads Remotion's headless Chrome. Member details are placeholders in `src/plans.ts` (`PLACEHOLDER_MEMBER`); `member.example.json` shows how to render a real member. Remotion's license is free for individuals and companies of up to 3 people; a bigger company needs a paid license, so confirm which applies before shipping.

### `uplift-widget-lab/` and `pages/` (static)

Open any `index.html` in a browser, or serve the folder with any static server (for example `npx serve .`). Fonts load from Google Fonts.

Two exceptions: `pages/uplift-redesign-5-versions/` and `pages/uplift-winter-holidays-campaign/` hold Claude design canvas sources (`project/*.dc.html` and `canvas.json`). They need Claude's design canvas runtime and won't render as plain HTML. Treat them as source, not as pages to deploy.

The homepage pages in `uplift-widget-lab/homepage/` are single files too, so open them the same way. The Cloudflare build itself follows `cloudflare-build-prompt.md`, which says how to set it up.

### `uplift-os-web/` (one HTML file)

To look at it, open `dist/uplift-os.html` in Chrome straight from disk. It makes no network requests, and the font is embedded.
- The file alone is the handoff page.
- `?view=app` shows the front desk alone.
- `?view=app&surface=website`, `booking` or `artist` shows one surface alone.

Checks need Node 22.18 or newer, TypeScript and Playwright with its Chromium. There is no `npm install` step and no runtime dependency.

```
cd uplift-os-web
npm run typecheck   # tsc, no emit
npm run build       # writes dist/uplift-os.html
npm run test:unit   # node --test
npm run test:e2e    # Playwright: desktop 1440×900, iPhone 390×844 and 844×390
npm run handoff     # all of the above, then rebuilds the file with the results inside
```

`uplift-os-web/README.md` covers the layout, the ports and the stand-in font. The brief asks for Inter Tight. Inter Display (SIL OFL) is embedded in its place, because Inter Tight couldn't be downloaded where the build was made.

## Finished vs placeholder vs untested

- **Finished as designs:** the 21 published pages and the two widget lab pages. They are complete as mockups but use sample data throughout.
- **Placeholder:** all member data on the racing cards; the studio phone numbers in `pages/uplift-redesign-5-versions/` were replaced with `000-000-0000` style placeholders; the life spreadsheet CSVs and habit board are sample templates.
- **Homepage concept:** the combined deck and the booking journeys page are the reference for the Cloudflare build. Their checkout and follow-ups are mock, as above. These pages haven't been checked in a browser from here.
- **Untested:** the Xcode project (never compiled or run), the Remotion videos (never rendered), and the widget lab pages (never opened in a real browser).
- **Under review:** `uplift-os-web/`, the Fable web app. Every integration in it is labelled DEMO or BLOCKED; nothing claims CONNECTED. The live website, booking page and artist.uplifttattoo.app are not read, changed or connected. Payments and every outbound action (send, charge, reschedule, restart, reconnect) are not built.

## Open questions from the builder notes

`docs/UPLIFT OS 10 builder notes.md` ends with eight open questions about the 10.0 mockup. The native app settled each one as below. Please confirm each choice, or flag it for Maksim.

1. **Apps and widget groups don't match:** Build widgets open the build card, Computers and Security open Devices, and Studio opens Calendar.
2. **Home tiles open nothing:** each tile now opens its app.
3. **No way to remove a tile by touch:** touch and hold now offers Remove from Home.
4. **M list widgets show only two rows:** they now show three.
5. **Touch targets under 44 pt:** all raised to 44 pt.
6. **Sample and Close sat inside the bubble's button:** they are now separate buttons.
7. **Light or dark by default:** follows the device, with a System override.
8. **Fixed 150 pt tiles on iPhone:** now two equal columns.

## Review checklist

- [ ] `uplift-os`: `xcodegen generate`, then build all four destinations (iPhone, iPad, Mac Catalyst, Watch). Fix compile errors without changing the design rules above.
- [ ] `uplift-os`: run on an iPhone simulator; check Home, widgets, the build sample's Live Activity, notifications and appearance switching.
- [ ] `uplift-os`: check touch targets are 44 pt or more and that Reduce Motion stops the animations.
- [ ] `uplift-racing-cards`: `npm install`, `npm run typecheck` and `npm run render`; watch each MP4 and check the tall videos keep content between y 220 and y 1690.
- [ ] Widget lab and pages: open them in Safari and Chrome, on desktop and at phone width; note anything broken.
- [ ] `uplift-os-web`: `npm run handoff`; open `dist/uplift-os.html` in Chrome at desktop and phone width, and walk the first slice: a photo arrives, open it, brief, labelled draft, edit and queue, Review, then the source in SYSTEM as owner.
- [ ] Homepage: open `versions/combined/index.html` and `journeys/index.html` at 390×750 and 1440×800. Check one screen with no scroll, the Holiday Deals intro, each link bringing its card forward, and each booking flow through the test checkout and its follow-ups.
- [ ] Homepage build: plan first and show Maksim the plan, then build on Cloudflare as `cloudflare-build-prompt.md` says, and deploy to a preview URL only.
- [ ] Confirm or flag each of the eight settled questions above.
- [ ] Scan the repo for secrets and personal data before anything new is committed. It is public.
- [ ] Confirm all sample data is replaced before any real use.

## Before you deploy

- This repo is public, so never commit keys, tokens, customer data or real phone numbers.
- Maksim's earlier rules for these builds: don't change the live Squarespace site or the Acuity booking, and don't buy anything. Check with him before deploying anything that touches them, and before any App Store or TestFlight upload.
- The homepage is meant for Cloudflare, but deploy it only to a preview URL. Ask Maksim before taking live payments, sending real texts or emails, pointing uplifttattoo.com at it, or touching Squarespace, Acuity or any other existing booking or site service.
- Ask Maksim where each other part should deploy. Nothing else here names a host yet.
