# UPLIFT OS

A new studio OS for UPLIFT at 497 Broome. It is a private design handoff and a local build only: one HTML file that runs entirely on demo data.

```
dist/uplift-os.html                               the handoff page: every surface side by side, the diagram, the test results
dist/uplift-os.html?view=app                      the front desk alone, filling the window
dist/uplift-os.html?view=app&surface=booking      the booking page alone (also: website, artist)
```

Open the file in Chrome straight from disk. It makes no network requests: the script, styles, font and test results are all inside it.

## What is in it

| Part | What it is | State |
| --- | --- | --- |
| Front desk | Today, Calendar, Inbox, Review, and System for the owner only | DEMO |
| Brain | Records, rules, decisions, handoffs. Identity, source and time on each. No silent merges. Owner financial layer kept apart | DEMO |
| Motherboard | Connections, devices, capability, intake events with provenance, deduplicated by source ID | DEMO |
| UPLIFT AI | Sourced answers beside the item, missing evidence stated (including what a stale, offline or unknown connection may be holding back), drafts go to Review | DEMO |
| Website | Services, artists, hours, aftercare, BOOK A VISIT. The healed piercing check needs no booking: in place of BOOK its row says so and offers MESSAGE THE STUDIO, which opens a message about it | DEMO |
| Booking page | A visit request and a message to the studio; each arrives at the desk as a booking event, and UPLIFT AI drafts a reply for Review. A request is confirmed in the booking app: UPLIFT OS does not book. The healed piercing check is walk-in in the booking app's own service list, as Brain's decision `dec_healed_checks` says (a unit test keeps the two in step): chosen on the page, it says no booking is needed and offers a message instead, with no times and no request. A message sent from there, or from the website's MESSAGE THE STUDIO beside it, says it is about the healed piercing check, and UPLIFT AI answers it with that decision, as it does a request for one that reaches the desk some other way. For a message about nothing in particular, UPLIFT AI says it does not read what a customer writes and leaves the answer to the studio. Open times leave out the busy times of visits booked in Brain (artist, start, length only), read only | DEMO |
| Prepaid cards on the booking page | The customer's prepaid UPLIFT cards, with demo balances. Activating a card changes the booking page only | DEMO |
| Artist calendar | One artist's day, what arrived for their clients, handoffs, a note back to the desk | DEMO |
| Live website and booking page | Not read, not changed, not connected | BLOCKED |
| Live artist calendar, artist.uplifttattoo.app | Not read, not changed, not connected | BLOCKED |
| Payments | Not built. No card is charged and no balance is real | BLOCKED |
| Outbound: send, charge, reschedule, restart, reconnect | Not built. The seam refuses and counts every attempt | BLOCKED |

The rows from Website down to Payments come from one list, `src/core/studio-surfaces.ts`, which feeds both SYSTEM and the handoff page's Integrations table, so the two always agree.

All four surfaces share one demo studio (`src/sample/world.ts`). A visit requested on the booking page arrives in Today; a check-in at the desk shows on the artist's calendar (on the handoff page the calendar turns to that client's artist and says so); a draft queued on the iPhone is in Review on the desk computer.

Searchable work history behind Today (past arrivals and decided proposals, the To decide / Approved / Returned / Dismissed filters, the Tattoo / Piercing categories) is deferred: this first slice shows today's work only. The handoff page lists it under What comes next.

## Type

The brief asks for Inter Tight. It could not be downloaded where this build was made, so the file embeds Inter Display (SIL Open Font License 1.1) as a declared stand-in, under the family name `Inter Display Embedded`. Every font stack asks for `Inter Tight` first, so a locally installed Inter Tight is used before the stand-in.

`node scripts/fonts.mjs` makes `assets/fonts/`: five WOFF 2.0 faces (400, 500, 600, 700, 800) converted from the installed OTFs by `scripts/lib/woff2.mjs` with nothing but `node:zlib` (Brotli; every table kept byte for byte), `fonts.json`, and the licence (`LICENSE-Inter.txt`). The five faces are about 890 KB, against about 1.2 MB as WOFF 1.0 (`scripts/lib/woff.mjs`, which also reads the OTF tables for the WOFF 2.0 converter); in Chromium each face loads and draws text at exactly the same widths as the WOFF 1.0 face. The build inlines them; the licence text goes into the file with the font. The built page is about 2.0 MB. To use the real Inter Tight later, replace the faces and `fonts.json`.

## Checks

Nothing to install beyond Node 22.18 or later (it runs TypeScript files as they are: the unit tests, and the results check the build shares with the page), TypeScript and Playwright with its Chromium (resolved from the global install when there is no `node_modules`).

```
npm run typecheck     # tsc, no emit
npm run build         # writes dist/uplift-os.html
npm run test:unit     # node --test, the ports and the store
npm run test:e2e      # Playwright: desktop 1440×900, iPhone 390×844 and 844×390
npm run handoff       # all of the above, then rebuilds the file with the results inside
```

The results and the built file each carry a fingerprint of the code: a hash of `src/`, `tests/`, `scripts/`, `assets/` and the three config files (`scripts/lib/source-hash.mjs`). When they differ, the build prints a warning and the handoff page says, before any number, that the results are from an earlier version of the code. Run `npm run handoff` last, after every change, so the file shows results from its own code. The page shows when the checks ran and when the file was built separately, and counts skipped tests.

`node scripts/build.mjs --out <file>` writes a private copy; `--results <file>` embeds another results file, to check how results render without touching `handoff/test-results.json`. Each flag can also be written `--out=<file>`, and each may be given once. A flag without a file name after it, a repeated flag or any other argument is an error, and nothing is built or written.

No results file means no checks have run yet. A results file that is there but cannot be read (half-written, not JSON, or missing a field the page reads) is not taken for that: the build warns and embeds none, and when the file was named with `--results` it stops with an error instead. The build and the page make the same check (`src/handoff/results-shape.ts`); if a results file of another shape is put into the built file by hand, the page says no test results are embedded.

## Layout

```
src/seams/       the ports: brain, motherboard, ai, outbound, booking. Screens only talk to these.
src/sample/      the demo implementations behind each port, and the demo studio that joins them
src/core/        store, review book, selectors, time, the small virtual DOM
src/ui/          the front desk: shell, views, parts, styles, and contract.ts (stable test hooks)
src/surfaces/    website, booking page, artist calendar
src/handoff/     the handoff page, the diagram and the embedded test results
assets/fonts/    the embedded stand-in font, its manifest and its licence (made by scripts/fonts.mjs)
tests/unit/      requirement-tagged unit tests
tests/e2e/       browser tests on the built file
scripts/         the zero-dependency bundler, build, test runner and font converter
```

Replacing a sample with a real adapter means writing a new implementation of one port. Each one should be labeled CONNECTED only after it has been checked against the real service.

PRIVATE DESIGN HANDOFF / LOCAL BUILD ONLY
