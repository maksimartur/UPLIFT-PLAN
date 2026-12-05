# UPLIFT Fable prompt library

Dec 5, 2026 · 100 prompts in 11 packs, built to solve problems and create the fixes.

## How to use this library

- **One chat per pack:** open a new Fable chat for each pack and paste the Studio brief below first, so every prompt in the pack shares the same context.
- **Solve, then Create:** each pack opens with Solve prompts (diagnose, analyze, decide) and ends with Create prompts (scripts, texts, forms, designs, plans). The Create prompts use what the Solve prompts found.
- **Packs feed each other:** run them in order. Where a prompt says \[paste #N\], drop in Fable's answer to that prompt. Where it says \[paste ...\], add your own data, with client names removed.
- **Save the outputs:** keep each pack's answers together, because Pack 10 (Uplift OS) and Pack 11 (Strategy) are built from them.

## Studio brief (paste first in every chat)

Context for this whole conversation: I own UPLIFT Tattoo & Piercing, a fine line tattoo and piercing studio in SoHo, New York, open daily 11 AM to 7 PM since 2020, with the last walk-in at 6:30 PM. We have a 4.8 Google rating from more than 1,500 reviews. Tattoo prices start at $199 for flash, $299 for custom fine line, $399 for fine line lettering and $499 for hard placements (fingers, ribs, neck, hands, feet). Consults are $50, in person or virtual, and count toward the deposit. Deposits are $100 for flash or custom, $225 per 5 people for groups up to 10, and $550 for large or full-day projects. Returning clients pay no booking fee. Deposits are non-refundable, with one transfer allowed at 48 or more hours' notice, and arriving 30 minutes late counts as a no-show. Piercings start at $50, with solid 14k gold jewelry from $99 and implant-grade titanium from $50, both with a lifetime warranty. Credit cards carry a 3% surcharge; debit and cash don't. Tattoo clients must be 18+ with a physical photo ID, and minors can be pierced only with a parent who also brings ID. Our clients are walk-ins, first-timers, tourists, NYC locals, couples and groups of 2 to 10, including bachelorette parties. I'm the owner and I also work the front desk. I'm building Uplift OS, my own SwiftUI app for iPhone, iPad, Mac (Catalyst), Apple Watch and widgets, to run the studio; it has an app launcher and a build card feature. \[Add: number of artists and piercers, desk staff, booking tool, weekly DM volume.\] Be specific to this studio, keep answers practical, and say when you're assuming something.

## Pack 1: Front desk and walk-ins

**How to run:** prompts 1 to 4 find where the desk time goes, 5 to 9 build the fixes, and the question list from #2 feeds Pack 2.

### Solve

- **1. Time audit:** Here's a typical day at my front desk, hour by hour: \[paste or describe your day\]. Show me where my time goes as a table with the task, minutes per day, and whether it needs me, someone else, a template or the app. Then name the three things I should cut or hand off first, and why.
- **2. Top questions:** List the 30 questions clients ask a fine line tattoo and piercing studio like mine most often, grouped by when they come up: before booking, at booking, on the day, and after. Mark the ones walk-ins and tourists ask more than locals. If I paste real DMs here \[optional\], use those first.
- **3. Walk-in bottlenecks:** Map the walk-in journey at my studio from the door to the chair: greeting, choosing a design, ID check, waiver, pricing, payment, wait and stencil. For each step give the usual delay and its cause, then rank the three worst bottlenecks with a fix for each.
- **4. Peak hours:** Here are my walk-in and booking counts by day and hour for the last month: \[paste\]. Find the busy and dead periods, estimate how many walk-ins I turn away, and suggest how to staff and schedule around the pattern.

### Create

- **5. Walk-in script:** Using my walk-in map \[paste #3\], write a one-page front desk script for walk-ins: what to say at the door, the five questions to ask, how to quote and how to set a wait time. Keep each line short enough to say out loud.
- **6. Wait-time texts:** Write SMS templates for "you're next", "we're running 20 minutes late", "we're full today, here's a slot tomorrow" and "come back at a set time". Each under 160 characters, friendly, with placeholders for name and time.
- **7. Front desk menu:** Design a printed menu for my front desk that helps walk-ins choose fast: flash, custom, lettering and piercing, with starting prices, how long each takes and what to bring. Give the layout as sections with exact wording.
- **8. Open and close checklists:** Write opening and closing checklists for my front desk, 15 items at most each, covering cash, card reader, waivers, ID checks, jewelry stock, the schedule and messages. Mark which items an app reminder could handle.
- **9. First-timer welcome:** Write a short welcome for first-timers that covers pain, how long it takes, aftercare basics and the ID rule, in a calm and warm voice. Give a 30-second spoken version and a printed card version.

## Pack 2: Chats, DMs and saved replies

**How to run:** paste the 30 questions from #2 at the start; 10 to 13 set the rules, and 14 to 18 write the replies you'll save in Instagram and Uplift OS.

### Solve

- **10. Voice guide:** Here are 10 messages I've sent clients that I like: \[paste\]. Describe UPLIFT's voice in five rules, with do and don't examples, so every saved reply sounds like us.
- **11. DM triage:** Design rules for sorting Instagram DMs into booking, price, design idea, aftercare, group, complaint and spam. For each, give the signals to look for, how fast to answer and who should answer. Return it as a table I can turn into app logic.
- **12. The "how much?" question:** Clients DM "how much?" with one reference photo. How do I answer fast without underquoting custom work? Give me a decision tree based on size, placement and detail, and say what to ask before I give a range.
- **13. Lost chats:** Here are 20 DM threads that didn't book, with names removed: \[paste\]. Find where each one lost the client and the pattern across them. End with the three changes to my replies that would save the most bookings.

### Create

- **14. Saved replies:** Using my voice guide \[paste #10\] and the top 30 questions \[paste #2\], write a saved reply for each question, under 300 characters, each ending with a clear next step such as a booking link placeholder.
- **15. Auto-reply:** Write an Instagram auto-reply that answers price, hours, walk-ins and booking in one message under 500 characters, then a short follow-up for people who reply "ok" and go quiet.
- **16. Design idea replies:** Write replies for when a client sends a design idea: it's a great fit, it needs changes to work as fine line, it's too small for the detail, and it's not something we do. Each should keep the client excited and point to a consult.
- **17. Piercing replies:** Write saved replies for the 12 most common piercing questions, including pain, healing time, metals, pricing, minors with a parent and changing jewelry. Mention the 14k gold and titanium lifetime warranty where it helps.
- **18. Tourist replies:** Write replies for tourists in New York for a few days: can I get in today, how long does it take, can I fly or swim after, and what if I need a touch-up once I'm home. Mark the phrases worth translating for non-English speakers.

## Pack 3: Follow-ups and lead recovery

**How to run:** 19 to 21 show why leads go cold, then 22 to 27 build the sequences; the timing from #21 feeds the reminders in Pack 4 and the follow-up engine in Pack 10.

### Solve

- **19. Lead leaks:** Here are my inquiry numbers for the last 3 months: \[paste DMs, emails, consults and bookings\]. Build a funnel, show where leads drop off, and estimate the revenue lost at each step using my prices.
- **20. Why leads go quiet:** Why do tattoo inquiries go quiet after the first message? List the 8 most likely reasons for a fine line studio in Manhattan, and for each, what the client is thinking and what message brings them back.
- **21. Follow-up timing:** What's the right timing and channel for following up with a tattoo lead: same day, next day, 3 days, a week, a month? Weigh Instagram, SMS and email, and tell me where follow-ups start to annoy people.

### Create

- **22. Follow-up sequence:** Using the timing \[paste #21\], write a 5-step follow-up sequence for leads who asked about a custom tattoo but didn't book, with channel, timing and the exact message for each step. The last step should close the loop politely.
- **23. Consult win-back:** Write a follow-up for clients who paid the $50 consult but never booked, reminding them the $50 counts toward their deposit. Give three versions: a soft nudge, new availability, and a last call.
- **24. Past clients:** Write a message series to bring back past clients 6, 12 and 18 months after their tattoo, with ideas for their next piece and a reminder that returning clients pay no booking fee.
- **25. Unfinished bookings:** Write texts for clients who started booking online but didn't pay the deposit: one after an hour and one the next day. Keep them short and helpful, and answer the likely reason they stopped.
- **26. Group leads:** Write a follow-up sequence for group and bachelorette inquiries, where one organizer has to convince 2 to 10 friends. Include a message the organizer can forward to the group.
- **27. Follow-up tracker:** Design a simple follow-up tracker: the fields, statuses and daily view I need so no lead goes cold. Give it as a table I can use today and later build into Uplift OS.

## Pack 4: Bookings, deposits and no-shows

**How to run:** 28 to 31 test the policy and close its gaps, 32 to 36 write the texts and flows; use the final policy from #31 everywhere after this.

### Solve

- **28. No-show math:** Here are my no-show and late-cancel numbers for the last 3 months: \[paste\]. Estimate what they cost me, which kinds of booking no-show most, and whether my $100 deposit and 48-hour rule are set right.
- **29. Policy stress test:** Read my deposit policy in the brief and find the cases it handles badly: illness, flight delays, group members dropping out, an artist running late, and clients who want to change the design. Suggest fair wording for each.
- **30. Schedule fit:** How should I build my day to mix bookings and walk-ins without idle chairs or long waits? Use my 11 to 7 hours and suggest a block plan per artist, with buffers for fine line work that runs long.
- **31. Final policy:** Using the fixes from the stress test \[paste #29\], rewrite my full booking, deposit, late and cancellation policy in plain language a tourist can read in one minute.

### Create

- **32. Reminder texts:** Write the reminder texts for a booked tattoo: at booking, 3 days before, the day before with prep tips, and 2 hours before. Mention the 30-minute late rule gently, with placeholders for name, time and artist.
- **33. Booking confirmation:** Write the booking confirmation email: what's booked, the deposit paid, what to bring (photo ID, a meal beforehand, comfortable clothes), the policy in short, and how to move the date once.
- **34. Reschedule replies:** Write replies for a client moving an appointment with more than 48 hours' notice, with less, and for a second time. Keep them kind but firm, and use my exact policy \[paste #31\].
- **35. Group booking flow:** Design a booking flow for groups of 2 to 10 that takes the least desk time: how the organizer books, pays the $225 group deposit, sends designs, and gets everyone's ID and waiver done ahead.
- **36. Same-day waitlist:** Design a waitlist for days when we're full: how people join, how they're texted when a chair opens, and how long they have to answer. Write the texts too.

## Pack 5: Aftercare and touch-ups

**How to run:** run 37 to 39 first to learn what clients get wrong; the texts from 40 to 45 then go into the aftercare schedule in Uplift OS.

### Solve

- **37. Aftercare questions:** List the 20 questions fine line tattoo clients and piercing clients ask most after they leave, by day 1, week 1 and month 1. Mark the ones that may signal a real problem and need me to see them.
- **38. Touch-up policy:** What touch-up policies do fine line studios usually offer, and what makes a touch-up free or paid? Recommend a clear policy for my studio that's fair and doesn't eat my schedule.
- **39. Healing photo triage:** Write a guide for my desk for when a client sends a photo of a healing tattoo or piercing: which signs look like normal healing, which mean come in, and which mean see a doctor. Say clearly that this isn't medical advice and keep it to what a desk can safely say.

### Create

- **40. Tattoo aftercare texts:** Write texted aftercare for a fine line tattoo on day 1, day 3, week 2 and week 4, each under 300 characters, heading off the common questions \[paste #37\].
- **41. Piercing aftercare texts:** Write texted aftercare for a new piercing on day 1, week 1, week 4 and month 3, including the downsizing reminder and the free check-up.
- **42. Aftercare cards:** Write a printed aftercare card for tattoos and one for piercings, front and back, with the five rules that matter most and a spot for a QR code to the full guide.
- **43. Touch-up check-in:** Write a check-in text for 4 weeks after a tattoo asking for a photo, plus replies for "looks great", "needs a touch-up" and "I'm not local anymore".
- **44. Tourist aftercare:** Write an aftercare guide for tourists flying home the next day: flights, sun, swimming, hotel showers, and how to send me a healing photo from anywhere.
- **45. Jewelry upgrade:** Write a message for piercing clients 3 months in, when it's time to downsize or upgrade, mentioning our 14k gold options and lifetime warranty without sounding pushy.

## Pack 6: Reviews and reputation

**How to run:** paste a batch of recent reviews at the start; 46 to 49 show what clients praise and complain about, which drives the content in Pack 8.

### Solve

- **46. Review mining:** Here are my last 100 Google reviews: \[paste\]. Group what people praise and complain about, with counts and short quotes, then name the three themes to push in marketing and the two to fix.
- **47. When to ask:** When and how should I ask for a Google review so more clients actually leave one: in the chair, at checkout, by text that day, or after healing? Weigh what works for fine line, which looks its best once healed.
- **48. Bad review risks:** Which moments at my studio, from first DM to healing, most often lead to a bad review? For each, give the early warning sign and what the desk should do in the moment.
- **49. Competitor reviews:** Here are reviews of three nearby fine line studios: \[paste\]. Compare them with mine and tell me what clients value that we could do better.

### Create

- **50. Review request texts:** Write a review request text for tattoo clients after healing and one for piercing clients at the check-up, each under 200 characters, with a placeholder for the review link.
- **51. Review replies:** Write reply templates for 5-star, 4-star and 1 to 2-star Google reviews, plus one for a review that's unfair or meant for another studio. Keep them short, warm and never defensive.
- **52. Unhappy client scripts:** Write calm scripts for an unhappy client in person, by DM and by phone: listen, check, offer, follow up. Include what not to say.
- **53. Social proof lines:** Turn the praise themes \[paste #46\] into 10 short lines for the website, Instagram highlights and the front desk, each tied to a real theme.
- **54. Photo consent:** Write a short, friendly ask for permission to post a client's tattoo photo, a simple consent line for the waiver, and a reply for clients who say no.

## Pack 7: Pricing and revenue

**How to run:** paste your last 3 months of sales by service first; 55 to 58 find the money, 59 to 63 package it into menus and offers.

### Solve

- **55. Revenue mix:** Here are my sales for the last 3 months by service, artist and day: \[paste\]. Show which services and hours earn the most per chair hour, and where I'm leaving money on the table.
- **56. Price check:** Are my starting prices right for a fine line studio in SoHo? Compare them with what you know of the Manhattan market, say what you're unsure of, and suggest which prices to test raising.
- **57. Card surcharge:** Is my 3% credit card surcharge helping or hurting? Weigh the fees saved against lost tips, upsells and goodwill, and tell me how to present it so it doesn't annoy clients.
- **58. Quote accuracy:** Here are 20 recent custom quotes and the time each tattoo actually took: \[paste\]. Find where I underquote and give me a quoting formula by size, placement and detail.

### Create

- **59. Price menu:** Design my full price menu for the website and the desk: tattoos, piercings, jewelry and add-ons, with clear starting prices and what changes the price. Give the exact wording and order.
- **60. Upsell scripts:** Write natural desk scripts for adding a second small piece, upgrading piercing jewelry to 14k gold, booking a matching tattoo, and buying aftercare. Two sentences each, never pushy.
- **61. Packages:** Design 4 packages, such as a matching couples set, a bachelorette group, a first tattoo bundle and an ear curation, with what's included, the price and why it's worth it.
- **62. Gift cards:** Design a gift card program: amounts, how they're sold online and at the desk, holiday timing, and the copy for the page and the card.
- **63. Slow-hour offers:** Using my dead periods \[paste #4\], design offers that fill slow hours without teaching clients to wait for discounts, with the message to promote each.

## Pack 8: Marketing and content

**How to run:** paste the review themes from #46 and the price menu from #59 first; 64 to 66 pick the audiences and channels, 67 to 72 make the content.

### Solve

- **64. Audience map:** Who are my best client groups: first-timers, tourists, couples, bachelorettes, NYC locals, collectors? For each, describe what they want, where they find studios and what makes them choose one.
- **65. Channel check:** Here are my Instagram, Google and website numbers for the last 3 months: \[paste\]. Tell me which channels bring bookings, which only bring likes, and where to spend my next 5 hours a week.
- **66. Tourist pipeline:** How do tourists in SoHo find and pick a tattoo studio on short notice? Give me the 10 best ways to reach them, from Google Maps to hotels, ranked by effort and payoff.

### Create

- **67. Content calendar:** Write a 4-week Instagram calendar for UPLIFT: 4 posts a week plus daily stories, mixing healed work, process videos, flash drops, client stories and piercing curation. Give a caption for each post.
- **68. Reel ideas:** Give me 20 reel ideas that show fine line work and the studio's feel, each with a hook for the first 2 seconds, a shot list and a caption.
- **69. Google profile:** Rewrite my Google Business Profile: the description, services list, 10 questions and answers, and a weekly post plan.
- **70. Homepage copy:** Rewrite my homepage so a first-timer or tourist books in under a minute: headline, subhead, three reasons to choose us, how walk-ins work, prices at a glance and the booking button text.
- **71. Flash drops:** Design a monthly flash drop: how to pick designs, announce them, take bookings and build urgency, with the posts and texts for one drop.
- **72. Local partners:** Suggest 10 local partnerships in SoHo, such as hotels, bridal shops, jewelers and boutiques, with what each partner gets, and draft the first outreach email for the best three.

## Pack 9: Staff and operations

**How to run:** run after Packs 1 to 4 so the tasks to hand off are clear; 73 to 76 decide, 77 to 81 write the playbooks.

### Solve

- **73. Delegation:** Using my time audit \[paste #1\], which front desk tasks should go to a part-timer, which to automation, and which should stay with me? Give a table with the task, owner, how to train for it and how I'll know it's done well.
- **74. Desk hire profile:** What should I look for in a front desk hire for a busy fine line studio in SoHo: skills, traits, shifts and pay range? Say what you're unsure of about New York pay.
- **75. Weekly rota:** Here are my artists, piercers and their availability: \[paste\]. Build a weekly rota that covers walk-in peaks, protects long custom sessions and gives everyone fair hours.
- **76. Supply check:** What supplies and jewelry stock should I track weekly, what are good reorder points, and which items cause the most trouble when they run out?

### Create

- **77. Desk training manual:** Write a training manual for a new desk hire covering day 1, week 1 and month 1, with the scripts, policies and checks they need, using my saved replies \[paste #14\] and policy \[paste #31\].
- **78. ID and waiver steps:** Write a step-by-step ID and waiver check for tattoos (18+, physical photo ID) and for piercing minors with a parent, including what to do when ID is missing or doubtful.
- **79. Tough moments:** Write calm scripts for refund requests, clients asking for discounts, clients who are drunk or rude, and someone arriving 30 minutes late. Each should stay kind and hold the policy.
- **80. Weekly review:** Give me a 15-minute weekly routine to check the numbers, spot new client questions and turn them into saved replies, with the exact things to look at, in order.
- **81. Staff meeting:** Write a template for a 20-minute weekly staff meeting: wins, numbers, problems, schedule and one improvement, with the questions I should ask each time.

## Pack 10: Uplift OS features and design

**How to run:** paste what Uplift OS does today, then run in order; each design reuses the rules, texts and trackers from earlier packs.

### Solve

- **82. Feature priorities:** Here's what Uplift OS does today: \[paste screens and features\]. Using what earlier packs found about my desk time, leads and no-shows, rank the 10 features that would save me the most time or money, with effort marked small, medium or large.
- **83. Data model:** Design the core data model for Uplift OS: clients, bookings, walk-ins, deposits, designs, artists, messages, aftercare and reviews. Give each entity its fields and how they connect, ready to turn into SwiftData models.
- **84. Device roles:** What should each device do best in Uplift OS: iPhone at the desk, iPad on the counter, Mac in the back office, Apple Watch for artists, and widgets? Give each its top 3 jobs and what to leave out.

### Create

- **85. Inbox screen:** Design one inbox screen in Uplift OS that holds Instagram DMs, texts and email requests, sorted by my triage rules \[paste #11\]. Describe the layout, rows, filters, swipe actions and saved-reply picker, and give the SwiftUI view structure.
- **86. Walk-in queue:** Design a walk-in queue for iPad: adding a walk-in, the quote, ID and waiver status, estimated wait, and the "you're next" text \[paste #6\]. Give the screens and SwiftUI views.
- **87. Follow-up engine:** Design how Uplift OS schedules follow-ups, reminders and aftercare texts using my sequences \[paste #22, #32 and #40\]. Cover triggers, timing, pausing when a client replies, and a review screen before anything is sent.
- **88. Today dashboard:** Design a Today dashboard for Mac and iPad showing bookings, walk-ins waiting, deposits due, leads to follow up and revenue so far. Pick the 6 numbers that matter and how to show each.
- **89. Watch and widgets:** Design the Apple Watch app and home screen widgets: next client, running-late alerts, queue length and today's revenue. Give the complication and widget sizes and what each shows.
- **90. Build card:** Write a build card for \[one feature from #82\] in Uplift OS: the goal, user story, screens, data, edge cases, acceptance checks and a step-by-step SwiftUI build plan.
- **91. App launcher:** Design the app launcher home so the desk can reach any tool in two taps: groups, order, search and shortcuts, with layouts for iPhone and iPad.

## Pack 11: Strategy and competition

**How to run:** run last and paste the key findings from earlier packs; it turns them into a plan for the next year.

### Solve

- **92. Competitors:** Who are my main competitors among fine line studios in SoHo and Lower Manhattan, and how do they compete on price, style, booking and walk-ins? Separate what you know from what I should check myself, then name where UPLIFT can stand out.
- **93. SWOT:** Using the brief and the findings I paste here \[paste\], write a SWOT for UPLIFT and name the two moves that matter most next year.
- **94. Growth paths:** Compare growth paths for my studio: more artists, longer hours, a second location, more piercing, online flash sales, or offering Uplift OS to other studios. For each, give cost, risk, payoff and what I'd need to believe.
- **95. Seasons:** How does demand for tattoos and piercings in New York change through the year, from holidays to summer tourism to wedding season? Give me a month-by-month plan for staffing, promotions and content.
- **96. Key numbers:** Which 8 numbers should I watch every week to know the studio is healthy, such as lead-to-booking rate, no-show rate, revenue per chair hour and new reviews? Suggest targets for a studio my size and say how sure you are.

### Create

- **97. 90-day plan:** Turn the top findings from every pack \[paste\] into a 90-day plan: the 10 changes to make, in order, with owner, effort and how I'll know each worked.
- **98. Year plan:** Write a one-page 12-month plan for UPLIFT: goals by quarter, the big projects, the numbers to hit and the Uplift OS features to ship each quarter.
- **99. Uplift OS for other studios:** If I offered Uplift OS to other tattoo studios, write a one-page product brief: who it's for, the problem, the top 5 features, pricing ideas and the kinds of studios to talk to first.
- **100. Owner's monthly review:** Write a monthly review template for me as owner: what to look back on, what to decide, what to drop, and a short check on how much of my own time goes to the desk versus running the business.
