# Newsletter Tool

> Per-project plan, context and index. Keep it current with every change.

## Plan

One person's email newsletter, on their own computer, with their AI agent:
a subscriber list (tags, custom fields, saved segments, statuses, consent),
issues written in blocks (a WYSIWYG editor with templates and a brand),
**real sending** (Gmail with an app password, any SMTP mailbox or email
service, Resend/Postmark/Brevo by API key, or the agent's own email tool),
reports (delivered, bounced, unsubscribed; opens and clicks when the public
address is set), and growth (a signup page and form, double opt-in, a welcome
email). The screens: Home, Issues (drafts, scheduled, sending, sent, a
calendar, templates), the editor, an issue's report, Subscribers, Growth and
Settings (Sending, Sender, Brand, Web address, Agent).

The agent works on the same things through the `a2app` CLI: every screen
action is an operation, and the screens and the agent call the same routes,
so every rule lives once on the server (`pb/pb_hooks/lib_*.js`). The app
also asks the agent for work (drafting, reviewing, sending with the agent's
own email, checking replies, importing a list): see "Work the app asks for".

**Start every session with `a2app <app> app app.guide`** (the short manual:
statuses, the block format, personal tags, sending, the rules), then
`home home.get` (what needs doing) and `jobs jobs.list` (work the person asked
you for).

2.0 (2026-12-13) replaced 1.0, whose Send only recorded a list and emailed
nobody. The plan and the research behind it: `reports/Newsletter platform UI UX survey.md`
in the marketplace repository; the binding spec: `reference/requirements.md`.

## Modules

<!-- gen:count -->
74 operations in 15 modules
<!-- /gen:count -->. `a2app <app>` lists the modules; `a2app <app> <module>` a module's operations; `<module> <op> --help` the parameters.

| Module | What it covers |
| --- | --- |
| `app` | the guide, status, what the person has open |
| `home` | the Home picture: setup steps, figures, growth, what is next |
| `subscribers` | the list, a person's profile, add, update, unsubscribe, bounces, complaints, bulk actions, delete, CSV import (preview first) and export |
| `tags` | tags with counts, rename, remove |
| `segments` | saved rule sets over subscribers, with live counts |
| `issues` | drafts to reports: create, update, duplicate, delete, preview, checks, report, recipients |
| `send` | what emails people: test, send now, schedule, unschedule, pause, resume, stop, retry failed |
| `blocks` | change one block of an issue or template |
| `templates` | the starting points (seven starters ship) |
| `assets` | uploaded images |
| `channel` | how the app sends: presets, setup, test, disconnect |
| `delivery` | the agent channel: take finished emails, report results |
| `settings` | sender, footer, brand, web address, counting, double opt-in, signup form, welcome email |
| `growth` | the signup page, embed code, the welcome email |
| `jobs` | work the person asked the agent for |

## Conventions

### Sending and email
- Send = one email per person, rendered for them (personal tags filled),
  through the channel set in Settings > Sending (`channel.get`). The engine
  queues a `sends` row per recipient, sends at the channel's pace within its
  rolling 24-hour limit (`daily_limit`), and records sent, failed (the
  server's words) or bounced (refused at send time: that address is marked
  bounced and never emailed again). A refused password pauses the send and
  says so; a rate limit waits 15 minutes; a full day waits for the next free
  slot. `send.pause`, `send.resume`, `send.stop`, and
  `send.retry-failed` (never re-sends to bounced addresses).
- Only subscribed people get issues. Pending (not confirmed), unsubscribed,
  bounced and complained people never do; nothing but the person (on their
  screen, with a consent note) subscribes someone again who left.
- Every email carries an unsubscribe link and `List-Unsubscribe`: with a
  checked web address, one-click (RFC 8058) to `/nl/u/<token>`; without
  one, a `mailto:` reply to the reply-to (or sender) address with the subject
  "Unsubscribe <token>", which you process in a replies job.
- Images: upload with `assets.upload --path` or `--url` and use the id in an
  image block (`asset`). In email they are hosted on the person's own checked
  web address, else attached inline (`cid:`). Never data: URLs.
- Personal tags: `{first_name}`, `{first_name|there}` (a fallback after the
  bar), `{last_name}`, `{name}`, `{email}`, `{newsletter}`, any custom field
  (`{company}`). They work in the subject and preview text too.
- A mailbox (Gmail, iCloud, Yahoo…) always sends as its own address; an email
  service sends from any address on its verified domain (`issues.update --from_email`).
- The issue's design overrides the brand (`settings.update --brand`); an
  empty value goes back to the brand.

### Approval and safety
- Destructive operations: `send.now`, `send.retry-failed`,
  `issues.delete`, `subscribers.delete`, `segments.delete`,
  `templates.delete`, `assets.delete`, `channel.disconnect`,
  `settings.tunnel-start`, `settings.tunnel-stop`. Ask the person and wait
  for a clear yes before each one. Called with the app's `.agent-token`
  they run at once; with an agent credential the person approved at sign-in
  they answer `approval_required` with a link, the person approves on the
  account page, and you run the same call again. Drafting, editing,
  scheduling (the person sees it and can unschedule), tagging and importing
  (with consent) are not destructive.
- `subscribers.import` needs `--consent true`: only when the person
  confirmed everyone agreed to get the newsletter.
- Never put a password or API key in a note; `channel.setup` takes it and
  nothing ever shows it again.

### Writing help on the screens
- Subject ideas, rewriting a selection and "Draft with AI" use the language
  model of whichever agent runs the app (CraftBot, or any harness through the
  framework's bridge). With none connected the screens hide those buttons.

### Web address (optional)
- The free one: `settings.tunnel-start` downloads Cloudflare's cloudflared
  once (a pinned, checked release) and runs a quick tunnel to the app. Follow
  `settings.get` `tunnel.phase` (downloading, starting, checking, retrying)
  until `on` or `failed` (`tunnel.error`). Its https://…trycloudflare.com
  address is temporary: it changes when the computer restarts
  (`tunnel.changed_at`; the signup link must then be shared again). With it,
  images stay inside the emails and links are not counted, so nothing in a
  sent email depends on the address lasting. `settings.tunnel-stop` ends it.
- Their own: an https address that reaches the app's port with the Host
  header rewritten to 127.0.0.1, saved with `settings.update --public_url`
  (this stops the free one) and checked with `settings.check-public`.
- A working address turns on one-click unsubscribe, the signup page and form
  (`/nl/s`), double opt-in, web copies (`/nl/w`, own address) and, when
  switched on, open counting (an estimate: Apple Mail and some apps open
  every email) and click counting (own address). Through it only the `/nl/*` pages answer;
  the screens, operations and records refuse requests from outside this computer.

### Limits
- Lists answer 100 rows by default (`--limit` up to 1,000) with the total.
- `send.test` sends to at most 5 addresses. `delivery.next` gives at most 50 emails.
- Image uploads: PNG, JPEG, GIF or WebP, 15 MB at most (the screens shrink them to 1,200 px).
- CSV imports: 20 MB of text per call.
- The toolkit rate-limits `/api/ops/` to 300 calls a minute, shared with the screens.

### Gotchas
- Hooks do not hot-reload: restart the app after changing `pb/pb_hooks`.
- The screens refresh on every write (the `live` row); the editor keeps the
  person's unsaved typing and offers to load your version when you change an
  issue they are editing. Tell them what you changed.
- `issues.update` on a sent issue is refused (409): duplicate it.
- Sends started by the screens begin after 10 seconds (the Undo window);
  yours start at once.
- `tools/gen.mjs` writes `ops.pb.js`, `a2app_routes.pb.js`, `operations.json`
  and the operation tables in this file and the spec from `tools/opdefs.mjs`:
  change an operation there, then run `node tools/gen.mjs`.
- `tools/dev/seed_demo.mjs` fills a SCRATCH copy with a demo newsletter (it
  rewrites history in the copy's database: never point it at a real install).

### Ownership map
- **System-owned (hash-locked, from the `blueprint-pocketbase-kit` toolkit — never edit):** `manifest.json`, `pb-serve.mjs`, `pb-fetch.mjs`, `pb-check.mjs`, `pb-build.mjs`, `pb/pb_hooks/_a2app.pb.js`, `_a2app_impl.js`, `_a2app_rules.js`, `_a2app_agents.pb.js`, `_a2app_agents.js`, `a2app_account.html`, `_compat_lib.js`, `_compat_rules.js`, `_compat_system.js`, `_system.pb.js`, `_triggers.pb.js`, `_triggers_lib.js`, `_craftbot_bridge.js`, and `frontend/src/kit/**`, `frontend/src/main.tsx`, `frontend/src/config.gen.ts`, `frontend/src/app.css`, `frontend/vite.config.ts`.
- **Agent-owned:** `operations.json`, `events.json`, `AGENT_APP.md`, `reference/`, `tools/`, every other file under `pb/pb_hooks/` and `pb/pb_migrations/`, and `frontend/src/app/**`.

## Entities

None as raw records: every collection is private and reached through the
operations (`a2app <app> data` lists nothing). The data (all PocketBase,
see `reference/requirements.md` § Data Requirements): `subscribers`,
`issues`, `sends` (one row per recipient of an issue), `templates`,
`assets` (images), `events` (subscriber timelines and issue activity),
`segments`, `channel` (the sending channel; its password is hidden),
`settings` (one row), `jobs` (the agent's work) and `live` (a no-data row
the screens listen to).

## Operations

<!-- gen:operations -->
### app

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `app.guide` | Start here: how the app works, the block format, personal tags, sending and the rules for agents. | — | read-only |
| `app.help` | An operation’s parameters (--op channel.setup), or every operation in one line. | `op` | read-only |
| `app.status` | Counts, the sending channel and its last error, whether AI writing help and the web address work. | — | read-only |
| `app.context` | What the person has open right now (screen, issue, subscriber). | — | read-only |

### home

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `home.get` | Home: setup steps left, subscribers, growth, the last issue against your average, drafts, scheduled and sending issues, recent subscribers, open jobs. | — | read-only |

### subscribers

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `subscribers.list` | Subscribers by filter, with counts by status, tags and custom fields. | `status` (all|active|pending|subscribed|unsubscribed|bounced|complained), `tag`, `segment`, `search`, `source`, `sort` (newest|oldest|email|name|active), `limit` (number), `offset` (number) | read-only |
| `subscribers.get` | One subscriber: details, consent, timeline, issues sent. | `subscriber`! | read-only |
| `subscribers.add` | Add someone (or update them by email). People who left stay out. | `email`!, `first_name`, `last_name`, `name`, `tags`, `fields` (json), `notes`, `consent`, `source` | — |
| `subscribers.update` | Change details, tags, fields, notes, or subscribe/unsubscribe. | `subscriber`!, `new_email`, `first_name`, `last_name`, `tags`, `fields` (json), `notes`, `status` (subscribed|unsubscribed), `consent`, `reason` | — |
| `subscribers.unsubscribe` | Unsubscribe by token (from a reply subject), email or id. | `subscriber`, `email`, `token`, `reason` | — |
| `subscribers.mark-bounced` | Their email bounced: no more emails. | `subscriber`, `email`, `token`, `reason` | — |
| `subscribers.mark-complained` | They marked an email as spam: no more emails. | `subscriber`, `email`, `token`, `reason` | — |
| `subscribers.bulk` | Tag, untag or unsubscribe many, by ids or a filter. | `action`! (tag|untag|unsubscribe), `tags`, `ids`, `status` (all|active|pending|subscribed|unsubscribed|bounced|complained), `tag`, `segment`, `search`, `source`, `everyone` (boolean), `reason` | — |
| `subscribers.delete` | Delete people and their history for good. | `ids`, `status` (all|active|pending|subscribed|unsubscribed|bounced|complained), `tag`, `segment`, `search`, `source`, `everyone` (boolean) | destructive (ask the person first) |
| `subscribers.import-preview` | What a CSV import would do: mapping and counts. | `csv`!, `mapping` (json), `has_header` (boolean) | read-only |
| `subscribers.import` | Import a CSV (consent=true required). | `csv`!, `consent`! (boolean), `mapping` (json), `has_header` (boolean), `tags`, `update_existing` (boolean), `file_name` | — |
| `subscribers.export` | The list (or a filter) as CSV text. | `ids`, `status` (all|active|pending|subscribed|unsubscribed|bounced|complained), `tag`, `segment`, `search`, `source`, `everyone` (boolean) | read-only |

### tags

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `tags.list` | Every tag with how many people have it. | — | read-only |
| `tags.rename` | Rename a tag on everyone who has it (merges into an existing tag of that name). | `tag`!, `to`! | — |
| `tags.remove` | Take a tag off everyone (the people stay). | `tag`! | — |

### segments

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `segments.list` | Saved segments with how many people are in each, and the rule fields. | — | read-only |
| `segments.save` | Create or change a segment: rules like [{"field":"tag","op":"has","value":"vip"},{"field":"opened","op":"within_days","value":"30"}]. | `segment`, `name`, `match` (all|any), `rules` (json) | — |
| `segments.delete` | Delete a segment (draft issues aimed at it go back to everyone). | `segment`! | destructive (ask the person first) |
| `segments.preview` | How many people rules would match, with a few of them. | `rules`! (json), `match` (all|any) | read-only |

### issues

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `issues.list` | Issues (drafts, scheduled, sending, sent) with their numbers. | `status` (all|drafts|scheduled|sending|sent), `search`, `kind` (issue|welcome), `limit` (number), `offset` (number) | read-only |
| `issues.get` | One issue in full: blocks, design, audience (and how many it reaches), numbers, your jobs on it. | `issue`! | read-only |
| `issues.create` | A new draft: blank, from a template, or a copy of an issue. Any issues.update field can be given too. | `template`, `from_issue`, `subject`, `preheader`, `blocks` (json), `design` (json), `audience` (json) | — |
| `issues.update` | Change a draft or scheduled issue: subject, preview text, blocks (all of them), design (merged), audience, sender, web copy. | `issue`!, `subject`, `preheader`, `blocks` (json), `design` (json), `audience` (json), `tags`, `segment`, `from_name`, `from_email`, `reply_to`, `web` (boolean), `notes` | — |
| `issues.duplicate` | A new draft copied from an issue (any status). | `issue`!, `subject` | — |
| `issues.delete` | Delete an issue and its send history. | `issue`! | destructive (ask the person first) |
| `issues.preview` | The email as a person gets it: html, text, or the whole message (headers, inline images) for sending yourself. | `issue`!, `format` (html|text|both|message), `subscriber`, `to` | read-only |
| `issues.checks` | What stands between the issue and the inbox: blocking problems and warnings (placeholders, empty links, missing alt text, size, limits). | `issue`! | read-only |
| `issues.report` | How an issue did: sent, failed, bounced, unsubscribed, opens and clicks (when counted), clicks per link, against your average. | `issue`! | read-only |
| `issues.recipients` | Who an issue went to and what happened to each. | `issue`!, `filter` (all|sent|failed|bounced|queued|opened|clicked|unsubscribed|skipped), `search`, `link`, `limit` (number), `offset` (number) | read-only |

### blocks

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `blocks.edit` | Change one block of an issue or template: add, update (merge fields), move or remove, by --index (from 0) or --block id. | `issue`, `template`, `action`! (add|update|move|remove), `index` (number), `block`, `to` (number), `data` (json) | — |

### send

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `send.now` | Send to the audience now. Ask the person first. | `issue`! | destructive (ask the person first) |
| `send.test` | Send a test to the person (or the addresses given) with [Test] before the subject. | `issue`!, `to`, `subscriber` | — |
| `send.schedule` | Send at a time (the person can unschedule). Refused while issues.checks has blocking problems. | `issue`!, `at`! (datetime) | — |
| `send.unschedule` | Back to draft. | `issue`! | — |
| `send.pause` | Pause a send. | `issue`! | — |
| `send.resume` | Resume a paused send. | `issue`! | — |
| `send.stop` | Stop a send: emails not sent yet are skipped. | `issue`! | — |
| `send.retry-failed` | Send again to the recipients whose email failed (never to bounced addresses). | `issue`! | destructive (ask the person first) |

### templates

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `templates.list` | Templates, most used first, with an outline of each. | — | read-only |
| `templates.get` | One template in full. | `template`! | read-only |
| `templates.preview` | A template as an email (html). | `template`! | read-only |
| `templates.create` | A new template: blank, or saved from an issue. | `name`, `from_issue`, `about`, `subject`, `preheader`, `blocks` (json), `design` (json) | — |
| `templates.update` | Change a template. | `template`!, `name`, `about`, `subject`, `preheader`, `blocks` (json), `design` (json) | — |
| `templates.duplicate` | Copy a template. | `template`!, `name` | — |
| `templates.delete` | Delete a template (issues made from it keep their content). | `template`! | destructive (ask the person first) |
| `templates.restore` | Bring back starter templates that were deleted. | — | — |

### assets

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `assets.list` | Uploaded images, newest first. | `limit` (number), `offset` (number) | read-only |
| `assets.upload` | Upload an image (PNG, JPEG, GIF, WebP) from a local file or a URL; use its id in image blocks. | `path`, `url`, `alt`, `name` | — |
| `assets.update` | Change an image’s alt text (what it shows) or its name. | `asset`!, `alt`, `name` | — |
| `assets.delete` | Delete an image (refused while a draft, template or the brand uses it). | `asset`! | destructive (ask the person first) |

### channel

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `channel.get` | The sending channel (no secrets): which, its sender address, daily limit, emails in the last 24 hours, last error. | — | read-only |
| `channel.presets` | The ways to send: mailboxes, email services, custom SMTP, and you (agent), with what each needs and where the person gets it. | — | read-only |
| `channel.setup` | Set up sending. Gmail: --preset gmail --username you@gmail.com --password "<app password>" --test true (saves only if the test arrives). | `test` (boolean), `preset`!, `username`, `password`, `api_key`, `from_email`, `host`, `port` (number), `security` (ssl|starttls), `daily_limit` (number), `per_minute` (number) | — |
| `channel.test` | Send a short test email through the channel; sending an issue needs one that worked. With the agent channel you are asked (a test_send job). | `to` | — |
| `channel.disconnect` | Remove the sending channel and its password. | — | destructive (ask the person first) |

### delivery

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `delivery.next` | Channel "agent": take the next batch of finished emails to send with your email tool (raw = the whole message, base64url, for Gmail’s API). | `limit` (number), `issue`, `raw` (boolean) | — |
| `delivery.report` | Say what happened to every email you took: [{"send":"<id>","ok":true}] or {"ok":false,"error":"...","bounced":true}. | `results`! (json) | — |

### settings

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `settings.get` | Sender, footer, brand, web address (tunnel: the free one and how it is going), open/click counting, double opt-in, signup form, welcome email. | — | read-only |
| `settings.update` | Change settings (only what is given). | `sender_name`, `sender_email`, `reply_to`, `newsletter_name`, `about`, `org_name`, `org_address`, `footer_note`, `brand` (json), `track_opens` (boolean), `track_clicks` (boolean), `double_opt_in` (boolean), `welcome_on` (boolean), `form` (json), `auto_check_replies` (boolean), `timezone`, `public_url`, `address_change_seen` (boolean) | — |
| `settings.check-public` | Check that the web address reaches this app. | — | — |
| `settings.tunnel-start` | Get a free web address: a Cloudflare quick tunnel to this app’s public pages (downloads cloudflared once, checked). It changes when this computer restarts. Follow it in settings.get tunnel. Ask the person first. | — | destructive (ask the person first) |
| `settings.tunnel-stop` | Turn the free web address off. The signup page and the links in emails already sent stop working. Ask the person first. | — | destructive (ask the person first) |

### growth

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `growth.get` | Signup page and embed code, double opt-in, the welcome email, people waiting to confirm, where subscribers came from. | — | read-only |
| `growth.welcome` | The welcome email issue (made from the starter on first use); edit it with issues.update. | — | — |

### jobs

| Operation | What it does | Params | Flags |
| --- | --- | --- | --- |
| `jobs.list` | Work the person asked you for (open by default). | `status` (open|all|done), `limit` (number) | read-only |
| `jobs.get` | One job: what to do, the brief, the issue. | `job`, `request` | read-only |
| `jobs.start` | Open a job (the person sees you working on it). | `job`, `request` | — |
| `jobs.done` | Close a job with a note for the person. | `job`, `request`, `note`, `result` (json) | — |
| `jobs.fail` | Close a job you could not do, saying why. | `job`, `request`, `note`! | — |

Screen-only routes (not declared to agents): `app.ui`, `send.pump`, `jobs.ask`, `jobs.retry`, `jobs.cancel`, `ai.status`, `ai.subjects`, `ai.rewrite`, `ai.draft`.
<!-- /gen:operations -->

### Work the app asks for

Each kind of work is one trigger (`events.json`) carrying `request`: the
job. It reaches you as a task: claim it with `a2app <app> tasks next` (a
claim lasts about a minute, so send `a2app <app> tasks progress <task id> --step "..."`
while you work). Open the job with `jobs.start --request <payload.request>`
(or `--job`), read it with `jobs.get`, do it with the ordinary operations,
close it with `jobs.done --note "..."` (what you did, what the person should
look at) or `jobs.fail --note "why"`, then finish the task with
`a2app <app> tasks complete <task id> --summary "..."`. The person sees the
job's state where they asked for it. A job is never asked twice while one is
open; one nobody opened in a day shows them Retry. Requests of one kind are
spaced at least 10 seconds apart; one that had to wait is sent within a minute. `app.help --op <name>`
lists any operation's parameters.

- `issue_draft_requested` (job kind `draft`): write the issue from the
  brief. `issues.get --issue <job.issue>` first; keep what the person wrote
  unless the brief says otherwise; `issues.update` with subject, preheader
  and blocks. Write in their voice; never invent facts, numbers or links:
  leave `[placeholders]` (issues.checks lists each one; a template's own
  placeholder left untouched stops the send until it is replaced). Never send.
- `issue_review_requested` (`review`): `issues.get`, `issues.checks`,
  `issues.preview`. Fix plain mistakes yourself (spelling, broken links,
  placeholders you can fill from the issue itself) with `issues.update` or
  `blocks.edit`; everything else (subject ideas, unclear parts, facts to
  check) goes in the note. Never send.
- `delivery_requested` (`delivery`, or `test_send`): sending is set to
  you. For `test_send` with no issue (the person set up sending through you):
  `result.message` is the finished test email (`raw` is the whole message as
  base64url): send it to `result.to` exactly as given. For `test_send` with an
  issue: `issues.preview --issue <job.issue> --format message --to <address>`
  for each address in the job's `result.to`, and send it with "[Test] "
  before the subject. Sending through you counts as working only after a test
  you finished (`jobs.done`) or emails you reported delivered. For `delivery`: loop `delivery.next` (a batch of
  finished emails; `raw` is the whole message as base64url, which Gmail's
  API `users.messages.send` takes as it is), send each exactly as given, one
  email per person, then `delivery.report --results '[{"send":"<id>","ok":true}]'`
  with every email you took (`"ok":false,"error":"...","bounced":true` for a
  bounce). Repeat until delivery.next says nothing is left. Emails you take
  and never report become "failed, not confirmed" after two hours.
- `replies_check_requested` (`replies`): read the inbox of the sending
  address since the last check. Unsubscribe replies have the subject
  "Unsubscribe <token>": `subscribers.unsubscribe --token <token>`; other
  "please stop" replies: `--email`. Bounce messages (mailer-daemon, "Undelivered
  Mail Returned"): `subscribers.mark-bounced --email --reason` (the
  `X-Newsletter-Ref` header in the returned message is the send's token).
  Spam complaint reports: `subscribers.mark-complained`. Note the counts and
  replies worth the person's reading. Change nothing else.
- `list_import_requested` (`import`): get the list from where the brief
  says (a file, a sheet, another platform's export), check it with
  `subscribers.import-preview --csv @file.csv`, then `subscribers.import --consent true`
  only when the person confirmed these people agreed to get the newsletter
  (ask them if the brief does not say). Note what was added, updated and
  left out.

## Checklist

Build and verification tasks live in `reference/tasks.md`; the binding spec is `reference/requirements.md`.

- [x] Real sending: SMTP presets (Gmail, Workspace, iCloud, Yahoo, Zoho, Fastmail, Microsoft 365, Mailgun, SES, SMTP2GO, Mailjet, SendGrid, custom), Resend/Postmark/Brevo by API key, the agent's own email, CraftBot Gmail
- [x] A send engine with pace, rolling daily limits, pause/resume/stop, retries, bounces, crash safety
- [x] Unsubscribe in every email (one-click with a web address, a mailto reply without)
- [x] Images as uploads (inline or hosted), never data: URLs
- [x] Subscribers with tags, custom fields, segments, statuses, consent, CSV import with preview, export, timelines
- [x] Issues: block editor, templates, brand, checks, tests, schedule, reports, calendar
- [x] Growth: signup page and form, double opt-in, welcome email
- [x] A free web address in one click (Cloudflare quick tunnel, kept running across app restarts), or the person's own
- [x] The agent: every action as an operation, five kinds of work it is asked for, sending and deleting only after the person says yes
- [x] Upgrade from 1.0 in place (`1765584000_newsletter_v2.js`)
