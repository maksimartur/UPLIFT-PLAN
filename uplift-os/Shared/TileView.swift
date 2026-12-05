// UPLIFT OS 10 · widget kit
// One view draws every widget, so a tile on Home, a card in the gallery, a home screen
// widget and a Watch page look the same. App name at the top (11.5pt, muted), title under
// it (13pt), content pushed to the bottom.

import SwiftUI

struct TileView: View {
    let spec: WidgetSpec
    let content: TileContent
    /// The footprint to lay out for. Home and the gallery use the widget's own size;
    /// a home screen widget uses the size the person placed.
    var size: TileSize
    /// Room for the round + or × in the top right corner.
    var reservesCorner: Bool = false
    /// Replaces the ink pill of a button widget, for example with an interactive widget button.
    var buttonOverride: AnyView? = nil
    /// Called when the pill of a button widget is tapped (in the app).
    var onButton: (() -> Void)? = nil

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        VStack(alignment: .leading, spacing: 1) {
            Text(spec.group)
                .font(.inter(11.5))
                .foregroundStyle(p.mute)
                .lineLimit(1)
                .truncationMode(.tail)
                .padding(.trailing, reservesCorner ? 26 : 0)
            Text(spec.title)
                .font(.inter(13))
                .foregroundStyle(p.ink.opacity(0.8))
                .lineLimit(1)
            Spacer(minLength: 6)
            TileBody(content: content, size: size, buttonOverride: buttonOverride, onButton: onButton)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// The card behind a tile in the app: white with a soft shadow (white at 6% in dark).
struct TileCardBackground: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        RoundedRectangle(cornerRadius: Radius.widget, style: .continuous)
            .fill(p.card)
            .overlay(
                RoundedRectangle(cornerRadius: Radius.widget, style: .continuous)
                    .strokeBorder(p.cardEdge, lineWidth: 1)
            )
            .shadow(color: Color.black.opacity(p.shadowOpacity), radius: 8, x: 0, y: 4)
    }
}

struct TileBody: View {
    let content: TileContent
    let size: TileSize
    var buttonOverride: AnyView? = nil
    var onButton: (() -> Void)? = nil

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        switch content {
        case .number(let value, let caption):
            VStack(alignment: .leading, spacing: 4) {
                Text(value)
                    .font(.inter(34))
                    .tracking(-0.6)
                    .foregroundStyle(p.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                Caption(text: caption)
            }

        case .big(let value, let caption):
            VStack(alignment: .leading, spacing: 4) {
                Text(value)
                    .font(.inter(44))
                    .foregroundStyle(p.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                Caption(text: caption)
            }

        case .status(let dot, let text):
            HStack(spacing: 8) {
                Circle()
                    .fill(p.dot(dot))
                    .frame(width: 8, height: 8)
                Text(text)
                    .font(.inter(14))
                    .foregroundStyle(p.ink)
                    .lineLimit(2)
            }

        case .ring(let percent, let caption):
            HStack(spacing: 12) {
                RingView(progress: Double(percent) / 100, diameter: size == .s ? 58 : 64)
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(percent)%")
                        .font(.inter(24))
                        .foregroundStyle(p.ink)
                        .lineLimit(1)
                    Caption(text: caption)
                }
            }

        case .list(let rows):
            VStack(spacing: 0) {
                ForEach(Array(rows.prefix(size.listRows).enumerated()), id: \.offset) { item in
                    HStack(spacing: 10) {
                        Text(item.element.label)
                            .foregroundStyle(p.ink)
                            .lineLimit(1)
                        Spacer(minLength: 4)
                        Text(item.element.value)
                            .foregroundStyle(p.mute)
                            .lineLimit(1)
                    }
                    .font(.inter(13))
                    .padding(.vertical, 4)
                    .overlay(alignment: .top) {
                        Rectangle().fill(p.ink.opacity(0.06)).frame(height: 1)
                    }
                }
            }

        case .bars(let values, let caption):
            VStack(alignment: .leading, spacing: 6) {
                if !values.isEmpty {
                    BarsView(values: values)
                        .frame(height: size == .l ? 150 : 44)
                }
                Caption(text: caption)
            }

        case .spark(let values, let caption):
            VStack(alignment: .leading, spacing: 6) {
                SparklineView(values: values)
                    .frame(height: size == .l ? 150 : 44)
                Caption(text: caption)
            }

        case .button(let label, let caption):
            VStack(alignment: .leading, spacing: 6) {
                if let override = buttonOverride {
                    override
                } else if let action = onButton {
                    Button(action: action) {
                        PillLabel(text: label)
                    }
                    .buttonStyle(.plain)
                    .contentShape(Rectangle())
                } else {
                    PillLabel(text: label)
                }
                Caption(text: caption)
            }
        }
    }
}

struct Caption: View {
    let text: String
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        Text(text)
            .font(.inter(12))
            .foregroundStyle(Palette(scheme).mute)
            .lineLimit(2)
    }
}

/// A coral progress ring on a faint track.
struct RingView: View {
    let progress: Double
    let diameter: CGFloat
    var lineWidth: CGFloat = 6

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        ZStack {
            Circle()
                .stroke(p.track, lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: max(0, min(1, progress)))
                .stroke(Color.upliftCoral, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        .frame(width: diameter - 10, height: diameter - 10)
        .frame(width: diameter, height: diameter)
    }
}

/// Vertical bars, the last one coral.
struct BarsView: View {
    let values: [Double]
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        let top = max(1, values.max() ?? 1)
        GeometryReader { geo in
            HStack(alignment: .bottom, spacing: 5) {
                ForEach(Array(values.enumerated()), id: \.offset) { item in
                    UnevenRoundedRectangle(topLeadingRadius: 3, topTrailingRadius: 3, style: .continuous)
                        .fill(item.offset == values.count - 1 ? Color.upliftCoral : p.ink.opacity(0.35))
                        .frame(height: max(2, geo.size.height * CGFloat(item.element / top)))
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .bottom)
        }
    }
}

/// A thin coral line across the card.
struct SparklineView: View {
    let values: [Double]

    var body: some View {
        GeometryReader { geo in
            Path { path in
                guard values.count > 1 else { return }
                let top = max(1, values.max() ?? 1)
                let w = geo.size.width
                let h = geo.size.height
                for (i, v) in values.enumerated() {
                    let x = w * CGFloat(i) / CGFloat(values.count - 1)
                    let y = h - 2 - (h - 4) * CGFloat(v / top)
                    if i == 0 {
                        path.move(to: CGPoint(x: x, y: y))
                    } else {
                        path.addLine(to: CGPoint(x: x, y: y))
                    }
                }
            }
            .stroke(Color.upliftCoral, style: StrokeStyle(lineWidth: 1.6, lineCap: .round, lineJoin: .round))
        }
    }
}
