// UPLIFT OS 10 · app state
// One calm screen and one overlay at a time. Everything is sample data: no button sends,
// charges, calls or connects anything.

import SwiftUI
import WidgetKit
#if canImport(UIKit)
import UIKit
#endif

struct ChatLine: Identifiable, Equatable {
    let id = UUID()
    let mine: Bool
    let text: String
}

enum Overlay: Equatable {
    case none
    case launcher
    case gallery
    case sheet(String)
}

final class OSModel: ObservableObject {
    /// Apps in the launcher, in the mockup's order. Widgets opens the gallery.
    static let launcherApps = [
        "Widgets", "Calendar", "Booking", "Finances", "TV", "Messages", "Workshops", "Share",
        "Devices", "Leads", "Careers", "Mail", "Racing", "System", "Lab"
    ]

    @Published var overlay: Overlay = .none
    @Published var picked: [Int]
    @Published var messages: [ChatLine] = [
        ChatLine(mine: false, text: "Three appointments today."),
        ChatLine(mine: true, text: "Draft Monday reminders"),
        ChatLine(mine: false, text: "Two drafts are ready for you to send.")
    ]
    @Published var buildOpen = false
    @Published var build: BuildState
    @Published var links: [DropLink]
    @Published var removedDevices: [String]
    @Published var theme: ThemePreference
    @Published var galleryFilter = "All"
    @Published private(set) var toast: String?
    @Published private(set) var toastID = 0
    /// Bumped when a sample build finishes, for the success haptic.
    @Published private(set) var buildFinishedCount = 0

    private let store = SharedStore.shared

    init() {
        picked = store.picked
        build = store.build
        links = store.links
        removedDevices = store.removedDevices
        theme = store.theme
    }

    // MARK: Refresh

    /// Picks up changes made elsewhere, such as a widget button starting a sample build.
    func reloadFromStore() {
        picked = store.picked
        build = store.build
        links = store.links
        removedDevices = store.removedDevices
        if build.start != nil, case .done = build.phase(at: Date()) {
            BuildActivity.finish(build)
        }
    }

    // MARK: Overlays

    func toggleLauncher() {
        overlay = overlay == .none ? .launcher : .none
    }

    func close() {
        overlay = .none
    }

    func openFromLauncher(_ name: String) {
        if name == "Widgets" {
            overlay = .gallery
        } else {
            open(app: name)
        }
    }

    func open(app name: String) {
        guard OSModel.launcherApps.contains(name), name != "Widgets" else {
            overlay = .none
            return
        }
        overlay = .sheet(name)
        if name == "Messages" { Notifier.shared.clearBadge() }
    }

    func open(_ target: TileTarget) {
        switch target {
        case .buildCard:
            overlay = .none
            buildOpen = true
        case .app(let name):
            open(app: name)
        }
    }

    /// Handles uplift:// links from widgets: uplift://widget/16, uplift://app/Messages, uplift://build
    func handle(url: URL) {
        guard url.scheme == "uplift" else { return }
        let part = url.pathComponents.filter { $0 != "/" }.first ?? ""
        switch url.host ?? "" {
        case "widget":
            if let id = Int(part), let spec = WidgetCatalog.spec(id) { open(spec.opens) }
        case "app":
            open(app: part)
        case "build":
            open(.buildCard)
        case "gallery":
            overlay = .gallery
        default:
            break
        }
    }

    // MARK: Home and gallery

    func isOnHome(_ id: Int) -> Bool { picked.contains(id) }

    /// + adds the widget to the end of Home; ✓ removes it.
    func toggleOnHome(_ id: Int) {
        if let index = picked.firstIndex(of: id) {
            picked.remove(at: index)
        } else {
            picked.append(id)
        }
        savePicked()
    }

    func removeFromHome(_ id: Int) {
        picked.removeAll { $0 == id }
        savePicked()
    }

    private func savePicked() {
        store.picked = picked
        pushToWatch()
    }

    // MARK: Chat

    /// The chat is a sample: it only ever drafts. The person taps Send.
    func send(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        messages.append(ChatLine(mine: true, text: trimmed))
        messages.append(ChatLine(mine: false, text: "Drafted. You tap Send."))
    }

    // MARK: Build bubble

    func openBuildCard() {
        buildOpen = true
    }

    /// Sample: fills the bar over 12 seconds and stays at 100%. Tapping it again while it runs does nothing.
    func startSample() {
        let now = Date()
        if build.isRunning(at: now) { return }
        build = store.startSampleBuild(now: now)
        if let end = build.end {
            Notifier.shared.scheduleBuildComplete(at: end)
        }
        BuildActivity.start(build)
        WidgetCenter.shared.reloadAllTimelines()
        pushToWatch()
    }

    /// Called when the sample reaches 100%.
    func sampleDidFinish() {
        guard build.start != nil, case .done = build.phase(at: Date()) else { return }
        buildFinishedCount += 1
        BuildActivity.finish(build)
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// Close: stops the sample, empties the bar, and shrinks the card back into the bubble.
    func closeBuildCard() {
        let wasRunning = build.start != nil
        build = BuildState()
        store.resetBuild()
        buildOpen = false
        Notifier.shared.cancelBuildComplete()
        BuildActivity.cancel()
        if wasRunning {
            WidgetCenter.shared.reloadAllTimelines()
            pushToWatch()
        }
    }

    // MARK: Share

    func newLink() {
        store.addLink()
        links = store.links
        showToast("Link ready. 24 hours, 1 download.")
        linksChanged()
    }

    func openLink(_ code: String) {
        guard let index = links.firstIndex(where: { $0.code == code }) else { return }
        links[index].used = true
        store.links = links
        showToast("Opened once. Used up.")
        linksChanged()
    }

    func turnOffLink(_ code: String) {
        guard let index = links.firstIndex(where: { $0.code == code }) else { return }
        links[index].on = false
        store.links = links
        linksChanged()
    }

    private func linksChanged() {
        WidgetCenter.shared.reloadAllTimelines()
        pushToWatch()
    }

    // MARK: Devices

    /// The four devices from the mockup, plus this iPad when running on one.
    var devices: [String] {
        let base = ["MacBook Pro", "MacBook Air", "iPhone", "Apple Watch"]
        return DeviceInfo.isPad ? ["iPad"] + base : base
    }

    var thisDevice: String { DeviceInfo.thisDeviceName }

    func removeDevice(_ name: String) {
        guard name != thisDevice, !removedDevices.contains(name) else { return }
        removedDevices.append(name)
        store.removedDevices = removedDevices
        showToast("Access removed.")
        WidgetCenter.shared.reloadAllTimelines()
        pushToWatch()
    }

    // MARK: Theme

    func setTheme(_ value: ThemePreference) {
        theme = value
        store.theme = value
    }

    var colorScheme: ColorScheme? {
        switch theme {
        case .auto: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }

    // MARK: Toast

    /// Slides down from the top and goes after 2.6 seconds.
    func showToast(_ text: String) {
        toast = text
        toastID += 1
    }

    func hideToast(id: Int) {
        if id == toastID { toast = nil }
    }

    // MARK: Watch

    func pushToWatch() {
        let linkData = (try? JSONEncoder().encode(links)) ?? Data()
        WatchSync.shared.push([
            "picked": picked,
            "buildStart": build.start?.timeIntervalSince1970 ?? 0,
            "buildEnd": build.end?.timeIntervalSince1970 ?? 0,
            "links": linkData,
            "removed": removedDevices,
            "sent": Date().timeIntervalSince1970
        ])
    }
}

enum DeviceInfo {
    /// Set once at launch by UpliftOSApp (on the main thread), since UIDevice is main-thread only.
    static var isPad = false

    static var isMac: Bool {
        #if targetEnvironment(macCatalyst)
        return true
        #else
        return false
        #endif
    }

    /// The row marked as this device in the Devices sheet.
    static var thisDeviceName: String {
        if isMac { return "MacBook Pro" }
        if isPad { return "iPad" }
        return "iPhone"
    }

    static var thisDeviceLabel: String {
        if isMac { return "this Mac" }
        if isPad { return "this iPad" }
        return "this iPhone"
    }
}
