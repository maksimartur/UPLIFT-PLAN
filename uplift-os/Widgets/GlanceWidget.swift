// UPLIFT OS 10 · lock screen widgets and Watch complications
// The Watch glance from the mockup: a coral label over light text. Pick Build, Next or Shares.

import AppIntents
import SwiftUI
import WidgetKit

enum GlanceKind: String, AppEnum {
    case build, next, shares

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Glance"
    static let caseDisplayRepresentations: [GlanceKind: DisplayRepresentation] = [
        .build: "Build",
        .next: "Next appointment",
        .shares: "Share links"
    ]

    var label: String {
        switch self {
        case .build: return "Build"
        case .next: return "Next"
        case .shares: return "Shares"
        }
    }

    /// What tapping the complication opens.
    var url: URL? {
        switch self {
        case .build: return URL(string: "uplift://build")
        case .next: return URL(string: "uplift://app/Calendar")
        case .shares: return URL(string: "uplift://app/Share")
        }
    }
}

struct GlanceIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Glance"
    static let description = IntentDescription("Build, your next appointment or share links. Sample data.")

    @Parameter(title: "Show", default: .build)
    var kind: GlanceKind

    init() {}

    init(kind: GlanceKind) {
        self.kind = kind
    }
}

struct GlanceEntry: TimelineEntry {
    let date: Date
    let kind: GlanceKind
    let snapshot: LiveSnapshot
}

/// The value text for each glance, from the same sample data as Home.
enum GlanceText {
    static func value(_ kind: GlanceKind, _ snapshot: LiveSnapshot, now: Date) -> String {
        switch kind {
        case .build: return snapshot.build.statusLine(at: now)
        case .next: return "Mon 10:30"
        case .shares:
            let count = snapshot.activeLinks
            return count == 0 ? "None" : "\(count) active"
        }
    }
}

struct GlanceProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> GlanceEntry {
        GlanceEntry(date: Date(), kind: .build, snapshot: SharedStore.shared.snapshot())
    }

    func snapshot(for configuration: GlanceIntent, in context: Context) async -> GlanceEntry {
        GlanceEntry(date: Date(), kind: configuration.kind, snapshot: SharedStore.shared.snapshot())
    }

    func timeline(for configuration: GlanceIntent, in context: Context) async -> Timeline<GlanceEntry> {
        let now = Date()
        let snapshot = SharedStore.shared.snapshot()
        var dates = [now]
        if configuration.kind == .build, snapshot.build.isRunning(at: now), let end = snapshot.build.end {
            var next = now.addingTimeInterval(1)
            while next < end {
                dates.append(next)
                next = next.addingTimeInterval(1)
            }
            dates.append(end)
        }
        let entries = dates.map { GlanceEntry(date: $0, kind: configuration.kind, snapshot: snapshot) }
        return Timeline(entries: entries, policy: .never)
    }

    /// The Watch has no editing screen for widgets, so it offers these three ready-made.
    func recommendations() -> [AppIntentRecommendation<GlanceIntent>] {
        [GlanceKind.build, .next, .shares].map { kind in
            AppIntentRecommendation(intent: GlanceIntent(kind: kind), description: kind.label)
        }
    }
}

struct GlanceView: View {
    let entry: GlanceEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        content
            .widgetURL(entry.kind.url)
    }

    @ViewBuilder
    private var content: some View {
        let value = GlanceText.value(entry.kind, entry.snapshot, now: entry.date)
        switch family {
        case .accessoryInline:
            Text("\(entry.kind.label) · \(value)")
                .containerBackground(for: .widget) { Color.clear }

        case .accessoryCircular:
            circular
                .containerBackground(for: .widget) { AccessoryWidgetBackground() }

        #if os(watchOS)
        case .accessoryCorner:
            Text(shortValue)
                .font(.inter(13))
                .widgetCurvesContent()
                .widgetLabel {
                    Text(entry.kind.label)
                        .foregroundStyle(Color.upliftCoral)
                }
                .containerBackground(for: .widget) { Color.clear }
        #endif

        default:
            VStack(alignment: .leading, spacing: 2) {
                Text(entry.kind.label)
                    .font(.inter(13, .regular))
                    .foregroundStyle(Color.upliftCoral)
                    .widgetAccentable()
                Text(value)
                    .font(.inter(15))
                    .lineLimit(2)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .containerBackground(for: .widget) { Color.clear }
        }
    }

    @ViewBuilder
    private var circular: some View {
        switch entry.kind {
        case .build:
            Gauge(value: entry.snapshot.build.progress(at: entry.date)) {
                Text("Build")
            } currentValueLabel: {
                Text("\(Int((entry.snapshot.build.progress(at: entry.date) * 100).rounded()))")
                    .font(.inter(15))
            }
            .gaugeStyle(.accessoryCircularCapacity)
            .tint(Color.upliftCoral)
        case .next:
            VStack(spacing: 0) {
                Text("Mon").font(.inter(11, .regular)).foregroundStyle(Color.upliftCoral).widgetAccentable()
                Text("10:30").font(.inter(14))
            }
        case .shares:
            VStack(spacing: 0) {
                Text("Links").font(.inter(11, .regular)).foregroundStyle(Color.upliftCoral).widgetAccentable()
                Text("\(entry.snapshot.activeLinks)").font(.inter(20))
            }
        }
    }

    /// Short text for the curved corner on the Watch.
    private var shortValue: String {
        switch entry.kind {
        case .build:
            let percent = Int((entry.snapshot.build.progress(at: entry.date) * 100).rounded())
            return entry.snapshot.build.start == nil ? "Idle" : "\(percent)%"
        case .next: return "10:30"
        case .shares: return "\(entry.snapshot.activeLinks)"
        }
    }
}

struct GlanceWidget: Widget {
    let kind = "UpliftGlance"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: GlanceIntent.self, provider: GlanceProvider()) { entry in
            GlanceView(entry: entry)
        }
        .configurationDisplayName("UPLIFT glance")
        .description("Build, your next appointment or share links.")
        .supportedFamilies(GlanceWidget.families)
    }

    static var families: [WidgetFamily] {
        #if os(watchOS)
        return [.accessoryCircular, .accessoryRectangular, .accessoryInline, .accessoryCorner]
        #else
        return [.accessoryCircular, .accessoryRectangular, .accessoryInline]
        #endif
    }
}
