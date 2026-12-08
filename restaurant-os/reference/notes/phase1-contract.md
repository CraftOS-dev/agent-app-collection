# Phase 1 contract (menu, floor, register, kitchen, home-reports)

Binding for the phase 1 builders. Collections are created by the owning builder's migrations in this order (relations need their targets first): menu `17400010xx` to `17400014xx`, floor `17400015xx` to `17400019xx`, register `17400020xx` to `17400029xx`, kitchen `17400030xx`, home-reports `17400040xx`. Kernel collections (`outlets`, `staff`, `devices`, `tax_classes`, `tax_rates`, `counters`, `audit`, `proposals`) exist already (`1740000000_kernel.js`).

Field types: rel = relation (single unless noted), json, text, num (number), bool, date (PocketBase date, UTC), day (`YYYY-MM-DD` text), hhmm (`HH:MM` text), minor (integer minor units, number field with onlyInt). Every collection also has `created`, `updated`. Every record that your AI agent may be asked about carries `agent_asks` (json, kernel convention).

## 1. Menu (menu builder)

| Collection | Fields |
|---|---|
| `stations` | outlet rel, name text, kind (`prep`,`bar`,`expo`), sort num, print bool (send printed chits), active bool |
| `courses` | code text (unique), name text, sort num (seeded: drinks 10, starters 20, mains 30, desserts 40; editable) |
| `menu_categories` | name text, sort num, icon text (a lucide icon name from a fixed list of about 40 food and drink icons), station rel (default routing), course text (default course code), menus json (menu ids; empty = every menu), active bool |
| `menus` | outlet rel, name text, channels json (`dine_in`,`takeaway`,`delivery`,`online`,`qr`), windows json `[{days:[1..7], from:hhmm, to:hhmm}]` (empty = always), sort num, active bool |
| `menu_items` | category rel, name text, kitchen_name text, description text (online), photo file, prices json `{default, takeaway?, delivery?, online?}` minor, tax_class rel, station rel (overrides category), course text (overrides category), prep_min num, allergens json (codes of the outlet's allergen list), diets json, plu text, barcode text, channels json (empty = all), modifier_groups json (ordered group ids), status (`draft`,`live`,`archived`), sort num, outlets json (empty = all), favourite bool, agent_made bool |
| `item_outlets` | item rel, outlet rel, prices json (overrides), hidden bool |
| `modifier_groups` | name text, kitchen_name text, min num, max num (0 = no limit), free num (options free before deltas apply), sort num |
| `modifier_options` | group rel, name text, kitchen_label text, delta_minor minor, item rel (optional: a set-meal part routed as its own kitchen line), sort num, default bool |
| `price_windows` | outlet rel, name text (for example "Happy hour"), days json, from hhmm, to hhmm, kind (`pct`,`amount`), value num (bp or minor), scope json `{categories:[], items:[]}`, active bool |
| `eighty_six` | outlet rel, item rel (or option rel), until date (null = until un-86'd), reason text, by_kind text, by_id text |
| `menu_imports` | outlet rel, file file, kind (`photo`,`pdf`,`sheet`), status (`waiting`,`working`,`done`,`failed`), result json, note text, agent_asks json |

Contracts the menu builder implements (others call them):
```
lib_menu.lineSnapshot(app, outletId, itemId, mods, { channel, mode, at })   // mods = [{ group, option, qty? }]
  -> { item, name, kitchen_name, station, course, prep_min, tax_class, unit_minor, mods: [{ group, option, name, kitchen_label, delta_minor, item }],
       parts: [{ item, name, kitchen_name, station, course }],    // set-meal options with an item: kitchen gets them as their own lines
       allergens, price_level, problems: [{ code: 'unavailable'|'required_missing'|'too_many'|'not_on_channel', message, group? }] }
lib_menu.isAvailable(app, outletId, itemId, at) -> { ok, until }
lib_menu.grid(app, outletId, { channel, mode, at }) -> { categories: [...], items: [...], groups: [...], options: [...], eighty_six: [...] }   // one read for the register
lib_menu.priceLevel(app, outletId, mode, channel, at) -> 'default'|'takeaway'|'delivery'|'online' plus active price windows
```
Menu ops (names fixed for other builders): `menu.grid` (GET, device: true), `items.*`, `categories.*`, `modifiers.*`, `menus.*`, `stations.list` (GET, device: true), `stations.*`, `courses.list`, `eighty-six.list` (GET, device: true), `eighty-six.set` (POST, device: true; agent: propose), `eighty-six.clear` (POST, device: true; agent: propose), `menu-imports.*`.

## 2. Floor (floor builder)

| Collection | Fields |
|---|---|
| `areas` | outlet rel, name text, sort num, width num, height num (canvas units), active bool |
| `floor_items` | area rel, kind (`table`,`bar_seat`,`wall`,`label`,`zone`,`door`), label text, shape (`round`,`square`,`rect`,`booth`), seats num, seats_min num, x num, y num, w num, h num, rotation num, z num, locked bool, hidden bool, combinable bool, availability (`online`,`in_house`,`walk_in`) (used from phase 2), status (`free`,`dirty`,`blocked`) (persisted manual states; seated, ordered, check printed are derived from open checks) |
| `sections` | outlet rel, name text, tables json (floor_item ids), staff rel (current owner, optional), active bool |

Contracts:
```
lib_floor.tableLabel(app, tableId) -> 'T12'
lib_floor.live(app, outletId, areaId?) -> { areas, items: [{ ...floor_item, state: 'free'|'reserved'|'seated'|'ordered'|'printed'|'dirty'|'blocked', check?: { id, covers, staff, opened_at, total_minor, courses_fired, courses_total } }] }
```
Floor ops: `areas.*`, `floor.items` (GET, device: true), `floor.save` (POST layered edits, batch with expected version), `floor.live` (GET, device: true), `tables.status` (POST, device: true: dirty, free, blocked), `sections.*`.
Table actions that touch checks (open, move, merge, transfer) call register's `lib_checks` functions; the floor UI calls the register ops `checks.open`, `checks.move`, `checks.merge`, `checks.transfer`.

## 3. Register (register builder)

| Collection | Fields |
|---|---|
| `checks` | outlet rel, number num (daily order number per outlet), day day, mode (`dine_in`,`takeaway`,`delivery`,`counter`,`tab`,`online`,`qr`), status (`open`,`paid`,`void`,`merged`), table rel floor_items, covers num, name text (tab or customer name), staff rel (owner), channel text, source (`register`,`booking`,`channel`,`agent`,`qr`,`online`), external_ref text, opened_at date, first_sent_at date, printed_at date, closed_at date, version num, totals json (last computed: see section 6 of BUILD_SPEC), discounts json, service_charge json (override), note text, device rel, training bool, agent_draft bool, merged_into rel checks, agent_asks json |
| `check_lines` | check rel, item rel menu_items, name text, kitchen_name text, qty num, unit_minor minor, mods json, parts json, seat num (0 = shared), course text, state (`held`,`fired`,`ready`,`served`,`void`), fired_at date, ready_at date, note text, tax_class rel, station rel, prep_min num, allergens json, discount json, comp bool, void_reason text, voided_by text, approver text, price_level text, sort num, added_by text |
| `payments` | check rel, sale rel (set at close), tender text (code), kind text, amount_minor minor, tip_minor minor, change_minor minor, ref text, status (`ok`,`void`), staff rel, device rel, at date |
| `sales` | outlet rel, number num (gapless per outlet, kernel `counters`), check rel, day day, mode text, totals json, lines json, payments json, tax json, service_minor minor, tips_minor minor, rounding_minor minor, staff rel, device rel, training bool, prev_hash text, hash text, refunded_minor minor, receipt_email text |
| `refunds` | sale rel, number num, lines json, amount_minor minor, tender text, reason text, staff rel, approver text, at date |
| `cash_shifts` | outlet rel, device rel, opened_by rel staff, opened_at date, float json (by denomination), status (`open`,`closed`), counted json, counted_minor minor, expected_minor minor, diff_minor minor, closed_at date, closed_by rel staff, z_number num, blind bool |
| `cash_moves` | shift rel, kind (`in`,`out`,`drop`,`no_sale`), amount_minor minor, reason text, staff rel, approver text, at date |
| `days` | outlet rel, day day, status (`open`,`closed`), closed_at date, closed_by text, summary json, agent_asks json |
| `discount_presets` | name text, kind (`pct`,`amount`,`comp`), value num, scope (`line`,`check`), outlets json, active bool |
| `exceptions` | outlet rel, day day, kind (`void`,`comp`,`discount`,`refund`,`no_sale`,`cash_diff`,`reopen`), check rel, sale rel, amount_minor minor, staff rel, approver text, reason text, note text, agent_asks json |

Contracts (others call them):
```
lib_checks.create(ctx, { outlet, mode, table?, covers?, name?, channel?, source, external_ref?, lines? }) -> check
lib_checks.addLines(ctx, checkId, lines, expectedVersion) -> check        // lines = [{ item, qty, mods, seat?, course?, note? }] priced through lib_menu.lineSnapshot
lib_checks.fire(ctx, checkId, { lines?, course? }) -> { check, fired }   // emits check.fired { check, lines }
lib_checks.linesReady(app, lineIds, at)                                  // kitchen calls it when items are done; sets state ready
lib_checks.linesServed(app, lineIds, at)                                 // kitchen: ready lines served (expo Ready, serve on bump)
lib_checks.linesUnready(app, lineIds)                                    // kitchen: ready or served lines back to fired (recall, untick)
lib_checks.closeWithPayments(ctx, checkId, payments, expectedVersion) -> { check, sale }   // emits check.closed { check, sale }
lib_checks.open(app, outletId) -> [checks]    // open checks with table, staff, totals
lib_calc.price(app, outletId, input) -> totals  // twin of frontend lib/calc.ts
lib_days.current(app, outletId) -> day record
```
Register events beyond BUILD_SPEC 3.4 (added by integration-1, emitted inside the write's transaction; payloads use the check summary of `lib_checks.summary`): `check.moved { check, from_table, from_label, from_mode }`; `check.transferred { check, kind: 'staff', from_staff, from_staff_name }` or `{ check, kind: 'lines', to_check, lines: [ids] }`; `check.merged { check, from: [summaries of the merged checks] }`; `check.split { check, by: 'seat'|'item'|'even', parts, checks: [new check summaries] }`; `check.allergy { check, lines }` (a guest allergy marked on lines already sent). Guest allergies: `check_lines.allergy` json `{ codes, note }`, `checks.allergies` json `{ all, "<seat>": { codes, note } }`, op `checks.allergy` (line, seat or whole check). A paid `counter` or `takeaway` check is sent to the kitchen at payment (unsent lines not held back), `checks.pay` answers `sent: [line ids]`.

Register ops (names fixed): `register.state` (GET, device: true: one read with open checks, menu grid, tenders, discount presets, current shift), `checks.open` (POST, device), `checks.get`, `checks.list`, `checks.add-lines`, `checks.update-line`, `checks.void-line` (approve `void_fired` once fired), `checks.fire`, `checks.hold`, `checks.discount` (approve `discount_over`), `checks.comp` (approve `comp_over`), `checks.split`, `checks.move`, `checks.merge`, `checks.transfer`, `checks.print`, `checks.pay` (closes when fully paid), `checks.void` (approve), `checks.reopen` (approve `reopen_check`), `sales.get`, `sales.list`, `sales.receipt`, `sales.email`, `sales.refund` (approve `refund`), `shifts.open`, `shifts.current`, `shifts.move` (approve `cash_move`), `shifts.x`, `shifts.close`, `days.current`, `days.close`, `exceptions.list`, `discounts.*`. All money ops are `agent: 'deny'`. The agent may `checks.open` with `source: 'agent'` (allow; it lands as `agent_draft` and is never fired or paid by the agent).

## 4. Kitchen (kitchen builder)

| Collection | Fields |
|---|---|
| `kitchen_tickets` | outlet rel, check rel, station rel, number num (the check number), table_label text, mode text, staff_name text, course text, fired_at date, done_at date, status (`open`,`done`), rush bool, recalled_at date |
| `kitchen_items` | ticket rel, line rel check_lines, name text, qty num, mods json, note text, allergens json, seat num, state (`open`,`done`,`void`), done_at date, paced_until date (fire by prep time: shown grey italic until then) |

Subscribes to `check.fired` (creates one ticket per station per fire), to line voids (marks kitchen items void with a strike-through) and to `check.closed` (nothing to change, tickets stay until bumped); since integration-1 also to `check.moved` and `check.transferred` (ticket headers: table, order type, server), `check.merged` (the merged checks' tickets and kitchen order join the check) and `check.allergy` (`kitchen_items.allergy`). Calls `lib_checks.linesReady` when a ticket's items are done, `linesServed` when food leaves the pass, `linesUnready` on a recall or an untick; never writes `check_lines` itself. Only the guest allergy (`kitchen_items.allergy`) is the red chip; a dish's own allergens show small and grey only with `kitchen_settings.show_dish_allergens` (default off); the order board never shows allergies. Ops: `kitchen.board` (GET, device: true: one read per station or expo), `kitchen.done-item`, `kitchen.bump`, `kitchen.recall`, `kitchen.rush`, `kitchen.all-day` (GET), `board.orders` (GET, device: true: the order board), `kitchen.times` (GET: ticket times for reports).

## 5. Home and reports (home-reports builder)
`lib_reports.daySummary(app, outletId, day)` (BUILD_SPEC 3.5) and the report ops `reports.sales`, `reports.exceptions`, `reports.tax`, `reports.z-history`, `reports.kitchen`, `reports.export` plus `home.today` (GET: one read for Home). Reads only; never writes another module's collections.

## 6. UI integration between floor and register (added 2026-11-19)
- The floor builder exports `frontend/src/app/components/floor/FloorLive.tsx`: `export function FloorLive(props: { outlet: string; area?: string; mode: 'pick' | 'manage'; onTable: (t: { table: string; label: string; check?: string }) => void; compact?: boolean })`. It renders the live floor (areas as tabs, status fill, owner badge, timers, covers, totals, course counter) from `floor.live` with realtime refresh. `mode: 'pick'` only reports taps; `mode: 'manage'` also offers the table actions (move, merge, transfer, dirty/clean, block) through the register ops.
- The register's tables mode (back-office `/register` and the `register` and `handheld` device views) embeds `FloorLive` in pick mode to choose a table; until `components/floor/FloorLive.tsx` exists in APP it shows a plain table list from `floor.live`. Tapping a free table opens a new check there (asks for covers); tapping an occupied table opens its check.
- Deep links: `#/register?check=<id>` opens that check; `#/register?table=<id>` opens the table's open check or starts one. The floor page `/service` (back office) navigates there on a table tap; on a device the floor view calls the register view's in-app switch (the register device view keeps its own Floor / Check state, no route change needed).
- The `host` device kind shows the floor builder's host view (live floor in manage mode, seat walk-ins, mark dirty or clean) until bookings ships in phase 2.
