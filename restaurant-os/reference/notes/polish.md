# Polish pass: Restaurant OS

Builder: polish, 2026-11-19. Scratch: `SCR/polish/` (`app` the working copy, `base` APP as it was at the start, `final` a clean copy for the suites, `busy0` the 60-day demo database of the demo builder, `nostat0` the same without SQLite statistics, `quick0` a quick demo), ports 3255 and 3256. Tests: `reference/tests/polish/`. The problems came from seeding the demo restaurant (82,534 calls).

## 1. Platform-paid delivery orders no longer hold the day open

The cause: a delivery channel only closed its platform-paid orders when it named a tender, and connecting picked one only when the outlet had a tender coded like the platform or of kind other, account or voucher (the Connect dialog even fell back to the first tender, card). Malaysia's tenders have none of those kinds, so MakanGo's orders stayed open after delivery and blocked `days.close` (the demo seed worked around it with a hand-made "MakanGo (platform)" tender).

Now every channel of a platform (any provider but the restaurant's own pages and QR) has a tender: the one a person picked, else the channel's own **"Paid by <channel>"** tender, kind `platform`, code `paid_<channel id>`, made on connect (and, for a channel connected before, the first time an order of it settles), kept active and renamed with the channel. A platform-paid order closes with it when handed over or when the platform says collected or delivered, so the day closes. It shows apart in the day's tenders (Cash and day, the Z, reports by tender) and in `payouts.summary` (`platform_paid_minor`, `paid_here_minor` beside `sales_minor`; the payouts chart's tip names both). The register's pay panel never offers a platform tender; Settings, Outlets shows it read only ("Platform"); the Connect dialog and the channel's settings offer "Paid by <channel> (its own tender)" first.

Cash on delivery needs no channel setting: every adapter already reads it from the order (Deliverect `orderIsAlreadyPaid`, GrabFood cash on restaurant delivery, UrbanPiper cash, the webhook's `paid`, `channel-orders.add --paid false`); such an order stays open for the person who takes the money, and the day waits for it.

Files: `lib_channels.js` (`platformTender`, `ownTenderCode`, connect and update), `lib_channels_orders.js` (`settle`), `lib_channels_payouts.js` (summary), `lib_outlets.js` (kind `platform` accepted in outlet tenders), `cat_outlets_core.js`, `cat_channels_payouts.js`; frontend `components/register/PayPanel.tsx`, `components/register/types.ts`, `pages/setup/OutletForm.tsx`, `pages/channels/{ConnectDialog,ChannelPage,PayoutsTab}.tsx`, `components/channels/types.ts`, `i18n/{channels,kernel}.{en,ar,ms}.ts`; `tools/dev/seed_demo.mjs` (the workaround removed).

## 2. Performance

Profiled on the demo builder's 60-day database (20,000 sales, 140,000 stock moves) with a scratch-only profiler that wrapped every library export with self and inclusive timers per request (`SCR/polish/lib_zzprof.js`, never shipped), plus counts of record saves per request. What `checks.pay` spent its 250 ms on, and the fix:

| Cause | Fix |
|---|---|
| The ledger's "moves already written" query read all 140,000 stock moves: SQLite never uses a partial index (`key != ''`) for `key IN (...)` (84 ms) | the query says `AND key != ''` (`lib_stock_ledger.js`) |
| About 2.2 ms after commit for every saved record: the framework's own record hooks (`_a2app.pb.js`, a system file) call `require()` per record; a payment saved about 30 records | fewer saves: stock items saved only when their cost changed (a sale never changes it), the check saved once at the close (not priced, saved, then saved again), new payments saved once with their sale, a counter order's send saves the check with the close; the stock moves of a sale written in one INSERT and the levels by UPDATE (`lib_util.insertRecords`: the ledger is append-only and `post` is its only writer; screens are told through `lib_bus.touch`) |
| `require()` about 1.7 ms a call, even cached: `lib_calc.price` required four libraries per call, `lib_events.emit` one per subscriber, `lib_audit` per write, `lib_notify` and `lib_files` per call | looked up once per runtime |
| The check priced two or three times per payment (once to pay, again to save, again to send) | priced once: payments change only the money state (`lib_checks.remoney`); sending lines changes only the counts (`lib_checks.recount`, also used by the kitchen's ready and recall) |
| `newRecord` looked its collection up every time (0.4 ms) | the cached collection |
| Feedback, visit and booking lookups by check, and the public token lookups, read whole tables (partial indexes again) | plain indexes (`1740017000_lookups.js`) |

`tips.run` (14 s a week in the seed) joined payments to the period's sales by `payments.sale`, which had no index: with SQLite's statistics present (after PocketBase's nightly optimize) the plan was tolerable, without them (a new install, the whole seed) it read every payment for every sale of the period. The new `payments (sale)` index makes the plan right either way, and the tip sums read card and cash in one pass. Results are the same (the totals below match to the minor unit).

Timings on the 60-day database, server time medians (Server-Timing), 20 to 30 runs, a cashier on the front register; round trips add about 15 to 25 ms of the framework's own middleware (PocketBase's `/api/health` takes 16 ms here):

| Operation | Before | After (same database) | After (the new default demo, 60 days) |
|---|---|---|---|
| checks.pay, table (card and tip) | 247 ms (p90 342) | 43 to 49 ms (p90 about 105) | 45 ms (p90 91) |
| checks.pay, counter (sends on pay) | 295 ms (p90 344) | 71 to 77 ms (p90 about 120) | 71 ms (p90 103) |
| checks.open | 70 ms | 40 ms | 43 ms |
| checks.fire | 64 ms | 35 ms | 37 ms |
| tips.preview, a week (no SQLite statistics) | 24.9 s | 81 ms |
| tips.run, a week (no statistics) | 23.0 s | 103 ms |
| tips.preview, 31 days (no statistics) | 103 s | 249 ms |
| every weekly run over the 60 days (9) | 195 s | 0.59 s |
| tips.run, a week (with statistics) | 373 ms | 117 ms | 137 ms |
| every weekly run of the new default demo (8) | | | 834 ms |

In the seed's own round trips (through the clock helper): checks.pay 261 to 74 ms, checks.open 131 to 72, checks.fire 137 to 79, kitchen.ready 114 to 76, channel-orders.done 182 to 51, channel-orders.add 158 to 99, tips.run 13,707 ms to under 120. `reference/tests/polish/timing.mjs` repeats the measurement on any seeded demo database.

Files: `lib_stock_ledger.js`, `lib_util.js` (`newRecord`, `newId`, `insertRecords`), `lib_checks.js` (`recount`, `remoney`, `fire` options `rec`, `recs`, `save`), `lib_checks_money.js` (`payIn`), `lib_sales.js` (`finalize(c, rec, { pays })`), `lib_events.js`, `lib_calc.js` (`price` only; the engine twin is unchanged, parity 5,000/5,000), `lib_audit.js`, `lib_notify.js`, `lib_files.js`, `lib_team_tips.js`, `pb_migrations/1740017000_lookups.js`.

## 3. Purchase orders: a person sends, or your AI agent

Send on an approved order opens a dialog with two choices: **I sent it myself** (how it went: email, WhatsApp, portal or phone, the supplier's own channel first; an optional note) marks it sent at once (`orders.mark-sent`), and **Send with your AI agent** (an optional note for it) asks the agent as before (`orders.send`, `order_send`). When your AI agent has not called the app in the last 24 hours the person's way is listed and picked first, and the agent's tile says "Not connected today"; while the agent is already sending it the agent's tile is off. The order now keeps who sent it (`purchase_orders.sent_by`: the person, or "Your AI agent" when the agent marks it sent; `1740017100_po_sent_by.js`) and the sheet shows when, how and who. The agent's job is unchanged (it marks the order sent; that closes its ask). Errors stay in the dialog. Files: `lib_stock_buy.js`, `pages/stock/Orders.tsx`, `components/stock/types.ts`, `i18n/stock.{en,ar,ms}.ts`.

## 4. orders.draft answers the line keys

`orders.draft` and `orders.update` answer `lines_list: [{ key, stock_item, supplier_item, name, qty_packs, pack }]`, and the dispatcher's short answer for your AI agent keeps it whole: a handler names what the agent needs uncut in `ctx.agentKeep` (`lib_ops.js`), so twelve lines are no longer counted away. The `order_draft` recipe says so. Files: `lib_stock_buy.js`, `lib_ops.js`, `jobs_stock.js`.

## 5. Role defaults

Checked every seeded role against the report's role table and a small restaurant without a host or a cash office:

| Role | Report | Changed |
|---|---|---|
| Owner | everything | nothing |
| Manager | floor, schedule, timesheets, proposals, menu, orders, counts, approvals | nothing |
| Host | bookings, waitlist, seating, notes, walk-ins | nothing |
| Server | tables, ordering, firing, splits, payments, tips | **seats bookings** (`bookings.seat` takes `bookings:edit` or `service:edit`, as walk-ins and the waitlist already did; still cannot make, move or cancel one) and **may use the host stand** (devices `handheld, register, host`, fresh installs) |
| Bartender | tabs, orders, payments | nothing |
| Cashier | counter, takeaway, QR handoffs, payments, the cash drawer | **the X report of their own drawer**: a new role limit `drawer_x` ("Reads the X report of their own drawer", a switch in Settings, Roles; on for the seeded cashier, the owner and managers already see every drawer); `shifts.x` takes `register:edit` with it, for the open shift of the register they are on only (403 for another), and while the outlet closes drawers blind (the default) without the cash part (no cash tenders, cash tips or refunds, no expected cash), so a blind close stays blind; the Drawer offers it (`shifts.current` answers `own_x`, the page `/print/register/x`). A role without it (a server) is refused as before, in the same words |
| Cook | bump, recall, 86, prep, temperatures, waste | nothing (all present) |
| Expo | pass, recall, rush, firing the next course | nothing: "Start now" fires paced dishes; held courses are fired by the floor (the expo screen shows only what was sent), noted as a gap |

The seed roles are in the kernel migration (`1740000000_kernel.js`), so fresh installs get them and existing installs keep their roles (the migration has run there; an owner can switch `drawer_x` on for a cashier in Settings, Roles); the two op permissions apply to everyone. Files: `cat_money_cash.js`, `lib_cash.js` (`xOp`, `blindReport`, `currentOp`), `lib_auth.js` (`drawer_x` in `LIMIT_KEYS`; `refusal` and `accessWords` exported), `cat_bookings_core.js`, `pb_migrations/1740000000_kernel.js`; frontend `pages/settings/Staff.tsx` (the switch), `lib/types.ts`, `i18n/kernel.{en,ar,ms}.ts`, `components/register/Drawer.tsx`, `components/register/types.ts`, `pages/print/register/RegisterPrints.tsx` (`OwnXPrint`), `pages/register/index.tsx`, `pages/bookings/HostStand.tsx`, `components/bookings/BookingSheet.tsx`, `pages/bookings/BookingsPage.tsx`.

## 6. Kitchen ticket heads

The head was one row (number, name, age) where the name got what was left: in a narrow column a few pixels, and `overflow-wrap: anywhere` broke it a letter at a time. Now the head is a size container: the number and the age share the first line (the age wraps under the number on the narrowest tickets, in its small form under 130 px), and the table, guest or channel name ("Deliveroo Kensington Editions DLV-9F2K3QX") sits beside them only when the ticket is 280 px or wider, else on its own full line; it wraps by words (a word breaks only when it is wider than the whole ticket), at most two lines with the whole name on hover. The order type, server, course and station of the second line truncate with their full text on hover; item names wrap by words and step down a size on the narrowest tickets. Checked at 1, 3, 6 and 10 columns at 1024 and 1 and 3 at 390: no name split inside a word unless the word is wider than the ticket, nothing past the card. Files: `components/kitchen/Ticket.tsx`.

## 7. Agent docs: every JSON param has a shape and an example

A scan of every `cat_*.js` param of type string read as JSON (by its description or by `util.list` / `util.obj` in its handler) found 133 (85 distinct descriptions) with a shape but no example, or neither (`labour.save --rules`, `--targets`, `--clock` said only "JSON object"; `booking-settings.save --policies` "JSON of policy keys"; `channels.connect --settings` and `--credentials`; `devices.prefs --prefs`; `availability.save --weekly`; `packs.complete --values`; every id list). Each now names its fields and ends with an example (`e.g. [...]` or `e.g. {...}`), read from the handler. `tools/gen.mjs` now refuses a JSON param your AI agent is offered without an example, so it stays true. Describe sizes unchanged (root 1,956). Files: 36 `cat_*.js`, `tools/gen.mjs`.

## 8. Demo realism

Labour was 3 to 6% of sales: ten people ran 290 checks a day at Malaysian rates converted to other currencies. Now (`tools/dev/seed_demo.mjs`, `reference/notes/demo.md`): a 26-person crew at the first outlet and 10 at the second on weekly patterns, the country's going hourly rate per job in the outlet's currency (`RATES`), the roster made, copied and published every week at both outlets, everyone punching in, out and their rostered break, timesheets approved weekly at both; the volume of a 90-seat restaurant (about 150 checks a day with bookings, 50 at the second); a smaller crew under `--scale` 1. `--quick` = 14 days at scale 0.5 (4 min 54 s, 8,460 calls, none refused). The default (60 days, scale 1, MY) took 43 min 11 s for 56,281 calls (5 refused: a table taken by a booking; measured while the suites ran alongside; 131 min for 82,534 calls before). Measured labour against net sales: default Bangsar 14.0%, Tanjong Pagar 20.1%; quick 18.8% and 25.2% (its smaller crew still covers both services). `reference/tests/polish/labour_check.mjs` checks the bands (Malaysia 12 to 20%, elsewhere 18 to 32%) and that the whole crew punched.

## 9. The floor fits its panel

The host stand's floor (and the register's tables) started at the "legible" scale for a typical table, which on a 1440 screen's 523 px floor column drew the dining room past the panel (T11 to T14 and the bar cut off). `LiveCanvas` takes `fit` (through `FloorView` and `FloorLive`): the area fits its panel when it opens, when the area changes and whenever the panel changes size, until the person zooms or pans by hand (pinch, wheel, the zoom buttons, a drag); Fit (always shown) fits it again and hands it back to fitting. On a phone (a screen under 640 px) a fitted floor whose typical table would be under 30 px starts legible and pans, as before. The host stand and the register's tables pass `fit`; Home's floor widget was already always fitted (compact, no zoom). Checked with the demo floor (24 tables and 6 bar seats) at 1024, 1440 and 1920 and in Arabic (right to left): every table inside; zoomed by hand, the zoom survives a resize; Fit brings everything back. Files: `components/floor/{LiveCanvas,FloorView,FloorLive}.tsx`, `components/register/Homes.tsx`, `pages/bookings/HostStand.tsx`.

## Tests

- `polish/flows.mjs` (fresh database): 37/37 (platform tender, close, day close, tenders and payouts; the close path's records; purchase orders sent by a person and by the agent; line keys for the agent; the X report rule, seating, the host stand tile; JSON param docs)
- `polish/ui.mjs` (a seeded demo, Playwright): 24/24 on a pristine copy of the quick demo (ticket heads at 1, 3, 6, 10 columns at 1024 and 1, 3 at 390; the Send dialog with the agent away and seen; the floor at 1024, 1440, 1920 and in Arabic right to left, with a party armed to seat, a zoom kept through a resize and Fit; the register's tables at 1024 and 1440; no console errors)
- `polish/labour_check.mjs` (a seeded demo): 4/4 on the quick demo (Bangsar 18.8%, Tanjong Pagar 25.2%) and 4/4 on the default demo (Bangsar 14.0%, Tanjong Pagar 20.1%; every one of the 26 and 10 punched)
- `polish/timing.mjs` (a seeded demo): the timings above.
- Every shipped suite on a fresh copy (`SCR/polish/final`, QA's runner `suites_v2.sh`, each test on a fresh database): 67 runs, 2,708 of 2,710 counted checks pass, plus the walk-throughs and timing scripts without counts (kernel-frontend e2e and approval, the timing scripts: register pay 70 ms round trip, fiscal checks.pay 50 ms server, menu.grid 30 ms). The two that fail are `safety/flows.mjs` "after the day: the open run and the unopened checklist are missed" and "administrators are told about missed checklists": they fail the same way on the original APP code (`SCR/polish/basecopy`, run right after) when the suite runs after about 22:00 local, a clock in the test, not this pass (QA ran it between 19:50 and 21:15). `bookings/flows.mjs` counts 220 (223 at QA) because its today flows skip a few checks late at night by design. The first full run also failed `register/sweep` and `register/flows` ("a server may not read an X report": the own-drawer rule became a role limit, `drawer_x`, so a server is refused as before), `bookings/e2e` (the host stand's seat strip overlaid the fitted floor and hid a table: the strip now takes its own room above the floor) and `integration-3/backend` (below); their builders were rerun on a fresh copy (register, bookings, floor, integration-3, safety, kitchen): all pass but the safety pair
- `npm run build` (strict tsc and vite) passes; `tools/i18n_check.mjs` passes (19 catalogs, ar and ms 0 missing); `tools/calc_parity.mjs` 5,000 random checks, zero differences; `node tools/gen.mjs` 646 operations.
- Tests changed because an answer changed on purpose: `integration-3/backend.mjs`: its refusal-wording check called `shifts.x` with an unknown `outlet` param as a server; `shifts.x` is open to register edit now (a role with `drawer_x`), so the params are read before the handler refuses, and the check calls `shifts.list` (still cash rights only), expecting the same words

Screenshots (SCR/polish/shots): `kitchen-heads-{1024,390}-cols{1,3,6,10}.png`, `po-send-person-first-{1024,390}.png`, `po-send-agent-first-{1024,390}.png`, `po-send-filled-1024.png`, `po-sent-1024.png`, `host-{1024,1440,1920,1440-ar}.png`, `register-tables-{1024,1440}.png`.

## Contract changes

- Outlet tenders take kind `platform` (a channel's own tender); `lib_channels.platformTender(app, channel)`.
- `lib_checks.fire(ctx, id, { rec, recs, save })`, `lib_checks.recount`, `lib_checks.remoney`; `lib_sales.finalize(c, rec, { pays })`; `lib_util.insertRecords`, `lib_util.newId`; handlers may set `ctx.agentKeep`.
- `payouts.summary` rows add `platform_paid_minor`, `paid_here_minor`; `purchase_orders.sent_by`; `orders.draft`/`orders.update` `lines_list` rows carry `key, stock_item, supplier_item`.
- Permissions: `shifts.x` adds `register:edit` (own open drawer, with the new role limit `drawer_x`); `bookings.seat` adds `service:edit`. Seeded roles: server devices add `host`, cashier limits add `drawer_x`. `shifts.current` answers `own_x`.
- Migrations `1740017000_lookups.js` (indexes), `1740017100_po_sent_by.js`.

## Known gaps

- The framework's own after-save hooks (`_a2app.pb.js`, a system file) still cost about 2 ms per saved record; a counter payment that sends to the kitchen saves about 16 records (its kitchen tickets and items), so it sits at about 75 ms where a table payment sits at about 45.
- The expo cannot fire a held course (see 5).
- On ten columns at 1024 a ticket is 92 px wide: a name word longer than that still breaks (inside the word), as do long item words.
