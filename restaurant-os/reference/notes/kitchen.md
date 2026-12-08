# Kitchen (phase 1): notes

Builder: kitchen, 2026-11-19. Scratch: `SCR/kitchen/app` (port 3245), verified on `SCR/kitchen/verify` (APP with menu, floor, register and kitchen merged). Tests: `reference/tests/kitchen/`.

## What was built

BUILD_SPEC 2.2 "kitchen" end to end: data, 18 operations, the agent rule (reads only), the two subscriptions, the station screen, the expo, the order board, the Kitchen place, printed chits and a Home panel.

- **Migration** `pb/pb_migrations/1740003000_kitchen.js`: `kitchen_tickets`, `kitchen_items` (unique line and part), `kitchen_orders` (one per check: preparing, ready, collected; rounds), `kitchen_settings` (one per outlet). All rules closed.
- **Libraries**: `lib_kitchen.js` (contract: `onFire`, `onVoided`, `readyOf`, `times`; routing, pacing, line readiness, served, order state), `lib_kitchen_read.js` (the one reads: station board, expo, all-day, recent, ticket, check, overview, times, settings, order board), `lib_kitchen_ops.js` (done item, bump, recall, rush, start now, printed, expo Ready, collected, settings).
- **Catalog** (18 ops): `cat_kitchen_core.js` group `kitchen` (16: `board`, `all-day`, `recent`, `ticket`, `check`, `overview`, `times`, `settings`, `done-item`, `bump`, `recall`, `rush`, `start-now`, `printed`, `ready`, `settings-save`), `cat_kitchen_board.js` group `board` (`orders`, `collect`). 9 reads (agent allow), 9 writes (agent deny); 17 callable from devices (all but `settings-save`, which needs `kitchen:full`). Describe sizes: kitchen 1,575, board 340 characters.
- **Auto-discovered**: `events_kitchen.js` (`check.fired` -> `lib_kitchen.onFire`, `check.voided` -> `lib_kitchen.onVoided`), `guide_kitchen.js`. No search provider (the register's search finds checks by number) and no trigger.
- **Frontend**: `components/kitchen/*` (Flow: the column layout; Ticket; StationScreen; ExpoScreen; OrderBoard; Bar: all-day strip and sheet, recall sheet, page control, bump-bar keys; ScreenDialog; look: order-type border, age chip, allergy chip, chime; printChit; types), `pages/kitchen/*` (index, KitchenPage with Overview, Pass and Settings tabs, device views, Home panel), `pages/print/kitchen/ChitPrint.tsx`, `i18n/kitchen.en.ts`.

## How it works

- **Fire**: one ticket per station per fire. A line goes to its station (inactive or missing: the outlet default); each set-meal part (`parts`) is its own kitchen item at the part's station, with the part item's own allergens. Training checks never reach the kitchen. A line already in the kitchen is never added twice (checked, plus the unique index).
- **Pacing**: a line's `paced_until` is the register's `fire_at`; a part is served with its line (the line's course) and starts when it would finish with the longest dish of that course in this fire (when the register's `pace` setting is on). Paced items show grey italic with "Starts in N min"; the expo (or anyone with kitchen edit) can Start now.
- **Done and ready**: a tap marks an item done (tap again: cooking); a line whose kitchen items are all done or void (one done at least), at every station, goes ready through `lib_checks.linesReady`. Bump marks the ticket's open items done and closes it (seconds fired to bumped stored). Bump is idempotent.
- **Orders**: `kitchen_orders` follows each check. Ready on the order board when every station bumped (default) or when the expo says Ready (setting). Expo Ready bumps what is left, marks the check's ready lines served and puts the number on the board. "Bump marks food served" (setting, off) serves bumped food for counters without an expo. A new fire after ready starts a new round. Collected (or the dwell minutes, default 5) takes a number off the board. The board shows the order types the outlet chose (default counter, takeaway, online).
- **Voids**: a voided sent line strikes its items (VOID). A part of a line's quantity voided arrives as a new void line: the original item loses that quantity and a VOID item with it shows under it.
- **Recall**: the last 10 bumped tickets of a station (the expo: the last 10 ready orders, with Collected). Recall restores the ticket as it was before the bump (items ticked by hand stay ticked).
- **Rush**: from the expo or the back office; rush tickets go first on every screen; a Rush filter on the top bar.
- **All-day**: fired (sent, not done, at this station) and held (lines on open checks not sent, routed to this station, parts included; training and agent drafts left out), apart.
- **Station screen**: tickets as cards in columns, rush first then oldest first, packed top to bottom and left to right; a ticket that fits a column is never split, a taller one continues in the next column under "#N Continued"; more than a screen goes to pages (the last column of a page leaves room for the page control). Card border: eat in blue (dine in, table QR, tab, counter), takeaway and online teal, delivery teal dashed, plus icon and word. Age: neutral (clock), amber (timer), red (alarm clock and LATE) at the outlet minutes. Double-tap the head (350 ms, not relying on dblclick) or Bump. Bump bar: 1 to 0, arrows, Enter, R, Page Up/Down. Top bar: station, open, late, all-day, Rush, Recall, 86 (menu's `EightySixPanel`), this screen's settings.
- **Device views**: `kitchen` chooses its station on first open (every station is a choice) and keeps it, the columns (Fit or 1 to 10) and the chit mode in the device prefs `layout` as compact JSON `{"st","cols","img"}` (the kernel's prefs take a fixed key list; `layout` is a short text). An admin-set `devices.station` is used until the screen chooses. `expo` and `board` need nobody; a person who switches in acts with their role.
- **Printing**: `/print/kitchen/ticket/:id` (80 and 58 mm): order number large, table or name, type, server, time, items in large type with modifiers, notes, boxed allergies, paced start times, VOID. Text mode or image mode (the chit drawn on a canvas at 576 or 384 dots with system fonts, so CJK prints on printers without those fonts). A kitchen screen whose station prints asks `kitchen.printed` for each new ticket (only the first screen to ask prints it) and prints it from a hidden frame (`auto=1`).
- **Back office** `/kitchen`: Overview (open, late, average ticket time and done today; every station with open, late and amber counts, oldest age, items cooking, today's average, screens online; expo and order board), Pass (the station screen or expo, live, with keys), Settings (saved as changed: ready by, serve on bump, dwell, board order types, chime, ticket colours read from the outlet with a link to Settings, Outlets, Kitchen, printed chits per station through the menu's `stations.update`).
- **Home**: a third-size "Kitchen" panel (order 55): per station open tickets, oldest age, today's average.

## Decisions

- One combined read per screen: `kitchen.board` (station, every station, or `view: expo`), `board.orders`, `kitchen.overview`. Medians on a busy service (about 130 tickets): station 13 ms, expo 24 ms, overview 9 ms, board 2 ms.
- Tickets show the check as it is now (table moved, check merged or voided) by joining `checks` at read time.
- Allergy chip: the item's allergen codes (names from the outlet's list) in solid red with a shield icon. Phase 1 has no guest-allergy field; when guests ship, a ticket-level guest allergy can use the same chip.
- Item taps write no audit row; bump, recall, rush, start now, Ready, collected and settings do.
- Settings save as you change them (no Save button), so the page has no second primary action.

## Tests (reference/tests/kitchen; scratch-only ops in testhooks/, never shipped)

- `sweep.mjs` 9/9: every kitchen read and write before setup (anonymous, agent) and on an empty outlet as owner, a kitchen screen with nobody in, expo, board, a server on a register and the agent: no 5xx; empty reads read as empty.
- `flows.mjs` 71/71: two stations two tickets; set-meal parts at their own stations with their own allergens; fire by prep time (22/12/5/3 minute dishes start 0/10/17/19 minutes later) and Start now; item done makes its line ready, undo, bump with seconds, repeated bump; readyOf; set meal ready only after all three stations; void after fire (VOID) and a part of a quantity voided; recall restores the pre-bump state, recalling an open ticket refused; rush first and the rush filter; all-day fired 1 and held 2, a held set meal's part counted at its station; expo Ready serves the lines, board ready, gone after the dwell, collected, ready_by expo, serve on bump; a later course starts round 2; ticket times by station and hour; overview; printed once; the agent reads 6 and is refused 9; a board screen cannot bump; settings not from a screen; a server cannot bump but reads kitchen.check.
- `burst.mjs` 7/7: 60 fires from 6 registers at once (10 fired twice at the same moment from two registers) while two kitchen screens bump: 240 lines fired once, 180 tickets, 360 kitchen items, none twice, every order on the board once (about 6 s for 70 fire calls).
- `e2e.mjs` 13/13 (Playwright): a new screen chooses its station (kept in prefs); a fire appears live; tap done; double-tap bumps; bump bar 2 + Enter, then R; a printing station prints a new chit once; expo Ready moves the number to Ready on the board; no console errors.
- `perf.mjs` 4/4; `shots.mjs`: 122 screenshots (choose station, station empty and busy with 13 tickets, selected, recall, all-day, screen settings, a printing fryer, expo empty and busy, order board empty and busy incl. 1920, Kitchen overview, pass, pass expo, settings, Home, chits 80 mm text and image, 58 mm) in light and dark at 1440, 1024 and 390: no console errors, nothing wider than the window; reviewed against BUILD_SPEC 0.2.
- Run: copy `testhooks/*.js` into a scratch app's `pb/pb_hooks`, `node tools/gen.mjs`, build, then `bash run_all.sh <app> 3245 [shots dir]` (each test on a fresh database). Playwright is imported from `craftbot/living-ui-v2/node_modules` (the BUILD_SPEC path under `craftbot/agent-app` does not exist).

## Contract changes (phase1-contract section 4)

- `kitchen_tickets` added `day, name, note, fire, round, secs, done_by, printed_at`; `kitchen_items` added `part, item, course, prep_min, sort, done_by_bump, voided_at`. New collections `kitchen_orders`, `kitchen_settings`.
- Ops beyond the fixed names: `kitchen.recent`, `kitchen.ticket`, `kitchen.check`, `kitchen.overview`, `kitchen.settings`, `kitchen.settings-save`, `kitchen.start-now`, `kitchen.printed`, `kitchen.ready`, `board.collect`. `kitchen.board` takes `view: expo` and `rush`.
- `lib_kitchen.times(app, outletId, from, to)` answers `{ tickets, avg_secs, median_secs, stations: [{ station, name, tickets, avg_secs, median_secs, p90_secs, max_secs }], by_hour: [{ hour, tickets, avg_secs }] }` for reports (also `kitchen.times`).
- The kitchen marks lines `served` itself (expo Ready, serve on bump: only `ready` lines, saved as records so screens hear it) because the register has no served call; a `lib_checks.linesServed` would be the cleaner owner. It reads the register's `lib_days.settingsOf(app, outlet).pace` to pace set-meal parts.
- Device prefs `layout` on kitchen and expo screens holds the screen's JSON.

## Gaps and notes for others

- Kernel frontend: the order board (and customer display) shows the device top bar with "Switch in" and settings; a customer-facing board would read better without it. The station, columns and chit mode sit in the kitchen's own "This screen" dialog beside the kernel's device settings.
- Register: no events for merge, split or transfer of sent lines; tickets keep the check they were fired on (merged checks resolve to the target at read time). A line cannot go back from ready, so un-ticking an item or recalling a ticket leaves its line ready on the register.
- Thresholds are per outlet (Settings, Outlets, Kitchen); per-station thresholds are not built.
- Silent chit printing needs a browser started for kiosk printing; otherwise each chit opens the print dialog. A printer-only station needs a kitchen screen set to that station.
- The chime plays once the screen has been touched (browser sound rules).
- The framework files (`operations.json`, `AGENT_APP.md`, `a2app_routes.pb.js`) in APP still need `node tools/framework.mjs` (it edits the marketplace `catalogue.json`, so it was run only against a scratch copy of the marketplace, where every level stays under 2,000 characters).

## Changes by integration-1 (2026-11-19)

- The kitchen no longer writes `check_lines`: food served goes through `lib_checks.linesServed` (expo Ready, serve on bump), and a recall or an unticked item puts its lines back to fired through `lib_checks.linesUnready`.
- New subscriptions: `check.moved` (ticket headers: table, order type; a counter order seated at a table leaves the order board), `check.transferred` (server), `check.merged` (the merged checks' tickets and kitchen order join the check: one number on the board, open tickets in its current round), `check.allergy` (an allergy marked after sending reaches the items).
- Guest allergies: `kitchen_items.allergy` (from `check_lines.allergy`) is the red chip "ALLERGY: Peanuts, no sesame oil" on screens and boxed on chits; a dish's own allergens are hidden unless the new setting "Show dish allergens on tickets" (`kitchen_settings.show_dish_allergens`, default off) shows them small and grey. The order board never shows allergies. Migration `1740003100_kitchen_allergy.js`.
- Home's KITCHEN panel is a compact table with column labels (Station, Open, Oldest, Avg time); in a third of a 1024 px row each station's name has its own line.
