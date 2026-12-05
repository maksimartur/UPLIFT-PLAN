// UPLIFT OS 10 · the app
// One app on iPhone, iPad and Mac (Mac Catalyst), with the same screen everywhere.

import SwiftUI
import WidgetKit
#if canImport(UIKit)
import UIKit
#endif

@main
struct UpliftOSApp: App {
    @StateObject private var model: OSModel
    @Environment(\.scenePhase) private var scenePhase

    init() {
        #if canImport(UIKit)
        DeviceInfo.isPad = !DeviceInfo.isMac && UIDevice.current.userInterfaceIdiom == .pad
        #endif
        Notifier.shared.configure()
        WatchSync.shared.activate()
        _model = StateObject(wrappedValue: OSModel())
    }

    var body: some Scene {
        WindowGroup {
            OSScreen()
                .environmentObject(model)
                .preferredColorScheme(model.colorScheme)
                .onOpenURL { url in model.handle(url: url) }
                .onAppear {
                    let model = self.model
                    Notifier.shared.onOpen = { target in
                        if target == "build" {
                            model.open(.buildCard)
                        } else {
                            model.open(app: target)
                        }
                    }
                    model.pushToWatch()
                    MacWindow.configure()
                }
                .task {
                    await Notifier.shared.requestIfNeeded()
                }
                .onReceive(NotificationCenter.default.publisher(for: .upliftStoreChanged)) { _ in
                    model.reloadFromStore()
                    model.pushToWatch()
                }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active:
                model.reloadFromStore()
            case .background:
                WidgetCenter.shared.reloadAllTimelines()
            default:
                break
            }
        }
        .commands {
            CommandGroup(replacing: .newItem) {}
            CommandMenu("UPLIFT") {
                Button("Apps") { model.toggleLauncher() }
                    .keyboardShortcut("k", modifiers: .command)
                Button("Widgets") { model.overlay = .gallery }
                    .keyboardShortcut("k", modifiers: [.command, .shift])
                Button("Build card") { model.open(.buildCard) }
                    .keyboardShortcut("b", modifiers: .command)
            }
        }
    }
}

/// On Mac: hide the window title, keep the OS edge to edge, and stop the window
/// getting smaller than the iPhone layout.
enum MacWindow {
    static func configure() {
        #if targetEnvironment(macCatalyst)
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
            scene.sizeRestrictions?.minimumSize = CGSize(width: 380, height: 640)
            if let titlebar = scene.titlebar {
                titlebar.titleVisibility = .hidden
                titlebar.toolbar = nil
            }
        }
        #endif
    }
}
