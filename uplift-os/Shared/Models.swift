// UPLIFT OS 10 · shared models
// Compiled into every target: the app (iPhone, iPad, Mac), its widgets, the Watch app and its widgets.

import Foundation

/// S is one 150pt cell, M is two cells wide, L is two by two.
enum TileSize: String, Codable, CaseIterable {
    case s, m, l

    var columns: Int {
        switch self {
        case .s: return 1
        case .m, .l: return 2
        }
    }

    var rows: Int {
        switch self {
        case .s, .m: return 1
        case .l: return 2
        }
    }

    /// How many list rows fit: one on S, three on M, six on L.
    var listRows: Int {
        switch self {
        case .s: return 1
        case .m: return 3
        case .l: return 6
        }
    }
}

/// Status dot: green for ok, amber for a warning, grey for off.
enum Dot: String, Codable {
    case ok, warn, off
}

struct ListRow: Hashable {
    let label: String
    let value: String
}

/// The eight kinds of widget in the mockup's widget kit.
enum TileContent {
    /// One figure at 34pt with a caption.
    case number(String, String)
    /// One figure at 44pt with a caption.
    case big(String, String)
    /// An 8pt dot and a line of text.
    case status(Dot, String)
    /// A coral ring with a percentage and caption.
    case ring(Int, String)
    /// Label and value rows.
    case list([ListRow])
    /// Vertical bars, the last one coral, with a caption.
    case bars([Double], String)
    /// A thin coral line with a caption.
    case spark([Double], String)
    /// An ink pill and a caption.
    case button(String, String)

    /// The main line, for small places such as the lock screen and Watch.
    var headline: String {
        switch self {
        case .number(let value, _), .big(let value, _):
            return value
        case .status(_, let text):
            return text
        case .ring(let percent, _):
            return "\(percent)%"
        case .list(let rows):
            if let first = rows.first { return "\(first.label) · \(first.value)" }
            return "Empty"
        case .bars(_, let caption), .spark(_, let caption):
            return caption
        case .button(let label, _):
            return label
        }
    }

    /// The second line, if there is one.
    var caption: String {
        switch self {
        case .number(_, let caption), .big(_, let caption), .ring(_, let caption), .button(_, let caption):
            return caption
        case .status:
            return ""
        case .list(let rows):
            if rows.count > 1 { return "\(rows[1].label) · \(rows[1].value)" }
            return ""
        case .bars, .spark:
            return ""
        }
    }
}

struct WidgetSpec: Identifiable {
    let id: Int
    let group: String
    let title: String
    let size: TileSize
    let content: TileContent

    var fullName: String { "\(group) · \(title)" }
}

/// A share link from the Share app: 24 hours, one download.
struct DropLink: Codable, Hashable, Identifiable {
    var code: String
    var on: Bool
    var used: Bool

    var id: String { code }

    /// The two links the Share widgets show on a first visit.
    static let seed: [DropLink] = [
        DropLink(code: "up-7k2qa", on: true, used: false),
        DropLink(code: "up-m41xd", on: true, used: true)
    ]

    static func make() -> DropLink {
        let letters = Array("abcdefghijklmnopqrstuvwxyz0123456789")
        var code = "up-"
        for _ in 0..<5 { code.append(letters.randomElement() ?? "x") }
        return DropLink(code: code, on: true, used: false)
    }
}

enum ThemePreference: String, Codable, CaseIterable {
    case auto, light, dark

    var label: String {
        switch self {
        case .auto: return "Auto"
        case .light: return "Light"
        case .dark: return "Dark"
        }
    }
}

/// The sample build behind the coral build bubble. It runs from `start` to `end`
/// and stays at 100% until it is closed.
struct BuildState: Codable, Equatable {
    var start: Date?
    var end: Date?

    enum Phase: Equatable {
        case idle
        case running(Int)
        case done(Date)
    }

    func phase(at now: Date) -> Phase {
        guard let start = start, let end = end, end > start else { return .idle }
        if now >= end { return .done(end) }
        let total = end.timeIntervalSince(start)
        let elapsed = now.timeIntervalSince(start)
        let percent = Int((elapsed / total) * 100)
        return .running(max(0, min(99, percent)))
    }

    func progress(at now: Date) -> Double {
        switch phase(at: now) {
        case .idle: return 0
        case .running(let p): return Double(p) / 100
        case .done: return 1
        }
    }

    func isRunning(at now: Date) -> Bool {
        if case .running = phase(at: now) { return true }
        return false
    }

    /// The status line on the build card: "Nothing building", "Sample · 48%" or "Sample · 100%".
    func statusLine(at now: Date) -> String {
        switch phase(at: now) {
        case .idle: return "Nothing building"
        case .running(let p): return "Sample · \(p)%"
        case .done: return "Sample · 100%"
        }
    }

    /// Seconds a sample build takes. The mockup's 3 seconds is too quick to see on the
    /// Lock Screen, so the native sample runs for 12.
    static let sampleDuration: TimeInterval = 12
}

/// The values that widgets, the Watch and Home tiles read live.
struct LiveSnapshot {
    var build: BuildState
    var links: [DropLink]
    var removedDevices: [String]

    var activeLinks: Int { links.filter { $0.on && !$0.used }.count }
    var devicesWithAccess: Int { max(0, 4 - removedDevices.count) }

    static let sample = LiveSnapshot(build: BuildState(), links: DropLink.seed, removedDevices: [])
}
