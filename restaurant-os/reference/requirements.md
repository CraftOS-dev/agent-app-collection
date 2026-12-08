# Requirements: Restaurant OS

PART A: REQUIREMENTS (SRS). User-approved before build; frozen after; changes via ## Changes.

## Introduction

### Purpose
Restaurant OS is an all-in-one restaurant platform for one business with one or more outlets in any country. Owners and managers use it in the browser in a back office; staff use it on shared devices paired to an outlet (registers, handhelds, kitchen and expo screens, host stands, time clocks, order boards, customer displays) and switch in with a PIN; guests reach its public pages (booking, waitlist, online ordering, QR at the table, feedback, e-receipts, e-invoice requests). Its one job is to run service and the business around it from one record: the menu, the floor, taking and firing orders, the kitchen, payments, cash and the day close, bookings, guests and their consent, feedback, reviews and campaigns, stock and purchasing, food safety, the team's schedule, time and tips, online and delivery channels, country rule packs and fiscal signing. The business's AI agent works on the same data through A2App, through the same operations the screens call: it reads, drafts, answers questions, proposes changes that wait for a person and does the pieces of work people ask it for. It never takes or moves money, approves, changes people, roles, devices or settings, activates rules, or submits anything to a tax office.

### Scope
**Goals**
1. A new owner finishes Setup in one form (business, service style, first outlet filled from its country's data, owner account, six-digit approval PIN), sees the recovery code and the owner's device PIN once, and can ring up and pay a first counter order with no manual.
2. A table check goes from seat to paid without loss across devices: a fire sends one ticket per station with fire by prep time, a bump makes the line ready on the check and the floor, the sale is written once with a gapless number and a hash chain, and the parity test of the two money engines reports zero differences over 5,000 random checks.
3. Every action over a role's limits (void after firing, discount or comp over the limit, refund, cash move, no sale, reopen, price override, deposit waiver) answers `needs_approval` and changes nothing until a manager of the outlet enters their PIN and a reason code; the activity trail names the actor, the approver and the reason.
4. Your AI agent reaches the app only through declared operations (no raw collection access): people-only operations are not offered to it, its proposals wait in the Inbox unless the owner made that kind automatic within the guards, and each of the 21 kinds of work fires once per record, with Retry only after 24 hours unpicked.
5. Country law is data, never code: tax, rounding, tenders, allergens, labour, messaging, food safety and fiscal rules come from the country files and dated, sourced, test-vectored rule packs; a value nobody verified stays empty and is never guessed.

**Core functionalities:** setup from country data · members, roles and the sign-up rule · outlets with dated taxes and a trading day · staff PINs and paired devices with the PIN switch · manager approvals at the point of action · menu with modifiers, price levels, price windows, routing and 86 · floor editor with layers and the live floor · register for counter, tables and tabs with seats, courses, split, move, merge and transfer · payments, tips, service charge, cash rounding, receipts and refunds · cash shifts with blind close, X and Z · trading day close · kitchen stations, expo and order board · Home and reports · bookings, waitlist and public booking pages · guests with consent and loyalty · messaging, feedback, reviews, journeys and campaigns · stock, recipes, purchasing, invoices, counts, waste, variance and menu engineering · food safety checklists, temperatures, labels, HACCP, certificates and the allergen matrix · team schedule with the labour strip, time clock, timesheets, tips and payroll export · own online ordering, QR at the table, delivery intake, 86 everywhere and payouts · rule packs · fiscal signing and e-invoices · Inbox, proposals, asks of the agent, notifications, search and activity

### Approval
Approved by the user: 2026-11-19, when the owner asked to start building Restaurant OS for production for restaurant clients from the design report (`reports/Restaurant operations software UI UX survey.md`) and the build contract (`reference/BUILD_SPEC.md`). Phases 0 to 6 were built under that approval; this document restates the app as built.

## Product Description

### Product Perspective
`authMode: none`: the framework does no sign-in, because the app has its own. Members sign in with email and password on the `members` auth collection and send the token as the Authorization header. Paired devices send `X-RO-Device` (the device token) and, while a person is switched in, `X-RO-Session`. Your AI agent presents the app's `.agent-token` as `X-A2App-Token`, compared in constant time. Every collection is closed to the raw records API: screens, devices, public pages and the agent change data only through the operations (`/api/ops/<group>/<verb>`), and every collection is listed as hidden from the agent's data plane. The app talks to outside services only from backend adapter files, each with the owner's own account: SMS (Twilio), WhatsApp (Meta Cloud API), email (PocketBase's SMTP mailer), delivery platforms (Deliverect, Otter, UrbanPiper, GrabFood, a documented generic webhook), a German cloud TSE (fiskaly SIGN DE) and Malaysian e-invoicing (LHDN MyInvois). It is deliberately not a payment processor: card payments run on the restaurant's own terminal and are recorded with a reference, and online orders are paid at pickup or on delivery. It is not a payroll engine: hours, overtime and tips are exported for payroll.

### User Characteristics
- Owners and managers work in the back office on a laptop or a phone, daily and at the close of each trading day; they decide proposals, approvals and settings.
- Hosts, servers, bartenders, cashiers, cooks and expo staff work on shared tablets and handhelds paired to an outlet, switching in with a 4 to 6 digit PIN many times a shift; touch first, under time pressure.
- Kitchen screens, order boards and customer displays run all service without a person.
- Guests use the public pages on their own phones, mostly at 360 to 390 px, in the outlet's language and formats.
- One AI agent works through the `a2app` CLI or a harness, asked for one piece of work at a time.
- The work follows each outlet's trading day, which turns over at its cutoff (04:00 by default).

### Constraints
- C-1: Money is stored as integers in minor units of the outlet currency (`_minor`), never floats; rates are basis points (`_bp`, 600 = 6.00%) and may carry two decimals (Quebec QST 997.5 = 9.975%). Days are `YYYY-MM-DD` text in the outlet time zone, times of day `HH:MM`, timestamps UTC. Each outlet has its own currency, time zone, locale and trading-day cutoff; figures of outlets with different currencies are never summed.
- C-2: Nothing country-specific is hard-coded. Tax mode and rates, rounding, tenders, service charge and tipping norms, allergen lists, receipt legends, labour rules, messaging rules, food safety limits, certificate kinds and fiscal duties come from `pb/pb_hooks/data/` (countries, allergens, labour, messaging, safety) and rule packs (`pb/pb_hooks/packs/`). A value nobody verified is null with `verified: false`; an outlet cannot be created with an empty tax rate (409 `tax_rates_needed`).
- C-3: Tax rates are dated rows per outlet; changing a rate in force ends the old row the day before and starts a new one.
- C-4: Staff PINs are 4 to 6 digits, unique among the active staff of an outlet, stored as a keyed hash with the app's key file; five wrong PINs (device unlock or manager approval) lock that person for five minutes.
- C-5: The member approval PIN is six digits, bcrypt-hashed in `pin_vault`, and asked before every `confirm` operation (24: members, roles, PIN reset and recovery code, guest erasure, HACCP activation, pack activation, retirement, apply, undo and outlet rules, fiscal connect, settings, disconnect and till alongside, e-invoice submit and cancel). Ten wrong passwords lock a sign-in for 15 minutes; five wrong PINs lock the PIN for 15 minutes.
- C-6: Real-time work never waits on your AI agent: kitchen routing, firing and pacing, booking availability, confirmations and reminders, 86 propagation, order intake, payments and fiscal signing are plain code.
- C-7: Sales and refunds are write-once with gapless numbers per outlet (`counters`) and a SHA-256 chain; a correction is a refund or a reopen (a reversal), never an edit.
- C-8: Proposal kinds are menu, stock, purchasing, team, guests, reach, channels, bookings and packs, each `propose` (default) or `auto` (within guards). Pending proposals expire after 14 days; accepted changes can be undone for 7 days where the operation says how.
- C-9: The agent's work is asked for one record at a time: one trigger per kind of work with the record's id in its params, never a second fire for a record while an ask is open, Retry after 24 hours unpicked, automatic sources only behind Settings switches that are off by default, and no cron that fires or re-asks.
- C-10: No pattern matching on free text: routing, consent and statuses are enums and schemas; an SMS opt-out counts only when the whole reply is one opt-out word of the country list.
- C-11: Review requests never gate: every guest gets the public review links whatever their score; low scores also go privately to a manager.
- C-12: Marketing needs a recorded yes per channel everywhere; transactional messages need none; a revocation always wins over a queued message.
- C-13: Operation rate limits per address and minute: `/api/ops/` 1,800; sign-in 30, sign-up 20, recovery 10, pairing 30, unlock 120; public booking create 12, change and cancel 20, waitlist join 12, booking page reads 120, waitlist status 240, availability 300; public ordering, table pages and the inbound channel hook have their own limits.

### Assumptions
- A-1: Volume per business on one PocketBase instance, as measured by the builders: 50 outlets, 2,000 staff, 500 devices; a menu of about 300 live items; about 130 open kitchen tickets in a rush; 26 tables and 13 open checks on one floor; 51,000 sales (90 days) in the reports; 200 dishes in the allergen matrix; 150 items on the online ordering page.
- A-2: The app runs on one machine; paired devices reach it on the restaurant's network or through the owner's shared address, and the device token in the browser's storage identifies the device. Guests reach public pages only when `settings.public_base_url` is set.
- A-3: Messaging, delivery platforms, the TSE and MyInvois are reached with the owner's own provider accounts and credentials.
- A-4: Card terminals stand alone; the register records a card payment with the terminal's reference.

## Features

### Module: Frame and look (app, search, notifications)
- F-FRM-1: WHEN a member is signed in THE SYSTEM SHALL show the back-office shell: a sidebar with the app title beside the lucide `UtensilsCrossed` icon, the outlet switch (two or more outlets), one black primary action ("New order" opens the Register when the role may sell), the places of the shipped modules the role may see in the fixed order Home, Floor, Register, Kitchen, Bookings, Guests, Menu, Stock, Safety, Team, Channels, Reports, Inbox, and at the foot your AI agent (black and white with the `Sparkle` icon, its state, an ask box and the latest questions) and Settings; the sidebar folds to a rail.
- F-FRM-2: WHEN the window is under 768 px wide THE SYSTEM SHALL show a bottom bar (Home, the Floor or the Register by service style, Inbox, Reports, More) and a drawer; every page works at 390 px and tables become stacked rows.
- F-FRM-3: WHEN a browser is a paired device THE SYSTEM SHALL open straight into the job of its kind, full screen (Register, handheld, Kitchen station, Expo, Order board, Customer display, Host stand, Time clock), under a thin top bar (outlet, device name, the person in, Switch, a clock, this device's settings), with 48 px controls, 56 px rows and text one step larger.
- F-FRM-4: WHEN the device is an order board or a customer display THE SYSTEM SHALL show no bar at all; holding the top right corner for three seconds asks a manager's PIN (with its lockout) and only a role that may approve opens the device settings.
- F-FRM-5: THE SYSTEM SHALL show only shipped modules (`app.shell.modules`) in navigation, Home, the Inbox and the Devices form, and never a "coming soon", a dead button or stub copy; a member without a module's rights never triggers that module's reads.
- F-FRM-6: THE SYSTEM SHALL keep every screen free of secondary descriptions: no subtitle or explanatory line under or beside a page, panel, dialog, section, tile or list title; the only small text is field labels, units, status words, counts, a `?` hover hint and inline validation.
- F-FRM-7: THE SYSTEM SHALL give each screen one primary action in plain words (New order, Seat walk-in, Send, Pay, Bump, Close day, New booking, Publish, Apply), open each screen on the common case with defaults, and keep advanced options behind "More options" in the same form or in Settings.
- F-FRM-8: THE SYSTEM SHALL make every create form a dialog (a heading, labelled fields, Cancel and a labelled primary button, hints and errors inside), use a pointer cursor and a dedicated hover token on everything clickable, real drag motion where things are dragged (lift, make room, settle) and only 150 to 200 ms transitions elsewhere.
- F-FRM-9: THE SYSTEM SHALL use lucide line icons and no emoji, draw no logo or illustration (charts, the floor plan and other figures drawn from data only), call the agent "your AI agent", and show no en or em dash anywhere (date ranges read "12 to 18 Nov").
- F-FRM-10: WHEN an operation or a job changes data THE SYSTEM SHALL publish the changed collection names on the realtime topic `ro`, and every open screen reloads what it reads through operations (throttled on kitchen, floor and report screens).
- F-FRM-11: WHEN a person presses Ctrl K THE SYSTEM SHALL search within their rights across staff, members, outlets, devices, menu items and categories, open checks and sales, tables, bookings, guests, stock items and suppliers, checklists, temperature points, certificates, tip pools, channels and channel orders, and open the chosen record (`search.query`).
- F-FRM-12: THE SYSTEM SHALL keep in-app notifications behind a bell (`notifications.list`, `notifications.read`, `notifications.read-all`).
- F-FRM-13: THE SYSTEM SHALL render receipts, guest checks, kitchen chits, X and Z reports, purchase orders, labels, QR sheets, channel order tickets and safety records as print views on a 58 or 80 mm roll or A4 (labels 50 x 30 mm), offering "Open in a new tab" first inside a frame.
- F-FRM-14: THE SYSTEM SHALL follow the host's light or dark theme (a device may pick its own), lay out with logical CSS so a right-to-left language only sets `dir`, and format numbers, money, days and times in the outlet's locale and time zone; money and decimal fields read "14.90", "14,90" and "1.490" by the locale and refuse what is ambiguous.
- F-FRM-15: THE SYSTEM SHALL ship English, Arabic (right to left) and Bahasa Malaysia: staff screens read in the member's or the device's chosen language, else the outlet's; guest pages, guest texts, the emailed receipt and printed receipts and bills read in the outlet's "Language for guests"; allergen names on staff screens follow the staff language; formats take the outlet's region in the chosen language (Eastern Arabic digits where the country writes them); keypads and PIN pads stay 1 2 3 left to right; a further language is only new catalog files.

### Module: Setup and sign-in (setup, auth, pin, members)
- F-SET-1: WHEN nobody has an account THE SYSTEM SHALL answer `setup.status` needed and offer `setup.countries` (sorted by name, with currency and whether the country data is verified) and `setup.country` (currency, time zones, locales, regional tax rows and the restaurant block).
- F-SET-2: WHEN `setup.complete` is called with the business, the service style (counter, tables or both), the first outlet, the owner and a six-digit PIN THE SYSTEM SHALL create the settings, the outlet with its tax classes and rates, tenders, rounding, tips and service charge from the country data under the given values, the owner member with the PIN, a recovery code and the owner's staff record, and answer the session, the recovery code and a 4-digit device PIN, each shown once; Home then leads with a setup checklist (outlet details, menu, floor, staff, devices) that ends when done.
- F-SET-3: WHEN anyone has an account THE SYSTEM SHALL refuse `setup.complete` (409 `already_set_up`).
- F-SET-4: WHEN a member signs in with the right password THE SYSTEM SHALL answer a token and the member; ten wrong passwords lock the sign-in for 15 minutes.
- F-SET-5: WHEN a person signs up on the restaurant's own computer (loopback host, no relay headers) THE SYSTEM SHALL make an active member in the lowest back-office role and answer a token.
- F-SET-6: WHEN a person signs up through a shared link THE SYSTEM SHALL make an active member unless the owner switched sign-up to approval for shared links; then the member waits, every admin is notified at once, and the waiting answer and screen name the admins.
- F-SET-7: WHEN an admin approves a waiting member THE SYSTEM SHALL let them sign in; `members.invite` answers a 7-day invite code; updating, disabling, enabling, resetting and deleting a member need the approver's PIN; the last owner cannot be removed.
- F-SET-8: WHEN the owner gives the recovery code THE SYSTEM SHALL set a new password (and optionally a new PIN) and issue a new code; the old code stops working.

### Module: Outlets, tax and country data (outlets, tax, countries, holidays, allergens)
- F-OUT-1: WHEN an admin adds an outlet in a country THE SYSTEM SHALL fill currency, time zone, locale, tax mode, tax id label, tenders, rounding, tips, service charge (off until switched on), receipt legends, fiscal regime and allergen list from the country data (regional tax for the chosen region), link the holiday calendar of its country and region, seed its Kitchen and Bar stations, its floor area "Main" and its module settings, and refuse with 409 `tax_rates_needed` while a tax rate is empty.
- F-OUT-2: WHEN an admin saves an outlet's tax rates from a day THE SYSTEM SHALL keep history (end the old row the day before, start a new row) and list the rates in force on a day with the upcoming ones.
- F-OUT-3: THE SYSTEM SHALL compute each outlet's trading day from its time zone and cutoff (a sale at 01:30 belongs to the day before) and answer the rates for a consumption mode (dine in, takeaway, delivery falling back to takeaway) per class in stack order.
- F-OUT-4: THE SYSTEM SHALL list the public holidays of an outlet's country and region and the allergen codes of its list (EU 14, US 9, Canada, Australia, Japan, Korea, China or none).
- F-OUT-5: WHEN a member is limited to some outlets THE SYSTEM SHALL show only those and refuse the others (403).
- F-OUT-6: THE SYSTEM SHALL carry a restaurant block for 30 countries (AE, AU, BR, CA, CN, DE, ES, FR, GB, HK, ID, IE, IN, IT, JP, KE, KR, MX, MY, NG, NL, NZ, PH, SA, SG, TH, TW, US, VN, ZA): tax mode and rates, cash rounding, service charge and tipping norms, local tenders (DuitNow QR, UPI, Pix, PayNow and others), allergen list, receipt legends and tax id label, fiscal regime, channels and languages; eight are fully verified (AE, DE, GB, ID, JP, MY, SA, ZA) and every value nobody verified is null.

### Module: Staff, roles, devices and approvals (staff, roles, devices, approve)
- F-STF-1: WHEN an admin adds a staff member THE SYSTEM SHALL set the given PIN or make one and answer it once as `pin_once`, refusing a PIN another active person of the same outlet uses (409 `pin_taken`); pay (hourly or salary) is read only with full Team rights.
- F-STF-2: THE SYSTEM SHALL seed eight roles (owner, manager, host, server, bartender, cashier, cook, expo) with levels per module (`view`, `edit`, `full` over service, register, kitchen, menu, bookings, guests, reach, channels, stock, safety, team, money, reports, admin), the device kinds each may use, till limits (discount percent, comp amount, refund, void after fire, cash, approve, reopen, no sale, price override, deposit waiver) and the screen each lands on; built-in roles cannot be deleted and the Owner role cannot be changed.
- F-STF-3: WHEN a manager adds a device THE SYSTEM SHALL answer a 6-character pairing code and QR link valid 15 minutes; `devices.pair` trades it once for a device token; a signed-in member can turn the browser into a device directly; a kind whose module is not shipped is refused (409 `module_missing`); removing a device stops its token at once.
- F-STF-4: WHEN a paired device asks for tiles THE SYSTEM SHALL list the active staff of its outlet with a PIN whose role may use its kind; `devices.unlock` with the right PIN (an on-screen OK key sends a 4 or 5 digit PIN) answers a session; five wrong PINs answer 409 `pin_locked` with the time; Switch, the idle auto-lock (5 minutes by default on registers, handhelds, host stands and time clocks; never on kitchen, expo, board and display) and archiving end the session.
- F-STF-5: WHEN an approval-gated operation exceeds the acting person's limits THE SYSTEM SHALL answer 409 `needs_approval` with the rule, the reason codes and the approvers of the outlet and change nothing; repeated with `approver`, `approver_pin` and `reason` it runs once and the activity trail names the approver and the reason; a wrong approver PIN answers 403 `approver_pin_wrong` and counts toward that person's lockout; nobody approves their own action (409 `self_approval`).
- F-STF-6: THE SYSTEM SHALL keep reason codes per approval rule (void after fire, discount over, comp over, refund, cash move, reopen, no sale, price override, deposit waiver), editable as a list.

### Module: Settings (settings)
- F-CFG-1: THE SYSTEM SHALL keep one settings row: business name, reporting currency, locale, service style, autonomy per proposal kind, automatic switches (all off), guards (maximum price change 10% by default, minimum margin, purchase order ceiling per outlet, recovery offer cap, monthly campaign budget), sign-up approval for shared links, whether your AI agent sees staff pay (off) and the public address.
- F-CFG-2: WHEN an admin changes autonomy, a switch or a guard THE SYSTEM SHALL record before and after in the activity trail.
- F-CFG-3: THE SYSTEM SHALL group Settings as Business; Outlets (Details, Tax, Payments, Receipt, Hours, Kitchen, Rules, Fiscal); Staff and roles; Devices (once a module brings a device's job); Your AI agent (state, autonomy per kind, the automatic switches from `agent.triggers`, guards, staff pay visibility); Sign-in and members; Data (activity with "Put back", CSV export per table); Your account (password, approval PIN, owner recovery).

### Module: Inbox, proposals and the agent's asks (inbox, proposals, questions, agent, notifications)
- F-INB-1: THE SYSTEM SHALL list the Inbox in four views: For you (sign-ups waiting, proposals to decide, work not picked up, hand-overs, and the modules' sections: orders from your AI agent, 86 now, no-shows to mark, low scores, safety, stock, time off and shift requests), Your AI agent (work in flight, its proposals, answers), Alerts and Done; each item with its kind, title, time, route and one-tap actions.
- F-INB-2: WHEN your AI agent calls a propose operation THE SYSTEM SHALL first check the call in a rolled-back run, then store a proposal with before and after per field (nothing changes), drop a duplicate, and run it directly only when the owner set that kind to automatic and the operation's guard (where it has one) passes.
- F-INB-3: WHEN a person accepts a proposal THE SYSTEM SHALL run each change as that person after checking it again, skip a change whose value moved since (stale, which blocks Approve on screen), and offer Undo for 7 days where the operation says how; your AI agent cannot accept, dismiss or undo, and may withdraw its own.
- F-INB-4: WHEN a person asks your AI agent a question THE SYSTEM SHALL fire `question_asked` once with the question id; Retry is refused while the ask is open and fires once after 24 hours unpicked; `questions.answer` closes the ask and notifies the person.
- F-INB-5: WHEN your AI agent is refused a people-only operation THE SYSTEM SHALL answer 403 `agent_not_permitted` naming `inbox.route`, which hands the request (quoted, with a link to the record of any module) to the people who can, once while unread.
- F-INB-6: WHEN your AI agent ends an ask it cannot finish (`agent.ask-end` with a reason) THE SYSTEM SHALL close the ask as needing a person and notify the person who asked.

### Module: App frame (app, audit, data, imports)
- F-APP-1: THE SYSTEM SHALL answer `app.shell` in one read: who (member, device and person, or agent), the business and its setup checklist, the outlets and the current one, the shipped modules, Inbox counts, the agent state, the trading day and now.
- F-APP-2: THE SYSTEM SHALL keep an activity trail of every write with the actor kind (member, staff, device, agent, system), the outlet, before and after, and for an approval the approver and the reason; your AI agent's direct changes to operations that say how can be put back from it (`audit.revert`).
- F-APP-3: WHEN an admin exports a table THE SYSTEM SHALL answer a CSV download (`data.export`).
- F-APP-4: THE SYSTEM SHALL answer `app.guide` as text: the agent's rules, the conventions, every area with its op groups (generated from the catalog), the map of every group, the people-only operations by area, one operation in full with every param, guide recipes (`phone_booking`, `phone_order`) and the recipe of each job with its task steps.

### Module: Menu (menu, items, categories, modifiers, menus, price-windows, stations, courses, eighty-six, menu-imports)
- F-MNU-1: THE SYSTEM SHALL keep items with name, kitchen name, online description, photo (shrunk to 900 px), prices per price level (default, takeaway, delivery, online; a missing level uses the default; per-outlet prices for an outlet in another currency), tax class, station, course, prep minutes, allergens from the outlet country's list, diets, PLU and barcode, channels, ordered modifier groups and a status (draft, live, archived).
- F-MNU-2: THE SYSTEM SHALL keep ordered categories (icon, default station and course), modifier groups (min, max, free count; options with price delta, kitchen label, allergens, quantity, and an optional item that makes the option a set-meal part routed to its own station), and courses (seeded drinks, starters, mains, desserts); categories, items, groups and courses reorder by drag.
- F-MNU-3: THE SYSTEM SHALL keep menus per outlet with channels and day and time windows (an outlet without menus sells everything at any time) and price windows (a percent or an amount off for categories or items, at set days and times, for chosen price levels, across midnight; the lowest price wins).
- F-MNU-4: THE SYSTEM SHALL route a line to the item's station at the outlet, else its category's, else the outlet's first active prep station; stations are switched off, never deleted.
- F-MNU-5: WHEN any screen prices a line THE SYSTEM SHALL use one contract (`lib_menu.lineSnapshot`): unit price after the price window and modifiers (free units first), station, course, prep minutes, allergens, set-meal parts, and blocking problems (unavailable, required choice missing, too many, not on this channel).
- F-MNU-6: WHEN a person 86es an item or option from any device or screen THE SYSTEM SHALL take it off sale everywhere at once with a return at the end of the trading day, in 1 hour, in 4 hours, at a time or by hand, and plain code puts it back at its time or at the day close; the 86 board keeps history.
- F-MNU-7: THE SYSTEM SHALL check and import a menu CSV in one code path (the check is the import rolled back; export then import changes nothing) and export it.
- F-MNU-8: WHEN a person uploads a menu photo, PDF or sheet THE SYSTEM SHALL keep the file only if your AI agent could be asked (`menu_import`, once per upload), and the dishes it reads land as drafts on a review page; finishing notifies the uploader.
- F-MNU-9: WHEN an item was ever on sale THE SYSTEM SHALL only archive it, never delete it (sales keep pointing to it).

### Module: Floor (floor, areas, tables, sections)
- F-FLR-1: THE SYSTEM SHALL keep areas with layers (tables in four shapes, booths, bar seats, walls, labels, zones, doors) in centimetres with position, size, rotation, stack order, lock and hidden, labels unique per outlet and natural order (T2 before T10).
- F-FLR-2: THE SYSTEM SHALL offer a floor editor where every layer can be selected (click, shift-click, box), moved, resized from eight handles, rotated (15 degree steps), aligned, spaced, duplicated, deleted, nudged, restacked in a Layers list, hidden, locked and renamed, with snap (10 cm, Alt for free), undo and redo, and saving as you go in batches with the area's expected version (a stale batch reloads; a table with an open check cannot be deleted).
- F-FLR-3: THE SYSTEM SHALL show the live floor: each table's state (free, reserved within 60 minutes of a booking, seated, ordered, check printed, dirty, blocked) as a fill with an icon or word, the server's initials in their colour, minutes, covers, total, the course counter and a ready bell; one read (`floor.live`).
- F-FLR-4: WHEN a host or server seats a walk-in THE SYSTEM SHALL suggest the best free table (fewest empty seats, walk-in tables first, then in-house, then online, then the least busy section), open the check and give it to the section's server.
- F-FLR-5: THE SYSTEM SHALL offer table actions through the register's operations (open, move by drag, merge or share, transfer to a server, print check, mark dirty or clean, block with a reason, print the table's QR while the outlet takes QR orders); a paid table turns dirty when the outlet's switch is on (default).
- F-FLR-6: THE SYSTEM SHALL keep server sections (tables and their current server, editable by a manager on a device).

### Module: Register (register, checks, discounts)
- F-REG-1: THE SYSTEM SHALL offer one register screen with three modes: counter (eat in or takeaway checks made by the first tapped item), tables (the live floor in pick mode) and tabs (named checks); a menu grid with item tiles, modifiers with required choices before sending, notes, quantity, seats (0 is shared) and courses.
- F-REG-2: WHEN a person presses Send or Stay THE SYSTEM SHALL fire every unsent line not held back (Fire on a course fires that course; Hold keeps chosen lines back) with fire by prep time inside each course (on by default), and emit `check.fired`.
- F-REG-3: WHEN a counter or takeaway check is paid in full THE SYSTEM SHALL send its unsent lines (not those held back) to the kitchen inside the payment, before the sale is written; tables and tabs are never sent at payment.
- F-REG-4: THE SYSTEM SHALL void lines and checks (once fired, a manager approves with a reason when the role may not), apply discounts and comps from presets or by hand (a manager approves over the role's limit), split by seat, evenly or by item, move, merge and transfer checks and lines, and print a guest check; every write carries the check's expected version and a stale one is refused.
- F-REG-5: THE SYSTEM SHALL mark guest allergies on a line, a seat (its lines now and later) or the whole check from the outlet's allergen list plus a note, shown in red on the check and sent with the line to the kitchen (also after sending); a guest's profile allergies arrive with the guest; "Save to <guest>" writes them back (people only).
- F-REG-6: WHEN a person pays THE SYSTEM SHALL offer the outlet's tenders (cash with quick amounts and change, card by external terminal with a reference, local wallets and QR schemes), tips from the outlet's presets, the service charge (always, or by party size, eat in only; waiving it needs a price override approval), split tenders, cash rounding on the cash part only, and loyalty rewards when the check has a guest.
- F-REG-7: WHEN the payments cover the check THE SYSTEM SHALL write the sale once (idempotent close by key; a repeated close returns the same sale), with a gapless receipt number per outlet (`<outlet code>-000001`; training sales in their own `TR-` series that never count), the totals, lines, payments and tax snapshot and the hash chain, and emit `check.closed`.
- F-REG-8: THE SYSTEM SHALL print receipts (58 or 80 mm, A4) from the outlet's receipt settings and the country legends, with the e-receipt QR, the feedback link and the outlet's public review links on every receipt, loyalty points when earned or used, and the fiscal block where signed; a reprint says COPY; email receipts show only when SMTP is set.
- F-REG-9: THE SYSTEM SHALL refund by lines with exact shares or everything left (a manager approves when the role may not refund; its own gapless numbers and chain; "back to stock" per line), and reopen a paid check (a manager approves when the role may not; the sale is reversed by a reopen refund and a new sale is written at the next close) until its trading day is closed.
- F-REG-10: THE SYSTEM SHALL keep a customer display device that follows one register over realtime (never browser state) and shows the check and totals without allergies.
- F-REG-11: THE SYSTEM SHALL keep per-outlet register settings (exception threshold, auto-fire for your AI agent's orders (off), fire by prep time, blind close, after payment ask, print or none) and discount presets (seeded: 10% off, Staff meal 50%, Item 20% off).
- F-REG-12: THE SYSTEM SHALL price every check with one engine and its twin (`lib_calc.js`, `calc.ts`): integer minor units, discounts allocated by largest remainder, tax computed once per rate per check over the summed base (inclusive or exclusive per outlet, stacked and compound rates, rates by consumption mode), rounded half up and shared back to lines, service charge with its own tax class, tips outside tax; the server re-prices every write and refuses a client total that differs (`total_changed`).
- F-REG-13: WHEN a staff member is in training mode THE SYSTEM SHALL keep their checks out of the kitchen, the reports, stock and fiscal signing and print "TRAINING".

### Module: Cash, sales and the day (sales, shifts, days, exceptions)
- F-MON-1: THE SYSTEM SHALL open a cash shift per register device (or per member in the back office) with a float by denomination (25 currencies; one amount for others), record cash in, out and drops and a no sale (each approved by a manager when the role may not), an X report, and a blind close (expected hidden from the counter) with counted, difference and a gapless Z number per outlet.
- F-MON-2: WHEN a person closes the trading day THE SYSTEM SHALL refuse while checks of that day or before (including training) or shifts are open (409 `day_blocked` naming them), then close it, emit `day.closed`, cache the day's report facts, return 86'd items, and put later checks and sales on the next trading day.
- F-MON-3: THE SYSTEM SHALL record exceptions (void, comp, discount, refund, no sale, cash difference, reopen; and from Team: missed clock-out, overtime risk) with who, the approver and the reason, marking those over the outlet threshold.
- F-MON-4: THE SYSTEM SHALL list sales with receipts, refunds and reprints, verify the gapless numbers and the chain (`sales.verify`), and serve the guest's e-receipt by an unguessable token in the outlet's locale.
- F-MON-5: THE SYSTEM SHALL show Cash and day (`#/money`): Today, Shifts, Receipts, Exceptions, Z history, Close day (the primary), Register settings, and where the outlet's rules ask, E-invoices and Month close.

### Module: Kitchen (kitchen, board)
- F-KIT-1: WHEN a check fires THE SYSTEM SHALL make one ticket per station per fire, each line at its station and each set-meal part at its own station with its own allergens, never the same line twice, never a training line or a line without a menu item.
- F-KIT-2: THE SYSTEM SHALL show a station screen: tickets as cards in columns (rush first, then oldest), order number, table or name, server, an order-type border with icon and word, age neutral then amber then red at the outlet minutes (8 and 15 by default), modifiers, notes, the guest allergy as a red "ALLERGY" chip with text, paced items in grey italic with their start time, all-day counts with fired and held apart, Recall of the last 10, Rush, 86, Safety and Stock buttons, and a bump bar (keys 1 to 0, arrows, Enter, R, Page Up and Down).
- F-KIT-3: WHEN a cook taps an item or bumps a ticket THE SYSTEM SHALL mark items done (tap again to undo), make a line ready when it is done at every station (`lib_checks.linesReady`), store seconds from fire to bump, emit `kitchen.ready` once per newly ready line and `order.ready` once per order; a bump is idempotent and a recall restores the ticket as it was.
- F-KIT-4: THE SYSTEM SHALL show the expo (every station's state per order, Ready marks the order served and puts its number on the board, Start now on a paced item) and the order board (numbers preparing and ready for the outlet's chosen order types, off after Collected or the dwell minutes, 5 by default, never showing allergies).
- F-KIT-5: WHEN a sent line is voided, moved, transferred, merged or marked with an allergy THE SYSTEM SHALL update its kitchen items (VOID strike-through, ticket headers, one order number, the red chip).
- F-KIT-6: THE SYSTEM SHALL print chits per station (80 or 58 mm, text or image mode for printers without CJK fonts; each new ticket printed once by the first screen that asks).
- F-KIT-7: THE SYSTEM SHALL show the Kitchen place (Overview of every station, Pass, Settings saved as changed: ready by stations or expo, serve on bump, dwell, board order types, chime, dish allergens on tickets (off)).

### Module: Home and reports (home, reports)
- F-REP-1: THE SYSTEM SHALL open Home on today at the current outlet, what is happening now first: the pulse (a live label with the outlet's clock and the shift on now over a row of figures, each opening its place: net sales with today's hours and a change chip against the same weekday last week up to the same local time, covers or orders with the guests in now, tables in use with a bar of the floor's states, the kitchen's open tickets with the oldest age and the late ones, and the covers still to come with the next booking and the waitlist; each figure only for a person allowed its module), then the live floor at full size as the lead panel (tables in their states' colours; a tap selects a table with its facts and actions beside the floor; Seat walk-in; the kitchen reads it without actions), then NEEDS YOU, UP NEXT, KITCHEN, SALES BY HOUR beside BRIEFING, OUTLETS (two or more, sortable), and the modules' panels (Incoming orders, My shifts, Bookings, Labour, Safety today, Channel mix, Top items, Food cost, Price movers, Tenders, Feedback) in rows that are always full, each shown only when it has something to show and numbered in reading order.
- F-REP-2: THE SYSTEM SHALL offer Reports with tabs Sales, Exceptions, Tax, Z history, Kitchen and Labour: period presets or any range in trading days, compare (a week before, the month before, else the same length before), outlet picker, a chart above the table, drill-down by click or keyboard, and CSV export (people only).
- F-REP-3: THE SYSTEM SHALL define the figures once: net = before tax and tips, after discounts and comps, with the service charge, less refunds before tax; gross = with tax before refunds; training sales never count; a sale reversed by a reopen counts once, at its new close; hours are local wall hours in trading order across daylight saving.
- F-REP-4: WHEN a trading day closes THE SYSTEM SHALL derive its facts once into a cache that never changes the figures (open days are derived live by the same SQL).
- F-REP-5: THE SYSTEM SHALL answer `reports.day` (a day in short, the agent's read for a briefing) and `lib_reports.daySummary` for other modules.

### Module: Bookings and waitlist (bookings, waitlist, booking-shifts, booking-settings, book, wait)
- F-BKG-1: THE SYSTEM SHALL keep booking shifts per outlet (days, first and last seating, 15-minute slots, pacing in covers per slot, turn times by party size, maximum party, online on or off), shifts past midnight up to the trading cutoff, blocks (whole outlet or tables, private events) and per-table availability (online, in-house, walk-in only) with combinable tables.
- F-BKG-2: THE SYSTEM SHALL answer availability slot by slot from shifts, pacing, turn times, blocks, combinations of two or three nearby combinable tables and occupancy; online and your AI agent never go over pacing or the shift's online maximum; people may, and the slot shows over its cap.
- F-BKG-3: WHEN a booking is made or moved THE SYSTEM SHALL check it in one transaction (refusing `table_taken`, `too_small`, `not_available` with the nearest four times), keep the occasion and allergies (copied onto the guest profile only when the guest agreed), and record the guest's marketing tick as consent per channel with its source and proof.
- F-BKG-4: THE SYSTEM SHALL show the Bookings place (Timeline with drag to another table or time, List, Waitlist, Settings saved as you go) and the Host stand device (counts, New booking, Walk-in as the primary, late, no-show and offer prompts, the timeline, the live floor and Arriving with one-tap Seat).
- F-BKG-5: WHEN a party is seated THE SYSTEM SHALL open the check on its tables with the guest and the booking's allergies, give it to the section's server, and finish the booking when the check closes (turn time from seated to finished; stays over 4 hours left out of the stats).
- F-BKG-6: THE SYSTEM SHALL keep a waitlist for today with suggested quotes from the tables and turn times, quote accuracy, "table ready" texts and seating with the check.
- F-BKG-7: THE SYSTEM SHALL send by plain code, exactly once each: the confirmation at booking time, reminders at the policy hours (24 and 2 by default), late marks at the grace (15 minutes) with a notification, one no-show prompt after 30 minutes, and waitlist texts, through the outlet's channels in order (WhatsApp, SMS, email), passing a channel without a provider or address to the next.
- F-BKG-8: THE SYSTEM SHALL serve public pages: book (`#/p/book/<slug>`: party, day, free times, contact, occasion, allergies, requests, marketing unticked, deposit due when the policy asks; a calendar file and a manage link), manage (`#/p/booking/<token>`: confirm, change, cancel until the cancellation window), the remote waitlist (`#/p/wait/<slug>`, off by default) and its status page; at most 4 bookings to come per phone at an outlet; answers carry only the outlet's public facts, free times and the guest's own record.
- F-BKG-9: THE SYSTEM SHALL record deposit policies by party size or shift (asked, taken, refunded, forfeited); waiving an asked deposit needs a manager.
- F-BKG-10: WHEN a shift 24 to 48 hours ahead is booked under the outlet's threshold (40% by default) THE SYSTEM SHALL write one slow-shift record for it.

### Module: Guests and loyalty (guests, consent, loyalty)
- F-GST-1: THE SYSTEM SHALL keep guest profiles (name, phone stored E.164 and read in the outlet country, email, birthday, anniversary, language, allergies, diets, staff tags beside read-only auto tags: first_timer, regular, lapsed, big_spender, no_shows, birthday_soon, happy, unhappy, allergy; notes, VIP), visits and net spend from closed checks, favourites and segments (regulars, first timers, lapsed, VIP, birthdays, unhappy, allergy).
- F-GST-2: THE SYSTEM SHALL let staff find, add and attach a guest at the register from a device (with consent per purpose and channel, every tick off until the guest says yes), showing the guest's name, VIP mark, visits and allergies on the check.
- F-GST-3: THE SYSTEM SHALL keep a consent ledger: one row per change (channel, purpose, status, when, source, proof, wording, by), the latest state on the guest, a revocation always winning.
- F-GST-4: THE SYSTEM SHALL merge two profiles of one person (keeping visits, consent history and aliases), export one guest as JSON or the list as CSV, and erase a guest's personal details on a privacy request with the approval PIN (visits and points stay without a name; queued messages are blocked).
- F-GST-5: THE SYSTEM SHALL run a loyalty program (earn by visit or by spend, tiers, rewards, birthday reward, one-time offers), show it in the pay screen, redeem a reward as the check's loyalty discount (points back when it comes off or the check is voided) and print points used, earned and the balance on the receipt.

### Module: Reach (messages, feedback, reviews, campaigns, journeys, reach, catering)
- F-RCH-1: THE SYSTEM SHALL send every message as a row first (queued, sent, failed or blocked with the reason: no_consent, no_provider, no_address, a broken rule, guest_deleted) through SMS (Twilio), WhatsApp (Meta templates) or email (SMTP), following the outlet country's rules: send windows (a message outside waits for the window), prefixes, banned links or numbers, opt-out words and line, legal basis; days, times and money in the guest's words in the outlet's locale.
- F-RCH-2: THE SYSTEM SHALL make marketing name the business, end with the country's opt-out line, carry an unsubscribe link and the business address on email, leave at least the gap days (2 by default) between offers to a guest, and stop at the monthly budget cap.
- F-RCH-3: WHEN a sale closes THE SYSTEM SHALL make a feedback row with an unguessable token; the feedback page (`#/p/feedback/<token>`) shows the outlet's public review links before and after any score and to guests who never answer, and a score at or under the owner's mark (3 by default) also notifies the manager on duty once.
- F-RCH-4: THE SYSTEM SHALL keep review sources per outlet, reviews imported by your AI agent, drafted replies, approval by a person and posting by your AI agent, and recovery drafts with an offer within the recovery cap, sent by a person.
- F-RCH-5: THE SYSTEM SHALL keep campaigns (audience presets with consent checks, cost preview, schedule; sending blocked with every reason listed) and journeys, all off by default: post-visit feedback, first visit, fourth visit, birthday, lapsed, rebooking and slow-shift fill, each sending once per guest per occasion.
- F-RCH-6: THE SYSTEM SHALL record opt-out replies polled from Twilio every 5 minutes (WhatsApp replies recorded with `consent.reply`) and serve the unsubscribe page.
- F-RCH-7: THE SYSTEM SHALL take catering requests from a public form (`#/p/catering/<slug>`) and keep leads with quotes a person sends.

### Module: Stock and purchasing (stock, stock-edit, recipes, suppliers, orders, receiving, invoices, counts, waste, transfers, variance, engineering, prep)
- F-STK-1: THE SYSTEM SHALL keep stock items with one count unit, other units (packs and standard units) and density for weight and volume, yield on receipt, a moving average cost kept exact per gram (`cost_e4`), par and reorder points per outlet, storage and shelf, allergens, and levels derived from a ledger of moves that are reversed, never deleted.
- F-STK-2: THE SYSTEM SHALL keep recipes for dishes (portions), prep items made in house (stocked) and base sub-recipes (not stocked), with line yields, cooking yield, name-only lines flagged as missing, modifier options that take stock, and the plate cost, food cost, margin and allergens "from the recipe" shown in the menu item.
- F-STK-3: WHEN a sale closes THE SYSTEM SHALL deplete live recipes times the quantity sold (set-meal parts and chosen options included, training never) inside the close with one move per line and item under a unique key, so a repeated close never doubles; a reopen puts it back; a refund returns the lines a person ticked "back to stock" (by default unopened goods, or listed reasons).
- F-STK-4: THE SYSTEM SHALL suggest what to order with a plain reason per line, keep suppliers with order guides, and run purchase orders draft, approved (under the outlet's ceiling), sent, partial, received or closed short, printable on A4 or 80 mm.
- F-STK-5: WHEN goods arrive THE SYSTEM SHALL receive packs per line with damaged packs, another price or a substitute, and make a credit request for short, damaged, dearer and substituted lines.
- F-STK-6: THE SYSTEM SHALL read supplier invoices (through your AI agent), match lines by supplier code or exact name, alert on prices moved over the threshold (5% by default), and on posting revalue goods received and notify administrators of price movers.
- F-STK-7: THE SYSTEM SHALL run counts in shelf order with several units per line, saved as typed, blind to counters, posted by a person; log waste with a reason; transfer between outlets at the same unit cost; make prep lists from par.
- F-STK-8: THE SYSTEM SHALL report actual against theoretical variance between two posted counts, capped per category, and menu engineering per category (Star, Plowhorse, Puzzle, Dog; popularity 70% of 1/n); Home shows food cost and price movers.
- F-STK-9: WHEN an item's switch is on and it runs out THE SYSTEM SHALL 86 the dishes that use it (off by default).
- F-STK-10: THE SYSTEM SHALL let a cook switched in on a kitchen screen log waste, enter counts and tick prep from a full-screen Stock panel; posting needs stock edit.

### Module: Food safety (safety, checklists, runs, temps, labels, haccp, certificates, allergens)
- F-SAF-1: THE SYSTEM SHALL keep checklists (opening, closing, cleaning, custom; days and due time in the trading day; items: check, temperature, number, photo, note, required by default except photo and note) with starters using the outlet's points, and runs per trading day that save answers as given, need a corrective action for a No or an out-of-range reading, lock once signed (annotations only) and are marked missed by plain code (administrators told once).
- F-SAF-2: THE SYSTEM SHALL keep temperature points with limits from the country rules (US, GB, AU and CA sourced; else the owner's own), readings due every set minutes within opening hours, states ok, idle, due, late and recheck, and readings that are never edited (append-only annotations); a manager is told of every out-of-range reading.
- F-SAF-3: THE SYSTEM SHALL print labels with use-by worked out on the server in the outlet time zone (hours exact; days with the day made as day 1, used by 23:59 local) on 50 x 30 mm labels or a 58 mm roll, with allergens from the item and its recipe.
- F-SAF-4: THE SYSTEM SHALL keep one draft and one active HACCP plan per outlet; activation needs every critical control point to have a limit, monitoring and a corrective action and the manager's approval PIN; the old plan is retired.
- F-SAF-5: THE SYSTEM SHALL keep certificates (food handler, typhoid, halal, premises licence, fire, pest control and the country's own kinds) with expiry from the issue day where the rules give a renewal period, notices 30 days ahead and on expiry, and the staff missing a required kind.
- F-SAF-6: THE SYSTEM SHALL show the allergen matrix (live items against the outlet's list, per cell from the recipe, the menu or both, options apart, codes of other lists as "other", never mapped) with a manager's sign-off that shows "changed since checked".
- F-SAF-7: THE SYSTEM SHALL show Today (due runs, points, expiring certificates, the plan) on the back office, a phone and a kitchen screen's Safety panel, and Records for a period (runs, logs, labels, certificates, plan versions and their activity), printable on A4 and as CSV.

### Module: Team (schedule, roster, team, availability, time-off, swaps, clock, timesheets, tips, labour)
- F-TEM-1: THE SYSTEM SHALL show the week schedule: people by role with open shifts on top, drafts dashed, drag to move (Alt copies), drag an edge to resize in 15 minutes, warnings as icons with reasons, and the labour strip against forecast sales (median of the same weekday over the last four weeks, or a person's figure; a thin forecast is flagged, not graded) with hours, cost and labour % or sales per labour hour against the target.
- F-TEM-2: THE SYSTEM SHALL warn per shift and person from the outlet's labour rules (overtime by day and week, weekly cap, long day and spread, clopening, missing break with premium, notice and predictability pay, minors, availability, time off, overlaps); a warning blocks publishing only when the owner listed it.
- F-TEM-3: WHEN a person publishes a week THE SYSTEM SHALL snapshot each shift and tell only the people in the old and new snapshots (in-app, a text when SMS is set up, else a notice on the time clock and `/me`).
- F-TEM-4: THE SYSTEM SHALL keep availability, time off (requested, approved, declined) and swaps, give-aways and pick-ups that a manager approves with the warnings the new person would have.
- F-TEM-5: THE SYSTEM SHALL run a time clock device (tiles, PIN, one big action: Clock in, Start break, End break, Clock out; declared cash tips; notices) and the phone clock on `/me` with the location flagged outside the geofence, never refused; a repeated tap within a minute answers the first punch.
- F-TEM-6: THE SYSTEM SHALL write missed clock-outs and overtime risks by plain code (once each) as exceptions and tell Team editors; timesheets show exceptions first, are approved (held while a clock-out is missing) and exported as a payroll CSV (regular, overtime by multiplier, holiday hours, breaks, tips).
- F-TEM-7: THE SYSTEM SHALL run tip pools (percent by role, points or hours; sources) with the arithmetic shown per share, approved and exported.
- F-TEM-8: THE SYSTEM SHALL carry labour rule packs (US federal with California and Fair Workweek cities, MY verified, GB, IE, DE, FR, ES, IT, NL, AU, MX, JP, KR, SG, CA Ontario) with sources and verified flags; a country without a pack gets an empty one the owner fills.
- F-TEM-9: THE SYSTEM SHALL show the Labour report and Home's LABOUR and MY SHIFTS panels; pay rates show only with full Team rights (your AI agent only when the owner allows it).

### Module: Channels (channels, channel-orders, payouts, online, qr, order, table)
- F-CHN-1: WHEN an order arrives from any channel THE SYSTEM SHALL verify it (HMAC or the provider's scheme), make one channel order and one check priced by our menu at the channel's price level (idempotent per external id), keep the platform's totals for payouts, and leave lines the menu cannot sell as problems that hold the order for a person.
- F-CHN-2: THE SYSTEM SHALL move orders through new, accepted, preparing (on fire), ready (on `order.ready`), picked up or delivered (on payment or the platform's word), rejected or cancelled, ignoring a late lower status, and tell the platform from an outbox with backoff (1 to 60 minutes) that never runs inside a kitchen or register transaction.
- F-CHN-3: THE SYSTEM SHALL show the channel strip in the register and the kitchen (pause 20 or 40 minutes, the rest of the trading day or until a time; close; add minutes to quotes; a throttle per 15 minutes) and Incoming orders that ring and open to accept or reject.
- F-CHN-4: WHEN an item is 86'd or back THE SYSTEM SHALL tell every connected channel of the outlet (snooze, suspend, toggle, batch menu or signed callback; a to-do on tablet channels).
- F-CHN-5: THE SYSTEM SHALL serve the own online ordering page (`#/p/order/<slug>`: the menu at the online level with allergens, diets and sold-out items, every fee, tax and service charge shown before Place order, pickup or delivery zones by postcode or radius with fees and minimums, as soon as possible or a slot, payment at pickup or cash on delivery, marketing unticked) and its live status page.
- F-CHN-6: THE SYSTEM SHALL serve QR at the table (`#/p/t/<token>`): guests add to the table's check (held for the server unless the channel fires by itself), call the server or ask for the bill; the server owns the check.
- F-CHN-7: THE SYSTEM SHALL import payout statements (CSV with a column mapping kept per channel), match lines to orders, flag missing, paid twice and over-rate lines, and chart net and commission per channel.
- F-CHN-8: THE SYSTEM SHALL publish menus by API where one exists (Deliverect, GrabFood, the webhook with a callback) and otherwise ask your AI agent (`channel_publish`).

### Module: Rule packs (packs, outlet-packs)
- F-PCK-1: THE SYSTEM SHALL keep dated, sourced rule packs per country, state and city with domains (tax, fees, labour, consent, food, payments, documents, fiscal) and test vectors run through the register's tax engine and the team's rule checker; a pack is active only when it validates, every value has a source, nothing is unknown and every vector passes (21 built in: 19 active, Brazil and Dubai drafts).
- F-PCK-2: THE SYSTEM SHALL stack an outlet's country pack, its region's pack and the city pack its owner chose, and enforce bans from the stack whether or not it was applied (card surcharges, an automatic tip in Mexico, a fee the menu does not show in California and Minnesota): the register refuses a forbidden automatic service charge with the reason (409 `forbidden_option`) and the public pages hide it.
- F-PCK-3: WHEN a person applies a pack with the approval PIN THE SYSTEM SHALL write the merged stack's dated tax rows, tax mode, service charge taxability, cash rounding, missing tenders, receipt legends and labour settings, change nothing when applied again, and undo exactly what it wrote (a value changed since is left and named).
- F-PCK-4: THE SYSTEM SHALL let a person complete a draft's unknowns with a source (a new version), activate or retire with the PIN, and ask your AI agent to check a pack against its sources (`pack_update_check`).

### Module: Fiscal and e-invoices (fiscal, einvoices)
- F-FIS-1: WHEN an outlet's active pack requires fiscal signing and nothing meets it THE SYSTEM SHALL open no check and write no sale (409 `fiscal_blocked`) until a person connects a provider or records a certified till used alongside (receipts then say they are not fiscal).
- F-FIS-2: THE SYSTEM SHALL sign German sales through fiskaly SIGN DE: a receipt transaction from open to payment, order transactions per send of a table check, cancelled voided checks, negative receipts for refunds, TRAINING for training checks; the receipt prints the TSE serial, transaction number, start and end, signature counter, signature and QR code.
- F-FIS-3: WHEN the TSE cannot be reached THE SYSTEM SHALL keep the sale, print the failure on the receipt, log the outage and sign late from the minute job (2 to 60 minute steps), never a fake signature.
- F-FIS-4: THE SYSTEM SHALL run Malaysian e-invoicing through MyInvois: a buyer's request from the receipt QR (`#/p/einvoice/<token>`, TIN confirmed by the tax office), an own e-invoice for a sale above RM10,000, the monthly consolidated draft submitted by a person with the PIN, refund notes for refunds on a valid e-invoice, cancellation within 72 hours, status polling and reminders after the cut-off.
- F-FIS-5: THE SYSTEM SHALL keep a month close per outlet (plain-code facts and a checklist your AI agent writes when asked; nothing filed).

### Agent (via A2App)
- F-AGT-1: The agent can perform every declared operation: 354 of the app's 646 operations (315 run directly and 39 proposals: menu 14, stock 8, purchasing 4, channels 4, reach 4, guests 3, bookings 1, team 1), each one listed in ## Operations Design and in `app.guide --topic <op>` with its params, types, JSON shapes and an example.
- F-AGT-2: THE SYSTEM SHALL not declare the 292 people-only operations to A2App; WHEN the agent's token reaches one THE SYSTEM SHALL refuse it (403 `agent_not_permitted`) and name `inbox.route` for the hand-over. People only: payments, refunds, voids, comps, discounts at the till, cash, opening and closing registers and days, seating and walk-ins, accepting or rejecting channel orders and the strip, publishing schedules, punches, approving timesheets and tip runs, payroll export, doing and signing safety runs and logging temperatures, fiscal and e-invoice submission, activating and applying packs, members, roles, PINs, devices, settings and switches, deleting guests, data exports, and accepting, dismissing or undoing proposals.
- F-AGT-3: The agent writes directly, tagged as its own and revertible from Activity where the operation says how: notes, briefings, answers, draft menu items, recipes, purchase orders, schedules, campaigns, checklists, HACCP plans, pack drafts, review and recovery drafts, guest notes and tags, temperature points, shelf lives, certificates, imports into drafts, payout matching, and phone or chat orders as open checks marked as its own (never fired or paid by it unless the owner switched on auto-fire for its orders) and bookings that land as booked with source agent.
- F-AGT-4: WHEN the agent calls a proposal operation THE SYSTEM SHALL check it in a rolled-back run first ("Not proposed: ..." when it cannot work), store it with before and after, and run it at once only when the owner set that kind to automatic and its guard passes (price change within the maximum percent and margin, every item priced to publish, 86 with a return time, option prices unchanged, price windows within the price guard, order under the ceiling, recovery within the cap, campaign within the budget, review replies of 4 stars and up, merges sharing a phone or email); `proposals.create` groups several changes.
- F-AGT-5: The app asks the agent for work through 21 triggers in events.json, each naming one record: `question_asked` (question; delivers `questions.answer`), `briefing_requested` (trading day; `days.briefing-save`), `exception_review` (exception; `exceptions.note`), `menu_import` (menu file; `menu-imports.finish` or `menu-imports.fail`), `recipe_draft` (dish; `recipes.save`), `invoice_capture` (invoice; `invoices.read` or `invoices.fail`), `order_draft` (supplier; `orders.draft`), `order_send` (purchase order; `orders.mark-sent`), `menu_review` (dish; `engineering.note`), `safety_plan_draft` (outlet; `haccp.save`), `reviews_sync` (review source; `reviews.import`), `review_reply_draft` (review; `reviews.reply-draft`), `review_reply_post` (review; `reviews.reply-posted`), `guest_recovery` (feedback; `feedback.recovery-draft`), `campaign_draft` (campaign; proposing `campaigns.send`), `catering_lead` (catering lead; `catering.update`), `schedule_draft` (week; `schedule.draft-done`), `channel_publish` (channel; `channels.publish-done`), `payout_reconcile` (payout; `payouts.finish`), `pack_update_check` (pack; `packs.draft` or `packs.checked`), `month_close_review` (month; `fiscal.period-save`).
- F-AGT-6: WHEN a person clicks the action that needs the work (Ask, Write briefing, Ask agent on an exception, a menu file upload, Cost this dish, an invoice upload, Draft order or Draft orders, Send on an approved order, a menu-engineering cell, Draft safety plan, Read reviews, Draft with agent, approving a reply, Draft schedule, Publish to a channel without an API, Reconcile, Check for changes, Review month close) THE SYSTEM SHALL fire that trigger once with the record's id, the outlet and the person's note, and keep the ask on the record (`agent_asks`).
- F-AGT-7: WHEN an automatic switch the owner turned on applies THE SYSTEM SHALL fire its trigger once for that record: a trading day closes (briefing), an exception passes the threshold (exception review), a review is imported (reply draft), a low private score (recovery), a slow shift is written (campaign draft), a catering request comes in (quote), an item first drops under its reorder point (order draft, per supplier), an invoice moves a dish's margin past the drift (menu review), a payout statement is imported (reconcile). All nine start off.
- F-AGT-8: WHEN an ask of a trigger on a record is still open THE SYSTEM SHALL fire nothing again (409 `ask_open`); an ask a cooldown held back is sent once by the minute job; after 24 hours unpicked the record shows Retry, which fires once; nothing asks again on its own.
- F-AGT-9: The agent takes a task with `tasks next`, posts `tasks progress` between steps (a claim returns to the queue after 60 seconds without progress), delivers with the job's operation (its `--result` is the line the person reads, else the job writes one: cost and margin, order lines and total, shifts and labour, recipients and cost), or ends the ask with `agent.ask-end` when a person must act, and finishes with `tasks complete`; delivering again after a re-claim changes nothing.
- F-AGT-10: WHEN the agent calls an agent-allowed destructive operation (`campaigns.delete`, `schedule.clear`, `tips.discard`) THE SYSTEM SHALL delete nothing without `--confirm true`; the CLI also asks for an approval key, which the agent uses only after the person said yes.
- F-AGT-11: The agent reads everything the operations return except sealed values (provider keys, channel secrets and credentials, fiscal credentials), booking and receipt tokens, buyers' tax ids (masked) and, unless the owner allows it, staff pay; its long write answers are short (`{ id, summary, key fields, notes }`) unless it asks `--full true`, and `notes` say what the server changed or filled in.
- F-AGT-12: Every write the agent makes is in the activity trail as the AI agent; it never holds or asks for a PIN or password.

## Non-Functional Requirements
- N-1: Measured on a laptop with the builders' seeds (server time or round trip as stated): `app.shell` 6 ms (server); `menu.grid` 32 ms for 306 live items; `floor.live` 9 ms and `tables.suggest` 11 ms on a floor of 26 tables and 13 open checks; register round trips: open 39 to 47 ms, add lines 50 to 59 ms, fire 44 ms, pay 67 ms (93 to 101 ms with fiscal signing queued), `register.state` 13 to 35 ms; kitchen with about 130 tickets: station 13 ms, expo 24 ms, overview 9 ms, order board 2 ms; `home.today` 46 ms round trip (p95 59 ms) over 51,000 sales; month reports 16 to 211 ms and 90 days 29 to 486 ms; `allergens.matrix` 56 ms for 200 dishes; the online ordering page with 150 items shows in 718 ms cold and about 300 ms on return on the local network.
- N-2: Concurrency: 40 checks on 6 registers in parallel (open, add, fire, pay with repeats) lose and duplicate nothing and the chain verifies; 60 fires from 6 registers while two kitchen screens bump make every kitchen item once and every order once on the board.
- N-3: The two money engines (`lib_calc.js`, `calc.ts`) agree on 5,000 random checks with zero differences (`tools/calc_parity.mjs`), also 20,000 with two other seeds.
- N-4: Every read operation answers with no 5xx on an empty database as nobody, the agent, the owner, a server on a paired register and a personless kitchen screen (each module's sweep).
- N-5: Every describe level of the A2App surface stays at or under 2,000 characters (groups split where needed); `app.guide` root stays under 6,000 characters and no agent read in the trial rerun answered over 6,000.
- N-6: Background work runs on PocketBase cron, never a trigger: `ro_minute` (deferred asks, idle sessions, module jobs), `ro_nightly` 03:23 (proposal expiry), menu 86 returns every minute, bookings every minute and slow shifts hourly, reach sending every minute, journeys every 5 minutes, SMS replies every 5 minutes and guests nightly, safety missed runs every 5 minutes and certificate notices hourly, team missed clock-outs every 5 minutes and overtime risk hourly, stock level revalue nightly, channels outbox every minute and prune nightly, fiscal late signing every minute and e-invoice reminders daily 01:07 UTC.
- N-7: Security: every collection is closed to the raw records API and hidden from the agent's data plane (raw create, update and delete as the agent answer no such entity); provider keys, channel secrets and credentials and fiscal credentials are sealed with `.seal-key`, never returned by any operation, kept out of the audit (`secret: true` params) and emptied from every records API answer; PIN and token hashes, sessions and approvals are not readable raw; staff PINs are keyed hashes; lockouts on passwords, member PINs and staff PINs.
- N-8: Privacy (PDPA and GDPR style): marketing only with a recorded yes per channel, every tick unticked by default on staff and guest forms, the consent ledger with source and proof, opt-out by reply word or unsubscribe link, one guest's data export as JSON, erasure of personal details with the approval PIN, booking allergies kept on the guest profile only when the guest agreed, guest pages that answer only the guest's own record, and your AI agent never messaging a guest outside an approved campaign, recovery or reply.
- N-9: Local network behaviour: service needs only the app's server; messages, channel pushes and fiscal signatures queue and retry, so an internet outage never stops a sale. A device that cannot reach the server shows an offline screen and keeps no sales of its own; the page retries a 429 up to three times and reads after a dropped connection.
- N-10: No en or em dash, no emoji and no name of the agent's vendor in copy, data or documents of the app; every instruction to the agent is under 1,000 characters.

## Data Requirements

## External Interfaces
- **Human (browser):** one View served by PocketBase at the app's own origin, hash routes: the back office (`#/home`, `#/service` and `#/service/edit`, `#/register`, `#/money`, `#/kitchen`, `#/bookings`, `#/guests`, `#/reach`, `#/menu`, `#/stock`, `#/safety`, `#/team`, `#/me`, `#/channels`, `#/reports`, `#/packs`, `#/inbox`, `#/settings`), the device views of each kind, `#/pair/<code>`, and print views under `#/print/...`; all through `/api/ops/<group>/<verb>` (GET reads, POST writes).
- **Guests (public pages, by outlet slug or token, rate limited):** `#/p/book/<slug>`, `#/p/booking/<token>`, `#/p/wait/<slug>`, `#/p/wait/status/<token>`, `#/p/order/<slug>`, `#/p/order/status/<token>`, `#/p/t/<token>`, `#/p/feedback/<token>`, `#/p/unsubscribe/<token>`, `#/p/catering/<slug>`, `#/p/einvoice/<token>` and the e-receipt `#/register/receipt/<token>`, in the outlet's language and formats; reachable from outside only through `settings.public_base_url`.
- **Inbound webhooks:** `POST /api/channels/hook/{channel}` and `/api/channels/hook/{channel}/{action}` (oauth, order-state, menu) for delivery platforms and the generic webhook (`X-RO-Signature: sha256=<hex>`), verified per provider, idempotent by external id.
- **Agent (A2App):** the modules in AGENT_APP.md § Modules; operations exactly as declared in ## Operations Design; tasks with the 21 capabilities of events.json (`question_asked`, `briefing_requested`, `exception_review`, `menu_import`, `recipe_draft`, `invoice_capture`, `order_draft`, `order_send`, `menu_review`, `safety_plan_draft`, `reviews_sync`, `review_reply_draft`, `review_reply_post`, `guest_recovery`, `campaign_draft`, `catering_lead`, `schedule_draft`, `channel_publish`, `payout_reconcile`, `pack_update_check`, `month_close_review`). No collection is offered to the agent's data plane.
- **Messaging providers (backend only, `lib_messaging_providers.js`):** `api.twilio.com` (SMS, replies polled), `graph.facebook.com` (WhatsApp Cloud API templates), PocketBase's SMTP mailer (email receipts, booking texts, marketing email).
- **Delivery adapters (backend only, `lib_channels_adapters_*.js`):** Deliverect (`api.deliverect.com`, staging), Otter (the partner's API host set on the channel), UrbanPiper (`api.urbanpiper.com`), GrabFood (`api.grab.com`, `partner-api.grab.com`), the generic webhook (the owner's callback address), and manual tablet channels; shapes as documented by each provider, marked verified or not in each adapter's header.
- **Fiscal providers (backend only):** fiskaly SIGN DE V2 (`kassensichv-middleware.fiskaly.com`) and LHDN MyInvois (`api.myinvois.hasil.gov.my`, preprod hosts, the `myinvois.hasil.gov.my` validation link).
- **Printing:** the browser's print dialog on print views with print CSS (58 mm, 80 mm, A4, 50 x 30 mm labels); kitchen chits also as an image for printers without CJK fonts; a kitchen screen set to a printing station prints each new chit once from a hidden frame.

## Out of Scope
- Card processing and terminal integration: card payments are recorded with the terminal's reference; online orders are paid at pickup or on delivery; no card surcharge path exists.
- Live voice: phone bookings and orders reach the app through your AI agent's operations; no telephony or voice vendor is connected.
- Live provider sandboxes: Deliverect, Otter, UrbanPiper, GrabFood, fiskaly, MyInvois, Twilio and Meta were exercised only against mocks of their documented shapes; items marked not verified (Deliverect unsnooze and busy mode, Otter token path and menu publishing, UrbanPiper webhook authentication and toggles, Grab state words and pause durations, the MyInvois validation errors of a real invalid document) may change on first contact. DoorDash, Uber Eats and Deliveroo are reached only through the aggregators.
- Offline selling on a device while the server is unreachable.
- Interface languages beyond English, Arabic and Bahasa Malaysia; data the app seeds in English (roles, booking shift, station and area names, country tax, tender and legend names, rule pack and labour pack names), server refusal messages and staff notifications written by the server stay English until someone renames them.
- Wallet passes, paid memberships and gift cards; house accounts as a tender.
- Two-way booking texts ("1" to confirm, "9" to cancel); WhatsApp opt-out replies arrive only when a person or your AI agent records them (no Meta webhook).
- Forecast-based prep lists (prep comes from par), probe or sensor temperature intake, direct label printer languages (ZPL, ESC/POS), silent chit printing without a kiosk-mode browser.
- Payroll calculation, statutory deductions, Australian award penalty rates, rest-day pay, seventh-day overtime, split shifts, minimum engagement and minimum wage checks; predictability pay is flagged, not computed.
- Fiscal kinds beyond the German TSE and MyInvois (NF525, RT, Verifactu, NFC-e, ZATCA and others), the DSFinV-K and TSE TAR exports, the ELSTER notification, one TSE client per register, a refund receipt print view, MyInvois v1.1 with a digital certificate, foreign buyers, self-billed documents and the RM3m turnover threshold.
- Rule pack values not sourced: US places other than New York City and Los Angeles, Mexico IVA, Ireland drinks, India alcohol and specified premises, Brazil's rates and Dubai's fee base (drafts), Japan's planned 1% and Malaysia's RM2,000 minimum wage (notes).
- An all-outlets total across currencies (no exchange rates), refunds by hour or item in reports, per-station kitchen thresholds.
- Changing data through the raw records API, even as a superuser.
- Your AI agent taking or moving money, approving, typing PINs or passwords, firing or paying its own orders (unless the owner turns on auto-fire), publishing schedules, punching, logging temperatures, signing runs, submitting to a tax office, activating rules, changing members, roles, devices or settings, or messaging a guest outside an approved campaign, recovery or reply.

## Quality of Life
- Device preferences per device: theme, text size, layout, receipt width, auto-lock minutes; a kitchen screen keeps its station, columns and chit mode.
- Taps on the register within 160 ms go out as one call, and the check shows them priced at once by the client engine.
- The floor editor, the kitchen settings, booking settings and the schedule save as you go; undo and redo sit in the editor bar.
- The register remembers a table sat a moment ago on another screen and opens its check.
- Panels on Home and Reports are numbered in reading order (01, 02, 03) so a person can say which one they mean.
- Every empty list offers its first action.

PART B: TECHNICAL SPECIFICATION.

## System Overview
PocketBase 0.39 (JS hooks, migrations) + React 19 / Vite / Tailwind 4 View in `frontend/` built into `pb/pb_public/`, on the `blueprint-pocketbase-kit` toolkit. The backend is a catalog: `pb/pb_hooks/cat_<module>_*.js` declare the operations (auto-discovered; fields `name, method, fn, perm, agent, kind, effect, destructive, device, approve, approve_in, guard, undo, desc, params` with `money`, `secret` and `nullable` param flags), `lib_*.js` hold the handlers, `tools/gen.mjs` writes `routes.pb.js`, `tools/operations.catalog.json` (with every collection hidden from the agent) and the frontend's `ops.gen.ts`, `tools/gen_triggers.mjs` writes `tools/triggers.catalog.json` from `jobs_*.js`, and `tools/framework.mjs` converts it all to the framework files. Other auto-discovered module files: `events_<module>.js` (subscriptions and setup steps), `guide_<module>.js` (the agent's guide sections), `search_<module>.js`, `cron_<module>.js`. Kernel libraries: `lib_ops` (dispatcher), `lib_catalog`, `lib_auth`, `lib_devices`, `lib_staff`, `lib_approve`, `lib_outlets`, `lib_tax`, `lib_settings`, `lib_countries`, `lib_calendar`, `lib_proposals`, `lib_agent`, `lib_agent_views`, `lib_inbox`, `lib_shell`, `lib_notify`, `lib_search`, `lib_guide`, `lib_events`, `lib_audit`, `lib_files`, `lib_seal`, `lib_bus` (realtime topic `ro`), `lib_util`, `lib_money`, `lib_i18n` (languages). Module libraries: menu (`lib_menu*`), floor (`lib_floor*`), register (`lib_calc`, `lib_checks*`, `lib_sales`, `lib_cash`, `lib_days`), kitchen (`lib_kitchen*`), reports (`lib_reports*`), guests and reach (`lib_guests*`, `lib_loyalty`, `lib_messaging*`, `lib_feedback`, `lib_reviews`, `lib_campaigns`, `lib_journeys`, `lib_reach*`), bookings (`lib_bookings*`), stock (`lib_stock*`), safety (`lib_safety*`), team (`lib_team*`), channels (`lib_channels*` with one adapter file per provider), packs (`lib_packs*`, `packs/<code>.js`, `tools/packs/test.mjs`), fiscal (`lib_fiscal*`, `lib_einvoices`, `fiscal.pb.js`); `sealed.pb.js` empties sealed fields from records answers. Migrations `1740000000_kernel.js` to `1740016500_languages.js` in module order (guests and reach before bookings). Navigation: the back office shows Home, the shipped places (Floor, Register with Cash and day, Kitchen, Bookings, Guests with Reach, Menu, Stock, Safety, Team, Channels, Reports), Inbox and Settings (with Packs reached from an outlet's Rules); a paired device opens the view its module registers for its kind (`deviceViews`: register, handheld and display from the register; kitchen, expo and board from the kitchen; host from bookings; kiosk from team).

## UI Design
- **Design system:** HR OS's look renamed (`--ro-*` tokens, `.ro-*` classes in `theme.css`, `components/ui.tsx`, `lib/themeColors.ts`): Inter Variable for text and JetBrains Mono for numbers and labels, a 4 px grid, radius 4 to 8 px, hairline panels with mono index labels (`01 · SALES BY HOUR`), type scale 10.5 (mono labels), 12, 13, 14, 15, 26. Colour only with meaning: blue `--ro-rh` (sales, eat in), teal `--ro-lh` (takeaway, labour), red `--ro-bad` (late, over, allergy, error), amber `--ro-warn` (getting late, low, full), green `--ro-good` (ready, within band); everything else ink and grey with strong grey steps. Your AI agent is black and white with `Sparkle`. Charts are hand-built SVG (`components/reports/charts.tsx`): bars, stacked and diverging bars, a line over bars, donut for shares of a whole, bar lists, sparklines, a weekday by hour heat strip, with a crosshair, exact tooltips and keyboard focus.
- **Layout:** two shells. The back office: the sidebar (title and icon, outlet switch, one black primary, the places, your AI agent and Settings at the foot), folding to a rail, a bottom bar and drawer under 768 px; the page header holds only the title (15 px semibold) and its actions on the end side. A device: a thin top bar (none on boards and customer displays) and the job's screen full height with touch sizing.
- **Screen: Setup:** business and service style as three big choices, country with its defaults as a compact summary (More options for the outlet name, city, time zone, locale, tax mode and rates, tenders, tips, service charge, rounding; an unknown rate stays empty and blocks Continue), owner and PIN twice; then the recovery code and the device PIN shown once. Primary: Continue, then Create the restaurant.
- **Screen: Sign in, sign up, pair:** email and password or a new account (a waiting account sees the admins who can let it in); "Use as a device" with the code boxes (`#/pair/<code>` fills them); then the lock view with staff tiles in their colour and a PIN pad with an OK key, shaking on a wrong PIN, "Locked until 14:05" after five.
- **Screen: Home:** the setup checklist until done, then the numbered panels of F-REP-1 in a grid of wide, narrow and third cells; empty panels take no cell. Primary: New order (sidebar).
- **Screen: Inbox:** For you, Your AI agent, Alerts, Done; proposal cards with before and after per changed field, Approve and Reject (quiet buttons), a "Changed since" tag that blocks Approve, Undo while it lasts, Retry on work not picked up.
- **Screen: Settings:** the sections of F-CFG-3 beside the content from 1280 px, a strip above it below; one outlet's tabs with one Save bar.
- **Screen: Menu:** tabs Items, Modifiers, Menus and hours, Routing, 86; the item sheet (price levels, allergens, routing, recipe cost under More options); the import review page. Primary: New item.
- **Screen: Floor:** area tabs, the live floor with the rail (selected table facts and actions) or a bottom sheet on narrow screens. Primary: Seat walk-in. The editor: full-window canvas, the shapes palette on the start side, properties and Layers on the end side (sheets on small screens), undo and redo in the bar.
- **Screen: Register (device and back office):** the check panel beside the menu grid (stacked on a 390 px handheld), modes Counter, Tables, Tabs, the channel strip and Incoming on top when the outlet has channels. Primary: Send on table and tab checks, Pay on counter checks. The pay screen: the amount this payment covers, tips, tenders in 3 or 4 columns at 56 px and cash amounts beside a 48 px keypad, all in view at 1024 x 768 and 390 x 844.
- **Screen: Cash and day:** Today, Shifts, Receipts, Exceptions, Z history, Close day, Register settings, E-invoices and Month close where they apply. Primary: Close day.
- **Screen: Kitchen station, expo and order board:** columns of tickets packed top to bottom and left to right, continued tickets, pages; the expo with every station's marks; the board with Preparing and Ready numbers. Primary: Bump (station), Ready (expo).
- **Screen: Reports:** tabs Sales, Exceptions, Tax, Z history, Kitchen, Labour; filter bar (outlet, period, compare, CSV), figures, a chart, the table; the previous answer dimmed while new params load.
- **Screen: Bookings and Host stand:** Timeline, List, Waitlist, Settings; the host stand in three columns from 1180 px (timeline, floor, Arriving and Waitlist), floor over timeline from 640 px, one view at a time on a handheld. Primary: New booking (Add to waitlist on the waitlist; Walk-in on the host stand).
- **Screen: Guests and Reach:** the guest list with segment chips and the profile sheet; Reach tabs Feedback, Reviews, Campaigns, Journeys, Loyalty, Catering, Messaging. Primary: New guest.
- **Screen: Stock:** Overview, Items (with Transfers and Moves), Recipes, Options, Suppliers, Orders, Receive, Invoices with the match page, Counts with the count sheet, Waste, Variance, Engineering, Prep; the phone count and receiving screens. Primary on Overview: Draft orders.
- **Screen: Safety:** Today, the run screen, Checklists, Temperatures (a chart per point), Labels, HACCP, Certificates, Allergens, Records; 64 px rows, 48 px controls, a 56 px reading keypad with a minus key.
- **Screen: Team, Time clock and /me:** Schedule (Publish or "Publish N changes"), Requests, Timesheets (Approve N), Tips (Run tips), Settings; the time clock's one big action; `/me` at 390 px.
- **Screen: Channels:** Channels, Orders, Payouts, Online ordering, QR codes; a channel page; Key in order for tablet channels.
- **Screen: Packs and outlet Rules:** the packs list with status and country filters and a pack page (values by domain with numbered sources, vectors run now, unknowns, versions, the diff); the outlet's Rules tab (Apply) and Fiscal tab.
- **Screen: Public pages:** one column at 360 to 390 px, the outlet's name and facts, fees before ordering, ticks unticked, catalog words for every refusal.
- **Formatting:** money from `_minor` with the outlet currency and locale (`formatMoney`, `<Money>`); rates from `_bp` (`percentBp`); days and times in the outlet's locale and time zone; ranges written with "to"; receipt numbers `<outlet code>-000001`; empty values stay blank, never zero for want of data.

## Quality Conformance

- **Q1 Completeness & IA:** every feature has its operations and the screens call those same operations; navigation shows only shipped modules a role may see; each paired device opens into its job.
- **Q2 Design system:** HR OS tokens renamed to `--ro-*`; colour only with meaning; the agent black and white with Sparkle; lucide icons only.
- **Q3 Layout & composition:** two shells (back office, device), one primary action per screen, no secondary descriptions, advanced options behind More options.
- **Q4 Interaction:** create forms are dialogs with Cancel and a labelled primary; the approval PIN pad repeats the same call; real drag motion on the floor editor, timeline, schedule and sortable lists; pointer cursor on everything clickable.
- **Q5 State & feedback:** errors carry machine codes (`needs_approval`, `pin_locked`, `device_locked`, `table_busy`, `stale`, `total_changed`, `day_blocked`, `fiscal_blocked`, `forbidden_option`, `tax_rates_needed`, `ask_open`) that the screens turn into the right prompt; loading panels, empty states with their first action, toasts for writes.
- **Q6 Motion:** 150 to 200 ms transitions; drag lifts, makes room and settles; no cascades, loops, pops, count-ups or bounces.
- **Q7 Content:** no secondary descriptions, no placeholders, no en or em dashes, no emoji, the agent named "your AI agent"; copy in `i18n/<module>.<lang>.ts` (English, Arabic, Malay, kept in step by `tools/i18n_check.mjs`), server words for guests in `pb/pb_hooks/data/i18n/<lang>.js` in the outlet's language.
- **Q8 Accessibility:** labelled fields, 48 px touch controls and 56 px rows on devices, focus rings, keyboard on charts and the bump bar, red allergy chips always with text.
- **Q9 Responsiveness:** every page works at 390 px; public pages at 360 px; tables become stacked rows; the host stand and register re-flow from tablet to handheld.
- **Q10 Performance:** one combined read per screen (`app.shell`, `register.state`, `kitchen.board`, `floor.live`, `bookings.day`, `schedule.week`, `home.today`, `safety.today`), cached report facts for closed days, index steering on day queries, `require()` kept out of row loops, figures in N-1.
- **Q11 Caching & freshness:** realtime topic `ro` names changed collections after each operation and job; screens reload through operations with a minimum gap; `app.shell` re-read at most once a second (every 5 seconds on devices).
- **Q12 Data integrity:** money in minor units, dated tax rows, gapless counters, write-once sales and refunds with a hash chain, expected versions on checks and floor areas, unique keys on stock moves and kitchen items, transactions for multi-record changes, writes only through operations.
- **Q13 API:** `/api/ops/<group>/<verb>`, GET for reads and POST for writes, errors `{status, message, code, data}`; public pages through the same dispatcher with `public` operations; inbound webhooks on `/api/channels/hook/`.
- **Q14 Architecture:** catalog files, libraries and auto-discovered module files (cat, jobs, events, guide, search, cron); cross-module contracts in `lib_menu`, `lib_checks`, `lib_calc`, `lib_kitchen`, `lib_reports`, `lib_guests`, `lib_messaging`, `lib_bookings`, `lib_stock`, `lib_team`, `lib_channels`, `lib_packs`, `lib_fiscal`; no module branches in the kernel.
- **Q15 Resilience:** a failing event subscriber or setup step is logged and the others run; provider calls never run inside a person's transaction (outbox, queue, after-commit hooks) and retry with backoff; a TSE outage keeps the sale and signs later; the report cache never decides a figure.
- **Q16 Security & privacy:** collections closed and hidden from the agent; sealed credentials; keyed PIN hashes and lockouts; manager approvals and the approval PIN; consent ledger, erasure and export; tokens unguessable; the agent never sees tokens or secrets.
- **Q17 Observability:** the activity trail for every write with actor kind, outlet, approver and reason; Server-Timing on every operation; `[ro]` errors from jobs in the log; the fiscal outage log and signing journal; the channel push log.
- **Q18 Version control:** generated files (`routes.pb.js`, `ops.gen.ts`, `operations.catalog.json`, `triggers.catalog.json`, operations.json, events.json, manifest.json, AGENT_APP.md, `a2app_routes.pb.js`) are written by tools and never edited by hand.

### Conventions and overrides
- Rates allow two decimals of a basis point (Quebec QST 9.975% = 997.5).
- Booking days are the outlet's calendar day; a booking shift past midnight runs to the trading cutoff and its night belongs to the same service day.
- Punch days and sales days are the trading day; labels and safety due times are computed in the outlet time zone.
- `pack_update_check` takes `pack_id` (the id of the version in force), not a pack code; `packs.draft` is a direct write for your AI agent (a draft that only a person activates), not a proposal.

## Process Flows

A service night (open, seat, order, fire, bump, pay, close day):
```mermaid
flowchart TD
  A[Open: devices unlocked by PIN, drawer opened with a float] --> B[Seat: walk-in or booking seated, checks.open on the table]
  B --> C[Order: lines with modifiers, seats and courses, allergies]
  C --> D[Fire: Send or Stay, one ticket per station, fire by prep time]
  D --> E[Kitchen: items done, bump, kitchen.ready, expo Ready, order.ready]
  E --> F[Pay: tenders, tips, service charge, rounding, approvals over limits]
  F --> G[Sale written: gapless number, hash chain, fiscal signing, receipt with feedback link]
  G --> H[check.closed: guest visit and points, stock depletion, booking finished, table dirty]
  H --> I[Close shifts: blind count, Z]
  I --> J[Close day: blocked by open checks or shifts, day.closed, report facts cached, 86 returned, briefing when switched on]
```
A check:
```mermaid
stateDiagram-v2
  [*] --> open: checks.open
  open --> open: add lines, fire, hold, split, move, merge, transfer
  open --> paid: checks.pay covers the balance (sale written)
  open --> void: checks.void (approval once fired)
  open --> merged: checks.merge
  paid --> open: checks.reopen (approval, until the day closes)
  paid --> paid: sales.refund (approval, own record)
```
A booking:
```mermaid
stateDiagram-v2
  [*] --> booked: public page, staff, phone or your AI agent (availability checked)
  booked --> confirmed: guest confirms or a person confirms
  booked --> late: plain code at the grace
  confirmed --> late: plain code at the grace
  late --> no_show: prompt after 30 minutes, a person marks it
  booked --> seated: Seat (check opened on its tables)
  confirmed --> seated: Seat
  late --> seated: Seat
  seated --> finished: check.closed
  booked --> cancelled: guest or a person
  confirmed --> cancelled: guest or a person
```
A delivery order:
```mermaid
stateDiagram-v2
  [*] --> new: webhook verified, check created at the channel price level
  new --> accepted: a person or auto accept (no problems)
  new --> rejected: a person (check voided, platform told)
  accepted --> preparing: check.fired
  preparing --> ready: order.ready (platform told from the outbox)
  ready --> picked_up: handed over or paid (check closed with the channel tender)
  ready --> delivered: platform says delivered
  accepted --> cancelled: platform cancels (check voided)
  preparing --> cancelled: platform cancels (check voided)
```
A purchase order:
```mermaid
stateDiagram-v2
  [*] --> draft: Draft order (a person, or your AI agent on order_draft)
  draft --> approved: orders.approve (a person; from your AI agent a proposal, automatic under the ceiling)
  approved --> sent: Send (order_send: your AI agent sends by email or WhatsApp, orders.mark-sent)
  sent --> partial: receiving with discrepancies and a credit request
  sent --> received: everything received
  partial --> received: the rest arrives
  partial --> closed: closed short
  draft --> cancelled: a person
  received --> [*]: invoice read, matched and posted (price alerts, cost and margin)
```
A schedule week:
```mermaid
stateDiagram-v2
  [*] --> draft: shifts added, last week copied or schedule_draft by your AI agent
  draft --> draft: warnings from the labour rules, labour strip against the forecast
  draft --> published: Publish (people in the old and new snapshot told)
  published --> published: swaps and pick-ups approved, changes marked
  published --> worked: time clock punches, missed clock-outs and overtime risks
  worked --> approved: timesheets approved
  approved --> exported: payroll CSV, tip runs approved and exported
```
A proposal:
```mermaid
stateDiagram-v2
  [*] --> pending: your AI agent calls a propose op (checked first)
  pending --> accepted: proposals.accept (changes run as the person)
  pending --> partial: some changes stale or failed
  pending --> dismissed: proposals.dismiss
  pending --> withdrawn: proposals.withdraw or superseded
  pending --> expired: 14 days
  accepted --> undone: proposals.undo (7 days)
```
A device:
```mermaid
stateDiagram-v2
  [*] --> unpaired: devices.add (code 15 min)
  unpaired --> paired: devices.pair or devices.pair-here
  paired --> locked: no person
  locked --> person_in: devices.unlock (PIN)
  person_in --> locked: Switch, idle auto-lock or archive
  paired --> removed: devices.remove
```

## Operations Design
| Operation | Module | Entity | appliesWhen | Params | Flags |
| --- | --- | --- | --- | --- | --- |
| agent.ask-end | agent | none | none | job: string!, record: string!, reason: string!, full: boolean | none |
| agent.triggers | agent | none | none | none | readOnly |
| allergens.list | allergens | none | none | outlet: string, list: string | readOnly |
| allergens.matrix | allergens | none | none | outlet: string, drafts: boolean | readOnly |
| app.guide | app | none | none | topic: string | readOnly |
| app.shell | app | none | none | outlet: string | readOnly |
| app.status | app | none | none | none | readOnly |
| approve.reasons | approve | none | none | rule: string | readOnly |
| approve.rules | approve | none | none | none | readOnly |
| areas.list | areas | none | none | outlet: string, all: boolean | readOnly |
| audit.list | audit | none | none | outlet: string, actor: enum, who: string, op: string, collection: string, record: string, q: string, from: string, to: string, limit: number, offset: number | readOnly |
| auth.me | auth | none | none | none | readOnly |
| availability.get | availability | none | none | staff: string | readOnly |
| availability.list | availability | none | none | outlet: string | readOnly |
| board.orders | board | none | none | outlet: string | readOnly |
| booking-settings.get | booking-settings | none | none | outlet: string | readOnly |
| booking-shifts.blocks | booking-shifts | none | none | outlet: string, from: string, to: string | readOnly |
| booking-shifts.list | booking-shifts | none | none | outlet: string | readOnly |
| bookings.availability | bookings | none | none | outlet: string, day: string!, party: number!, time: string, from: string, to: string, mode: enum, exclude: string, slug: string | readOnly |
| bookings.confirm | bookings | none | none | booking: string!, full: boolean | none |
| bookings.create | bookings | none | none | outlet: string, day: string!, time: string!, party: number!, name: string!, phone: string, email: string, guest: string, tables: string, source: enum, note: string, occasion: enum, allergies: string, keep_allergies: boolean, force: boolean, full: boolean | none |
| bookings.day | bookings | none | none | outlet: string, day: string | readOnly |
| bookings.get | bookings | none | none | booking: string! | readOnly |
| bookings.list | bookings | none | none | outlet: string, from: string, to: string, status: enum, q: string, limit: number | readOnly |
| bookings.note | bookings | none | none | booking: string!, note: string, occasion: enum, allergies: string, full: boolean | none |
| bookings.stats | bookings | none | none | outlet: string, from: string, to: string | readOnly |
| bookings.update | bookings | none | none | booking: string!, day: string, time: string, party: number, tables: string, name: string, phone: string, email: string, note: string, occasion: string, allergies: string, force: boolean, why: string, full: boolean | none |
| bookings.week | bookings | none | none | outlet: string | readOnly |
| campaigns.audience | campaigns | none | none | outlet: string, channel: string, audience: string, body: string, subject: string | readOnly |
| campaigns.cancel | campaigns | none | none | campaign: string!, full: boolean | none |
| campaigns.delete | campaigns | none | none | campaign: string!, confirm: boolean, full: boolean | destructive |
| campaigns.get | campaigns | none | none | campaign: string! | readOnly |
| campaigns.list | campaigns | none | none | status: string, limit: number, offset: number | readOnly |
| campaigns.save | campaigns | none | none | campaign: string, outlet: string, name: string, channel: string, audience: string, subject: string, body: string, offer: string, full: boolean | none |
| campaigns.send | campaigns | none | none | campaign: string!, at: string, why: string, full: boolean, result: string | none |
| campaigns.slow-shifts | campaigns | none | none | none | readOnly |
| categories.add | categories | none | none | name: string!, icon: string, station: string, course: string, outlet: string, full: boolean | none |
| categories.list | categories | none | none | outlet: string | readOnly |
| categories.reorder | categories | none | none | categories: string!, full: boolean | none |
| categories.update | categories | none | none | category: string!, active: boolean, name: string, icon: string, station: string, course: string, outlet: string, full: boolean | none |
| catering.add | catering | none | none | outlet: string, name: string!, phone: string, email: string, day: string, guests: number, budget: number, note: string, full: boolean | none |
| catering.get | catering | none | none | lead: string! | readOnly |
| catering.list | catering | none | none | status: string, limit: number, offset: number | readOnly |
| catering.update | catering | none | none | lead: string!, name: string, phone: string, email: string, day: string, guests: number, budget: number, note: string, status: string, quote: string, full: boolean, result: string | none |
| certificates.file | certificates | none | none | certificate: string!, download: boolean | readOnly |
| certificates.list | certificates | none | none | outlet: string, staff: string, state: enum, archived: boolean | readOnly |
| certificates.save | certificates | none | none | certificate: string, outlet: string, staff: string, kind: string, name: string, number: string, issuer: string, issued: string, expires: string, note: string, path: string, full: boolean | none |
| channel-orders.add | channel-orders | none | none | channel: string!, lines: string!, external_id: string, display_id: string, mode: enum, name: string, phone: string, note: string, due_at: string, paid: boolean, full: boolean | none |
| channel-orders.get | channel-orders | none | none | order: string! | readOnly |
| channel-orders.incoming | channel-orders | none | none | outlet: string | readOnly |
| channel-orders.list | channel-orders | none | none | outlet: string, show: enum, day: string, channel: string, limit: number | readOnly |
| channels.get | channels | none | none | channel: string! | readOnly |
| channels.list | channels | none | none | outlet: string | readOnly |
| channels.menu | channels | none | none | channel: string! | readOnly |
| channels.providers | channels | none | none | none | readOnly |
| channels.publish | channels | none | none | channel: string!, note: string, why: string, full: boolean | none |
| channels.publish-done | channels | none | none | channel: string!, result: enum, note: string, full: boolean | none |
| channels.strip | channels | none | none | outlet: string | readOnly |
| channels.sync-now | channels | none | none | channel: string!, full: boolean | none |
| channels.update | channels | none | none | channel: string!, name: string, prep_min: number, throttle: number, auto_accept: boolean, auto_fire: boolean, price_level: enum, menus: string, commission_bp: number, order_fee_minor: number, hours: string, tender: string, options: string, settings: string, active: boolean, expected_version: number, why: string, full: boolean | none |
| checklists.get | checklists | none | none | checklist: string! | readOnly |
| checklists.list | checklists | none | none | outlet: string, status: enum | readOnly |
| checklists.save | checklists | none | none | checklist: string, outlet: string, name: string, kind: enum, due: string, days: string, items: string, note: string, status: enum, full: boolean | none |
| checklists.starters | checklists | none | none | outlet: string | readOnly |
| checks.add-lines | checks | none | none | check: string!, lines: string!, seat: number, course: string, hold: boolean, expected_version: number, full: boolean | none |
| checks.allergy | checks | none | none | check: string!, line: string, seat: number, codes: string, note: string, save_to_guest: boolean, expected_version: number, full: boolean | none |
| checks.get | checks | none | none | check: string, number: number, day: string, outlet: string, full: boolean | readOnly |
| checks.list | checks | none | none | outlet: string, status: enum, day: string, staff: string, table: string, mode: string, q: string, limit: number, offset: number | readOnly |
| checks.open | checks | none | none | outlet: string, mode: enum, table: string, covers: number, name: string, channel: string, source: enum, external_ref: string, guest: string, booking: string, note: string, lines: string, another: boolean, full: boolean | none |
| checks.remove-line | checks | none | none | check: string!, line: string!, expected_version: number, full: boolean | none |
| clock.board | clock | none | none | outlet: string | readOnly |
| clock.punches | clock | none | none | outlet: string, staff: string, from: string, to: string | readOnly |
| clock.state | clock | none | none | outlet: string | readOnly |
| consent.reply | consent | none | none | text: string!, channel: string, guest: string, phone: string, full: boolean | none |
| consent.revoke | consent | none | none | guest: string!, channel: string!, purpose: string!, source: string, outlet: string, full: boolean | none |
| countries.get | countries | none | none | code: string! | readOnly |
| countries.list | countries | none | none | none | readOnly |
| counts.get | counts | none | none | count: string! | readOnly |
| counts.list | counts | none | none | outlet: string, status: string, limit: number | readOnly |
| counts.start | counts | none | none | outlet: string, name: string, areas: string, blind: boolean, full: boolean | none |
| courses.add | courses | none | none | name: string!, code: string, sort: number, why: string, full: boolean | none |
| courses.list | courses | none | none | none | readOnly |
| courses.update | courses | none | none | course: string!, name: string, sort: number, why: string, full: boolean | none |
| days.briefing-save | days | none | none | day: string!, text: string!, full: boolean, result: string | none |
| days.current | days | none | none | outlet: string | readOnly |
| days.get | days | none | none | day: string, outlet: string | readOnly |
| days.list | days | none | none | outlet: string, limit: number, offset: number | readOnly |
| devices.list | devices | none | none | outlet: string | readOnly |
| discounts.list | discounts | none | none | outlet: string, all: boolean | readOnly |
| eighty-six.clear | eighty-six | none | none | item: string, option: string, outlet: string, why: string, full: boolean | none |
| eighty-six.list | eighty-six | none | none | outlet: string, with_items: boolean | readOnly |
| eighty-six.set | eighty-six | none | none | item: string, option: string, back: enum, at: string, reason: string, outlet: string, why: string, full: boolean | none |
| einvoices.get | einvoices | none | none | einvoice: string! | readOnly |
| einvoices.list | einvoices | none | none | outlet: string, month: string | readOnly |
| einvoices.prepare | einvoices | none | none | outlet: string, month: string, full: boolean | none |
| einvoices.refresh | einvoices | none | none | outlet: string, full: boolean | none |
| einvoices.request-get | einvoices | none | none | token: string! | readOnly |
| engineering.note | engineering | none | none | item: string!, note: string!, full: boolean, result: string | none |
| engineering.report | engineering | none | none | outlet: string, from: string, to: string, category: string | readOnly |
| exceptions.get | exceptions | none | none | exception: string! | readOnly |
| exceptions.list | exceptions | none | none | outlet: string, day: string, from: string, to: string, staff: string, kind: enum, over: boolean, limit: number, offset: number | readOnly |
| exceptions.note | exceptions | none | none | exception: string!, note: string!, full: boolean, result: string | none |
| feedback.get | feedback | none | none | feedback: string! | readOnly |
| feedback.list | feedback | none | none | outlet: string, from: string, to: string, filter: string, limit: number, offset: number | readOnly |
| feedback.recovery-draft | feedback | none | none | feedback: string!, message: string!, offer: number, offer_name: string, channel: string, full: boolean, result: string | none |
| feedback.recovery-send | feedback | none | none | feedback: string!, why: string, full: boolean | none |
| feedback.resolve | feedback | none | none | feedback: string!, note: string, full: boolean | none |
| fiscal.journal | fiscal | none | none | outlet: string, state: enum, limit: number, offset: number | readOnly |
| fiscal.period | fiscal | none | none | period: string, outlet: string, month: string | readOnly |
| fiscal.period-save | fiscal | none | none | period: string, outlet: string, month: string, items: string!, summary: string, full: boolean, result: string | none |
| fiscal.periods | fiscal | none | none | outlet: string | readOnly |
| fiscal.status | fiscal | none | none | outlet: string | readOnly |
| floor.items | floor | none | none | outlet: string, area: string | readOnly |
| floor.live | floor | none | none | outlet: string, area: string, full: boolean | readOnly |
| floor.prefs | floor | none | none | outlet: string | readOnly |
| guests.attach | guests | none | none | check: string!, guest: string, full: boolean | none |
| guests.find | guests | none | none | q: string, phone: string, email: string, name: string, outlet: string | readOnly |
| guests.get | guests | none | none | guest: string! | readOnly |
| guests.list | guests | none | none | q: string, segment: string, tag: string, outlet: string, sort: string, limit: number, offset: number | readOnly |
| guests.merge | guests | none | none | keep: string!, merge: string!, why: string, full: boolean | none |
| guests.note | guests | none | none | guest: string!, text: string, append: boolean, full: boolean | none |
| guests.tag | guests | none | none | guest: string!, add: string, remove: string, full: boolean | none |
| guests.update | guests | none | none | guest: string!, name: string, phone: string, email: string, birthday: string, anniversary: string, language: string, allergies: string, diets: string, vip: boolean, why: string, full: boolean | none |
| guests.upsert | guests | none | none | name: string, phone: string, email: string, outlet: string, source: string, full: boolean | none |
| guests.visits | guests | none | none | guest: string!, limit: number, offset: number | readOnly |
| haccp.context | haccp | none | none | outlet: string | readOnly |
| haccp.get | haccp | none | none | outlet: string, plan: string | readOnly |
| haccp.history | haccp | none | none | outlet: string | readOnly |
| haccp.save | haccp | none | none | outlet: string, points: string, standard: boolean, note: string, full: boolean, result: string | none |
| holidays.list | holidays | none | none | outlet: string, from: string, to: string | readOnly |
| home.today | home | none | none | outlet: string | readOnly |
| imports.list | imports | none | none | kind: string, limit: number | readOnly |
| inbox.list | inbox | none | none | view: enum | readOnly |
| inbox.route | inbox | none | none | request: string!, op: string, role: string, member: string, record: string, asked_by: string, link: string, full: boolean | none |
| invoices.fail | invoices | none | none | invoice: string!, reason: string!, full: boolean, result: string | none |
| invoices.file | invoices | none | none | invoice: string! | readOnly |
| invoices.get | invoices | none | none | invoice: string! | readOnly |
| invoices.list | invoices | none | none | outlet: string, status: string, limit: number | readOnly |
| invoices.match | invoices | none | none | invoice: string!, lines: string, supplier: string, order: string, full: boolean | none |
| invoices.post | invoices | none | none | invoice: string!, receive: boolean, why: string, full: boolean | none |
| invoices.read | invoices | none | none | invoice: string!, lines: string, number: string, day: string, supplier: string, order: string, total: number, full: boolean, result: string | none |
| invoices.upload | invoices | none | none | outlet: string, supplier: string, order: string, note: string, path: string, full: boolean | none |
| items.add | items | none | none | name: string!, category: string!, price: number, prices: string, description: string, kitchen_name: string, tax_class: string, station: string, course: string, prep_min: number, allergens: string, diets: string, plu: string, barcode: string, channels: string, modifier_groups: string, outlets: string, outlet_prices: string, favourite: boolean, outlet: string, status: enum, import: string, full: boolean | none |
| items.change | items | none | none | item: string!, name: string, category: string, price: number, prices: string, description: string, kitchen_name: string, tax_class: string, station: string, course: string, prep_min: number, allergens: string, diets: string, plu: string, barcode: string, channels: string, modifier_groups: string, outlets: string, outlet_prices: string, favourite: boolean, outlet: string, why: string, full: boolean | none |
| items.duplicate | items | none | none | item: string!, name: string, full: boolean | none |
| items.get | items | none | none | item: string!, outlet: string | readOnly |
| items.list | items | none | none | status: enum, category: string, q: string, import: string, agent_made: boolean, outlet: string, limit: number, offset: number | readOnly |
| items.photo | items | none | none | item: string! | readOnly |
| items.publish | items | none | none | items: string, item: string, why: string, full: boolean | none |
| items.reorder | items | none | none | category: string!, items: string!, full: boolean | none |
| items.restore | items | none | none | items: string, item: string, full: boolean | none |
| items.set-photo | items | none | none | item: string!, path: string, remove: boolean, full: boolean | none |
| items.unpublish | items | none | none | items: string, item: string, why: string, full: boolean | none |
| items.update | items | none | none | item: string!, name: string, category: string, price: number, prices: string, description: string, kitchen_name: string, tax_class: string, station: string, course: string, prep_min: number, allergens: string, diets: string, plu: string, barcode: string, channels: string, modifier_groups: string, outlets: string, outlet_prices: string, favourite: boolean, outlet: string, full: boolean | none |
| journeys.list | journeys | none | none | none | readOnly |
| kitchen.all-day | kitchen | none | none | outlet: string, station: string | readOnly |
| kitchen.board | kitchen | none | none | outlet: string, station: string, view: enum, rush: boolean | readOnly |
| kitchen.check | kitchen | none | none | check: string! | readOnly |
| kitchen.overview | kitchen | none | none | outlet: string | readOnly |
| kitchen.recent | kitchen | none | none | outlet: string, station: string, view: enum | readOnly |
| kitchen.settings | kitchen | none | none | outlet: string | readOnly |
| kitchen.ticket | kitchen | none | none | ticket: string! | readOnly |
| kitchen.times | kitchen | none | none | outlet: string, from: string, to: string | readOnly |
| labels.get | labels | none | none | batch: string, ids: string | readOnly |
| labels.list | labels | none | none | outlet: string, limit: number | readOnly |
| labels.preview | labels | none | none | outlet: string, stock_item: string, recipe: string, shelf_life: string, hours: number, basis: enum, storage: string, made_at: string | readOnly |
| labels.shelf-life-save | labels | none | none | shelf_life: string, stock_item: string, recipe: string, hours: number, days: number, basis: enum, storage: string, note: string, full: boolean | none |
| labels.shelf-lives | labels | none | none | outlet: string, q: string, with_life: boolean | readOnly |
| labour.cost | labour | none | none | outlet: string, from: string, to: string | readOnly |
| labour.report | labour | none | none | outlet: string, from: string, to: string, period: enum, week_start: number, compare: boolean | readOnly |
| labour.settings | labour | none | none | outlet: string | readOnly |
| labour.today | labour | none | none | outlet: string | readOnly |
| loyalty.balance | loyalty | none | none | guest: string! | readOnly |
| loyalty.moves | loyalty | none | none | guest: string!, limit: number, offset: number | readOnly |
| loyalty.program | loyalty | none | none | none | readOnly |
| loyalty.program-save | loyalty | none | none | name: string, active: boolean, earn: string, earn_rate: number, tiers: string, rewards: string, birthday_reward: string, outlets: string, why: string, full: boolean | none |
| members.get | members | none | none | member: string! | readOnly |
| members.list | members | none | none | q: string, status: enum, role: string, limit: number, offset: number | readOnly |
| menu-imports.add | menu-imports | none | none | note: string, path: string, outlet: string, full: boolean | none |
| menu-imports.fail | menu-imports | none | none | import: string!, reason: string!, full: boolean, result: string | none |
| menu-imports.file | menu-imports | none | none | import: string! | readOnly |
| menu-imports.finish | menu-imports | none | none | import: string!, summary: string!, full: boolean, result: string | none |
| menu-imports.get | menu-imports | none | none | import: string! | readOnly |
| menu-imports.list | menu-imports | none | none | status: enum, limit: number | readOnly |
| menu-imports.start | menu-imports | none | none | import: string!, full: boolean | none |
| menu.grid | menu | none | none | outlet: string, mode: enum, channel: string, at: string, q: string, fields: string | readOnly |
| menu.import-check | menu | none | none | csv: string, path: string, outlet: string, full: boolean | none |
| menu.import-csv | menu | none | none | csv: string, path: string, outlet: string, full: boolean | none |
| menu.line | menu | none | none | item: string!, mods: string, outlet: string, mode: enum, channel: string, at: string | readOnly |
| menu.state | menu | none | none | outlet: string, fields: string, q: string | readOnly |
| menus.add | menus | none | none | name: string!, channels: string, windows: string, categories: string, active: boolean, sort: number, outlet: string, why: string, full: boolean | none |
| menus.list | menus | none | none | outlet: string | readOnly |
| menus.update | menus | none | none | menu: string!, name: string, channels: string, windows: string, categories: string, active: boolean, sort: number, why: string, full: boolean | none |
| messages.list | messages | none | none | guest: string, campaign: string, status: string, channel: string, purpose: string, limit: number, offset: number | readOnly |
| messages.preview | messages | none | none | text: string!, channel: string, purpose: string, subject: string, outlet: string, guest: string | readOnly |
| messages.settings | messages | none | none | none | readOnly |
| modifiers.add-group | modifiers | none | none | name: string!, kitchen_name: string, min: number, max: number, free: number, options: string, outlet: string, full: boolean | none |
| modifiers.change | modifiers | none | none | group: string!, name: string, kitchen_name: string, min: number, max: number, free: number, options: string, outlet: string, why: string, full: boolean | none |
| modifiers.list | modifiers | none | none | none | readOnly |
| modifiers.reorder | modifiers | none | none | groups: string!, full: boolean | none |
| modifiers.update-group | modifiers | none | none | group: string!, name: string, kitchen_name: string, min: number, max: number, free: number, options: string, outlet: string, full: boolean | none |
| notifications.list | notifications | none | none | unread: boolean, limit: number, offset: number | readOnly |
| online.save | online | none | none | outlet: string, public: string, payment: string, why: string, full: boolean | none |
| online.settings | online | none | none | outlet: string | readOnly |
| orders.approve | orders | none | none | order: string!, why: string, full: boolean | none |
| orders.draft | orders | none | none | supplier: string!, outlet: string, lines: string, note: string, expected: string, full: boolean, result: string | none |
| orders.get | orders | none | none | order: string! | readOnly |
| orders.list | orders | none | none | outlet: string, status: string, supplier: string, limit: number, offset: number | readOnly |
| orders.mark-sent | orders | none | none | order: string!, via: enum, note: string, full: boolean, result: string | none |
| orders.send | orders | none | none | order: string!, note: string, why: string, full: boolean | none |
| orders.update | orders | none | none | order: string!, lines: string, note: string, expected: string, full: boolean | none |
| outlet-packs.check | outlet-packs | none | none | outlet: string, option: enum!, day: string, scope: string | readOnly |
| outlet-packs.get | outlet-packs | none | none | outlet: string | readOnly |
| outlet-packs.preview | outlet-packs | none | none | outlet: string, pack: string, from: string | readOnly |
| outlet-packs.resolve | outlet-packs | none | none | outlet: string, domain: enum!, day: string | readOnly |
| outlets.get | outlets | none | none | outlet: string | readOnly |
| outlets.list | outlets | none | none | none | readOnly |
| packs.checked | packs | none | none | pack: string!, changed: enum, note: string!, full: boolean, result: string | none |
| packs.draft | packs | none | none | body: string!, pack: string, note: string, full: boolean, result: string | none |
| packs.get | packs | none | none | pack: string! | readOnly |
| packs.list | packs | none | none | country: string, status: enum, level: enum | readOnly |
| packs.test | packs | none | none | pack: string!, full: boolean | none |
| payouts.adjust | payouts | none | none | payout: string!, kind: enum, amount: number!, note: string!, line: number, why: string, full: boolean | none |
| payouts.dispute | payouts | none | none | payout: string!, line: number!, reason: string, amount: number, withdraw: boolean, full: boolean | none |
| payouts.file | payouts | none | none | payout: string! | readOnly |
| payouts.finish | payouts | none | none | payout: string!, note: string, full: boolean, result: string | none |
| payouts.get | payouts | none | none | payout: string! | readOnly |
| payouts.import | payouts | none | none | channel: string!, csv: string, path: string, mapping: string!, filename: string, period_from: string, period_to: string, full: boolean | none |
| payouts.list | payouts | none | none | outlet: string, channel: string, limit: number | readOnly |
| payouts.match | payouts | none | none | payout: string!, matches: string!, full: boolean | none |
| payouts.preview | payouts | none | none | channel: string!, csv: string, path: string, full: boolean | none |
| payouts.summary | payouts | none | none | outlet: string, from: string, to: string | readOnly |
| prep.make | prep | none | none | outlet: string, day: string, full: boolean | none |
| prep.today | prep | none | none | outlet: string, day: string | readOnly |
| price-windows.add | price-windows | none | none | name: string!, days: string, from: string, to: string, pct: number, amount: number, categories: string, items: string, levels: string, active: boolean, outlet: string, why: string, full: boolean | none |
| price-windows.list | price-windows | none | none | outlet: string | readOnly |
| price-windows.update | price-windows | none | none | window: string!, name: string, days: string, from: string, to: string, pct: number, amount: number, categories: string, items: string, levels: string, active: boolean, why: string, full: boolean | none |
| proposals.create | proposals | none | none | title: string, why: string, outlet: string, items: string!, full: boolean | none |
| proposals.get | proposals | none | none | proposal: string! | readOnly |
| proposals.list | proposals | none | none | status: enum, kind: string, limit: number, offset: number | readOnly |
| proposals.withdraw | proposals | none | none | proposal: string!, full: boolean | none |
| qr.calls | qr | none | none | outlet: string | readOnly |
| qr.get | qr | none | none | table: string! | readOnly |
| qr.list | qr | none | none | outlet: string | readOnly |
| qr.make | qr | none | none | outlet: string, table: string, full: boolean | none |
| questions.answer | questions | none | none | question: string!, answer: string!, full: boolean, result: string | none |
| questions.get | questions | none | none | question: string! | readOnly |
| questions.list | questions | none | none | status: enum, everyone: boolean, limit: number, offset: number | readOnly |
| reach.summary | reach | none | none | outlet: string | readOnly |
| receiving.get | receiving | none | none | receipt: string! | readOnly |
| receiving.list | receiving | none | none | outlet: string, credit: string, limit: number | readOnly |
| recipes.change | recipes | none | none | recipe: string!, lines: string, yield_qty: number, yield_unit: string, cooking_yield_pct: number, note: string, outlet: string, why: string, full: boolean, result: string | none |
| recipes.get | recipes | none | none | item: string, stock_item: string, recipe: string, name: string, outlet: string | readOnly |
| recipes.list | recipes | none | none | outlet: string, q: string | readOnly |
| recipes.option-save | recipes | none | none | option: string!, stock_item: string, recipe: string, qty: number, unit: string, clear: boolean, why: string, full: boolean | none |
| recipes.options | recipes | none | none | none | readOnly |
| recipes.preview | recipes | none | none | item: string, stock_item: string, recipe: string, name: string, lines: string, yield_qty: number, yield_unit: string, cooking_yield_pct: number, note: string, outlet: string | readOnly |
| recipes.publish | recipes | none | none | recipe: string!, why: string, full: boolean | none |
| recipes.save | recipes | none | none | item: string, stock_item: string, recipe: string, name: string, lines: string, yield_qty: number, yield_unit: string, cooking_yield_pct: number, note: string, outlet: string, status: enum, full: boolean, result: string | none |
| register.settings | register | none | none | outlet: string | readOnly |
| register.state | register | none | none | outlet: string, check: string | readOnly |
| reports.day | reports | none | none | outlet: string, day: string | readOnly |
| reports.exceptions | reports | none | none | outlet: string, period: enum, day: string, from: string, to: string, compare: boolean, week_start: number, kind: enum, staff: string, reason: string, over: boolean, limit: number | readOnly |
| reports.kitchen | reports | none | none | outlet: string, period: enum, day: string, from: string, to: string, compare: boolean, week_start: number, station: string | readOnly |
| reports.sales | reports | none | none | outlet: string, period: enum, day: string, from: string, to: string, compare: boolean, week_start: number, by: enum, hour: number, weekday: number, mode: enum, staff: string, tender: string, category: string, item: string | readOnly |
| reports.tax | reports | none | none | outlet: string, period: enum, day: string, from: string, to: string, compare: boolean, week_start: number | readOnly |
| reports.z-history | reports | none | none | outlet: string, period: enum, day: string, from: string, to: string, compare: boolean, week_start: number | readOnly |
| reviews.approve-reply | reviews | none | none | review: string!, text: string, why: string, full: boolean | none |
| reviews.get | reviews | none | none | review: string! | readOnly |
| reviews.import | reviews | none | none | source: string!, items: string!, full: boolean, result: string | none |
| reviews.list | reviews | none | none | outlet: string, source: string, status: string, rating_max: number, limit: number, offset: number | readOnly |
| reviews.reply-draft | reviews | none | none | review: string!, text: string!, full: boolean, result: string | none |
| reviews.reply-posted | reviews | none | none | review: string!, url: string, failed: string, full: boolean, result: string | none |
| reviews.source-save | reviews | none | none | source: string, outlet: string, platform: string, name: string, public_url: string, listing_url: string, active: boolean, why: string, full: boolean | none |
| reviews.sources | reviews | none | none | outlet: string | readOnly |
| roles.list | roles | none | none | none | readOnly |
| roster.add | roster | none | none | outlet: string, staff: string, role: string, day: string!, start: string!, end: string!, break_min: number, station: string, note: string, full: boolean | none |
| roster.get | roster | none | none | shift: string! | readOnly |
| roster.remove | roster | none | none | shift: string!, full: boolean | none |
| roster.update | roster | none | none | shift: string!, staff: string, role: string, day: string, start: string, end: string, break_min: number, station: string, note: string, full: boolean | none |
| roster.update-many | roster | none | none | shifts: string!, full: boolean | none |
| runs.get | runs | none | none | run: string! | readOnly |
| runs.list | runs | none | none | outlet: string, from: string, to: string, status: enum, checklist: string, limit: number | readOnly |
| runs.photo | runs | none | none | run: string!, name: string! | readOnly |
| safety.records | safety | none | none | outlet: string, from: string, to: string | readOnly |
| safety.rules | safety | none | none | outlet: string, country: string | readOnly |
| safety.settings | safety | none | none | outlet: string | readOnly |
| safety.today | safety | none | none | outlet: string | readOnly |
| sales.get | sales | none | none | sale: string! | readOnly |
| sales.list | sales | none | none | outlet: string, day: string, q: string, training: boolean, limit: number, offset: number | readOnly |
| sales.receipt | sales | none | none | sale: string! | readOnly |
| sales.verify | sales | none | none | outlet: string | readOnly |
| schedule.clear | schedule | none | none | outlet: string, week: string, confirm: boolean, full: boolean | destructive |
| schedule.copy | schedule | none | none | outlet: string, week: string, from: string, full: boolean | none |
| schedule.draft-done | schedule | none | none | outlet: string, week: string, note: string!, full: boolean, result: string | none |
| schedule.forecast-set | schedule | none | none | outlet: string, day: string!, sales: number, full: boolean | none |
| schedule.week | schedule | none | none | outlet: string, week: string, shifts: boolean, day: string, staff: string | readOnly |
| search.query | search | none | none | q: string!, limit: number | readOnly |
| sections.list | sections | none | none | outlet: string | readOnly |
| settings.get | settings | none | none | none | readOnly |
| shifts.current | shifts | none | none | outlet: string | readOnly |
| shifts.get | shifts | none | none | shift: string! | readOnly |
| shifts.list | shifts | none | none | outlet: string, day: string, status: enum, limit: number, offset: number | readOnly |
| shifts.x | shifts | none | none | shift: string | readOnly |
| staff.get | staff | none | none | staff: string! | readOnly |
| staff.list | staff | none | none | outlet: string, role: string, active: enum | readOnly |
| staff.photo | staff | none | none | staff: string! | readOnly |
| stations.add | stations | none | none | name: string!, kind: enum, print: boolean, sort: number, outlet: string, why: string, full: boolean | none |
| stations.list | stations | none | none | outlet: string, all: boolean | readOnly |
| stations.update | stations | none | none | station: string!, name: string, kind: enum, print: boolean, sort: number, why: string, full: boolean | none |
| stock-edit.add | stock-edit | none | none | name: string!, kind: enum, category: string, count_unit: string!, units: string, density: number, yield_pct: number, cost: number, price: number, per_qty: number, per_unit: string, storage: string, allergens: string, notes: string, auto86: boolean, outlet: string, par: number, reorder_at: number, supplier: string, pack: string, pack_qty: number, pack_unit: string, supplier_price: number, sku: string, why: string, full: boolean | none |
| stock-edit.adjust | stock-edit | none | none | item: string!, qty: number!, unit: string, reason: string!, outlet: string, why: string, full: boolean | none |
| stock-edit.shelf-order | stock-edit | none | none | items: string!, storage: string, full: boolean | none |
| stock-edit.update | stock-edit | none | none | item: string!, clear_par: boolean, name: string, kind: enum, category: string, count_unit: string, units: string, density: number, yield_pct: number, cost: number, price: number, per_qty: number, per_unit: string, storage: string, allergens: string, notes: string, auto86: boolean, outlet: string, par: number, reorder_at: number, why: string, full: boolean | none |
| stock.home | stock | none | none | outlet: string | readOnly |
| stock.item | stock | none | none | item: string!, outlet: string | readOnly |
| stock.items | stock | none | none | outlet: string, q: string, kind: string, category: string, storage: string, below: boolean, archived: boolean, limit: number, offset: number | readOnly |
| stock.moves | stock | none | none | item: string, outlet: string, kind: string, from: string, to: string, limit: number | readOnly |
| stock.overview | stock | none | none | outlet: string, days: number | readOnly |
| stock.refund-lines | stock | none | none | sale: string! | readOnly |
| stock.reorder | stock | none | none | outlet: string | readOnly |
| stock.settings | stock | none | none | none | readOnly |
| suppliers.add | suppliers | none | none | name: string!, contact: string, phone: string, email: string, whatsapp: string, order_channel: enum, lead_days: number, order_days: string, min_order: number, terms: string, notes: string, full: boolean | none |
| suppliers.get | suppliers | none | none | supplier: string!, outlet: string | readOnly |
| suppliers.item-save | suppliers | none | none | supplier: string!, item: string!, sku: string, supplier_name: string, pack: string, pack_qty: number, pack_unit: string, price: number, preferred: boolean, why: string, full: boolean | none |
| suppliers.list | suppliers | none | none | outlet: string, archived: boolean | readOnly |
| suppliers.update | suppliers | none | none | supplier: string!, name: string, contact: string, phone: string, email: string, whatsapp: string, order_channel: enum, lead_days: number, order_days: string, min_order: number, terms: string, notes: string, full: boolean | none |
| swaps.list | swaps | none | none | outlet: string, open: boolean | readOnly |
| tables.get | tables | none | none | table: string!, outlet: string | readOnly |
| tables.list | tables | none | none | outlet: string, area: string, state: enum | readOnly |
| tables.suggest | tables | none | none | covers: number!, outlet: string, area: string | readOnly |
| tax.classes | tax | none | none | none | readOnly |
| tax.list | tax | none | none | outlet: string, day: string | readOnly |
| team.me | team | none | none | outlet: string | readOnly |
| temps.logs | temps | none | none | outlet: string, point: string, from: string, to: string, out_only: boolean | readOnly |
| temps.point-save | temps | none | none | point: string, outlet: string, name: string, kind: enum, min: number, max: number, unit: enum, every_min: number, note: string, active: boolean, full: boolean | none |
| temps.points | temps | none | none | outlet: string, all: boolean | readOnly |
| time-off.list | time-off | none | none | outlet: string, status: enum, from: string | readOnly |
| timesheets.get | timesheets | none | none | outlet: string, staff: string, from: string, to: string | readOnly |
| timesheets.period | timesheets | none | none | outlet: string, from: string, to: string, staff: string, detail: boolean | readOnly |
| tips.discard | tips | none | none | run: string!, confirm: boolean, full: boolean | destructive |
| tips.get | tips | none | none | run: string! | readOnly |
| tips.pool-save | tips | none | none | outlet: string, pool: string, name: string, method: enum, roles: string, sources: string, active: boolean, why: string, full: boolean | none |
| tips.pools | tips | none | none | outlet: string | readOnly |
| tips.preview | tips | none | none | pool: string!, from: string, to: string, amount: number | readOnly |
| tips.run | tips | none | none | pool: string!, from: string, to: string, amount: number, full: boolean | none |
| tips.runs | tips | none | none | outlet: string, limit: number | readOnly |
| transfers.list | transfers | none | none | outlet: string, limit: number | readOnly |
| transfers.send | transfers | none | none | outlet: string, to: string!, lines: string!, note: string, why: string, full: boolean | none |
| variance.report | variance | none | none | outlet: string, from_count: string, to_count: string, show: enum, limit: number, all: boolean | readOnly |
| waitlist.add | waitlist | none | none | outlet: string, name: string!, party: number!, phone: string, quote_min: number, note: string, full: boolean | none |
| waitlist.list | waitlist | none | none | outlet: string, day: string, all: boolean | readOnly |
| waitlist.quote | waitlist | none | none | outlet: string, party: number!, entry: string | readOnly |
| waste.list | waste | none | none | outlet: string, from: string, to: string | readOnly |
| waste.log | waste | none | none | item: string, dish: string, qty: number!, unit: string, reason: enum!, note: string, outlet: string, why: string, full: boolean | none |

