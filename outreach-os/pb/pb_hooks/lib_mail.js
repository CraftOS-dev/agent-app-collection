/// <reference path="../pb_data/types.d.ts" />
/**
 * Gmail through CraftBot's raw proxy (SPEC 7.3). callAction('send_gmail')
 * and reply_gmail answer no message or thread id and reply_gmail always
 * addresses the original sender, so this pipeline speaks Gmail's own API:
 * bridge.callIntegration('gmail', METHOD, '/gmail/v1/users/me/...', body),
 * resolved by the bridge against Google's API host. The answer is
 * { status (Google's HTTP status), data (Google's JSON) }; a bridge-side
 * failure is { status, error } (503 outside CraftBot, 424 Gmail not
 * connected, 403 not permitted). Every call checks both, and the
 * 200-with-error shape (data.status 'error'), and answers { ok, data, error }.
 * Log from the result, never from intent.
 *
 *   profile(app, force)  -> { ok, address }             (cached in settings.mail, refreshed at most every 10 minutes)
 *   send(app, m)         -> { ok, id, thread_id, message_id } | { ok: false, reason, error }
 *   thread(app, id)      -> { ok, messages: [{ id, thread_id, labels, internal_ms, snippet, headers }] }
 *   message(app, id)     -> { ok, message: { ...the same, body } }
 *   search(app, q, max, pageToken) -> { ok, messages: [{ id, thread_id }], next }
 *
 * Demo gate (Venture OS lib_mail.demo): with settings.demo on, send records
 * a fake id (demo-<n>) and answers ok without any bridge call, reads find
 * nothing and profile answers demo@example.com. No other code path calls
 * the bridge.
 */

const PROFILE_EVERY_MS = 10 * 60 * 1000;
const META = ['From', 'To', 'Subject', 'Date', 'Message-ID', 'In-Reply-To', 'Auto-Submitted', 'X-Autoreply', 'X-Autorespond', 'Precedence', 'X-Failed-Recipients', 'Content-Type'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function bridge() {
  return require(`${__hooks}/_craftbot_bridge.js`);
}

/** Is this the demo (nothing is sent, Gmail is never read)? */
function demo(app) {
  return L('lib_settings').current(app).demo === true;
}

const OFFLINE = 'Connect Gmail in CraftBot: the app reaches Gmail only while it runs inside CraftBot.';

/** What a proxy call answered: { ok, data, status } or { ok: false, reason, error, status }. */
function answer(res) {
  const status = res && typeof res.status === 'number' ? res.status : 0;
  if (!res) return { ok: false, reason: 'error', error: 'No answer from CraftBot.', status: 0 };
  if (res.error !== undefined && res.data === undefined) {
    if (status === 503) return { ok: false, reason: 'offline', error: OFFLINE, status: status };
    if (status === 424) return { ok: false, reason: 'not_connected', error: 'Connect Gmail in CraftBot: Gmail is not connected.', status: status };
    if (status === 403) return { ok: false, reason: 'not_permitted', error: String(res.error || 'This app may not use Gmail.').slice(0, 300), status: status };
    return { ok: false, reason: 'error', error: String(typeof res.error === 'string' ? res.error : JSON.stringify(res.error)).slice(0, 300), status: status };
  }
  let d = res.data;
  if (typeof d === 'string') {
    try {
      d = JSON.parse(d);
    } catch {
      /* a text answer */
    }
  }
  if (d && typeof d === 'object' && d.status === 'error') return { ok: false, reason: 'error', error: String(d.message || d.reason || d.error || 'Gmail refused the request.').slice(0, 300), status: status };
  if (status < 200 || status >= 300 || (d && typeof d === 'object' && d.error && typeof d.error === 'object')) {
    const e = d && typeof d === 'object' && d.error ? d.error : null;
    const msg = e && typeof e === 'object' ? e.message || e.status || 'Gmail error ' + status : typeof d === 'string' && d !== '' ? d : 'Gmail error ' + status;
    return { ok: false, reason: status === 401 ? 'not_connected' : status === 404 ? 'not_found' : 'error', error: String(msg).slice(0, 300), status: status };
  }
  return { ok: true, data: d, status: status };
}

function call(method, path, body) {
  return answer(bridge().callIntegration('gmail', method, path, body || null));
}

/** The mail state with the internal profile time. */
function mailRaw(app) {
  const s = L('lib_settings').row(app);
  return L('lib_util').jsonOf(s, 'mail', {}) || {};
}

/** The connected address: from settings.mail, refreshed from Gmail at most every 10 minutes (or now with force). */
function profile(app, force) {
  const u = L('lib_util');
  if (demo(app)) return { ok: true, address: 'demo@example.com' };
  const m = mailRaw(app);
  const age = u.nowMs() - (Date.parse(String(m.profile_at || '')) || 0);
  if (!force && age < PROFILE_EVERY_MS) return m.connected ? { ok: true, address: String(m.address || '') } : { ok: false, reason: 'error', error: String(m.error || OFFLINE) };
  const a = call('GET', '/gmail/v1/users/me/profile');
  if (!a.ok) {
    L('lib_settings').setMail(app, { connected: false, error: a.error, profile_at: u.nowIso() });
    return a;
  }
  const address = String((a.data && a.data.emailAddress) || '').toLowerCase();
  L('lib_settings').setMail(app, { connected: address !== '', address: address, error: address === '' ? 'Gmail answered without an address.' : '', profile_at: u.nowIso() });
  return { ok: address !== '', address: address, error: address === '' ? 'Gmail answered without an address.' : '' };
}

/** Gmail's header list -> { Name: value } of the headers we read. */
function headerMap(list) {
  const out = {};
  for (const h of Array.isArray(list) ? list : []) {
    if (!h || typeof h.name !== 'string') continue;
    out[h.name] = String(h.value === undefined || h.value === null ? '' : h.value);
  }
  return out;
}

function shape(msg, withBody) {
  const payload = msg.payload || {};
  const out = {
    id: String(msg.id || ''),
    thread_id: String(msg.threadId || ''),
    labels: Array.isArray(msg.labelIds) ? msg.labelIds.map(String) : [],
    internal_ms: Number(msg.internalDate || 0),
    snippet: String(msg.snippet || ''),
    headers: headerMap(payload.headers),
  };
  if (withBody) {
    const b = L('lib_mime').bodyOf(payload);
    out.body = b.text;
    out.body_charset = b.charset;
    out.body_partial = b.partial;
  }
  return out;
}

let _demoN = 0;

/**
 * Was the send's outcome lost on the way back (a timeout, a 5xx from the
 * bridge or Gmail)? Gmail may have sent it: the sender looks for it in Sent
 * by its Message-ID before anything is sent again. A refusal that never
 * reached Gmail (the bridge unavailable, Gmail not connected, not
 * permitted, a 4xx, the 200-with-error shape) is a plain failure.
 */
function outcomeLost(a) {
  if (a.ok) return false;
  if (a.reason === 'offline' || a.reason === 'not_connected' || a.reason === 'not_permitted') return false;
  return a.status === 0 || a.status >= 500;
}

/** The domain of the app's own Message-IDs: the connected address's. */
function idDomain(app) {
  const set = L('lib_settings').current(app);
  if (set.demo) return 'demo.invalid';
  const d = String(set.mail.address || '').split('@')[1] || '';
  return d !== '' ? d : 'outreach.invalid';
}

/**
 * Send one message. m: { to, to_name, subject, text, message_id, in_reply_to, references, thread_id, sender_name, signature, attachments, attach_error }.
 * attachments [{ name, type, bytes }] make it multipart/mixed (lib_mime);
 * a message over Gmail's 25 MB, or an attachment that could not be read
 * (attach_error), is not sent: a certain failure in plain words.
 * The From is the connected address with the sender name (m.sender_name,
 * an outreach's own, or settings.sender_name); the body gets the signature
 * (m.signature or settings.signature); message_id is the app's own (<send_key@domain>).
 * Answers { ok, id, thread_id, message_id } from what Gmail returned, or
 * { ok: false, unknown: true } when the outcome was lost (lib_send then
 * looks for it in Sent), or { ok: false, reason, error }.
 */
function send(app, m) {
  const u = L('lib_util');
  const set = L('lib_settings').current(app);
  const text = L('lib_mime').withSignature(m.text, m.signature !== undefined ? m.signature : set.signature);
  if (set.demo) {
    _demoN++;
    const id = 'demo-' + _demoN + '-' + $security.randomString(8);
    return { ok: true, demo: true, id: id, thread_id: m.thread_id || 'demo-thread-' + id, message_id: m.message_id || '<' + id + '@demo.invalid>' };
  }
  if (m.attach_error) return { ok: false, reason: 'attachment', error: m.attach_error };
  const p = profile(app, false);
  if (!p.ok || !p.address) return { ok: false, reason: p.reason || 'not_connected', error: p.error || OFFLINE };
  const raw = L('lib_mime').message({ from_name: m.sender_name !== undefined ? m.sender_name : set.sender_name, from: p.address, to: m.to, to_name: m.to_name || '', subject: m.subject, text: text, date_ms: u.nowMs(), message_id: m.message_id || '', in_reply_to: m.in_reply_to || '', references: m.references || '', attachments: m.attachments || [] });
  // Gmail takes 25 MB per message (the attachments base64 included): checked before anything is sent.
  const max = L('lib_attachments').GMAIL_MAX;
  if (raw.length > max) return { ok: false, reason: 'too_large', error: 'This email with its attachments comes to ' + L('lib_attachments').sizeText(raw.length) + ': Gmail takes 25 MB at most. Remove an attachment or attach it to fewer emails.' };
  const body = { raw: L('lib_mime').base64url(raw) };
  if (m.thread_id) body.threadId = m.thread_id;
  const a = call('POST', '/gmail/v1/users/me/messages/send', body);
  if (!a.ok) return outcomeLost(a) ? Object.assign({}, a, { unknown: true, error: 'Unknown result (' + (a.error || 'no answer') + '): checking your Sent folder' }) : a;
  const id = String((a.data && a.data.id) || '');
  const threadId = String((a.data && a.data.threadId) || '');
  if (id === '') return { ok: false, unknown: true, reason: 'error', error: 'Gmail answered without a message id: checking your Sent folder' };
  let messageId = m.message_id || '';
  const meta = call('GET', '/gmail/v1/users/me/messages/' + encodeURIComponent(id) + '?format=metadata&metadataHeaders=Message-ID');
  if (meta.ok && meta.data) messageId = L('lib_mime').header((meta.data.payload || {}).headers, 'Message-ID') || messageId;
  else console.log('[oo] sent ' + id + ' but could not read its Message-ID: ' + (meta.error || ''));
  return { ok: true, id: id, thread_id: threadId, message_id: messageId };
}

/**
 * Is a message with this Message-ID in Sent? { ok, found: { id, thread_id } | null }
 * (ok false when Gmail could not be asked). The demo never sends for real: never found.
 */
function findSent(app, messageId) {
  const mid = String(messageId || '').trim().replace(/^</, '').replace(/>$/, '');
  if (mid === '') return { ok: true, found: null };
  if (demo(app)) return { ok: true, found: null };
  const s = search(app, 'rfc822msgid:' + mid + ' in:sent', 5, '');
  if (!s.ok) return { ok: false, found: null, error: s.error || '' };
  return { ok: true, found: s.messages.length > 0 ? s.messages[0] : null };
}

/** A thread's messages with the headers the watcher reads (metadata only). */
function thread(app, threadId) {
  if (demo(app)) return { ok: true, messages: [] };
  const q = META.map((h) => 'metadataHeaders=' + encodeURIComponent(h)).join('&');
  const a = call('GET', '/gmail/v1/users/me/threads/' + encodeURIComponent(String(threadId || '')) + '?format=metadata&' + q);
  if (!a.ok) return a;
  const list = Array.isArray(a.data && a.data.messages) ? a.data.messages : [];
  return { ok: true, messages: list.map((x) => shape(x, false)) };
}

/** One message in full: headers and the text body. */
function message(app, id) {
  if (demo(app)) return { ok: false, reason: 'demo', error: 'Demo: Gmail is not read.' };
  const a = call('GET', '/gmail/v1/users/me/messages/' + encodeURIComponent(String(id || '')) + '?format=full');
  if (!a.ok) return a;
  return { ok: true, message: shape(a.data || {}, true) };
}

/** Message ids matching a Gmail query (one page). */
function search(app, q, max, pageToken) {
  if (demo(app)) return { ok: true, messages: [], next: '' };
  let path = '/gmail/v1/users/me/messages?q=' + encodeURIComponent(String(q || '')) + '&maxResults=' + Math.max(1, Math.min(100, Number(max) || 25));
  if (pageToken) path += '&pageToken=' + encodeURIComponent(pageToken);
  const a = call('GET', path);
  if (!a.ok) return a;
  const list = Array.isArray(a.data && a.data.messages) ? a.data.messages : [];
  return { ok: true, messages: list.map((x) => ({ id: String(x.id || ''), thread_id: String(x.threadId || '') })).filter((x) => x.id !== ''), next: String((a.data && a.data.nextPageToken) || '') };
}

/** The mail block of payloads: { connected, address, checked_at, error } (demo: connected as demo@example.com). */
function state(app) {
  const set = L('lib_settings').current(app);
  if (set.demo) return { connected: true, address: 'demo@example.com', checked_at: set.mail.checked_at, error: '' };
  return { connected: set.mail.connected, address: set.mail.address, checked_at: set.mail.checked_at, error: set.mail.error };
}

/** mail.status: the Gmail state, checked with Gmail now. */
function opStatus(ctx) {
  const app = ctx.app;
  const set = L('lib_settings').current(app);
  if (!set.demo) profile(app, true);
  return Object.assign(state(app), { demo: set.demo });
}

module.exports = { demo: demo, answer: answer, profile: profile, send: send, findSent: findSent, idDomain: idDomain, outcomeLost: outcomeLost, thread: thread, message: message, search: search, state: state, opStatus: opStatus, headerMap: headerMap, OFFLINE: OFFLINE };
