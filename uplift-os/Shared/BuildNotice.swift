// UPLIFT OS 10 · the "Build complete" notification
// Shared so the app and the Build widget's button schedule the same alert.

import Foundation
import UserNotifications

enum BuildNotice {
    static let requestID = "uplift.build.complete"

    static func schedule(at date: Date) {
        let center = UNUserNotificationCenter.current()
        cancel()
        let content = UNMutableNotificationContent()
        content.title = "Build complete"
        content.body = "The sample build finished. Nothing was deployed."
        content.sound = .default
        content.categoryIdentifier = "BUILD"
        content.threadIdentifier = "build"
        content.userInfo = ["target": "build"]
        let seconds = max(1, date.timeIntervalSinceNow)
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
        center.add(UNNotificationRequest(identifier: requestID, content: content, trigger: trigger))
    }

    static func cancel() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [requestID])
        center.removeDeliveredNotifications(withIdentifiers: [requestID])
    }
}
