// UPLIFT OS 10 · shared store
// One small store in the App Group, so the app, its widgets and (through the iPhone) the Watch
// all see the same Home tiles, sample build, share links and device list.
// Everything here is sample data kept on the device. Nothing is sent anywhere.

import Foundation

final class SharedStore {
    static let shared = SharedStore()

    /// The App Group id, read from the target's Info.plist (UpliftAppGroup), which the
    /// project fills in from BUNDLE_PREFIX in Config/Signing.xcconfig.
    static var appGroupID: String {
        (Bundle.main.object(forInfoDictionaryKey: "UpliftAppGroup") as? String) ?? ""
    }

    private let defaults: UserDefaults

    init() {
        let id = SharedStore.appGroupID
        if !id.isEmpty, !id.contains("$("), let group = UserDefaults(suiteName: id) {
            defaults = group
        } else {
            // Without an App Group (for example before signing is set up) the app still
            // works; widgets just fall back to the sample values.
            defaults = .standard
        }
    }

    // MARK: Keys

    private enum Key {
        static let picked = "uplift.picked"
        static let build = "uplift.build"
        static let links = "uplift.links"
        static let removedDevices = "uplift.removedDevices"
        static let theme = "uplift.theme"
    }

    // MARK: Values

    /// Widgets picked for Home, in order.
    var picked: [Int] {
        get {
            guard let ids = read([Int].self, Key.picked) else { return WidgetCatalog.defaultHome }
            return ids.filter { $0 >= 0 && $0 < WidgetCatalog.all.count }
        }
        set { write(newValue, Key.picked) }
    }

    var build: BuildState {
        get { read(BuildState.self, Key.build) ?? BuildState() }
        set { write(newValue, Key.build) }
    }

    var links: [DropLink] {
        get { read([DropLink].self, Key.links) ?? DropLink.seed }
        set { write(newValue, Key.links) }
    }

    var removedDevices: [String] {
        get { read([String].self, Key.removedDevices) ?? [] }
        set { write(newValue, Key.removedDevices) }
    }

    var theme: ThemePreference {
        get { ThemePreference(rawValue: defaults.string(forKey: Key.theme) ?? "") ?? .auto }
        set { defaults.set(newValue.rawValue, forKey: Key.theme) }
    }

    func snapshot() -> LiveSnapshot {
        LiveSnapshot(build: build, links: links, removedDevices: removedDevices)
    }

    // MARK: Actions shared by the app and the widget buttons

    /// Starts a sample build unless one is already running. Returns the build as it now stands.
    @discardableResult
    func startSampleBuild(now: Date = Date()) -> BuildState {
        let current = build
        if current.isRunning(at: now) { return current }
        let next = BuildState(start: now, end: now.addingTimeInterval(BuildState.sampleDuration))
        build = next
        return next
    }

    func resetBuild() {
        build = BuildState()
    }

    @discardableResult
    func addLink() -> DropLink {
        let link = DropLink.make()
        var all = links
        all.append(link)
        links = all
        return link
    }

    // MARK: Encoding

    private func read<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
        guard let data = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }

    private func write<T: Encodable>(_ value: T, _ key: String) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        defaults.set(data, forKey: key)
    }
}
