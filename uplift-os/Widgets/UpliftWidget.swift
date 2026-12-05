// UPLIFT OS 10 · home screen widgets (iPhone, iPad and Mac)
// Any of the 100 widgets, in small, medium or large. Touch and hold the widget, then Edit
// Widget, to pick which one. The Build and New link buttons work right on the widget.

import AppIntents
import SwiftUI
import WidgetKit

// MARK: Which widget

struct WidgetChoice: AppEntity {
    let id: Int

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Widget"
    static let defaultQuery = WidgetChoiceQuery()

    var displayRepresentation: DisplayRepresentation {
        let spec = WidgetCatalog.spec(id)
        return DisplayRepresentation(
            title: "\(spec?.title ?? "Widget")",
            subtitle: "\(spec?.group ?? "")"
        )
    }
}

struct WidgetChoiceQuery: EntityStringQuery {
    func entities(for identifiers: [Int]) async throws -> [WidgetChoice] {
        identifiers.compactMap { WidgetCatalog.spec($0) == nil ? nil : WidgetChoice(id: $0) }
    }

    func suggestedEntities() async throws -> [WidgetChoice] {
        WidgetCatalog.all.map { WidgetChoice(id: $0.id) }
    }

    func entities(matching string: String) async throws -> [WidgetChoice] {
        WidgetCatalog.all
            .filter { $0.fullName.localizedCaseInsensitiveContains(string) }
            .map { WidgetChoice(id: $0.id) }
    }
}

struct ChooseWidgetIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Choose widget"
    static let description = IntentDescription("Show any UPLIFT OS widget. Figures are sample data.")

    @Parameter(title: "Widget")
    var widget: WidgetChoice?

    init() {}

    init(widget: WidgetChoice?) {
        self.widget = widget
    }
}

// MARK: Timeline

struct UpliftEntry: TimelineEntry {
    let date: Date
    let specID: Int
    let snapshot: LiveSnapshot
}

/// Which widget a family shows before the person picks one.
func defaultWidgetID(for family: WidgetFamily) -> Int {
    switch family {
    case .systemSmall: return WID.calendarNext
    case .systemMedium: return WID.buildCompletion
    default: return WID.calendarThisWeek
    }
}

/// Small, medium and large widgets map to the mockup's S, M and L footprints.
func tileSize(for family: WidgetFamily) -> TileSize {
    switch family {
    case .systemSmall: return .s
    case .systemMedium: return .m
    default: return .l
    }
}

enum TimelinePlan {
    /// One entry now. While the sample build runs, one entry a second until it reaches 100%,
    /// so the ring and status move on the widget too. Reloads again at midnight for the date.
    static func entries(specID: Int, snapshot: LiveSnapshot, now: Date = Date()) -> Timeline<UpliftEntry> {
        var dates = [now]
        let spec = WidgetCatalog.spec(specID)
        if let spec = spec, spec.isTimeSensitive, snapshot.build.isRunning(at: now), let end = snapshot.build.end {
            var next = now.addingTimeInterval(1)
            while next < end {
                dates.append(next)
                next = next.addingTimeInterval(1)
            }
            dates.append(end)
        }
        let midnight = Calendar.current.startOfDay(for: now).addingTimeInterval(24 * 60 * 60 + 5)
        let entries = dates.map { UpliftEntry(date: $0, specID: specID, snapshot: snapshot) }
        return Timeline(entries: entries, policy: .after(midnight))
    }
}

struct UpliftProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> UpliftEntry {
        UpliftEntry(date: Date(), specID: defaultWidgetID(for: context.family), snapshot: SharedStore.shared.snapshot())
    }

    func snapshot(for configuration: ChooseWidgetIntent, in context: Context) async -> UpliftEntry {
        UpliftEntry(date: Date(), specID: id(configuration, context), snapshot: SharedStore.shared.snapshot())
    }

    func timeline(for configuration: ChooseWidgetIntent, in context: Context) async -> Timeline<UpliftEntry> {
        TimelinePlan.entries(specID: id(configuration, context), snapshot: SharedStore.shared.snapshot())
    }

    func recommendations() -> [AppIntentRecommendation<ChooseWidgetIntent>] {
        [WID.calendarNext, WID.buildStatus, WID.messagesUnread, WID.buildCompletion, WID.calendarThisWeek].compactMap { id in
            guard let spec = WidgetCatalog.spec(id) else { return nil }
            return AppIntentRecommendation(intent: ChooseWidgetIntent(widget: WidgetChoice(id: id)), description: spec.fullName)
        }
    }

    private func id(_ configuration: ChooseWidgetIntent, _ context: Context) -> Int {
        if let chosen = configuration.widget?.id, WidgetCatalog.spec(chosen) != nil { return chosen }
        return defaultWidgetID(for: context.family)
    }
}

// MARK: View

struct UpliftWidgetView: View {
    let entry: UpliftEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        let spec = WidgetCatalog.spec(entry.specID) ?? WidgetCatalog.all[0]
        TileView(
            spec: spec,
            content: spec.liveContent(entry.snapshot, now: entry.date),
            size: tileSize(for: family),
            buttonOverride: interactiveButton(spec)
        )
        .containerBackground(for: .widget) { p.card }
        .widgetURL(URL(string: "uplift://widget/\(spec.id)"))
    }

    /// The two buttons that do something on the widget itself. Other button widgets open the app.
    private func interactiveButton(_ spec: WidgetSpec) -> AnyView? {
        guard case .button(let label, _) = spec.liveContent(entry.snapshot, now: entry.date) else { return nil }
        switch spec.id {
        case WID.startBuild:
            return AnyView(
                Button(intent: SampleBuildIntent()) { PillLabel(text: label) }
                    .buttonStyle(.plain)
            )
        case WID.newLink:
            return AnyView(
                Button(intent: NewLinkIntent()) { PillLabel(text: label) }
                    .buttonStyle(.plain)
            )
        default:
            return nil
        }
    }
}

struct UpliftWidget: Widget {
    let kind = "UpliftWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: ChooseWidgetIntent.self, provider: UpliftProvider()) { entry in
            UpliftWidgetView(entry: entry)
        }
        .configurationDisplayName("UPLIFT OS")
        .description("Any of the 100 UPLIFT OS widgets. Sample data.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}
