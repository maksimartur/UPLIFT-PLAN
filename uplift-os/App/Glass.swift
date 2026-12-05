// UPLIFT OS 10 · glass
// The chat box and the apps button are glass. On iOS 26 and macOS 26 that is the system's
// Liquid Glass; earlier systems get a blurred material with the mockup's white tint.

import SwiftUI

struct GlassBackground: ViewModifier {
    var cornerRadius: CGFloat
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        let p = Palette(scheme)
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        #if compiler(>=6.2)
        if #available(iOS 26.0, macCatalyst 26.0, *) {
            content
                .glassEffect(.regular, in: shape)
        } else {
            fallback(content, p, shape)
        }
        #else
        fallback(content, p, shape)
        #endif
    }

    private func fallback(_ content: Content, _ p: Palette, _ shape: RoundedRectangle) -> some View {
        content
            .background(shape.fill(p.glass))
            .background(.ultraThinMaterial, in: shape)
            .overlay(shape.strokeBorder(p.edge, lineWidth: 1))
            .shadow(color: Color.black.opacity(p.isDark ? 0 : 0.08), radius: 15, x: 0, y: 10)
    }
}

extension View {
    func glass(cornerRadius: CGFloat) -> some View {
        modifier(GlassBackground(cornerRadius: cornerRadius))
    }
}
