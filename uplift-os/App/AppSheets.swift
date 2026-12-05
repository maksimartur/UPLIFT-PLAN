// UPLIFT OS 10 · Screen 5 · app sheets
// One card in the middle of the blurred veil for the app picked in the launcher.
// Closes on Close, Esc or a tap outside, back to Home. Sample data throughout.

import SwiftUI
import UserNotifications
#if canImport(UIKit)
import UIKit
#endif

struct AppSheetView: View {
    let name: String
    @EnvironmentObject private var model: OSModel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        GeometryReader { geo in
            ZStack {
                Veil(color: p.veil)
                    .onTapGesture { model.close() }
                    .accessibilityLabel("Close \(name)")
                    .accessibilityAddTraits(.isButton)
                ViewThatFits(in: .vertical) {
                    card(p)
                    ScrollView(.vertical) { card(p) }
                        .scrollIndicators(.hidden)
                }
                .frame(width: max(0, min(440, geo.size.width - 40)))
                .frame(maxHeight: max(0, geo.size.height - 60))
                .background(
                    RoundedRectangle(cornerRadius: Radius.sheet, style: .continuous)
                        .fill(p.sheet)
                        .overlay(
                            RoundedRectangle(cornerRadius: Radius.sheet, style: .continuous)
                                .strokeBorder(p.edge, lineWidth: 1)
                        )
                        .shadow(color: Color.black.opacity(p.isDark ? 0 : 0.1), radius: 25, x: 0, y: 20)
                )
                .clipShape(RoundedRectangle(cornerRadius: Radius.sheet, style: .continuous))
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
    }

    private func card(_ p: Palette) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(name)
                    .font(.inter(22, .regular, relativeTo: .title2))
                    .foregroundStyle(p.ink)
                Spacer()
                Button("Close") { model.close() }
                    .font(.inter(13, relativeTo: .footnote))
                    .foregroundStyle(p.mute)
                    .frame(minWidth: 44, minHeight: 44)
                    .buttonStyle(.plain)
            }
            .padding(.bottom, 10)
            SheetContent(name: name)
        }
        .padding(28)
    }
}

struct SheetContent: View {
    let name: String
    @EnvironmentObject private var model: OSModel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        switch name {
        case "Calendar":
            SheetRows(rows: [
                ("Cut and style", "Mon 10:30"),
                ("Colour", "Mon 14:00"),
                ("Consultation", "Wed 11:15")
            ])

        case "Booking":
            VStack(alignment: .leading, spacing: 0) {
                SheetRows(rows: [("Cut and style", "$65")])
                SheetActions {
                    SheetPill(primary: true, systemImage: "apple.logo", title: "Pay") {
                        model.showToast("Test mode. Nothing charged.")
                    }
                    Text("Test").font(.inter(13)).foregroundStyle(p.mute)
                }
            }

        case "Finances":
            SheetRows(rows: [
                ("This month", "$8,420"),
                ("Workshops", "$1,150"),
                ("Next payout", "Fri")
            ])

        case "TV":
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(Color.black)
                .aspectRatio(16 / 9, contentMode: .fit)
                .overlay(
                    Text("Studio playlist")
                        .font(.inter(15))
                        .foregroundStyle(Color.white.opacity(0.55))
                )

        case "Messages":
            VStack(alignment: .leading, spacing: 8) {
                Text("R.").font(.inter(13)).foregroundStyle(p.mute)
                Text("Can I move Monday to 3pm?")
                    .font(.inter(16, relativeTo: .body))
                    .foregroundStyle(p.ink)
                Text("Draft").font(.inter(13)).foregroundStyle(p.mute).padding(.top, 8)
                Text("3pm Monday works. Reply yes and it's booked.")
                    .font(.inter(16, relativeTo: .body))
                    .foregroundStyle(p.ink)
                SheetActions {
                    SheetPill(primary: true, title: "Send") {
                        model.showToast("Nothing is sent from this preview.")
                    }
                    SheetPill(primary: false, title: "Call") {
                        model.showToast("Nothing is called from this preview.")
                    }
                }
            }

        case "Workshops":
            ScrollView(.horizontal) {
                HStack(spacing: 12) {
                    ForEach(0..<3, id: \.self) { _ in
                        RoundedRectangle(cornerRadius: 18, style: .continuous)
                            .strokeBorder(p.edge, style: StrokeStyle(lineWidth: 1, dash: [4, 4]))
                            .frame(width: 150, height: 230)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollIndicators(.hidden)

        case "Share":
            ShareSheetContent()

        case "Devices":
            DevicesSheetContent()

        case "System":
            SystemSheetContent()

        default:
            Text("From OS 2.0")
                .font(.inter(13))
                .foregroundStyle(p.mute)
        }
    }
}

/// Label on the left, value on the right in muted text, 15pt.
struct SheetRows: View {
    let rows: [(String, String)]
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.offset) { item in
                HStack(spacing: 16) {
                    Text(item.element.0).foregroundStyle(p.ink)
                    Spacer(minLength: 8)
                    Text(item.element.1).foregroundStyle(p.mute).lineLimit(1)
                }
                .font(.inter(15, relativeTo: .body))
                .padding(.vertical, 10)
            }
        }
    }
}

/// Pills in a row under the content.
struct SheetActions<Content: View>: View {
    @ViewBuilder let content: () -> Content

    var body: some View {
        HStack(spacing: 10) {
            content()
        }
        .padding(.top, 16)
    }
}

/// 44pt pill: the main one is ink-filled, the others a 10% tint.
struct SheetPill: View {
    let primary: Bool
    var systemImage: String? = nil
    let title: String
    var disabled: Bool = false
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        Button(action: action) {
            HStack(spacing: 6) {
                if let systemImage = systemImage {
                    Image(systemName: systemImage)
                }
                Text(title)
            }
            .font(.inter(15, .regular, relativeTo: .body))
            .foregroundStyle(primary ? p.os : p.ink)
            .padding(.horizontal, 20)
            .frame(minHeight: 44)
            .background(Capsule().fill(primary ? p.ink : p.tint))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(disabled)
        .opacity(disabled ? 0.35 : 1)
    }
}

/// A small text button inside a row, such as open, off or Remove.
struct RowButton: View {
    let title: String
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.inter(13))
                .foregroundStyle(Palette(scheme).ink.opacity(0.8))
                .underline()
                .frame(minWidth: 44, minHeight: 36)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

// MARK: Share

struct ShareSheetContent: View {
    @EnvironmentObject private var model: OSModel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                SheetPill(primary: false, title: "AirDrop", disabled: true) {}
                SheetPill(primary: true, title: "New link") { model.newLink() }
            }
            VStack(spacing: 0) {
                ForEach(model.links) { link in
                    HStack(spacing: 16) {
                        Text(link.code)
                            .font(.inter(15, relativeTo: .body))
                            .foregroundStyle(p.ink)
                        Spacer(minLength: 8)
                        if !link.on {
                            Text("off").font(.inter(15)).foregroundStyle(p.mute)
                        } else if link.used {
                            Text("used").font(.inter(15)).foregroundStyle(p.mute)
                        } else {
                            RowButton(title: "open") { model.openLink(link.code) }
                            Text("·").foregroundStyle(p.mute)
                            RowButton(title: "off") { model.turnOffLink(link.code) }
                        }
                    }
                    .padding(.vertical, 4)
                }
            }
        }
    }
}

// MARK: Devices

struct DevicesSheetContent: View {
    @EnvironmentObject private var model: OSModel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        VStack(spacing: 0) {
            ForEach(model.devices, id: \.self) { device in
                HStack(spacing: 16) {
                    Text(device)
                        .font(.inter(15, relativeTo: .body))
                        .foregroundStyle(p.ink)
                    Spacer(minLength: 8)
                    if device == model.thisDevice {
                        Text(DeviceInfo.thisDeviceLabel).font(.inter(15)).foregroundStyle(p.mute)
                    } else if model.removedDevices.contains(device) {
                        Text("removed").font(.inter(15)).foregroundStyle(p.mute)
                    } else {
                        RowButton(title: "Remove") { model.removeDevice(device) }
                    }
                }
                .padding(.vertical, 4)
            }
        }
    }
}

// MARK: System

/// New in the native build: notifications and appearance live in System.
struct SystemSheetContent: View {
    @EnvironmentObject private var model: OSModel
    @Environment(\.colorScheme) private var scheme
    @State private var status: UNAuthorizationStatus = .notDetermined

    var body: some View {
        let p = Palette(scheme)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 16) {
                Text("Notifications").foregroundStyle(p.ink)
                Spacer(minLength: 8)
                Text(statusText).foregroundStyle(p.mute)
            }
            .font(.inter(15, relativeTo: .body))
            .padding(.vertical, 10)

            SheetActions {
                switch status {
                case .notDetermined:
                    SheetPill(primary: true, title: "Allow") {
                        Task {
                            await Notifier.shared.request()
                            await refresh()
                        }
                    }
                case .denied:
                    SheetPill(primary: true, title: "Open Settings") { openSettings() }
                default:
                    SheetPill(primary: true, title: "Send samples") {
                        Notifier.shared.sendSamples()
                        model.showToast("Three sample alerts in the next 15 seconds.")
                    }
                }
            }
            .padding(.bottom, 14)

            Text("Appearance")
                .font(.inter(15, relativeTo: .body))
                .foregroundStyle(p.ink)
                .padding(.vertical, 10)
            HStack(spacing: 6) {
                ForEach(ThemePreference.allCases, id: \.self) { option in
                    FilterChip(name: option.label, selected: model.theme == option) {
                        model.setTheme(option)
                    }
                }
            }

            SheetRows(rows: [("Version", "UPLIFT OS 10.0")])
                .padding(.top, 10)
        }
        .task { await refresh() }
    }

    private var statusText: String {
        switch status {
        case .authorized, .provisional, .ephemeral: return "On"
        case .denied: return "Off"
        case .notDetermined: return "Not asked yet"
        @unknown default: return "Unknown"
        }
    }

    private func refresh() async {
        let value = await Notifier.shared.status()
        await MainActor.run { status = value }
    }

    private func openSettings() {
        #if canImport(UIKit)
        if let url = URL(string: UIApplication.openNotificationSettingsURLString) {
            UIApplication.shared.open(url)
        }
        #endif
    }
}
