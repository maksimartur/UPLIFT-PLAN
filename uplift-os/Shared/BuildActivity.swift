// UPLIFT OS 10 · sample build on the Lock Screen and in the Dynamic Island (iPhone)
// The bar fills from the start and end times, so it keeps moving while the app is closed.
// Started by the app, or by the Build widget through SampleBuildIntent, which the system
// runs in the app's process so it is allowed to start a Live Activity.

import Foundation

#if os(iOS) && !targetEnvironment(macCatalyst)
import ActivityKit

enum BuildActivity {
    private static var current: Activity<BuildActivityAttributes>?

    static func start(_ build: BuildState) {
        guard let start = build.start, let end = build.end else { return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        cancel()
        let state = BuildActivityAttributes.ContentState(start: start, end: end, finished: false)
        let content = ActivityContent(state: state, staleDate: end.addingTimeInterval(60 * 60))
        do {
            current = try Activity.request(
                attributes: BuildActivityAttributes(name: "Sample build"),
                content: content,
                pushType: nil
            )
        } catch {
            current = nil
        }
    }

    /// Shows the finished state, then leaves it on the Lock Screen for 15 minutes.
    static func finish(_ build: BuildState) {
        guard let start = build.start, let end = build.end else { return }
        let state = BuildActivityAttributes.ContentState(start: start, end: end, finished: true)
        let content = ActivityContent(state: state, staleDate: nil)
        let activities = Activity<BuildActivityAttributes>.activities
        current = nil
        Task {
            for activity in activities {
                await activity.end(content, dismissalPolicy: .after(Date().addingTimeInterval(15 * 60)))
            }
        }
    }

    static func cancel() {
        let activities = Activity<BuildActivityAttributes>.activities
        current = nil
        Task {
            for activity in activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
    }
}

#else

/// Mac and other places without Live Activities: nothing to show.
enum BuildActivity {
    static func start(_ build: BuildState) {}
    static func finish(_ build: BuildState) {}
    static func cancel() {}
}

#endif
