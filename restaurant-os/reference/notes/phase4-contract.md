# Phase 4 contract (team)

Binding for the team builder. Migrations `17400090xx` to `17400099xx`. Field types as phase1-contract. Kernel `staff` (with `pay` json, PIN, role, outlets) and `roles` already exist; never duplicate them.

| Collection | Fields |
|---|---|
| `availability` | staff rel, weekly json `{ 1..7: [{ from: hhmm, to: hhmm }] }` (empty day = unavailable), notes text, updated date |
| `time_off` | staff rel, from day, to day, part (`full`,`am`,`pm`), kind text, status (`requested`,`approved`,`declined`,`cancelled`), decided_by text, note text |
| `schedule_weeks` | outlet rel, week day (the first day of the outlet's week), status (`draft`,`published`), published_at date, published_version num, labour_target json `{ kind: 'pct'|'splh', value }`, forecast json (by day and hour, from sales history), notes text, agent_asks json |
| `shifts` | week rel, outlet rel, staff rel (empty = open shift), role rel, station text, day day, start hhmm, end hhmm (may pass midnight: end < start means next day), break_min num, note text, status (`draft`,`published`,`cancelled`), changed_after_publish bool, made_by text |
| `shift_swaps` | shift rel, from_staff rel, to_staff rel, kind (`swap`,`give_away`,`pick_up`), status (`asked`,`accepted`,`approved`,`declined`,`cancelled`), decided_by text |
| `punches` | staff rel, outlet rel, device rel, kind (`in`,`out`,`break_start`,`break_end`), at date, source (`kiosk`,`phone`,`manager`), geo json (phone only), flagged bool, flag_reason text, edited_by text, edit_reason text, original_at date |
| `timesheets` | staff rel, outlet rel, from day, to day, days json (worked minutes, breaks, overtime by rule), totals json, exceptions json, status (`open`,`approved`,`exported`), approved_by text |
| `tip_pools` | outlet rel, name text, method (`hours`,`points`,`percent`), roles json `[{ role, points?, pct? }]`, sources json (card tips, cash tips declared, service charge share), active bool |
| `tip_runs` | pool rel, from day, to day, total_minor minor, shares json `[{ staff, role, hours, points, share_minor, math }]`, status (`draft`,`approved`,`exported`) |
| `labour_settings` | outlet rel, rules json (from `data/labour_rules.js` by country, owner overrides: max_day_min, max_week_min, min_rest_min, break_rules, overtime thresholds, notice_days, minor rules), week_start num |

Data: `pb/pb_hooks/data/labour_rules.js` keyed by country code with sources and `verified` flags (never guess a number; null when unknown). The research notes name US Fair Workweek cities, California meal and rest premiums, UK Working Time Regulations and Living Wage, EU working time, Australian Hospitality Award penalty rates, Malaysian Employment Act (45 h week, OT 1.5x, rest day and holiday rates), Mexico weekly cap, Japan.

Contracts:
```
lib_team.forecast(app, outletId, weekDay) -> { by_day: [{ day, sales_minor, covers, by_hour: [...] }] }   // median of the same weekday over the last 4 weeks of sales
lib_team.labourCost(app, outletId, from, to) -> { scheduled_minor, actual_minor, hours_scheduled, hours_actual }   // for Home and reports
lib_team.onDuty(app, outletId, at) -> [staff]
```
Exceptions: plain code (cron) writes `missed_clock_out` and `overtime_risk` rows into the register's `exceptions` collection (your migration adds those kinds to its select field: authorised); the register's `exception_review` job then fires once on that record when its switch is on.
Agent job (`jobs_team.js`): `schedule_draft { week_id }`: drafts shifts from forecast, availability, time off and the outlet's labour rules (allow, draft only); publishing, approving timesheets and tip runs, payroll export and punch edits are people only (deny).
Authorised edits: the reports place gets a Labour tab (edit `pages/reports/index.tsx` to register it, your page in `pages/reports/Labour.tsx`); the kiosk device kind's view is yours (`deviceViews.kiosk`).
