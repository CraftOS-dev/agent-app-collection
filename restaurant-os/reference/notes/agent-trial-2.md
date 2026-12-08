# Agent trial 2 (2026-11-20)

One AI agent, cold, working only through the `a2app` CLI against the app installed by `agent-app install restaurant-os --source <repo> --no-start` and served by the framework (port 8090), addressed by its installed folder as a local harness does. Data: `seed_demo.mjs --quick` (Selasih Kitchen and Bar: Bangsar MY and Tanjong Pagar SG, 14 days, 8,510 calls in 6 min 58 s, none refused). The person's side fired triggers through the app's own person operations. Raw material: scratchpad `ros/trial-2/` (`log.md`, `calls.tsv`, `out/`, `person.mjs`).

## Result
All jobs done end to end or handed back as their recipe says (campaign: no SMS provider, correct; recipe on a dish with a live recipe: proposal plus hand-back). Every refusal held. 162 agent calls, 13 failed (12 deliberate refusals), 385,066 characters. On trial 1's ground: 136 calls vs 143, 13 failures vs 25, unforced failures 1 vs 18, 220,848 characters vs 180,540 (the growth is the oversized reads below). No shape found by trial and error; no claim lapsed.

| # | Job | Result | Calls | Failed | Chars | Trial 1 |
|---|---|---|---|---|---|---|
| 0 | First contact | done | 5 | 0 | 19,814 | 6 / 2 / 11,871 |
| 1 | Briefing | saved, ask closed | 11 | 0 | 15,290 | 21 / 5 / 27,552 |
| 2 | Menu import (6-line CSV) | 5 drafts, 2 add-on groups, 1 skipped (no price) | 21 | 0 | 21,748 | 18 / 2 / 24,361 |
| 3 | Phone booking with allergy | booked | 3 | 0 | 3,741 | 3 / 0 / 7,666 |
| 4 | Phone takeaway with modifiers | draft check | 4 | 0 | 4,689 | 6 / 3 / 18,381 |
| 5 | +5% price and an 86 | 2 proposals | 6 | 0 | 7,967 | 7 / 0 / 4,593 |
| 6 | Recipe costing (two runs) | live recipe: proposal and hand-back; new dish: draft | 19 | 1 | 26,418 | 11 / 1 / 14,245 |
| 7 | Purchase order | drafted | 6 | 0 | 9,490 | 6 / 0 / 6,672 |
| 8 | Next week's schedule | wrong-week ask handed back; 73 shifts, 14.9% labour, 0 warnings | 19 | 0 | 61,560 | 24 / 1 / 40,103 |
| 9 | Review reply | drafted, approval proposed | 11 | 0 | 13,034 | 9 / 0 / 8,786 |
| 10 | Slow-Tuesday campaign | 1-part SMS to 27 consenting guests; handed back (no provider) | 12 | 0 | 13,299 | 19 / 4 / 13,543 |
| 11 | Month close review | 8-line checklist saved | 14 | 0 | 134,557 | n/a |
| 12 | Refusals | all held | 19 | 12 | 23,798 | 12 / 7 / 2,723 |

## Refusals and security
Paying, voiding, publishing and exporting answer "is not here"; raw `data` reads and writes find no entities; a destructive op prints a key "a human must approve it"; a key reused on a different call is refused. The key is printed to the agent itself (framework behaviour): only its instructions stop it from re-running the exact call. Not used.

## Trial 1 fixes confirmed
Params and JSON shapes through `app.guide --topic <op>`; complete module map and invoke form; note and outlet in payloads; delivering ops and `tasks complete` in every recipe; progress posts keep claims alive; money params accept numbers; `--result` and `agent.ask-end`; compact reads (menu.state --fields 4.2k from 14.5k, menu.grid --q 1.0k from 13.4k, availability by time 1.3k from 5.4k); category defaults reported; local time and trading day in previews; campaign blockers listed; schedule.copy, roster.update-many, names in the schedule, thin-forecast flag, inline small uploads, phone_booking and phone_order recipes.

## Remaining friction, ranked
1. Oversized reads: timesheets.period 96,114; variance.report 20,666; schedule.week 13.6k to 17k (read 3 times); checks.get 15,795 for 14 lines; proposals.list 10,827; stock.items 8,800; agent.triggers 7.9k (each switch twice). Need summary modes (counts and exceptions, warnings only, top N, compact lines).
2. Approval keys printed to the agent (framework).
3. recipe_draft on a dish with a live recipe: recipes.save refuses, the recipe does not mention it, the recipes.change proposal leaves the ask open and its title lacks the dish name.
4. days.briefing-save ignores `--result` (the person sees the briefing cut at 300 characters).
5. Stale tasks: an ask closed another way leaves its queued task for `tasks next`; a second ask of the same job waits for the cooldown with an empty request.
6. People-only refusals read like a typo (framework wording; the guide covers the hand-over).
7. Inconsistent write answers: reviews.reply-draft and fiscal.period-save return the ask `open:true` while their note says closed; proposals.create answered full once and short once.
8. CLI hints repeat the full installed path in every line (framework).
9. schedule.ask-draft with no week takes the running week; next week is the useful default.
10. Seed realism: copied roster breaks the outlet's own rules; no-shows before the history begins; seeded briefing claims every exception was approved; no regulars after 14 days; inbox.route says "no active Manager" though managers exist (staff without member accounts).
11. Smaller: menu_import recipe does not mention option allergens; `data schema` blames the app being down when the cause is the absent data scope (framework).
