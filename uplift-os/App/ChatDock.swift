// UPLIFT OS 10 · Screen 2 · chat bar and build bubble
// One glass chat box low in the middle, the apps button on its left and the coral build
// bubble on its right. The bubble springs open into the build card above the box.

import SwiftUI

struct ChatDock: View {
    @EnvironmentObject private var model: OSModel
    let isPhone: Bool
    let availableWidth: CGFloat

    @State private var draft = ""
    @State private var boxHeight: CGFloat = 120
    @FocusState private var fieldFocused: Bool
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var sideSize: CGFloat { isPhone ? 44 : 48 }
    private var sideGap: CGFloat { isPhone ? 12 : 16 }
    private var boxWidth: CGFloat {
        let room = availableWidth - 2 * (sideSize + sideGap) - (isPhone ? 16 : 22)
        return max(160, min(520, room))
    }

    var body: some View {
        let p = Palette(scheme)
        VStack(spacing: 10) {
            HStack(alignment: .bottom, spacing: sideGap) {
                AppsButton(size: sideSize)
                chatBox(p)
                    .frame(width: boxWidth)
                    .background(
                        GeometryReader { geo in
                            Color.clear.preference(key: BoxHeightKey.self, value: geo.size.height)
                        }
                    )
                    .overlay(alignment: .bottomTrailing) {
                        BuildCell(isPhone: isPhone, sideSize: sideSize)
                            .offset(cellOffset)
                    }
                Color.clear.frame(width: sideSize, height: sideSize)
            }
            Text("Assistant · normal")
                .font(.inter(11.5))
                .foregroundStyle(p.mute)
        }
        .onPreferenceChange(BoxHeightKey.self) { boxHeight = $0 }
        .animation(reduceMotion ? nil : .spring(response: 0.5, dampingFraction: 0.62), value: model.buildOpen)
    }

    /// Closed: the 48pt bubble sits to the right of the box. Open: the card sits above the
    /// box's right corner, 16pt clear of it.
    private var cellOffset: CGSize {
        if model.buildOpen {
            return CGSize(width: isPhone ? 50 : 24, height: -(boxHeight + 16))
        }
        return CGSize(width: sideGap + sideSize, height: 0)
    }

    private func chatBox(_ p: Palette) -> some View {
        VStack(spacing: 0) {
            if model.buildOpen {
                BuildProgressBar()
                    .padding(.horizontal, 6)
                    .padding(.top, 8)
                    .transition(.opacity)
            }
            ScrollViewReader { proxy in
                ScrollView(.vertical) {
                    VStack(spacing: 10) {
                        ForEach(model.messages) { line in
                            Text(line.text)
                                .font(.inter(14, relativeTo: .subheadline))
                                .foregroundStyle(line.mine ? p.mute : p.ink.opacity(0.8))
                                .multilineTextAlignment(line.mine ? .trailing : .leading)
                                .frame(maxWidth: .infinity, alignment: line.mine ? .trailing : .leading)
                                .id(line.id)
                        }
                    }
                    .padding(.top, 28)
                    .padding(.bottom, 6)
                    .padding(.horizontal, 4)
                }
                .scrollIndicators(.hidden)
                .frame(maxHeight: 120)
                .mask(
                    LinearGradient(
                        stops: [
                            .init(color: .clear, location: 0),
                            .init(color: .black, location: 0.7)
                        ],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )
                .onAppear { scrollToEnd(proxy) }
                .onChange(of: model.messages.count) { _, _ in
                    withAnimation(.easeOut(duration: 0.25)) { scrollToEnd(proxy) }
                }
            }
            HStack(spacing: 6) {
                TextField("", text: $draft, prompt: Text("Message").foregroundStyle(p.mute))
                    .font(.inter(16, relativeTo: .body))
                    .foregroundStyle(p.ink)
                    .frame(minHeight: 44)
                    .focused($fieldFocused)
                    .submitLabel(.send)
                    .onSubmit(send)
                    .accessibilityLabel("Message")
                Button(action: send) {
                    Image(systemName: "arrow.up")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(p.ink)
                        .frame(width: 36, height: 36)
                        .background(Circle().fill(p.ink.opacity(0.12)))
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Send")
            }
        }
        .padding(.leading, 14)
        .padding(.trailing, 4)
        .padding(.vertical, 4)
        .glass(cornerRadius: Radius.widget)
    }

    private func send() {
        model.send(draft)
        draft = ""
    }

    private func scrollToEnd(_ proxy: ScrollViewProxy) {
        if let last = model.messages.last {
            proxy.scrollTo(last.id, anchor: .bottom)
        }
    }
}

private struct BoxHeightKey: PreferenceKey {
    static let defaultValue: CGFloat = 120
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = nextValue()
    }
}

/// 48pt glass circle with a 3 by 3 dot icon. Opens the apps launcher.
struct AppsButton: View {
    let size: CGFloat
    @EnvironmentObject private var model: OSModel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        Button {
            model.toggleLauncher()
        } label: {
            DotGrid()
                .fill(p.ink.opacity(0.8))
                .frame(width: 16, height: 16)
                .frame(width: size, height: size)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .glass(cornerRadius: size / 2)
        .accessibilityLabel("Apps")
    }
}

/// Nine dots, as in the mockup's apps button.
struct DotGrid: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let r = rect.width * 0.1
        for row in 0..<3 {
            for column in 0..<3 {
                let cx = rect.minX + rect.width * (0.1875 + 0.3125 * CGFloat(column))
                let cy = rect.minY + rect.height * (0.1875 + 0.3125 * CGFloat(row))
                path.addEllipse(in: CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2))
            }
        }
        return path
    }
}

/// The 3pt coral bar along the top of the chat box while the build card is open.
struct BuildProgressBar: View {
    @EnvironmentObject private var model: OSModel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let p = Palette(scheme)
        TimelineView(.animation(minimumInterval: 0.1, paused: !model.build.isRunning(at: Date()))) { context in
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(p.ink.opacity(0.1))
                    Capsule()
                        .fill(Color.upliftCoral)
                        .frame(width: geo.size.width * model.build.progress(at: context.date))
                }
            }
        }
        .frame(height: 3)
    }
}

/// The coral bubble that springs open into the build card.
struct BuildCell: View {
    let isPhone: Bool
    let sideSize: CGFloat
    @EnvironmentObject private var model: OSModel

    private var cardWidth: CGFloat { isPhone ? 220 : 240 }

    var body: some View {
        let open = model.buildOpen
        ZStack(alignment: .topLeading) {
            RoundedRectangle(cornerRadius: open ? Radius.widget : sideSize / 2, style: .continuous)
                .fill(Color.upliftCoral)
                .shadow(color: Color.upliftCoral.opacity(0.3), radius: 15, x: 0, y: 10)
            if open {
                BuildCardBody()
                    .transition(.opacity.animation(.easeIn(duration: 0.2).delay(0.25)))
            }
        }
        .frame(width: open ? cardWidth : sideSize, height: open ? 150 : sideSize)
        .contentShape(RoundedRectangle(cornerRadius: open ? Radius.widget : sideSize / 2, style: .continuous))
        .onTapGesture {
            if !open { model.openBuildCard() }
        }
        .accessibilityElement(children: open ? .contain : .ignore)
        .accessibilityLabel(open ? "" : "Build completion")
        .accessibilityAddTraits(open ? [] : .isButton)
        .sensoryFeedback(.impact(weight: .light), trigger: model.buildOpen)
        .sensoryFeedback(.success, trigger: model.buildFinishedCount)
    }
}

/// BUILD COMPLETION, the status, then Sample and Close as two separate buttons.
struct BuildCardBody: View {
    @EnvironmentObject private var model: OSModel

    var body: some View {
        let running = model.build.isRunning(at: Date())
        VStack(alignment: .leading, spacing: 0) {
            Text("BUILD COMPLETION")
                .font(.inter(12, .medium))
                .tracking(0.5)
            TimelineView(.animation(minimumInterval: 0.1, paused: !running)) { context in
                Text(model.build.statusLine(at: context.date))
                    .font(.inter(14))
                    .monospacedDigit()
            }
            .padding(.top, 8)
            Spacer(minLength: 8)
            HStack(spacing: 14) {
                Button("Sample") { model.startSample() }
                    .accessibilityHint("Runs a 12-second sample build")
                Button("Close") { model.closeBuildCard() }
            }
            .font(.inter(13))
            .underline()
            .buttonStyle(.plain)
            .frame(minHeight: 44, alignment: .bottomLeading)
        }
        .foregroundStyle(Color.upliftOnCoral)
        .padding(.horizontal, 18)
        .padding(.top, 18)
        .padding(.bottom, 4)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
