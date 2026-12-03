# Home and reports (phase 1): notes

Builder: home-reports, 2026-11-19. Scratch: `SCR/home-reports/app` (port 3246), integration copy `SCR/home-reports/int` (APP with floor, kitchen and these files). Tests: `reference/tests/home-reports/`.

## What was built

BUILD_SPEC 2.2 "reports v1 and Home" and 11.4 end to end: data, 8 operations, the agent rule (reads allowed, the export people only), Home's widgets and the Reports place.

- **Migration** `pb/pb_migrations/1740004000_reports.js`: `report_facts` (narrow fact rows of closed trading days: kind `sale`, `line`, `pay`, `tax`, each with its trading day, local hour, weekday, order type, server and the sale's tenders) and `report_days` (which outlet day is cached, with the derivation version). Closed to the raw API.
- **Libraries**: `lib_reports.js` (the period resolver, the facts derivation and cache, `totals`, `salesBy`, `salesBy2`, the contract `daySummary(app, outletId, day)`), `lib_reports_home.js` (`home.today`), `lib_reports_ops.js` (the reports and the CSV export).
- **Catalog** (8 ops, `cat_reports_core.js`): `home.today`, `reports.day`, `reports.sales`, `reports.exceptions`, `reports.tax`, `reports.z-history`, `reports.kitchen` (GET, agent allow, back office only), `reports.export` (GET, agent deny: a data export). Perms: `reports:view`; exceptions, tax, Z and `reports.day` also `money:view`; kitchen also `kitchen:full`. Describe sizes: home 335, reports 1,331; root 1,985 with every phase 1 module.
- **Auto-discovered**: `guide_reports.js`; `events_reports.js` (`day.closed` works out the closed day's facts inside the close).
- **Frontend**:
  - `components/reports/charts.tsx`: the chart kit, hand-built SVG (no library): `Bars` (bars, stacked bars, diverging bars with `colorOf`, a line over bars on the same or a right axis, a "now" marker, a selected column, drill-down by click or Enter), `Donut` (shares of a whole only), `BarList` (horizontal bars with a compare tick, rows are buttons when they drill), `Sparkline`, `HeatStrip` (weekday by hour), `Legend`, `ChartTip`. Hairline grid, mono tick labels, crosshair and tooltip with exact figures, keyboard focus (arrows, Home, End, Enter, Escape) with an aria-live readout, 150 ms opacity fades only, theme tokens for light and dark, series colours by meaning.
  - `components/reports/parts.tsx` (delta chip, readout strip, filter bar with outlet, period presets, compare, drill chips, CSV export, table panel, order type and exception kind names and colours), `format.ts` (hours on the outlet's clock, m:ss, shares), `types.ts` (every answer).
  - `components/home/*`: `data.ts` (one shared `home.today` read for every widget, per viewer and outlet, reloaded on realtime changes at most every 1.5 s and once a minute), `Now.tsx` (NOW: net sales, covers or orders for counter-only businesses, open checks with the amount open, average ticket time, each with a change chip against the same weekday last week at the same local time; with two or more outlets the panel opens on a sortable outlet strip: net, change, covers, 7-day sparkline, a row switches the outlet), `Hours.tsx` (SALES BY HOUR: today's bars, the typical weekday as a line, the now marker; a bar opens that hour's items), `Briefing.tsx` (the briefing slot: your AI agent black and white with Sparkle, the latest briefing and its day, its open proposals as suggested actions, "Write briefing" for the day it would brief next or a quiet "Write a fresh briefing", the ask followed with `AgentAskStatus` and Retry), `Mix.tsx` (CHANNEL MIX donut and list, TOP ITEMS bar list, TENDERS share strip and figures; each row drills into the sales report), `widgets.ts`.
  - `pages/reports/*`: one Reports place with tabs Sales, Exceptions, Tax, Z history, Kitchen; each opens on its figures and a chart, the table below; period (today, yesterday, this week, last week, this month, any range on the calendar), compare switch with its range, outlet picker (two or more outlets), CSV export, drill-down (Sales: a day opens its hours, an hour or a category its items, an item its days, a server or an order type its items or hours, a heat cell its weekday and hour; Exceptions: a day, a person, a reason, a kind; Kitchen: a station). While new params load the previous answer stays dimmed (`useReport` marks it stale), never passed off as the new one; each report reloads only on the collections it reads, at most every 5 s from other people's changes. The exceptions list shows 60 rows and pages on scroll.
  - `i18n/home.en.ts` (`hw.*`), `i18n/reports.en.ts` (`rep.*`).

## Definitions (the register's words)

- A sale counts on its trading day (`sales.day`, set by the register, which honours the cutoff). Training sales never count; exceptions of training checks never count. A sale reversed by a reopen (a refund of kind `reopen`) is left out and its re-close counts.
- **Net** = sales before tax and tips, after discounts and comps, with the service charge, less refunds before tax (refunds count on their own day). **Gross** = what sales took with tax, before refunds (as the register's day figures). **Item net** = a line after discounts and comps, before tax. Avg check = net per check.
- Hours are the outlet's local wall hours, exact across daylight saving (a CASE on the change instants, found by bisection), in trading order from the cutoff hour.
- Home's change chips compare with the same weekday a week before, up to the same local wall time. The typical day is, per hour, the median of the last four same weekdays that sold. Average ticket time is fire to bump (`kitchen_tickets.secs`) of bumped tickets of the trading day.
- Compare periods: a week before for up to seven days; the month before (same days, or the whole month) for a month from its first day; else the same length just before.

## Decisions

- **Facts cache.** The sales rows are wide (lines, payments, totals and tax JSON), so reading 90 days of them, and above all extracting line JSON, was slow in PocketBase's SQLite (item report for a month 0.8 s, 90 days 2.5 s). A closed trading day never changes (sales are write-once, a reopen is refused once its day is closed, refunds are read from their own table), so its facts are derived once into `report_facts`, at `day.closed` (inside the close, about 0.2 s) or on the first read of a day closed before this existed. Open days are derived from the sales on the fly by the same SQL. A failed cache leaves the day to the live derivation, so figures never depend on it. `FACTS_VERSION` rebuilds cached days when the derivation changes. Category in a cached day is the item's category when the day closed.
- **Index steering.** SQLite chose the unique `(outlet, training, number)` index over `(outlet, day)` for `day = ?` (a scan of every sale of the outlet: 170 ms per query with 36,000 sales). `+s.training`, `+training` and `+kt.status` keep it on the day indexes (2 ms).
- **The outlet strip lives inside NOW**: the frame numbers every widget even when it renders nothing, so a separate strip widget would leave a gap in the numbers with one outlet. Outlets keep their own currencies; nothing is summed across outlets.
- **Tenders is a wide panel** (a share strip and one figure per tender), so with the kitchen's third-size panel at order 55 the kitchen, channel mix and top items fill one row of thirds.
- **Channel mix groups by order type** (`mode`); delivery partners arrive with the channels module (phase 5).
- **Briefing target** = the last closed trading day, else today (the same default as `days.ask-briefing`). Suggested actions = your AI agent's pending proposals for this outlet or the whole business, newest four, each linking to its proposal.
- **Default periods**: Sales, Exceptions and Kitchen open on today; Tax on this month; Z history on this week. Weeks start on the outlet locale's first day (`Intl.Locale` week info), sent as `week_start`.
- **Range text** is written "1 Oct to 19 Oct" (`rep.range`), not with the kernel's `fmtRange`, which prints an en dash.

## Tests (reference/tests/home-reports; scratch-only ops in `testhooks/`, never shipped)

- `flows.mjs` 74/74, on the scratch app and again on APP's merged state (floor and kitchen in): read sweeps before setup (anonymous, agent), on an empty outlet as the owner, a manager member, the agent, a server on a register (403 `not_on_device`), a kitchen screen and a cook member (refused), no 5xx; clean zeros; register flows through the register's own ops (cash with service charge, split tenders, comp with a manager PIN, line discount, void after fire, a training sale, a refund of one line, a reopen and re-close) checked against Home, `reports.day`, sales, exceptions, tax and the register's day figures; hand-computed New York fixtures over the end of daylight saving (trading cutoff: the 00:45 sale of 1 Nov on 31 Oct; 19:00 holding both evenings; training and the reversed sale out; refunds on their own day; tenders, tips, drill-downs by item and order type; exceptions with the training void out; tax 8.875% base and refund; Z over and short; kitchen average, median, 90th percentile, amber and red by station and local hour); the same answers again from the cache once the days are closed, and a period of cached and open days; Home against last week at this moment (sales, covers, open checks, ticket time) and the typical day median; two outlets in their currencies; the briefing (asked once, the agent cannot ask, its save and its 86 proposal shown as an action); CSV export of every report; the export refused to the agent; the guide; closing a day caches it at once and reads the same.
- `perf.mjs` 3/3: 51,000 sales seeded (90 days of about 400 a day at a Malaysian outlet, 150 a day at a London outlet) with `test.rseed` in the register's shapes. `home.today` median 46 ms round trip (server 23 ms, p95 59 ms). Month reports 16 to 211 ms (by item 211, by category 168, tax 112, kitchen 149); 90 days 29 to 486 ms. One-time cache of days closed without the event: about 130 ms a day.
- `shots.mjs`: 108 screenshots, taken on the integrated app (APP with floor and kitchen), of Home (empty, one outlet on a busy evening, two outlets) and every report (sales by hour, week with compare, day stacked by order type, category, item, order type, tender, a drill-down, exceptions, tax, Z history, kitchen, and the empty reports) in light and dark at 1440, 1024 (touch) and 390: no console errors, nothing wider than the window; reviewed against BUILD_SPEC 0.2 (no subtitles, one primary action, colours by meaning, nothing cut off).
- Scans: no U+2013 or U+2014, no emoji, no placeholder copy in these files. `npm run build` and `tsc` pass.
- Run: copy `testhooks/*.js` into a scratch app's `pb/pb_hooks`, `node tools/gen.mjs`, `node tools/framework.mjs` (events.json declares `briefing_requested`), reset, `tools/dev/serve.sh <app> 3246`, `node <test> <app dir> 3246` (`perf.mjs` and `shots.mjs` take `--fresh` or reset first).

## Contract changes

- `lib_reports.daySummary` answers the BUILD_SPEC 3.5 fields (`net_minor, gross_minor, tax_minor, covers, checks, avg_check_minor, by_hour, by_channel, top_items, voids_minor, comps_minor, discounts_minor, labour_minor` null until phase 4) plus `outlet, outlet_name, currency, day, weekday, refunds_minor, tips_minor, service_minor, voids, comps, discounts`. `by_channel` rows are `{ mode, net_minor, checks, covers }`.
- Ops beyond the phase 1 list: `reports.day` (the day in short, the agent's one read for a briefing).
- `events_reports.js` (the kernel's `events_<module>.js` convention) is not in BUILD_SPEC 13's home-reports row; it is a home-reports file.
- New collections `report_facts`, `report_days` (derived data).
- Home widget orders: NOW 10 (wide), SALES BY HOUR 20 (wide), briefing slot 40 (narrow), CHANNEL MIX 60 and TOP ITEMS 70 (thirds), TENDERS 80 (wide).

## For other builders

- Kernel frontend: `lib/format.ts` `fmtRange` (Intl `formatRange`) prints an en dash (U+2013), shown in the `DateRange` control between the two days: against BUILD_SPEC 0.2.
- Kernel frontend: a Home widget that renders nothing still takes a number (the Floor panel for an outlet with no floor skips "06"); a `when` on `HomeWidget` or numbering rendered panels only would fix it.
- Kernel backend: `report_facts` and `report_days` could join the agent's hidden collections in `tools/gen.mjs` (derived data, the reports are the way to read it).
- Kitchen: the Home "Kitchen" panel (third size) wraps station names letter by letter at 1024 px ("Kit / ch / en").
- Register: the `briefing_requested` instruction could read `reports.day` (one call with hours, order types and items) and make its "things to do" proposals, which Home then shows as the briefing's suggested actions. The register's day figures compute the average check from the total with tax, and subtract a reopen refund (with its cash rounding) rather than leaving the reversed sale out, so its net can differ from Home's by that rounding.

## Gaps

- Labour against sales (phase 4), delivery partners in the channel mix (phase 5), and an all-outlets total (outlets keep their own currencies; no exchange rates until phase 6).
- Refunds are not attributed to hours or items (they count on their day's totals).
- A business that never closes its trading days reads every report from the sales (correct, slower over long periods).
