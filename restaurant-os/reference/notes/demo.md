# Demo seed

`tools/dev/seed_demo.mjs` makes a believable, fictional business (Selasih Kitchen and Bar) through the app's own operations: for showing the app, the marketplace screenshots and agent trials. It refuses a database that is already set up.

## Run

```
tools/dev/reset.sh <scratch app>                 # an empty database
cp reference/tests/demo/testhooks/zzdemo_*.js <scratch app>/pb/pb_hooks/   # the scratch clock helper (see below)
tools/dev/serve.sh <scratch app> <port>
node tools/dev/seed_demo.mjs <scratch app> <port> [--country MY|US|GB|AU|DE|JP] [--days 60] [--scale 1] [--seed 7] [--state <file>] [--quick]
node tools/dev/live_service.mjs <scratch app> <port>   # optional: keep it trading at the real time (see Live service)
```

- `--quick`: the fast preset, 14 days of history at half the volume (`--days 14 --scale 0.5`; the second outlet opened 7 days ago) with a crew to match. About 5 minutes (measured 4 min 54 s, 8,460 calls, none refused). `--days` and `--scale` still win when given.
- `--country`: MY Kuala Lumpur and Singapore (default), US New York and Toronto, GB London and Dublin, AU Sydney and Auckland, DE Berlin and London, JP Tokyo and Seoul. The second outlet opened 30 days ago, in another currency. Rule packs are applied with the owner's PIN where one exists; a German outlet records a certified till alongside (`fiscal.external`, receipts say "Not a fiscal receipt"; no signature is faked).
- `--days` history days (default 60), `--scale` volume (1 = about 150 checks a day at the first outlet with its bookings, about 50 at the second; under 1 the crew shrinks with it), `--seed` the random stream, `--state` writes the owner's sign-in, outlets, device tokens and staff PINs to a JSON file.
- It prints the owner's sign-in, the approval PIN and every staff PIN at the end, with the refused calls by operation.
- Start it at least two hours before local midnight: today's service is made up to the moment the history is done.

## The clock helper (scratch only, never in the app's pb_hooks)

History needs a clock. The helper (`reference/tests/demo/testhooks/zzdemo_clock.pb.js` and `zzdemo_lib.js`, copied into a scratch copy's `pb/pb_hooks/` only, never into the app's own; `pb/pb_hooks/zz*` is ignored) adds three routes, answering only to the app's `.agent-token` in `X-ZZ-Demo`. The first one lived in a scratch folder and was lost with it; it was rewritten from this note on 2026-12-03 (the runtime's `Date` runs at the call's moment, record hooks move the stamps, the stock ledger's raw rows move after each call) and kept here since:

- `POST /api/zzdemo/replay {calls}`: each call is a real operation run by the app's dispatcher (`lib_ops.run`: identity, permission, params, approvals, handler, audit, events) with that runtime's clock set to the call's moment; afterwards the `created`/`updated` stamps PocketBase wrote at the real time are moved to the same moments (rows the stock ledger writes in one statement carry the real time too, so they move with them).
- `POST /api/zzdemo/cron {on}`: stops PocketBase's cron ticker while the past is made (the app's minute jobs would otherwise mark back-dated checklists missed, punches as missed clock-outs and bookings late at the real time) and starts it again at the end.
- `GET /api/zzdemo/ping`.

Without the helper the seed makes the business and today's service at the real time and skips the history.

## What it makes

Setup and two outlets with their packs; 54 menu items in 8 categories with modifiers, a set lunch, allergens and 15 recipes; stations Grill, Wok, Cold and Pastry, Bar, Pass; 24 tables and 6 bar seats over a dining room and a terrace, sections; devices (2 registers, handheld, 3 kitchen screens, pass, host stand, order board, time clock, and a register, kitchen screen and clock at the second outlet).

The crew is a casual restaurant's (`CREW`, `RATES` in the seed): 26 people at the first outlet (3 managers, 2 hosts, 8 servers, 3 bartenders, 2 cashiers, an expo, 2 chefs and 5 cooks) and 10 at the second (a manager, 4 servers, a bartender, a chef and 3 cooks), each on a weekly pattern (openers and closers, lunch and dinner every day, part-timers on the busy days), paid the country's going hourly rate for the job in the outlet's currency (Malaysian rates from the RM 1,700 minimum wage up, tipped minimums for New York servers and bartenders, the national minimum wages of 2026 at the bottom elsewhere). The roster is made from the patterns the first week, copied and published every week; everyone punches in, takes the rostered 30 minute break on shifts of seven hours or more and punches out on the time clock (a few minutes either side, now and then late), servers and bartenders declaring cash tips; timesheets are approved every Monday. Labour comes to about 14% of net sales in Malaysia (lower wages) and about 20 to 28% elsewhere at the default scale, with the daily overtime and public holiday premiums of the rule packs (measured: Bangsar 14.0%, Tanjong Pagar 20.1% over the default history; the quick preset 18.8% and 25.2%) (`reference/tests/polish/labour_check.mjs` checks it on any seeded database).

Each past day: lunch and dinner peaks, weekend uplift, rain dips (fewer walk-ins, more delivery), dine in, takeaway, MakanGo delivery orders (a generic webhook channel; MakanGo pays its orders, so they close with the channel's own "Paid by MakanGo" tender when delivered), QR orders, card and wallet tips, voids, comps and discounts with manager approval and reasons, refunds, drawers opened and counted with small over/short, the day closed; kitchen fire and Ready times; bookings made days ahead, seated, a few no-shows and cancellations; guests with consent, visits, loyalty points and tiers; feedback scores and comments; reviews imported by the agent with drafted replies; 14 suppliers, daily purchase orders received, weekly counts, waste, labels; opening and closing checklists most days, temperature rounds, certificates (one runs out in 12 days). Today: the trading day open with seated and ordered tables, open checks, tickets on the screens, a waitlist, tonight's bookings, an 86, a delivery order waiting, a price proposal from your AI agent and its briefing for yesterday.

## Agent polish (2026-11-20)

After agent trial 2 (`reference/notes/agent-polish.md`):

- The roster keeps the outlet's own rules: once an outlet exists the seed reads `labour.settings` and fits every crew pattern to it (the break the rules ask for, and 30 minutes from seven hours; a day cut back where daily overtime or the day's limit would start; the quietest days dropped until the week is under the weekly overtime threshold and limit). The roster copied week to week then carries no break, overtime or weekly warning, and the punches take the rostered break.
- Nothing before the history window: the first week's roster starts on the first day of history (no shift without its punches, so no no-shows before day one); the week after a first week that began mid-week is made from the patterns too, then copied.
- The managers sign in to the back office (an invite with the owner's PIN, accepted with `selasih-manager-1`, linked to their staff record, written to the `--state` file as `managers`), so a hand-over to managers reaches people.
- A short history (`--quick`) keeps 8 regulars instead of 40, so some come four times or more and the regulars segment is not empty.
- Yesterday's briefing is written the way your AI agent writes one: the weekday (never an ISO date), three to five sentences from the day's own figures (net, checks, covers, the same weekday a week before, delivery, the two best sellers), the exceptions as they are (with or without an approver and a reason, the drawers' difference), labour against net sales, and one thing to do (an exception's missing reason first, else the rendang price proposal).
- At the end the seed ends the tasks of asks it already closed (it acts as your AI agent through the history): for each waiting task the job's first op answers `already_done` with the task's request, and the task is claimed and completed, so the first `tasks next` is real work.
- Measured (`--quick`, MY): 5 min 41 s, 8,688 calls, 1 refused (a table taken by a booking); labour Bangsar 16.8%, Tanjong Pagar 25.3% (`polish/labour_check.mjs` 4/4); `agent-polish/seed_check.mjs` 19/19.

## Time

Writes serialize, so the seed runs two lanes side by side at best (about 1.6 times one lane). The polish pass (2026-11-19, `reference/notes/polish.md`) brought the hot operations down (seed round trips: checks.pay 261 to 74 ms, checks.open 131 to 72, checks.fire 137 to 79, kitchen.ready 114 to 76, channel-orders.done 182 to 51, tips.run 13,707 to under 120 ms) and the volume to a believable 90-seat restaurant. Measured on the scratch copy: `--quick` (14 days, scale 0.5, MY) 4 min 54 s for 8,460 calls, none refused; the default (60 days, scale 1, MY) 43 min 11 s for 56,281 calls, 5 refused (a table already taken by a booking), with other test suites running alongside. Before the polish pass the default took 131 minutes for 82,500 calls.

## Live service (2026-12-03)

A seeded demo stands still after the seed: today's service stops at the moment the history is done, so the floor, the kitchen and Home do not move while someone looks. `tools/dev/live_service.mjs <scratch app> <port> [--state <file>] [--tick 6] [--min 0.35] [--busy <share>] [--speed 1.5] [--outlets A,B] [--once]` keeps it trading at the real time through the app's own operations, reading the `--state` file the seed wrote (default `<app>/demo-state.json`). Each tick, for each outlet:

- walk-ins are seated until the floor is as full as the hour asks (lunch and dinner peaks; never under `--min`, or always `--busy`), the section's server opening the check on the handheld (the register where there is none) with an order for the party;
- the crew keeps the roster: each person clocks in on the time clock at the start of their published shift and out at its end; new tables go to servers on the clock (the section's own first), and a table still held by someone off the clock is handed to one who is;
- tonight's bookings are seated on the host stand as their guests arrive (a few minutes either side of the time) and order;
- each order is sent a few minutes after seating; after the dishes' prep time the stations bump their tickets (the table's green bell), a minute or three later the pass sends the food out; some tables add a round of drinks or desserts; the bill is printed when the party is done and paid (card, QR, e-wallet or cash) a few minutes later; a dirty table is cleaned after a few minutes;
- the delivery platform's orders are accepted, cooked and collected by the rider, and in the lunch and dinner hours a new one comes in every five minutes or so.

`--speed` divides every duration (1 = a real restaurant's pace; the default 1.5 lets a demo see whole cycles). Stop it with Ctrl+C; the open checks stay open and the next run picks them up (each table's pace comes from its check id, so a restart keeps it).
