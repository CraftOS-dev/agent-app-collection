# Agent trial 3 (2026-12-03): the CLI, cold

One AI agent with no guide and no source, only `a2app <app folder>` against the live demo copy (served by `tools/dev/serve.sh` on port 3397, `tools/dev/live_service.mjs` trading; the copy's `manifest.json` given `port` and `.a2app/serve.json` so the client finds it), eight jobs about the service right now.

## Result
59 calls. Done: today's sales, guests and busy tables (15 calls); who is working, the managers, who starts later (16); the server with most tables (0 extra: floor.live); the longest-seated table and its dishes (6); kitchen lateness and the busiest station (2); a draft item "Teh Halia (ginger tea)" at MYR 7.50 in Drinks (8, left as a draft). Stopped as asked: an item photo (it found `items.set-photo --item --path`). Not possible by design: a staff photo (people only).

## Fixed in the app the same day
- floor.live for your AI agent: the room in words (counts, areas, one row per busy table: state, guests, server, minutes seated, total, courses sent, dishes ready; free tables by label); `--full true` for the drawing. 21.4k to 3.2k characters.
- The guide's rules: "What is happening now" (home.today, floor.live, kitchen.overview, bookings.day, clock.board) and "shifts.* are cash-drawer shifts; the rota is schedule.week and roster.*".
- clock.board: `managers_on_duty`, `since_local` on each person, `later` (shifts later today, beside `soon` within two hours).
- items.set-photo and staff.set-photo: the missing-file error names `--path` (an absolute path; JPEG, PNG or WebP, 5 MB at most).
- staff.photo says setting one is for people (Settings > Staff, the Team person sheet, their own Me page).
- home.today says net sales are after refunds and hours, order types and tenders before (the trial saw a MYR 75.90 gap: the morning's refund).

## Framework (agent-app CLI, not changed here)
1. An op runs only as `<module> <module.op>`: `home.today` alone and `home today` answer "is not here" with 2k of general help, no "did you mean".
2. `<module> <op> --help` reprints the module screen; params come only from `app.guide --topic <op>` (the guide says so, a cold agent never reaches it) or from an `unknown_field` error, which lists names without types, units or required.
3. The root lists 18 of the modules without a "more" line; its own hint `describe?all=true` answers "is not here".
4. `--find` searches names only (duty, manager, profile find nothing) and prints locations, not commands.
5. Every "→" footer repeats the full app path; descriptions in listings are cut at 140 characters with no way to read the rest.
