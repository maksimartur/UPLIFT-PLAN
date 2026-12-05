// UPLIFT OS 10 · Live Activity for the sample build (iPhone only)
// The app starts it; the widget extension draws it on the Lock Screen and in the Dynamic Island.

#if os(iOS) && !targetEnvironment(macCatalyst)
import ActivityKit
import Foundation

struct BuildActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var start: Date
        var end: Date
        var finished: Bool
    }

    var name: String
}
#endif
