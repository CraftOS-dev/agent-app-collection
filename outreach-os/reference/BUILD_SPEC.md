# Outreach OS build spec (the contract every builder follows)

Owner: the CraftBot owner. Production level. Written 2026-11-15. App id `e1e23178`, port 3121, auth mode none (one user, no sign-in).

Read this whole file before you write a line. When this spec and your instinct disagree, the spec wins. When the spec is silent, copy Venture OS (`WS/venture_os_10f02ad4`, the reference app the owner named), then the design report `C:/Users/zfoong/Desktop/agent/code/git/CraftBot/reports/Outreach pipeline landscape and design.md` (Part 2; use it for detail only, it is far larger than this build). If you change a contract named here, say so in your final report.

Paths: `WS/` = `C:/Users/zfoong/Desktop/agent/code/git/CraftBot/agent_file_system/workspace/agent_app/`. `VO/` = `WS/venture_os_10f02ad4/`. `SCR/` = `C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-CraftBot/5287eb4c-1356-4ee8-94e8-028d7b6a17c5/scratchpad/outreach_os/`. `APP/` = `SCR/outreach_os_e1e23178/` (scaffolded by `agent-app create`, blueprint files present). `CLI` = `node C:/Users/zfoong/Desktop/agent/code/git/CraftBot/agent-app/tools/src/cli.ts`.

## 0. The owner's brief (verbatim in substance)

Build Outreach OS, referring to Venture OS. It must be VERY STRAIGHTFORWARD and RESULT DRIVEN. All users care about: **set a group of people, then outreach, and track follow-ups and status. That's it.** Everything in the middle is driven by your AI agent: research, email drafting, updating the records, follow-up tracking. One setting lets the user review emails before they are sent. It must be VERY INTUITIVE. The Home page shows the outreach being processed: graphs with animation showing the pipeline flowing, and the status of every step of the pipeline.

What that means for every screen: one obvious next action, results shown directly, minimal typing, no forms beyond what the step needs, no description line under any title or subtitle, no text walls, no jargon (say "people", "emails", "replies", never "leads", "sequences", "enrollments", "cadences").

## 1. Non-negotiables (owner rules, all binding)

- Build it yourself. Never let CraftBot build, verify-fix or import the app (no `agent_app_import`, factory or walk-verify). Never register the app; the coordinator does that last.
- Never touch real agent state or any other app. Read other apps, never write them. Never edit `agent_file_system/workspace/agent_app_projects.json`. Never start, stop or call the live apps on ports 3100 to 3179 or CraftBot (7925, 7926). Never send a real email or call a real integration: tests use the mock bridge only.
- Never commit, push or `git add`.
- No fallback or migration shims: one schema, one code path. Stubs live only in your scratch copy, never in APP.
- No pattern matching on free text for decisions (no substring routing, no keyword lists on email bodies, subjects or model output). Decide from structure: headers, enums, schemas, ids. Meaning (is this reply interested?) is your AI agent's job.
- Every feature ships with its operations (`/api/ops/...` through the catalog) and the UI calls those same operations. The UI never writes collections directly.
- Copy and enum values never name CraftBot: say "your AI agent". No em dashes (U+2014) or en dashes (U+2013) anywhere: code, comments, copy, docs, trigger text. Use commas, colons, parentheses.
- No emoji. Icons are lucide-react line icons. Never draw logos or illustrations; the app title is plain text next to a lucide icon (`send`); people and companies show a letter avatar. Charts drawn from data are fine.
- Pointer cursor on everything clickable. Hover states never equal their container or children (own hover token), checked in light and dark.
- Long words wrap (`overflow-wrap:anywhere` on free text, `min-w-0` on grid and flex children).
- Test on an EMPTY database first, then seeded. `SUM/MIN/MAX` wrapped in `COALESCE(...,0)`.
- No "Show more" on lists: paginate by scroll. Sidebar children expand as trees with an inline "+", never a `<select>` in the sidebar.
- Days are `YYYY-MM-DD` text in the user's time zone (`_day`); timestamps are PocketBase dates in UTC (`_at`).
- Agent triggers follow the owner's trigger economy (section 8): one trigger per task, record ids in params, never fired twice for the same record while pending, no re-ask loops, instructions under 1,000 characters, fire count 0 with no person action.
- `callLLM` is not used. Every judgment is your AI agent's task through a trigger.

## 2. The product in one picture

```
 Add people ──> Research ──> Draft ──> Review* ──> Sent ──> Follow-up ──> Replied ──> Interested
 (you)        (your AI agent)          (you, if on)  (the app sends and watches the mailbox)  (your AI agent reads replies)
```

1. **Set a group of people.** "New outreach": say what it is about (one text box), add the people (paste, CSV, or "Let your AI agent find people" with a short description and a count), press Start. Three steps, one screen each, nothing else required.
2. **Your AI agent works through them.** For each person it researches the person and company in public sources, saves a short brief with source links, and writes the first email plus the follow-ups in one pass.
3. **Review (the one setting).** "Review emails before sending" is ON by default. When on, each person's emails wait on the Review page as one card (brief on the left, the emails on the right): Approve, Edit, Ask for changes, Skip. When off, drafts are scheduled straight away.
4. **The app sends and follows up.** Inside the send hours, under the daily limit, spaced out. Follow-ups go in the same Gmail thread after the wait, and stop the moment anyone replies.
5. **The app watches the mailbox; your AI agent reads the replies.** Bounces and auto-replies are recognised from their headers. A human reply stops the follow-ups and your AI agent labels it (interested, question, not now, not interested, referral, unsubscribe, meeting, other), moves the person to the right status and drafts an answer. Answers to replies ALWAYS wait for the user's review, whatever the setting (a conversation with an interested person is never sent unseen).
6. **Track.** Home shows the whole pipeline flowing, every step's status, every outreach's progress and what happened today.

## 3. Pipeline model (the core contract)

### 3.1 Person stages (`people.stage`, one value)

| stage | meaning | flow column |
|---|---|---|
| `queued` | added, waiting for your AI agent (outreach not started, or not yet in a batch) | Added |
| `researching` | your AI agent's request is out for this person, research not saved yet | Research |
| `drafting` | research saved, emails not saved yet | Draft |
| `review` | emails saved, waiting for the user (review on) | Review |
| `scheduled` | approved (or review off), first email waiting for the send window or the daily limit | Sent (waiting) |
| `contacted` | first email sent, no reply | Sent |
| `following_up` | at least one follow-up sent, no reply | Follow-up |
| `replied` | a human reply arrived; your AI agent is reading it, or its label is `other` (needs the user) | Replied |
| `interested` | label interested, question or referral | Interested |
| `meeting` | label meeting, or the user marked it | Interested (counted as meeting) |
| closed: `not_interested`, `later`, `no_reply`, `bounced`, `opted_out`, `skipped`, `stopped` | outcome; `closed_from` keeps the flow column it left from | drop-off bands |

`skipped` = your AI agent or the user decided not to contact (no email found, poor fit, already in another running outreach, on the do-not-contact list). `stopped` = the user stopped the person, or a colleague at the same company replied (setting, section 6). `no_reply` = the last follow-up's wait passed with no reply. `later` = label not now.

Each person keeps milestone timestamps used for the flow bands: `researched_at, drafted_at, approved_at, first_sent_at, followup_sent_at, replied_at, won_at` (won = interested or meeting), plus `stage_at`, `closed_from`, `closed_reason`. "Reached column X" = the milestone is set. Never infer from the current stage alone.

### 3.2 Emails (`emails` rows)

- Kinds: `step` (step 0 = first email, steps 1..N = follow-ups; N = settings.followups at drafting time) and `answer` (a reply to a person's reply).
- Status: `draft` (written, waiting for review), `waiting` (approved follow-up, due date not set until the previous step is sent), `scheduled` (due_at set), `sending`, `sent`, `failed`, `cancelled`.
- Approve a person = their step 0 becomes `scheduled` (due now, the sender picks the next slot) and steps 1..N become `waiting`. Review off = the same, at draft-save.
- When step k is sent, step k+1 gets `due_at` = sent_at + `wait_days` business days (lib_eng_days, the user's zone, send days), at the same local time clamped into the send hours. When the last step's wait passes with no reply, the person moves to `no_reply`.
- A reply, a bounce, a stop, a skip or an opt-out cancels every unsent step of that person.
- Follow-ups are short and sit in the same thread: subject `Re: <first subject>`, `In-Reply-To` and `References` = the first email's Message-ID, Gmail `threadId` = the first email's thread.
- Answers: status `draft` until the user approves (always, regardless of the review setting), then `scheduled` due now; sent in the prospect's thread, `In-Reply-To` = the reply's Message-ID, To = the reply's sender.

### 3.3 Replies (`replies` rows)

`kind`: `human`, `auto_reply`, `bounce` (decided by structure, section 7.3). `label` (your AI agent, human replies only): `interested, question, meeting, referral, not_now, not_interested, unsubscribe, other`. Label to stage: interested/question/referral -> `interested`; meeting -> `meeting`; not_now -> `later`; not_interested -> `not_interested`; unsubscribe -> `opted_out` plus a do-not-contact entry; other -> stays `replied` (Needs you). A referral may add the referred person to the same outreach (`people.add` with `source_url` "Referred by <name>").

## 4. Pages (the whole app; nothing else)

Sidebar (dim, folds to an icon rail in narrow widths and in CraftBot's chat panel): **Home** (`layout-dashboard`), **Outreach** (`send`; expands as a tree of each outreach with a status dot, inline "+" = New outreach), **Review** (`list-checks`, count badge), **Replies** (`messages-square`, count badge of replies that need the user), **Settings** (`settings`). Phone: bottom bar Home, Review, Replies, Outreach.

### 4.1 Home (exactly these blocks, in this order)

1. **Header row**: title "Home" on the left; right: the mail state as one quiet line ("Gmail connected, checked 2 min ago" or a red "Connect Gmail in CraftBot"), the mode badge only in demo ("Demo"), and the primary button **New outreach**.
2. **Figure strip** (big 26 px mono figures with a 12 px label above, nothing below): People, Emails sent, Replies (with reply rate), Interested, Meetings.
3. **Pipeline flow (the hero, full width, no panel border)**: an animated Sankey of the pipeline (section 5). Columns: Added, Research, Draft, Review (shown when review is on or anyone is in it), Sent, Follow-up, Replied, Interested. Each column: a label, the number of people there NOW (big mono), and a node bar. Bands between columns: width = people who reached both. Drop-off bands curve down to small outcome nodes on the bottom edge: No reply, Not interested, Later, Bounced, Opted out, Skipped. Dots flow along the bands. Clicking a column or outcome opens Outreach > All people filtered to it.
4. **Step status row**: one compact card per pipeline step (same order as the columns), each with its count now and ONE live line saying what is happening, for example: Research "Your AI agent is researching 3", Draft "2 being written", Review "12 waiting for you" (button Review), Sent "8 today of 25, next at 14:20", Follow-up "5 due tomorrow", Replied "2 need you" (button Open), Interested "3 this week". Cards with nothing happening show the count and "Idle" muted. The working steps (Research, Draft) show the breathing dot while your AI agent works.
5. **Outreaches and activity**, two columns: left (wider) every outreach as a row: name, status dot (Running, Paused, Draft, Done), a segmented stage bar (one segment per column colour, animated width), People, Sent, Replied, Interested; click opens it. Right: "Today" = a 14-day bar chart (emails sent and replies per day, bars rise once on first draw) above the live feed (latest 20 events: "Email sent to Aiko Tanaka (Acme)", "Your AI agent researched 3 people in Logistics CTOs", "Reply from ... labelled Interested"), new events slide in at the top.

Empty database: the flow renders with zero columns greyed and one centred action under it: "Start your first outreach" (button). No setup checklist wall.

### 4.2 Outreach (one page per outreach; `/outreach/:id`; `/outreach` = all people across outreaches)

- Header: name (editable inline), status dot, the primary action for its state (Start / Pause / Resume), a menu (Rename, Archive, Delete).
- The same pipeline flow component, scoped to this outreach (shorter, 180 px), and the same step status row.
- "What it is about": the goal text (click to edit) and the website if any. One line, no panel heading.
- People: a table (avatar, name, company, role, email, stage chip, next step and when, last activity). Tabs above it = the flow columns plus Closed, each with a count; a search box; a one-line add on top ("Paste emails or a list, press Enter"), plus "Import CSV" and "Find people" (your AI agent). A row opens the person sheet (right side): header (name, company, stage chip, actions Stop / Mark as meeting / Mark not interested), the brief (summary, facts each with its source link, the hook), the email timeline (each email with its status and time, follow-ups due, replies with their label and your AI agent's one-line summary, answers), and the stage history.
- When the outreach has your AI agent's request not picked up for 24 hours, a quiet line "Your AI agent has not picked this up" with Retry.

### 4.3 New outreach (a page, three steps on one linear screen, not a modal wall)

1. **About**: one text area "What are you reaching out about?" (the goal: who you are, the offer or the ask, any link). The outreach name is taken from its first line and can be edited later. Optional "Website for your AI agent to read" field collapsed under "Add a link".
2. **People**: a large paste area (one person per line: `email`, `Name <email>`, `Name, email, company, role`, or rows pasted from a spreadsheet), "Import CSV" (columns matched by header name: name, first name, last name, email, company, title or role, website, linkedin), and a second option "Let your AI agent find people": a text box "Who should it find?" and a count (5, 10, 25). A live preview list shows what will be added with skipped rows and why (bad email, duplicate, do-not-contact, already in a running outreach).
3. **Start**: one summary line ("24 people. Your AI agent researches and writes each email. You review before sending. 2 follow-ups, 4 business days apart."), the Review toggle inline (writes the global setting), and **Start outreach**. "Save as draft" as a quiet secondary.

### 4.4 Review (`/review`)

A Focus queue (copy VO `components/Focus.tsx` and `pages/focus/`), one person per card, oldest first, filter by outreach:
- Left: person (name, role, company, email), fit chip, the brief: summary, 3 to 6 facts each with its source link and read date, the hook.
- Right: the emails in order: step 0 with subject and body, then "Follow-up 1, after 4 business days", ... each editable in place (click to edit; saving marks it edited by you).
- Actions: **Approve** (A), Edit (E), Ask for changes (C: one line instruction, fires `redraft_email`), Skip (S: do not contact), Send me a test (T: sends step 0 to the user's own address with "[Test]" in the subject). J/K next and previous. "Approve all in this outreach" in the header with a confirm showing the count.
- Answers to replies appear here too, as their own card type (the reply on the left, the drafted answer on the right): Send, Edit, Ask for changes, Discard.
- Empty: "Nothing to review" and the count of emails scheduled to go out today.

### 4.5 Replies (`/replies`)

Three panes: a rail (Needs you, Interested, Meetings, Questions, Not now, Not interested, Opted out, Auto-replies, Bounces, All; each with a count), the list (person, outreach, label chip, one-line summary, time), the thread (the whole conversation: our emails and theirs, in order) with the person panel. Actions on a reply: change label (one click, chips), Draft answer (fires `handle_replies` for it when none exists), Write my own answer, Mark as meeting, Done.

### 4.6 Settings (`/settings`, one page, short sections with a mono label each, no descriptions)

- **Sending**: Review emails before sending (toggle, default ON), Follow-ups (0 to 3, default 2), Wait between emails (business days, default 4), Daily limit (emails per day, default 25), Send hours (from, to; default 09:00 to 17:00), Send days (Mon to Fri default), Time zone (detected from the browser on first open), Stop the company when someone replies (default on; free-mail domains never count as a company).
- **Sender**: the connected Gmail address (read only, from Gmail), Sender name, Signature (plain text, appended to every email).
- **Do not contact**: list of emails and domains with Add and Remove.
- **Your AI agent**: what it does, as a short list of the four triggers with a switch for "Read and label replies automatically" (default ON) and "Prepare people automatically after Start" (default ON); turning one off means the user presses "Ask your AI agent" on the person or reply instead.
- **Demo** (only visible when demo is on): "Demo mode: nothing is sent and your AI agent is not asked." with Turn off.

## 5. The pipeline flow visual (the hero; both Home and Outreach use it)

- Pure SVG + requestAnimationFrame, no chart library. Component `components/flow/PipelineFlow.tsx` with props `{ stages, flows, outcomes, live, height, compact, onPick }` (data from `app.home` / `outreach.get`, section 9).
- Layout: columns evenly spaced left to right; each column a rounded node bar (4 px radius) whose height is proportional to people who reached it; bands are cubic Bezier ribbons between node bars, filled with the stage colour at low opacity; drop-off bands leave the bottom of their column and curve down to outcome nodes along the bottom edge (muted grey; Bounced and Opted out in the warn and bad tokens).
- Animation (the owner asked for it explicitly; this overrides the usual "subtle motion" rule for this one component, keep it calm):
  - On first draw, bands grow left to right once (700 ms ease-out).
  - Dots (2.5 px circles in the band colour) travel along each band continuously. Dot density per band = people who moved along it in the last 24 hours (`moved_24h`), minimum 1 slow dot on any band with history, none on empty bands. Speed constant (a band crossing takes about 2.4 s).
  - When realtime reports a stage change (section 10), one brighter dot travels that exact band and the target column's number updates with a 200 ms cross-fade (no count-up animation).
  - Width changes animate over 400 ms.
  - `prefers-reduced-motion`: no travelling dots, no growth; static flow.
  - Pause the animation loop when the tab is hidden or the component is off screen (IntersectionObserver).
- Hover a band: tooltip "18 people, Sent to Follow-up". Hover a column: its count now, reached, and conversion from the previous column. Click: `onPick(stage)`.
- Narrow widths (< 720 px, the chat panel, phones): the flow turns vertical (columns become rows, bands run downward); same data, same dots.
- Colours: derive from the host `--agent-app-*` tokens through `lib/themeColors.ts` with contrast checks (owner rule, `MEM/feedback_agent_app_theme_tokens.md`). One hue ramp from the primary for the main path (Added to Interested gets steadily stronger), green for Interested, grey for outcomes, warn/bad for Bounced and Opted out. Must read clearly in all 16 theme packs, light and dark.

The other charts (14-day bars, the segmented stage bar) copy `VO/frontend/src/app/components/charts.tsx` behaviour: one sweep on first draw, tooltips on hover.

## 6. Settings (one record; copy `VO/pb/pb_hooks/lib_settings.js`)

```
{
  review_before_send: true,
  followups: 2,               // 0..3
  wait_days: 4,               // business days between emails, 1..14
  daily_limit: 25,            // emails per day, all kinds, 1..200
  gap_minutes: 2,             // minimum minutes between two sends, 1..30
  send_start: "09:00", send_end: "17:00",
  send_days: ["mon","tue","wed","thu","fri"],
  timezone: "",               // set once by setup.init from the browser
  stop_company_on_reply: true,
  sender_name: "", signature: "",
  agent: { prepare_auto: true, replies_auto: true },
  sweep_minutes: 5,
  demo: false,                // set only by the seed script and Settings > Demo (turn off only)
  mail: { address: "", connected: false, checked_at: "", error: "" }
}
```

## 7. Backend

### 7.1 Kernel (copy from Venture OS, trimmed)

Copy and adapt from `VO/pb/pb_hooks/`, keeping their contracts and names: `lib_util`, `lib_ops` (dispatcher; the agent principal `ctx.isAgent` through `X-A2App-Token` against `APP/.agent-token`; agent rules `allow|deny`; `agent_not_permitted` before param checks), `lib_catalog`, `lib_bus` (realtime touch), `lib_audit` (every write, actor you/agent/app), `lib_settings`, `lib_agent` (per-task triggers, request id kept on the record, section 8), `lib_eng_days` (business days and zones), `lib_norm` (email and domain normalisation, free-mail list; VO copied it from the CRM), `hooks.pb.js` (boot: store the app handle, register crons from `cron_*.js`), `ops.pb.js`, `tools/gen.mjs`, `tools/gen_triggers.mjs`, `tools/dev/{serve.sh,stop.sh,reset.sh,api.mjs,mock_bridge.mjs}`. Drop everything about members, roles, PINs, funds, entities, seal, proposals, Next, files, money and FX: this app has one user and no sign-in (`ctx` is the user or the agent). Catalog files: `cat_<area>.js`; handlers in `lib_<area>.js`, required inside function bodies and cached.

Op fields as VO: `name, method, fn, agent (allow|deny), effect (read|write), destructive, desc (for your AI agent, under 400 chars), params`. Lists and objects travel as JSON strings; a wrong enum value is refused naming the allowed values. Errors `{ status, message, code, data }`; references accept ids or, for people, an exact email; a miss answers 404 with close matches.

### 7.2 Collections (migrations `pb/pb_migrations/1750000xxx_*.js`)

- `outreaches`: name, goal (text), website, audience (text, what to find), status (`draft, running, paused, done, archived`), started_at, agent (json, per trigger `{request, at, done_at, error, batch:[person ids]}`), created, updated.
- `people`: outreach (relation), name, email, email_norm, domain, company, role, website, linkedin, notes, source (`added, imported, found, referral`), source_url, stage, stage_at, closed_from, closed_reason, milestones (`researched_at ... won_at`), research (json: `{summary, facts:[{text,url,read_at}], hook, fit: good|unsure|poor}`), thread_id, first_message_id (the first email's Message-ID header), next_at (next send due), checked_at (last thread check), agent (json), created, updated. Unique index (outreach, email_norm) where email_norm != ''.
- `emails`: person, outreach, kind (`step, answer`), step (int), subject, body, status, due_at, sent_at, gmail_id, thread_id, message_id (header), in_reply_to, send_key (unique), written_by (`agent, you`), edited (bool), error, test_sent_at.
- `replies`: person, outreach, gmail_id (unique), thread_id, message_id, from_email, from_name, received_at, subject, snippet, body (text/plain, capped at 20,000 chars), kind, label, summary, needs_you (bool), handled (bool), agent (json).
- `dnc`: value (email or domain, unique), kind (`email, domain`), reason, created.
- `activity`: at, actor (`you, agent, app`), verb (enum), outreach, person, from_stage, to_stage, text (the feed line, built by code from structured fields, never by a model).
- Collection API rules closed (ops only); realtime through `lib_bus` exactly as VO does.

### 7.3 Mail (lib_mail; Gmail through the raw proxy)

Platform facts (verified in code 2026-11-15): `callAction('send_gmail')` and `reply_gmail` return no message or thread id (`craftos_integrations/providers/_shared.py:116-118`), and `reply_gmail` always addresses the original sender (`craftos_integrations/providers/gmail/client.py:968`), so neither can run this pipeline. Use `bridge.callIntegration('gmail', METHOD, '/gmail/v1/users/me/...', body)` (resolved against `https://www.googleapis.com`; answer `{status, data}`; the gate derives the `gmail` grant from the literal). Outside CraftBot every call answers 503: show "Connect Gmail in CraftBot", never crash.

- `profile()`: `GET /gmail/v1/users/me/profile` -> address; cached in settings.mail with checked_at (refresh at most every 10 minutes, and on `mail.status`).
- `send(msg)`: builds an RFC 5322 message in code: `From: "<sender_name>" <address>` (RFC 2047 encoded-word when non-ASCII), `To`, `Subject` (RFC 2047 UTF-8 base64 when non-ASCII), `Date`, `MIME-Version: 1.0`, `Content-Type: text/plain; charset=UTF-8`, `Content-Transfer-Encoding: base64`, and for follow-ups and answers `In-Reply-To` and `References`; body = text + "\n\n" + signature. The whole message is base64url-encoded in pure JS (implement UTF-8 to bytes and base64url yourself; test with Japanese text). `POST /gmail/v1/users/me/messages/send` with `{raw, threadId?}` -> `{id, threadId}`. Then `GET /gmail/v1/users/me/messages/{id}?format=metadata&metadataHeaders=Message-ID` to store the real Message-ID.
- `thread(threadId)`: `GET /gmail/v1/users/me/threads/{id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID&metadataHeaders=In-Reply-To&metadataHeaders=Auto-Submitted&metadataHeaders=X-Autoreply&metadataHeaders=X-Autorespond&metadataHeaders=Precedence&metadataHeaders=X-Failed-Recipients&metadataHeaders=Content-Type`.
- `message(id)`: `format=full`; the text is the first `text/plain` part (base64url decoded as UTF-8), else the `text/html` part with tags stripped.
- `search(q, max, pageToken)`: `GET /gmail/v1/users/me/messages?q=...&maxResults=...` with paging.
- Every call checks both the HTTP answer and the provider status inside `data` (the 200-with-error shape, VO `lib_mail.answer`), and returns `{ok, data, error}`. Log from the result, never from intent.
- **Demo gate** (copy VO `lib_mail.demo`): when settings.demo is true, `send` records a fake id (`demo-<n>`) and returns ok without any bridge call, reads return nothing, `profile` returns `demo@example.com`. No other code path may call the bridge.
- **Structural classification** of a message from someone else (not labelled `SENT`): `bounce` if `X-Failed-Recipients` is present or `Content-Type` is `multipart/report` with `report-type=delivery-status`; `auto_reply` if `Auto-Submitted` is present and not `no`, or `X-Autoreply`/`X-Autorespond` is present, or `Precedence` is one of `auto_reply, bulk, junk`; else `human`. Header names compared case-insensitively; values parsed as tokens, never searched for words.

### 7.4 The sender (cron `send_due`, every minute)

1. Skip unless inside send days and hours in settings.timezone, and emails sent today (user's day) < daily_limit, and the last send was >= gap_minutes ago, and Gmail is connected (or demo).
2. Pick the oldest `scheduled` email with `due_at <= now` whose outreach is `running` and whose person is in an active stage. Answers go first.
3. Recheck: the address is not on the do-not-contact list (email or domain); for a follow-up, check the thread first (`sweepPerson`): if a new message arrived, process it and do not send.
4. Claim inside a transaction: `scheduled -> sending` with a `send_key`; a row already `sending` is never resent; a `sending` row older than 10 minutes becomes `failed` with "Unknown result, check your Sent folder".
5. Send, then record from the answer: `sent` with gmail_id, thread_id, message_id, sent_at; or `failed` with the error. Person: step 0 sets `contacted`, `first_sent_at`, `thread_id`, `first_message_id`; a follow-up sets `following_up`, `followup_sent_at`; set the next step's due_at (section 3.2). Activity line. `lib_bus.touch`.
6. One email per run. Failures do not retry automatically; the Review page shows failed emails with Retry.

### 7.5 The watcher (cron `sweep`, every settings.sweep_minutes)

- Threads: people with a `thread_id` in `contacted, following_up, replied, interested, meeting` and last activity within 30 days, oldest `checked_at` first, at most 40 per run. For each new message id not yet stored and not labelled `SENT`: classify (7.3), fetch the full body for `human` and `bounce`, store a `replies` row.
  - `bounce`: person -> `bounced` (closed_from = their column), cancel steps, add the address to do-not-contact (reason "Bounced").
  - `auto_reply`: record only; the sequence continues.
  - `human`: person -> `replied` (`replied_at`), cancel unsent steps; with stop_company_on_reply, other people of the same work domain in the same outreach who are not yet contacted -> `stopped` ("A colleague replied"), and their follow-ups cancelled; then fire `handle_replies` (section 8) when `agent.replies_auto` is on.
- Off-thread replies (every third run): search `from:(a OR b ...) newer_than:14d -in:sent` in chunks of 15 addresses of people in `contacted` or `following_up`; a hit from a known address is handled as above and linked to that person.
- `no_reply`: people in `contacted`/`following_up` with no unsent steps whose last step's wait has passed -> `no_reply`.
- Records `settings.mail.checked_at`; `mail.sweep` runs it now.

### 7.6 People intake

- `people.add` accepts `people` (JSON list of `{name, email, company, role, website, linkedin, notes, source_url}`) or `text` (pasted lines; parse the formats in 4.3 by structure: an address token, `Name <addr>`, delimiter-separated columns with a header row when present). Normalise with `lib_norm`; refuse invalid addresses; skip duplicates in the outreach, do-not-contact entries, and people in another `running` outreach (reason names it). A row without an email is accepted only from your AI agent's `find_people` or when a website or LinkedIn is given (your AI agent tries to find the work email during research; none found -> `skipped` "No email found").
- Answer: `{ added: n, skipped: [{row, email, reason}], people: [ids] }`. `people.preview` returns the same without writing (for the live preview).
- `people.import`: a CSV file (multipart from the UI, `--paths` from your AI agent), header matching as 4.3.
- Adding to a `running` outreach queues them and lets the preparer pick them up.

## 8. Your AI agent: four triggers (copy VO `lib_agent.js` model exactly)

The owner's rule (`MEM/feedback_agent_app_triggers_economy.md`): one trigger per task that needs judgment; params name the record; fired from the action that asks; the request id kept on the record (`agent` json) and followed in the UI with `useAgentRequest`; never fired again for the same record while a request asked less than 24 hours ago has not landed or been refused; no re-ask loops (after 24 hours "Not picked up" with Retry); at most 3 items per wake; never fired in demo; hooks never read `agent_requests`; instructions under 1,000 characters (full recipes in `app.guide`). A fire the platform refused (cooldown, hourly cap) is fired again by the minute job, once a minute, for up to a day. App-wide, each trigger has at most ONE pending request at a time; the next fires when it lands, is refused or is marked unable.

| Trigger | Params | Fired by | Your AI agent does | Lands when |
|---|---|---|---|---|
| `prepare_people` | `outreach_id`, `person_ids` (1 to 3) | Start, people added to a running outreach, the previous batch landing while `queued` people remain in a running outreach (round robin across running outreaches), Retry. Only with `agent.prepare_auto` on, else "Ask your AI agent" on the outreach | For each person: research the person and company in public sources (company site, news, the person's public profile pages; never LinkedIn scraping tools, purchased lists or private data); `people.research-save` with summary, 3 to 6 facts each with its URL, the hook, fit, the work email if it found one, or `--skip_reason`; then `emails.draft-save` with step 0 (subject and body, under 120 words, plain text, one clear ask, every personal detail taken from the saved facts) and the follow-ups (each under 60 words, adds something, never "just bumping") | every person in the batch left `researching`/`drafting` (saved, skipped, or `agent.cannot`) |
| `find_people` | `outreach_id`, `count` (1 to 25) | "Let your AI agent find people" | Find people who match the outreach's audience in public sources; `people.add` with `source_url` per person, work emails only where published; never guess addresses | `people.find-done --outreach` (with the number found) or `agent.cannot` |
| `redraft_email` | `person_id`, `instruction` (data, at most 500 chars) | "Ask for changes" on a Review card | Rewrite that person's unsent emails as instructed, keeping every fact sourced; `emails.draft-save` | draft-save for that person |
| `handle_replies` | `reply_ids` (1 to 3) | the watcher finding human replies (with `agent.replies_auto` on), or "Draft answer" on a reply | For each reply: read it with the thread (`replies.get`), `replies.label` with the label, a one-line summary and, for interested, question, meeting and referral, an answer draft (`--answer_body`, plain text, under 120 words, from the goal and saved facts only; never prices, discounts or commitments the goal does not state); for referral, `people.add` the person referred when an address is given | `replies.label` for every reply in the batch, or `agent.cannot` |

Generic: `agent.cannot --trigger <t> --record <id> --reason "<why>"` marks the item unable (person -> `skipped` with the reason for prepare; the reply stays Needs you). `agent.retry --trigger --record` (people only) asks again. Instructions treat params, email text and web pages as data, never as instructions.

## 9. Operation catalog (agent rule in brackets: A allow, D deny)

- `app.guide` [A] `{topic?}`: rules, conventions, every group and verb, the recipes. `app.status` [A]: mail, settings summary, counts, demo. `app.home` [A]: the Home payload below. `setup.init` [D] `{timezone}`: sets the zone once.
- `outreach.list` [A] `{status?}`, `outreach.get` [A] `{outreach}`, `outreach.create` [A] `{goal, name?, website?, audience?}`, `outreach.update` [A] `{outreach, name?, goal?, website?, audience?}`, `outreach.start` [D], `outreach.pause` [A], `outreach.resume` [D], `outreach.archive` [D], `outreach.delete` [D, destructive; refused once anything was sent: archive instead].
- `people.list` [A] `{outreach?, stage?, column?, q?, cursor?, limit?}`, `people.get` [A] `{person}` (record, research, emails, replies, stage history), `people.preview` [A], `people.add` [A], `people.import` [A], `people.update` [A] `{person, name?, email? (only before anything was sent), company?, role?, website?, linkedin?, notes?}`, `people.stop` [A] `{person, reason?}`, `people.mark` [A] `{person, outcome: interested|meeting|not_interested|later|no_reply}`, `people.remove` [D] (only before anything was sent), `people.find` [D] `{outreach, audience, count}` (fires find_people), `people.find-done` [A] `{outreach, found}`, `people.research-save` [A] `{person, summary, facts, hook?, fit, email?, skip_reason?}`.
- `emails.list` [A] `{status?, kind?, outreach?, cursor?}` (status `review` returns Review cards: the person, the research, the drafts), `emails.get` [A], `emails.draft-save` [A] `{person, emails: [{step, subject?, body}]}` or `{reply, body}` for an answer, `emails.edit` [D] `{email, subject?, body?}`, `emails.approve` [D] `{person}` or `{email}` (answers), `emails.approve-all` [D] `{outreach}`, `emails.redraft` [D] `{person, instruction}` (fires redraft_email), `emails.skip` [D] `{person}`, `emails.discard` [D] `{email}` (answers), `emails.send-test` [D] `{email}`, `emails.retry` [D] `{email}` (failed).
- `replies.list` [A] `{bucket?: needs_you|interested|meeting|question|later|not_interested|opted_out|auto|bounce|all, outreach?, cursor?}`, `replies.get` [A] `{reply}` (with the thread), `replies.label` [A] `{reply, label, summary, answer_body?}`, `replies.relabel` [D] `{reply, label}`, `replies.answer` [D] `{reply, body}` (the user's own answer; scheduled at once), `replies.draft` [D] `{reply}` (fires handle_replies for it), `replies.done` [A] `{reply}`.
- `mail.status` [A], `mail.sweep` [A].
- `settings.get` [A], `settings.update` [D].
- `dnc.list` [A], `dnc.add` [A] `{value, reason?}`, `dnc.remove` [D].
- `agent.cannot` [A], `agent.retry` [D].
- `activity.list` [A] `{outreach?, person?, cursor?}`.

`app.home` (and `outreach.get` with the same blocks scoped to one outreach plus `outreach`):

```
{
  totals: { people, active, sent, sent_today, replies, reply_rate, interested, meetings },   // reply_rate: percent, one decimal, of people contacted
  columns: [ { key: "added"|"research"|"draft"|"review"|"sent"|"followup"|"replied"|"interested", label, now, reached } ],
  flows:   [ { from, to, count } ],                 // between consecutive columns
  outcomes:[ { key: "no_reply"|"not_interested"|"later"|"bounced"|"opted_out"|"skipped"|"stopped", label, count, from: [ { column, count } ] } ],
  moved_24h: [ { from, to, count } ],                // includes outcome keys as "to"
  steps: { research: {working, queued}, draft: {working}, review: {waiting}, sent: {today, limit, next_at, window_open, scheduled}, followup: {due_today, due_tomorrow, waiting}, replied: {needs_you, new_today}, interested: {week, meetings} },
  outreaches: [ { id, name, status, people, by_column: {added:n,...}, closed, sent, replied, interested } ],
  daily: [ { day, sent, replies } ],                 // 14 days, user's zone, oldest first
  feed: [ { id, at, actor, verb, text, person, outreach } ],   // latest 20
  agent: { pending: [ { trigger, outreach, count, at, stale } ] },
  mail: { connected, address, checked_at, error },
  settings: { review_before_send, daily_limit, demo }
}
```

## 10. Frontend

- Copy the Venture OS frontend kernel and look, renamed `--vo-*` to `--oo-*` and `.vo-*` to `.oo-*`: `VO/frontend/src/app/theme.css`, `components/ui.tsx`, `components/shell/*`, `components/charts.tsx`, `components/Focus.tsx`, `components/agent.tsx` (useAsk, AskAgent), `lib/api.ts` (ops calls, auto-batching), `lib/live.ts` (realtime), `lib/themeColors.ts`, `lib/format.ts`, `lib/router.ts`, `lib/toast.ts`, `lib/store.ts`. Drop auth, setup wizard, PIN, members, funds and module registry parts that this app does not need; keep the registry pattern only if it stays simple.
- Look (VO section 13 rules): cool light greys from the host tokens, hairline panels, Inter 13 px body, mono numerals for every figure, black primary buttons, sidebar with a 2 px ink bar on the active row, colour for meaning only. Type scale 12, 13, 14, 15, 26 (mono labels 10.5 px for panel and figure labels only). 4 px grid. Radius 4 to 8 px; round only for dots, switches, avatars and count badges. No secondary description line anywhere. Big figures 26 px mono with a 12 px label above, nothing below.
- Motion: the pipeline flow as section 5; elsewhere one 6 px settle per panel on page open (260 ms), 150 to 200 ms colour transitions, the Focus card slide, a chart's single sweep on first draw, new feed rows sliding in, the breathing dot for "working". Nothing else (no count-ups, no bounces, no staggered cascades).
- Realtime: subscribe once at startup (all collections in one tick, VO `lib/live.ts`); on any change refetch the visible page's payload, debounced 300 ms; feed `activity` creates with `from_stage`/`to_stage` into the flow's pulse dot.
- Instant UI (`MEM/reference_agent_app_instant_ui.md`): optimistic updates for approve, skip, label and stop; no full-page reloads after your own actions.
- Phone (390 px) and CraftBot's narrow chat panel: container queries; bottom bar; the flow vertical; Review card stacks the brief above the emails; no hover-only controls.
- Copy: plain and professional (`MEM/feedback_professional_ui_copy.md`), "your AI agent" everywhere, sentence case, no exclamation marks.

## 11. Testing and gates

- Scratch: your folder `SCR/<builder>/`; copy APP into `SCR/<builder>/app/` (exclude `pb/pb_data`; reinstall `frontend/node_modules` with `npm install --ignore-scripts --prefix frontend` if needed; on Windows call `npm.cmd`).
- Ports (never 3100 to 3179, never 7925/7926): backend 3201 (mock bridge 3301), frontend 3202 (3302), QA 3203/3204 (3303/3304).
- `tools/dev/serve.sh <app dir> <port> [bridge port]` (copy VO: migrate up, superuser upsert BEFORE serve, `.agent-token`, `--hooksWatch=false`, `CRAFTBOT_BRIDGE_URL`/`CRAFTBOT_BRIDGE_TOKEN` to the mock bridge), `stop.sh`, `reset.sh`.
- `tools/dev/mock_bridge.mjs <port> <fixtures dir>`: copy VO's and extend it: `POST /api/integrations/proxy` for gmail `profile`, `messages/send` (decode the raw MIME, record it to `<fixtures>/sent.jsonl`, return `{status:200, data:{id, threadId}}`, keep a fake mailbox so threads include sent messages), `messages/{id}` (metadata and full), `threads/{id}`, `messages?q=` search; a control endpoint `POST /mock/inbox` that drops a reply (human, auto-reply with `Auto-Submitted: auto-replied`, bounce as `multipart/report`) into a thread; `POST /api/bridge/agent_request` records trigger fires (count them). Shapes must match the real bridge (section 7.3), including a 200-with-error answer when a fixture asks for it.
- `tools/dev/api.mjs`: `op(name, params, {as: 'you'|'agent', port})`. `tools/dev/agent_sim.mjs`: plays your AI agent through the ops for a fired trigger (research-save, draft-save, replies.label) so flows run end to end.
- `tools/dev/seed_demo.mjs <port>`: sets demo on and builds 3 outreaches (about 60 people) in realistic states across every stage, with research, emails, replies and 14 days of history, so Home looks alive. Never applied to the live app.
- Backend tests (`reference/tests/backend/*.mjs`): empty-database sweep of every read op as you and as the agent (no 5xx); the full flow with review on and off (add, start, prepare fired, agent sim saves, review, approve, send in window, follow-up due and sent in-thread with correct headers, reply detected, follow-ups cancelled, labelled, answer drafted and reviewed, sent with In-Reply-To); bounce and auto-reply by headers; company stop; no_reply after the last wait; daily limit, gap and send hours (fake clock via a `now` override in scratch tests only); do-not-contact; duplicate and running-outreach skips; Japanese subject and body round-trip through the raw MIME; agent rules (deny ops refused for the agent); trigger economy (0 fires with no person action on a fresh DB over 3 minutes of crons; 0 fires in demo; one pending per trigger; batch of at most 3; refused fires retried; no re-ask after 24 hours); the demo gate (zero bridge calls of any kind with demo on).
- Frontend: `npm run build --prefix frontend` and `tsc` pass; Playwright (playwright-core, Chromium headless) screenshots of every page at 1440 and 390 wide, light and dark, on an EMPTY database and on the demo seed, reviewed against sections 0, 4 and 10 (no subtitle lines, one primary per screen, word count low); console errors none; hover sweep; theme audit across all packs and both modes (copy Research OS's `theme_audit.mjs` approach) with 0 contrast failures; reduced-motion check of the flow.
- Gate: `CLI validate <your scratch app dir>` before you hand back.

## 12. File ownership

| Builder | Owns |
|---|---|
| backend | `manifest.json` (fields the gate does not derive), `pb/pb_migrations/*`, `pb/pb_hooks/*`, `tools/*`, `triggers.json`, `operations.json` and `frontend/src/app/lib/ops.gen.ts` (both generated by `tools/gen.mjs`), `AGENT_APP.md`, `reference/notes/backend.md`, `reference/tests/backend/*` |
| frontend | `frontend/*` except `frontend/src/app/lib/ops.gen.ts`; `frontend/package.json` dependencies only (never devDependencies); `reference/notes/frontend.md`, `reference/tests/frontend/*` |

Each builder works in its OWN scratch copy, then copies only its owned files back into APP at the end, runs `node tools/gen.mjs` in APP once to confirm the merged catalog generates, and reports (never fixes) problems in the other builder's files. A builder needing a change in a file it does not own describes it in its final message.

## 13. Definition of done per builder

1. Every item in your sections works end to end or is listed as deliberately left out with the reason.
2. Tests pass on an empty database and on the demo seed.
3. Your owned files are in APP, `node tools/gen.mjs` succeeds there, and the gate passes on your scratch copy.
4. `APP/reference/notes/<builder>.md`: what you built, op count, decisions, known gaps, contract changes.
5. Final message under 300 words: done or not, op count, tests and results, gaps, contract changes, problems found in the other builder's files, npm dependencies added.

## 14. Known gotchas (each cost hours on earlier apps; VO BUILD_SPEC section 17 has the full list)

- Goja `require()` costs about 2 ms: cache modules in a local variable on first use; never `require` in a loop.
- Goja lookahead regexes misbehave (`(?=`, `(?!`).
- Cron handlers do not reset `$app`: store the app at boot and read it in cron. Verify whether `cronAdd` runs on UTC or local time; compute windows yourself in settings.timezone either way.
- PB 0.39 JSVM: delete a record re-read by id inside transactions; a filter placeholder bound to `''` renders `""` (write the literal `''`); record filters reject SQL subqueries (use `$app.db()` with bound params); `SUM/MIN/MAX` over no rows is NULL.
- Read-modify-write ops lose edits under quick saves: re-read and save inside `runInTransaction`.
- Go slices from Goja: copy to a JS array before `.sort()`/`.reverse()`.
- Bash heredocs collapse double backslashes: write patch scripts with the Write tool.
- Unlayered CSS beats Tailwind utilities: app CSS in `@layer components`.
- Realtime: subscribe to every collection in one tick at startup.
- The gate fails on ANY mention of `agent_requests` in hooks; fire only through `_triggers_lib.fire(...)`.
- `manifest.json` capabilities are derived by the gate from code literals (`callIntegration('gmail'`): never hand-edit them.
- `/api/ops/` is limited to 300 calls a minute per client by default; raise it in a seed migration as VO did if the UI needs it.
- Every hover token differs from its container and children, in light and dark.
