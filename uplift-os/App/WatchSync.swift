// UPLIFT OS 10 · iPhone side of the Watch sync
// Sends the Home tiles, sample build, share links and device list to the Watch app,
// which keeps its own copy for its pages and complications.

import Foundation

#if os(iOS) && !targetEnvironment(macCatalyst)
import WatchConnectivity

final class WatchSync: NSObject, WCSessionDelegate {
    static let shared = WatchSync()

    private var lastContext: [String: Any]?

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func push(_ context: [String: Any]) {
        lastContext = context
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
        try? session.updateApplicationContext(context)
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if activationState == .activated, let context = lastContext {
            DispatchQueue.main.async { self.push(context) }
        }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }
}

#else

/// The Mac has no paired Watch.
final class WatchSync {
    static let shared = WatchSync()
    func activate() {}
    func push(_ context: [String: Any]) {}
}

#endif
