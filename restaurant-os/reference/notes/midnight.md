# Midnight: the hours between the outlet's midnight and its trading cutoff (notes)

Builder: midnight, 2026-11-20. Scratch: `SCR/midnight/` (`base` APP at the start, `app` the working copy, `run` and `runb` run copies of the new and the old code, `sim.sh` and `polish.sh` the clock runs, `logs/`). Port 3255. Input: two checks that failed only just after the outlet's midnight on old and new code alike (agent-polish's full run, 01:48 to 02:35 on this machine), and a `polish/ui.mjs` step that timed out.

## Verdicts

| Failure | Who was wrong | Why |
|---|---|---|
| `home-reports/flows.mjs` "empty outlet: Home answers clean zeros" | **the app** | Home's SALES BY HOUR window shrank near the end of the trading day. It widens a short window to eight hours around the hours that matter, but clamped its end at the trading day's last hour (03:00 at a 04:00 cutoff) without moving its start back: an empty outlet showed 7 hours at 00:30, 6 at 01:40 (22:00 to 03:00), 4 at 03:50, and an outlet that sold past midnight (last week's hours count too) showed 7 all evening. |
| `integration-3/e2e.mjs` AU "Home shows labour as a share of net sales after two punches" | **the test** | It ran at 04:28 in Sydney (02:28 on this machine, Asia/Tokyo; the AU outlet takes Australia/Sydney, UTC+11 in November), not after midnight. Its clock-in "two hours ago" (02:28) belongs to the trading day before the 04:00 cutoff, so Home's new day had no labour (`{"hours":0,"minor":0,"pct_bp":0}`). That is right: a punch counts on the trading day of its clock-in. The test raced the cutoff (wrong from 04:00 to about 06:00, and whenever the cutoff passed between its sales and Home's read). |
| `polish/ui.mjs` "a party armed to seat" (timed out) | **the test** | It clicked the first "Seat" on the host stand to arm a party. An arriving booking's Seat seats it in one tap when its own tables are free (by design, `quickSeat`), and arms only otherwise, so whether a party arms depends on the demo's minute. |
| `home-reports/flows.mjs` "Home typical day ... -> 2500" (found here, at 03:50 Kuala Lumpur) | **the test** | Its last-week sales two hours either side of "now" land in that day's noon hour when the suite runs at 10:xx or 14:xx New York time (23:xx or 03:xx in Kuala Lumpur), so the noon median is 4200 or 5850, not 2500. Failed the same on the old code. |

Everything else that reads "today" was already on the trading day and stays as it was: `home.today`'s net, checks, covers, open checks and ticket time, the comparison with the same weekday last week up to the same local time (the cut is that calendar day minus seven at the same wall time, which falls in the trading day minus seven), the typical day, labour (punches carry the trading day of the clock-in; `labourCost` reads by that day), `daySummary` (`reports.day`), the report presets today and yesterday, `labour.today`, `days.current`. The new midnight test proves each at 22:30, 00:30, 03:50 and 04:10; on the old code only the window checks fail.

## App fixes

- `pb/pb_hooks/lib_reports_home.js` `hoursOf`: a window shorter than eight hours grows around its hours but never past the trading day's last hour: `lo = max(0, min(lo - floor(grow / 2), 23 - 7))`, `hi = lo + 7`. At 00:30 with no opening hours: 20:00 to 03:00 (was 21:00 to 03:00); at 03:50: 20:00 to 03:00 (was 00:00 to 03:00); at 04:10: 04:00 to 11:00 (unchanged); the hours that sold and now are always inside. The frontend needed nothing (`Hours.tsx` finds the now marker by the hour's value, rows are in trading order).
- `home.today` reads the clock once (`nowMs`) and works out the local time and trading day from it (`localTime(app, id, iso)`), also for each row of the outlets strip, so the day, the hours and last week's cut agree even at the cutoff instant (it read the clock two or three times).
- `pb/pb_hooks/lib_team_clock.js` `punchOp`: the punch's trading day comes from the punch's own instant (`localTime(..., isoOf(now)).trading_day`), not from a second reading of the clock (a tap at 03:59:59.999 could be stamped 03:59 and filed on the new day).

`node tools/gen.mjs` was run in APP (646 operations, unchanged). No frontend change; `npm run build` passes.

## Test fixes

- `integration-3/e2e.mjs`: the browser (so setup, which takes the browser's zone when the country lists it) runs on the Australian zone (Perth, Darwin, Brisbane, Adelaide, Sydney: UTC+8 to UTC+11) farthest from its 04:00 cutoff at the moment, as `safety/flows.mjs` pins its zone; at least an hour either side whatever the season (new check, so 31 checks). The clock-in is two hours back or the start of Home's trading day, whichever is later. The scenario is unchanged.
- `polish/ui.mjs`: arms a party by tapping an arriving booking's row (or a waiting party's Seat), which always arms; the floor and strip checks are unchanged.
- `home-reports/flows.mjs`: the typical-noon expectation adds last week's 44.00 or 77.00 sale when it falls in that day's noon hour at the suite's moment (median 2500, 4200 or 5850); the check is the same one.

## New test: `reference/tests/midnight/`

- `flows.mjs` (54 checks): a Kuala Lumpur outlet (UTC+8, cutoff 04:00) sells through the register and punches on a time clock device through a Thursday night last week (21:00, 23:50, 00:20, 01:00, 03:55, and Friday's 04:05; Thursday then closed, so its facts come from the cache) and this week (sales at 21:00, 23:50, 00:20, 01:00, 03:45, 04:05; Sam in 20:00 to 03:40, Mia in at 00:10 on Friday's date to 03:30, Tia in at 04:02), the clock moved to each moment. At 22:30, 00:30, 03:50 and 04:10 it reads Home, `reports.day`, `reports.sales` (today by hour, yesterday), `labour.today` and `days.current`: the trading day, net and checks so far, last week up to the same local time, at least eight hours in trading order with now and every hour that sold, the typical weekday hour by hour, labour minutes (a clock-in after midnight belongs to Thursday), its cost and share, the same figures in every read. At 04:10 Friday has begun (its own sale and clock-in, the window from 04:00, yesterday = Thursday with the whole night: five sales and 660 minutes).
- The simulated clock is scratch only, like every builder's `testhooks/`: `testhooks/zzclock.js` replaces `Date` in each PocketBase VM (offset in `$app.store()`, shared by every VM), `test.clock-set --at <ISO>` moves it (empty: the real clock) and answers `installed` only when both libraries require it. `install.mjs <scratch app>` copies the hooks and puts `require(zzclock.js)` at the top of the copy's `lib_util.js` and `lib_ops.js` (every operation, job and cron loads one of them first); `--undo` takes it out; it refuses the delivered folder. PocketBase's own `created`/`updated` stamps stay on the real clock (nothing here reads them).
- Run: `node reference/tests/midnight/install.mjs <scratch app>`, `node tools/gen.mjs` (in the copy), reset, `tools/dev/serve.sh <scratch app> <port>`, `node reference/tests/midnight/flows.mjs <scratch app> <port>`.

## Proof at simulated hours

Each run on a fresh database (the demo database for `polish/ui.mjs`), the server on the scratch clock (`test.clock-set`), the test process and its browsers on the same clock (`SCR/midnight/shiftall.mjs`: `Date` shifted, every Playwright context `clock.install`ed). Old = APP at the start (`runb`), new = these changes (`run`). Hours are the outlet's local time: Kuala Lumpur for home-reports and the demo, Sydney (the AU default) for the e2e.

| Test | 22:30 | 00:30 | 03:50 | 04:10 |
|---|---|---|---|---|
| `home-reports/flows.mjs`, old | 74/74 | 73/74 (clean zeros: 7 hours) | 72/74 (clean zeros: 4 hours; typical noon) | 74/74 |
| `home-reports/flows.mjs`, new | 74/74 | 74/74 | 74/74 (73/74 before the typical-noon fix) | 74/74 |
| `integration-3/e2e.mjs`, old test | 30/30 | 30/30 | 30/30 | 29/30 (labour `{"hours":0,"minor":0,"pct_bp":0}`, the failure as reported) |
| `integration-3/e2e.mjs`, new test | 31/31 (Perth, 19:30) | 31/31 (Perth, 21:30) | 31/31 (Perth, 00:50) | 31/31 (Perth, 01:10) |
| `polish/ui.mjs`, old test (demo Friday) | times out arming a party (also at 20:30, the agent-polish moment) | 21/21 | 21/21 | 21/21 |
| `polish/ui.mjs`, new test | 22/22 (and 22/22 at 20:30) | 21/21 | 21/21 | 21/21 |
| `midnight/flows.mjs`, old app (one run, all four moments) | window FAIL | window FAIL | window FAIL | ok: 51/54 |
| `midnight/flows.mjs`, new app (one run) | ok | ok | ok | ok: 54/54 |

Also: home-reports new at 23:30 (10:30 in New York, the 77.00 collision) 74/74; the e2e new test at 05:45 Sydney picked Sydney (105 minutes after its cutoff) and clocked in at 04:00, the start of the trading day, instead of 03:47: 31/31. After midnight there is no arriving booking on the demo's host stand, so `ui.mjs` skips the armed step there (21 checks, as before). Home at 00:51 in Perth (`SCR/midnight/logs/i3shots.run.0350/22-home-labour.1024.light.png`): "Thu, 26 Nov · 12:51 AM", eight hours 8 pm to 3 am with the now marker after 12 am, Labour shown.

## Suites on a fresh copy of APP

`SCR/midnight/final` (APP after the copy back, `npm run build` there passes), each test on a fresh database with only its builder's scratch hooks, on the real clock from 03:36 to 03:44 on this machine (02:36 to 02:44 in Kuala Lumpur, after midnight; 05:36 to 05:44 in Sydney, inside the window where the old e2e failed):

- home-reports: flows 74/74, perf 3/3
- integration-3: backend 56/56, public_i18n 9/9, e2e 31/31 (it chose Sydney at 05:39, 99 minutes after the cutoff, and clocked in from 04:00)
- team: flows 153/153, e2e 24/24
- polish: flows 37/37; on the quick demo (`SCR/agent-polish/quick0`, with that seed's `.seal-key`: without it every staff PIN is wrong) labour_check 4/4, timing (checks.pay table 42 ms, counter 64 ms server median), ui 22/22 at 8:30 pm on the demo Friday (scratch clock)
- midnight: flows 54/54

No console errors in the browser suites; no `[ro] failed`, ReferenceError or TypeError in the server logs.

## For other builders

- Register: `lib_sales` takes the sale's day from the open day record (`lib_days.current`, which reads the clock again), not from the instant the sale closes; the same sub-millisecond race at the cutoff as the punch had. Left alone (the register's file, and early close depends on it).
- Team (read, not tested): a shift whose start is between midnight and the cutoff (say 01:00 on Thursday's row) is placed on that calendar date (`shiftTimes`, `shiftNear` use `utcOf(zone, day, start)`), so it reads as early Thursday morning, which is Wednesday's trading day. Shifts that start in the evening and run past midnight (the usual late shift) are right. Worth a decision if late venues start shifts after midnight.
- Test writers: a check that reads "today" should take the day from the answer (`home.today.day`, `days.current.today`) or pin the outlet's zone away from its cutoff (`safety/flows.mjs`, `integration-3/e2e.mjs`), and fixtures placed relative to "now" can land in a fixed hour they also assert on (the typical-noon case above). `reference/tests/midnight/` has a clock to run any suite at a chosen moment.
