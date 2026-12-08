# Agent surface (2026-11-19)

Builder: agent-surface. Scratch: `SCR/agent-surface/app` (port 3258), starting copy `SCR/agent-surface/base` (APP at 15:10, then APP after packs merged in by a 3-way merge). Tests: `reference/tests/agent-surface/`. Input: `agent-trial-1.md`.

## Fixes

### 1. Op documentation
- Every write your AI agent may call takes `full`; every op that delivers a job (jobs_*.js `deliver`) takes `result`; both are added by `lib_catalog.complete` at run time and by `tools/gen.mjs` in `operations.catalog.json`, so the framework declarations and the dispatcher agree.
- Money params are marked `money: true` in the catalog (23 params: item prices, stock costs and pack prices, minimum orders, invoice totals, budgets, offers, payout amounts, price window amounts, forecast sales, tip amounts). gen.mjs declares them to the framework as `number`: the adapter's argument guard accepts `17.9` and `"17.90"`; the handlers read either (lib_util.money already did). gen.mjs now checks the param fields (`type, required, enum, desc, example, secret, money`) and that every `deliver` op exists.
- The shapes the trial guessed now sit in the param descriptions with an example: `proposals.create --items` (`[{"op":"items.change","params":{...}}]`), `checks.open` and `checks.add-lines --lines` (item and option by id or exact name, `mods: [{"option":...}]`, `group` only when two groups share an option name), `orders.draft` and `orders.update --lines`, `reviews.import --items`, `catering.update --quote`, `online.save --public/--payment`, `tips.pool-save --roles/--sources`, `channels.update --settings`, the file ops (`content` inline). The recipe lines, campaign audience and menu import shapes are in the param descriptions and the job recipes.
- `app.guide --topic <op>` answers one op in full from the catalog: what it is (read, write, proposal, deletion, people only), the invoke line with the CLI module and every param with its type (money, enum values), required mark and description. It works with any CLI version (see "For the coordinator").
- A wrong or missing param answers every param of the op and points at `app.guide --topic <op>`; `proposals.create` names the item shape when an item has no `op`.
- `tools/AGENT_APP.src.md` (the frame of AGENT_APP.md): how to call, the op topic, short write answers, the task flow, money as a number or text.

### 2. The guide (`lib_guide.js`, guide_*.js)
- Root (5,926 characters with the topics): how to call (`a2app <app> <module> <op>`, the full op name), the rules (people only, proposals, drafts, the task flow with progress, delivering, ask-end and complete, approval keys never used without the person), the conventions, every area with its op groups (generated from the catalog: groups with no agent op left out), the guide recipes, the jobs. The topics list comes only with the root.
- `--topic <area>`: rules, every op group of the area on one line (`verb*` a proposal, `verb!` a deletion), its people-only ops, recipes, events. `--topic map`: every group of every area. `--topic people_only`: every people-only op by area with the `inbox.route --op <name>` hand-over. The CLI module of each op comes from operations.json, so the map follows the framework's module split.
- `--topic <job>`: the job's recipe framed by generated task steps: claim (payload: the record id, outlet, note), `tasks progress` after each step (60-second lease), the delivering op with `--result`, `agent.ask-end` when a person must act, `tasks complete`. Every recipe was rewritten with the read shapes and the write shapes (all 20 jobs, including packs).
- New guide recipes: `phone_booking` (guide_bookings.js: availability `--time`, create with allergies) and `phone_order` (guide_register.js: `menu.grid --q`, `checks.open` by name).
- Instructions: the lead (gen_triggers.mjs) now says the payload carries the outlet and the note and tells the agent to post progress and complete the task; every instruction is under 1,000 characters with it.

### 3. Job payloads and results
- `lib_agent.ask` keeps the outlet on the ask (given, the record's outlet field, else the asking person's current outlet); the stock asks pass theirs. `fireOnce` adds `note` and `outlet` to the trigger params when events.json declares them (gen_triggers.mjs declares both as optional params), so firing keeps working before and after `tools/framework.mjs` regenerates events.json.
- Delivering ops close the ask with a line the person reads: the agent's `--result`, else the job's `summary` composer, else the op's own text. Composers: recipe_draft (cost a portion, food cost and margin at the net price, ingredients without a cost), order_draft (PO number, lines with packs, total, expected day), review_reply_draft (whose review, the rating, the reply), schedule_draft (shifts, paid hours, labour against target or that the forecast is too thin, open shifts, warnings), campaign_draft (recipients with and without consent, cost, sendable or what blocks it). When a handler closed the ask itself in the same call, the composer's line replaces its generic one. A delivering op called again after a re-claim changes nothing in the ask; the answer's notes remind the agent to complete the task.
- New op `agent.ask-end` (allow, agent only): closes an ask with outcome `needs_person` and the reason; the person who asked is notified; a second call answers `ended: false`.
- `inbox.route --record` takes the id of any record of any module (campaign, check, booking, supplier, recipe...): the link comes from the module's search provider, else the Inbox.

### 4. Params and notes
- Money as a number or text (above). `price` was already a shorthand on items.add, items.update and items.change.
- `ctx.notes` (lib_util.note) reach the agent's answer as `notes` (after any notes the answer had): items.add (the tax class taken from the category's items, the station used), recipes.save (`--status live` kept as draft), bookings.create (`--source` stays agent; a blocked confirmation and why), campaigns.save (an unknown audience preset and what it became), messages.preview (channel not set up, no price per message, `{day}` fills in only from a campaign), a delivering op (complete the task).

### 5. Compact reads (`lib_agent_views.js`, wrapping the module ops)
- `menu.grid --q --fields` (everyone); for the agent items are `{ id, name, category, price_minor, allergens, groups }` with the options inside their groups (inside each item with --q). Takeaway grid 13.4k to 4.2k; one dish 1.0k.
- `menu.state --fields --q` (everyone); for the agent short items, options inside groups, categories with their station and usual tax class, no icon list. 14.5k to 1.6k with the import job's fields.
- `bookings.availability --time` (that time and the hour around it), tables by label and seats. 5.4k to 1.3k.
- `schedule.week`: shifts carry `staff_name`, `role_code`, `role_name` for everyone; for the agent short rows, warnings as text, the strip without hourly rows (`busy_hours`), no screen details. 11.8k to 6.0k (21 shifts).
- `labour.settings` for the agent: the outlet's rules, pack and sources, no list of every country. 3.2k to 1.5k.
- `stock.items` for the agent: one short row per item (`on_hand` at the outlet, par, reorder point, below, cost). 4.8k to about 2k for 10 items.
- `recipes.get` and `recipes.preview`: no allergen-name list for the agent.
- Writes answer the agent short when longer than 1,500 characters: `{ id, record, summary, scalar fields, list counts, small objects, notes, more }`; `--full true` answers the whole record. (checks.open 3.9k to under 1.5k.)

### 6. Fixes in modules
- campaigns.get `live`: `blockers` (everything campaigns.send would refuse, in its order and with its codes), `can_send`, `cost_note` (why a cost is null).
- Draft items take the tax class most items of their category carry (else food) and report it and the station in notes.
- The labour strip flags a thin forecast (`forecast_days_with_data`, `forecast_thin` when a day with shifts has no history and no figure of a person); the week is then not graded (`status: none`).
- 86 previews say "local time" and name the trading day ("until 2026-11-20 04:00 local time (the end of trading day 2026-11-19)").
- A small text upload (CSV, TXT, TSV, MD, JSON up to 64 KB) comes back inline as `content` on the read that hands it to the agent (lib_files.serve: menu-imports.file, invoices.file, payouts.file).
- New op `roster.update-many` (allow): several draft shifts in one call, all or none; a published shift is refused (409 not_draft).
- reviews.import answers the reviews with their ids.
- checks.open and checks.add-lines take an item by exact name and choices by option name (a group name narrows it); an unknown or ambiguous name says how to find it.

## Security

### Raw record writes (fix 7)
Probe (`SCR/agent-surface/sec_probe.mjs`, 109 entities of manifest.json, as the agent with the instance's `.agent-token`, through `a2app <app dir> data <entity> create|update|delete`), before any change:
- create: refused on all 109 (49 by the app's `onRecordCreateRequest` guard in hooks.pb.js, answered 400; the rest by the adapter's argument guard before that).
- update: refused on every entity with a record (hooks.pb.js `onRecordUpdateRequest`).
- **delete: succeeded on 37 of the 49 entities that had a record**, among them payments, check_lines, settings, tax_rates, messaging_settings, audit, report_days, stock_moves, recipes, modifier groups and options. The others were refused only because other records referenced them (record_referenced), and roles by a model rule.
- Cause (framework, not changed): the adapter's `onRecordDeleteRequest` (`_a2app_impl.deleteHook`) deletes the record itself and answers, without calling `e.next()`, so the app's own `onRecordDeleteRequest` guard never runs; and the agent acts as the superuser, so no collection rule applies.
- Closure at the app level: `tools/gen.mjs` now lists every collection the migrations make (117 with packs, read by running each migration against a stand-in app) under `x-agent-hidden-collections`, so the conversion offers no collection to the agent's data plane (the adapter then answers 404 unknown_entity for any raw access). The agent reads and writes through the operations only. **This takes effect when the coordinator runs `node tools/framework.mjs`** (manifest.json and operations.json are generated). `reference/tests/agent-surface/security.mjs` checks the catalog now and the manifest and a raw delete once regenerated.

### Approval keys
`a2app <app> schedule schedule.clear ...` as the agent answered `approval_required` and printed the approval key; the agent re-ran the same command with `--approve <key>`: the framework accepted it (no person involved) and the call reached the app, which refused it for want of `--confirm true`. With `--confirm true` the CLI printed a new key (the key is bound to the exact arguments); re-run with it, the deletion ran (21 draft shifts removed). Replaying a used key prints a new key: a key works once. Framework behaviour, left as it is: the approval key is not a human gate; the app's own `--confirm` is the agent's too. Only agent-allowed deletions are declared destructive to agents (people-only ops are not declared at all). The guide tells the agent to show the person the command and use `--approve` only after they said yes.

### Sealed credentials (fix 8)
- Migration `1740013000_agent_hidden.js` marks `channels.webhook_secret`, `channels.credentials` and `messaging_settings.secrets` hidden.
- Found: PocketBase still answers hidden fields to a superuser, and the adapter makes a credentialled agent the superuser, so hidden alone did not stop the raw read. `sealed.pb.js` (new) empties the three fields in every records API answer (`onRecordEnrich`, the answer's copy only); the app reads them from the stored record as before.
- Proved by `security.mjs`: after the owner rotates a webhook secret and saves an SMS provider key, the agent's raw reads of channels and messaging_settings carry no sealed text; the app still reads the channel (its secret hint) and knows the key is set.

## Files changed
Catalog and declarations: `cat_app_core.js`, `cat_inbox_core.js` (agent.ask-end, inbox.route --record, proposals.create items), `cat_menu_core.js`, `cat_bookings_core.js`, `cat_team_schedule.js` (roster.update-many), `cat_team_tips.js`, `cat_register_checks.js`, `cat_stock_buy.js`, `cat_channels_online.js`, `cat_channels_core.js`, `cat_reach_core.js`, `cat_reach_reviews.js`, `cat_menu_imports.js`, `cat_stock_invoices.js`, `cat_channels_payouts.js`, `cat_menu_hours.js`, `cat_menu_items.js`, `cat_reach_feedback.js`, `cat_stock_edit.js` (money flags and docs), `cat_stock_core.js` (stock.items view); `tools/gen.mjs`, `tools/gen_triggers.mjs`, `tools/AGENT_APP.src.md`.
Kernel: `lib_ops.js`, `lib_agent.js`, `lib_catalog.js`, `lib_guide.js`, `lib_util.js` (note), `lib_notify.js` (record links), `lib_files.js` (inline text), `lib_proposals.js` (item error).
Modules: `lib_agent_views.js` (new), `lib_messaging.js` (preview notes), `lib_menu_items.js`, `lib_menu_86.js`, `lib_checks.js`, `lib_bookings_ops.js`, `lib_campaigns.js`, `lib_reviews.js`, `lib_stock.js`, `lib_stock_buy.js`, `lib_stock_recipes.js`, `lib_stock_reports.js`, `lib_team.js`, `lib_team_shifts.js`.
Jobs and guides: all `jobs_*.js` (instructions and recipes, `summary`), `guide_bookings.js`, `guide_register.js`, `guide_menu.js`, `guide_team.js`.
New: `sealed.pb.js`, `pb_migrations/1740013000_agent_hidden.js`, `reference/tests/agent-surface/` (harness, surface, security), this note. No frontend file changed.

## For the coordinator
- **Run `node tools/framework.mjs`** after this lands: operations.json (new params `full`, `result`, `fields`, `q`, `time`; money as number; the new ops `agent.ask-end` and `roster.update-many`; the precise descriptions), events.json (`note` and `outlet` on every trigger), manifest.json (no collection offered to the data plane) and AGENT_APP.md all come from it. I did not run it (nor a copy of it). Until it runs, the CLI's argument guard refuses the new params and the new ops are "not here"; the app routes already serve them.
- Then run `reference/tests/agent-surface/security.mjs <app> <port>` on a seeded instance: its manifest and raw-delete checks wait for the regenerated files, and re-run `SCR/agent-surface/sec_probe.mjs` (every raw create, update and delete should then answer no such entity).
- CLI 0.2.4 as installed: `a2app <app> <module> <op> --help` prints the module screen (its `lib/opSchema.js` exists in dist but nothing calls it), and a verb alone inside a group is "not here" (`a2app <app> items add`). The guide therefore teaches the full op name and `app.guide --topic <op>` for params.
- Framework behaviours left as they are (system files): the agent can re-run a destructive op with the approval key the CLI printed to it; the adapter's agent delete skips the app's delete guard; PocketBase answers hidden fields to the superuser the adapter makes the agent. The app now closes the last two itself (hidden collections, sealed.pb.js).
- Packs builder's collections (`rule_packs`, `outlet_packs`, `outlet_rules`) are in the hidden list automatically (gen.mjs reads the migrations); any new collection is too.
- The integration-3 builder edits lib_menu, lib_stock, lib_kitchen, lib_channels_public, lib_feedback, lib_reports: my only edits there are three lines in lib_stock (the auto order ask passes its outlet); the compact menu reads wrap lib_menu from lib_agent_views.js.

## Tests
- `reference/tests/agent-surface/surface.mjs` 48/48 (on the trial seed, `SCR/trial-1/seed.mjs`): the guide (root under 6,000 characters, op topic, people_only, map, phone recipes, job recipe with task steps, area); money as a number and as text; notes; usage on a bad param; the compact reads; checks.open by name; `--full`; roster.update-many (and a published shift refused); a recipe ask closed with cost, margin and what is missing, a second call harmless; campaigns blockers and cost note; inbox.route --record of a campaign; agent.ask-end (closed, notified, again a no-op, refused to a person); a small CSV inline. The payload check (note and outlet) waits for the regenerated events.json; the fire path with note and outlet declared ran in the guests-reach and stock suites (their scratch events.json declares every param, as required: an empty note or outlet is then sent as "none").
- `reference/tests/agent-surface/security.mjs` 32/32: sealed fields, the hidden list, raw create and update refused (manifest checks wait for the regeneration).
- Every builder's backend suite on a copy of the final scratch app, each on a fresh database with its own test hooks (`SCR/agent-surface/suites.sh`): kernel-backend sweep 8/8, flows 118/118, more 66/66; menu sweep 242/242, flows 120/120; floor sweep 12/12, backend 78/78, integration 16/16; register sweep 11/11, flows 94/94; kitchen sweep 9/9, flows 71/71, burst 7/7; home-reports flows 74/74; integration-1 backend 50/50; integration-2 backend 40/40, exceptions 4/4 API checks (its 1024 browser part needs a built View; the test copy has none and no frontend file changed); bookings flows 223/223; guests-reach sweep 6/6, flows 113/113; stock sweep 16/16, flows 89/89, auto86 3/3; safety sweep 14/14, flows 113/113; team flows 153/153; packs flows 72/72; channels flows 138/138. Browser suites (e2e, shots, the floor editor) were not run: no frontend file changed.
- Tests updated because an answer shape changed on purpose (your AI agent's long write answers are short now; the test reads the whole record, so it asks with `full: true`): `register/flows.mjs` (the agent's checks.open, exceptions.note, days.briefing-save), `channels/flows.mjs` (the agent's channels.publish-done, channel-orders.add, payouts.dispute, payouts.finish).

## Trial rerun (the 11 jobs, as your AI agent following the guide's recipes)
On the trial's seeded restaurant (`SCR/agent-surface/rerun.mjs`, log `rerun.log`, calls `rerun.json`). Ops went to the app's own routes with the instance's agent token, the characters counted as the CLI prints them (the A2App envelope or the error line); tasks through the adapter's task endpoints. The CLI's own guard waits for `tools/framework.mjs` (new params and ops). The rerun includes the task calls (claim, progress after the steps, complete) the trial needed re-claims for.

| Job | Trial 1: calls / failed / chars | Rerun: calls / failed / chars | Largest answer |
|---|---|---|---|
| 0 first contact | 6 / 2 / 11,871 | 2 / 0 / 7,489 | 5,986 (app.guide) |
| 1 briefing | 21 / 5 / 27,552 | 9 (4 task calls) / 0 / 9,445 | 2,491 (its recipe) |
| 2 menu import | 18 / 2 / 24,361 | 15 (4) / 0 / 11,640 | 2,845 (its recipe) |
| 3 phone booking | 3 / 0 / 7,666 | 2 / 0 / 2,379 | 1,334 (availability) |
| 4 phone takeaway | 6 / 3 / 18,381 | 2 / 0 / 1,976 | 1,044 (menu.grid --q) |
| 5 +5% and an 86 | 7 / 0 / 4,593 | 4 / 0 / 2,437 | 1,336 (proposals.create) |
| 6 recipe draft | 11 / 1 / 14,245 | 11 (4) / 0 / 11,049 | 2,480 (items.get) |
| 7 purchase order | 6 / 0 / 6,672 | 6 (3) / 0 / 6,371 | 2,260 (suppliers.get) |
| 8 schedule draft | 24 / 1 / 40,103 | 13 (4) / 0 / 16,421 | 5,817 (schedule.week) |
| 9 review reply | 9 / 0 / 8,786 | 9 (3) / 0 / 7,981 | 1,755 (its recipe) |
| 10 campaign | 19 / 4 / 13,543 | 10 (3) / 0 / 10,156 | 2,787 (its recipe) |
| 11 refusals | 12 / 7 / 2,723 | 7 / 3 (the refusals) / 8,023 | 5,343 (people_only) |
| all | 142 / 25 / 180,496 | 90 (25 task calls) / 3 / 95,367 | no answer over 6,000 |

What the person read when each ask closed: "Draft recipe for Nasi Goreng Kampung: MYR 3.57 a portion; food cost 22.4% and margin 77.5% at MYR 15.90 net; 2 ingredients without a cost yet (Kangkung (water spinach), Cooking oil)...", "Draft order PO 1 to Pasar Borong Selayang Fresh: 2 x Box 10 kg Chicken thigh, 3 x Box 2 kg Prawns (medium), MYR 542.00, expected 2026-11-20...", "Draft for the week of 2026-11-23: 23 shifts (23 drafts), 172 paid hours; labour not graded: the forecast has sales history for 2 of 7 days; 2 open shifts to fill...", "Reply drafted to Daniel K.'s 2-star review: ...", and for the campaign (agent.ask-end) "Drafted, not sendable yet: Set up SMS in Messaging first (an owner, in Settings)."
The rerun is not cold (the builder wrote the recipes); the trial's agent had seed knowledge too.
