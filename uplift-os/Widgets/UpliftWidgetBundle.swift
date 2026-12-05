// UPLIFT OS 10 · widget extensions
// The same file starts the iPhone, iPad and Mac widgets and the Watch complications.

import SwiftUI
import WidgetKit

@main
struct UpliftWidgetBundle: WidgetBundle {
    var body: some Widget {
        #if os(watchOS)
        GlanceWidget()
        #elseif targetEnvironment(macCatalyst)
        UpliftWidget()
        #else
        UpliftWidget()
        GlanceWidget()
        BuildLiveActivity()
        #endif
    }
}
