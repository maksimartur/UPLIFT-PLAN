// UPLIFT OS 10 · widget catalog
// All 100 widgets from the UPLIFT OS 10.0 mockup, in the same order (the id is the position).
// Every figure is sample data. Live values (build, links, devices, today's date) are
// filled in by WidgetSpec.liveContent(_:now:) in LiveData.swift.

import Foundation

enum WidgetCatalog {
    static let all: [WidgetSpec] = makeAll()

    /// Widget groups in the order they first appear; used for the gallery filter chips.
    static let groups: [String] = {
        var seen: [String] = []
        for spec in all where !seen.contains(spec.group) { seen.append(spec.group) }
        return seen
    }()

    static func spec(_ id: Int) -> WidgetSpec? {
        guard id >= 0 && id < all.count else { return nil }
        return all[id]
    }

    /// The three small tiles a first visit shows on Home: Calendar · Next, Build · Build status, Messages · Unread.
    static let defaultHome: [Int] = [WID.calendarNext, WID.buildStatus, WID.messagesUnread]

    private static func makeAll() -> [WidgetSpec] {
        var out: [WidgetSpec] = []
        func add(_ group: String, _ title: String, _ size: TileSize, _ content: TileContent) {
            out.append(WidgetSpec(id: out.count, group: group, title: title, size: size, content: content))
        }
        func row(_ label: String, _ value: String) -> ListRow {
            ListRow(label: label, value: value)
        }
        add("Build", "Build status", .s, .status(.off, "Nothing building"))
        add("Build", "Build completion", .m, .ring(0, "No build connected"))
        add("Build", "Last build", .s, .number("None", "No builds yet"))
        add("Build", "Queue", .m, .list([row("Running", "None"), row("Waiting", "Empty")]))
        add("Build", "Tests", .s, .status(.off, "No test run"))
        add("Build", "Build history", .l, .bars([], "Fills in after the first real build"))
        add("Build", "Build time", .m, .number("None", "Average build time"))
        add("Build", "Start a build", .s, .button("Build", "Needs a connected Mac"))
        add("Computers", "MacBook Pro", .s, .status(.off, "Not connected"))
        add("Computers", "MacBook Air", .s, .status(.off, "Not connected"))
        add("Computers", "Windows PC", .s, .status(.warn, "Locked"))
        add("Computers", "All computers", .m, .list([row("MacBook Pro", "Off"), row("MacBook Air", "Off"), row("Windows PC", "Locked")]))
        add("Computers", "Connect", .s, .button("Connect", "On the computer itself"))
        add("Computers", "Locks", .m, .status(.ok, "Every computer is locked"))
        add("Computers", "Battery", .s, .number("None", "Not reported"))
        add("Computers", "Mode", .s, .status(.ok, "Normal permissions"))
        add("Calendar", "Next", .s, .number("10:30", "Mon · Cut and style"))
        add("Calendar", "Today", .m, .list([row("10:30", "Cut and style"), row("14:00", "Colour")]))
        add("Calendar", "This week", .l, .bars([4, 6, 3, 7, 5, 2, 1], "Appointments, Mon to Sun"))
        add("Calendar", "Free slots", .s, .number("5", "Open today"))
        add("Calendar", "Day booked", .s, .ring(62, "Of today"))
        add("Calendar", "Up next", .m, .list([row("10:30", "Cut and style"), row("14:00", "Colour"), row("Wed 11:15", "Consultation")]))
        add("Calendar", "Date", .s, .big("29", "Sunday"))
        add("Calendar", "Week ahead", .m, .bars([5, 4, 6, 3, 7, 2, 0], "Booked per day"))
        add("Calendar", "Gaps", .m, .list([row("11:30 to 13:00", "Free"), row("16:00 to 17:00", "Free")]))
        add("Calendar", "Month", .l, .spark([3, 5, 4, 6, 7, 5, 8, 6, 7, 9, 8, 6, 7, 8, 10, 9, 7, 8, 9, 11, 10, 9, 8, 10, 12, 11, 9, 10, 11, 12], "Appointments per day, 30 days"))
        add("Booking", "New bookings", .s, .number("3", "Since yesterday"))
        add("Booking", "Requests", .m, .list([row("Colour", "Waiting"), row("Cut and style", "Waiting")]))
        add("Booking", "Cancellations", .s, .number("1", "This week"))
        add("Booking", "Filled", .s, .ring(78, "Slots this week"))
        add("Booking", "Book", .s, .button("Book", "Opens Booking"))
        add("Booking", "Popular", .m, .bars([9, 7, 4, 3], "Cut, colour, consult, workshop"))
        add("Booking", "No-shows", .s, .number("0", "This month"))
        add("Booking", "Booking page", .s, .status(.ok, "Online"))
        add("Booking", "Apple Pay", .s, .status(.warn, "Test mode"))
        add("Booking", "Trend", .l, .spark([2, 3, 3, 4, 3, 5, 4, 6, 5, 6, 7, 6, 8, 7, 9], "Bookings, 15 days"))
        add("Finances", "Payout", .s, .status(.ok, "Scheduled Friday"))
        add("Finances", "Versus last month", .s, .number("+12%", "Revenue"))
        add("Finances", "Paid bookings", .s, .number("41", "This month"))
        add("Finances", "Revenue trend", .l, .spark([5, 6, 5, 7, 8, 7, 9, 8, 10, 9, 11, 12], "Last 12 weeks, amounts hidden"))
        add("Finances", "Open invoices", .s, .number("2", "Unpaid"))
        add("Finances", "Mix", .m, .bars([60, 25, 15], "Services, workshops, products"))
        add("Finances", "Monthly goal", .s, .ring(70, "Reached"))
        add("Finances", "Refunds", .s, .number("1", "This month"))
        add("Workshops", "Next workshop", .s, .status(.off, "Not linked yet"))
        add("Workshops", "Seats", .s, .ring(0, "Waiting for live records"))
        add("Workshops", "Workshops", .m, .list([row("CAREERS workshop", "Not linked")]))
        add("Workshops", "Sign-ups", .m, .number("None", "Waiting for live records"))
        add("Studio", "Hours", .m, .list([row("Mon to Fri", "9:00 to 19:00"), row("Sat", "10:00 to 16:00")]))
        add("Studio", "Opens", .s, .big("9:00", "Tomorrow"))
        add("Studio", "Team today", .s, .number("3", "On shift"))
        add("Studio", "Studio TV", .s, .status(.ok, "Playing"))
        add("Messages", "Unread", .s, .number("4", "Messages"))
        add("Messages", "Drafts", .s, .number("2", "AI drafts to review"))
        add("Messages", "Missed calls", .s, .number("1", "Today"))
        add("Messages", "Inbox", .m, .list([row("R.", "New message"), row("J.", "New message"), row("A.", "New message")]))
        add("Messages", "Ask AI", .s, .button("Ask", "Drafts only"))
        add("Messages", "Call back", .s, .button("Call", "You tap to call"))
        add("Messages", "Reply time", .s, .number("6 min", "Average"))
        add("Messages", "Today", .m, .bars([1, 3, 5, 2, 4, 6, 3, 2], "Messages by hour"))
        add("Messages", "AI drafts", .m, .list([row("Reminder", "Ready"), row("Reschedule", "Ready")]))
        add("Messages", "Voicemail", .s, .number("0", "New"))
        add("Share", "Links", .s, .number("1", "Active"))
        add("Share", "Received", .s, .number("2", "Waiting to open"))
        add("Share", "New link", .s, .button("Link", "24 hours, 1 download"))
        add("Share", "AirDrop", .s, .status(.off, "On device only"))
        add("Share", "Expiring", .m, .list([row("up-7k2qa", "23h left"), row("up-m41xd", "Used")]))
        add("Share", "Storage", .s, .ring(18, "Of 7-day space"))
        add("Share", "Alerts", .s, .status(.ok, "No new shares"))
        add("Share", "Recent files", .m, .list([row("UPLIFT-01.jpg", "Today"), row("UPLIFT-02.pdf", "Yesterday")]))
        add("Security", "Devices", .s, .number("4", "With access"))
        add("Security", "New devices", .s, .status(.ok, "None this week"))
        add("Security", "App lock", .s, .status(.ok, "Face ID on"))
        add("Security", "Lost device", .s, .button("Remove", "Cut off a device"))
        add("Security", "Sign-ins", .m, .list([row("iPhone", "Today"), row("MacBook Pro", "Today"), row("MacBook Air", "2 days ago")]))
        add("Security", "Test restore", .s, .status(.off, "Not run yet"))
        add("Security", "Review", .s, .status(.warn, "Due before release"))
        add("Security", "Auto-lock", .s, .number("2 min", "Locks again after"))
        add("TV", "Now playing", .m, .status(.ok, "Studio playlist"))
        add("TV", "Up next", .s, .list([row("Ambient set", "Next")]))
        add("TV", "Screen", .s, .status(.ok, "On"))
        add("TV", "Volume", .s, .ring(40, "Level"))
        add("TV", "Playlist", .l, .list([row("Morning set", "12 tracks"), row("Ambient set", "9 tracks"), row("Studio films", "4 videos"), row("Evening set", "10 tracks")]))
        add("Leads", "New leads", .s, .number("6", "This week"))
        add("Leads", "Sources", .m, .bars([8, 5, 3, 2], "Site, referral, social, walk-in"))
        add("Leads", "Follow-ups", .s, .number("3", "Due today"))
        add("Leads", "Pipeline", .l, .bars([18, 11, 7, 4], "New, contacted, booked, regular"))
        add("Leads", "Conversion", .s, .ring(34, "Lead to booking"))
        add("Careers", "Open roles", .s, .number("2", "Posted"))
        add("Careers", "Applicants", .s, .number("11", "This month"))
        add("Careers", "Interviews", .m, .list([row("Tue 11:00", "Interview"), row("Thu 15:00", "Interview")]))
        add("Careers", "Careers page", .s, .status(.ok, "Online"))
        add("Mail", "Unread", .s, .number("9", "Mail"))
        add("Mail", "Flagged", .m, .number("2", "Need a reply"))
        add("Mail", "Volume", .m, .spark([4, 7, 5, 9, 6, 8, 5], "Mail per day"))
        add("Mail", "Newsletter", .s, .status(.ok, "Sent Friday"))
        add("Racing", "Next race", .s, .number("Sat", "Next race"))
        add("Racing", "Results", .m, .list([row("Last race", "P4"), row("Best lap", "1:42.3")]))
        add("Racing", "Season", .l, .spark([0, 12, 18, 25, 25, 37, 45, 52, 60], "Points this season"))
        add("Racing", "Lap times", .m, .bars([8, 7, 7, 6, 6, 5], "Getting faster"))
        return out
    }
}

/// Ids of the widgets the code refers to by name.
enum WID {
    static let buildStatus = 0
    static let buildCompletion = 1
    static let lastBuild = 2
    static let startBuild = 7
    static let calendarNext = 16
    static let calendarToday = 17
    static let calendarThisWeek = 18
    static let dayBooked = 20
    static let date = 22
    static let messagesUnread = 52
    static let shareLinks = 62
    static let newLink = 64
    static let securityDevices = 70
}
