// UPLIFT OS 10 · sample build on the Lock Screen and in the Dynamic Island (iPhone)
// Coral like the build card, with the bar filling from the start and end times.

#if os(iOS) && !targetEnvironment(macCatalyst)
import ActivityKit
import SwiftUI
import WidgetKit

struct BuildLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: BuildActivityAttributes.self) { context in
            BuildActivityLockView(state: context.state)
                .activityBackgroundTint(Color.upliftCoral)
                .activitySystemActionForegroundColor(Color.upliftOnCoral)
                .widgetURL(URL(string: "uplift://build"))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text("BUILD COMPLETION")
                        .font(.inter(12, .medium))
                        .foregroundStyle(Color.upliftCoral)
                        .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    BuildRemaining(state: context.state)
                        .font(.inter(14))
                        .foregroundStyle(.white)
                        .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    BuildBar(state: context.state, tint: Color.upliftCoral)
                        .padding(.horizontal, 6)
                        .padding(.top, 6)
                }
            } compactLeading: {
                BuildRing(state: context.state)
            } compactTrailing: {
                BuildRemaining(state: context.state)
                    .font(.inter(13))
                    .foregroundStyle(Color.upliftCoral)
                    .frame(maxWidth: 44)
            } minimal: {
                BuildRing(state: context.state)
            }
            .widgetURL(URL(string: "uplift://build"))
            .keylineTint(Color.upliftCoral)
        }
    }
}

struct BuildActivityLockView: View {
    let state: BuildActivityAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("BUILD COMPLETION")
                    .font(.inter(12, .medium))
                    .tracking(0.5)
                Spacer()
                if state.finished {
                    Text("Sample · 100%").font(.inter(14))
                } else {
                    BuildRemaining(state: state).font(.inter(14))
                }
            }
            BuildBar(state: state, tint: Color.upliftOnCoral)
            Text(state.finished ? "Finished. Nothing was deployed." : "Sample build. Nothing is deployed.")
                .font(.inter(13))
                .opacity(0.8)
        }
        .foregroundStyle(Color.upliftOnCoral)
        .padding(18)
    }
}

/// The bar fills by itself from the start and end times, so no updates are needed.
struct BuildBar: View {
    let state: BuildActivityAttributes.ContentState
    let tint: Color

    var body: some View {
        if state.finished {
            ProgressView(value: 1)
                .progressViewStyle(.linear)
                .tint(tint)
        } else {
            ProgressView(timerInterval: state.start...max(state.end, state.start.addingTimeInterval(1)), countsDown: false) {
                EmptyView()
            } currentValueLabel: {
                EmptyView()
            }
            .progressViewStyle(.linear)
            .tint(tint)
        }
    }
}

struct BuildRing: View {
    let state: BuildActivityAttributes.ContentState

    var body: some View {
        if state.finished {
            Image(systemName: "checkmark.circle.fill")
                .foregroundStyle(Color.upliftCoral)
        } else {
            ProgressView(timerInterval: state.start...max(state.end, state.start.addingTimeInterval(1)), countsDown: false) {
                EmptyView()
            } currentValueLabel: {
                EmptyView()
            }
            .progressViewStyle(.circular)
            .tint(Color.upliftCoral)
        }
    }
}

/// Seconds left while it runs, then 100%.
struct BuildRemaining: View {
    let state: BuildActivityAttributes.ContentState

    var body: some View {
        if state.finished {
            Text("100%")
        } else {
            Text(timerInterval: state.start...max(state.end, state.start.addingTimeInterval(1)), countsDown: true)
                .monospacedDigit()
                .multilineTextAlignment(.trailing)
        }
    }
}
#endif
