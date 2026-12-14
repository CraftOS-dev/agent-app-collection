# Requirements: Newsletter Tool

PART A — REQUIREMENTS (SRS). User-approved before build; frozen after; changes via ## Changes.

## Introduction

### Purpose
Newsletter Tool is one person's email newsletter, run on their own computer with their AI agent. It keeps the subscriber list (tags, custom fields, saved segments, consent, statuses), writes issues in a block editor from templates and a brand, **sends them for real** through the person's own mailbox or an email service (or through the agent's own email tool), and reports what happened (delivered, bounced, unsubscribed; opens and clicks when a web address is set). It grows the list with a signup page and form, double opt-in and a welcome email. An AI agent does everything the screens do through A2App operations and is asked for work (drafting, reviewing, sending, checking replies, importing a list).

### Scope
**Goals**
1. A person with a Gmail address (or any SMTP mailbox, or an email service API key) sets up sending in a minute and sends an issue that arrives, one email per subscriber, personalized, with a working unsubscribe link.
2. Sending is safe: it keeps each channel's pace and daily limit, never emails anyone who left, never sends the same email twice, survives a crash, and says in plain words what went wrong.
3. Writing an issue feels like writing a document: blocks edited in place, images uploaded once and shown in every email app, autosave, undo/redo, a preview, a test email, checks before sending.
4. The agent can do everything the person can, is asked for five kinds of work, and cannot send to people or delete anything without the person's approval.
5. A 1.0 install upgrades in place without losing subscribers, campaigns, templates, images or settings.

**Core functionalities:** home · issues (drafts, scheduled, sending, sent, calendar) · templates · the block editor · brand · checks, test, schedule, send, pause, resume, stop, retry · reports · subscribers (tags, fields, segments, statuses, timelines) · CSV import with preview and export · sending channels (SMTP presets, API services, agent, CraftBot Gmail) · unsubscribe · public pages (signup, confirm, unsubscribe, images, web copies, counting) · welcome email · agent operations and jobs · writing help.

### Approval
Requested by the user on 2026-12-13: "deep research first, then plan, then do the full improvement, redesign and actually working newsletter tool agent app, using the current one as the base", same look as 1.0 without secondary descriptions, text-heavy screens or AI-slop design, sending through Gmail, SMTP and other easy options for the person and the agent, with the UX validated. The research and plan (`reports/Newsletter platform UI UX survey.md` in the marketplace repository) were written first; this spec restates that plan as built.

## Product Description

### Product Perspective
`authMode: none`: one person on their own machine, no accounts. Every collection is private (only the app's own code reads it); the screens and the agent call the same operations at `/api/ops`. A `live` row with no data lets open screens refresh. The app sends email itself through PocketBase's mailer (SMTP, its settings set in memory for each send and cleared again) or the HTTP APIs of Resend, Postmark and Brevo; through the agent (the `delivery` jobs); or through CraftBot's Gmail integration when CraftBot runs it. Writing help uses `_craftbot_bridge.callLLM` (CraftBot or the Agent App Framework's bridge). manifest.json declares no integrations. An optional web address (a tunnel that rewrites the Host header to 127.0.0.1) serves only the `/nl/*` pages to the outside. One click gets a free one: `pb/tunnel.mjs` downloads cloudflared (a pinned release, SHA-256 checked) into the user's cache folder and runs a Cloudflare quick tunnel, detached so the address outlives an app restart; it stops 10 minutes after the app does, or when turned off.

### User Characteristics
One person who writes a newsletter (weekly or monthly) for tens to a few thousand readers: a creator, a small business, a community organiser. Not a developer: they know their email address and can follow a link to make an app password. Desktop first; tablet and phone widths are supported (a menu drawer, stacked rows).

### Constraints
- C-1: A subscriber's email is unique and stored in lower case. Statuses: pending (signed up, not confirmed), subscribed, unsubscribed, bounced, complained. Only subscribed people get issues.
- C-2: Nobody who unsubscribed, bounced or complained is subscribed again by an import, a form or the agent; only the person can, with a consent note.
- C-3: Blocks are heading, text, list, quote, image, button, columns, social, divider, spacer and html, normalized on every save (inline markup limited to b, i, u, s, a, br and coloured span; links http, https, mailto or a personal tag).
- C-4: Images are uploaded files (PNG, JPEG, GIF, WebP, 15 MB at most) referenced by id; in email they are hosted on the person's own web address or attached inline, never data: URLs. A temporary (free) address never carries what a sent email needs later: images stay inline, links are not rewritten for counting, no web-copy link.
- C-5: A sent, sending, paused or stopped issue cannot be edited; it can be copied.
- C-6: One sending channel at a time. A mailbox channel sends as its own address. A channel must pass a test email before an issue can be sent (the agent channel needs none).
- C-7: Sending keeps the channel's pace (seconds between emails) and its daily limit over a rolling 24 hours.
- C-8: Destructive operations from the agent need the person's approval: send.now, send.retry-failed, issues.delete, subscribers.delete, segments.delete, templates.delete, assets.delete, channel.disconnect.
- C-9: Every email has a working unsubscribe link and a List-Unsubscribe header; with a checked web address also List-Unsubscribe-Post (RFC 8058).
- C-10: From outside this computer only the `/nl/*` pages answer.

### Assumptions
- A-1: Lists up to about 10,000 subscribers; screens show 100 rows at a time.
- A-2: Dates show in the browser's time zone; scheduled times are stored in UTC.
- A-3: The person owns the sending address; email services need a domain they verified there.
- A-4: Opens are an estimate (Apple Mail and some apps load every image).

## Features

### Module: Frame
- F-FRM-1: The person reaches Home, Issues, Subscribers, Growth and Settings from a left sidebar that marks the current section; a "New issue" button is always at its top.
- F-FRM-2: The sidebar foot shows how the app sends (and whether it needs attention), whether writing help is on, and whether the agent visited lately, each linking to its settings.
- F-FRM-3: The sidebar collapses to icons; on phones it is a drawer opened from each page's menu button.
- F-FRM-4: WHEN the host changes the theme pack or light/dark mode THE SYSTEM SHALL recolour the app from the kit's tokens.
- F-FRM-5: WHEN anything changes (the person in another tab, the agent, a send) THE SYSTEM SHALL refresh the open screen without a reload.

### Module: Home (home)
- F-HOM-1: Until the first send the person sees the setup steps (set up sending, send a test, add name and postal address, add subscribers, write the first issue, send it), each opening where it is done.
- F-HOM-2: The person sees each issue that is sending with its progress, and can pause or resume it.
- F-HOM-3: The person sees four figures with the change against the 30 days before: subscribers, new subscribers, click rate (or emails sent when clicks are not counted), unsubscribes.
- F-HOM-4: The person sees subscribers day by day for 90 days with each sent issue marked; a mark opens its report.
- F-HOM-5: The person sees what is next (scheduled issues, drafts), the last issue against their own average, the newest subscribers, where subscribers came from and the agent's open work.

### Module: Issues (issues, templates)
- F-ISS-1: The person sees drafts, scheduled, sending and sent issues in tabs with counts; sent issues show delivered, opened and clicked (when counted) and unsubscribed with column headings.
- F-ISS-2: The person sees scheduled and sent issues on a month calendar.
- F-ISS-3: The person starts a new issue blank or from a template.
- F-ISS-4: The person duplicates an issue, saves it as a template, unschedules it, or deletes it after confirming.
- F-ISS-5: The person sees templates (seven starters ship) with a drawing of their layout, uses one, edits, duplicates or deletes it, and brings back deleted starters.

### Module: Editor (issues, blocks, assets, ai, jobs)
- F-EDT-1: The person edits the subject, preview text and blocks of a draft or scheduled issue on a canvas that looks like the email; changes save on their own.
- F-EDT-2: The person adds, edits in place, reorders by dragging, duplicates and deletes blocks of eleven types, and formats text (bold, italic, underline, strike, link, colour, personal tags).
- F-EDT-3: The person uploads images (shrunk in the browser) or picks one already uploaded; images show in the editor, the preview and every email app.
- F-EDT-4: The person changes the issue's design (colours, fonts, corners, width, header with logo and/or name) or goes back to the brand.
- F-EDT-5: The person undoes and redoes changes.
- F-EDT-6: The person chooses the audience (everyone, tags, a segment, minus tags) and sees how many people it reaches.
- F-EDT-7: The person previews the email as a subscriber would get it, at desktop and phone width, and sends a test to their own address.
- F-EDT-8: The person sees the checks before sending (blocking problems and warnings) and sends now (with 10 seconds to undo) or schedules a time.
- F-EDT-9: WHEN an AI model is connected the person gets subject and preview-text ideas, rewrites of selected text and a first draft from a brief.
- F-EDT-10: The person asks the agent to write or review the issue and sees the job's state and note.
- F-EDT-11: WHEN the agent changes an issue the person is editing THE SYSTEM SHALL keep their unsaved work and offer the agent's version.

### Module: Sending and reports (issues, send, delivery)
- F-SND-1: WHEN an issue is sent THE SYSTEM SHALL send one personalized email per subscribed person in the audience through the sending channel and record each outcome.
- F-SND-2: WHEN the channel refuses a password THE SYSTEM SHALL pause the send and say what to fix; WHEN it asks to slow down or its daily limit is reached THE SYSTEM SHALL wait and continue.
- F-SND-3: WHEN an address is refused at send time THE SYSTEM SHALL mark it bounced and never email it again.
- F-SND-4: The person pauses, resumes and stops a send, and sends again to the failed emails.
- F-SND-5: WHEN a scheduled issue's time comes THE SYSTEM SHALL start sending it within a minute (or put it back to draft with the reason when it can no longer be sent).
- F-SND-6: The person sees an issue's report: people it went to, delivered, did not arrive, unsubscribed, opens and clicks (when counted) against their average, opens and clicks over the first 48 hours, clicks per link, and every recipient with what happened.

### Module: Subscribers (subscribers, tags, segments)
- F-SUB-1: The person sees subscribers with search, status tabs with counts, tag, segment and source filters and sorting.
- F-SUB-2: The person adds a subscriber (email, names, tags, custom fields, how they agreed); an existing email is updated, and someone who left stays out.
- F-SUB-3: The person opens a profile: details, status (unsubscribe, subscribe again with a consent note), tags, fields, notes, figures, timeline and the issues received.
- F-SUB-4: The person tags, untags, unsubscribes, deletes and exports many people at once (selected or every match).
- F-SUB-5: The person imports a CSV: maps columns, tags everyone, confirms consent, sees what will happen (new, updated, kept out, invalid, duplicates) and imports.
- F-SUB-6: The person builds saved segments from rules (tag, status, joined, source, opened, clicked, email, name, custom field) with a live count.
- F-SUB-7: The person renames and removes tags.

### Module: Growth (growth, settings)
- F-GRW-1: WITH a web address the person shares a signup page and an embed form, and edits the form's words.
- F-GRW-2: The person turns double opt-in on or off; new signups confirm with a click before they get issues and get one reminder after two days.
- F-GRW-3: The person turns the welcome email on and edits it; every new subscriber gets it once.
- F-GRW-4: The person sees where subscribers came from.

### Module: Public pages
- F-PUB-1: A recipient unsubscribes in one click from their mail app, or from the page their link opens (a button; opening the page alone changes nothing), and can subscribe again there.
- F-PUB-2: A visitor signs up on the signup page or an embedded form; bots filling the hidden field and floods are refused.
- F-PUB-3: WHEN counting is on THE SYSTEM SHALL count an issue's opens (first open per person) and clicks (per link) and redirect the click.
- F-PUB-4: A visitor reads web copies of issues marked for the web, and the list of them.

### Module: Settings (channel, settings)
- F-SET-1: The person sets up sending by choosing a mailbox (Gmail, Google Workspace, iCloud, Yahoo, Zoho, Fastmail, Microsoft 365), an email service (Resend, Postmark, Brevo by API key; Mailgun, Amazon SES, SMTP2GO, Mailjet, SendGrid by SMTP), another SMTP server, their AI agent, or CraftBot Gmail, entering only what that choice needs, and tests it.
- F-SET-2: The person sees the channel's state, the emails sent in the last 24 hours against its limit and its last error, and changes or disconnects it.
- F-SET-3: The person sets the newsletter's name, the from name, reply-to, their name and postal address, a footer line and their time zone.
- F-SET-4: The person sets the brand (colours, fonts, corners, width, header, logo) with a live sample.
- F-SET-5: The person gets a free web address in one click (or sets and checks their own), sees it download, start and get checked, is told when it changed, turns it off, and turns open and click counting on or off (clicks need their own address).
- F-SET-6: The person sees writing help's state and the agent's last visit, turns on reply checks after each send, asks the agent to check replies or import a list, and sees the agent's jobs with Retry and Cancel.

### Agent (via A2App)
- F-AGT-1: The agent performs every screen action through the operations in ## Operations Design and reads everything the screens show.
- F-AGT-2: The agent reads how the app works from `app.guide` and what the person has open from `app.context`.
- F-AGT-3: WHEN the person asks for work THE SYSTEM SHALL raise one task of that kind (draft, review, delivery, replies, import) naming the job, never twice while it is open, with Retry after a day.
- F-AGT-4: WHEN sending is set to the agent THE SYSTEM SHALL hand it finished emails (raw MIME included) in batches and record what it reports.
- F-AGT-5: WHEN the agent calls a destructive operation THE SYSTEM SHALL answer approval_required until the person approves.
- F-AGT-6: The agent cannot subscribe again someone who left, and cannot import without consent.

## Non-Functional Requirements
- N-1: Edits save 800 ms after the last change; a scheduled issue starts within a minute of its time.
- N-2: A send of 1,000 emails through an SMTP service at its pace finishes in about the pace times 1,000; the screen's pump makes a small send finish in seconds.
- N-3: Lists and Home answer in under a second for 10,000 subscribers.
- N-4: The layout works from 360 px wide (phone) to wide desktops.
- N-5: No secret (password, API key) is ever shown or returned after it is saved.

## Data Requirements
- **subscribers** (module: subscribers): email (unique, lower case), first_name, last_name, status (pending|subscribed|unsubscribed|bounced|complained), tags (list), fields (custom fields), source, notes, token (private link token), consent, joined_at, confirmed_at, reminded_at, unsubscribed_at, unsub_reason, bounced_at, bounce_reason, last_sent_at, last_opened_at, last_clicked_at, sent_count, open_count, click_count, created, updated.
- **issues** (module: issues): kind (issue|welcome), subject, preheader, blocks, design (overrides), audience, status (draft|scheduled|sending|paused|sent|stopped), scheduled_at, started_at, sent_at, wait_until, recipients_count, sent_count, failed_count, bounced_count, open_count, click_count, unsub_count, complaint_count, from_name, from_email, reply_to, channel, template, by, error, legacy, web, slug, links, tested_at, notes, created, updated.
- **sends** (module: issues): issue (relation, cascade), subscriber, email, name, status (queued|sending|sent|failed|bounced|skipped|recorded), error, attempts, claim, claimed_at, sent_at, message_id, token, opened_at, open_count, clicked_at, click_count, unsubscribed_at, created, updated.
- **templates** (module: templates): name, key, about, subject, preheader, blocks, design, builtin, uses, created, updated.
- **assets** (module: assets): file, name, width, height, bytes, alt, by, created, updated.
- **events** (module: subscribers): kind, subscriber, issue, send, url, detail, by, created.
- **segments** (module: segments): name, match, rules, by, created, updated.
- **channel** (module: sending): kind, preset, host, port, security, username, password (hidden), from_email, daily_limit, per_minute, verified_at, last_error, last_error_at.
- **settings** (module: settings): sender_name, sender_email, reply_to, organization_name, organization_address, newsletter_name, about, footer_note, brand, public_url, public_ok_at, public_error, tunnel (the free address: on, port, url, previous, changed_at), track_opens, track_clicks, double_opt_in, welcome_on, form, auto_check_replies, timezone, agent_seen_at, onboarded.
- **jobs** (module: jobs): kind, issue, brief, status, request_id, note, result, by, started_at, finished_at, created, updated.
- **live**: by, client, at (no data; readable so screens refresh).

## External Interfaces
- **Human (browser):** the single-user View at the app's origin with hash routes (#/home, #/issues, #/issue, #/template, #/report, #/subscribers, #/growth, #/settings). Files: CSV import (upload or paste) and export (download); image upload.
- **Recipients and visitors (through the web address):** `/nl/u/{token}` (unsubscribe, also RFC 8058 POST), `/nl/s` (signup page and form target), `/nl/c/{token}` (confirm), `/nl/i/{id}/{file}` (images), `/nl/o/{token}.gif` (opens), `/nl/l/{token}/{n}` (clicks), `/nl/w`, `/nl/w/{slug}` (web copies), `/nl/ping` (the address check).
- **Agent (A2App):** the operations in ## Operations Design; the five events in events.json (tasks).
- **Mail:** SMTP (any host; ports 465 TLS or 587 STARTTLS), Resend `POST https://api.resend.com/emails`, Postmark `POST https://api.postmarkapp.com/email` (broadcast stream), Brevo `POST https://api.brevo.com/v3/smtp/email`; CraftBot's Gmail integration (`users.messages.send`, raw MIME) when present.
- **Host services:** `_craftbot_bridge.callLLM` and `llmAvailable` for writing help.

## Out of Scope
- Paid subscriptions, a referral program, ads and recommendations networks.
- Automations beyond the welcome email (no drip sequences or journeys); A/B tests.
- Reading the mailbox from the app (IMAP): replies, async bounces and complaints are handled by the agent's replies job or by hand.
- Bounce and complaint webhooks from email services.
- OAuth sign-in for Gmail or Microsoft (Outlook.com and Hotmail cannot send through this app).
- More than one sending channel at a time; more than one person (accounts, roles).
- A web archive design beyond the email's own look; comments on web copies.

## Quality of Life
- Subjects with personal tags show their fallback in lists ("for you", not `{first_name|you}`).
- The schedule picker defaults to the next full hour and names the time zone.
- The send has a 10-second Undo.
- Template thumbnails are drawings of their blocks.
- Counting opens is labelled an estimate wherever it shows.

## Changes
- 2026-12-14 (scope 4, C-8, F-AGT-5): the Agent App kit update ("approval on the person's page") makes a destructive operation wait for the person's approval only when an agent calls it with a credential the person approved at agent sign-in; the app's `.agent-token` (the host's own tools, acting for the person) runs it at once. The manual, `app.guide` and the operation descriptions tell every agent to ask the person and wait for a clear yes before each destructive call.

PART B — TECHNICAL SPECIFICATION.

## System Overview
PocketBase 0.39 (JS hooks, migrations) with a React 19 / Vite / Tailwind 4 View in `frontend/` built into `pb/pb_public/`, on the `blueprint-pocketbase-kit` toolkit (kit 0.6.0).

Server (`pb/pb_hooks`): `lib_util` (params, errors, the live signal), `lib_guard` + `guard.pb.js` (outside requests reach only /nl/*), `lib_blocks` (normalizing blocks and design), `lib_render` (blocks to email HTML and text), `lib_mime` (MIME for Gmail raw and the agent), `lib_mail` (channels, presets, SMTP/API/CraftBot delivery, error words), `lib_send` (queue, pump, recovery, agent batches, welcome and confirmation emails), `lib_issues`, `lib_subscribers`, `lib_segments`, `lib_templates` + `lib_starters`, `lib_assets`, `lib_events`, `lib_settings` (settings, growth, the address check), `lib_jobs` (the agent's work), `lib_ai` (writing help), `lib_home`, `lib_app`, `lib_guide`, `lib_public` + `public.pb.js` (the /nl pages), `hooks.pb.js` (the minute send clock, hourly reminders). `tools/opdefs.mjs` is the one table of operations; `node tools/gen.mjs` writes `ops.pb.js` (the screens' routes), `a2app_routes.pb.js` (the agent's), `operations.json` and the operation tables in AGENT_APP.md and this file.

Modules → navigation map:

| Module | Where a person meets it | Section |
| --- | --- | --- |
| `home` | Home | Home |
| `issues`, `send`, `blocks`, `templates`, `assets` | Issues, the editor, the report | Issues |
| `subscribers`, `tags`, `segments` | Subscribers | Subscribers |
| `growth` | Growth | Growth |
| `settings`, `channel` | Settings tabs | Settings |
| `jobs` | Editor's agent menu, Home, Settings > Agent | several |
| `delivery` | no screen: the agent's sending | — |
| `app` | no screen: the agent's guide and context | — |

## UI Design
- **Design system:** 1.0's look kept: Inter, a pale sidebar (`--nl-side`) beside a white page, pale panels with hairline borders and small-caps titles, 6–8 px radii, the host's orange accent for the one main action per screen; all colours from the kit's `--agent-app-*` tokens through `--nl-*` in `frontend/src/app/theme.css`. Components in `components/ui.tsx` (buttons, fields, toggles, segmented controls, popovers, dialogs, sheets, panels, notices without side stripes, help bubbles, skeletons, progress bars), charts in `components/charts.tsx`, lucide icons.
- **Layout:** sidebar 232 px (60 px collapsed) beside the page; page headers hold the title and actions only (no subtitles); panels pack into full rows; the editor takes the whole window.
- **Screen — Home:** primary object: how the newsletter is doing · primary action: New issue (sidebar) · loading: skeleton tiles · empty: the setup steps · narrow: one column.
- **Screen — Issues:** primary object: issues by state · primary action: open one · empty: "No drafts" + New issue · narrow: rows show a second line with the figures.
- **Screen — Editor:** primary object: one issue · primary action: Review & send · states: Saving / Saved / Not saved · Retry; agent job chip; conflict notice · narrow: the side panels become sheets.
- **Screen — Report:** primary object: one sent or sending issue · primary action: Copy as new issue (sent) or Pause (sending) · live progress while sending.
- **Screen — Subscribers:** primary object: the list · primary action: Add subscriber · bulk bar on selection · profile in a right sheet · import in a three-step dialog.
- **Screen — Growth:** primary object: the signup page and welcome email · toggles save at once.
- **Screen — Settings:** tabs Sending, Sender, Brand, Web address, Agent · fields save as you type.
- **Formatting:** every number with its noun; dates by the browser's locale; times as "in 3 h", "2 days ago" with the full date on hover; statuses and sources in words.

## Quality Conformance
- **Q1 Completeness & IA:** five sections in the sidebar; the editor and report open from rows and links; every module has a screen except `app` and `delivery` (agent-only).
- **Q2 Design system:** tokens in theme.css bridged from the kit; semantic colours only for state (green working/sent, amber waiting/warning, red problems, blue scheduled, accent for the agent and the main action).
- **Q3 Layout & composition:** one primary action per screen; panels in full rows; Home leads with setup or the live picture.
- **Q4 Interaction:** pointer cursor on everything clickable; in-app confirmations for destructive actions; Escape closes dialogs and sheets; keyboard shortcuts in the editor (undo, redo, formatting).
- **Q5 State & feedback:** skeletons while loading; empty states with one action; toasts for results; save state in the editor; progress for sends.
- **Q6 Motion:** short entry and slide animations, drag motion in the editor, progress sweeps; all off under prefers-reduced-motion.
- **Q7 Content:** plain words, no codes, no subtitles or helper paragraphs; help behind "?" bubbles; every number says what it counts.
- **Q8 Accessibility:** icon buttons have labels; dialogs are role=dialog with aria-modal; status is a word, never colour alone; focus rings on keyboard focus.
- **Q9 Responsiveness:** drawer navigation under 768 px; stacked rows on phones; the editor's panels become sheets on narrow screens.
- **Q10 Performance:** one SQL read for list filters, audiences and segments; sends inserted in batches of 200; Home computed in one call.
- **Q11 Caching & freshness:** the `live` row drives refreshes (debounced, at most once per 800 ms per view); a new build reloads open pages when idle.
- **Q12 Data integrity:** unique emails and tokens; normalized blocks; sends claimed by one UPDATE; a claimed row never re-sent without the person; suppression on every send and import.
- **Q13 API:** `/api/ops/<module>/<verb>` for the screens, `/api/ops/<module>.<verb>` for agents (envelope, guard, approvals); errors `{ status, message, data }` with 400/404/409/422/502/503.
- **Q14 Architecture:** one implementation per rule on the server; the View only calls operations; tools/opdefs.mjs is the single list of operations.
- **Q15 Resilience:** channel errors classified (auth pauses, limits wait, bounces suppress, transient retries up to three times); crash recovery marks unconfirmed sends failed; writing help degrades to hidden buttons.
- **Q16 Security & privacy:** all collections private; outside requests reach only /nl/*; secrets hidden; tokens 32 random characters; public writes rate-limited with a honeypot; destructive agent calls approved by the person; GET never unsubscribes or confirms.
- **Q17 Observability:** `[newsletter] op failed`, `[newsletter] send clock failed` log lines; each issue keeps its error words; the channel keeps its last error.
- **Q18 Version control:** the app folder and its catalogue entry are committed; runtime data, credentials, the PocketBase binary and the built View are git-ignored.

### Conventions and overrides
- Opens are counted only with a web address and labelled an estimate (Q5 numbers stay honest).
- The demo seed (`tools/dev/seed_demo.mjs`) writes the copy's database directly to backdate history: scratch copies only.

## Process Flows

Issue lifecycle:

```mermaid
stateDiagram-v2
  [*] --> draft: issues.create (blank, template, copy)
  draft --> scheduled: send.schedule (a time a minute away or more)
  scheduled --> draft: send.unschedule, or the clock finds a blocking problem
  draft --> scheduled: send.now (screens: starts in 10 s, undo = unschedule)
  scheduled --> sending: the clock or the screen's pump at its time; send.now from the agent (approved)
  sending --> paused: send.pause, or a refused password
  paused --> sending: send.resume
  sending --> stopped: send.stop (the rest skipped)
  paused --> stopped: send.stop
  sending --> sent: nothing left to send
  sent --> sending: send.retry-failed (approved)
  sent --> [*]
```

A send row: queued → sending (claimed) → sent | failed | bounced | skipped; a row claimed and not answered for 10 minutes (two hours for the agent) becomes failed "not confirmed".

## Operations Design
<!-- gen:operations -->
| Operation | Module | Entity | appliesWhen | Params | Flags |
| --- | --- | --- | --- | --- | --- |
| app.guide | app | — | — | — | readOnly |
| app.help | app | — | — | op: string | readOnly |
| app.status | app | — | — | — | readOnly |
| app.context | app | — | — | — | readOnly |
| home.get | home | — | — | — | readOnly |
| subscribers.list | subscribers | — | — | status: enum, tag: string, segment: string, search: string, source: string, sort: enum, limit: number, offset: number | readOnly |
| subscribers.get | subscribers | — | — | subscriber: string! | readOnly |
| subscribers.add | subscribers | — | — | email: string!, first_name: string, last_name: string, name: string, tags: string, fields: json, notes: string, consent: string, source: string | — |
| subscribers.update | subscribers | — | — | subscriber: string!, new_email: string, first_name: string, last_name: string, tags: string, fields: json, notes: string, status: enum, consent: string, reason: string | — |
| subscribers.unsubscribe | subscribers | — | — | subscriber: string, email: string, token: string, reason: string | — |
| subscribers.mark-bounced | subscribers | — | — | subscriber: string, email: string, token: string, reason: string | — |
| subscribers.mark-complained | subscribers | — | — | subscriber: string, email: string, token: string, reason: string | — |
| subscribers.bulk | subscribers | — | — | action: enum!, tags: string, ids: string, status: enum, tag: string, segment: string, search: string, source: string, everyone: boolean, reason: string | — |
| subscribers.delete | subscribers | — | — | ids: string, status: enum, tag: string, segment: string, search: string, source: string, everyone: boolean | destructive |
| subscribers.import-preview | subscribers | — | — | csv: string!, mapping: json, has_header: boolean | readOnly |
| subscribers.import | subscribers | — | — | csv: string!, consent: boolean!, mapping: json, has_header: boolean, tags: string, update_existing: boolean, file_name: string | — |
| subscribers.export | subscribers | — | — | ids: string, status: enum, tag: string, segment: string, search: string, source: string, everyone: boolean | readOnly |
| tags.list | tags | — | — | — | readOnly |
| tags.rename | tags | — | — | tag: string!, to: string! | — |
| tags.remove | tags | — | — | tag: string! | — |
| segments.list | segments | — | — | — | readOnly |
| segments.save | segments | — | — | segment: string, name: string, match: enum, rules: json | — |
| segments.delete | segments | — | — | segment: string! | destructive |
| segments.preview | segments | — | — | rules: json!, match: enum | readOnly |
| issues.list | issues | — | — | status: enum, search: string, kind: enum, limit: number, offset: number | readOnly |
| issues.get | issues | — | — | issue: string! | readOnly |
| issues.create | issues | — | — | template: string, from_issue: string, subject: string, preheader: string, blocks: json, design: json, audience: json | — |
| issues.update | issues | — | — | issue: string!, subject: string, preheader: string, blocks: json, design: json, audience: json, tags: string, segment: string, from_name: string, from_email: string, reply_to: string, web: boolean, notes: string | — |
| blocks.edit | blocks | — | — | issue: string, template: string, action: enum!, index: number, block: string, to: number, data: json | — |
| issues.duplicate | issues | — | — | issue: string!, subject: string | — |
| issues.delete | issues | — | — | issue: string! | destructive |
| issues.preview | issues | — | — | issue: string!, format: enum, subscriber: string, to: string | readOnly |
| issues.checks | issues | — | — | issue: string! | readOnly |
| send.now | send | — | — | issue: string! | destructive |
| send.test | send | — | — | issue: string!, to: string, subscriber: string | — |
| send.schedule | send | — | — | issue: string!, at: datetime! | — |
| send.unschedule | send | — | — | issue: string! | — |
| send.pause | send | — | — | issue: string! | — |
| send.resume | send | — | — | issue: string! | — |
| send.stop | send | — | — | issue: string! | — |
| send.retry-failed | send | — | — | issue: string! | destructive |
| issues.report | issues | — | — | issue: string! | readOnly |
| issues.recipients | issues | — | — | issue: string!, filter: enum, search: string, link: string, limit: number, offset: number | readOnly |
| templates.list | templates | — | — | — | readOnly |
| templates.get | templates | — | — | template: string! | readOnly |
| templates.preview | templates | — | — | template: string! | readOnly |
| templates.create | templates | — | — | name: string, from_issue: string, about: string, subject: string, preheader: string, blocks: json, design: json | — |
| templates.update | templates | — | — | template: string!, name: string, about: string, subject: string, preheader: string, blocks: json, design: json | — |
| templates.duplicate | templates | — | — | template: string!, name: string | — |
| templates.delete | templates | — | — | template: string! | destructive |
| templates.restore | templates | — | — | — | — |
| assets.list | assets | — | — | limit: number, offset: number | readOnly |
| assets.upload | assets | — | — | path: string, url: string, alt: string, name: string | — |
| assets.update | assets | — | — | asset: string!, alt: string, name: string | — |
| assets.delete | assets | — | — | asset: string! | destructive |
| channel.get | channel | — | — | — | readOnly |
| channel.presets | channel | — | — | — | readOnly |
| channel.setup | channel | — | — | test: boolean, preset: string!, username: string, password: string, api_key: string, from_email: string, host: string, port: number, security: enum, daily_limit: number, per_minute: number | — |
| channel.test | channel | — | — | to: string | — |
| channel.disconnect | channel | — | — | — | destructive |
| delivery.next | delivery | — | — | limit: number, issue: string, raw: boolean | — |
| delivery.report | delivery | — | — | results: json! | — |
| settings.get | settings | — | — | — | readOnly |
| settings.update | settings | — | — | sender_name: string, sender_email: string, reply_to: string, newsletter_name: string, about: string, org_name: string, org_address: string, footer_note: string, brand: json, track_opens: boolean, track_clicks: boolean, double_opt_in: boolean, welcome_on: boolean, form: json, auto_check_replies: boolean, timezone: string, public_url: string, address_change_seen: boolean | — |
| settings.check-public | settings | — | — | — | — |
| settings.tunnel-start | settings | — | — | — | destructive |
| settings.tunnel-stop | settings | — | — | — | destructive |
| growth.get | growth | — | — | — | readOnly |
| growth.welcome | growth | — | — | — | — |
| jobs.list | jobs | — | — | status: enum, limit: number | readOnly |
| jobs.get | jobs | — | — | job: string, request: string | readOnly |
| jobs.start | jobs | — | — | job: string, request: string | — |
| jobs.done | jobs | — | — | job: string, request: string, note: string, result: json | — |
| jobs.fail | jobs | — | — | job: string, request: string, note: string! | — |
<!-- /gen:operations -->
