# Prompt for Fable

Open Claude Code on your Mac in this UPLIFT-OS folder (it needs Xcode), then paste everything below the line.

---

You're working on UPLIFT OS 10, a native SwiftUI app in this folder. It's one app for iPhone, iPad and Mac (Mac Catalyst), with an Apple Watch app, home screen and lock screen widgets, Watch complications, a Live Activity for a sample build, and local notifications. It was written without a compiler, so your first job is to make it build and run. Read README.md first.

Project
- project.yml (XcodeGen) makes UPLIFT-OS.xcodeproj. Change project.yml, never the generated project, and run `xcodegen generate` after each change.
- Targets: UpliftOS (iOS 17 and Mac Catalyst 17), UpliftWidgets, UpliftWatch (watchOS 10), UpliftWatchWidgets.
- Folders: App/ (screens), Shared/ (code used by every target), Widgets/, Watch/, Config/ (signing, plists, entitlements).
- Swift 5 language mode. Keep it.

Do this, in order
1. Run `xcodegen generate`.
2. Build with xcodebuild: the "UPLIFT OS" scheme for an iPhone simulator, an iPad simulator and Mac Catalyst, then "UPLIFT OS Watch" for a Watch simulator. Fix every error with the smallest change that keeps the design. Rebuild until all four succeed, then clear the warnings you can.
3. Run the app in the iPhone simulator and check:
   - Home shows Calendar · Next, Build · Build status and Messages · Unread.
   - The apps button opens the launcher; Widgets opens the gallery, where + adds a tile and ✓ removes it.
   - Tapping a tile opens its app sheet; Close and a tap outside close it.
   - The coral build bubble opens the build card, and Sample fills the bar over 12 seconds.
   - Apps › System › Send samples delivers three alerts over 15 seconds.
4. Check the widgets appear in the widget gallery, and that the Build widget's button starts the sample.
5. Report what you changed, file by file, and anything you couldn't check.

Design rules (from the builder notes)
- Inter only: weight 300 for body and figures, 400 for titles and buttons, 500 only on BUILD COMPLETION.
- Coral #FF6F59 only for the build bubble and card, progress strokes, the last bar of a chart and Watch labels.
- Corners: widgets, chat box and build card 22pt; sheets 24pt; toast 14pt.
- Tiles are 150pt cells with 12pt gaps: S is 1 by 1, M 2 wide, L 2 by 2.
- One overlay at a time, and Esc closes it. Touch areas at least 44pt. Motion stops when Reduce Motion is on.

Rules
- Everything is sample data. No button may send, charge, call, connect or deploy anything.
- Don't deploy, publish, upload or archive for the App Store. Don't touch Squarespace or Acuity. Don't buy anything.
- Keep the project private: don't push it anywhere or make a repository.
- Don't change Config/Signing.xcconfig. If signing blocks a build, stop and ask me.
- Ask me before adding any package or dependency.
