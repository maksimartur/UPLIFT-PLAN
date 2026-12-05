# UPLIFT OS 10 builder notes

Dec 5, 2026 · @Maksim

UPLIFT OS 10.0 is one calm screen: the widgets picked for Home, a glass chat bar with an apps button and a coral build bubble, and one overlay at a time on top. Every figure is sample data, and no button sends, charges or connects anything yet.

These notes follow the UPLIFT OS 10.0 page as it stood on 5 December 2026. Anything marked (inferred) is a reading of the mockup, not something it shows.

## How the screens connect

| From | Action | Goes to |
| --- | --- | --- |
| Home | Apps button, left of the chat | 3 · Apps launcher |
| Apps launcher | Widgets | 4 · Widget gallery |
| Apps launcher | Any other app name | 5 · That app’s sheet |
| Launcher or a sheet | Tap outside, Close, or Esc | 1 · Home, not back to the launcher |
| Widget gallery | Done or Esc | 1 · Home |
| Home | Coral build bubble | 2 · Build card, opened in place |
| Build card | Close | 2 · Back to the bubble |
| Device bar | Mac, iPad, iPhone | 6 · The same screens in that frame |
| Device bar | Watch | 6 · Watch glance, OS hidden |
| Home | A widget’s button | A toast only; nothing opens |

## Style rules (every screen)

- **Voice:** quiet, almost empty. Nothing shows until asked: the picked widgets, one glass chat box, one coral bubble.
- **Light colours:** page #EEF0EE, OS #FBFBFA, ink #141616. Muted text is ink at 50%. Lines are black at 10%. Glass is white at 70%. Widgets and sheets are white with a soft shadow.
- **Dark colours:** page #08090A, OS #0C0E0E, ink #F2F4F3. Muted text is ink at 45%. Lines are white at 10%. Glass, widgets and sheets are white at 5 to 7%.
- **Accent:** coral #FF6F59, only for the build bubble and card, the progress bar, ring and sparkline strokes, the last bar of a bar chart and the Watch labels.
- **Status dots:** green #2F9E6E (dark #7FD6AE) for ok, amber #E08A2C (dark #FFB36B) for a warning, grey (ink at 30%) for off.
- **Type:** Inter only. Weight 300 for body (16px, line height 1.5) and figures, 400 for titles (22px) and widget buttons. Weight 500 only on the BUILD COMPLETION label.
- **Corners:** frame 18px (Mac), 28px (iPad), 44px (iPhone); widgets, chat box and build card 22px; sheets 24px; toast and video 14px; buttons fully round.
- **Buttons:** main is an ink fill with background-colour text; secondary is a 10% tint. Sheet pills are 44px tall, round side buttons 48px (44px on phones).
- **Motion:** overlays fade in over 0.25 s; the toast slides in over 0.3 s; the bubble grows with a slight overshoot over about 0.5 s. All motion stops when the device asks for reduced motion.
- **Focus:** a 1px outline at 60% ink, 3px out.

## Every screen: frame and top bar

1. Device bar above the frame, outside the OS: Mac, iPad, iPhone, Watch, a thin divider, then the theme button. 36px tall text buttons, 13px; the selected device in full ink, the rest muted. The theme button names the theme it switches to (“Dark” while light). Both choices are saved and come back on reload.
2. OS frame: a rounded panel centred on the page. Its background is the OS colour with a faint coral glow rising from the bottom and a faint sage glow from the top.
3. Top bar inside the frame: “UPLIFT” left, the clock right (device time, h:mm, refreshed every 30 s). 13px, muted.
4. Computer labels at mid-height: “MacBook Pro” with a grey dot on the left edge, “MacBook Air” on the right edge. 12px, muted, static. Shown only while the frame is wider than 700px (Mac and iPad).
5. Toast: slides down from top centre, 13px, 14px corners, gone after 2.6 s. Every “nothing happens in this preview” message uses it.
6. One overlay at a time: the launcher, the widget gallery or a sheet. Opening one replaces the other, and Esc closes any of them.

## Screen 1 · Home

Shows the widgets picked for Home, above the chat bar.

1. Widget area: from 56px below the top to 230px above the bottom (220px on phones), so it never runs under the chat. Scrolls when full, with no scrollbar.
2. Grid: 150px square cells, 12px gaps, centred, up to 960px wide. S is 1 cell, M is 2 cells wide, L is 2 by 2. Tiles pack densely, so a small tile can move up to fill a gap.
3. A first visit shows three S tiles: Calendar · Next, Build · Build status, Messages · Unread.
4. Each tile has a round 24px × in its top right corner. It shows on hover or keyboard focus and removes the tile.
5. The chat bar (Screen 2) sits below.

**States:** the picked widgets are saved in the browser and come back on reload. New widgets join at the end. Removing every widget leaves a blank area with no message (inferred: needs an empty state).

**Sample vs real:** tile figures are sample data (see Widget list by app). Tiles are not tappable; only the button widgets react, with a toast.

**Connects to:** Apps launcher, then Widgets (Screen 4), to add more.

## Screen 2 · Chat bar and build bubble

Shows one glass chat box low in the middle of every screen, the apps button on its left and the coral build bubble on its right.

1. Position: centred, 28px above the bottom, up to 520px wide, leaving room for the round buttons (phones: 24px from the bottom, narrower).
2. Glass box: 22px corners, 1px line, 24px background blur.
3. Message history in the top of the box: up to 120px tall, scrolls, fades out towards the top, 14px. Assistant lines on the left in ink at 80%, the person’s lines right-aligned and muted. Always scrolled to the newest.
4. Input row: “Message” field, 44px tall with 16px text, and a round 36px send button with ↑.
5. Model label under the box: 11.5px, muted, centred. Static text: a model name, then “· normal”.
6. Apps button: 48px glass circle left of the box with a 3 by 3 dot icon. Opens Screen 3.
7. Build bubble: 48px coral circle right of the box with a soft coral glow.

**Build card** (tap the bubble):

- The bubble springs open into a 240 by 150px coral card (220px wide on phones) above the box’s right corner. A 3px progress bar appears along the top of the chat box.
- Card text in dark brown: “BUILD COMPLETION” (12px, weight 500, spaced), the status (“Nothing building”), then two underlined text links, Sample and Close.
- Sample: the bar fills 4% every 0.12 s and reaches 100% in about 3 s. The status reads “Sample · 48%” and so on, and stays at 100%. Tapping Sample again while it runs does nothing.
- Close: stops the sample, empties the bar, sets the status back to “Nothing building” and shrinks the card back into the bubble.

**Chat states:** opens with three lines: “Three appointments today.”, then the person’s “Draft Monday reminders”, then “Two drafts are ready for you to send.” Sending adds the person’s line and the reply “Drafted. You tap Send.”, then clears the field. An empty message does nothing.

**Sample vs real:** the replies, the build progress and the model label are all fake, and nothing is kept after reload.

**Connects to:** Apps button opens Screen 3. Overlays cover the chat bar, which stays visible, blurred, behind them.

## Screen 3 · Apps launcher

Shows a plain text list of apps over a blurred veil.

1. Veil: covers the whole frame in the background colour at 72% with a 30px blur.
2. App names in a grid: 3 columns (2 when the frame is under 700px), 40px between columns (24px narrow), 6px between rows.
3. Each name is a left-aligned text button, 48px tall, 17 to 22px (it scales with the frame), ink at 75%, full ink on hover. No icons.
4. Order: Widgets, Calendar, Booking, Finances, TV, Messages, Workshops, Share, Devices, Leads, Careers, Mail, Racing, System, Lab.

**States:** closes on a tap on the empty veil (including where the apps button sits) or on Esc.

**Connects to:** Widgets opens Screen 4. Any other name opens its sheet (Screen 5).

## Screen 4 · Widget gallery

Shows every widget, filterable by app, with a button to add or remove each one from Home.

1. Full-frame overlay: background colour at 86% with a 30px blur.
2. Header: “Widgets” (22px) with the count beside it in muted text (100 under All), and a “Done” text button on the right.
3. Filter chips in one sideways-scrolling row: All, Build, Computers, Calendar, Booking, Finances, Workshops, Studio, Messages, Share, Security, TV, Leads, Careers, Mail, Racing. 34px pills with a 1px line; the selected chip is ink with background-colour text.
4. Grid: the Home grid, up to 1140px wide, scrolling. Each card has a round 24px + in its top right, which turns into an ink-filled ✓ once the widget is on Home.

**States:** changing the filter updates the count and the grid and keeps the chip row where it was scrolled. + adds the widget to the end of Home; ✓ removes it. Home updates at once and the choice is saved.

**Connects to:** Done or Esc go back to Home. A tap on the background does not close it.

## Screen 5 · App sheets

Shows one card in the middle of the blurred veil for the app picked in the launcher.

1. Sheet: up to 440px wide (20px clear of each side), up to 60px shorter than the frame, scrolls, 28px padding, 24px corners.
2. Header: app name (22px) on the left, “Close” text button on the right.
3. Rows: label on the left, value on the right in muted text, 15px.
4. Actions: pills in a row under the content, 44px tall, the main one ink-filled.

Closes on Close, Esc or a tap outside, back to Home.

| App | Content | Actions | Data |
| --- | --- | --- | --- |
| Calendar | Cut and style, Mon 10:30; Colour, Mon 14:00; Consultation, Wed 11:15 | None | Sample |
| Booking | Cut and style, $65 | Apple Pay (main) with a “Test” note; toast “Test mode. Nothing charged.” | Sample, test mode |
| Finances | This month $8,420; Workshops $1,150; Next payout Fri | None | Sample |
| TV | Black 16:9 box with “Studio playlist” in the middle | None | Placeholder for video |
| Messages | From “R.”: “Can I move Monday to 3pm?” Then a Draft: “3pm Monday works. Reply yes and it’s booked.” | Send (main) and Call; each shows a toast that nothing is sent or called | Sample |
| Workshops | Three empty dashed portrait cards, 150 by 230px, in a sideways snap-scroll row | None | Placeholder |
| Share | A list of links, empty at first | AirDrop (disabled) and New link (main). New link adds a row “up-” plus 5 random characters, with “open” and “off”; open marks it used, off turns it off | Works until reload |
| Devices | MacBook Pro (“this Mac”), MacBook Air, iPhone, Apple Watch | Remove beside each except this Mac; the row then reads “removed”, toast “Access removed.” | Works until reload |
| Leads, Careers, Mail, Racing, System, Lab | Only “From OS 2.0” in muted text | None | Not designed in 10.0 |

Share toasts: New link shows “Link ready. 24 hours, 1 download.” and open shows “Opened once. Used up.”

## Screen 6 · Device views

Shows the same OS in four frames, picked from the device bar. Layout follows the frame’s width, not the window’s, so a narrow Mac window behaves like the iPad or iPhone.

| Device | Frame | What changes |
| --- | --- | --- |
| Mac | Up to 1280px wide, full height, 18px corners | Default. Computer labels at the sides, 3-column launcher. |
| iPad | Up to 780 by 1000px, 28px corners | Same layout in a narrower frame; computer labels still show. |
| iPhone | Up to 380 by 800px, 44px corners | Computer labels hidden; launcher in 2 columns; narrower chat box; 44px round buttons; 220px build card. Home keeps 150px tiles, two per row, while the gallery stretches its tiles to two equal columns. |
| Watch | 200 by 240px black watch, 48px corners, 10px dark grey bezel; the OS frame is hidden | One glance: a coral label over 15px light text. A tap, Enter or Space moves to the next: Build · Nothing building, Next · Mon 10:30, Shares · None. Always dark. |

## Widget kit

Every widget card has 22px corners and 14 by 16px padding. The app name sits at the top (11.5px, muted, cut short with … when long), the title under it (13px, ink at 80%), and the content is pushed to the bottom. The mockup stores each widget as app, title, size, type and data.

| Size | Cells | Footprint |
| --- | --- | --- |
| S | 1 by 1 | 150 by 150px |
| M | 2 wide | 312 by 150px |
| L | 2 by 2 | 312 by 312px |

| Type | Shows | Widgets |
| --- | --- | --- |
| Number | One figure at 34px, weight 300, with a 12px muted caption under it | 30 |
| Big | One figure at 44px with a caption (Calendar · Date, Studio · Opens) | 2 |
| Status | An 8px dot (green, amber or grey) and a 14px line of text | 22 |
| Ring | A coral progress ring (58px on S, 64px on M) beside a 24px percentage and caption | 8 |
| List | Label and value rows with hairlines between; 1 row on S, 2 on M, up to 6 on L | 17 |
| Bars | Vertical bars, the last one coral, with a caption; only the caption when there is no data | 9 |
| Sparkline | A thin coral line across the card with a caption | 5 |
| Button | A 36px ink pill and a caption; tapping shows a toast ending “Nothing runs from this preview.” | 7 |

## Widget list by app

100 widgets across 15 apps: 64 S, 28 M and 8 L.

| App | Widgets (size) | Data in the mockup |
| --- | --- | --- |
| Build (8) | Build status S, Build completion M, Last build S, Queue M, Tests S, Build history L, Build time M, Start a build S | Empty states: nothing building, no build connected |
| Computers (8) | MacBook Pro S, MacBook Air S, Windows PC S, All computers M, Connect S, Locks M, Battery S, Mode S | Not connected; Windows PC “Locked” in amber; every computer locked |
| Calendar (10) | Next S, Today M, This week L, Free slots S, Day booked S, Up next M, Date S, Week ahead M, Gaps M, Month L | Sample appointments; Date fixed at “29 Sunday” |
| Booking (10) | New bookings S, Requests M, Cancellations S, Filled S, Book S, Popular M, No-shows S, Booking page S, Apple Pay S, Trend L | Sample; Apple Pay “Test mode” in amber |
| Finances (8) | Payout S, Versus last month S, Paid bookings S, Revenue trend L, Open invoices S, Mix M, Monthly goal S, Refunds S | Sample; the revenue trend hides amounts |
| Workshops (4) | Next workshop S, Seats S, Workshops M, Sign-ups M | Empty: “Not linked yet”, “Waiting for live records” |
| Studio (4) | Hours M, Opens S, Team today S, Studio TV S | Sample hours and team |
| Messages (10) | Unread S, Drafts S, Missed calls S, Inbox M, Ask AI S, Call back S, Reply time S, Today M, AI drafts M, Voicemail S | Sample; Ask AI says “Drafts only”, Call back “You tap to call” |
| Share (8) | Links S, Received S, New link S, AirDrop S, Expiring M, Storage S, Alerts S, Recent files M | Sample; links last 24 hours and 1 download |
| Security (8) | Devices S, New devices S, App lock S, Lost device S, Sign-ins M, Test restore S, Review S, Auto-lock S | Sample; Test restore not run, Review “Due before release” in amber |
| TV (5) | Now playing M, Up next S, Screen S, Volume S, Playlist L | Sample playlist |
| Leads (5) | New leads S, Sources M, Follow-ups S, Pipeline L, Conversion S | Sample |
| Careers (4) | Open roles S, Applicants S, Interviews M, Careers page S | Sample |
| Mail (4) | Unread S, Flagged M, Volume M, Newsletter S | Sample |
| Racing (4) | Next race S, Results M, Season L, Lap times M | Sample results and points |

## Sample data vs real

| Part | In the mockup | For the build |
| --- | --- | --- |
| Clock | Real device time | Keep |
| Theme, device, picked widgets | Saved in the browser | Picked widgets saved per person (inferred); the device bar is a preview tool (inferred) |
| Widget figures | Fixed sample values | A real data source per app (inferred) |
| Build, Computers, Workshops widgets | Empty, not-connected states | Keep as the states shown before anything is connected (inferred) |
| Date widget | Fixed “29 Sunday” | Today’s date (inferred) |
| Chat | Three seeded lines, one canned reply | The real assistant (inferred) |
| Build card | A 3-second sample timer | Real build progress (inferred) |
| Share links, Devices list | Work until reload | Real links and device access (inferred) |
| Send, Call, Apple Pay, widget buttons | Toast only | Real actions; the copy says AI only drafts and the person taps to send or call |
| Leads, Careers, Mail, Racing, System, Lab | “From OS 2.0” placeholder | Not designed in 10.0 |

## Open questions

- Apps and widget groups don’t match: Build, Computers, Studio and Security have widgets but no app, while Devices, System and Lab are apps with no widgets.
- Home tiles open nothing. The Book widget’s caption says “Opens Booking”, but it only shows a toast.
- The × that removes a tile shows on hover or keyboard focus only, so phones and tablets have no way to remove one (inferred: needs a touch pattern).
- M list widgets show two rows, so the third row of All computers, Calendar · Up next, Messages · Inbox and Security · Sign-ins never shows.
- Widget buttons (36px), filter chips (34px), Close, Done and send (36px) are under the 44px touch size used elsewhere.
- Sample and Close sit inside the bubble’s own button; they work better as separate buttons.
- The page’s style note says near-black ground and Inter 300 and 400 only, but it opens in light mode and uses Inter 500 once. Which is the default?
- Home keeps fixed 150px tiles on iPhone while the gallery stretches to two columns (inferred: probably unintended).
