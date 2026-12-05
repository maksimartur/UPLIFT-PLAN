// UPLIFT OS 10 · Apple Watch
// The mockup's glance first (a coral label over light text, tap for the next one), then the
// tiles picked for Home. Always dark. Data comes from the iPhone; nothing is sent from here.

import SwiftUI

@main
struct UpliftWatchApp: App {
    @StateObject private var model = WatchModel()

    var body: some Scene {
        WindowGroup {
            WatchRootView()
                .environmentObject(model)
                .preferredColorScheme(.dark)
                .onAppear { model.activate() }
                .onOpenURL { url in model.handle(url: url) }
        }
    }
}
