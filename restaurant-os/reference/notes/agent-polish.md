# Agent polish (2026-11-20)

Builder: agent-polish. Scratch: `SCR/agent-polish/` (`app` the working copy, `base` APP at the start, `final` APP with these changes for the suites, `seed` and `quick0` a `--quick` demo seeded with the new seed, `rb` and `rn` base and new code on copies of trial 2's own database, `replay.mjs` and `rerun.sh` the replay). Ports 3257 to 3260 (3255 and 3256 were the release builder's). Input: `agent-trial-2.md` ("Remaining friction, ranked"). Items 2, 6, 8 of that list and the `data schema` wording are framework behaviour and were left alone.

## Fixes

### 1. Summary modes for your AI agent (`lib_agent_views.js`)
People read every screen's answer unchanged; your AI agent gets a summary first and names the param for the rest (`more` in each answer says how).
- `timesheets.period`: `counts`, `totals` (paid, scheduled, regular, overtime, holiday, breaks, tips, cost), `exceptions_by_code` (open sheets), `approval_blockers` (missed clock-outs, people still on the clock), and one row per person (`staff`, `name`, `role`, `status`, `paid_min`, `scheduled_min`, `ot_min`, `exceptions` by code). `--staff <id or name>` answers that sheet day by day with each exception's text; `--detail true` every sheet day by day.
- `variance.report`: `totals`, `categories`, the top `--limit` (default 10) items by absolute variance in short rows, `rest` (how many items and what they add up to), the last four counts. `--all true`: every item in full.
- `schedule.week`: `totals` (shifts, open, paid hours, warned shifts), `by_day` (shifts, open, hours with the labour strip's forecast, cost, labour %, status, busy hours), `by_role`, `warnings` as lines (`<shift id> <day> <start>-<end> <name>: <rule>`, at most 20, the rest counted), `people` (ids, roles, availability, time off, hours, cost), `strip` (week, target, forecast_days_with_data, forecast_thin). `--shifts true` answers the shifts with ids; `--day YYYY-MM-DD` and `--staff <id or name>` narrow the list (for anyone).
- `checks.get`: one short row per line (`id, qty, name, mods, state, price_minor`, and `net_minor`, seat, course, note, hold, comp, void, allergy when set); totals without the per-line table; empty fields left out. `--full true`: the whole check.
- `proposals.list`: one row per proposal (`id, kind, status, created, title, changes` in one line with before and after, `stale`). `proposals.get` answers one in full.
- `stock.items`: `{ id, name, count_unit, cost_minor, on_hand, par, below }` (`stock.item` for one in full).
- `agent.triggers`: each job once (`job, title, param, record, cooldown_seconds, first`) and each automatic switch once (`key, job, label, on`).
- `exceptions.list`: rows without their empty fields (found while measuring the month close).
- New params (catalog): `timesheets.period --staff --detail`, `variance.report --limit --all`, `schedule.week --shifts --day --staff`, `checks.get --full`. The recipes of `schedule_draft` and `month_close_review` describe the summaries; `tools/AGENT_APP.src.md` has a line on them and on `already_done`.

### 2. recipe_draft on a dish with a live recipe
- The recipe (`jobs_stock.js`) and the instruction (983 characters with the lead) say it: a live recipe goes in as `recipes.change --recipe <its id>` with the same params, and that closes the ask. `recipes.save`'s refusal names the op and the recipe id.
- `recipes.change` now delivers `recipe_draft`: a deliver entry may name its record through another (`{ op, param, via, hint }`; `via` is `lib_stock_recipes.dishOfRecipe`, the dish of a dish recipe). When your AI agent proposes it, the ask closes (done) with a line the person reads: "Proposed a change to the live recipe of Mee Goreng Mamak: MYR 0.90 to MYR 1.40 a portion; food cost 4.1% to 6.4%, margin 95.9% to 93.6% at MYR 21.90 net; adds Eggs, Choy sum; 1 without a cost yet (Choy sum). Accept it in the Inbox to make it live." (`changeResult`; "Changed..." when the owner set stock to automatic).
- The proposal's title names the dish: `target()` answered an empty name for a dish recipe found by its id (also fixes `recipes.publish`'s label).

### 3. days.briefing-save and --result
The `--result` line did reach the person's ask; the agent's answer showed the ask as the handler saw it before the dispatcher put the line in (the briefing cut at 300 characters). Now (a) every write answer shows asks as they are after the call (`lib_agent.refreshAsks`, after `delivered` closed one), and (b) without `--result` the person reads the whole briefing (up to 2,000 characters), not a 300-character cut. Home shows the briefing text itself (unchanged).

### 4. Stale tasks and a second ask in the cooldown
- The trigger library (`agent_requests.js`) exports `fire`, `validateFire`, `validateParams`, `recordFire`, `loadTriggers`, `describeTriggers`, `guardTriggerRequest`: nothing ends a request or its task, so the app cannot end the platform task when an ask closes another way. Instead every job declares its recipe's `first` op (`first: { op, param }` in jobs_*.js; 20 of 21 jobs, `reviews_sync`'s first read names no record). When your AI agent calls it on a record whose ask of that job is closed (by the delivering op, `agent.ask-end`, a person resolving the record, or the seed) and no ask of it is open, the answer carries `already_done: [{ job, request, outcome, ended_at, result }]` and a note: a task with that request in its payload ends at once with `tasks complete <task id> --summary "Already done: ..."`. A write that starts the work (`menu-imports.start`) changes nothing then. The job recipes (generated task steps), `AGENT_APP.src.md` and `agent.triggers` (`first`) say so.
- The demo seed ends its own leftovers the same way (it acts as your AI agent through the history): the trial's first `tasks next` was such a leftover.
- A person's click that asks your AI agent now answers `agent_ask`: `asked` ("Sent to your AI agent."), `queued` with `starts_at` and `starts_in_s` when the job's cooldown holds it ("Queued: your AI agent was asked for this kind of work (write the briefing of a trading day) a moment ago, so this one starts in about 51 seconds."; from `validateFire`'s `retryAfterSeconds`, the minute job's tick and the asks of that job already waiting), or `already` ("Your AI agent is already on it (asked by Aisha Rahman)."). The ask view carries `starts_at`. Screens: the ask status shows "Starts in about N s", and Team, Home, Money (exceptions, briefings), Stock (menu engineering, supplier orders) and Fiscal (month close) say queued or already on it (`askToast`; en, ar, ms).

### 5. Write answers
- `reviews.reply-draft`, `fiscal.period-save` (and every delivering write) answer the ask closed (`refreshAsks`).
- `proposals.create` answers your AI agent one short shape whatever the size: `{ proposal: { id, title, kind, status, risk, outlet, changes: [{ index, op, label, fields, notes }] }, message }` (`ctx.agentShaped` keeps the dispatcher from shortening it again; `--full true` for the whole proposal).

### 6. schedule.ask-draft
Without `--week` it asks for next week (the running week is already being worked). The screens always pass the week.

### 7. inbox.route
Recipients: active members with the role, else active members whose role can do the op at that role's rank or above, else the owner. `to` names them ("Manager (Farid Hassan)", or "Aisha Rahman (Owner); Manager on the staff list without a sign-in to the back office: Farid Hassan, Mei Ling Tan") and never says "no active Manager" when there is one.

### 8. menu_import recipe
Step 5b: an add-on that brings an allergen carries it on the option (`"allergens":["crustaceans"]`), and `modifiers.update-group --group <id> --options` with the whole list and ids adds one later.

### 9. Demo seed (`tools/dev/seed_demo.mjs`, `notes/demo.md`)
- The roster fits the outlet's own rules (read with `labour.settings`): breaks, daily overtime and the day's limit, the weekly threshold and limit. Bangsar: 36 shifts cut back, 1 day dropped; the copied weeks carry no break, overtime or weekly warning (trial 2 copied 56 warned shifts).
- No shift before the history window (no no-shows before day one).
- The managers sign in (`selasih-manager-1`, in the state file), so hand-overs reach them.
- `--quick` keeps 8 regulars: the regulars segment is not empty.
- The briefing: the weekday, 3 to 5 sentences from the day's own figures and exceptions as they are, one thing to do (e.g. "Thursday at Bangsar took RM 7,657.11 net over 66 checks and 122 covers, 0.4% up on last Thursday (RM 7,625.44). Delivery brought RM 760.40 from 13 orders, and Char Kway Teow (16) and Chicken Curry Kapitan (15) sold best. Three discounts (RM 36.58), each with a manager's approval and a reason; the drawers were RM 0.50 short. Labour came to 19.3% of net sales. Beef topside is up this month, so the price proposal in the Inbox moves the rendang 5% to hold its margin.").
- The seed's own closed asks leave no task in the queue.
- `--quick`: 5 min 41 s, 8,688 calls, 1 refused (a table already taken by a booking).

## Characters, before and after
Trial 2's month close and schedule jobs replayed through the app with the agent token on copies of trial 2's own database (`replay.mjs`): base code (`rb`, APP at the start) against this pass (`rn`), each on a fresh copy; every op counted as the CLI prints it (the A2App envelope); task calls are the trial's own counts (unchanged by this pass). The schedule replay drafts the week of 30 Nov the trial's way (the running week read for the wrong-week ask, the empty week, copy of 16 Nov with its 56 warned shifts, the same kinds of fixes, read again, done).

| Answer | Trial 2 | Base replay | After |
|---|---|---|---|
| timesheets.period (November) | 96,114 | 96,222 | 3,759 |
| variance.report (two counts) | 20,666 | 20,663 | 3,586 |
| schedule.week, the running week | 17,033 | 17,032 | 7,311 |
| schedule.week after the copy (56 warned shifts) | 16,988 | 16,884 | 6,687 |
| schedule.week after the fixes | 13,575 | 13,476 | 4,431 |
| checks.get (14 lines) | 15,795 | 15,793 | 3,615 |
| proposals.list (7 pending) | 10,827 | 10,825 | 2,344 |
| stock.items (40 items) | 8,800 | 8,798 | 5,011 |
| agent.triggers | 7,873 | 7,871 | 4,542 |
| exceptions.list (11 rows) | 4,224 | 4,222 | 3,023 |
| **Month close job, all calls** | **134,557** | **137,649** | **27,961** |
| **Schedule job, all calls** | **61,560** | **60,897** | **32,804** |
| Schedule job without the wrong-week ask (ask-draft now asks for next week) | | 41,027 | 22,655 |

The largest answer in either job is now 7,311 characters (the running week with 20 warned-shift lines). The month close's `fiscal.period` is larger in the replays than in the trial (3,725 and 4,153 against 1,106) because trial 2's database already holds the checklist it saved, and the closed ask adds its `already_done` there; in a live run the ask is open and the checklist empty. The guides of the two jobs grew by 400 to 600 characters (the summaries, the live-recipe case, the "already done" step).

## Tests
- `reference/tests/agent-polish/flows.mjs` (fresh database, no hooks, the app's own events.json): 57/57. The summaries and their detail params, sizes under 8,000; recipe_draft on a live recipe (refusal, proposal named after the dish, the ask closed with cost, food cost, margin, added and missing); `--result` kept and the whole briefing without it; a delivered ask's task still queued, its first op answering `already_done` with the request and the note, never for people or while an ask is open; `menu-imports.start` after the finish changing nothing; queued (`starts_in_s`, `starts_at`) and already-on-it answers; `reviews.reply-draft` and `fiscal.period-save` answering the ask closed; `proposals.create` one shape small and large, `--full`; `schedule.ask-draft` next week; `inbox.route` with managers only on the staff list and then signed in; the menu_import, schedule_draft, month_close_review and recipe_draft recipes.
- `reference/tests/agent-polish/seed_check.mjs <app> <port> <state>` (a seeded demo): 19/19 on the `--quick` demo. Both outlets' current and copied weeks break no break, overtime or weekly rule; no no-show before the first trading day; no missed break in the first week; the briefing (weekday, no ISO date, 3 to 5 sentences, the day's net, checks and covers, the exceptions as they are, one thing to do); regulars; managers sign in and receive a hand-over; no queued task of an ask the demo closed.
- `polish/labour_check.mjs` on the new demo: 4/4 (Bangsar 16.8%, Tanjong Pagar 25.3%).
- Every shipped suite on a fresh copy of APP with this pass (`SCR/agent-polish/final`, QA's runner `suites_v2.sh` plus the polish and agent-polish suites, each test on a fresh database with only its builder's scratch hooks; started 01:48, done 02:25 local, the outlet's clock just past midnight): 72 runs, 2,809 of 2,811 counted checks pass, plus the walk-throughs and timings without counts (kernel-frontend e2e and approval, register, floor, kitchen, menu, safety, packs, fiscal timings). The two that fail fail the same way on the code as it was (`SCR/agent-polish/bfinal`, run right after at the same hour): `home-reports/flows.mjs` "empty outlet: Home answers clean zeros" and `integration-3/e2e.mjs` AU "Home shows labour as a share of net sales after two punches", both reading today's hours just after the outlet's midnight. Browser suites included; `npm run build` (strict tsc and vite) passes; `tools/i18n_check.mjs` passes (ar and ms 0 missing).
- Tests changed because an answer changed on purpose: `agent-surface/surface.mjs` reads `schedule.week --shifts true` where it checks the shift list (the agent's default is the summary now; without it two checks would pass on an empty list and the published-shift refusal would be skipped): 49/49.
- `polish/ui.mjs` on the new demo (scratch, server and browser clocks shifted to 8:30 pm on the demo Friday): its ticket heads, purchase order dialog and host stand floor checks pass (14); its next step clicks the first "Seat" on the host stand expecting a party to arm, and on this demo at that minute the first one is a booking that already has its table, so it times out. The code as it was fails earlier on the same database and clock (the host stand never shows), so this is the demo's moment, not this pass; no host stand code changed.

## Thumbnail
The new Home thumbnail is `SCR/agent-polish/thumbs15/a-home.png` (APP/thumbnail.png was not written: it is the release builder's file in this pass's brief; copy it in when that is decided). Taken the release builder's way (`SCR/release/thumbs.mjs`): Home on the new `--quick` demo at 8:31 pm on the demo Friday (server and browser clocks shifted together), 1404x799 at device scale 2, light, English; no console errors, no skeletons, every panel filled, the new briefing in its panel. No scroll offset in 0 to 40 keeps every line box off the bottom edge (the "Needs you" rows and the briefing lines have different rhythms and the page title is cut from 30), so it is taken at 15, the release builder's offset, where every glyph is whole and only the line box of "Guest scored 3 of 5" (no descenders) reaches 2 px past the edge. The thumbnail in APP was kept as `SCR/release/thumbs/home-before.png`.

## For the coordinator
- Run `node tools/framework.mjs`: the new params (`--shifts --day --staff`, `--staff --detail`, `--limit --all`, `checks.get --full`), the new descriptions and the AGENT_APP.md lines come from it; until then the CLI's argument guard refuses the new params (the summaries themselves are defaults and work at once). I did not run it.
- `node tools/gen.mjs` and `node tools/gen_triggers.mjs` were run in APP (646 operations; 21 triggers, every instruction under 1,000 characters: recipe_draft 983, schedule_draft 991).
- Framework behaviour left as it is: approval keys printed to the agent, people-only refusals worded as "is not here", the installed path in every CLI hint, `data schema` blaming the app. The platform task of an ask closed another way stays in the queue until your AI agent completes it (the first op now says so).

## Files changed
Hooks: `lib_agent_views.js`, `lib_agent.js` (job `first`, deliver `via`, `alreadyDone`, `refreshAsks`, queued and already answers, `starts_at`), `lib_ops.js` (`ctx.full`, `already_done`, refreshed asks, `agent_ask`, `ctx.agentShaped`), `lib_proposals.js`, `lib_stock_recipes.js`, `lib_days.js`, `lib_team_shifts.js`, `lib_notify.js`, `lib_guide.js`; catalog `cat_team_clock.js`, `cat_stock_reports.js`, `cat_team_schedule.js`, `cat_register_checks.js`, `cat_inbox_core.js`, `cat_money_days.js`; every `jobs_*.js` (`first`), `jobs_stock.js`, `jobs_menu.js`, `jobs_team.js`, `jobs_fiscal.js` (recipes). Frontend: `components/agent.tsx` (`askToast`, `starts_at`), `components/home/Briefing.tsx`, `components/fiscal/EInvoices.tsx`, `pages/team/TeamPage.tsx`, `pages/money/index.tsx`, `pages/stock/Engineering.tsx`, `pages/stock/Suppliers.tsx`, `i18n/kernel.{en,ar,ms}.ts`. Tools: `tools/dev/seed_demo.mjs`, `tools/AGENT_APP.src.md`, generated `tools/operations.catalog.json`, `tools/triggers.catalog.json`. Docs: this note, `notes/demo.md`, `BUILD_SPEC.md` section 16. Tests: `reference/tests/agent-polish/` (new), `reference/tests/agent-surface/surface.mjs` (see Tests).
