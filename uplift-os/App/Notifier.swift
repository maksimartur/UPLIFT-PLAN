// UPLIFT OS 10 · notifications
// Local notifications only: the sample build finishing, plus sample message, calendar and
// booking alerts from System › Send samples. On a paired Apple Watch they appear on the wrist
// whenever the iPhone is locked. Actions only open the app; nothing is sent or called.

import Foundation
import UserNotifications
#if canImport(UIKit)
import UIKit
#endif

final class Notifier: NSObject, UNUserNotificationCenterDelegate {
    static let shared = Notifier()

    private let center = UNUserNotificationCenter.current()

    /// Opens an app sheet when a notification is tapped. Set by the app once its model exists.
    var onOpen: ((String) -> Void)? {
        didSet {
            if let pending = pendingApp, let onOpen = onOpen {
                pendingApp = nil
                onOpen(pending)
            }
        }
    }
    private var pendingApp: String?

    func configure() {
        center.delegate = self
        let open = UNNotificationAction(identifier: "OPEN", title: "Open", options: [.foreground])
        let review = UNNotificationAction(identifier: "REVIEW", title: "Review draft", options: [.foreground])
        let callBack = UNNotificationAction(identifier: "CALL", title: "Call back", options: [.foreground])
        center.setNotificationCategories([
            UNNotificationCategory(identifier: "BUILD", actions: [open], intentIdentifiers: [], options: []),
            UNNotificationCategory(identifier: "MESSAGE", actions: [review, callBack], intentIdentifiers: [], options: []),
            UNNotificationCategory(identifier: "CALENDAR", actions: [open], intentIdentifiers: [], options: []),
            UNNotificationCategory(identifier: "BOOKING", actions: [open], intentIdentifiers: [], options: [])
        ])
    }

    // MARK: Permission

    func status() async -> UNAuthorizationStatus {
        await center.notificationSettings().authorizationStatus
    }

    /// Asks once, the first time the app opens.
    func requestIfNeeded() async {
        if await status() == .notDetermined {
            _ = await request()
        }
    }

    @discardableResult
    func request() async -> Bool {
        do {
            return try await center.requestAuthorization(options: [.alert, .sound, .badge])
        } catch {
            return false
        }
    }

    // MARK: Sample build

    func scheduleBuildComplete(at date: Date) {
        BuildNotice.schedule(at: date)
    }

    func cancelBuildComplete() {
        BuildNotice.cancel()
    }

    // MARK: Samples

    /// Three sample alerts, 5, 10 and 15 seconds from now, so there is time to lock the phone.
    func sendSamples() {
        add(id: "uplift.sample.message", after: 5, title: "R.", body: "Can I move Monday to 3pm?",
            category: "MESSAGE", thread: "messages", app: "Messages", badge: 1)
        add(id: "uplift.sample.calendar", after: 10, title: "Cut and style at 10:30",
            body: "Monday · your next appointment", category: "CALENDAR", thread: "calendar", app: "Calendar", badge: nil)
        add(id: "uplift.sample.booking", after: 15, title: "New booking request",
            body: "Colour is waiting for you to confirm.", category: "BOOKING", thread: "booking", app: "Booking", badge: nil)
    }

    private func add(id: String, after seconds: TimeInterval, title: String, body: String,
                     category: String, thread: String, app: String, badge: Int?) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.categoryIdentifier = category
        content.threadIdentifier = thread
        content.userInfo = ["target": app]
        if let badge = badge { content.badge = NSNumber(value: badge) }
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
        center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }

    func clearBadge() {
        center.setBadgeCount(0) { _ in }
    }

    // MARK: UNUserNotificationCenterDelegate

    /// Shows banners even while UPLIFT OS is open.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    /// Tapping a notification, or one of its actions, opens the matching screen.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let target = response.notification.request.content.userInfo["target"] as? String ?? ""
        DispatchQueue.main.async {
            if let onOpen = self.onOpen {
                onOpen(target)
            } else {
                self.pendingApp = target
            }
        }
        completionHandler()
    }
}
