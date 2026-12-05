// UPLIFT OS 10 · style rules
// Colours, type and shapes from the builder notes. Inter only; coral only for the build
// bubble and card, progress strokes, the last bar of a chart and the Watch labels.

import SwiftUI

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        let r = Double((hex >> 16) & 0xFF) / 255
        let g = Double((hex >> 8) & 0xFF) / 255
        let b = Double(hex & 0xFF) / 255
        self.init(.sRGB, red: r, green: g, blue: b, opacity: opacity)
    }

    static let upliftCoral = Color(hex: 0xFF6F59)
    /// Dark brown text on the coral build card.
    static let upliftOnCoral = Color(hex: 0x2A0D08)
    static let upliftSage = Color(red: 120 / 255, green: 160 / 255, blue: 150 / 255)
}

/// Light and dark palettes. Views build one from the current colour scheme.
struct Palette {
    let isDark: Bool

    init(_ scheme: ColorScheme) {
        isDark = scheme == .dark
    }

    /// Page behind everything.
    var page: Color { isDark ? Color(hex: 0x08090A) : Color(hex: 0xEEF0EE) }
    /// The OS surface.
    var os: Color { isDark ? Color(hex: 0x0C0E0E) : Color(hex: 0xFBFBFA) }
    var ink: Color { isDark ? Color(hex: 0xF2F4F3) : Color(hex: 0x141616) }
    /// Muted text: ink at 50% (45% in dark).
    var mute: Color { ink.opacity(isDark ? 0.45 : 0.5) }
    /// Hairlines: black or white at 10%.
    var edge: Color { isDark ? Color.white.opacity(0.10) : Color.black.opacity(0.10) }
    /// Glass: white at 70% (7% in dark).
    var glass: Color { isDark ? Color.white.opacity(0.07) : Color.white.opacity(0.70) }
    /// Widget cards.
    var card: Color { isDark ? Color(hex: 0x1A1C1C) : Color.white }
    var cardEdge: Color { isDark ? Color.white.opacity(0.09) : Color.black.opacity(0.06) }
    /// Sheets.
    var sheet: Color { isDark ? Color(hex: 0x171919) : Color.white }
    /// Veil over Home when the launcher or a sheet is open.
    var veil: Color { (isDark ? Color(hex: 0x08090A) : Color(hex: 0xFAFAF9)).opacity(0.72) }
    /// Background of the widget gallery.
    var galleryVeil: Color { (isDark ? Color(hex: 0x08090A) : Color(hex: 0xFAFAF9)).opacity(0.86) }
    /// Secondary buttons: a 10% tint.
    var tint: Color { isDark ? Color.white.opacity(0.10) : Color.black.opacity(0.10) }
    var toast: Color { isDark ? Color(hex: 0x1E2020, opacity: 0.95) : Color.white.opacity(0.96) }
    var track: Color { isDark ? Color.white.opacity(0.12) : Color.black.opacity(0.12) }

    var ok: Color { isDark ? Color(hex: 0x7FD6AE) : Color(hex: 0x2F9E6E) }
    var warn: Color { isDark ? Color(hex: 0xFFB36B) : Color(hex: 0xE08A2C) }
    var off: Color { ink.opacity(0.3) }

    func dot(_ dot: Dot) -> Color {
        switch dot {
        case .ok: return ok
        case .warn: return warn
        case .off: return off
        }
    }

    var shadowOpacity: Double { isDark ? 0 : 0.05 }
}

enum InterWeight {
    case light, regular, medium

    var postScriptName: String {
        switch self {
        case .light: return "Inter-Light"
        case .regular: return "Inter-Regular"
        case .medium: return "Inter-Medium"
        }
    }
}

extension Font {
    /// Inter at a fixed size, like the mockup. Weight 300 for body and figures,
    /// 400 for titles and buttons, 500 only for the BUILD COMPLETION label.
    static func inter(_ size: CGFloat, _ weight: InterWeight = .light) -> Font {
        .custom(weight.postScriptName, fixedSize: size)
    }

    /// Inter that grows with the person's text size setting, for sheets and chat.
    static func inter(_ size: CGFloat, _ weight: InterWeight = .light, relativeTo style: Font.TextStyle) -> Font {
        .custom(weight.postScriptName, size: size, relativeTo: style)
    }
}

/// Corner radii from the style rules.
enum Radius {
    static let widget: CGFloat = 22
    static let sheet: CGFloat = 24
    static let toast: CGFloat = 14
}

/// The ink pill used by button widgets: ink fill with background-coloured text.
struct PillLabel: View {
    let text: String
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        Text(text)
            .font(.inter(14, .regular))
            .foregroundStyle(p.os)
            .padding(.horizontal, 16)
            .frame(minHeight: 36)
            .background(Capsule().fill(p.ink))
    }
}
