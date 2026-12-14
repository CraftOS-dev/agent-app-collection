# Tasks: Newsletter Tool

Every task cites what it implements (reference/requirements.md).

## Build
- [x] T-1 (F-AGT-1, Q14): the operations table `tools/opdefs.mjs` and `tools/gen.mjs` writing the screens' routes, the agent's routes, operations.json and the doc tables.
- [x] T-2 (Q16, C-10): every collection private; `lib_guard` refusing outside requests except /nl/*; the `live` row.
- [x] T-3 (C-3, F-EDT-2): `lib_blocks` normalizing the eleven block types, inline markup and design.
- [x] T-4 (F-SND-1, C-9): `lib_render` (table email, bulletproof buttons, preview text, personal tags with fallbacks, footer with address and unsubscribe, text part) and `lib_mime`.
- [x] T-5 (F-SET-1, F-SET-2, C-6): `lib_mail`: presets, channel setup and test, SMTP through PocketBase's mailer with settings set in memory, Resend/Postmark/Brevo APIs, CraftBot Gmail, error classification.
- [x] T-6 (F-SND-1..5, C-7, Q12, Q15): `lib_send`: queue in batches, claim by UPDATE, pump with pace and rolling daily limit, waits, pauses, bounces, crash recovery, the minute clock, scheduled starts.
- [x] T-7 (F-AGT-4): the agent channel (`delivery.next` with raw MIME, `delivery.report`).
- [x] T-8 (F-SUB-1..7, C-1, C-2): `lib_subscribers` and `lib_segments`: list, profile, add/update with suppression, bulk, delete, CSV import (mapping, preview, consent), export, tags, audiences.
- [x] T-9 (F-ISS-3..5, F-EDT-1, F-EDT-6..8, F-SND-4, F-SND-6): `lib_issues` and `lib_templates` with the seven starters.
- [x] T-10 (F-EDT-3, C-4): `lib_assets`: uploads (screens, local path, URL), sizes from the file, hosted or inline in email.
- [x] T-11 (F-PUB-1..4, F-GRW-1..3): `lib_public`: unsubscribe (one-click and page), signup, confirm, opens, clicks, web copies; welcome and confirmation emails; hourly reminders.
- [x] T-12 (F-AGT-3, F-EDT-10, F-SET-6): `lib_jobs` and events.json (five triggers).
- [x] T-13 (F-EDT-9): `lib_ai` (subject ideas, rewrite, draft) through the host's model.
- [x] T-14 (F-HOM-1..5): `lib_home` and the Home screen.
- [x] T-15 (C-5, goal 5): migration `1765584000_newsletter_v2.js` upgrading 1.0 in place.
- [x] T-16 (F-FRM-1..5): the frame: sidebar, routes, live refresh, theme.
- [x] T-17 (F-ISS-1..5): the Issues screen (tabs, calendar, templates).
- [x] T-18 (F-EDT-1..11): the editor.
- [x] T-19 (F-SND-4, F-SND-6): the report.
- [x] T-20 (F-SUB-1..7): the Subscribers screen, profile, import, segments.
- [x] T-21 (F-GRW-1..4): the Growth screen.
- [x] T-22 (F-SET-1..6): the Settings screen.
- [x] T-23 (F-AGT-2): `app.guide`, `app.context`, AGENT_APP.md.

## Verification
- [x] Backend end to end against a local SMTP catcher: setup, test, import, images, checks, test email, a send with a bounce, unsubscribe by token, public pages, the guard, agent approval (67 checks).
- [x] Engine: daily limit, pace, pause/resume/stop, refused password, Resend/Postmark/Brevo request shapes and inline images, the agent channel through job rows, scheduled send by the minute clock, a job that waits out the trigger cooldown (41 checks); public mode: double opt-in, welcome email, one-click headers, opens and clicks (19 checks).
- [x] Retry failed emails from the report, in a browser: both re-sent, counts back to all delivered.
- [x] Scale: 10,000 subscribers (import 2.6 s, list and Home under 0.4 s, export 2 s); six pumps at once send each email once.
- [x] 1.0 upgrade on a 1.0 database (an embedded image, a recorded send, a scheduled campaign, a template, the example seed).
- [x] Every screen driven in a browser, light/dark/phone, by the builders and a fresh UX reviewer (round 1: 5 blocking, 12 confusing, 20 polish findings); fixes applied and re-driven in a browser (sending setup tried before saving, agent sending honest, placeholders block, time zone, link filter, sorting, calendar drag, tag chips).
- [x] Sending setup and checks: wrong password keeps the working setup, agent channel verified only by its test, template placeholders block, own brackets warn (17 checks).
- [x] Demo data consistent by construction: every issue reaches exactly who was subscribed then; counters recounted from sends and events (52 checks, scratch tools).
- [x] A second fresh UX review: 10 of the 18 earlier findings fully fixed, 7 partly and 1 on desktop only; the rest and its new findings (a dropped draft now asks before scheduling, Undo on calendar moves, honest agent state, subject tags as chips, live report without count-up) fixed and re-driven in a browser (15 checks).
- [x] Agent manual: intro, Modules and Conventions in the first 12,000 characters (framework describe budget, 17 levels).
- [x] A CLI-only agent trial doing the five jobs (draft, review, delivery incl. a test, replies, import) through `a2app` only.
- [x] Agent App Framework gate (`agent-app validate`) passes, describe budget included (16 levels).

## The one-click web address (2026-12-14)
- [x] T-24 (F-SET-5, C-4): `pb/tunnel.mjs` (download, check, run, restart, stop rules), `lib_tunnel.js` (want/heartbeat/state files, adopt and check the address, the clock), `settings.tunnel-start` / `tunnel-stop` (the person approves an agent's call), the Web address panel, Growth notes, temporary-address rules for emails.
- [x] Supervisor with a stand-in cloudflared: on/off, the app going quiet, a crash and a new address, Cloudflare busy (429), an orphan left by a killed supervisor, the data folder removed (15 checks).
- [x] End to end with the real cloudflared: download progress, the address adopted and checked, only `/nl/*` through it, a sent email on a temporary address (inline image, direct links, no web copy, unsubscribe with a mailto fallback), the same address after a framework-style app restart, a new address after cloudflared dies (noted), agent approval, an own address replacing it, stop (36 checks).
- [x] In a browser: off, downloading, on, Growth, a changed address, phone and dark, Turn off, an own address, a tunnel that cannot start (20 checks).
- [x] Regressions after it: backend 67, engine 41 + 19, setup 17, retry 8, browser 10 + 15.
