# Agent trial 1 (2026-11-19)

One AI agent working only through the `a2app` CLI 0.2.4 against a seeded scratch copy (Malaysian outlet, 25 items, 8 tables, 4 staff, 30 sales over two trading days, bookings, 3 guests, 2 suppliers, 10 stock items, 3 recipes, a published week). Raw log and outputs: scratchpad `ros/trial-1/` (`log.md`, `calls.tsv`, `out/`). The trial agent seeded the data itself, so its call counts are a lower bound for a cold agent.

## Result
10 of 11 jobs done end to end; the campaign was drafted but sending is blocked until SMS is set up (correct). 143 calls, 25 failed, 180,540 output characters. The job recipes in `app.guide --topic <job>` are good; proposals, drafts and hand-overs behave as the guide says.

| # | Job | Result | Calls | Failed | Chars | Minimum (est.) |
|---|---|---|---|---|---|---|
| 0 | First contact | done | 6 | 2 | 11,871 | 2 |
| 1 | Briefing (briefing_requested) | done | 21 | 5 | 27,552 | 6 |
| 2 | Menu import (menu_import) | 6 drafts | 18 | 2 | 24,361 | 11 |
| 3 | Phone booking with allergy | done | 3 | 0 | 7,666 | 2 |
| 4 | Takeaway draft check with modifiers | done | 6 | 3 | 18,381 | 2 |
| 5 | +5% price and an 86 | 2 proposals | 7 | 0 | 4,593 | 4 |
| 6 | Recipe draft (recipe_draft) | done | 11 | 1 | 14,245 | 7 |
| 7 | Purchase order (order_draft) | done | 6 | 0 | 6,672 | 5 |
| 8 | Schedule draft (schedule_draft) | done | 24 | 1 | 40,103 | 8 with a batch op |
| 9 | Review reply (review_reply_draft) | proposed | 9 | 0 | 8,786 | 7 |
| 10 | Campaign (campaign_draft) | drafted, send blocked | 19 | 4 | 13,543 | 7 |
| 11 | Refusals | refused | 12 | 7 | 2,723 | 4 |

## Where time was lost
1. No CLI screen shows an operation's params, types or JSON shapes (`<op> --help` printed the module screen). Item shapes for `proposals.create`, `checks.open` lines and `mods`, recipe lines were found by trial and error.
2. The root lists 18 of about 90 modules and its `describe?all=true` hint failed from the CLI; the guide's module map omits groups (register: days, shifts, sales; floor: areas, floor, tables, sections; guests: reviews, campaigns, messages, feedback, reach, journeys). The guide says `{module} {op}` but the working form is `app app.guide`.
3. Task flow: a claim lapsed after about a minute; the delivering op closed the app's ask but not the A2App task; 5 of 9 triggered jobs needed a re-claim and a manual `tasks complete`. The campaign ask stays open after completion. The task payload lacks the person's note and the outlet.
4. Oversized reads: menu.state 14.5k, menu.grid 13.4k, schedule.week 11 to 12k, availability 5.4k (no time filter, table ids not labels), recipes.get 4k (all allergen names each time), labour.settings 3.2k (other countries' rules), writes that echo whole records, the topics list on every guide answer.

## Other findings
- Money params: `--price 17.90` fails (the CLI sends a number); only `--prices '{"default":"17.90"}'` worked.
- People-only ops answer "is not here" (reads like a typo) and cannot be found with `--find`; the messaging settings op is invisible so the agent cannot name it in a hand-over; `inbox.route --record <campaign id>` failed.
- Silent server changes: `--source phone` stored as `agent`; audience `all` became `everyone`; `recipes.save --status live` saved a draft without saying so.
- Draft items in Drinks got tax class food and the Kitchen station (category defaults not inherited, or not reported).
- Delivering ops close asks with generic or empty results (recipe: "Drafted a recipe with 7 lines"; PO and review reply: empty), so the person never sees cost, margin, what is missing.
- `campaigns.get` said `ready:false` with an empty problems list; `cost_minor: null` unexplained; marketing email blocked until the public address is set.
- Labour strip graded the week 81.7% "bad" because 5 of 7 forecast days are zero (two days of history): flag a thin forecast instead.
- Schedule week shows staff and role ids, not names; no batch roster update (10 single updates).
- Small text uploads are only reachable inside pb_data; return them inline.
- Person surface: `shifts.x` wording "Your role cannot full register"; after an early close "yesterday" becomes today's date; the 86 preview does not say local or UTC; a booking's allergy is kept on the booking, not on the guest it creates.
- `schedule.clear` printed an `--approve` token to the agent ("a human must approve") while the guide says `--confirm true`.

## Untested (blocked in the trial): must be checked before release
- Whether the agent can bypass people-only ops by writing records directly with `a2app data <entity> update/create/delete`.
- Whether the agent can re-run a destructive op with the `--approve` token the CLI printed to it.

## Fixes ranked by impact
1. Show op params, types, enums and JSON shapes with examples to the agent (descriptions and help).
2. Make every module discoverable: a complete, generated module map in the guide; correct invoke form; the root hint that works.
3. Task flow: the delivering op completes the A2App task or the guide makes the closing call explicit; a longer lease or heartbeat; completing the task ends the app's ask; note and outlet in the payload.
4. Accept numbers for money params; `--price` as a shorthand for the default price.
5. Delivering ops take a result the person can read (cost, margin, what is missing); an op to end an ask that needs a person.
6. People-only ops: a clear "people only, hand it over with inbox.route --op X" path, listed in the guide.
7. Compact reads: fields/query filters on menu reads with options inside groups, availability by time with table labels, names in the schedule week, compact write answers for the agent, no topics list on every guide answer, no allergen list on every recipes.get.
8. Guide: complete module map, phone booking and phone order recipes, shapes and the closing op in every job recipe.
9. Campaign problems list every blocker send would raise and explain a null cost.
10. Tell the agent when the server changes what it sent (status, audience, source).
11. Batch roster update. 12. Small uploads inline. 13. Category defaults on draft items (or report them). 14. Thin forecast flag. 15. Local or UTC and the trading day in previews. 16. Verify the two bypass paths.
