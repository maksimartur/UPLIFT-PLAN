// UPLIFT OS 10 · every screen: frame, top bar, Home, chat bar and one overlay at a time
// Layout follows the window's width, not the device: under 700pt it behaves like the
// iPhone frame (no computer labels, 2-column launcher, narrower chat box).

import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

struct OSScreen: View {
    @EnvironmentObject private var model: OSModel
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let p = Palette(scheme)
        GeometryReader { geo in
            let compact = geo.size.width < 700
            ZStack {
                OSBackground()

                VStack(spacing: 0) {
                    TopBar(showsClock: !compact)
                    HomeView(isPhone: compact)
                        .frame(maxHeight: .infinity)
                    ChatDock(isPhone: compact, availableWidth: geo.size.width)
                        .padding(.top, 8)
                        .padding(.bottom, compact ? 6 : 18)
                }

                if !compact {
                    ComputerLabels()
                        .allowsHitTesting(false)
                }

                overlayView(width: geo.size.width, compact: compact)

                ToastView(text: model.toast, palette: p)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .background(EscapeShortcut(enabled: model.overlay != .none) { model.close() })
        .animation(reduceMotion ? nil : .easeOut(duration: 0.25), value: model.overlay)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.3), value: model.toastID)
        .task(id: model.toastID) {
            let id = model.toastID
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            model.hideToast(id: id)
        }
        .task(id: model.build.end) {
            // Fires the haptic, ends the Live Activity and refreshes the widgets at 100%.
            guard let end = model.build.end else { return }
            let wait = end.timeIntervalSinceNow
            if wait > 0 {
                try? await Task.sleep(nanoseconds: UInt64(wait * 1_000_000_000))
            }
            if Task.isCancelled { return }
            model.sampleDidFinish()
        }
    }

    @ViewBuilder
    private func overlayView(width: CGFloat, compact: Bool) -> some View {
        switch model.overlay {
        case .none:
            EmptyView()
        case .launcher:
            LauncherView(width: width)
                .transition(.opacity)
                .zIndex(2)
        case .gallery:
            GalleryView(isPhone: compact)
                .transition(.opacity)
                .zIndex(2)
        case .sheet(let name):
            AppSheetView(name: name)
                .id(name)
                .transition(.opacity)
                .zIndex(2)
        }
    }
}

/// The OS colour with a faint coral glow rising from the bottom and a sage glow from the top.
struct OSBackground: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        GeometryReader { geo in
            let size = geo.size
            ZStack {
                p.os
                RadialGradient(
                    colors: [Color.upliftCoral.opacity(p.isDark ? 0.10 : 0.12), .clear],
                    center: UnitPoint(x: 0.5, y: 1.15),
                    startRadius: 0,
                    endRadius: max(size.width, size.height) * 0.6
                )
                RadialGradient(
                    colors: [Color.upliftSage.opacity(p.isDark ? 0.10 : 0.14), .clear],
                    center: UnitPoint(x: 0.5, y: -0.15),
                    startRadius: 0,
                    endRadius: max(size.width, size.height) * 0.55
                )
            }
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

/// "UPLIFT" on the left and the clock on the right, 13pt and muted. On iPhone the
/// status bar already shows the time, so the clock is left out.
struct TopBar: View {
    let showsClock: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        HStack {
            Text("UPLIFT")
                .tracking(1)
            Spacer()
            if showsClock {
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    Text(context.date.formatted(date: .omitted, time: .shortened))
                        .monospacedDigit()
                }
            }
        }
        .font(.inter(13))
        .foregroundStyle(p.mute)
        .padding(.horizontal, 22)
        .padding(.top, 10)
        .padding(.bottom, 6)
    }
}

/// "MacBook Pro" with a grey dot on the left edge and "MacBook Air" on the right edge, at
/// mid-height. Static, 12pt and muted, only while the window is wider than 700pt.
struct ComputerLabels: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        HStack {
            HStack(spacing: 6) {
                Circle().fill(p.off).frame(width: 6, height: 6)
                Text("MacBook Pro")
            }
            Spacer()
            Text("MacBook Air")
        }
        .font(.inter(12))
        .foregroundStyle(p.mute)
        .padding(.horizontal, 16)
        .frame(maxHeight: .infinity)
        .accessibilityHidden(true)
    }
}

/// Slides down from the top centre and goes after 2.6 seconds.
struct ToastView: View {
    let text: String?
    let palette: Palette

    var body: some View {
        VStack {
            if let text = text {
                Text(text)
                    .font(.inter(13, relativeTo: .footnote))
                    .foregroundStyle(palette.ink)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(
                        RoundedRectangle(cornerRadius: Radius.toast, style: .continuous)
                            .fill(palette.toast)
                            .overlay(
                                RoundedRectangle(cornerRadius: Radius.toast, style: .continuous)
                                    .strokeBorder(palette.edge, lineWidth: 1)
                            )
                            .shadow(color: Color.black.opacity(palette.isDark ? 0.3 : 0.08), radius: 12, x: 0, y: 6)
                    )
                    .padding(.top, 10)
                    .padding(.horizontal, 24)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .accessibilityAddTraits(.updatesFrequently)
                    .onAppear {
                        #if canImport(UIKit)
                        UIAccessibility.post(notification: .announcement, argument: text)
                        #endif
                    }
            }
            Spacer()
        }
        .allowsHitTesting(false)
        .zIndex(3)
    }
}

/// Esc closes whichever overlay is open (hardware keyboard on iPad, and on Mac).
struct EscapeShortcut: View {
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button("Close", action: action)
            .keyboardShortcut(.cancelAction)
            .disabled(!enabled)
            .opacity(0)
            .frame(width: 0, height: 0)
            .accessibilityHidden(true)
    }
}
