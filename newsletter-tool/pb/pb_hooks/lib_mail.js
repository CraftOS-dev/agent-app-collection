/// <reference path="../pb_data/types.d.ts" />
/**
 * How email leaves this computer: the sending channel (one, chosen in
 * Settings > Sending or by the agent's channel.setup) and the code that hands
 * one finished message to it.
 *
 * Channels
 *   smtp      a mailbox or service over SMTP: Gmail (app password), iCloud,
 *             Yahoo, Zoho, Fastmail, Microsoft 365, Mailgun, Amazon SES,
 *             SMTP2GO, Mailjet, SendGrid, or any server. Sent by PocketBase's
 *             own mailer: its SMTP settings are set in memory, the client is
 *             made (it copies them) and they are cleared again at once, so no
 *             password is ever saved in PocketBase's settings.
 *   api       an email service by API key: Resend, Postmark, Brevo.
 *   agent     the person's AI agent sends each email with its own email tool
 *             (any harness): delivery.next / delivery.report.
 *   craftbot  the Gmail account connected in CraftBot (only when CraftBot runs the app).
 *
 * deliver() answers { ok, id, error, kind } where kind says what failed:
 *   'recipient' (this address bounced at send time: 5xx at RCPT), 'auth'
 *   (password refused: stop and fix), 'limit' (the provider's rate or daily
 *   limit: wait), 'temporary' (try again later), 'config' (the channel is not
 *   set up right), 'message' (this email was refused: too big, blocked).
 */

function U() {
  return require(`${__hooks}/lib_util.js`);
}

/* --------------------------------------------------------------- presets */

// pace = seconds between emails; daily = cap over a rolling 24 hours.
const PRESETS = [
  { id: 'gmail', kind: 'smtp', group: 'mailbox', name: 'Gmail', host: 'smtp.gmail.com', port: 465, security: 'ssl', user: 'address', pass: 'app password', pace: 3, daily: 400, help: 'myaccount.google.com/apppasswords', note: 'Turn on 2-Step Verification, then create an app password. Gmail keeps a copy of every email in Sent.' },
  { id: 'workspace', kind: 'smtp', group: 'mailbox', name: 'Google Workspace', host: 'smtp.gmail.com', port: 465, security: 'ssl', user: 'address', pass: 'app password', pace: 2, daily: 1500, help: 'myaccount.google.com/apppasswords', note: 'Your admin must allow app passwords.' },
  { id: 'icloud', kind: 'smtp', group: 'mailbox', name: 'iCloud Mail', host: 'smtp.mail.me.com', port: 587, security: 'starttls', user: 'address', pass: 'app-specific password', pace: 4, daily: 800, help: 'account.apple.com', note: 'Create an app-specific password under Sign-In and Security.' },
  { id: 'yahoo', kind: 'smtp', group: 'mailbox', name: 'Yahoo Mail', host: 'smtp.mail.yahoo.com', port: 465, security: 'ssl', user: 'address', pass: 'app password', pace: 6, daily: 300, help: 'login.yahoo.com/account/security', note: 'Generate an app password under Account security.' },
  { id: 'zoho', kind: 'smtp', group: 'mailbox', name: 'Zoho Mail', host: 'smtp.zoho.com', port: 465, security: 'ssl', user: 'address', pass: 'password or app password', pace: 90, daily: 900, help: 'accounts.zoho.com/home#security/app_password', note: 'Paid accounts on their own domain use smtppro.zoho.com.' },
  { id: 'fastmail', kind: 'smtp', group: 'mailbox', name: 'Fastmail', host: 'smtp.fastmail.com', port: 465, security: 'ssl', user: 'address', pass: 'app password', pace: 2, daily: 3600, help: 'app.fastmail.com/settings/security/apps', note: 'Create an app password with SMTP access.' },
  { id: 'microsoft365', kind: 'smtp', group: 'mailbox', name: 'Microsoft 365', host: 'smtp.office365.com', port: 587, security: 'starttls', user: 'address', pass: 'password', pace: 2, daily: 9000, help: 'learn.microsoft.com/exchange/clients-and-mobile-in-exchange-online/authenticated-client-smtp-submission', note: 'Works only where your admin allows SMTP sign-in. Outlook.com and Hotmail cannot send this way.' },
  { id: 'resend', kind: 'api', group: 'service', name: 'Resend', host: 'api.resend.com', pass: 'API key', pace: 0.2, daily: 100, help: 'resend.com/api-keys', note: 'Sends from an address on a domain you verified in Resend.' },
  { id: 'postmark', kind: 'api', group: 'service', name: 'Postmark', host: 'api.postmarkapp.com', pass: 'server token', pace: 0.1, daily: 10000, help: 'account.postmarkapp.com/servers', note: 'Uses the server’s broadcasts stream. The sender must be a verified address or domain.' },
  { id: 'brevo', kind: 'api', group: 'service', name: 'Brevo', host: 'api.brevo.com', pass: 'API key', pace: 0.2, daily: 300, help: 'app.brevo.com/settings/keys/api', note: 'The sender must be a verified sender or domain in Brevo.' },
  { id: 'mailgun', kind: 'smtp', group: 'service', name: 'Mailgun', host: 'smtp.mailgun.org', port: 587, security: 'starttls', user: 'SMTP login', pass: 'SMTP password', pace: 0.5, daily: 100, help: 'app.mailgun.com/mg/sending/domains', note: 'EU accounts use smtp.eu.mailgun.org.' },
  { id: 'ses', kind: 'smtp', group: 'service', name: 'Amazon SES', host: 'email-smtp.us-east-1.amazonaws.com', port: 587, security: 'starttls', user: 'SMTP username', pass: 'SMTP password', pace: 0.5, daily: 50000, help: 'console.aws.amazon.com/ses/home#/smtp', note: 'Use your region’s host and SMTP credentials (not your AWS keys).' },
  { id: 'smtp2go', kind: 'smtp', group: 'service', name: 'SMTP2GO', host: 'mail.smtp2go.com', port: 587, security: 'starttls', user: 'SMTP username', pass: 'SMTP password', pace: 0.5, daily: 200, help: 'app.smtp2go.com/settings/users/', note: 'Sends from a verified sender domain.' },
  { id: 'mailjet', kind: 'smtp', group: 'service', name: 'Mailjet', host: 'in-v3.mailjet.com', port: 587, security: 'starttls', user: 'API key', pass: 'secret key', pace: 0.5, daily: 200, help: 'app.mailjet.com/account/apikeys', note: 'Sends from a validated sender or domain.' },
  { id: 'sendgrid', kind: 'smtp', group: 'service', name: 'SendGrid', host: 'smtp.sendgrid.net', port: 587, security: 'starttls', user: 'apikey', fixedUser: 'apikey', pass: 'API key', pace: 0.5, daily: 1000, help: 'app.sendgrid.com/settings/api_keys', note: 'Paid plans only. Sends from a verified sender.' },
  { id: 'custom', kind: 'smtp', group: 'custom', name: 'SMTP server', host: '', port: 587, security: 'starttls', user: 'username', pass: 'password', pace: 1, daily: 1000, help: '', note: '' },
  { id: 'agent', kind: 'agent', group: 'agent', name: 'Your AI agent', pace: 0, daily: 500, help: '', note: 'Your agent sends each email with its own email tool (for example its Gmail connection).' },
  { id: 'craftbot', kind: 'craftbot', group: 'agent', name: 'CraftBot Gmail', pace: 3, daily: 400, help: '', note: 'The Gmail account connected in CraftBot.' },
];

function preset(id) {
  for (const p of PRESETS) if (p.id === id) return p;
  return null;
}

function craftbotHere() {
  return $os.getenv('CRAFTBOT_BRIDGE_URL') !== '' && $os.getenv('CRAFTBOT_BRIDGE_TOKEN') !== '';
}

function presetList() {
  return PRESETS.filter((p) => p.id !== 'craftbot' || craftbotHere()).map((p) => ({
    id: p.id,
    kind: p.kind,
    group: p.group,
    name: p.name,
    host: p.host || '',
    port: p.port || 0,
    security: p.security || '',
    username_label: p.user || '',
    fixed_username: p.fixedUser || '',
    password_label: p.pass || '',
    pace_seconds: p.pace,
    daily_limit: p.daily,
    help_url: p.help,
    note: p.note,
  }));
}

/* --------------------------------------------------------------- channel */

const CHANNEL_ID = 'sendingchannel1';

function channelRec(app) {
  try {
    return app.findRecordById('channel', CHANNEL_ID);
  } catch {
    return null;
  }
}

/** The channel as the code uses it (secrets included), or null when none is set up. */
function channel(app) {
  const r = channelRec(app);
  if (!r || r.getString('kind') === '') return null;
  return {
    kind: r.getString('kind'),
    preset: r.getString('preset'),
    host: r.getString('host'),
    port: r.getInt('port'),
    security: r.getString('security'),
    username: r.getString('username'),
    password: r.getString('password'),
    from_email: r.getString('from_email'),
    daily_limit: r.getInt('daily_limit'),
    per_minute: r.getFloat('per_minute'),
    verified_at: r.getString('verified_at'),
    last_error: r.getString('last_error'),
    last_error_at: r.getString('last_error_at'),
  };
}

/** Seconds between two emails on this channel. */
function paceOf(ch) {
  if (!ch) return 1;
  if (ch.per_minute > 0) return 60 / ch.per_minute;
  const p = preset(ch.preset);
  return p ? p.pace : 1;
}

function mask(secret) {
  return String(secret || '') === '' ? '' : '••••••••';
}

/** The channel for screens and agents: no secrets. */
function publicChannel(app) {
  const ch = channel(app);
  const u = U();
  if (!ch) return { set_up: false };
  const p = preset(ch.preset);
  const since = u.pbTime(Date.now() - 24 * 3600 * 1000);
  const used = u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE status IN ('sent','bounced') AND sent_at >= {:t}", { t: since });
  return {
    set_up: true,
    kind: ch.kind,
    preset: ch.preset,
    name: p ? p.name : ch.preset,
    host: ch.host,
    port: ch.port,
    security: ch.security,
    username: ch.username,
    password_set: ch.password !== '',
    password_hint: mask(ch.password),
    from_email: ch.from_email,
    daily_limit: ch.daily_limit,
    sent_last_24h: used,
    pace_seconds: Math.round(paceOf(ch) * 10) / 10,
    verified: ch.verified_at !== '',
    verified_at: u.iso(ch.verified_at),
    waiting_for_agent: ch.kind === 'agent' && !!u.findOne(app, 'jobs', "kind = 'test_send' && issue = '' && (status = 'asked' || status = 'working')", {}),
    last_error: ch.last_error,
    last_error_at: u.iso(ch.last_error_at),
    // Earlier setups kept for switching back (no secrets: only whether one is saved).
    saved: savedSetups(app, ch.preset),
  };
}

function savedSetups(app, current) {
  const r = channelRec(app);
  const saved = (r && U().getJson(r, 'saved')) || {};
  const out = {};
  for (const k of Object.keys(saved)) {
    if (k === current || !preset(k)) continue;
    const x = saved[k] || {};
    out[k] = { host: x.host || '', port: x.port || 0, security: x.security || '', username: x.username || '', from_email: x.from_email || '', password_set: !!x.password };
  }
  return out;
}

/**
 * Set up the channel. p: preset, then what that preset needs: username (or
 * from_email), password (or api_key), host/port/security for custom SMTP,
 * from_email for API services, daily_limit, per_minute. A changed channel
 * must pass a test email again before an issue can be sent. test=true sends
 * the test first and saves only if it arrives (a failed try changes nothing);
 * for the agent it saves, then asks the agent to send the test.
 */
function setup(app, e, p) {
  const u = U();
  const id = u.req(p, 'preset', 'gmail');
  const pr = preset(id);
  if (!pr || (id === 'craftbot' && !craftbotHere())) throw u.fail(400, 'preset must be one of: ' + presetList().map((x) => x.id).join(', '));
  let r = channelRec(app);
  const prev = channel(app);
  if (!r) {
    r = new Record(app.findCollectionByNameOrId('channel'));
    r.set('id', CHANNEL_ID);
  }
  // Every preset's last settings are kept: switching to the agent and back to
  // Gmail does not lose the app password.
  const saved = (r && U().getJson(r, 'saved')) || {};
  if (prev) saved[prev.preset] = { host: prev.host, port: prev.port, security: prev.security, username: prev.username, password: prev.password, from_email: prev.from_email, daily_limit: prev.daily_limit, per_minute: prev.per_minute };
  const base = prev && prev.preset === id ? prev : saved[id] || null;
  const same = !!base;
  r.set('kind', pr.kind);
  r.set('preset', id);
  if (pr.kind === 'smtp') {
    const host = id === 'custom' || id === 'ses' || id === 'zoho' || id === 'mailgun' ? u.str(p, 'host', same ? base.host : pr.host) || pr.host : pr.host;
    if (host === '') throw u.fail(400, 'host is required for a custom SMTP server, e.g. --host smtp.example.com');
    const port = u.int(p, 'port', same && base.port ? base.port : pr.port, 1, 65535);
    const security = u.oneOf(p, 'security', ['ssl', 'starttls'], same && base.security ? base.security : pr.security || (port === 465 ? 'ssl' : 'starttls'));
    let user = pr.fixedUser || u.str(p, 'username', '') || (same ? base.username : '');
    if (user === '' && pr.user === 'address') user = u.str(p, 'from_email', '');
    if (user === '') throw u.fail(400, 'username is required (' + (pr.user === 'address' ? 'your full email address' : pr.user) + '), e.g. --username you@gmail.com');
    if (pr.user === 'address' && !u.isEmail(user.toLowerCase())) throw u.fail(400, 'username must be your full email address, e.g. you@gmail.com');
    const pass = u.raw(p, 'password', '', 500) || u.raw(p, 'api_key', '', 500) || (same ? base.password : '');
    if (pass === '') throw u.fail(400, 'password is required (the ' + pr.pass + '), e.g. --password "abcd efgh ijkl mnop"');
    r.set('host', host);
    r.set('port', port);
    r.set('security', security);
    r.set('username', pr.user === 'address' ? user.toLowerCase() : user);
    // App passwords are shown in groups of four; the spaces are not part of them.
    r.set('password', /^\s*([a-z]{4}\s+){3}[a-z]{4}\s*$/i.test(pass) ? pass.replace(/\s+/g, '') : pass.trim());
    const from = u.email(p, 'from_email', false) || (pr.user === 'address' ? user.toLowerCase() : same ? base.from_email : '');
    if (from === '') throw u.fail(400, 'from_email is required: the address emails come from (on a domain verified with ' + pr.name + ')');
    r.set('from_email', from);
  } else if (pr.kind === 'api') {
    const key = u.raw(p, 'api_key', '', 500) || u.raw(p, 'password', '', 500) || (same ? base.password : '');
    if (key === '') throw u.fail(400, 'api_key is required (your ' + pr.name + ' ' + pr.pass + ')');
    const from = u.email(p, 'from_email', false) || (same ? base.from_email : '');
    if (from === '') throw u.fail(400, 'from_email is required: an address on the domain you verified with ' + pr.name);
    r.set('host', pr.host);
    r.set('port', 443);
    r.set('security', 'ssl');
    r.set('username', '');
    r.set('password', key.trim());
    r.set('from_email', from);
  } else {
    r.set('host', '');
    r.set('port', 0);
    r.set('security', '');
    r.set('username', '');
    r.set('password', '');
    r.set('from_email', u.email(p, 'from_email', false) || (same ? base.from_email : '') || (prev ? prev.from_email : '') || require(`${__hooks}/lib_settings.js`).row(app).getString('sender_email'));
  }
  r.set('daily_limit', u.int(p, 'daily_limit', same && base.daily_limit ? base.daily_limit : pr.daily, 1, 1000000));
  const perMin = u.has(p, 'per_minute') ? u.int(p, 'per_minute', 0, 0, 6000) : same ? base.per_minute : 0;
  r.set('per_minute', perMin);
  const changed = !prev || prev.preset !== r.getString('preset') || prev.host !== r.getString('host') || prev.username !== r.getString('username') || prev.password !== r.getString('password') || prev.from_email !== r.getString('from_email') || prev.port !== r.getInt('port');
  if (changed) r.set('verified_at', '');
  r.set('last_error', '');
  r.set('last_error_at', '');
  r.set('saved', saved);
  const tryIt = u.bool(p, 'test', false);
  let tested = null;
  if (tryIt && pr.kind !== 'agent') {
    const to = u.email(p, 'to', false) || require(`${__hooks}/lib_settings.js`).row(app).getString('sender_email') || r.getString('from_email') || r.getString('username');
    const cand = { kind: pr.kind, preset: id, host: r.getString('host'), port: r.getInt('port'), security: r.getString('security'), username: r.getString('username'), password: r.getString('password'), from_email: r.getString('from_email') };
    const res = deliver(app, cand, testMessage(app, cand, to));
    // Nothing is saved: the channel in use (if any) keeps working as before.
    if (!res.ok) throw u.fail(res.kind === 'temporary' ? 502 : 422, res.message, { kind: res.kind, detail: res.detail, saved: false });
    r.set('verified_at', u.pbTime());
    tested = { ok: true, to: to };
  }
  app.save(r);
  // The sender address follows the channel (a mailbox can only send as itself).
  const S = require(`${__hooks}/lib_settings.js`);
  const srow = S.row(app);
  const from = r.getString('from_email');
  if (from !== '') {
    srow.set('sender_email', from);
    srow.set('onboarded', true);
    app.save(srow);
  }
  if (pr.kind !== 'agent') {
    // A test the agent was asked for is no longer needed.
    for (const j of app.findRecordsByFilter('jobs', "kind = 'test_send' && issue = '' && (status = 'asked' || status = 'working')", '', 20, 0)) {
      j.set('status', 'cancelled');
      j.set('note', 'Sending is set up another way.');
      j.set('finished_at', u.pbTime());
      app.save(j);
    }
  }
  if (tryIt && pr.kind === 'agent') return Object.assign(askAgentTest(app, e, p), { channel: publicChannel(app) });
  return tested ? { channel: publicChannel(app), test: tested } : { channel: publicChannel(app) };
}

function disconnect(app) {
  const r = channelRec(app);
  if (r) app.delete(r);
  return { channel: { set_up: false } };
}

function noteError(app, text) {
  const r = channelRec(app);
  if (!r) return;
  r.set('last_error', String(text || '').slice(0, 1000));
  r.set('last_error_at', U().pbTime());
  app.save(r);
}

function markVerified(app) {
  const r = channelRec(app);
  if (!r) return;
  r.set('verified_at', U().pbTime());
  r.set('last_error', '');
  r.set('last_error_at', '');
  app.save(r);
}

/* --------------------------------------------------------------- errors */

/** What an SMTP or API error means for the send, and the words to show. */
function classify(text, status) {
  const t = String(text || '');
  const m = /\b([245])(\d\d)\b(?:[ -]+(\d\.\d{1,3}\.\d{1,3}))?/.exec(t);
  const code = m ? m[1] + m[2] : status ? String(status) : '';
  const ext = m && m[3] ? m[3] : '';
  const say = (kind, msg) => ({ kind: kind, error: msg + (t ? ' (' + t.slice(0, 300) + ')' : '') });
  if (/application-specific password required|5\.7\.9|5\.7\.8|username and password not accepted|authentication failed|invalid login|535|534|badcredentials|invalid credentials|unauthorized|api key is invalid|invalid api/i.test(t) || status === 401 || status === 403) {
    return say('auth', 'The password or key was refused. Make a new app password or key and set up sending again.');
  }
  if (ext === '5.4.5' || /daily user sending limit|sending limit exceeded|quota/i.test(t)) return say('limit', 'The daily sending limit was reached. Sending continues tomorrow.');
  if (code === '421' || code === '454' || code === '451' || code === '452' || status === 429 || /rate limit|too many/i.test(t)) return say('limit', 'The server asked to slow down. Sending will try again in 15 minutes.');
  // An HTTP API's 4xx (other than rate limits and timeouts) is final for this email.
  if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
    if (/recipient|invalid to|to header|to field|address|mailbox|inactive/i.test(t) && !/from|sender|domain/i.test(t)) return say('recipient', 'This address does not accept email.');
    return say('message', 'The service refused this email.');
  }
  if (/^(550|551|552|553|554)$/.test(code) && /recipient|user unknown|mailbox|no such|does not exist|address rejected|undeliverable|5\.1\.1|5\.1\.10|5\.2\.1/i.test(t)) return say('recipient', 'This address does not accept email.');
  if (code === '552' || /too large|size/i.test(t)) return say('message', 'The email is too large for this server.');
  if (/^5\d\d$/.test(code)) return say('message', 'The server refused this email.');
  if (/^4\d\d$/.test(code)) return say('temporary', 'The server could not take it right now. It will be tried again.');
  if (/no such host|dial tcp|connection refused|i\/o timeout|timeout|tls|handshake|eof|connection reset|network/i.test(t)) return say('temporary', 'Could not reach the mail server. Check the internet connection, host and port.');
  return say('temporary', 'Sending failed.');
}

/* --------------------------------------------------------------- deliver */

/**
 * Send one finished message. msg: { from_name, from, to, to_name, reply_to,
 * subject, html, text, headers, inline: [{ cid, dir, name, type }] }.
 */
function deliver(app, ch, msg) {
  return plainWords(ch, deliverRaw(app, ch, msg));
}

function deliverRaw(app, ch, msg) {
  if (!ch) return { ok: false, kind: 'config', error: 'Sending is not set up.' };
  try {
    if (ch.kind === 'smtp') return smtp(app, ch, msg);
    if (ch.kind === 'api') return api(app, ch, msg);
    if (ch.kind === 'craftbot') return craftbot(app, ch, msg);
    return { ok: false, kind: 'config', error: 'Your agent sends these emails (delivery.next).' };
  } catch (err) {
    const c = classify(String((err && err.message) || err));
    return { ok: false, kind: c.kind, error: c.error };
  }
}

/**
 * Split an error into the words a person reads (message) and the server's own
 * reply (detail); a refused sign-in names what was refused for this preset.
 * error keeps both, for the send log.
 */
function plainWords(ch, res) {
  if (res.ok) return res;
  const m = /^([\s\S]*?)\s*\(([\s\S]*)\)\s*$/.exec(String(res.error || ''));
  let message = m ? m[1] : String(res.error || '');
  const detail = m ? m[2] : '';
  if (res.kind === 'auth' && ch && !/sender address/.test(message)) {
    const pr = preset(ch.preset);
    if (pr && ch.preset === 'custom') message = 'The server refused the username or password.';
    else if (pr) message = pr.name + ' refused the ' + pr.pass + '.' + (/app/i.test(pr.pass) ? ' Make a new one and try again.' : ' Check it and try again.');
  }
  return { ok: false, kind: res.kind, message: message, detail: detail, error: message + (detail ? ' (' + detail + ')' : '') };
}

function smtp(app, ch, msg) {
  const s = app.settings().smtp;
  const before = { enabled: s.enabled, host: s.host, port: s.port, username: s.username, password: s.password, tls: s.tls, authMethod: s.authMethod, localName: s.localName };
  let client = null;
  try {
    s.enabled = true;
    s.host = ch.host;
    s.port = ch.port;
    s.username = ch.username;
    s.password = ch.password;
    s.tls = ch.security === 'ssl';
    s.authMethod = 'PLAIN';
    s.localName = '';
    client = app.newMailClient();
  } finally {
    s.enabled = before.enabled;
    s.host = before.host;
    s.port = before.port;
    s.username = before.username;
    s.password = before.password;
    s.tls = before.tls;
    s.authMethod = before.authMethod;
    s.localName = before.localName;
  }
  const headers = Object.assign({}, msg.headers || {});
  if (msg.reply_to) headers['Reply-To'] = msg.reply_to;
  const message = new MailerMessage({
    from: { address: msg.from, name: msg.from_name || '' },
    to: [{ address: msg.to, name: msg.to_name || '' }],
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
    headers: headers,
  });
  const files = [];
  try {
    if (msg.inline && msg.inline.length > 0) {
      const att = {};
      for (const f of msg.inline) {
        const fh = $os.openInRoot(f.dir, f.name);
        files.push(fh);
        att[f.cid] = fh;
      }
      message.inlineAttachments = att;
    }
    client.send(message);
  } finally {
    for (const f of files) {
      try {
        f.close();
      } catch {
        /* already closed */
      }
    }
  }
  return { ok: true, id: '' };
}

/** Inline images as { cid, name, type, base64 } for the HTTP APIs. */
function inlineBase64(msg) {
  const M = require(`${__hooks}/lib_mime.js`);
  const out = [];
  for (const f of msg.inline || []) {
    const bytes = M.fileBytes(f.dir, f.name);
    if (!bytes) continue;
    out.push({ cid: f.cid, name: f.cid, type: f.type || 'image/png', base64: M.encodeLarge(bytes, M.B64, true, 0) });
  }
  return out;
}

function httpAnswer(res) {
  let body = '';
  try {
    body = typeof res.raw === 'string' ? res.raw : toString(res.raw);
  } catch {
    body = '';
  }
  return body.slice(0, 600);
}

function api(app, ch, msg) {
  const from = msg.from_name ? { name: msg.from_name, email: msg.from } : { email: msg.from };
  const fromText = msg.from_name ? '"' + String(msg.from_name).replace(/"/g, '') + '" <' + msg.from + '>' : msg.from;
  const to = msg.to_name ? '"' + String(msg.to_name).replace(/"/g, '') + '" <' + msg.to + '>' : msg.to;
  const inline = inlineBase64(msg);
  let req;
  if (ch.preset === 'resend') {
    const body = { from: fromText, to: [to], subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers || {} };
    if (msg.reply_to) body.reply_to = msg.reply_to;
    if (inline.length) body.attachments = inline.map((f) => ({ filename: f.name, content: f.base64, content_type: f.type, content_id: f.cid }));
    req = { url: 'https://api.resend.com/emails', headers: { authorization: 'Bearer ' + ch.password, 'content-type': 'application/json', 'user-agent': 'NewsletterTool/2.0' }, body: body };
  } else if (ch.preset === 'postmark') {
    const hdrs = Object.keys(msg.headers || {}).map((k) => ({ Name: k, Value: msg.headers[k] }));
    const body = { From: fromText, To: to, Subject: msg.subject, HtmlBody: msg.html, TextBody: msg.text, Headers: hdrs, MessageStream: 'broadcast' };
    if (msg.reply_to) body.ReplyTo = msg.reply_to;
    if (inline.length) body.Attachments = inline.map((f) => ({ Name: f.name, Content: f.base64, ContentType: f.type, ContentID: 'cid:' + f.cid }));
    req = { url: 'https://api.postmarkapp.com/email', headers: { 'x-postmark-server-token': ch.password, accept: 'application/json', 'content-type': 'application/json' }, body: body };
  } else if (ch.preset === 'brevo') {
    const body = { sender: from, to: [{ email: msg.to, name: msg.to_name || undefined }], subject: msg.subject, htmlContent: msg.html, textContent: msg.text, headers: msg.headers || {} };
    if (msg.reply_to) body.replyTo = { email: msg.reply_to };
    if (inline.length) body.attachment = inline.map((f) => ({ name: f.name, content: f.base64 }));
    req = { url: 'https://api.brevo.com/v3/smtp/email', headers: { 'api-key': ch.password, accept: 'application/json', 'content-type': 'application/json' }, body: body };
  } else {
    return { ok: false, kind: 'config', error: 'Unknown email service ' + ch.preset + '.' };
  }
  const base = $os.getenv('NL_API_BASE');
  if (base) req.url = base.replace(/\/+$/, '') + '/' + ch.preset + req.url.replace(/^https:\/\/[^/]+/, '');
  const res = $http.send({ url: req.url, method: 'POST', headers: req.headers, body: JSON.stringify(req.body), timeout: 30 });
  if (res.statusCode >= 200 && res.statusCode < 300) {
    const j = res.json || {};
    return { ok: true, id: String(j.id || j.MessageID || j.messageId || '') };
  }
  const text = httpAnswer(res);
  const c = classify(text, res.statusCode);
  if (res.statusCode === 422 || res.statusCode === 400) {
    // Validation answers: a bad recipient reads as one; anything else is the message or setup.
    if (/recipient|to\b|email address|invalid email|InactiveRecipient|406/i.test(text) && !/from|sender|domain/i.test(text)) return { ok: false, kind: 'recipient', error: 'This address does not accept email. (' + text.slice(0, 300) + ')' };
    if (/from|sender|domain|verify|verified|not allowed/i.test(text)) return { ok: false, kind: 'auth', error: 'The service refused the sender address: verify its domain with ' + ch.preset + '. (' + text.slice(0, 300) + ')' };
    return { ok: false, kind: 'message', error: 'The service refused this email. (' + text.slice(0, 300) + ')' };
  }
  return { ok: false, kind: c.kind, error: c.error };
}

function craftbot(app, ch, msg) {
  const M = require(`${__hooks}/lib_mime.js`);
  const inline = [];
  for (const f of msg.inline || []) {
    const bytes = M.fileBytes(f.dir, f.name);
    if (bytes) inline.push({ cid: f.cid, type: f.type || 'image/png', name: f.cid, bytes: bytes });
  }
  const raw = M.newsletter({
    from_name: msg.from_name,
    from: msg.from,
    to: msg.to,
    to_name: msg.to_name,
    reply_to: msg.reply_to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
    headers: msg.headers,
    inline: inline,
  });
  const bridge = require(`${__hooks}/_craftbot_bridge.js`);
  const res = bridge.callIntegration('gmail', 'POST', '/gmail/v1/users/me/messages/send', { raw: M.base64url(raw) });
  if (res && res.status >= 200 && res.status < 300) {
    const id = res.data && res.data.id ? String(res.data.id) : '';
    return { ok: true, id: id };
  }
  const text = res && res.error ? String(res.error) : 'Gmail answered ' + (res ? res.status : 'nothing');
  const c = classify(text, res ? res.status : 0);
  return { ok: false, kind: c.kind, error: c.error };
}

function presetsOp() {
  return { presets: presetList(), craftbot: craftbotHere() };
}

/** The short "sending works" email, from the person's own name. */
function testMessage(app, ch, to) {
  const S = require(`${__hooks}/lib_settings.js`);
  const st = S.row(app);
  const R = require(`${__hooks}/lib_render.js`);
  const B = require(`${__hooks}/lib_blocks.js`);
  const name = st.getString('newsletter_name') || st.getString('sender_name') || '';
  const blocks = B.normalize([
    { type: 'heading', text: 'Sending works', level: 2 },
    { type: 'text', html: 'This test came through ' + B.escText(ch.preset === 'custom' ? 'your SMTP server' : (preset(ch.preset) || {}).name || ch.preset) + '. Your newsletter will go out the same way.' },
  ]).blocks;
  const r = R.render({ subject: 'Test', preheader: '', blocks: blocks, design: S.brand(st), settings: S.renderContext(app), person: null, image: () => null, links: {} });
  const from = ch.from_email || st.getString('sender_email');
  return { from: from, from_name: st.getString('sender_name') || st.getString('newsletter_name') || '', to: to, to_name: '', reply_to: st.getString('reply_to'), subject: '[Test] ' + (name ? name + ': sending works' : 'Sending works'), html: r.html, text: r.text, headers: {}, inline: [] };
}

/** Ask the agent to send the test email (it proves the agent's email tool works). */
function askAgentTest(app, e, p) {
  const u = U();
  const ch = channel(app);
  const st = require(`${__hooks}/lib_settings.js`).row(app);
  const to = u.email(p, 'to', false) || st.getString('sender_email') || ch.from_email;
  if (!to) throw u.fail(400, 'to is required: where the test goes');
  const msg = testMessage(app, ch, to);
  const M = require(`${__hooks}/lib_mime.js`);
  const raw = M.base64url(M.newsletter({ from_name: msg.from_name, from: msg.from, to: msg.to, to_name: '', reply_to: msg.reply_to, subject: msg.subject, text: msg.text, html: msg.html, headers: {}, inline: [] }));
  const job = require(`${__hooks}/lib_jobs.js`).ask(app, e, { kind: 'test_send', issue: '', brief: 'Send this test email to ' + to + ' to show sending works.', result: { to: [to], message: { from: msg.from, from_name: msg.from_name, to: to, subject: msg.subject, text: msg.text, raw: raw } } });
  return { ok: true, agent: true, asked: true, to: to, job: job.job };
}

/** A short email through the channel, to prove the password and server work. */
function testOp(app, e, p) {
  const u = U();
  const ch = channel(app);
  if (!ch) throw u.fail(409, 'Set up sending first (channel.setup).');
  const S = require(`${__hooks}/lib_settings.js`);
  const st = S.row(app);
  const to = u.email(p, 'to', false) || st.getString('sender_email') || ch.from_email;
  if (!to) throw u.fail(400, 'to is required: where the test goes');
  if (ch.kind === 'agent') return Object.assign(askAgentTest(app, e, Object.assign({}, p, { to: to })), { channel: publicChannel(app) });
  const res = deliver(app, ch, testMessage(app, ch, to));
  if (!res.ok) {
    noteError(app, res.message);
    // The server's refusal is an answer, not a failure of this app: 422 (502 only when it could not be reached).
    throw u.fail(res.kind === 'temporary' ? 502 : 422, res.message, { kind: res.kind, detail: res.detail });
  }
  markVerified(app);
  return { ok: true, to: to, channel: publicChannel(app) };
}

module.exports = {
  presetsOp: presetsOp,
  testOp: testOp,
  PRESETS: PRESETS,
  preset: preset,
  presetList: presetList,
  channel: channel,
  publicChannel: publicChannel,
  setup: setup,
  disconnect: disconnect,
  deliver: deliver,
  classify: classify,
  paceOf: paceOf,
  noteError: noteError,
  markVerified: markVerified,
  testMessage: testMessage,
  craftbotHere: craftbotHere,
};
