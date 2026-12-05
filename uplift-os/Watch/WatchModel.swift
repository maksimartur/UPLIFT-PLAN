// UPLIFT OS 10 · Watch side of the sync
// Receives the Home tiles, sample build, share links and device list from the iPhone, keeps
// a copy in the Watch's App Group for the complications, and refreshes them.

import Foundation
import WatchConnectivity
import WidgetKit

final class WatchModel: NSObject, ObservableObject, WCSessionDelegate {
    @Published var picked: [Int]
    @Published var build: BuildState
    @Published var links: [DropLink]
    @Published var removedDevices: [String]
    @Published var page: WatchPage = .glance
    @Published var glance: GlanceStep = .build

    private let store = SharedStore.shared

    override init() {
        picked = store.picked
        build = store.build
        links = store.links
        removedDevices = store.removedDevices
        super.init()
    }

    var snapshot: LiveSnapshot {
        LiveSnapshot(build: build, links: links, removedDevices: removedDevices)
    }

    func activate() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.delegate == nil {
            session.delegate = self
            session.activate()
        }
    }

    /// Complications open the glance they show.
    func handle(url: URL) {
        guard url.scheme == "uplift" else { return }
        page = .glance
        switch url.host ?? "" {
        case "build": glance = .build
        case "app":
            let name = url.pathComponents.filter { $0 != "/" }.first ?? ""
            glance = name == "Share" ? .shares : .next
        default: break
        }
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        let context = session.receivedApplicationContext
        if !context.isEmpty { apply(context) }
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        apply(applicationContext)
    }

    private func apply(_ context: [String: Any]) {
        let picked = context["picked"] as? [Int]
        let start = context["buildStart"] as? Double ?? 0
        let end = context["buildEnd"] as? Double ?? 0
        let build = start > 0
            ? BuildState(start: Date(timeIntervalSince1970: start), end: Date(timeIntervalSince1970: end))
            : BuildState()
        let links = (context["links"] as? Data).flatMap { try? JSONDecoder().decode([DropLink].self, from: $0) }
        let removed = context["removed"] as? [String]

        DispatchQueue.main.async {
            if let picked = picked {
                self.picked = picked
                self.store.picked = picked
            }
            self.build = build
            self.store.build = build
            if let links = links {
                self.links = links
                self.store.links = links
            }
            if let removed = removed {
                self.removedDevices = removed
                self.store.removedDevices = removed
            }
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}

enum WatchPage: Hashable {
    case glance, home
}

/// The three glances from the mockup, in order.
enum GlanceStep: CaseIterable {
    case build, next, shares

    var label: String {
        switch self {
        case .build: return "Build"
        case .next: return "Next"
        case .shares: return "Shares"
        }
    }

    func value(_ snapshot: LiveSnapshot, now: Date) -> String {
        switch self {
        case .build: return snapshot.build.statusLine(at: now)
        case .next: return "Mon 10:30"
        case .shares:
            let count = snapshot.activeLinks
            return count == 0 ? "None" : "\(count) active"
        }
    }

    var next: GlanceStep {
        switch self {
        case .build: return .next
        case .next: return .shares
        case .shares: return .build
        }
    }
}
