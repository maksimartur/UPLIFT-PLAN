// UPLIFT OS 10 · Screens 3 and 4 · apps launcher and widget gallery

import SwiftUI

/// Screen 3: a plain text list of apps over a blurred veil. Tap the empty veil to close.
struct LauncherView: View {
    @EnvironmentObject private var model: OSModel
    let width: CGFloat
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        let narrow = width < 700
        let columns = Array(
            repeating: GridItem(.flexible(), spacing: narrow ? 24 : 40, alignment: .leading),
            count: narrow ? 2 : 3
        )
        let fontSize = max(17, min(22, width * 0.024))
        ZStack {
            Veil(color: p.veil)
                .onTapGesture { model.close() }
                .accessibilityLabel("Close apps")
                .accessibilityAddTraits(.isButton)
            LazyVGrid(columns: columns, alignment: .leading, spacing: narrow ? 4 : 6) {
                ForEach(OSModel.launcherApps, id: \.self) { name in
                    Button {
                        model.openFromLauncher(name)
                    } label: {
                        Text(name)
                            .font(.inter(fontSize))
                            .foregroundStyle(p.ink.opacity(0.75))
                            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(LauncherButtonStyle())
                }
            }
            .padding(24)
            .frame(maxWidth: narrow ? 420 : 720)
        }
    }
}

struct LauncherButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.55 : 1)
    }
}

/// Background colour plus a 30pt-style blur over Home.
struct Veil: View {
    let color: Color

    var body: some View {
        Rectangle()
            .fill(color)
            .background(.ultraThinMaterial)
            .ignoresSafeArea()
    }
}

/// Screen 4: every widget, filterable by app, with + to add to Home and ✓ to remove.
struct GalleryView: View {
    @EnvironmentObject private var model: OSModel
    let isPhone: Bool
    @Environment(\.colorScheme) private var scheme

    private var filters: [String] { ["All"] + WidgetCatalog.groups }

    private var shown: [WidgetSpec] {
        model.galleryFilter == "All"
            ? WidgetCatalog.all
            : WidgetCatalog.all.filter { $0.group == model.galleryFilter }
    }

    var body: some View {
        let p = Palette(scheme)
        ZStack {
            Veil(color: p.galleryVeil)
            VStack(spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Widgets")
                        .font(.inter(22, .regular, relativeTo: .title2))
                        .foregroundStyle(p.ink)
                    Text("\(shown.count)")
                        .font(.inter(13, relativeTo: .footnote))
                        .foregroundStyle(p.mute)
                    Spacer()
                    Button("Done") { model.close() }
                        .font(.inter(15, .regular, relativeTo: .body))
                        .foregroundStyle(p.ink)
                        .frame(minWidth: 44, minHeight: 44)
                        .buttonStyle(.plain)
                }
                .padding(.horizontal, 22)
                .padding(.top, 12)

                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        ForEach(filters, id: \.self) { name in
                            FilterChip(name: name, selected: model.galleryFilter == name) {
                                model.galleryFilter = name
                            }
                        }
                    }
                    .padding(.horizontal, 22)
                    .padding(.vertical, 4)
                }
                .scrollIndicators(.hidden)
                .padding(.bottom, 8)

                ScrollView(.vertical) {
                    TileLayout(maxWidth: 1140, stretchColumns: isPhone ? 2 : nil) {
                        ForEach(shown) { spec in
                            GalleryTile(spec: spec)
                                .tileSpan(spec.size)
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.bottom, 30)
                }
                .scrollIndicators(.hidden)
            }
        }
    }
}

/// 34pt pill with a 1pt line, inside a 44pt touch area. The selected chip is ink.
struct FilterChip: View {
    let name: String
    let selected: Bool
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        Button(action: action) {
            Text(name)
                .font(.inter(13))
                .foregroundStyle(selected ? p.os : p.mute)
                .padding(.horizontal, 14)
                .frame(height: 34)
                .background(Capsule().fill(selected ? p.ink : Color.clear))
                .overlay(Capsule().strokeBorder(selected ? p.ink : p.edge, lineWidth: 1))
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct GalleryTile: View {
    let spec: WidgetSpec
    @EnvironmentObject private var model: OSModel

    var body: some View {
        let added = model.isOnHome(spec.id)
        TileView(
            spec: spec,
            content: spec.liveContent(
                LiveSnapshot(build: model.build, links: model.links, removedDevices: model.removedDevices),
                now: Date()
            ),
            size: spec.size,
            reservesCorner: true
        )
        .background(TileCardBackground())
        .overlay(alignment: .topTrailing) {
            CornerButton(
                symbol: added ? "checkmark" : "plus",
                filled: added,
                label: added ? "Remove \(spec.title) from Home" : "Add \(spec.title) to Home"
            ) {
                withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) {
                    model.toggleOnHome(spec.id)
                }
            }
        }
        .accessibilityElement(children: .contain)
    }
}
