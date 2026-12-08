# Outreach OS frontend (builder notes, 2026-11-15, redesigned 2026-11-16)

React 19, Tailwind 4, the agent-app kit, served by PocketBase from `pb/pb_public`. Built against the real
operations (backend in APP) and the demo seed; the scratch stub used early on never entered APP.

## What is built

Pages (routes in `components/shell/Frame.tsx`, lazy chunks prefetched after the first paint):

| Route | Page | Main read |
|---|---|---|
| `#/` | Home: first run (one line, the track hero looping sample people, Start your first outreach, Preview with sample data) or the data Home (figure column beside the track, Today axis beside Waiting for you, outreach cards, Last 14 days beside the activity). `?preview=1` shows the data Home from `lib/sample.ts`. | `app.home` |
| `#/new` | New outreach: three steps on a line of rings (About with "Add a link"; People as paste, Import CSV or "Find people" with the live preview arriving row by row; Start with the plan timeline, the Review switch, Start outreach and Save as draft). | `settings.get`, `people.preview` |
| `#/outreach/:id?tab=` | One outreach: the header (name, status, primary action, menu) and the compact live track above nine tabs (`pages/outreach/tabs/`, the tab in the URL, phone: the tab row scrolls): Overview (key numbers, Waiting for you, the plan card, the top 3 suggestions, last 14 days, activity), People (the table with Group and Fit, the group filter, bulk Move to group, Research, Stop, Remove), Target groups (a card per group: criteria chips, angle, figures, Find people with its live state; Edit, Pause or Resume, Duplicate, Delete; suggested ones dashed with Accept and Dismiss; Ungrouped), Brief (fields saved on leave, the first email preview), Emails (by person on a day line, filters with counts, a group filter, Approve all), Replies (the Replies page scoped), Plan and analysis (plan and results sections, Update the plan and Analyse the results with live state, suggestions with Apply and Dismiss, versions), Results (figure strip, funnel, daily bars with the cumulative reply rate, by step, group, label, weekday and hour, outcomes, CSV; nothing sent: faint outlines and the one action), Settings (this outreach's overrides with Global or Reset). | `outreach.get`, `groups.list`, `people.list`, `brief.get`, `emails.list --by person`, `replies.list`, `plans.list/get`, `suggestions.list`, `results.get`, `outreach.settings-get` |
| `#/outreach` | Two tabs. Outreaches (default): the strip across every outreach and one live card per outreach, running first (name, status dot, the autopilot's state in words, your AI agent's request state with Ask again, mini track, lead target bar, figures, 14-day sparkline, Pause or Resume, Open). All leads (`?view=leads`, also opened by `?col=` or `?q=`): the compact track and the people table with an Outreach column and Export. First run: the demo track and Start your first outreach. A click on a station or outcome (Home too) opens All leads filtered to it. | `outreach.list`, `app.home`, `people.list` |
| `#/review` | The Focus queue: person cards (brief with source cards left, the emails on a Day 0 / 4 / 8 timeline right) and answer cards; A, E, C, S, T, J, K; Approve all (n); failed sends with Retry; "All caught up" with today's sends on a time line. | `emails.list --status review`, `app.home` (empty state) |
| `#/replies` | Rail, list, thread as chat bubbles; label chips in their colours; Draft answer, Write my own answer, Mark as meeting, Done. No replies yet: the line-art state. | `replies.list`, `replies.get` |
| `#/settings` | Sending (follow-up plan timeline, 24-hour send window bars with draggable ends), Sender, Do not contact, Your AI agent, Demo. Every control saves at once. | `settings.get`, `dnc.list` |

The person sheet (`components/PersonSheet.tsx`, `people.get`): header with Stop, Mark as meeting, Not
interested; the brief with every fact's source; the email timeline (emails with status and time, replies with
label and your AI agent's summary); the history.

### The pipeline flow (removed)

The Sankey (`components/flow/`) was replaced by the track hero in the redesign below and deleted; the
fix-round notes further down describe it as it was.

### Kernel copied from Venture OS (renamed `--vo-*` to `--oo-*`, trimmed)

`theme.css`, `components/ui.tsx` (no PIN, money, days, board, citations or saved views), `components/charts.tsx`
(BarChart with bars rising once, StageBar, Legend), `components/agent.tsx` (useAsk, AskAgent, AskStatus),
`lib/api.ts` (no sign-in or PIN; app.batch auto-batching kept), `lib/live.ts` (topic `oo`, act/patch/reshape,
remembered views, new-build self-reload), `lib/themeColors.ts`, `lib/format.ts`, `lib/router.ts`, `lib/toast.ts`,
`lib/store.ts`, `lib/lazy.ts`. New: `lib/types.ts` (the operations' shapes), `lib/stages.ts` (columns,
stages, labels, tones, `nextText`), `components/StepRow.tsx` (only steps where something happens), `components/track/` (OutreachTrack, geometry, MiniTrack, PersonTrack), `lib/sample.ts`, `components/bits.tsx` (StageChip, LabelChip,
InlineText, Body), `components/shell/{Frame,Sidebar,counts}`.

## Redesign (2026-11-16, REDESIGN.md R1 to R4)

The owner's verdict on the empty Home ("everything is zero and empty box") replaced the Sankey and every
zero panel with line art that moves. Built against the R5 fields now in APP (`people`, `scheduled_people`,
`today`, `first_run` on `app.home`; `people` and `scheduled_people` on `outreach.get`).

### The track hero (`components/track/OutreachTrack.tsx`, geometry in `geometry.ts`)

- Replaces `components/flow/PipelineFlow.tsx` everywhere (the flow folder is deleted). Two layers as in Venture
  OS's constellation: SVG for what stands still (the curved ink line through the stations, hairline rings with
  their lucide icons, outcome rings on dashed lines, scheduled hollow dots), a canvas above it for what moves,
  HTML for the words (station name 13 px, mono count only above 0, outcome names and counts).
- Outcomes hang straight down from their own station, stacked on one dashed line with their words to the
  right (no diagonal lines; narrow: a right-hand column level with the station). Scheduled people wait as
  hollow dots just before Sent; "3 scheduled, today 09:00" hangs straight down from them, set to the left
  toward Review (two lines when the room is short).
- People are 6 px ink dots idling round their station's ring (gentle drift), the two most recent named
  ("Elena G."). Hover: name, company, stage; click opens the person sheet. A stage change (realtime) moves the
  dot along the line in 1.2 s; a rise in emails sent sends an envelope out of Sent along a short dashed line; a
  rise in replies brings a dot into Replied. Your AI agent's pending asks (`working`) put a dashed orbit, a
  sparkle going round and a turning arc on Research or Draft.
- `demo`: 22 sample first names loop the whole track (one in four peel off to No reply), tagged "How it works"
  (station captions removed in round 3). Used on the first
  run, on Home while no outreach has people, and on the Outreach page's first run.
- `big` (the first-run Home, coordinator round 2): one step larger (rings 80 px, a heavier line, a wider
  curve), 8 px dots with a short fading trail while they move, a soft ring spreading from a station as
  someone arrives, a wider sparkle orbit. Live stage changes also leave a trail and ring their station.
- About 30 frames a second, paused off screen (IntersectionObserver) and in a hidden tab; reduced motion is a
  still frame (`data-oo-motion="still"`). Wide: 300 px class on Home (height follows what hangs below), compact
  on outreach pages; narrower than 720 px it runs top to bottom with outcomes in a right column. Station and
  outcome buttons filter the people (`pickQuery`), as the flow's columns did.
- Colours: `--oo-ink` line art on the page, `--oo-warn` Bounced, `--oo-bad` Opted out, the canvas reads the ink
  through a probe and redraws on every theme change.

### Pages

- Home, first run (`first_run`): greeting, mail line, the large demo track, Start your first outreach and
  Preview with sample data; below them "Sample" with the data Home's blocks drawn from `lib/sample.ts` (key numbers with sparklines, Today, Waiting for you,
  outreach cards, Last 14 days; no second track, no feed), each header tagged "Sample", their buttons opening
  the preview.
- Preview (`#/?preview=1`): the data Home from `lib/sample.ts` (made-up people, times laid round now) under
  "Sample data" with Exit preview; buttons there explain instead of acting, nothing is
  read or written.
- Home with data: the key numbers as a hairline column (People, Emails sent and Reply rate with 14-day
  sparklines drawn once, Interested, Meetings) beside the track; Today as a time axis (send window shaded, sent
  ink ticks, planned hollow ticks at their real slots, replies as accent dots, a now line, hover for who and
  what) beside Waiting for you (review, replies to answer, failed emails from `app.status`, not picked up with
  Retry, outreaches with no people; empty: the next send); outreach cards with a small track (dot size = people
  there; "4 people, not started yet" before anything is sent); Last 14 days bars beside the activity with
  letter avatars (people on the track) and verb icons. Blocks with nothing are left out; the step row only
  shows steps where something happens.
- Outreach: the compact track; people rows with a letter avatar and an 8-dot progress track (filled to the
  stage, the column closed from in grey, red when bounced, hollow while scheduled, pulsing while your AI agent
  works on them) and the next step with its day. An outreach with nobody: a dashed "Paste emails or drop a CSV"
  area with the add line, Import CSV and Find people inside (drop a file on it to import).
- New outreach: steps on one line of hairline rings (the current one filled, finished ones checked); preview
  rows arrive once (together, no cascade); the Start step draws the plan (Today: research and drafts, First
  email when you approve, each follow-up, Stops when anyone replies) from the settings.
- Review: the emails on a vertical timeline (Day 0, 4, 8 from `wait_days`), research facts as source cards
  (site, fact, date read). Empty: "All caught up" in line art with today's sends on a short time line, or the
  next send; before any outreach it says what lands here.
- Replies: chat bubbles (theirs left with their avatar, yours right on the accent tint), label chips in their
  colours (a dot when off, the tone when on). No reply yet: line art of a reply arriving and your AI agent
  labelling it (its sparkle going round), with the people emailed and waiting.
- Settings: the send window as a 24-hour bar per day (drag either end, or arrow keys 15 minutes a step; a day's
  name turns it on or off; the time fields stay for exact times); the follow-up plan drawn as a timeline that
  moves as the numbers change.

### Round 3 (owner: "remove all secondary description under title")

Titles, labels and names keep their text; every line that described or restated them is gone, nothing replaced it:
first-run Home paragraph; the eight station captions; "Sample: what Home shows..." is "Sample"; preview banner
"Nothing here is real."; Waiting for you empty "The next email goes ..."; Outreach first-run line; drop area
"One person per line..."; New outreach Start summary line; Settings demo row sentence, "After Start",
"Automatically", "When you ask", "When you ask for changes", the "09:00 to 17:00" readout; Review "All caught up"
line, ", after N business days" beside follow-up titles, the Approve all and Delete dialog bodies; Replies
empty-state lines. Placeholders, statuses, units, tooltips and aria labels stay.

### Your AI agent's asks, live (request states)

`components/agent.tsx` follows each ask's request row with the kit's `useAgentRequest`: Sent (pending, under 60 s),
Working on it (claimed, breathing dot, no Ask again), Done, Stopped (`agent.cannot` on the record or a row your AI
agent rejected: its error as given, Ask again), Not started yet (pending 60 s or more, Ask again). The record wins: an
error on the record is Stopped; done_at with no error is Done whatever the row says. Ask again is the same operation
(`agent.retry` for prepare, find and rewrites; `replies.draft` for Draft answer); the server's `just_asked` (under
10 s) shows as given. No 24-hour wording; the `stale` flag is no longer read. `asks.mjs` drives the rows through
pending, claimed, rejected, a minute old, `agent.cannot` and landed-then-rejected.

### The track as a working control (TRACK.md T1 to T4)

`components/track/TrackPanel.tsx` (Home: every outreach not archived; an Outreach page: that outreach) on
`agent.pending` (T5). Real people only: the sample loop is the first run's alone; with nobody, the stations stand
empty and Added carries New outreach (Home) or Add people. Each station: count, one figure from `steps` (queued,
researching, writing, "8 + 3 answers", "0 / 25 today" with Sent's progress arc, next follow-up, need you, meetings),
amber count badges on Review and Replied, the conversion on hover between stations. A click (or Tab and Enter) opens
the station's popover: the people there (up to 8, See all), your AI agent's asks there with Ask again, and the action
(Start, Add people, New outreach; Review, Approve all (n); sent today, next slot, scheduled people, Pause or Resume;
next follow-ups; Open replies; Mark meeting). Esc closes and returns focus. Person dots open the person (hover: step
and time in step); outcome rings open their people. The chip (top left) shows the most urgent ask in scope and
opens its station; each station an ask sits on carries its badge (clock, orbiting sparkle, amber or red "!").
Home's Waiting for you lists the stopped and not-started asks with Ask again. `track.mjs` opens every popover by
click and keyboard; `empty_draft.mjs` replays the owner's state (a draft, 0 people, a find nobody picked up).

### Owner fixes: the real track moves, and Research is one press away

- The real track is alive at all times: particles travel every segment left to right (two on each segment, more
  where people moved in 24 hours or sit), each person sways round their station and breathes in and out, your AI
  agent's sparkle and arc turn on the station it works on, stage changes travel, envelopes leave Sent, replies
  arrive. Reduced motion is a still frame; it pauses hidden or off screen (`frames.mjs` on Home and an Outreach page
  with real data).
- Research (`components/track/research.tsx`) wherever people wait in Added with nothing working on them: a draft
  starts (`outreach.start`), a running outreach asks (`agent.retry prepare_people`). "Research 10" under Added (Home
  with several outreaches: it opens Added with one per outreach), "Research 10 people" in the Outreach page header,
  "10 people waiting for research, <outreach>" in Waiting for you, "Research now" in the Research popover. The old
  header "Ask your AI agent" is folded into it. After the press the ask's live state shows (`research.mjs`).

### The outreach page in tabs (OUTREACH_PAGE.md)

- `pages/outreach/OutreachPage.tsx`: header and compact track stay above a sticky tab row (`?tab=`; Overview has no
  param); a track station or outcome opens the People tab filtered. The tabs live in `pages/outreach/tabs/`:
  `OverviewTab`, `GroupsTab`, `BriefTab`, `EmailsTab`, `PlanTab`, `ResultsTab`, `SettingsTab` and `shared.tsx`
  (reads, enum words, the list input, `groupColor`, the suggestion card). People is `People.tsx` (Group and Fit
  columns, group filter, bulk bar); Replies is `RepliesView` from the Replies page, scoped by `outreach`.
- Group colours: `groups.color` names one of eight hues; `lib/themeColors.ts` derives `--oo-g-<name>` per theme at
  3:1 on the page and panels.
- Every agent ask shows its live state with Ask again: Find people per group (`groups.list` agent.find_people),
  Ask your AI agent for a plan / Update the plan (plan_outreach), Analyse the results (review_results, disabled
  under 10 sent with the count). `agent.pending` entries on stations `plan` and `results` are never placed on the
  track: the chip names them in words ("Sent  Plan the outreach") and opens the Plan and analysis tab.
- Suggestions: the server's `action_text`; Apply and Dismiss are optimistic (struck through, "Applied by you, date",
  the result once applied); the setting, brief field or group changes in its tab on the reload. Overview keeps a
  card decided there in place.
- Results are drawn from `results.get` only (every figure counted by the server); the daily chart reuses
  `BarChart` with its new `line` (the cumulative reply rate on a right axis). Nothing sent: faint outlines and the
  research ask, Review, Add people or Start (the server's `next_action`).

### The screen everywhere (QUALIFY.md Q4)

- `components/fit.tsx`: the score chip (mono, coloured by band: high green, medium blue, low amber; "Listed" for people
  the app ruled out by your lists; dashed "Not checked" or "Checking" before the screen), the verdict (Kept,
  Dropped), the four checks (Would use it, Reachable, No conflict, Email published) with their reasons and links,
  Keep anyway (people.keep), Drop (people.drop, confirmed), Check fit (people.check-fit). A code drop shows its list
  reason as the failed No conflict check (decided from `qualify.code`, never from text).
- Track: the Qualify station (`filter` icon) between Added and Research, figure "7 kept, 3 dropped" (or "N checking",
  "N not checked"), the agent badge from `agent.pending` station `qualify`, the "Not a fit" outcome ring under it,
  and its popover with Check fit N and Not a fit N. The first-run demo loop screens too: some sample people peel off
  to Not a fit at Qualify.
- People: the Fit column (chip and verdict; hover or focus shows the checks; on phones in the row's subline), sorted
  by score; the Not a fit tab (the failed checks in Next); Check fit N in the toolbar for people never screened and
  in the selection bar. Added and Qualify tabs show only while anyone is there.
- Person sheet: the Fit section at the top (score, band, verdict, who, the checks with links, Keep anyway or Drop).
  Review cards: the same above the brief; the queue keeps the server's order (score first). The old research
  "Good fit" chip is gone (topic overlap is never a fit).
- Target groups: the Exclusions card above the groups (`tabs/Exclusions.tsx`): the threshold slider "Keep people
  scoring 60+" (40 to 90, saved when let go), five never-contact toggles, competitor chips marked by you (person
  icon) or your AI agent (sparkle) with remove and add, the large-company list. targeting.get / targeting.update.
- Results: the Screen panel (screened, kept, dropped, keep rate; dropped by check, score, your lists or you) beside
  the reply rate by score band. Overview: the Screen card (kept rate, kept, dropped, top three drop reasons).

### Home: no names on the track, the new figure column, the funnel (owner request)

- The track draws no lead names next to the dots (Home and the outreach page, the first-run loop too); hovering a dot
  still shows the card with name, company and step. Where stations sit close (Home beside its figure column), a
  station's figure gives way to its short form (`figuresShort`: "47 kept" with the Not a fit ring below, "4 / 25",
  "Tue 10:15") so figures never run into each other.
- Home's figure column (`HomeFigures`): Leads, Outreaches (archived left out), Running, Stopped (paused or done),
  Reply rate with its sparkline (`app.home.outreach_counts`). The outreach Overview keeps its own figures.
- The lead flow (`components/flow/LeadFlow.tsx`, replacing the rejected tapering funnel): a Sankey in the track's
  line-art language, laid out by hand (depth columns sized by their labels, an outcome one column after its deepest
  source, a few relaxation passes; no library). Thin ink bars (5 px, 2 px radius), "Name: count" to the right of
  each bar (12 px, the count in mono, long names cut with an ellipsis), quiet bands from the theme tokens: sources
  in tints of ink, the main path on the primary ramp faint to stronger, green for Interested and Meeting, warn for
  drops with Bounced and Opted out in bad, grey for In progress. Links draw in left to right once, widths follow live
  updates, slow particles run along every band as on the track (paused off screen, hidden or with reduced motion).
  In progress is never a band across the diagram: each stage's people still there leave it as a short stippled tail fading to the right ("12 in progress"); the stage keeps everyone who reached it. Bands stop 3 px short of the bars and a hairline apart, quieter in the first two columns. Hovering a band or node highlights its paths ("12 people, Contacted to No reply"); a node opens its people
  (`flow/query.ts`). Below its natural width it scrolls inside the panel. Home: the Lead flow panel under the track
  (Source / Outreach: `app.home.flow`, `flow_outreach`), hidden without leads. Results: the same in place of the bar
  funnel (Source / Group: `results.get.flow`, `flow_group`).

### Plan and analysis never looks like loading (owner request)

- Before your AI agent's plan, the six sections show facts the app already has (`tabs/PlanFacts.tsx`: brief.get,
  groups.list, outreach.settings-get, results.get, targeting.get; no model call), solid cards tagged "From your
  settings": Goal (goal, offer), Audience (leads, each group with its key criteria and lead count, the exclusions,
  the competitors, the threshold), Method (Gmail, 1 + N emails and the wait, send hours and days, a day's share,
  review, a reply's company stop), Messaging (tone, language, length, the ask, proof, mention, never say), Risks
  (facts: leads not checked, no competitors, no groups, bounce and opt-out rates, review off, no offer; the card
  goes when there are none), Success measures (contacted, reply rate, interested, meetings). Empty fields are left
  out. A plan's own sections replace them; while it is asked, the facts stay and the ask's live state shows. No
  skeleton anywhere on the tab; before 10 sends one line "N of 10 sent" beside the disabled Analyse the results.

### Export the pipeline (owner request)

- `components/ExportMenu.tsx`: an Export menu (Download icon, Excel (.xlsx) and CSV) calling `pipeline.export`
  {format, outreach?, stage?}; the button is busy while the file is made, then the browser downloads it from the
  answer's `url` (`/api/exports/<filename>`) and a toast names it ("Exported 14 leads, <file>"); errors show in the
  server's words. Home's header (every outreach, only with leads; the icon alone on a phone), the outreach page's
  More menu (Export as Excel, Export as CSV), the People tab toolbar beside Import CSV (its stage tab as `stage`),
  and the all-people list's toolbar. The Results tab's People CSV and Emails CSV stay. `Menu` takes `buttonIcon`
  and `busy` for its button trigger.

### Autopilot (AUTOPILOT.md A2 to A6)

- `/outreach` (`pages/outreach/Overview.tsx`): tabs Outreaches (default) and All leads (`?view=leads`; `?col=`
  or `?q=` also open it, so a station, outcome or flow node from Home lands on the filtered table). Outreaches
  reads `outreach.list` {overview, outreaches running first}: the strip (Running x / y, Leads, Kept, Contacted,
  Reply rate, Interested, Meetings) and one card per outreach (archived left out): the name, the status dot with
  the autopilot's own words (`autopilot.label`; drafts "Not started"), your AI agent's most urgent request for it
  with the task name and Ask again (the ask probes render here too), the mini track, the lead target bar
  (`autopilot.kept / lead_target`), the row's `figures`, the 14-day `spark`, Pause or Resume (optimistic), Open.
  The cards share fixed columns so the figures line up from card to card.
- Header: `AutopilotChip` ("Autopilot: Finding people 12 / 50", a green dot while it plans, finds or works,
  amber when out of people) beside the status; below md it sits above the track.
- Brief: the sample email on top across both columns (subject and body, saved on leave, placeholders as
  written), a small mono tag "Drafted by your AI agent" (`brief.sample_by` agent; "Edited by you" for you),
  Rewrite (`plans.request --scope sample_email`, its live state in place; "Write the sample email" when empty).
  Under it the Attachments block (`tabs/Attachments.tsx`): the files with size and a First email / Every email /
  Answers control (`attachments.update`), remove (`attachments.remove`), and a drop zone that is also a file
  picker (multipart `attachments.add`, the accepted kinds from `attachments.list.limits.types`). The old Sample
  email field in the form is gone.
- Review cards: attachment chips under each email (`carried()`: the first email carries first and all, a
  follow-up all, an answer answers and all).
- What your AI agent changed (`tabs/ChangeLog.tsx`, `changes.list`): area icon with an agent or you badge, the
  summary, when, Undo (`changes.undo`, optimistic; an undone row stays, struck through, "Undone"). On Plan and
  analysis under the ask buttons, and on the Overview as the latest 3 with All. Hidden when empty.
- Overview: a Lead target bar under Key numbers. Key numbers' figures are never cut any more (the sparkline gives
  way in a narrow cell; Reply rate read "4..." at 1440).
- Settings: Lead target (5 to 1000, `outreach.update --lead_target`) and Review results every N emails (0 to 500,
  an override with Global or Reset like the other rows).
- New outreach: "How many leads" (default 50, 5 to 1000) on the Start step, sent as `lead_target`.
- Home: Waiting for you shows each `app.home.attention` item (its text, "Your AI agent has run out of people to
  find for X") with Keep looking (`outreach.keep-looking`); the feed has icons for changed, change_undone,
  exhausted, keep_looking, attached and detached.

### Final bug hunt (final/BUG_FINDINGS.md B6, B7, B9, B10, B11)

- B6 `DataTable` (components/ui.tsx): when the columns need more than the panel, the rows scroll sideways inside
  the panel (`overflow-x-auto`, inner `min-width` = the sum of the tracks' px floors); the sticky header sits in
  its own clipped strip whose scrollLeft follows the rows; the selection box and the first column are sticky
  (`.oo-stick`: the panel colour over the page, hover and selection as the row shows them; a hairline edge
  only once scrolled). `.oo-fold > *` clips with `overflow: clip` (hidden made every row its own scroller and
  the sticky column scrolled away). #oo-main never scrolls sideways.
- B7 `useAsk`: an entry without `sent_at` (the app holds it) is Queued (quiet grey dot, no Ask again, no
  Waiting for you row); Sent from `sent_at`; Not started yet with Ask again only 60 s after `sent_at`. The
  track chip says Queued; research targets treat a queued Prepare as on its way.
- B9 the confirm host answers No and closes when the route's path changes (a hash change).
- B10 the Review card's Edit button and E both put the caret in the email's body (the hunter's probe matched
  the Subject's inline editor, whose name ends in "Edit"; the button's name is exactly Edit).
- B11 New outreach: How many leads 0 becomes 5; only an empty field keeps 50.
- Home's Waiting for you follows `app.home.attention` by action: keep_looking (Keep looking) and open_brief
  (Open, to the Brief tab).
- Compact answers are agent-only (lib_ops forAgent; the screens use the session cookie, never the agent
  token), so no screen passes `full`.

### Checks after the redesign, round 2 and round 3 (APP backend with R5; empty database, then `seed_demo.mjs --fresh`)

| Check | Empty | Demo |
|---|---|---|
| `tsc`, `vite build`; gate on the scratch copy | pass | pass |
| `shots.mjs`: every page at 1440, 1024, 480 and 390, light and dark, console errors | 48 shots, 0 errors | 64 shots, 0 errors |
| `frames.mjs` (new): the hero's canvas changes within 1 s; with reduced motion it does not | pass (`home_empty_frame_a/b.png`) | |
| `audit.mjs`: 16 packs x 2 modes x every page | 192 runs, 0 failures | 224 runs, 0 failures |
| `motion_hover.mjs`: reduced motion still, the track moving, paused in a hidden tab, hover sweep light and dark (stations, cards, activity, send days, window handles, source cards...), 480 px panel (vertical track, bottom bar, no sideways scroll) | pass | pass |
| `touch.mjs`: 390 touch audit | pass | pass |
| `tips.mjs`: a dot's tooltip (name, company, stage), its click opens the person, leaving clears it; a Today mark's tooltip | | pass |
| `live.mjs`: a CLI change reaches an open Home | | 399 ms |
| `flows.mjs` (writes) | | 22 of 22 |
| `parked.mjs`, `approveall.mjs`, `tabs.mjs` | | pass |

Shots: `reference/tests/frontend/shots/` (empty_* first run, demo_* seeded, home_empty_frame_a/b the hero 1 s apart).

Round 3 (descriptions removed): shots at 1440 and 390, light and dark, 24 empty and 32 demo, 0 console errors; theme audit 192 and 224 runs, 0 failures; frames and flows 22/22 pass.

Request states and track control: asks.mjs, track.mjs (Home and an Outreach page; 1440, 480, 390; light and dark), empty_draft.mjs pass; shots 1440/480/390 light and dark, 36 empty and 48 demo, 0 console errors; theme audit 192 and 224 runs (with the Sent popover open) 0 failures; motion, hover, touch, tips, live, flows 23 checks, parked, approve all, tabs pass.

Outreach page tabs (on the backend's workspace ops in APP): `tabs_page.mjs` (new) every tab at 1440 and 390, light and dark, on the demo seed's Logistics CTOs (plan, analysis, suggestions open, applied and dismissed, a suggested group), Design partners and the live-like draft with 10 queued people (`seed_draft10.mjs`, new): 0 console errors, keyboard Tab and Enter on the tab row. `page_actions.mjs` (new, writes): group new, edit, pause, resume, duplicate, delete, accept, Find people with its state; people move to group, research, stop, remove; brief saved on leave with the preview following; suggestion Apply (Follow-ups 3 shows in Settings) and Dismiss; Update the plan (station plan, the chip names it and opens the tab); Analyse the results; settings override and Reset; results range and CSV download; emails send a test and approve: 32 checks pass. Theme audit 16 packs x 2 modes x 9 tabs (288 runs) 0 failures; hover sweep with the tab controls, touch audit with every tab, track, flows (People tab), asks (People tab), research and empty draft pass. Final shots: `final_overview|groups|plan|results_1440_light.png`.

The screen (QUALIFY.md Q4, on the backend's qualify ops): `qualify.mjs` (new) every surface at 1440 and 390, light and dark, on the demo seed (the track's Qualify "28 kept, 4 dropped" with the Not a fit ring, score chips with the checks on hover, the Not a fit tab, the sheet's Fit section of the listed competitor, the Exclusions card, Results' Screen, the Review card's fit), console clean. `live_q.mjs` (new, writes) on the live-like state (`seed_review10.mjs`, new: ten people drafted in Review, never screened): Not checked everywhere with Check fit 10 on the track, People and Review; Check fit screens them (the simulator), Peter Steinberger fails No conflict and Reachable, goes to Not a fit and leaves Review. Theme audit 16 packs x 2 modes x 8 screen pages (256 runs) 0 failures; touch audit with every tab passes; tabs_page and page_actions (33 checks) pass on the qualify backend. Shots: `qr_*` (demo), `lq_*` and `ql_*` (live-like), `final_q_*`.

Home (owner request): `home_funnel.mjs` (new) at 1440 and 390, light and dark, on the demo seed (the figure column reads Leads, Outreaches, Running, Stopped, Reply rate; 8 funnel bands with the drop-offs; a band's hover figures; a click on Replied opens its people) and on an empty database (the Sample's funnel): console clean. Theme audit on Home and an outreach page (64 runs) and on the empty Home (32 runs) 0 failures; track, tips and the hover sweep (with a funnel band) pass. Shots: `hf_demo_*`, `hf_empty_*`.

Lead flow (owner request, replacing the funnel): `home_flow.mjs` (new) at 1440 and 390, light and dark, on the demo seed (Home's figure column, the Lead flow with "Name: count" labels, a band's hover "N people, A to B", Outreach as sources, Results' Lead flow, a node opening its people), the live-like state and an empty database (no panel): console clean. Theme audit on Home and Results (64 runs) 0 failures; touch audit passes. Shots: `lf_*`.

Plan and analysis (owner request): `plan_facts.mjs` (new) at 1440 and 390, light and dark, on the live-like state and the demo's draft (no plan: facts in solid cards, "From your settings", "N of 10 sent", no skeleton sampled while the tab opens) and the demo's Logistics CTOs (the plan's own sections): console clean; theme audit on both (64 runs) 0 failures. Shots: `pf_*`, `pfd_*`.

Export (owner request): `export.mjs` (new) at 1440 and 390, light and dark: Home's Export menu (Excel (.xlsx), CSV), and at 1440 the downloads saved and checked from Home (xlsx "PK" first, csv BOM first), the outreach page's More menu (csv), the People tab on Sent (xlsx) and the all-people list (csv), each toast naming the count and file: console clean. Theme audit on Home, the People tab and the all-people list (96 runs) 0 failures; touch audit passes. Shots: `export_home_menu_*`.

Autopilot (AUTOPILOT.md A2 to A6, on the backend builder's autopilot hooks): `autopilot.mjs` (new; `EMPTY=1` for an empty database) at 1440 and 390, light and dark, on the demo seed: the overview (one card per outreach, the strip, state words equal to the autopilot's label, the target bar, Outreaches the default tab, All leads shows the table), the header chip, the Overview's target bar and latest 3 changes, the Brief's sample email with "Drafted by your AI agent" and Rewrite (the request is made), an upload listed and Every email saved, Undo striking its row, Lead target saved, the Review card's attachment chips, How many leads at 50, Resume and Pause from a card, Home's Keep looking (three empty finds) resetting the count: every check passes, console clean. Empty database: the first run on /outreach and How many leads, console clean; a fresh outreach started from New outreach with 20 leads reads Planning with its target. Theme audit 16 packs x 2 modes x 8 pages (256 runs) 0 failures and on the empty pages (64 runs); touch audit (card names got a touch area), hover sweep, tabs_page, home_flow and export (now opening All leads) pass. Shots: `ap_*`.

Autopilot on the real backend (APP's hooks, 96 ops): `autopilot.mjs` on the demo seed and an empty database, all checks pass. `parallel.mjs` (new) on an empty database: two outreaches made and started on New outreach (a pasted list with 10 leads, Find people with 8), then no clicks while `agent_sim.mjs --loop` answers: both left Planning, requests for both were out at the same time, the agent answered plan_outreach, find_people, qualify_people and prepare_people, both reached Review with kept leads in about 100 seconds, and the overview cards read the payload (state words, target "kept / lead_target"): console clean. Theme audit 16 packs x 2 modes x 8 pages (256 runs) and the empty pages (64 runs) 0 failures; touch, hover sweep, tabs_page, home_flow and export pass. Shots: `real_overview|real_brief|real_header_<w>_<mode>.png`, `par_overview_*`.

Final bug hunt: `bugfix.mjs` (new) at 1440 and 390, light and dark, on the demo seed: All leads at 1280 and 1440 (the page never scrolls sideways; Last activity reachable inside the panel; the first column stays), Queued / Sent / Not started yet from `sent_at` (answers rewritten in the browser until the backend's `sent_at` is in APP; checked unrewritten on the backend builder's scratch too: a fired plan reads Sent, a held analysis Queued), no Ask again and no Waiting row unless Not started yet, Approve all closing on leaving Review with nothing approved, Edit and E both in the body, How many leads 0 to 5 and empty to 50: all pass, console clean. Theme audit (192 runs) 0 failures; autopilot, tabs_page, home_flow, export, touch and the hover sweep pass. Shots: `bf_*`.

## Decisions

- The UI calls operations only (`lib/api.ts`); no collection writes. Optimistic edits (act) for approve,
  skip, discard, label, stop, mark, settings, DNC; the next Review card is on screen in about 60 ms.
- Pulse dots come from the band counts before and after each realtime refetch (`bandCounts` in layout.ts),
  not from the bus's `m` moves: moves carry no outreach id, so a scoped flow (the Outreach page) could not
  tell its own people from others; the diff is exact for both scopes. `m` is left unused by the screens.
- The Review column is shown or hidden by the server (`columns`), the screens never decide it.
- Scroll pagination for people: the live window grows by 50 to 200 rows, then further pages arrive by
  `next_cursor` (never "Show more"; never a limit over 200).
- Import CSV on New outreach reads the file into the paste box (the server parses header rows), so the
  live preview shows it before the outreach exists; on an outreach page Import CSV uploads to `people.import`.
- "Ask your AI agent" (prepare switch off) and Retry both call `agent.retry`.
- Settings shows the mail state from `app.status` (in demo: demo@example.com), as Home does.
- The sidebar folds to the icon rail below 1100 px wide and gives way to the bottom bar (Home, Review,
  Replies, Outreach) below 768 px; the page body lays itself out by its own width (#oo-main is a size
  container), so the CraftBot chat panel gets the phone layout.
- "Connect Gmail in CraftBot" is the spec's wording (the host is where Gmail is connected); every other line
  says "your AI agent".
- Motion beyond the flow: panel settle, colour transitions, the Focus slide, one chart movement, feed rows
  sliding in, the breathing dot only for working steps (Research, Draft, replies being read).

## Tests (`reference/tests/frontend/`, playwright-core from CraftBot's browser frontend, port 3202)

Results on a scratch copy with the backend from APP, empty database and then `seed_demo.mjs --fresh`:

| Check | Empty | Demo |
|---|---|---|
| `tsc` and `vite build`; gate `cli.ts validate` on the scratch copy | pass | pass |
| `shots.mjs`: every page at 1440 and 390, light and dark, console errors | 24 shots, 0 errors | 32 shots, 0 errors |
| `audit.mjs`: 16 packs x 2 modes x every page (tokens, text over its real background, cursors, no dashes) | 192 runs, 0 failures | 224 runs, 0 failures |
| `motion_hover.mjs`: reduced motion (0 dots), dots moving, loop paused when hidden, hover sweep light and dark, 480 px chat panel (vertical flow, bottom bar, no sideways scroll) | pass | pass (15 bands, 40 dots) |
| `touch.mjs`: 390 touch, controls 24 px or more, none hover-only, no sideways scroll | pass | pass |
| `live.mjs`: a CLI change reaches an open Home (no reload) | | 400 ms |
| `flows.mjs` (writes): approve with A, in-place edit, relabel, New outreach with preview and Start, one-line add, flow column filter, person sheet Stop, Review switch | | 17 of 17 |

Run: `serve.sh <copy> 3202 3302`, then `node <test>.mjs` (`ONE=<outreach id>` for the outreach page,
`APP=<copy>` for flows and live, `SET`, `WIDTHS`, `SCHEMES`, `PAGES` for shots). `seed_dev.mjs` builds a
small data set through the real ops and the agent simulator (scratch only).

## Known gaps

- Time inputs are the browser's own (`<input type=time>`), so the hours read in the device's 12 or 24 hour style.
- The Home feed is the latest 20 events (as specified); older activity is in each person's history.
- `src/app.css` and `src/main.tsx` are kit system files (hashed by the gate) and keep their scaffold comments,
  which contain an em dash; every file the frontend owns is free of them.

## Fix round (2026-11-16, QA UI findings, contract v2)

Built against contract v2 in APP (column `sent` = contacted plus `waiting`; `steps.review {people, answers}`;
`steps.sent {today, limit, queued, next_at|null, window_open, hold}`; `steps.followup {waiting, next_due_at|null, ...}`).

- M1: every time carries its day (`when()`: "today 14:20" only when it is today in the user's zone, "Mon 09:00"
  within a week, "26 Nov 09:00" beyond). The step row, person sheet, People table and Replies all use it.
- M2: Sent counts contacted people only. Scheduled people are a pale band from the column before Sent into a
  pale `waiting` segment on the Sent bar (no dots: they wait), "3 scheduled" beside the Sent figure, and in the
  tooltip. Outreach rows draw `scheduled` as a pale part of the stage bar just before Sent.
- M3: the figure on each step card is the people in that step now; the line names its unit: "Researching 3,
  2 next", "Writing 1", "8 people and 3 answers waiting", "20 emails queued, sending resumes Mon 09:00"
  (or "connect Gmail", "set the time zone", "Daily limit reached, sending resumes ..." from `hold`),
  "17 follow-ups, first due Fri 09:00", "3 replies need you", "9 this week, 3 meetings". The card's button
  sits on its own row.
- M4: "Approve all (n)" whenever the queue's people belong to one outreach (or one is chosen); n leaves out
  cards being rewritten.
- M5: Ask for changes parks the card at the end of the queue at once: dimmed, inert, buttons and keys locked,
  a breathing "Your AI agent is rewriting" and the instruction (from the request row, or kept in this browser).
  When the redraft lands the card returns to its place with Approve enabled (`parked.mjs`).
- M7: the full reply body, clamped to six lines with Show all / Show less (`Clamped`), in the person sheet and
  the Review answer card.
- m1: "Last 14 days"; axis labels counted back from Today so they never collide.
- m2: feed icons by `verb`.
- m3: the Sent to Replied band runs under the Follow-up bar (three-piece path), lighter with dashed edges, its
  own tooltip ("7 people, Sent to Replied (no follow-up needed)").
- m4: drop bands have a 12 px hover area; leaving any mark clears its tooltip (`tips.mjs`).
- m8: stage chips use the column words (Added, Research, Draft, Review, Scheduled, Sent, Follow-up, ...);
  "Scheduled" stays distinct because those people have not been emailed yet. Next is wider.
- m9: "Find people" (tooltip "Let your AI agent find people") fits at 390; on phones Pause/Resume move into
  the menu and the status is a dot, so the title has room; the narrow flow has wider label and outcome
  gutters ("1 scheduled" under Sent, "Not interested 0" whole); DNC rows truncate the address and hide the
  reason below 576 px.
- m10: the Replies rail sits on the page, so its hover is an outline, not a fill near the selected one.
- m11: find mode reads "Your AI agent finds up to 10 people, researches them and writes each email."
- Retry on a failed email: `already_sent` shows "It had already gone out"; `sent_unknown` shows "Gmail cannot
  be reached; it is checked again before any retry" (the coordinator's wording without the contraction).

Checks after the round (APP backend, empty database then `seed_demo.mjs --fresh`): shots at 1440, 1024,
480 and 390, light and dark, 0 console errors (48 empty, 64 demo); theme audit 192 and 224 runs, 0 failures;
hover sweep, reduced motion, hidden-tab pause, 480 panel and touch audit pass; live update 376 ms;
`flows.mjs` 22 of 22 (now with the parked redraft and Approve all (n)); `parked.mjs` and `tips.mjs` pass;
gate passes on the scratch copy.

Backend notes from this round: `emails.approve-all` should leave out people whose redraft is pending (the
screen does not count them; I did not check whether the server skips them). The demo refuses redraft
(409 demo), so `flows.mjs` turns demo off before that step.

## Last change (2026-11-16): Scheduled tab

- The people table has a Scheduled tab between Review and Sent, shown only while its count (`counts.scheduled`)
  is above 0; its rows show the first email's real slot with its day ("First email, today 09:00"). Sent lists
  contacted people only (`people.list --column sent`). `tabs.mjs` checks it at 1440 and 390 on the demo seed.
- Approve all shows the server's result: "Approved 7." plus "1 is being rewritten." when `skipped` > 0
  (`approveall.mjs`).

## Contract changes

- `PipelineFlow` takes `skips` as well (the server's jump bands), an addition to section 5's props.
- The flow reads contract v2's `waiting` on the Sent column (scheduled people, drawn as a pale band and segment).
- Screens read the backend's extra fields listed in `reference/notes/backend.md` (skips, steps extras,
  `not_picked_up`, people.list `counts` and `next_cursor`, review cards with `type`, replies with person and
  outreach objects, settings `zones`). Nothing in section 9 was dropped.

## npm dependencies added (dependencies only)

`lucide-react ^0.475.0`, `@fontsource-variable/inter ^5.2.0`, `@fontsource-variable/jetbrains-mono ^5.2.0` (as Venture OS).
