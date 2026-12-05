// UPLIFT OS 10 · Watch screens

import SwiftUI

struct WatchRootView: View {
    @EnvironmentObject private var model: WatchModel

    var body: some View {
        TabView(selection: $model.page) {
            GlancePage()
                .tag(WatchPage.glance)
            WatchHomePage()
                .tag(WatchPage.home)
        }
        .tabViewStyle(.verticalPage)
        .background(Color.black)
    }
}

/// A coral label over 15pt light text. A tap moves to the next glance.
struct GlancePage: View {
    @EnvironmentObject private var model: WatchModel

    var body: some View {
        let running = model.build.isRunning(at: Date())
        TimelineView(.periodic(from: .now, by: running ? 1 : 60)) { context in
            VStack(alignment: .leading, spacing: 4) {
                Text(model.glance.label)
                    .font(.inter(13, .regular))
                    .foregroundStyle(Color.upliftCoral)
                Text(model.glance.value(model.snapshot, now: context.date))
                    .font(.inter(15))
                    .foregroundStyle(Color(hex: 0xF2F4F3))
                    .monospacedDigit()
                if model.glance == .build, model.build.start != nil {
                    ProgressView(value: model.build.progress(at: context.date))
                        .tint(Color.upliftCoral)
                        .padding(.top, 6)
                }
                Spacer()
                Text("Tap for next")
                    .font(.inter(11))
                    .foregroundStyle(Color.white.opacity(0.4))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .padding(.horizontal, 8)
            .contentShape(Rectangle())
            .onTapGesture { model.glance = model.glance.next }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isButton)
            .accessibilityHint("Shows the next glance")
        }
    }
}

/// The tiles picked for Home on the iPhone, one line each: app in coral, title, value.
struct WatchHomePage: View {
    @EnvironmentObject private var model: WatchModel

    var body: some View {
        let running = model.build.isRunning(at: Date())
        TimelineView(.periodic(from: .now, by: running ? 1 : 60)) { context in
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Home")
                        .font(.inter(13, .regular))
                        .foregroundStyle(Color.white.opacity(0.5))
                    if model.picked.isEmpty {
                        Text("Nothing on Home yet. Add widgets on your iPhone.")
                            .font(.inter(14))
                            .foregroundStyle(Color(hex: 0xF2F4F3))
                    }
                    ForEach(model.picked, id: \.self) { id in
                        if let spec = WidgetCatalog.spec(id) {
                            let content = spec.liveContent(model.snapshot, now: context.date)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(spec.group)
                                    .font(.inter(11.5, .regular))
                                    .foregroundStyle(Color.upliftCoral)
                                Text(spec.title)
                                    .font(.inter(12))
                                    .foregroundStyle(Color.white.opacity(0.6))
                                Text(content.headline)
                                    .font(.inter(16))
                                    .foregroundStyle(Color(hex: 0xF2F4F3))
                                    .lineLimit(2)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(10)
                            .background(
                                RoundedRectangle(cornerRadius: 16, style: .continuous)
                                    .fill(Color(hex: 0x1A1C1C))
                            )
                            .accessibilityElement(children: .combine)
                        }
                    }
                }
                .padding(.horizontal, 4)
            }
        }
    }
}
