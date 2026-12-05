# UPLIFT-PLAN

Everything built for UPLIFT in Claude on Dec 4 to 5, 2026, in one place so it opens on any computer.

## What's here

| Folder | What it is | How to open |
|---|---|---|
| `uplift-os/` | UPLIFT OS: native SwiftUI app for iPhone, iPad, Mac (Catalyst) and Apple Watch, with home screen widgets, a Live Activity and Watch complications. Generated with XcodeGen. Not compiled yet, so expect a few fixes on the first build. `FABLE-PROMPT.md` is the prompt for a Claude Code run that builds and fixes it. | See `uplift-os/README.md`. Short version: fill in `Config/Signing.xcconfig`, `brew install xcodegen`, double-click `Open in Xcode.command`. |
| `uplift-racing-cards/` | Animated UPLIFT Racing membership cards (Solo, Buddies, Founders) in Remotion. | `npm install`, then `npm run studio` to preview or `npm run render` for videos. `web/index.html` is a browser preview. |
| `uplift-widget-lab/card-deck/` | UPLIFT card deck page: swipeable card stack, island, balance pill, ID scan. `index.html` is the latest; `v1.html` the first take. | Open `index.html` in a browser. |
| `uplift-widget-lab/ui-builder/` | Simple UI builder: one phone, add heading, text, button, switch; pick switch, button and font styles; copy CSS. | Open `index.html` in a browser. |
| `pages/` | Copies of the pages published in Claude: redesign options, logo intros, line drawings, member cards preview, winter holidays campaign and more. | Open each folder's `index.html` in a browser. Fonts load from Google Fonts. |

## Get it on another computer

```
git clone https://github.com/maksimartur/UPLIFT-PLAN.git
```

Node 18+ for the Remotion project; Xcode 15+ and XcodeGen for UPLIFT OS.

All names, balances and member details in these projects are sample data.
