# UPLIFT-PLAN

Everything built for UPLIFT in Claude on Dec 4 to 6, 2026, in one place so it opens on any computer.

Reviewing or deploying this? Start with [HANDOFF.md](HANDOFF.md).

## What's here

| Folder | What it is | How to open |
|---|---|---|
| `uplift-os/` | UPLIFT OS: native SwiftUI app for iPhone, iPad, Mac (Catalyst) and Apple Watch, with home screen widgets, a Live Activity and Watch complications. Generated with XcodeGen. Not compiled yet, so expect a few fixes on the first build. `FABLE-PROMPT.md` is the prompt for a Claude Code run that builds and fixes it. | See `uplift-os/README.md`. Short version: fill in `Config/Signing.xcconfig`, `brew install xcodegen`, double-click `Open in Xcode.command`. |
| `uplift-os-web/` | UPLIFT OS web app from the Fable run: the front desk (Today, Calendar, Inbox, Review, SYSTEM), UPLIFT AI, and the website, booking page with prepaid cards, and artist calendar on one demo studio. Under review. | Open `dist/uplift-os.html` in Chrome. `uplift-os-web/README.md` has the checks. |
| `uplift-racing-cards/` | Animated UPLIFT Racing membership cards (Solo, Buddies, Founders) in Remotion. | `npm install`, then `npm run studio` to preview or `npm run render` for videos. `web/index.html` is a browser preview. |
| `uplift-widget-lab/card-deck/` | UPLIFT card deck page: swipeable card stack, island, balance pill, ID scan. `index.html` is the latest; `v1.html` the first take. | Open `index.html` in a browser. |
| `uplift-widget-lab/ui-builder/` | Simple UI builder: one phone, add heading, text, button, switch; pick switch, button and font styles (including Lift, Glass, Go and Arrow); copy CSS. | Open `index.html` in a browser. |
| `uplift-widget-lab/homepage/` | The uplifttattoo.com one-screen homepage: five design rounds in `versions/` (the pick is `combined/`), the booking journeys page with the test checkout and every follow-up in `journeys/`, and `cloudflare-build-prompt.md`, the brief for building it on Cloudflare. | Open `versions/combined/index.html` and `journeys/index.html` in a browser. |
| `pages/` | Copies of the pages published in Claude (list below). | Open each folder's `index.html` in a browser. Fonts load from Google Fonts. |
| `docs/` | UPLIFT OS 10 builder notes and the UPLIFT Fable prompt library, as Markdown. | Any text editor, or GitHub's preview. |

### Pages

- `uplift-os-10-mockup/`: the UPLIFT OS 10.0 mockup the native app was built from.
- `uplift-deck-polished/`: card deck with typewriter ink and a lab for card colours and effects.
- `uplift-design-plugin-trial/`: sixteen takes on the card screen from four design plugins.
- `uplift-tattoo-redesign/`, `uplift-redesign-concept/`, `uplift-redesign-two/` to `uplift-redesign-six/`: the uplifttattoo.com redesign rounds.
- `uplift-redesign-5-versions/`, `uplift-winter-holidays-campaign/`: design canvas source files (`project/*.dc.html`). They need Claude's design canvas to render, so open the claude.ai versions to view them.
- `uplifttattoo-copy/`: draft rewrite of the site's main page copy.
- `uplift-racing-redesign/`, `uplift-member-cards/`: UPLIFT Racing redesign and the live member card preview.
- `uplift-intro/`, `uplift-logo-intros/`, `uplift-line-drawings/`, `uplift-bevel-options/`, `uplift-rim-options/`: logo intros, line drawings and card rim and bevel options.
- `life-spreadsheet/`, `habit-board/`: "My life in a spreadsheet" (one CSV per tab) and the habit board, both sample data.

Phone numbers in the design canvas files were replaced with placeholders.

## Get it on another computer

```
git clone https://github.com/maksimartur/UPLIFT-PLAN.git
```

Node 18+ for the Remotion project; Node 22.18+ for the UPLIFT OS web app; Xcode 15+ and XcodeGen for UPLIFT OS.

All names, balances and member details in these projects are sample data.
