```
You're building uplifttattoo.com as a one-screen web experience for UPLIFT, a fineline tattoo and piercing studio in SoHo, New York, together with the UPLIFT Racing membership. Run it entirely on Cloudflare. Start from the two concept pages Maksim approved: "UPLIFT Home · combined" (the card deck) and "UPLIFT Booking journeys" (every booking, the mock checkout and every follow-up). He'll drop their HTML into this repo as /reference/combined.html and /reference/journeys.html; if they aren't there, build from this spec. Match the journeys page step for step and word for word: don't add, drop or reorder steps, prices or messages unless Maksim asks. Ask him before anything goes live.

THE EXPERIENCE
- One screen, no scrolling page. Everything is a card in a tilted, overlapping 3D deck with depth, perspective, a double floor shadow and a very subtle sheen. Cards are off-white with a 10% pastel tint each.
- One card per category: Holiday Deals, Flash, Fine line, Custom, Matching, Piercing, Walk-ins, Prices, Gift cards, Book.
- Headline: "Fineline Tattoos in SoHo". No other filler text on the first screen.
- Intro: the Holiday Deals screen opens first, as a dark full-screen intro. The logo card spins like a top, draws itself in hairline, lands face up, then the deck slides in flat and fans out. The holiday card draws hairline ornaments once, then its guide lines fade.
- Tap a card to flip it for detail. Swipe with momentum and snap. Every link, tab and menu tile spins its own card to the front, and each card has its own URL (/flash, /piercing, /book...) so links and back/forward work.
- The UPLIFT island: a floating glass dock at the bottom like the iPhone dock, with a 3x3 menu, a short status line (open now / opens 11 AM, live from the studio hours) and the Book button. During booking it changes as described under THE BOOKING SCREEN.
- Type: Anton for headings, Inter for body, Jost for card names, Josefin Sans in the Holiday Deals intro, and the UPLIFT Playfair wordmark with its hairline slash. Ink #111 on #F7F7F5, green #1E9E55 for "open" and Go buttons, coral #FF6F59 for the island bubble, red #E1251B for Founders.
- Tints by product: Flash butter, Fine line blush, Custom lilac, Lobe sky, Helix mint, Conch sage, Nostril peach, Septum rose. Racing cards are black with a thin light outline; Founders adds a red edge.
- Buttons from the UPLIFT UI Builder: Lift (main action), Glass (second), Go (walk-ins, flash and Pay), Arrow (see more).
- Respect Reduced Motion, Dynamic type sizes, keyboard and screen readers. Every tap target at least 44px. Fast on a phone over 4G.

THE BOOKING SCREEN
- Book, every card's book button and the island's Book open the booking screen at /book/tattoo, /book/piercing or /book/racing, with that card's product already picked (Flash, Fine line, Custom, Piercing; Matching opens Tattoo at Style). It stays one screen: the logo and three tabs (Tattoo, Piercing, Racing; arrow keys move between them), a thin progress bar with one segment per step, then the step. Each step has a round Back button and a small line like "Tattoo · 1 of 7 · Style". Back is off on the first step and on the booked step.
- Racing lives in the booking screen's tabs and the island launcher, as on the journeys page. It has no card in the homepage deck; ask Maksim if he wants one.
- The island during booking:
  - The dots button opens a 3x3 launcher of nine tiles: Flash, Fine line, Custom, Helix, Lobe, Nostril, Solo, Buddies, Founders. Each one switches to its flow, goes to step 1 and brings that card up front, selected. A flow that was already paid starts fresh.
  - The glass box shows a live summary ("Fine line, from $299", "Fine line · Wrist, small", "Mon, Dec 8 at 2:00 PM", "Due today $100") over the step ("Step 1 of 7 · Style"), beside the main button: Continue (Lift), "Pay $100" on Review (Go), "Follow-ups" once booked with "Paid $100 · card ending 4242" under the summary, then Play, Pause, Next (with Reduced Motion) and Replay on the follow-ups.
  - The coral bubble with a + opens a small card: "Due today" and the amount ("Paid, card ending 4242" after paying), the main action ("Timeline" on the follow-ups) and Start over.
  - The caption under the dock: a green dot and "Open now until 7 PM in SoHo" during hours, "Open daily 11 AM to 7 PM in SoHo" otherwise, "UPLIFT Racing, billed once a year" on Racing.
- Continue reads as disabled until the step is complete. Tapping it then says what's missing in a toast ("Pick a style first.", "Pick a piercing first.", "Pick a membership first.", "Pick a placement first.", "Pick a size first.", "Pick a day first.", "Pick a time first."), or outlines the missing fields, focuses the first and says "Check the highlighted details." Enter in a field acts as Continue. Each step change is announced to screen readers ("Time, step 3 of 7").

TATTOO, 7 steps: Style, Placement, Time, Your details, Review, Booked, Follow-ups
1. Style. "Pick your style". Lede: "A $100 deposit holds your spot. Custom starts with a $50 consultation that counts toward your deposit." Three tinted cards: Flash, "From $199", "Same day, walk in or book"; Fine line, "From $299", "Precise linework, one free touch-up"; Custom, "$50 consultation", "Counts toward your deposit". Due today: $100 for Flash and Fine line, $50 for Custom.
2. Placement. "Where and how big". Lede: "{Style}. Your artist goes over placement and size with you before you start." Placement chips: Wrist, Forearm, Inner arm, Ankle, Behind the ear, Collarbone, Ribs, Finger. Size chips: Tiny, Small, Medium, Not sure. Optional "Your idea" box, placeholder "A few words, like a single line wave".
3. Time. "Pick a time". Lede: "Open daily 11 AM to 7 PM in SoHo, New York." Twelve day buttons starting with Today, then the tattoo start times 11:00 AM, 12:30 PM, 2:00 PM, 3:30 PM and 5:00 PM from real availability. Taken times and anything within the next hour show disabled. Before a day is picked: "Pick a day to see open times."
4. Your details. "Your details". Lede: "Your confirmation and reminders go here." Full name, Email, Mobile. Note: "Bring photo ID. You must be 18 or over."
5. Review. "Review and pay". Lede: "Check the details, then pay on the next screen." Rows: Style ("Custom consultation" for Custom), Placement ("Wrist, small"), Idea (only if written), When ("Mon, Dec 8 at 2:00 PM"), Name, then "Due today $100". Under it: "Deposit. It counts toward your tattoo, and your artist confirms the price before you start." (Custom: "Consultation. It counts toward your deposit.") The island's "Pay $100" opens the checkout.
6. Booked. A tinted ticket with a "Booked" stamp, the style ("Custom consult" for Custom), and Date, Time, Placement, Paid ("$100 deposit" or "$50 consult"), Booking (a code like UP-7KQ2). Heading "You're booked" ("Consultation booked" for Custom). Lede: "{Fine line} on {Mon, Dec 8 at 2:00 PM}. A text and an email are on their way." Buttons: Add to calendar (Glass, .ics) and See follow-ups (Lift with arrow).
7. Follow-ups, below.

PIERCING, 6 steps: Piercing, Time, Your details, Review, Booked, Follow-ups
1. Piercing. "Pick your piercing". Lede: "Titanium from $50, gold from $99. Every piece has a lifetime jewelry warranty." Five tinted cards, each "From $50": Lobe ("Earlobe"), Helix ("Upper ear"), Conch ("Inner ear"), Nostril ("Side of the nose"), Septum ("Center of the nose"). Metal chips: Titanium "from $50" (picked by default) and Gold "from $99". Due today is the metal's starting price.
2. Time. As for tattoo, with start times every 30 minutes from 11:00 AM to 6:30 PM.
3. Your details. As for tattoo.
4. Review. Rows: Piercing, Metal, When, Name, then "Due today $50". Under it: "Starting price. Your piercer confirms the final price before you start."
5. Booked. The ticket shows Date, Time, Metal, Paid, Booking. "You're booked", same lede and buttons as tattoo.
6. Follow-ups, below.

RACING, 5 steps: Plan, Driver, Review, Welcome, Follow-ups
1. Plan. "Pick your membership". Lede: "UPLIFT Racing, billed once a year, with money off every track session." Three black cards, each with "{n}% off track time" on top, the name, the price with "/yr" and its perks:
   - Solo, $100/yr: 10% off track time; 1 driver; Members' garage unlocked.
   - Buddies, $200/yr: 15% off track time; Up to 3 drivers; A driver card for each.
   - Founders, $1,000/yr, red edge: 25% off track time; Every car, founders drops too; First look at new cars.
2. Driver. "Driver details". Lede: "This goes on your {Solo} member card." Driver name, Car, Race number (digits only, up to 3), Email, Mobile. Buddies adds "Driver 2 of 3" and "Driver 3 of 3" and the note "Drivers 2 and 3 can be added later. Each one gets their own card."
3. Review. Rows: Plan ("Solo membership"), Driver, Car, Race number ("#42"), and for Buddies, Drivers ("2 of 3 added"). Then "Due today $100" and "Then $100 a year. Renews {Dec 6, 2027}."
4. Welcome. The member card rises in: black, the UPLIFT mark, a plan pill, the driver's last name as a large ghost word behind, the driver's name, Car, Number, Member no. (0001-1234), Driver ("1 of 3"), Member since and Valid thru (MM/YY, one year apart). Founders gets the red edge. Heading "Welcome to UPLIFT Racing". Lede: "Your {Solo} membership is live. Your welcome email and member card are on the way." Buttons: Add to wallet (Glass) and See follow-ups (Lift).
5. Follow-ups, below.

MOCK CHECKOUT (payments stay a mockup until Maksim says otherwise)
- Pay on Review opens a full-screen hosted checkout on its own route (/checkout/{id}), laid out the way Stripe Checkout is: the order summary on a light grey left half, "Pay with card" on the white right half, stacked on phones. Use UPLIFT type and the UPLIFT mark, with no Stripe name, logo or look-alike branding.
- Left half: a back arrow with the UPLIFT mark ("Back to UPLIFT"), a yellow "TEST MODE" badge, "Pay UPLIFT", the amount large ("$100.00"), a line under it ("Deposit. It counts toward your tattoo."; Custom "Counts toward your deposit."; piercing "Your piercer confirms the final price."; Racing "per year"), one item row with a small tinted card ("Fine line tattoo deposit" over "Wrist, small · Mon, Dec 8, 2:00 PM"; "Custom consultation"; "Helix piercing" over "Titanium starting price · Mon, Dec 8, 2:00 PM"; "Solo membership" over "UPLIFT Racing, billed yearly"), then Subtotal, Renews (Racing only) and "Total due today".
- Right half: Email (filled in from the booking), Card information (number with brand marks that light up as you type, MM / YY, CVC), Name on card, Country or region (United States, Canada, United Kingdom, Australia) with ZIP, a "Test cards" row with "4242 · pays" and "0002 · declines" that fill every field (expiry 12 / three years ahead, CVC 123, ZIP 12345, and name and email if empty), the Pay button with a lock ("Pay $100.00"), and the fine print "Test checkout. No card is charged and nothing leaves this page."
- Behaviour: 4242 4242 4242 4242 and 5555 5555 5555 4444 pay. 4000 0000 0000 0002 declines with "Your card was declined. That test card always declines. Try 4242 4242 4242 4242." Any other full number gets "Use a test card: 4242 4242 4242 4242." Field errors, the first one shown under the card fields and focused: "Enter an email for your receipt.", "Your card number is incomplete.", "Your card's expiry date is incomplete." or "Your card's expiry date isn't valid." (a past month or a bad month), "Your card's security code is incomplete.", "Enter the name on the card.", "Enter your ZIP code." Pay shows a spinner and "Processing…" for about 1.5 seconds, turns green with a check and "Paid", then closes into Booked (Welcome for Racing) about a second later. Escape and Back close it, focus stays inside while it's open, and Reduced Motion shortens the waits and drops the animation.
- Card numbers never leave the browser. The page checks them itself and sends the API only the outcome and the last four digits. The server makes the booking code (UP- plus 4 characters from ABCDEFGHJKMNPQRSTUVWXYZ23456789) and the member number (0001- plus 4 digits), records a mock payment, releases the held slot on decline or Back, and confirms it on paid.
- Live payments sit behind a PAYMENTS_LIVE flag, off. Stripe Checkout is the look Maksim has in mind, but ask him which provider, the amounts and how Racing renewals should bill before wiring anything live.

EVERY FOLLOW-UP
How they show, as on the journeys page:
- After booking, "Every follow-up" (lede "What {first name} gets after booking, in order. Tap any one to open it.") shows a phone lock screen beside a timeline. It plays one message every 2.6 seconds, starting by itself the first time; with Reduced Motion it doesn't play and the island button steps with Next. The lock screen shows that message's date and time, its notification marked "now" and the two before it, then "{n} earlier". Tapping a notification or a timeline row opens it as a text thread, an email or a wallet pass. Quick replies answer inside the thread.
- Channels: Text (Messages, green icon), Email (Mail, blue icon), Wallet, and the UPLIFT app.
- Times are New York wall-clock, counted from the appointment (from the payment for Racing). Skip any message whose time has passed at booking, so a booking two days out gets no "3 days before" email.
- Below, {what} is "flash tattoo", "fine line tattoo", "custom consultation" or "{helix} piercing", and receipts show the card as "$100.00, card ending 4242". Every "Book..." or "Manage..." button opens that page on the site.

Tattoo, Flash and Fine line (9 messages, 10 for Fine line):
1. Booking text, right away: "You're booked at UPLIFT for your {what} on {Mon, Dec 8 at 2:00 PM}. Your $100 deposit is in." Quick reply "Thanks!" gets "You're welcome. We'll text you the day before."
2. Confirmation and receipt email, right away. Subject "You're booked for {Mon, Dec 8}". Heading "You're booked". "Here's everything for your {what}." Rows: Date, Time, Placement ("Wrist, small"), Deposit paid, Balance ("Confirmed by your artist"), Booking. Buttons: Manage booking, Add to calendar. Fine print: "Bring photo ID. You must be 18 or over."
3. Getting ready email, 3 days before at 10 AM. Subject "Getting ready for {Monday}". Heading "Getting ready". "A few small things make a big difference." List: Get a good night of sleep; Eat a real meal before you come in; Drink plenty of water the day before; Skip alcohol the night before; Wear clothes that keep the spot easy to reach; Bring photo ID. Then "Changed your idea? Reply to this email and your artist will see it."
4. Reminder text, the day before at 6 PM: "See you tomorrow at {2:00 PM} for your {what}. Reply C to confirm or R to reschedule." C gets "Confirmed. See you tomorrow!"; R gets "No problem. Pick a new time here." with a "Pick a new time" button.
5. On your way text, 90 minutes before: "Today's the day. Your {what} is at {2:00 PM}." then "Eat something before you come in, and bring photo ID. Running late? Just reply here." Button: Directions. Quick reply "Running late" gets "Thanks for the heads-up. We'll let your artist know."
6. Aftercare email, 3 hours after the start. Subject "Taking care of your new tattoo". Heading "Aftercare". "Your artist's instructions come first. Here's the short version to keep handy." List: Keep the wrap on as long as your artist said; Wash gently with lukewarm water and unscented soap; Pat dry with a clean paper towel; Put on a thin layer of the aftercare your artist recommended; No pools, baths or ocean while it heals; Keep it out of direct sun; Let it itch. Don't pick or scratch. Then "Spreading redness, heat or a fever mean it's time to see a doctor." Button: Reply with a photo.
7. Healing check-in text, day 3 at 11 AM: "How's your {fine line} healing? Some redness and itching is normal this week." then "Reply with a photo if anything looks off." "All good" gets "Love to hear it. Keep up the aftercare."; "Send a photo" gets "Send it over and your artist will take a look."
8. Healed photo and review email, week 4 (day 28) at 10 AM. Subject "How did it heal?". Heading "Show us how it healed". "Four weeks in, it should be fully settled. We'd love to see it." Buttons: Share a healed photo, Leave a review.
9. Fine line only: free touch-up email, week 6 (day 42) at 10 AM. Subject "Your free touch-up". Heading "One free touch-up". "Fine line comes with one free touch-up. If any line healed light, book a quick session and your artist will tidy it up." Button: Book touch-up (Go).
10. Next piece email, month 3 (day 90) at 10 AM. Subject "Ready for the next one?". Heading "Next piece?". "Flash from $199, fine line from $299, or start a custom design with a $50 consultation." then "Bringing friends? Matching tattoos work for groups of 2 to 10." Button: Book again.

Custom consultation (7 messages):
1. Booking text, right away: "Your custom consultation at UPLIFT is booked for {Mon, Dec 8 at 2:00 PM}. Your $50 counts toward your deposit." "Thanks!" as above.
2. Confirmation and receipt email, right away. Subject "Your consultation is booked". Heading "Consultation booked". "Here's everything for your custom consultation." Rows: Date, Time, Placement, Consultation ("$50.00, card ending 4242"), Counts toward ("Your deposit"), Booking. Same buttons and fine print as tattoo.
3. Bring your ideas email, 3 days before at 10 AM. Subject and heading "Bring your ideas". "A little prep makes your consultation count." List: Save reference photos on your phone; Think about size and placement; Note anything you want to avoid; Bring photo ID.
4. Reminder text, the day before at 6 PM, as tattoo.
5. On your way text, 90 minutes before, as tattoo.
6. Next steps for your design email, 3 hours after. Subject "Next steps for your design". Heading "Next steps". "Thanks for coming in. Your artist is working on your sketch now." Rows: Your idea (or "From your consultation"), Placement, Paid so far ("$50.00, toward your deposit"). Then "We'll email you the moment your sketch is ready."
7. Your sketch is ready email, week 1 (day 7) at 10 AM. Subject and heading "Your sketch is ready". "Take a look, ask for changes, and book your session when it feels right." then "Your $50 consultation counts toward your deposit." Buttons: See your sketch, Book your session (Go).

Piercing (9 messages):
1. Booking text, right away: "You're booked at UPLIFT for your {helix piercing} on {Mon, Dec 8 at 2:00 PM}. See you in SoHo." "Thanks!" as above.
2. Confirmation and receipt email, right away. Subject "You're booked for {Mon, Dec 8}". Heading "You're booked". "Here's everything for your {helix piercing}." Rows: Date, Time, Piercing ("Helix, titanium"), Paid, Final price ("Confirmed by your piercer"), Booking. Then "Every piece of jewelry comes with a lifetime warranty." Buttons: Manage booking, Add to calendar. Fine print: "Bring photo ID. You must be 18 or over."
3. Reminder text, the day before at 6 PM, as tattoo.
4. On your way text, 90 minutes before, as tattoo, with "We'll let your piercer know."
5. Aftercare email, 2 hours after the start. Subject "Taking care of your new piercing". Heading "Aftercare". "Your piercer's instructions come first. Here's the short version to keep handy." List: Clean with sterile saline twice a day; Don't twist or turn the jewelry; Only touch it with freshly washed hands; No pools, hot tubs or lakes while it heals; Sleep on the other side; Keep your starter jewelry in until your piercer says it's ready. Then "Spreading redness, heat or a fever mean it's time to see a doctor." Button: Reply with a photo.
6. Check-in text, week 1 (day 7) at 11 AM: "One week in. How's your {helix} feeling? A little tenderness is normal." "All good" gets "Great. Keep up the saline."; "It's sore" gets "Reply with a photo and your piercer will take a look. If it's hot, spreading or you feel unwell, see a doctor."
7. Downsize check email, week 6 (day 42) at 10 AM. Subject "Time to check the fit". Heading "Downsize check". "Swelling has usually settled by now. Your piercer can swap in a shorter post so it sits flush." Button: Book a check.
8. Review email, week 8 (day 56) at 10 AM. Subject and heading "How's it healing?". "We'd love to hear how your piercing is doing." Button: Leave a review.
9. Month 4 (day 120) at 10 AM. Titanium: "Gold upgrade", subject "Ready for gold?", heading "Go gold", "Upgrade to gold jewelry from $99." then "Every piece has a lifetime jewelry warranty.", button See gold jewelry. Gold: "Another piercing", subject "Ready for another?", heading "Next piercing?", "Add another piercing. Titanium from $50, gold from $99.", button Book again.

Racing (7 messages, 8 for Buddies), black email cards with the red edge for Founders:
1. Welcome email, right away. Subject "Welcome to UPLIFT Racing". Heading "You're in". "Your {Solo} membership is live." The plan's perks as a list. Rows: Plan ("Solo, $100 a year"), Paid ("$100.00, card ending 4242"), Member no., Renews. Button: Open members' garage. Fine print: "Keep this email as your receipt."
2. Member card, Wallet, right away. Notification "Your member card is ready", "Add it to your wallet and keep it handy for track days." Opens as a black pass: mark, plan pill, name, Car, Number, Member no., Valid thru, a barcode, then "Your {Solo} member card is ready. Keep it handy for track days." and an Add to wallet button.
3. Buddies only: driver cards email, right away. Subject "Send your driver cards". Heading "Driver cards". "Your plan covers up to 3 drivers. Each one gets their own card." Rows: Driver 1 of 3, Driver 2 of 3, Driver 3 of 3 (a name, or "Not added yet"). Button: Send driver cards.
4. Book your first session, UPLIFT app, day 2 at 10 AM. Notification "Book your first track session", "Your {10%} member discount applies at checkout." Opens with heading "First session" and "Pick a track day. Your {10%} member discount applies at checkout." Button: Book track time (Go).
5. Session reminder text, the day before a booked track session at 6 PM (the demo uses a session on day 9 at 10 AM): "Your track session is tomorrow at {10:00 AM}. Your {10%} member discount is applied." then "Reply C to confirm or R to reschedule." C and R answer as in tattoo.
6. Week 3 (day 21) at 10 AM. Solo and Buddies: "Members' garage", subject "New in the members' garage", heading "New in the garage", "New cars just landed in the members' garage." Founders: "First look at new cars", subject "First look: new cars", heading "First look", "As a Founder, you see new cars before anyone else, founders drops included." Button: Take a look.
7. Renewal reminder email, 30 days before renewal at 10 AM. Subject "Your membership renews in 30 days". Heading "Renewing soon". "Your {Solo} membership renews on {Dec 6, 2027}." Rows: Plan, Amount, Card ("Ending 4242"), Renews. Button: Manage membership.
8. Renewal receipt email, renewal day at 9 AM. Subject "Renewed for another year". Heading "Renewed". "Thanks for another year of UPLIFT Racing." Rows: Paid, Plan, Valid thru. Button: Open members' garage. Fine print: "Keep this email as your receipt."

CLOUDFLARE, USE ALL OF IT WHERE IT FITS
- Workers + Static Assets for the site, the booking screen, the checkout and the API, one wrangler config, preview deploys per branch.
- D1 for bookings, clients, artists, services and prices, hours, holiday deals, memberships, drivers, mock payments and a follow-up log (each message, its channel, when it's due, sent or skipped, any quick reply).
- Durable Objects to hold a slot from Review through checkout (released after 10 minutes, on decline or on Back), so two people can never book the same time.
- Workflows for follow-ups: one per booking or membership, sleeping until each message is due and then sending it. Rescheduling moves the rest; cancelling stops them. A Racing workflow runs through renewal.
- Queues for sending, and Cron Triggers for a daily sweep that catches anything missed.
- Email through Email Workers or a provider Maksim picks. Email Routing sends replies ("Changed your idea? Reply to this email") to a Worker that attaches them to the booking.
- Texts need an SMS provider, which Cloudflare doesn't offer; ask Maksim which one. Quick replies (C, R, Running late, photos) come back through its webhook to a Worker.
- Until Maksim says yes, nothing reaches a real phone or inbox: a SEND_LIVE flag, off, writes every follow-up to an outbox that the follow-up screen and /admin show.
- KV for hours, card content, prices and feature flags (PAYMENTS_LIVE, SEND_LIVE, AI_HELP), cached at the edge.
- R2 for flash art, portfolio and client photos (replies with a photo, healed photos), with signed upload URLs, size and type limits, and lifecycle cleanup of abandoned uploads.
- Images for resizing and AVIF/WebP delivery.
- Turnstile on Your details, Driver details and the checkout.
- Add to calendar as an .ics from a Worker. Wallet passes need Maksim's Apple and Google developer accounts and signing keys: build the endpoint behind a flag and ask him.
- Workers AI (optional, behind AI_HELP): a small "help me choose" chat on the Custom card that suggests style and size, never prices or medical advice.
- Web Analytics, plus funnel events in Workers Analytics Engine: card opened, booking started, each step, checkout opened, paid, declined, follow-up opened.
- Zero Trust Access protecting /admin, where the studio sees bookings and memberships, works the follow-up outbox (resend, skip), edits hours, deals and flash, and marks walk-in status.
- Cache Rules, security headers with a tight CSP, and rate limiting on the API.

HOW TO WORK
- Plan first and show Maksim the plan. Then build in small commits: deck and island, card routes, booking screen with the three flows, mock checkout, data and slot holds, follow-up workflows and outbox, admin, deploy.
- Seed with sample data only, like the fictional client on the journeys page (Alex Rivera, alex@example.com, (555) 010-0199, a 911 GT3 with #42). No real client data, keys or phone numbers in the repo; secrets go in wrangler secrets.
- Write tests for slot locking, double booking, the booking API, the mock checkout (both paying cards, the declining card, any other number, expiry checks) and the follow-up schedule for every case: Flash 9, Fine line 10 with the touch-up, Custom 7, Piercing 9 with titanium and gold differing at month 4, Solo and Founders 7, Buddies 8, Founders' first look, and skipped messages whose time has passed. Run them before every deploy.
- If the studio keeps using Acuity, ask whether to read its availability and push bookings into it instead of owning the calendar.
- Deploy to a preview URL and send it to Maksim. Ask him before taking live payments, sending real texts or emails, pointing uplifttattoo.com at it, or touching Squarespace, Acuity or any other existing booking or site service.
- Finish with a README: how to run locally, deploy, add a card, change hours, prices and deals, edit a follow-up, and turn the live flags on.
```
