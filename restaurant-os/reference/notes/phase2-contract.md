# Phase 2 contract (guests and reach, bookings)

Binding for the phase 2 builders. Read BUILD_SPEC (sections 0, 2.3, 3.3.6, 8, 9) and the phase 1 notes first. Migration order (relations need their targets): **guests-reach `17400050xx` to `17400059xx` first, bookings `17400060xx` to `17400069xx` second** (this swaps the ranges in BUILD_SPEC 13; this file wins). Field types as phase1-contract.

## 1. Guests, consent, loyalty, messaging, feedback, reviews, campaigns (guests-reach builder)

| Collection | Fields |
|---|---|
| `guests` | name text, phone text (E.164), email text, birthday text (`MM-DD`, year optional), language text, allergies json `{ codes: [], note }`, diets json, tags json (staff tags), auto_tags json (read-only, computed), notes text, vip bool, visits num, spend_minor minor (business currency), first_visit day, last_visit day, no_shows num, outlets json, merged_into rel guests, source text, deleted bool (soft; hard delete purges personal fields), agent_asks json |
| `guest_consents` | guest rel, channel (`sms`,`whatsapp`,`email`), purpose (`marketing`,`feedback`), status (`granted`,`revoked`), at date, source text (where and how), proof text (IP or staff), outlet rel |
| `guest_visits` | guest rel, outlet rel, check rel, sale rel, day day, covers num, spend_minor minor, items json (top items), booking rel (filled by bookings from phase 2 when the check came from a booking) |
| `loyalty_programs` | name text, active bool, earn (`visit`,`spend`), earn_rate num (points per visit or per currency unit), tiers json `[{ name, min_points }]`, rewards json `[{ code, name, points, kind: 'amount'|'item', value_minor?, item? }]`, birthday_reward json, outlets json |
| `loyalty_moves` | guest rel, program rel, kind (`earn`,`redeem`,`adjust`,`expire`), points num, check rel, sale rel, staff rel, reason text, at date |
| `messages` | outlet rel, guest rel, channel, to text, purpose (`transactional`,`feedback`,`marketing`), template text, body text, status (`queued`,`sent`,`failed`,`blocked`), error text, provider text, provider_ref text, cost_minor minor, currency text, campaign rel, journey text, ref_collection text, ref_id text, sent_at date |
| `messaging_settings` | (one row) providers json: `email { mode: 'smtp' (PocketBase mailer) }`, `sms { provider: 'twilio'|'none', account, from }`, `whatsapp { provider: 'meta'|'none', phone_number_id, business_id }`; sealed keys (lib_seal); send window per outlet `{ from: hhmm, to: hhmm }`; per-channel cost estimates per country; monthly budget cap |
| `feedback` | outlet rel, guest rel, check rel, sale rel, token text (unique, unguessable), score num (1 to 5, null until answered), comment text, answered_at date, low bool, alerted bool, recovery_status (`none`,`drafted`,`sent`,`resolved`), agent_asks json |
| `review_sources` | outlet rel, platform text (`google`,`tripadvisor`,`yelp`,`thefork`,`tabelog`,`dianping`,`naver` and the country data's list), name text, public_url text (the guest-facing "leave a review" link), active bool, last_synced date, agent_asks json |
| `reviews` | source rel, outlet rel, platform text, ext_id text (unique per source), author text, rating num, text text, posted_at date, reply_draft text, reply_status (`none`,`drafted`,`approved`,`posted`), reply_posted_at date, guest rel (optional match), agent_asks json |
| `journeys` | key (`first_visit`,`fourth_visit`,`birthday`,`lapsed`,`rebook`,`slow_shift`), active bool (all false by default), channel text, template text, settings json (delay, lapsed days, offer), outlets json |
| `campaigns` | outlet rel, name text, channel text, audience json (segment rules), template text, body text, offer json, status (`draft`,`proposed`,`scheduled`,`sending`,`sent`,`cancelled`), schedule_at date, estimate json `{ recipients, blocked_no_consent, cost_minor }`, sent json (counts), made_by text, agent_asks json |
| `slow_shifts` | outlet rel, day day, period text, booked_covers num, capacity num, fill_pct num, campaign rel, agent_asks json (plain code writes these; a `campaign_draft` fire happens once on creation when the switch is on) |
| `catering_leads` | outlet rel, name text, phone text, email text, day day, guests num, budget_minor minor, note text, status text, quote json, agent_asks json |

Adds to register's collection (via your migration): `checks.guest` (rel guests). Subscribes to `check.closed`: write the visit, update guest totals and auto-tags, earn loyalty, create the feedback row with a token when the guest has feedback consent (the e-receipt and printed receipt always carry the feedback link and the outlet's public review links: rule 0.4, never gated).

Contracts others call:
```
lib_guests.find(app, { phone?, email?, name? }) -> [guest]           // normalises phone by the outlet country
lib_guests.upsert(ctx, { name, phone, email, outlet, source }) -> guest
lib_guests.onCheckClosed(app, check, sale)
lib_messaging.send(app, { outlet, guest?, channel, to, purpose, template, vars, ref_collection?, ref_id?, campaign?, journey? }) -> message
   // purpose 'marketing' needs granted marketing consent for that channel; 'feedback' needs feedback consent; 'transactional' (booking confirmations,
   // reminders, table ready, receipts) needs none; outside the send window queues for the window start; providers 'none' -> status 'blocked' with error 'no_provider'
lib_messaging.costPreview(app, { outlet, channel, count }) -> { cost_minor, currency, per_message_minor }
lib_reach.publicLinks(app, outletId) -> [{ platform, name, url }]    // for receipts and the feedback page
```
Ops (fixed names others use): `guests.find` (GET, device), `guests.get`, `guests.upsert` (device), `guests.attach` (POST, device: attach a guest to a check), `loyalty.balance` (GET, device), `loyalty.redeem` (POST, device; turns a reward into a check discount through `lib_checks` with reason `loyalty`, approve not needed), `feedback.public` / `feedback.answer` (public, token), `reach.links` (GET, public by outlet slug).

## 2. Bookings and waitlist (bookings builder)

| Collection | Fields |
|---|---|
| `booking_shifts` | outlet rel, name text (Lunch, Dinner), days json, from hhmm, to hhmm, slot_min num (15), pacing json `{ default_covers, per_slot: { 'HH:MM': covers } }`, turn json `{ '1-2': min, '3-4': min, '5-6': min, '7+': min }`, max_party num, online bool, active bool, sort num |
| `booking_blocks` | outlet rel, day day, from hhmm, to hhmm, tables json, reason text (private event, closed) |
| `bookings` | outlet rel, guest rel, name text, phone text, email text, party num, day day, time hhmm, end hhmm, shift rel, tables json (floor_item ids, combinations allowed), status (`booked`,`confirmed`,`late`,`seated`,`finished`,`cancelled`,`no_show`), source (`phone`,`walk_in`,`online`,`agent`,`google`,`other`), note text, occasion text, allergies json, deposit json `{ policy, amount_minor, status: 'none'|'requested'|'taken'|'refunded'|'forfeited', ref }`, check rel checks, seated_at date, finished_at date, reminders json (sent times), quote_min num (waitlist), quoted_at date, ready_at date, agent_asks json |
| `waitlist` | outlet rel, guest rel, name text, phone text, party num, quote_min num, quoted_at date, status (`waiting`,`notified`,`seated`,`left`,`cancelled`), notified_at date, seated_at date, table rel, source (`walk_in`,`remote`), note text |
| `booking_settings` | outlet rel, policies json (deposit rules by party size or shift, cancellation window, late after min, no-show after min, reminder hours before (default 24 and 2), confirmation channel order), public json (booking page on/off, lead time, max days ahead, note to guests) |

Adds to other collections via your migration: `checks.booking` (rel bookings), `guest_visits.booking` already exists. Subscribes to `check.closed` (finish the booking, free the table timing), `check.opened` on a table with a booking arriving (offer to seat it).

Contracts:
```
lib_bookings.availability(app, outletId, { day, party, from?, to? }) -> [{ time, tables_free, covers_left, ok }]   // pacing, turn times, blocks, combos
lib_bookings.upcomingByTable(app, outletId, at) -> { <tableId>: { booking, time, name, party, status } }   // the floor shows 'reserved' within 60 min
lib_bookings.onCheckClosed(app, check)
```
Plain code (cron, never a trigger): confirmations at booking time, reminders at the policy hours, late and no-show prompts, waitlist "table ready" texts (through `lib_messaging.send` with purpose transactional), and the slow-shift records 48 hours ahead (`slow_shifts`, owned by guests-reach: write through `lib_reach.noteSlowShift(app, {...})`).
Ops (fixed): `bookings.availability` (GET, public for the booking page by outlet slug, rate-limited; also device), `bookings.create` (device; agent allow: phone and chat bookings land as `booked` with source `agent`), `bookings.update` (agent propose for moves), `bookings.seat` (device: opens a check on the tables through `lib_checks.create` with source booking), `bookings.cancel`, `bookings.no-show`, `bookings.day` (GET, device: the timeline read), `waitlist.*` (device), public `book.page` / `book.create` / `wait.join` / `wait.status` by outlet slug and token.

## 3. Cross-module edits authorised for phase 2
- bookings: replace the floor's `host` device view with the Host stand (timeline + live floor + waitlist) by removing the `host` entry from `pages/service/index.tsx` deviceViews and exporting your own; add the `reserved` state to `lib_floor.live` by calling `lib_bookings.upcomingByTable`.
- guests-reach: add the feedback and review links block to the register's receipt print view and e-receipt page (files under `pages/print/register/*` and the e-receipt page), and export `components/guests/GuestPicker.tsx` and `components/guests/LoyaltyPanel.tsx` for the register; the register wiring (a Guest button on the check header, loyalty in the pay screen, guest allergies flowing to the kitchen allergy chip) is done in a later integration pass, not by you.
- Both: Home widgets (bookings: `BOOKINGS NEXT 7 DAYS` and today's covers by shift; reach: `FEEDBACK` score trend with public review counts) with `useShow`.
