# UPLIFT OS 10

A native build of the UPLIFT OS 10.0 mockup, made from the builder notes of 5 December 2026.
One app with the same screen on iPhone, iPad and Mac, plus an Apple Watch app, home screen,
lock screen and Watch widgets, a Live Activity for the build, and notifications.

Everything is sample data. No button sends, charges, calls, connects or deploys anything.

## What's in it

| Part | Where | What it does |
|---|---|---|
| App (iPhone, iPad, Mac) | `App/`, `Shared/` | Home tiles, glass chat bar, apps launcher, widget gallery, app sheets, build bubble and card, toast. Mac runs as Mac Catalyst, optimised for Mac. |
| Widgets | `Widgets/UpliftWidget.swift` | Any of the 100 widgets as a small, medium or large home screen widget on iPhone, iPad and Mac. Touch and hold, then Edit Widget, to pick one. The Build and New link buttons work on the widget. |
| Lock screen and Watch complications | `Widgets/GlanceWidget.swift` | The Watch glance from the mockup (Build, Next or Shares) as circular, rectangular, inline and Watch corner widgets. |
| Live Activity | `Widgets/BuildLiveActivity.swift` | The 12-second sample build on the Lock Screen and in the Dynamic Island. |
| Notifications | `App/Notifier.swift`, `Shared/BuildNotice.swift` | "Build complete" when the sample finishes, and System › Send samples for a message, a calendar and a booking alert. They show on a paired Apple Watch too. |
| Watch app | `Watch/` | The glance (tap for the next one) and the tiles picked for Home. Always dark. Data comes from the iPhone. |

## Run it

You need a Mac with Xcode 15 or later (Xcode 26 adds Liquid Glass on iOS 26 and macOS 26) and
[XcodeGen](https://github.com/yonaskolb/XcodeGen) (`brew install xcodegen`).

1. Open `Config/Signing.xcconfig` and set `DEVELOPMENT_TEAM` and `BUNDLE_PREFIX`.
2. Double-click `Open in Xcode.command`. It makes `UPLIFT-OS.xcodeproj` and opens it.
3. Pick the **UPLIFT OS** scheme and run it on an iPhone or iPad simulator, a device, or
   **My Mac (Mac Catalyst)**.
4. For the Watch, pick **UPLIFT OS Watch** and a paired Watch simulator.

Change `project.yml`, not the generated project, and run the command again after changes.

## Try it

- **Home:** tap a tile to open its app. Touch and hold (right-click on Mac) to remove it, or use the × on hover.
- **Widgets:** Apps › Widgets, then + to add and ✓ to remove.
- **Build:** tap the coral bubble, then Sample. The bar fills over 12 seconds, a Live Activity starts on iPhone, and "Build complete" arrives at 100%.
- **Notifications:** Apps › System › Send samples, then lock the phone. Three alerts arrive over 15 seconds.
- **Appearance:** Apps › System › Appearance follows the device, or pick Light or Dark.
- **Mac keys:** Esc closes any overlay, ⌘K opens Apps, ⇧⌘K opens Widgets, ⌘B opens the build card.

## Open questions from the builder notes, and what this build does

1. **Apps and widget groups don't match:** Build widgets open the build card, Computers and Security open Devices, Studio opens Calendar (Studio TV opens TV).
2. **Home tiles open nothing:** tiles now open their app; button widgets do what their caption says where a preview can, otherwise a toast.
3. **No touch way to remove a tile:** touch and hold for a menu with Remove from Home; the × still shows on hover.
4. **M lists show two rows:** M lists show three rows, so the third row appears.
5. **Touch targets under 44pt:** every button, chip, Close, Done and send has a 44pt touch area.
6. **Sample and Close inside the bubble's button:** they're two separate buttons on the card.
7. **Light or dark by default:** follows the device, with a choice in System.
8. **iPhone Home tiles fixed at 150pt:** Home and the gallery both use two equal columns on iPhone.

## Notes

- Figures are the mockup's sample values. Build status, the build ring, Last build, today's date,
  share link count and devices with access are live from the sample state.
- The app, widgets and Watch share data through an App Group on each device, and the iPhone sends
  it to the Watch with WatchConnectivity.
- The appearance choice applies to the app, not to widgets, which follow the device.
- Inter is included under the SIL Open Font License (`Config/Inter-OFL.txt`).
