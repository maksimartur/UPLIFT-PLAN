// UPLIFT OS 10 · live values
// Most widgets show the mockup's fixed sample figures. These few read the shared store
// or the clock, so Home, the widgets and the Watch agree.

import Foundation

extension WidgetSpec {
    func liveContent(_ snapshot: LiveSnapshot, now: Date) -> TileContent {
        switch id {
        case WID.buildStatus:
            switch snapshot.build.phase(at: now) {
            case .idle: return .status(.off, "Nothing building")
            case .running(let p): return .status(.warn, "Sample · \(p)%")
            case .done: return .status(.ok, "Sample finished")
            }

        case WID.buildCompletion:
            switch snapshot.build.phase(at: now) {
            case .idle: return .ring(0, "No build connected")
            case .running(let p): return .ring(p, "Sample build")
            case .done: return .ring(100, "Sample build")
            }

        case WID.lastBuild:
            if case .done(let end) = snapshot.build.phase(at: now) {
                return .number(end.formatted(date: .omitted, time: .shortened), "Sample build")
            }
            return content

        case WID.startBuild:
            if snapshot.build.isRunning(at: now) {
                return .button("Build", "Sample running")
            }
            return .button("Build", "Runs a 12-second sample")

        case WID.date:
            let day = Calendar.current.component(.day, from: now)
            return .big("\(day)", now.formatted(.dateTime.weekday(.wide)))

        case WID.shareLinks:
            return .number("\(snapshot.activeLinks)", "Active")

        case WID.newLink:
            return .button("Link", "24 hours, 1 download")

        case WID.securityDevices:
            return .number("\(snapshot.devicesWithAccess)", "With access")

        default:
            return content
        }
    }

    /// What tapping this widget opens. The mockup's widget groups and apps don't match
    /// (Build, Computers, Studio and Security have no app), so those open the nearest app.
    var opens: TileTarget {
        switch group {
        case "Build": return .buildCard
        case "Computers", "Security": return .app("Devices")
        case "Studio": return title == "Studio TV" ? .app("TV") : .app("Calendar")
        default: return .app(group)
        }
    }

    /// Whether the widget's next value depends on the clock or the sample build.
    var isTimeSensitive: Bool {
        switch id {
        case WID.buildStatus, WID.buildCompletion, WID.lastBuild, WID.startBuild, WID.date: return true
        default: return false
        }
    }
}

enum TileTarget: Equatable {
    case buildCard
    case app(String)

    var label: String {
        switch self {
        case .buildCard: return "Build"
        case .app(let name): return name
        }
    }
}
