// UPLIFT OS 10 · widget buttons
// The Build and New link widgets have real buttons. Both only touch sample data on the device:
// nothing is built, deployed, sent or shared.

import AppIntents
import Foundation
import WidgetKit

extension Notification.Name {
    /// Posted after a widget button changed the shared store, so an open app can refresh.
    static let upliftStoreChanged = Notification.Name("UpliftStoreChanged")
}

struct SampleBuildIntent: AppIntent {
    static let title: LocalizedStringResource = "Run sample build"
    static let description = IntentDescription("Fills the build bar over 12 seconds. Nothing is built or deployed.")

    func perform() async throws -> some IntentResult {
        let now = Date()
        let store = SharedStore.shared
        let wasRunning = store.build.isRunning(at: now)
        let build = store.startSampleBuild(now: now)
        if !wasRunning {
            if let end = build.end { BuildNotice.schedule(at: end) }
            BuildActivity.start(build)
        }
        WidgetCenter.shared.reloadAllTimelines()
        await MainActor.run {
            NotificationCenter.default.post(name: .upliftStoreChanged, object: nil)
        }
        return .result()
    }
}

#if os(iOS) && !targetEnvironment(macCatalyst)
/// Run in the app's process, which is what lets the button start the Live Activity.
extension SampleBuildIntent: LiveActivityIntent {}
#endif

struct NewLinkIntent: AppIntent {
    static let title: LocalizedStringResource = "New share link"
    static let description = IntentDescription("Makes a sample link that lasts 24 hours and one download. Nothing is shared.")

    func perform() async throws -> some IntentResult {
        SharedStore.shared.addLink()
        WidgetCenter.shared.reloadAllTimelines()
        await MainActor.run {
            NotificationCenter.default.post(name: .upliftStoreChanged, object: nil)
        }
        return .result()
    }
}
