# Restaurant OS build spec (the contract every builder follows)

Owner: the marketplace owner, building for very important restaurant clients, for production. Universal: any country. Written 2026-11-19.

Read this whole file before you write a line. When this spec and your instinct disagree, the spec wins. When the spec is silent, follow the reference apps named here, then the design report `reports/Restaurant operations software UI UX survey.md` (sections "The design" and "Eight phases"). If you change a contract named here, say so in your final report.

## 0. Non-negotiables (owner rules, all binding)

### 0.1 Process
- Build it yourself. Write only your owned files (section 13) and your own scratch folder. Never touch another app folder, the craftbot repo or the Agent-App repo. Never commit, push or `git add`.
- No fallback or migration shims: one schema, one code path. No "if the other module is missing" branches in shipped code (stubs live only in your scratch copy).
- No pattern matching on free text (no substring routing, no keyword lists on LLM output). Use enums, schemas, structure.
- Every feature ships with its operations (`/api/ops/...` through the catalog) and the UI calls those same operations. The UI never writes collections directly. Your AI agent can do through operations everything a person can do in the UI, within its rules (section 8).
- Real-time work never waits on your AI agent: kitchen routing, firing, pacing, booking availability, confirmations and reminders, 86 propagation, order intake and payments are plain code.

### 0.2 Look and feel (the owner's words, made rules)
- **No secondary descriptions.** No subtitle or description line under or beside a page title, panel title, dialog title, section heading, tile or list header. No "Here is your…", no "Manage your…", no explanatory sentences. The layout speaks: labels, numbers, icons, grouping, order, empty states. The only small text allowed: field labels, units, status words, counts, a `?` hover hint where a term needs defining, and inline validation messages.
- **Easy on the surface, advanced underneath.** Every screen opens on the common case with sensible defaults. Advanced options live behind a "More options" disclosure in the same form, or in Settings. A new owner must be able to finish Setup and ring up a first order in under ten minutes with no manual.
- **Each person sees their job.** A paired device opens straight into its job (Register, Floor, Kitchen, Host stand, Time clock, Order board, Customer display), full screen, with a PIN switch for the person using it. Owners and managers on a laptop or phone get the sidebar shell with Home.
- **One primary action per screen**, in plain words ("New order", "Seat", "Bump", "Close day").
- No emoji. Icons are lucide-react line icons. Never draw logos or illustrations; charts, the floor plan and other data figures drawn from data are fine. The app title is plain text next to the lucide `UtensilsCrossed` icon.
- Pointer cursor on everything clickable. Hover states never equal their container or their children (dedicated hover token). Real motion for drag and drop (lift, make room, settle); otherwise subtle 150 to 200 ms transitions only (no cascades, loops, pops, count-ups, bounces).
- Long words wrap (`overflow-wrap:anywhere` on free text, `min-w-0` on grid and flex children). Every page works at 390 px wide.
- No placeholders: no "coming soon", no dead buttons, no stub copy. A module that is not finished is not in navigation.
- Copy never names CraftBot: say "your AI agent". No em dashes (U+2014) or en dashes (U+2013) anywhere: code comments, copy, docs. Use commas, colons, parentheses.
- Create forms are real dialogs: a heading, labelled fields, Cancel plus a labelled primary button in the footer. Hints and errors stay inside the dialog.

### 0.3 Data
- Test on an EMPTY database first, then seeded. `SUM/MIN/MAX` in SQL wrapped in `COALESCE(...,0)` and `CAST(... AS INTEGER)` for money.
- Money is integer minor units, never floats in storage; rates are basis points (`rate_bp`, 600 = 6.00%). Days are `YYYY-MM-DD` text, times of day `HH:MM` text, timestamps PocketBase dates (UTC). Every outlet has its own currency, time zone and trading-day cutoff.
- Universal: nothing country-specific is hard-coded. Tax, rounding, tender types, allergen lists, receipt legends, labour rules and channels come from country data (`pb/pb_hooks/data/countries/<cc>.js`) and rule packs. Number, date and currency formats come from the outlet's locale.

### 0.4 People and the agent
- Exactly one AI agent connects. No agent profiles, rosters or avatars. Where work is assigned the choice is a staff member, "You" or "Agent". The agent is shown in black and white with the lucide `Sparkle` icon, never in an accent colour.
- Many people sign in (section 3.3). Sign-ups made on the restaurant's own computer join at once; approval (off by default) only holds sign-ups from a shared link, notifies every admin at once, and the waiting screen names the admins.
- Triggers: one per kind of work, the record named in its params, an instruction under 1,000 characters; fired by a person's click, or by an automatic event behind a Settings switch that is OFF by default; never a dispatcher, never a cron that fires or re-asks; never a second fire for the same record while one is open; Retry after 24 hours unpicked fires once. Conditions that only appear with time (missed clock-out, a slow shift 48 hours out) are found by plain code that writes a record; the trigger fires once, on that record.
- Review requests never gate: every guest gets the public review links whatever their score; low scores also go privately to a manager.

## 1. Identity

| Item | Value |
|---|---|
| Name | Restaurant OS |
| Catalogue id and folder | `restaurant-os` |
| APP (the deliverable) | `C:/Users/zfoong/Desktop/agent/code/git/living-ui-marketplace/restaurant-os` |
| Format | Agent App Framework 0.1.0 on the `blueprint-pocketbase-kit` toolkit (PocketBase 0.39.7, React 19, Vite 7, Tailwind 4). Developed in HR OS's catalog form (section 3.1) and converted by `tools/framework.mjs` (section 14.2). |
| authMode | `none` at the framework level; the app has its own sign-in (section 3.3) |
| PocketBase | `C:/Users/zfoong/AppData/Local/craftos-agent-app/pb/0.39.7/pocketbase.exe` |
| Framework CLI | `agent-app` on PATH (0.2.4). Framework files check: `C:/Users/zfoong/Desktop/agent/code/git/Agent-App/framework/cli/dist/lib/frameworkFiles.js` (`validateFrameworkFiles`). |
| Playwright | `C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright` (read only; import by absolute path) |
| Icon | `lucide:UtensilsCrossed` |

Reference apps (read, never edit), all in `C:/Users/zfoong/Desktop/agent/code/git/living-ui-marketplace/`:
- `hr-os/`: THE KERNEL AND THE LOOK. Catalog generator, dispatcher, members, roles, approval PIN, Inbox, proposals, agent asks, audit, notifications, search, settings, countries, frontend shell, `components/ui.tsx`, `theme.css`, routes contract, Home widgets. Its `reference/BUILD_SPEC.md` is the model for this file.
- `pos/`: the money and tax engine (`pb/pb_hooks/lib_calc.js`, `frontend/src/app/lib/calc.ts`, requirements C-1 to C-12), receipts with gapless numbers and hash chain, shifts with blind close and X/Z, staff PINs with lockout, one-time manager approvals (`lib_auth.js` APPROVABLE), kitchen board, menu import trigger. Read its `reference/requirements.md`.
- `advance-pos/`: open orders kept on the server with `expected_version`; loyalty, gift cards, store credit (`account_moves`), promotions, tips, time clock.
- `inventory/`: stock ledger, purchase orders, reorder with reasons, counts, supplier documents read by the agent.
- `store-os/`: proposals with before/after, stale check, undo, guards (`lib_proposals.js`, `lib_store.js`), per-kind triggers (`tools/gen_triggers.mjs`), automation switches, multi-channel order queue, inbox with drafted replies.
- `crm/`: one timeline per person, relationship strength, merge with aliases.
- `erp/`: bills of materials, responsive tables that become cards below 520 px.
- `kanban-online/`: the sign-up rule (local joins at once; approval only for shared links).
- The research notes `research_notes/Restaurant operations software UI UX survey/` (seven files) hold the vendor details quoted in this spec.

## 2. Scope by phase

Each phase ships whole modules with their operations, triggers and screens. Modules of later phases stay out of navigation until they ship.

| Phase | Modules | Builders (section 13) |
|---|---|---|
| 0 Foundations | kernel: sign-in, outlets, staff, roles, devices and PIN switch, settings, countries and tax data, Inbox, proposals, agent asks, audit, notifications, search, shell, Setup, Settings, Home frame | kernel-backend, kernel-frontend |
| 1 Sell and cook | menu, service (floor), register (checks, payments, receipts, cash, days), kitchen (stations, expo, order board), reports v1 and Home (contract: `reference/notes/phase1-contract.md`) | menu, floor, register (wave 1); kitchen, home-reports (wave 2) |
| 2 Guests and bookings | bookings (book, waitlist, public pages), guests (profiles, consent, loyalty), reach (feedback, reviews, journeys, campaigns), messaging | bookings, guests-reach |
| 3 Cost the plate | stock (ledger, recipes, depletion, purchasing, receiving, invoices, counts, waste, variance, prep), safety (checklists, temperatures, labels, allergens, certificates) | stock, safety |
| 4 Run the team | team (schedule, labour strip, availability, swaps, time clock, timesheets, tips, payroll export) | team |
| 5 Open the channels | channels (own online ordering, QR at the table, delivery intake through adapters, channel strip, 86 everywhere, price books, payouts) | channels |
| 6 Localise and certify | packs (rule packs with test vectors for the wave 1 anchors), fiscal adapter, e-invoice flows, a second UI language with right-to-left | packs |
| 7 Pilot | QA, demo seed, thumbnail, CLI-only agent trials, gate | qa |

### 2.1 Phase 0: kernel (what must exist)
- Setup (first open, no members yet): business name, first outlet (country picked from the country list; currency, time zone, locale, tax mode, tax classes and rates, rounding, tenders and service-charge norm filled from the country data and editable under "More options"), owner account (name, email, password), owner approval PIN (6 digits), recovery code shown once, service style (counter, tables, or both) which decides the first screen the owner sees. Then straight to Home with a working setup checklist (menu, floor, devices, staff) that ends when done.
- Outlets: a business has one or more outlets. Everything operational is per outlet. The shell has an outlet switcher when there are two or more.
- Staff, roles, PINs, devices, pairing, PIN switch, manager approvals at the point of action (section 3.3).
- Settings: Business, Outlets (details, hours, tax, tenders, receipts), Staff and roles, Devices, Your AI agent (autonomy per kind, automatic switches all off, guards), Sign-in and members, Data (export, audit log). Advanced items behind "More options".
- Inbox: approvals waiting, proposals from your AI agent (before/after, approve, reject, undo), agent tasks with Retry, alerts.
- Home frame: renders module widgets (section 11.4); the kernel itself ships the setup checklist, the "Needs you" list and the agent briefing slot.
- Search (Ctrl K) across what modules register.

### 2.2 Phase 1: sell and cook
- **menu**: menus with day and time windows per outlet and channel; categories (ordered); items (name, kitchen name, online description, photo, price per price level: default, takeaway, delivery, online; tax class; kitchen station; default course; prep minutes; allergens from the outlet country's allergen list; dietary tags; PLU and barcode; visible per channel; draft or live); modifier groups (required, min, max, free count) and options (price delta, kitchen label, optional link to an item so set meals route their parts to the right station); time-based price rules (happy hour as a price level window); the 86 board (one tap, return at end of day, in 1 hour, in 4 hours or at a time; plain code puts it back); CSV import and export; menu import from a photo, PDF or sheet through your AI agent (`menu_import`).
- **service**: areas and the floor editor (tables, bar seats, walls, labels, zones as layers: select, move, resize, rotate, restack, lock, duplicate, delete, undo and redo, snap, a Layers list); the live floor (status fill, owner badge, timer, covers, total, course counter "1 / 4"); server sections; table actions (open, move, merge, transfer to a server, print check, mark dirty or clean, block).
- **register**: one screen with three modes (counter, tables, tabs); the check panel and menu grid; Send, Stay, Hold; seats and courses, fire and hold per course, fire by prep time; required modifiers before sending; notes; quantity; void (manager approval once fired, reason code); discounts and comps (presets, limits, approval over limit, reason); split by seat, evenly or by item; transfer and merge; open checks and tabs list; pay screen (tenders from the outlet: cash with quick amounts and change, card by external terminal with a reference, wallets and QR schemes named by the country data, house account later, gift card later), tips (presets from the outlet), service charge (always, or by party size), split tenders; receipts (print 58 or 80 mm, email, QR code to an e-receipt page), reprint marked COPY; refunds with approval; training mode per person; register shifts (float by denomination, cash in and out, blind close, X and Z reports, over or short); trading day close (all registers closed, checks settled) which emits `day.closed`; customer display device subscribed over realtime (never same-browser state); gapless receipt numbers per outlet with a hash chain.
- **kitchen**: stations with routing by category or item; station screen (tickets as columns, order number, table, server, order-type border, age turning amber then red at outlet thresholds, modifiers, allergy chip in high-contrast red with text, per-item done, bump the ticket, recall the last 10, all-day counts with fired and held apart, rush flag); expo screen (all stations, ready marks per station, "Ready" to the server and to the order board); fire by prep time pacing; course release; order board for collection numbers (preparing, ready); printed chits for kitchens that use printers (print view per station, image print fallback for CJK); ticket times stored for reports.
- **reports v1 and Home**: Home dashboard (section 11.4); reports with charts and CSV export: sales (hour, day, category, item, server, channel, tender), exceptions (voids, comps, discounts, refunds with who and why), tax summary, Z history, ticket times by station.

### 2.3 Phases 2 to 6 (built after phase 1 passes; the phase builders get a section 2 addendum)
- **bookings**: shifts with pacing per 15-minute slot, turn times by party size, table availability types (online, in-house, walk-in only), combinations, the timeline grid, list by time, waitlist with suggested quotes and quote accuracy, walk-ins, late and no-show prompts, public booking page and waitlist join, confirmations and reminders (plain code through messaging), deposit policies recorded, availability operations for outside agents and voice vendors.
- **guests**: profiles (visits and spend from closed checks, allergy chips, occasions, staff tags beside read-only auto-tags), consent per channel, merge, export and delete; loyalty (visits, points, tiers, fourth-visit push, birthday, redemption at the register).
- **reach**: post-visit feedback page (public links shown for every score), private low-score alert to the manager on duty, reviews imported by your AI agent with drafted replies (proposed), recovery offers (proposed, capped), journeys (first visit, fourth visit, birthday, lapsed, rebooking, slow-shift fill) and campaigns (audience, consent check, cost preview, budget cap; sending proposed).
- **stock**: ingredients with purchase, count and recipe units and densities; recipes with two yields and stocked sub-recipes; depletion inside the sale close; par and reorder with reasons; suppliers and order guides; purchase orders (draft, sent, partial, received); receiving with discrepancies and credit requests; invoices (agent capture) and price movers; counts (shelf order, several units, blind); waste; transfers; capped actual versus theoretical variance; menu engineering by category; prep lists.
- **safety**: checklists (opening, closing, custom), temperature log locked once saved, labels with use-by dates, HACCP plan draft, certificate register (food handler, halal and others from the country data), allergen matrix from recipes.
- **team**: week schedule grid with a live labour strip against forecast sales, rule warnings from the outlet's labour pack, open shifts and swaps, availability and time off, time clock (PIN on a kiosk device, phone with flagged geofence), timesheets with exceptions, tip pools with the arithmetic shown, payroll and tip export.
- **channels**: own online ordering pages, QR ordering at the table (server owns the check, guests add and pay), the channel strip (pause 20 or 40 minutes or the rest of the day, add minutes to quotes), 86 everywhere, delivery intake through adapters into one order model (webhook receiver plus aggregator adapter interface), price book per channel, payouts and commission.
- **packs**: rule packs with sources, effective dates and test vectors for the wave 1 anchors (US, BR, GB, DE, AE, ZA, IN, JP, MY, AU); a FiscalProvider adapter interface with at least one sandbox provider; e-invoice flows where a pack needs them; a second UI language with right-to-left.

## 3. Architecture (backend)

Copy HR OS's kernel, adapt it, keep its contracts. The phase 0 bootstrap (done by the coordinator) copied `hr-os/` into APP and removed HR's modules; what remains is HR OS's kernel, to be adapted by the kernel builders.

### 3.1 Files and the catalog (HR OS 3.1, unchanged except the lists below)
- `pb/pb_hooks/cat_<module>_<area>.js`: plain arrays of operations, auto-discovered. `pb/pb_hooks/lib_<name>.js`: handlers `fn(ctx, params)`; helpers `require`d inside function bodies.
- `node tools/gen.mjs` writes `pb/pb_hooks/routes.pb.js`, `tools/operations.catalog.json` (format-2 declarations for the converter) and `frontend/src/app/lib/ops.gen.ts`. Never edit those by hand.
- Op names `group.verb`, one dot, `[a-z0-9-]`. Route `METHOD /api/ops/<group>/<verb>`.
- Operation fields as HR OS (`name, method, fn, perm, agent, kind, effect, destructive, desc, params, files`) plus:
  - `device`: `true` when the op may be called from a paired device by the staff member on it (section 3.3). Ops without it need a member session or the agent.
  - `approve`: optional manager approval rule id (section 3.3.5).
- Modules for permission levels (`perm: '<module>:<level>'`, levels `view < edit < full`): `service, register, kitchen, menu, bookings, guests, reach, channels, stock, safety, team, money, reports, admin`.
- Proposal kinds (`kind` for `agent: 'propose'`): `menu, stock, purchasing, team, guests, reach, channels, bookings, packs`.

### 3.2 Kernel libraries (kernel-backend owns; module builders call them, never edit them)
As HR OS 3.2 (`lib_util, lib_money, lib_auth, lib_ops, lib_catalog, lib_bus, lib_audit, lib_settings, lib_proposals, lib_agent, lib_notify, lib_search, lib_files, lib_guide, lib_events, lib_countries, lib_seal`) with these changes:
- `lib_org.js` becomes `lib_outlets.js`: outlets (section 4.1), `outletOf(ctx)`, `today(app, outletId)` (the trading day, honouring the cutoff), `localTime(app, outletId, date)`, `list(ctx)`.
- `lib_staff.js` (new, replaces `lib_people.js`): staff records, roles, PIN set and verify with lockout, `staffOf(ctx)`.
- `lib_devices.js` (new): devices, pairing codes, device tokens, staff sessions (section 3.3).
- `lib_approve.js` (new, from POS `lib_auth.js` APPROVABLE): manager approvals at the point of action (section 3.3.5). HR OS's `lib_approvals.js` (request flows) is removed unless a module needs flows; time off requests in phase 4 use it then.
- `lib_tax.js` (new): tax classes and rates per outlet (section 4.1), seeded from the country data, dated (`effective_from`, `effective_to`), `ratesFor(app, outletId, day, mode)`.
- `lib_countries.js`: auto-discovers `data/countries/<cc>.js`; each file carries HR OS's fields plus the `restaurant` block (section 5).
- `lib_calendar.js` keeps holidays (from country data) for reports and labour; work schedules are removed.
- Removed with HR's modules: `lib_people, lib_org, lib_approvals (until phase 4), lib_expr, lib_engine, lib_packcheck, lib_fx` (fx returns in phase 6 only if multi-currency reporting needs it), `lib_home*`, seal of bank and ID fields.

### 3.3 Sign-in, staff, devices, roles

#### 3.3.1 Members (back office)
`members` auth collection as HR OS (email, password, name, role, status, pin_hash for the 6-digit approval PIN, lockout, recovery code for the owner) plus `staff` (relation, optional) and `outlets` (json list; empty = all). Owners and managers use the back office in a browser on a laptop or phone: the sidebar shell.

#### 3.3.2 Staff
`staff` collection: `name`, `display_name` (short, for tiles and tickets), `role` (relation to roles), `outlets` (json ids; empty = all), `pin_hash` (4 to 6 digits, unique per outlet among active staff), `pin_fails`, `pin_locked_until`, `phone`, `email`, `colour` (one of 12 fixed neutral-safe hues used only for the owner badge on tables), `active`, `member` (relation, optional), `pay` (json: `{type: 'hourly'|'salary', rate_minor, currency}`, read only with `team:full`), `starts`, `notes`. Five wrong PINs lock that person for five minutes (POS C-9).

#### 3.3.3 Devices and the PIN switch
- `devices`: `outlet`, `name`, `kind` (`register`, `handheld`, `kitchen`, `expo`, `host`, `kiosk`, `board`, `display`), `station` (kitchen station id for `kitchen`), `token_hash`, `paired_by`, `paired_at`, `last_seen`, `prefs` (json: theme, text size, layout, receipt width 58 or 80, auto-lock minutes).
- Pairing: in Settings > Devices a manager adds a device (name, kind, station) and gets a 6-character code and a QR link (`#/pair/<code>`, valid 15 minutes). On the device, the first screen offers "Sign in" and "Use as a device"; entering the code stores the device token in localStorage. A member signed in on the device can also pair it directly ("Use this browser as a device").
- On a paired device the screen shows the job's lock view: the staff tiles of that outlet whose role may use this device kind; tap your name, enter your PIN, you are in. `staff_sessions` (device, staff, started, last_active, ended) end on "Switch", on auto-lock (device pref, default 5 minutes idle on registers and handhelds, never on kitchen, board and display devices, which need no person) or on sign-out.
- Kitchen, expo, board and display devices work without a person; actions there are attributed to the device (and to the person when one switched in).
- Requests from a device send `X-RO-Device: <device token>` and, when a person is in, `X-RO-Session: <session token>`. The dispatcher builds `ctx = { app, device, outlet, staff, role, isAgent:false, member:null }`.

#### 3.3.4 Roles
`roles`: `code`, `name`, `levels` (json `{module: 'view'|'edit'|'full'}`), `devices` (json list of device kinds the role may use), `limits` (json: `discount_pct_max`, `comp_minor_max`, `refund` bool, `void_after_fire` bool, `cash` bool, `approve` bool), `lands_on` (route), `system` (bool, seeded roles cannot be deleted). Seeded: owner (everything), manager, host, server, bartender, cashier, cook, expo, as in the report's role table. Members also carry a role (owner, manager, or a custom back-office role).

#### 3.3.5 Manager approvals at the point of action
- An op with `approve: '<rule>'` (rules: `void_fired`, `discount_over`, `comp_over`, `refund`, `cash_move`, `reopen_check`, `no_sale`, `price_override`, `deposit_waive`) checks the acting staff member's role limits. When the action exceeds them, the op answers 409 `{code: 'needs_approval', data: {rule, reasons}}` and changes nothing.
- The UI then shows the approval PIN pad: any staff member on this outlet whose role has `approve: true` enters their PIN and picks a reason code (reason codes per rule are editable in Settings). The UI repeats the call with `approver_pin` and `reason`. The approval is one-time and expires after 30 minutes (POS). The audit row records the actor, the approver and the reason.
- Your AI agent can never approve and never call an op that moves money (section 8).

#### 3.3.6 Sign-up
As kanban-online: a member sign-up from the restaurant's own computer (loopback host, no relay headers; in record hooks the request is `e.requestEvent.request`) joins at once with the lowest back-office role until an owner changes it. Shared-link sign-ups join at once by default; the owner may switch approval on for shared links only; then every admin is notified and the waiting screen names them.

### 3.4 Events (HR OS 3.4 pattern: `events_<module>.js` subscriptions)
Kernel events: `outlet.created`, `staff.changed`, `device.paired`. Module events (each module documents its own in its guide section): `check.opened`, `check.fired {check, lines}`, `check.closed {check, sale}`, `check.voided`, `sale.refunded {sale, refund}`, `item.86 {item, until}`, `item.back`, `register.closed {shift}`, `day.closed {outlet, day}`, `booking.seated {booking, check}`, `booking.finished`, `guest.visited`, `feedback.received {feedback}`, `review.imported`, `stock.low {item, outlet}`, `po.received`, `staff.clocked`, `schedule.published`.

### 3.5 Cross-module contracts (exact; implement in your module, call from others)
```
lib_menu.lineSnapshot(app, outletId, itemId, modifierSelections, {channel, at})
  -> { item, name, kitchen_name, station, course, prep_min, tax_class, unit_minor, mods: [{group, option, name, kitchen_label, delta_minor, item}],
       allergens: [codes], price_level, problems: [{code, message}] }   // problems: unavailable (86), required group missing, over max
lib_menu.isAvailable(app, outletId, itemId, at) -> { ok, until }
lib_checks.create(ctx, { outlet, mode: 'dine_in'|'takeaway'|'delivery'|'counter'|'tab'|'online'|'qr',
                        table, covers, guest, booking, channel, source: 'register'|'booking'|'channel'|'agent'|'qr'|'online',
                        external_ref, name, lines: [{item, qty, mods, seat, course, note}] }) -> check
lib_checks.addLines(ctx, checkId, lines, expectedVersion) -> check
lib_checks.fire(ctx, checkId, {lines?, course?}) -> { check, fired: [lineIds] }
lib_checks.closeWithPayments(ctx, checkId, payments, expectedVersion) -> { check, sale }
lib_calc.price(app, outletId, input) -> totals (section 6)            // pure; same code path as the client calc.ts
lib_kitchen.onFire(app, check, lines)                                // subscriber of check.fired; creates kitchen items
lib_kitchen.readyOf(app, checkId) -> { ready: bool, stations: [{station, done, total}] }
lib_stock.onSale(app, sale)                                          // phase 3: depletion inside the close
lib_guests.onCheckClosed(app, check, sale)                           // phase 2
lib_bookings.onCheckClosed(app, check)                               // phase 2
lib_reports.daySummary(app, outletId, day) -> { net_minor, gross_minor, tax_minor, covers, checks, avg_check_minor, by_hour: [...], by_channel: [...], top_items: [...], voids_minor, comps_minor, discounts_minor, labour_minor? }
lib_messaging.send(app, { outlet, channel: 'sms'|'whatsapp'|'email', to, template, vars, guest, purpose: 'transactional'|'marketing' }) -> message   // phase 2; checks consent for marketing
```

### 3.6 Cron
Only plain-code housekeeping: expire PIN locks and approvals, end idle staff sessions, return 86'd items at their time, mark bookings late or no-show prompts (phase 2), write "slow shift" and "missed clock-out" records (phases 2 and 4). A cron never fires a trigger.

## 4. Data model (kernel collections; modules write their own migrations)

### 4.1 Kernel
- `settings` (one row): `business_name`, `reporting_currency`, `default_locale`, `service_style` (`counter`, `tables`, `both`), `autonomy` (json per proposal kind: `propose`|`auto`), `automation` (json of switches, all false), `guards` (json: `max_price_change_pct` 10, `min_margin_pct`, `po_ceiling_minor` per outlet, `recovery_offer_cap_minor`, `campaign_budget_minor_month`), `signup` (`open`|`approval_shared`), `agent_sees_pay` (false), `setup` (json checklist state), `public_base_url` (the address guests reach for public pages; empty means local network only).
- `outlets`: `name`, `code`, `country`, `region`, `city`, `address`, `phone`, `email`, `currency`, `timezone`, `locale`, `tax_mode` (`inclusive`|`exclusive`), `tax_id_label`, `tax_id`, `service_charge` (json: `{rate_bp, applies: 'never'|'always'|'party', party_min, taxable, label}`), `rounding` (json: `{cash_step_minor, mode}`), `tenders` (json list: `{code, name, kind: 'cash'|'card'|'wallet'|'qr'|'voucher'|'account'|'other', active}`), `tips` (json: `{enabled, presets_pct: [..], basis: 'pre_tax'|'post_tax'}`), `receipt` (json: header lines, footer lines, legends from the country data, show tax breakdown), `kitchen` (json: amber_min, red_min), `trading_cutoff` (`HH:MM`, default `04:00`), `hours` (json week), `public_slug`, `allergen_list` (code list id from country data), `active`.
- `tax_classes`: `code`, `name` (food, drink, alcohol, service, exempt and the country's own).
- `tax_rates`: `outlet`, `class`, `name`, `label` (receipt label), `rate_bp`, `mode` (`all`|`dine_in`|`takeaway`|`delivery`), `stack_order`, `compound` (bool), `inclusive` (null = outlet default), `effective_from`, `effective_to`, `source` (pack code or `manual`).
- `staff`, `roles`, `devices`, `staff_sessions`, `members`, `approvals_used` (one-time approvals: rule, approver, actor, reason, op, expires, used_at).
- Kept from HR OS: `audit`, `proposals`, `notifications`, `agent_questions`, `counters` (gapless sequences per outlet), `holidays`, `holiday_calendars`, `imports`, `files` (as HR OS), agent ask fields.

## 5. Country data (`pb/pb_hooks/data/countries/<cc>.js`)
Keep HR OS's 29 files and fields. Add a `restaurant` block to every file (kernel-backend fills it from the research notes; unknown values are `null` with `verified: false`, and the outlet form shows them empty for the owner to fill; never guess a rate):
```
restaurant: {
  verified: true|false, sources: [{ title, url, retrieved }],
  tax_mode: 'inclusive'|'exclusive',
  tax: [{ class: 'food'|'drink'|'alcohol'|'service'|..., name, label, rate_bp, mode: 'all'|'dine_in'|'takeaway', stack_order, effective_from, effective_to }],
  rounding: { cash_step_minor, mode },
  service_charge: { common: bool, rate_bp, label, taxable, note_code },
  tips: { common: bool, presets_pct: [], basis },
  tenders: [{ code, name, kind }],          // e.g. DuitNow QR, UPI, Pix, PayNow, Twint, iDEAL/Wero
  allergen_list: 'eu14'|'us9'|'ca'|'au'|'jp'|'kr'|'cn'|'none', 
  receipt: { legends: [], tax_id_label },
  fiscal: { required: bool, kind: 'none'|'tse'|'nf525'|'rt'|'verifactu'|'ksef'|'zatca'|'nfce'|'cfdi'|'myinvois'|..., note_code },
  channels: [{ code, name, kind: 'delivery'|'reservations'|'reviews' }],
  languages: ['en', ...], rtl: bool
}
```
Allergen code lists live in `data/allergens.js` (`eu14`, `us9`, `ca`, `au`, `jp`, `kr`, `cn`), each `[{code, name}]`.

## 6. Money and tax engine (register builder; port POS `lib_calc.js` and `calc.ts`, keep them line-for-line twins)
- Inputs: outlet tax config (tax_mode, rates by class and consumption mode, stacking), lines (unit, qty, mods, discounts, tax class), check discounts, service charge rule, tips, rounding, payments.
- Rules (POS C-1 to C-8, extended): integer minor units; tax computed once per rate per check over the summed base (not per line); inclusive or exclusive per outlet; the consumption mode (dine_in, takeaway, delivery) picks the rates; stacked rates in `stack_order`, `compound` taxes on tax-inclusive bases; service charge with its own tax class; discounts allocated across lines by largest remainder; cash rounding on the cash part only (never on card); tips outside tax unless the pack says otherwise; the server re-prices every write and refuses a client total that differs (`total_changed`); idempotent close (a repeated close returns the same sale).
- A parity fuzz test (`tools/calc_parity.mjs`) runs 5,000 random checks through both twins and must report zero differences.

## 7. Receipts and the sales record (register builder)
- `sales` are write-once: number (gapless per outlet, `counters`), check, outlet, day, totals snapshot, lines snapshot, payments, tax breakdown, service charge, tips, rounding, staff, device, `prev_hash` and `hash` (sha256 chain per outlet), `training` (training-mode sales never count and print "TRAINING").
- Refunds are their own records referencing the sale.
- Print layout from the outlet's receipt json and the country legends; reprints say COPY; every receipt carries the e-receipt QR (and, from phase 2, the feedback and public review links).

## 8. Autonomy model (your AI agent)
- **Allow** (writes directly, tagged "Agent", revertible from Activity): briefings, notes and explanations, drafts (menu items marked draft, recipes, purchase orders, schedules, campaigns, review replies, recovery messages, safety checklists), guest tags and notes, tasks for staff, imports into drafts, phone and chat orders as open checks marked "from your AI agent" (never paid, never fired without a person, unless the owner turns on auto-fire for agent orders in Settings).
- **Propose** (Inbox before/after, or automatic within guards when the owner set that kind to automatic): price and description changes on live items (guard: max change %, min margin %), menu publish, 86 and un-86 with a return time, recipe changes that alter cost, new stock items, stock adjustments, sending a purchase order (ceiling), posting a review reply, sending a campaign (consent check, cost preview, budget cap), recovery offers (cap), moving a booking, merging guests, tip-pool rule changes, pack drafts.
- **Deny** (people only, not declared to the agent): payments, refunds, voids, comps, discounts at the till, cash moves, opening and closing registers and days, publishing schedules, approving timesheets and tip payouts, payroll export, fiscal and e-invoice submission, activating packs, members, roles, PINs and devices, autonomy and automation switches, deleting guests, data exports, approving its own proposals.
- The agent reads everything except sealed values and, unless `agent_sees_pay`, staff pay.

## 9. Agent triggers (one per kind of work)
HR OS 9 and Store OS's `tools/gen_triggers.mjs` pattern: each trigger is a job in `lib_agent.js` JOBS with its params (the record id), cooldown and instruction (< 1,000 chars, no dashes), fired through `lib_agent.ask(ctx, record, job, opts)` which stores the ask on the record (`agent_asks`), refuses a second open ask, and offers Retry after 24 hours. Hooks never read `agent_requests` (the validate gate rejects the literal).

| Trigger | Param | Phase | Fired by (switch off by default) |
|---|---|---|---|
| `question_asked` | question_id | 0 | Ask panel |
| `briefing_requested` | day_id | 1 | "Write briefing" on Home; switch: when a trading day closes |
| `exception_review` | exception_id | 1 | "Ask agent" on an exception; switch: when a void, comp, refund or discount passes the threshold |
| `menu_import` | import_id | 1 | uploading a menu file |
| `menu_review` | item_id | 3 | a menu-engineering cell; switch: margin drifts past the threshold after an invoice |
| `recipe_draft` | item_id | 3 | "Cost this dish" |
| `invoice_capture` | document_id | 3 | uploading an invoice |
| `order_draft` | supplier_id | 3 | "Draft order"; switch: a supplier's item first drops below par |
| `order_send` | po_id | 3 | "Send" on an approved order |
| `safety_plan_draft` | outlet_id | 3 | "Draft safety plan" |
| `reviews_sync` | source_id | 2 | "Sync reviews" |
| `review_reply_draft` | review_id | 2 | "Draft reply"; switch: when a review is imported |
| `review_reply_post` | review_id | 2 | approving a reply |
| `guest_recovery` | feedback_id | 2 | "Draft recovery"; switch: a private score at or below the threshold |
| `campaign_draft` | campaign_id | 2 | "Draft with agent"; switch: a slow-shift record is written |
| `catering_lead` | lead_id | 2 | "Ask agent"; switch: a lead form is submitted |
| `schedule_draft` | week_id | 4 | "Draft schedule" |
| `channel_publish` | channel_id | 5 | "Publish to channel" |
| `payout_reconcile` | payout_id | 5 | "Reconcile"; switch: a payout statement is imported |
| `pack_update_check` | pack_code | 6 | "Check for changes" |
| `month_close_review` | period_id | 6 | "Review month close" |

"Draft all" buttons fire once naming several records (the framework caps 30 fires an hour per trigger).

## 10. Documents and printing
- Receipts, kitchen chits, X and Z reports, purchase orders and labels render as print views (`#/print/...`, print CSS, 58 mm, 80 mm or A4) and print through the browser. Inside a frame, offer "Open in a new tab" first.
- CJK and other scripts print as text when the printer driver supports it; the print view offers an image mode (rasterised canvas) for printers that do not.

## 11. Frontend architecture
HR OS 11 (kit preset, hash routes, `routes.tsx` module contract, `lib/api.ts` with `op()`, `useOp()`, `act()`, `lib/live.ts` realtime, `lib/format.ts`, `lib/i18n.ts` with `t()`), with these changes:

### 11.1 Two shells
- **Back office** (a member session): the sidebar shell. Sidebar: app title with the lucide icon, the outlet switcher (when two or more), one strong black primary action ("New order" opens the Register for owners and managers), then the places (only shipped modules): Home, Floor, Register, Kitchen, Bookings, Guests, Menu, Stock, Team, Channels, Reports, Inbox; at the foot your AI agent (status, open asks) and Settings. Folds to a rail.
- **Device** (a paired device): no sidebar. A thin top bar (outlet, device name, the person in, Switch, a clock) and the job's screen full height. Touch sizing: controls 48 px, row height 56 px, text one step larger (the device pref can raise it again).

### 11.2 Routes contract
HR OS's `routes.tsx` contract (routes, nav, homeWidgets, inboxSections, publicRoutes, primary) plus `deviceViews: { kind: Component }` so a module registers the full-screen job for a device kind (register module: `register`, `handheld`; kitchen: `kitchen`, `expo`, `board`; register: `display`; bookings: `host` in phase 2, until then `host` opens the floor; team: `kiosk` in phase 4, until then kiosk devices cannot be paired).

### 11.3 The look: HR OS (copy it faithfully, renamed)
- Copy `hr-os/frontend/src/app/theme.css`, `components/ui.tsx`, `lib/themeColors.ts` and the shell; rename `--hr-*` to `--ro-*` and `.hr-*` classes to `.ro-*`. Same tokens, fonts (Inter Variable, JetBrains Mono for numbers and labels), hairline panels, type scale (10.5 mono labels only, 12, 13, 14, 15, 26), 4 px grid, radius 4 to 8 px, colour only with meaning.
- Meaning colours: blue `--ro-rh` (primary series: sales, dine-in), teal `--ro-lh` (secondary series: takeaway, labour), red `--ro-bad` (late, over target, allergy, error), amber `--ro-warn` (getting late, low), green `--ro-good` (ready, within band). Everything else is ink and grey. Your AI agent is black and white with `Sparkle`.
- Page header: the title (15 px semibold) and the actions on the right. Nothing under or beside the title (0.2).
- Panels: hairline-bordered, an index label like `01 · SALES BY HOUR` in `.ro-label`; nothing under it.
- Table status on the floor: fill shows status (available neutral, reserved outlined, seated solid ink-2, ordered, check printed amber, dirty hatched, blocked striped), always with an icon or a word, plus the server's initials badge in their colour. Kitchen tickets: age neutral, then amber, then red; border shows order type; paced items not fired in grey italic.
- Light and dark follow the host theme; each device may pick its own in its prefs.
- Logical CSS (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`) everywhere so right-to-left works by setting `dir`.

### 11.4 Home (owners and managers; home-reports builder)
Opens on today at the current outlet. What is happening now first, then what needs a person, then how the day is going; all numbers live:
1. The pulse (no number): a live label (the outlet's clock and the shift on now) over a row of figures, each a door to its place: Net sales (today's hours as a sparkline, a delta chip against the same weekday last week at the same time), Covers (or orders; guests in now), Tables (in use of all, a bar of the floor's states), Kitchen (open tickets, the oldest one's age, late ones in red, average time), Still to come (covers booked for the rest of today, the next booking, the waitlist). Each figure only for a person allowed its module.
2. `01 · FLOOR` (tables outlets, the lead panel, slot 'hero'): the live floor at full size, every table in its state's colour (seated blue, ordered teal, bill out amber, reserved dashed blue, dirty hatched, blocked striped), covers, minutes seated, totals, the server's badge, a green bell when food is ready; a tap selects the table with its facts and actions beside the floor (a sheet under 1000 px), a drag moves a party, "Seat walk-in" and "Open the floor" in its header. The kitchen reads the same floor without the actions (floor.live answers kitchen:view). Beside the floor, ON SHIFT: who is on the clock now (Team view: the manager on duty first, the tables each server holds, since when, on break, late, coming up in two hours; without it, who serves tables now); a person lights up their tables.
3. The panels in packed rows (12 columns from 1280 px, 2 on a tablet, 1 on a phone; a row is always full and its panels end on one line): `NEEDS YOU`, `UP NEXT` (the next bookings and the waitlist), `KITCHEN`, then `SALES BY HOUR` beside `BRIEFING`, `OUTLETS` (two or more), `BOOKINGS` (next 7 days), `LABOUR`, then `SAFETY TODAY`, `CHANNEL MIX`, `TOP ITEMS`, `FOOD COST`, `PRICE MOVERS`, `TENDERS`, `FEEDBACK`. A panel with nothing to show is left out (today's mix, items and tenders until the first sale; price movers until a price moves).
Until setup is done the setup checklist leads Home.

### 11.5 Phone
Below 768 px the back-office sidebar becomes a bottom bar (Home, Floor or Register, Inbox, Reports, More). Tables become stacked rows (ERP's container-query pattern). Device screens target tablets first but must work on a 390 px handheld (the check stacks above the menu, as Toast Go).

## 12. Performance
- The system hooks rate-limit `/api/ops/` per address; the kernel seed migration raises it to 1,800 a minute (POS) because registers, handhelds and kitchen screens share the restaurant's network.
- One combined read per screen where possible (`register.state`, `kitchen.board`, `floor.live`), throttled realtime refresh (`useLive` minGap), PocketBase SDK `requestKey: null`.
- `require()` costs about 1.6 ms per call: never inside per-row loops.

## 13. File ownership
| Builder | Owns |
|---|---|
| kernel-backend | `manifest.json` (format-2 source in `tools/manifest.v2.json`), `pb/pb_migrations/1740000000_kernel.js` and `17400000xx` fixes, kernel files of 3.2, `cat_app_*.js`, `cat_outlets_*.js`, `cat_staff_*.js`, `cat_devices_*.js`, `cat_admin_*.js`, `cat_inbox_*.js`, `events_kernel.js`, `guide_kernel.js`, `data/countries/*`, `data/allergens.js`, `tools/gen.mjs`, `tools/gen_triggers.mjs`, `tools/framework.mjs`, `tools/dev/*`, `tools/AGENT_APP.src.md` frame |
| kernel-frontend | `frontend/package.json` (dependencies only), `frontend/src/app/App.tsx`, `routes.tsx`, `theme.css`, `lib/*` (except `ops.gen.ts`), `components/ui.tsx`, `components/shell/*`, `components/device/*`, `pages/setup/*`, `pages/auth/*`, `pages/pair/*`, `pages/settings/*`, `pages/inbox/*`, `pages/home/index.tsx` (frame only), `pages/print/index.tsx` (frame), `i18n/kernel.en.ts`, the stub `pages/<module>/index.tsx` for every other module |
| menu | `17400010xx` to `17400014xx` migrations, `lib_menu*.js`, `cat_menu_*.js`, `events_menu.js`, `guide_menu.js`, `jobs_menu.js`, `search_menu.js`, `frontend/src/app/pages/menu/*`, `components/menu/*`, `i18n/menu.en.ts` |
| floor | `17400015xx` to `17400019xx`, `lib_floor*.js`, `cat_service_*.js`, `events_floor.js`, `guide_floor.js`, pages `service/*`, components `floor/*`, `i18n/service.en.ts` |
| register | `17400020xx` to `17400029xx`, `lib_checks*.js`, `lib_calc.js`, `lib_sales*.js`, `lib_cash*.js`, `lib_days*.js`, `cat_register_*.js`, `cat_money_*.js`, `events_register.js`, `guide_register.js`, `jobs_register.js`, `search_register.js`, `tools/calc_parity.mjs`, pages `register/*`, `money/*`, `print/register/*`, components `register/*`, `lib/calc.ts` (twin), `i18n/register.en.ts` |
| kitchen | `1740003xxx`, `lib_kitchen*.js`, `cat_kitchen_*.js`, `events_kitchen.js`, `guide_kitchen.js`, pages `kitchen/*`, `print/kitchen/*`, components `kitchen/*`, `i18n/kitchen.en.ts` |
| home-reports | `1740004xxx`, `lib_reports*.js`, `cat_reports_*.js`, `guide_reports.js`, pages `home/*` (except the frame), `reports/*`, components `home/*`, `reports/*`, `i18n/home.en.ts`, `i18n/reports.en.ts` |
| later builders | same pattern: bookings `1740005xxx`, guests-reach `1740006xxx`, stock `1740007xxx`, safety `1740008xxx`, team `1740009xxx`, channels `1740010xxx`, packs `1740011xxx` |

Each module builder works in its OWN scratch copy of APP (section 14), then copies only its owned files back into APP and runs `node tools/gen.mjs` there once to confirm the merged catalog still generates (never fix another builder's files; report problems).

## 14. Testing and gates

### 14.1 Scratch
- Root `SCR = C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros`. Your folder: `SCR/<builder>/`. Copy APP into `SCR/<builder>/app/` (exclude `pb/pb_data`, `logs`, `.agent-token`; `frontend/node_modules` may be copied).
- Ports (never 3100 to 3199, never 3213, never 3900+): kernel-backend 3241, kernel-frontend 3242, menu 3243, register 3244, kitchen 3245, home-reports 3246, bookings 3247, guests-reach 3248, stock 3249, safety 3250, team 3251, channels 3252, packs 3253, QA 3254 to 3258, floor 3259.
- `tools/dev/serve.sh <app dir> <port>` (kernel-backend adapts HR OS's: PB path from section 1, superuser upsert BEFORE serve so no installer tab opens, `.agent-token`, `--hooksWatch=false`, waits for `/api/health`), `tools/dev/stop.sh <port>` (kills only the PID listening on that port; never by image name), `tools/dev/reset.sh <app dir>`.
- `tools/dev/api.mjs`: `op(name, params, {as: 'owner'|'agent'|'device:<kind>'|<email>})`; it can pair a scratch device and switch a staff member in by PIN.
- Tests in `SCR/<builder>/tests/*.mjs`; ship a copy into `APP/reference/tests/<builder>/`.

### 14.2 The framework conversion and gate
- `node tools/framework.mjs` (kernel-backend writes it): builds a format-2 shadow of APP in a temp folder named `restaurant-os` (manifest from `tools/manifest.v2.json`, `operations.json` from `tools/operations.catalog.json`, `triggers.json` from `tools/triggers.catalog.json`, the module groups in `reference/areas.json`, the authored `reference/requirements.md` and `tasks.md`; no migrations, so no collection is offered to the agent), runs `node tools/agent-app-migrate/migrate.mjs <shadow> --keep-docs` from the marketplace root, writes `AGENT_APP.md` from its frame `tools/AGENT_APP.src.md` (`tools/manual.mjs` fills the marked spots and refuses a manual whose rules pass an agent's first 12,000 characters), then copies back only the generated framework files: `manifest.json`, `operations.json`, `events.json`, `pb/pb_hooks/a2app_routes.pb.js`, `AGENT_APP.md`, the refreshed generated sections of `reference/requirements.md`, the kit's system files and `.a2app/`. It prints the describe sizes; every level must stay at or under 5,000 characters (split an area in `reference/areas.json` when one grows).
- Gate: the framework files check (`validateFrameworkFiles`) on APP, then install from the catalogue into a scratch `A2APP_HOME` and run `agent-app <id> validate`, `dev`, `validate --no-build`, and the agent smoke test (the coordinator's `SCR/gate.sh`).

### 14.3 Required per module
- An empty-database sweep of every read op as the owner, a server on a paired register, and the agent (no 5xx).
- The module's flows end to end as the right roles; permission refusals (a cook cannot refund, the agent cannot call deny ops, propose ops create proposals, approval-gated ops answer `needs_approval`).
- `npm run build` passes and `tsc` has no errors.
- Playwright screenshots of every page and device view in light and dark at 1440, 1024 (tablet, touch) and 390 wide, with no console errors. Review them yourself against section 0.2: no subtitles, one primary action, nothing overflowing.
- A scan of your files for em and en dashes, emoji and placeholder words (coming soon, TODO in copy, lorem).

## 15. Definition of done per builder
1. Every item of your section 2 list implemented end to end (data, ops, UI, permission, audit, agent rule) or listed as deliberately left out with the reason.
2. Tests pass on an empty database and on seeded data; screenshots reviewed by you.
3. Your owned files copied into APP and `node tools/gen.mjs` succeeds there.
4. A short `APP/reference/notes/<builder>.md`: what you built, op count, decisions, known gaps, contract changes.
5. Final message under 300 words: done or not, op count, tests run and results, gaps, contract changes, problems found in other builders' files.

## 16. As built (final)
Where the code deliberately differs from this spec, as merged on 2026-11-19 (details in `reference/notes/`):
- **Triggers.** `pack_update_check` takes `pack_id` (the record id of the pack version in force), not `pack_code`; every trigger also carries the optional `note` and `outlet` beside its record id. `packs.draft` is a direct write for your AI agent (allow): a draft is never in force until a person activates it with the PIN, so it is not a proposal (section 8 listed pack drafts under propose).
- **Migration order.** Guests and reach (`1740005000`, `1740005010`) come before bookings (`1740006000`), the reverse of the ranges in section 13, because bookings seat their guest on the check and write the guest profile. Later migrations: `1740013000_agent_hidden.js` (sealed fields hidden) and `1740016500_languages.js` (the outlet's language).
- **The agent's data plane.** Every app collection is listed in `x-agent-hidden-collections`, so the framework offers no collection to the agent: it reads and writes through the operations only (raw create, update and delete answer no such entity), and `sealed.pb.js` and `fiscal.pb.js` empty sealed fields from every records answer.
- **Compact agent answers.** A write answer longer than 1,500 characters reaches your AI agent as `{ id, summary, key fields, counts, notes }` unless it asks `--full true`; `menu.grid`, `menu.state`, `bookings.availability`, `schedule.week`, `labour.settings` and `stock.items` answer it in short rows. The guide teaches `app.guide --topic <op>` for params, because the CLI's `--help` shows only the module.
- **Devices.** A host stand needs the bookings module and a time clock (kiosk) the team module (`409 module_missing`); section 11.2's interim fallbacks were not kept.
- **Register.** The counter mode sends a check's unsent lines to the kitchen when it is paid in full (a fixed rule, not a setting). A guest's allergy (`checks.allergy`, or the attached guest's profile) is the red chip on tickets; a dish's own allergens show small and grey only with the kitchen setting "Show dish allergens" (off by default). The average check is net (before tax and tips).
- **Bookings.** A shift may run past midnight up to the trading day cutoff; its night belongs to the same service day.
- **Fiscal.** One TSE client per outlet (not per register); refunds on a valid MyInvois e-invoice make refund notes (type 04), not credit notes; Germany's gate stops the register until a TSE is connected or a person records a certified till used alongside (receipts then say "Not a fiscal receipt").
- **Languages.** English, Arabic and Bahasa Malaysia: the staff language per member or device, else the outlet's; guest pages, texts and printed receipts in the outlet's "Language for guests"; staff screens name allergens in the staff language from `frontend/src/app/i18n/allergens.<lang>.ts`, the same words the server's `data/i18n/<lang>.js` gives guest pages (English keeps each list's own names).
- **Agent polish (2026-11-20, `notes/agent-polish.md`).** The reads that grow with a busy restaurant answer your AI agent a summary first: `timesheets.period` (counts, totals, exceptions by code, approval blockers, a row per person; `--staff`, `--detail`), `variance.report` (the top `--limit` items by absolute variance and the rest summed; `--all`), `schedule.week` (totals by day and role, warned shifts as lines; `--shifts`, `--day`, `--staff`), `checks.get` (a short row per line; `--full`), `proposals.list` (a row per proposal), `stock.items`, `agent.triggers` (each switch once), `exceptions.list` (no empty fields); people read the screens' answers unchanged. Each job declares its recipe's `first` op (jobs_*.js): on a record whose ask was closed another way it answers your AI agent `already_done` with the request id (a write that starts the work changes nothing), because the trigger library gives the app no way to end a platform task. A deliver entry may name its record through another (`via`): `recipes.change` on a dish's live recipe delivers `recipe_draft` with the cost, food cost and margin before and after. Write answers show the ask as it is after the call; `proposals.create` answers your AI agent one short shape. A person's click that asks your AI agent answers `agent_ask` (`asked`, `queued` with `starts_at` and `starts_in_s` when the cooldown holds it, or `already`); the ask view carries `starts_at`. `schedule.ask-draft` without a week asks for next week. `inbox.route` goes to members with the role, else to members whose role can do the op at that rank or above, else the owner, and names the role's people on the staff list without a sign-in.
- **Polish (2026-11-19, `notes/polish.md`).** A platform's channel always has a tender: the one a person picks, else its own "Paid by <channel>" tender (kind `platform`, never offered at the till), so platform-paid orders close and the day closes; cash on delivery comes from the order, not a channel setting. A cashier reads the X report of their own drawer (role limit `drawer_x`; blind close keeps the cash part out); servers seat bookings and may use the host stand (fresh installs). Purchase orders keep who sent them, and the person's "I sent it myself" leads when your AI agent has not called today. The stock ledger writes a sale's moves in one statement (`lib_util.insertRecords`, the app's only write that skips PocketBase's per-record save; the framework's own after-save hooks cost about 2 ms a record) and a payment saves each record once; plain lookup indexes stand beside the partial unique ones (SQLite never uses a partial index for a lookup by value) and `payments (sale)` is indexed. Floors inside a panel (the host stand, the register's tables) fit it. Every JSON param your AI agent is offered gives its shape and an example (`tools/gen.mjs` refuses one without).
