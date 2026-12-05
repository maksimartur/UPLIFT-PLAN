// UPLIFT OS 10 · Screen 1 · Home
// The widgets picked for Home, above the chat bar. Tap a tile to open its app.
// Remove a tile by touching and holding it (right-click on Mac), or with the × that shows on hover.

import SwiftUI

struct HomeView: View {
    @EnvironmentObject private var model: OSModel
    let isPhone: Bool

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        ScrollView(.vertical) {
            if model.picked.isEmpty {
                VStack(spacing: 14) {
                    Text("Nothing on Home yet")
                        .font(.inter(17, .regular, relativeTo: .body))
                        .foregroundStyle(p.ink.opacity(0.8))
                    Text("Open Apps, then Widgets, to add some.")
                        .font(.inter(14, relativeTo: .footnote))
                        .foregroundStyle(p.mute)
                    Button {
                        model.overlay = .gallery
                    } label: {
                        Text("Add widgets")
                            .font(.inter(15, .regular, relativeTo: .body))
                            .foregroundStyle(p.os)
                            .padding(.horizontal, 20)
                            .frame(minHeight: 44)
                            .background(Capsule().fill(p.ink))
                    }
                    .buttonStyle(.plain)
                }
                .frame(maxWidth: .infinity)
                .padding(.top, 80)
            } else {
                TileLayout(maxWidth: 960, stretchColumns: isPhone ? 2 : nil) {
                    ForEach(model.picked, id: \.self) { id in
                        if let spec = WidgetCatalog.spec(id) {
                            HomeTile(spec: spec)
                                .tileSpan(spec.size)
                        }
                    }
                }
                .padding(.horizontal, isPhone ? 12 : 20)
                .padding(.vertical, isPhone ? 8 : 10)
                .animation(.spring(response: 0.35, dampingFraction: 0.85), value: model.picked)
            }
        }
        .scrollIndicators(.hidden)
    }
}

struct HomeTile: View {
    let spec: WidgetSpec
    @EnvironmentObject private var model: OSModel
    @State private var hovering = false

    var body: some View {
        TimelineView(.periodic(from: .now, by: spec.isTimeSensitive ? 1 : 60)) { context in
            TileView(
                spec: spec,
                content: spec.liveContent(liveSnapshot, now: context.date),
                size: spec.size,
                reservesCorner: true,
                onButton: { buttonTapped() }
            )
        }
        .background(TileCardBackground())
        .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: Radius.widget, style: .continuous))
        .contentShape(RoundedRectangle(cornerRadius: Radius.widget, style: .continuous))
        .onTapGesture { model.open(spec.opens) }
        .overlay(alignment: .topTrailing) {
            if hovering {
                CornerButton(symbol: "xmark", filled: false, label: "Remove \(spec.title)") {
                    model.removeFromHome(spec.id)
                }
                .transition(.opacity)
            }
        }
        .onHover { inside in
            withAnimation(.easeOut(duration: 0.2)) { hovering = inside }
        }
        .contextMenu {
            Button {
                model.open(spec.opens)
            } label: {
                Label("Open \(spec.opens.label)", systemImage: "arrow.up.forward.app")
            }
            Button(role: .destructive) {
                model.removeFromHome(spec.id)
            } label: {
                Label("Remove from Home", systemImage: "minus.circle")
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityHint("Opens \(spec.opens.label)")
        .accessibilityAction(named: "Remove from Home") { model.removeFromHome(spec.id) }
    }

    private var liveSnapshot: LiveSnapshot {
        LiveSnapshot(build: model.build, links: model.links, removedDevices: model.removedDevices)
    }

    /// Button widgets do what their caption promises, as far as a preview can.
    private func buttonTapped() {
        switch spec.id {
        case WID.startBuild:
            model.openBuildCard()
            model.startSample()
        case WID.newLink:
            model.newLink()
        default:
            if case .button(_, let caption) = spec.content {
                model.showToast("\(caption). Nothing runs from this preview.")
            }
        }
    }
}

/// The round 24pt + / ✓ / × in a tile's top right corner, with a 44pt touch area.
struct CornerButton: View {
    let symbol: String
    let filled: Bool
    let label: String
    let action: () -> Void

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(filled ? p.os : p.ink)
                .frame(width: 24, height: 24)
                .background(Circle().fill(filled ? p.ink : p.ink.opacity(0.14)))
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}
