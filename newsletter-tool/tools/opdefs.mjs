/**
 * Every operation, once. `node tools/gen.mjs` writes from this table:
 *   pb/pb_hooks/ops.pb.js         the screens' routes (/api/ops/<module>/<verb>)
 *   pb/pb_hooks/a2app_routes.pb.js the agent's routes (POST /api/ops/<module>.<verb>), same handlers
 *   operations.json               what agents are told (only ops with agent !== false)
 *
 * Fields: name, method (the screens' HTTP method), lib + fn (the handler:
 * fn(app, e, p) when `e` is true, else fn(app, p)), agent (declared to
 * agents), destructive, readOnly, quiet (a POST that does not bump the live
 * signal), body (request body limit in MB), description, params.
 */

const S = (description, extra) => ({ type: 'string', description, ...extra });
const N = (description, extra) => ({ type: 'number', description, ...extra });
const BOOL = (description, extra) => ({ type: 'boolean', description, ...extra });
const J = (description, extra) => ({ type: 'json', description, ...extra });
const E = (values, description, extra) => ({ type: 'enum', values, description, ...extra });
const REQ = { required: true };

const issue = S('Issue id.', REQ);
const who = {
  subscriber: S('Subscriber id or email.'),
  email: S('Email address.'),
  token: S('The token from an unsubscribe link or an "Unsubscribe <token>" reply subject.'),
};
const filter = {
  ids: S('Who: a JSON list or comma-separated ids or emails.'),
  status: E(['all', 'active', 'pending', 'subscribed', 'unsubscribed', 'bounced', 'complained'], 'Who: everyone with this status (active = subscribed).'),
  tag: S('Who: everyone with this tag.'),
  segment: S('Who: everyone in this saved segment (id).'),
  search: S('Who: email or name contains this.'),
  source: S('Who: everyone from this source (manual, import, form, agent).'),
  everyone: BOOL('Who: everyone on the list.'),
};

export const OPS = [
  /* app */
  { name: 'app.guide', method: 'GET', lib: 'lib_guide', fn: 'guide', readOnly: true, description: 'Start here: how the app works, the block format, personal tags, sending and the rules for agents.' },
  { name: 'app.help', method: 'GET', lib: 'lib_app', fn: 'help', readOnly: true, description: 'An operation’s parameters (--op channel.setup), or every operation in one line.', params: { op: S('Operation name, e.g. channel.setup.') } },
  { name: 'app.status', method: 'GET', lib: 'lib_app', fn: 'status', readOnly: true, description: 'Counts, the sending channel and its last error, whether AI writing help and the web address work.' },
  { name: 'app.context', method: 'GET', lib: 'lib_app', fn: 'context', readOnly: true, description: 'What the person has open right now (screen, issue, subscriber).' },
  { name: 'app.ui', method: 'POST', lib: 'lib_app', fn: 'ui', e: true, agent: false, quiet: true },
  { name: 'home.get', method: 'GET', lib: 'lib_home', fn: 'get', e: true, readOnly: true, description: 'Home: setup steps left, subscribers, growth, the last issue against your average, drafts, scheduled and sending issues, recent subscribers, open jobs.' },

  /* subscribers */
  { name: 'subscribers.list', method: 'GET', lib: 'lib_subscribers', fn: 'list', readOnly: true, description: 'Subscribers by filter, with counts by status, tags and custom fields.', params: { status: filter.status, tag: filter.tag, segment: filter.segment, search: filter.search, source: filter.source, sort: E(['newest', 'oldest', 'email', 'name', 'active'], 'Order.'), limit: N('At most this many (1-1000, default 100).'), offset: N('Skip this many.') } },
  { name: 'subscribers.get', method: 'GET', lib: 'lib_subscribers', fn: 'get', readOnly: true, description: 'One subscriber: details, consent, timeline, issues sent.', params: { subscriber: S('Subscriber id or email.', REQ) } },
  { name: 'subscribers.add', method: 'POST', lib: 'lib_subscribers', fn: 'add', e: true, description: 'Add someone (or update them by email). People who left stay out.', params: { email: S('Email address.', REQ), first_name: S('First name.'), last_name: S('Last name.'), name: S('Full name, split at the first space when first/last are not given.'), tags: S('Tags, comma-separated or a JSON list.'), fields: J('Custom fields, e.g. {"company":"Acme"}.'), notes: S('Private notes.'), consent: S('How they agreed to get the newsletter.'), source: S('Where they came from (default agent).') } },
  { name: 'subscribers.update', method: 'POST', lib: 'lib_subscribers', fn: 'update', e: true, description: 'Change details, tags, fields, notes, or subscribe/unsubscribe.', params: { subscriber: S('Subscriber id or email.', REQ), new_email: S('New email address.'), first_name: S('First name.'), last_name: S('Last name.'), tags: S('All their tags (replaces), comma-separated or JSON list.'), fields: J('All their custom fields (replaces).'), notes: S('Private notes.'), status: E(['subscribed', 'unsubscribed'], 'Subscribe or unsubscribe them. Only the person can subscribe someone again who left.'), consent: S('Required to subscribe someone again: how they asked to come back.'), reason: S('Why they are unsubscribed.') } },
  { name: 'subscribers.unsubscribe', method: 'POST', lib: 'lib_subscribers', fn: 'unsubscribe', e: true, description: 'Unsubscribe by token (from a reply subject), email or id.', params: { ...who, reason: S('Why (shown on their timeline).') } },
  { name: 'subscribers.mark-bounced', method: 'POST', lib: 'lib_subscribers', fn: 'markBounced', e: true, description: 'Their email bounced: no more emails.', params: { ...who, reason: S('The bounce message’s reason.') } },
  { name: 'subscribers.mark-complained', method: 'POST', lib: 'lib_subscribers', fn: 'markComplained', e: true, description: 'They marked an email as spam: no more emails.', params: { ...who, reason: S('Details.') } },
  { name: 'subscribers.bulk', method: 'POST', lib: 'lib_subscribers', fn: 'bulk', e: true, description: 'Tag, untag or unsubscribe many, by ids or a filter.', params: { action: E(['tag', 'untag', 'unsubscribe'], 'What to do.', REQ), tags: S('Tags to add or remove.'), ...filter, reason: S('Why (for unsubscribe).') } },
  { name: 'subscribers.delete', method: 'POST', lib: 'lib_subscribers', fn: 'remove', e: true, destructive: true, description: 'Delete people and their history for good.', params: { ...filter } },
  { name: 'subscribers.import-preview', method: 'POST', lib: 'lib_subscribers', fn: 'importPreview', readOnly: true, quiet: true, body: 25, description: 'What a CSV import would do: mapping and counts.', params: { csv: S('The CSV text (from the CLI: --csv @file.csv).', REQ), mapping: J('Field per column: email, first_name, last_name, name, tags, joined, status, field:<name>, skip.'), has_header: BOOL('Whether the first row is a header (guessed when left out).') } },
  { name: 'subscribers.import', method: 'POST', lib: 'lib_subscribers', fn: 'importRun', e: true, body: 25, description: 'Import a CSV (consent=true required).', params: { csv: S('The CSV text.', REQ), consent: BOOL('Everyone in the file agreed to get these emails.', REQ), mapping: J('Field per column (see import-preview).'), has_header: BOOL('Whether the first row is a header.'), tags: S('Tags to give everyone imported.'), update_existing: BOOL('Update people already on the list (default true).'), file_name: S('The file’s name, for their history.') } },
  { name: 'subscribers.export', method: 'GET', lib: 'lib_subscribers', fn: 'exportCsv', readOnly: true, description: 'The list (or a filter) as CSV text.', params: { ...filter } },
  { name: 'tags.list', method: 'GET', lib: 'lib_subscribers', fn: 'tags', readOnly: true, description: 'Every tag with how many people have it.' },
  { name: 'tags.rename', method: 'POST', lib: 'lib_subscribers', fn: 'tagRename', e: true, description: 'Rename a tag on everyone who has it (merges into an existing tag of that name).', params: { tag: S('The tag.', REQ), to: S('Its new name.', REQ) } },
  { name: 'tags.remove', method: 'POST', lib: 'lib_subscribers', fn: 'tagRemove', e: true, description: 'Take a tag off everyone (the people stay).', params: { tag: S('The tag.', REQ) } },
  { name: 'segments.list', method: 'GET', lib: 'lib_segments', fn: 'list', readOnly: true, description: 'Saved segments with how many people are in each, and the rule fields.' },
  { name: 'segments.save', method: 'POST', lib: 'lib_segments', fn: 'save', e: true, description: 'Create or change a segment: rules like [{"field":"tag","op":"has","value":"vip"},{"field":"opened","op":"within_days","value":"30"}].', params: { segment: S('Segment id (to change one).'), name: S('Name.'), match: E(['all', 'any'], 'Every rule, or any rule.'), rules: J('Rules: field tag|status|joined|source|opened|clicked|email|name|field, op, value (and key for field).') } },
  { name: 'segments.delete', method: 'POST', lib: 'lib_segments', fn: 'remove', e: true, destructive: true, description: 'Delete a segment (draft issues aimed at it go back to everyone).', params: { segment: S('Segment id.', REQ) } },
  { name: 'segments.preview', method: 'POST', lib: 'lib_segments', fn: 'preview', readOnly: true, quiet: true, description: 'How many people rules would match, with a few of them.', params: { rules: J('Rules.', REQ), match: E(['all', 'any'], 'Every rule, or any rule.') } },

  /* issues */
  { name: 'issues.list', method: 'GET', lib: 'lib_issues', fn: 'list', readOnly: true, description: 'Issues (drafts, scheduled, sending, sent) with their numbers.', params: { status: E(['all', 'drafts', 'scheduled', 'sending', 'sent'], 'Which.'), search: S('Subject contains.'), kind: E(['issue', 'welcome'], 'issue (default) or the welcome email.'), limit: N('At most (default 100).'), offset: N('Skip.') } },
  { name: 'issues.get', method: 'GET', lib: 'lib_issues', fn: 'get', readOnly: true, description: 'One issue in full: blocks, design, audience (and how many it reaches), numbers, your jobs on it.', params: { issue } },
  { name: 'issues.create', method: 'POST', lib: 'lib_issues', fn: 'create', e: true, description: 'A new draft: blank, from a template, or a copy of an issue. Any issues.update field can be given too.', params: { template: S('Template id to start from.'), from_issue: S('Issue id to copy.'), subject: S('Subject line.'), preheader: S('Preview text.'), blocks: J('The blocks (app.guide lists the types).'), design: J('Design overrides.'), audience: J('Who gets it.') } },
  { name: 'issues.update', method: 'POST', lib: 'lib_issues', fn: 'update', e: true, description: 'Change a draft or scheduled issue: subject, preview text, blocks (all of them), design (merged), audience, sender, web copy.', params: { issue, subject: S('Subject line (personal tags work).'), preheader: S('Preview text shown after the subject.'), blocks: J('Every block, in order (replaces). To change one, use blocks.edit.'), design: J('Design keys to change (merged; "" goes back to the brand).'), audience: J('{"mode":"all"} | {"mode":"tags","tags":[...]} | {"mode":"segment","segment":"<id>"}, optional "exclude_tags".'), tags: S('Shortcut: send to these tags.'), segment: S('Shortcut: send to this segment.'), from_name: S('From name for this issue (empty uses Settings).'), from_email: S('From address (an email service only; a mailbox always sends as itself).'), reply_to: S('Reply-to address.'), web: BOOL('Publish a web copy when sent (needs the web address).'), notes: S('Private notes.') } },
  { name: 'blocks.edit', method: 'POST', lib: 'lib_issues', fn: 'blocksEdit', e: true, description: 'Change one block of an issue or template: add, update (merge fields), move or remove, by --index (from 0) or --block id.', params: { issue: S('Issue id (or template).'), template: S('Template id.'), action: E(['add', 'update', 'move', 'remove'], 'What to do.', REQ), index: N('Position from 0 (add: where to insert; default the end).'), block: S('Block id instead of index.'), to: N('move: the new position.'), data: J('add: the block; update: the fields to change.') } },
  { name: 'issues.duplicate', method: 'POST', lib: 'lib_issues', fn: 'duplicate', e: true, description: 'A new draft copied from an issue (any status).', params: { issue, subject: S('Subject for the copy.') } },
  { name: 'issues.delete', method: 'POST', lib: 'lib_issues', fn: 'remove', e: true, destructive: true, description: 'Delete an issue and its send history.', params: { issue } },
  { name: 'issues.preview', method: 'GET', lib: 'lib_issues', fn: 'preview', e: true, readOnly: true, description: 'The email as a person gets it: html, text, or the whole message (headers, inline images) for sending yourself.', params: { issue, format: E(['html', 'text', 'both', 'message'], 'What to answer (default html).'), subscriber: S('Render it for this subscriber (id or email).'), to: S('message: the address it goes to.') } },
  { name: 'issues.checks', method: 'GET', lib: 'lib_issues', fn: 'checksOp', readOnly: true, description: 'What stands between the issue and the inbox: blocking problems and warnings (placeholders, empty links, missing alt text, size, limits).', params: { issue } },
  { name: 'send.now', method: 'POST', lib: 'lib_issues', fn: 'send', e: true, destructive: true, description: 'Send to the audience now. The person approves this call.', params: { issue } },
  { name: 'send.test', method: 'POST', lib: 'lib_issues', fn: 'test', e: true, description: 'Send a test to the person (or the addresses given) with [Test] before the subject.', params: { issue, to: S('Up to 5 addresses, comma-separated (default the sender address).'), subscriber: S('Fill personal tags as for this subscriber.') } },
  { name: 'send.schedule', method: 'POST', lib: 'lib_issues', fn: 'schedule', e: true, description: 'Send at a time (the person can unschedule). Refused while issues.checks has blocking problems.', params: { issue, at: { type: 'datetime', required: true, description: 'When, with its zone, e.g. 2026-12-20T09:00:00+08:00.' } } },
  { name: 'send.unschedule', method: 'POST', lib: 'lib_issues', fn: 'unschedule', e: true, description: 'Back to draft.', params: { issue } },
  { name: 'send.pause', method: 'POST', lib: 'lib_issues', fn: 'pause', e: true, description: 'Pause a send.', params: { issue } },
  { name: 'send.resume', method: 'POST', lib: 'lib_issues', fn: 'resume', e: true, description: 'Resume a paused send.', params: { issue } },
  { name: 'send.stop', method: 'POST', lib: 'lib_issues', fn: 'stop', e: true, description: 'Stop a send: emails not sent yet are skipped.', params: { issue } },
  { name: 'send.retry-failed', method: 'POST', lib: 'lib_issues', fn: 'retryFailed', e: true, destructive: true, description: 'Send again to the recipients whose email failed (never to bounced addresses).', params: { issue } },
  { name: 'issues.report', method: 'GET', lib: 'lib_issues', fn: 'report', readOnly: true, description: 'How an issue did: sent, failed, bounced, unsubscribed, opens and clicks (when counted), clicks per link, against your average.', params: { issue } },
  { name: 'issues.recipients', method: 'GET', lib: 'lib_issues', fn: 'recipients', readOnly: true, description: 'Who an issue went to and what happened to each.', params: { issue, filter: E(['all', 'sent', 'failed', 'bounced', 'queued', 'opened', 'clicked', 'unsubscribed', 'skipped'], 'Which.'), search: S('Email or name contains.'), link: S('Only people who clicked this link (a url from issues.report).'), limit: N('At most (default 100).'), offset: N('Skip.') } },

  /* templates */
  { name: 'templates.list', method: 'GET', lib: 'lib_templates', fn: 'list', readOnly: true, description: 'Templates, most used first, with an outline of each.' },
  { name: 'templates.get', method: 'GET', lib: 'lib_templates', fn: 'get', readOnly: true, description: 'One template in full.', params: { template: S('Template id.', REQ) } },
  { name: 'templates.preview', method: 'GET', lib: 'lib_templates', fn: 'preview', readOnly: true, description: 'A template as an email (html).', params: { template: S('Template id.', REQ) } },
  { name: 'templates.create', method: 'POST', lib: 'lib_templates', fn: 'create', e: true, description: 'A new template: blank, or saved from an issue.', params: { name: S('Name.'), from_issue: S('Issue id to save as a template.'), about: S('One line about it.'), subject: S('Subject.'), preheader: S('Preview text.'), blocks: J('Blocks.'), design: J('Design overrides.') } },
  { name: 'templates.update', method: 'POST', lib: 'lib_templates', fn: 'update', e: true, description: 'Change a template.', params: { template: S('Template id.', REQ), name: S('Name.'), about: S('One line about it.'), subject: S('Subject.'), preheader: S('Preview text.'), blocks: J('Every block (replaces).'), design: J('Design keys to change.') } },
  { name: 'templates.duplicate', method: 'POST', lib: 'lib_templates', fn: 'duplicate', e: true, description: 'Copy a template.', params: { template: S('Template id.', REQ), name: S('Name of the copy.') } },
  { name: 'templates.delete', method: 'POST', lib: 'lib_templates', fn: 'remove', e: true, destructive: true, description: 'Delete a template (issues made from it keep their content).', params: { template: S('Template id.', REQ) } },
  { name: 'templates.restore', method: 'POST', lib: 'lib_templates', fn: 'restore', description: 'Bring back starter templates that were deleted.' },

  /* images */
  { name: 'assets.list', method: 'GET', lib: 'lib_assets', fn: 'list', readOnly: true, description: 'Uploaded images, newest first.', params: { limit: N('At most (default 60).'), offset: N('Skip.') } },
  { name: 'assets.upload', method: 'POST', lib: 'lib_assets', fn: 'upload', e: true, body: 20, description: 'Upload an image (PNG, JPEG, GIF, WebP) from a local file or a URL; use its id in image blocks.', params: { path: S('Absolute path of a local image.'), url: S('Or an http(s) URL to download.'), alt: S('What the image shows.'), name: S('A name.') } },
  { name: 'assets.update', method: 'POST', lib: 'lib_assets', fn: 'update', e: true, description: 'Change an image’s alt text (what it shows) or its name.', params: { asset: S('Image id.', REQ), alt: S('What the image shows.'), name: S('Name.') } },
  { name: 'assets.delete', method: 'POST', lib: 'lib_assets', fn: 'remove', e: true, destructive: true, description: 'Delete an image (refused while a draft, template or the brand uses it).', params: { asset: S('Image id.', REQ) } },

  /* sending */
  { name: 'channel.get', method: 'GET', lib: 'lib_mail', fn: 'publicChannel', readOnly: true, description: 'The sending channel (no secrets): which, its sender address, daily limit, emails in the last 24 hours, last error.' },
  { name: 'channel.presets', method: 'GET', lib: 'lib_mail', fn: 'presetsOp', readOnly: true, description: 'The ways to send: mailboxes, email services, custom SMTP, and you (agent), with what each needs and where the person gets it.' },
  { name: 'channel.setup', method: 'POST', lib: 'lib_mail', fn: 'setup', e: true, description: 'Set up sending. Gmail: --preset gmail --username you@gmail.com --password "<app password>" --test true (saves only if the test arrives).', params: { test: BOOL('Send a test email first and save only if it arrives (agent: save, then you are asked to send the test).'), preset: S('gmail, workspace, icloud, yahoo, zoho, fastmail, microsoft365, resend, postmark, brevo, mailgun, ses, smtp2go, mailjet, sendgrid, custom or agent.', REQ), username: S('Login (a mailbox: the full address).'), password: S('Password, app password or SMTP key.'), api_key: S('API key (Resend, Postmark, Brevo).'), from_email: S('The address emails come from (email services: on a domain verified with them).'), host: S('SMTP host (custom, SES, Zoho, Mailgun).'), port: N('SMTP port (465 or 587).'), security: E(['ssl', 'starttls'], 'ssl for 465, starttls for 587.'), daily_limit: N('Most emails in any 24 hours.'), per_minute: N('Most emails a minute (0 = the preset’s pace).') } },
  { name: 'channel.test', method: 'POST', lib: 'lib_mail', fn: 'testOp', e: true, description: 'Send a short test email through the channel; sending an issue needs one that worked. With the agent channel you are asked (a test_send job).', params: { to: S('Address (default the sender address).') } },
  { name: 'channel.disconnect', method: 'POST', lib: 'lib_mail', fn: 'disconnect', destructive: true, description: 'Remove the sending channel and its password.' },
  { name: 'send.pump', method: 'POST', lib: 'lib_send', fn: 'pumpOp', agent: false, quiet: true },

  /* the agent's delivery */
  { name: 'delivery.next', method: 'POST', lib: 'lib_send', fn: 'agentNext', e: true, description: 'Channel "agent": take the next batch of finished emails to send with your email tool (raw = the whole message, base64url, for Gmail’s API).', params: { limit: N('How many (1-50, default 10).'), issue: S('Only this issue.'), raw: BOOL('Include raw MIME (default true; false gives html, text and inline_images).') } },
  { name: 'delivery.report', method: 'POST', lib: 'lib_send', fn: 'agentReport', e: true, description: 'Say what happened to every email you took: [{"send":"<id>","ok":true}] or {"ok":false,"error":"...","bounced":true}.', params: { results: J('One result per email.', REQ) } },

  /* settings and growth */
  { name: 'settings.get', method: 'GET', lib: 'lib_settings', fn: 'getOp', e: true, readOnly: true, description: 'Sender, footer, brand, web address (tunnel: the free one and how it is going), open/click counting, double opt-in, signup form, welcome email.' },
  { name: 'settings.update', method: 'POST', lib: 'lib_settings', fn: 'update', e: true, description: 'Change settings (only what is given).', params: { sender_name: S('From name.'), sender_email: S('From address.'), reply_to: S('Reply-to address.'), newsletter_name: S('The newsletter’s name.'), about: S('One line about it (signup page).'), org_name: S('Your or your organisation’s name (footer).'), org_address: S('Postal address (footer; the law in many countries asks for it).'), footer_note: S('A line in the footer, e.g. why they get it.'), brand: J('Brand design keys (see app.guide design).'), track_opens: BOOL('Count opens (estimated; needs the web address).'), track_clicks: BOOL('Count link clicks (needs the web address).'), double_opt_in: BOOL('Signups confirm by email first.'), welcome_on: BOOL('Send the welcome email to new subscribers.'), form: J('Signup form: heading, text, button, success, success_direct, tags, ask_name.'), auto_check_replies: BOOL('After each send, ask you (the agent) to check the inbox for unsubscribes and bounces.'), timezone: S('The person’s time zone (IANA name).'), public_url: S('The person’s own https address that reaches this app (stops the free one).'), address_change_seen: BOOL('The person saw that the free address changed.') } },
  { name: 'settings.check-public', method: 'POST', lib: 'lib_settings', fn: 'checkPublic', description: 'Check that the web address reaches this app.' },
  { name: 'settings.tunnel-start', method: 'POST', lib: 'lib_tunnel', fn: 'start', e: true, destructive: true, description: 'Get a free web address: a Cloudflare quick tunnel to this app’s public pages (downloads cloudflared once, checked). It changes when this computer restarts. Follow it in settings.get tunnel. The person approves this call.' },
  { name: 'settings.tunnel-stop', method: 'POST', lib: 'lib_tunnel', fn: 'stop', destructive: true, description: 'Turn the free web address off. The signup page and the links in emails already sent stop working. The person approves this call.' },
  { name: 'growth.get', method: 'GET', lib: 'lib_settings', fn: 'growth', readOnly: true, description: 'Signup page and embed code, double opt-in, the welcome email, people waiting to confirm, where subscribers came from.' },
  { name: 'growth.welcome', method: 'POST', lib: 'lib_issues', fn: 'welcomeOp', e: true, description: 'The welcome email issue (made from the starter on first use); edit it with issues.update.' },

  /* jobs */
  { name: 'jobs.list', method: 'GET', lib: 'lib_jobs', fn: 'list', readOnly: true, description: 'Work the person asked you for (open by default).', params: { status: E(['open', 'all', 'done'], 'Which.'), limit: N('At most.') } },
  { name: 'jobs.get', method: 'GET', lib: 'lib_jobs', fn: 'get', readOnly: true, description: 'One job: what to do, the brief, the issue.', params: { job: S('Job id.'), request: S('Or the task’s payload.request.') } },
  { name: 'jobs.start', method: 'POST', lib: 'lib_jobs', fn: 'start', e: true, description: 'Open a job (the person sees you working on it).', params: { job: S('Job id.'), request: S('Or the task’s payload.request.') } },
  { name: 'jobs.done', method: 'POST', lib: 'lib_jobs', fn: 'done', e: true, description: 'Close a job with a note for the person.', params: { job: S('Job id.'), request: S('Or the task’s payload.request.'), note: S('What you did, what they should look at.'), result: J('Counts or details, e.g. {"unsubscribed":3}.') } },
  { name: 'jobs.fail', method: 'POST', lib: 'lib_jobs', fn: 'fail', e: true, description: 'Close a job you could not do, saying why.', params: { job: S('Job id.'), request: S('Or the task’s payload.request.'), note: S('Why.', REQ) } },
  { name: 'jobs.ask', method: 'POST', lib: 'lib_jobs', fn: 'askOp', e: true, agent: false },
  { name: 'jobs.retry', method: 'POST', lib: 'lib_jobs', fn: 'retry', e: true, agent: false },
  { name: 'jobs.cancel', method: 'POST', lib: 'lib_jobs', fn: 'cancel', e: true, agent: false },

  /* writing help on the screens */
  { name: 'ai.status', method: 'GET', lib: 'lib_ai', fn: 'status', agent: false },
  { name: 'ai.subjects', method: 'POST', lib: 'lib_ai', fn: 'subjects', agent: false, quiet: true },
  { name: 'ai.rewrite', method: 'POST', lib: 'lib_ai', fn: 'rewrite', agent: false, quiet: true },
  { name: 'ai.draft', method: 'POST', lib: 'lib_ai', fn: 'draft', agent: false, quiet: true },
];

export const MODULES = {
  app: 'guide, help, status, context',
  home: 'get',
  subscribers: 'list, get, add, update, unsubscribe, import, export…',
  tags: 'list, rename, remove',
  segments: 'list, save, delete, preview',
  issues: 'list, get, create, update, duplicate, delete, preview, checks, report, recipients',
  send: 'now, test, schedule, unschedule, pause, resume, stop, retry-failed',
  blocks: 'edit',
  templates: 'list, get, create, update, duplicate, delete, restore',
  assets: 'list, upload, update, delete',
  channel: 'get, presets, setup, test, disconnect',
  delivery: 'next, report',
  settings: 'get, update, check-public, tunnel-start, tunnel-stop',
  growth: 'get, welcome',
  jobs: 'list, get, start, done, fail',
};
