/**
 * A stand-in for CraftBot's integration bridge, for scratch tests only
 * (Venture OS tools/dev/mock_bridge.mjs, extended with Gmail's raw API).
 *
 *   node tools/dev/mock_bridge.mjs <port> <fixtures dir> [out dir]
 *   (tools/dev/serve.sh <app> <port> <bridge port> starts it and points the app at it)
 *
 * It answers with the real bridge's shapes (app/agent_app/integration_bridge.py
 * _handle_proxy): POST /api/integrations/proxy { integration, method, url, body }
 * answers HTTP 200 { status: <Gmail's status>, data: <Gmail's JSON> }; a
 * bridge-side refusal answers its own HTTP status with { error }.
 *
 *   GET  /gmail/v1/users/me/profile                    { emailAddress, messagesTotal, threadsTotal, historyId }
 *   POST /gmail/v1/users/me/messages/send { raw, threadId? }
 *        decodes the base64url RFC 5322 message with Node's Buffer (an
 *        independent decoder), checks the headers (and that no header line
 *        passes 78 characters), records it to <out>/sent.jsonl and keeps it
 *        in the mailbox (labelled SENT; the app's own Message-ID is kept, as
 *        Gmail keeps it for API sends) -> { id, threadId, labelIds }.
 *        multipart/mixed is parsed independently: the text part is the body;
 *        each attachment is recorded { name (RFC 2231 or plain), type,
 *        disposition, size, sha256 } with raw_bytes; over 25 MB is refused.
 *   GET  /gmail/v1/users/me/messages/{id}?format=metadata&metadataHeaders=...   (or format=full: payload with parts)
 *   GET  /gmail/v1/users/me/threads/{id}?format=metadata&metadataHeaders=...
 *   GET  /gmail/v1/users/me/messages?q=from:(a OR b) newer_than:14d -in:sent after:<epoch s>&maxResults=n
 *        (also rfc822msgid:<id> and in:sent, the sender's check of Sent)
 *   POST /api/bridge/agent_request { request_id, trigger }  -> recorded to <out>/fires.jsonl
 *
 * Control (tests): GET /__mock/health, GET /__mock/sent, GET /__mock/fires,
 * GET /__mock/calls (every bridge call counted, for the demo gate),
 * GET /__mock/mailbox, POST /__mock/reset,
 * POST /__mock/mode { target: profile|send|metadata|full|thread|search|all, mode: ok|error|offline|http_error|google_error|not_connected, message }
 *   target send_after, mode timeout: Gmail accepts and keeps the message, the bridge answers 502 (the answer is lost)
 *   (error: the 200-with-error shape { status: 200, data: { status: 'error', message } };
 *    offline: HTTP 503 as a host without the bridge; not_connected: HTTP 424;
 *    google_error: { status: 500, data: { error: { code, message } } })
 * POST /mock/inbox { thread_id | off_thread: true, from, from_name, to?, kind: human|auto|bounce|html, body, subject?, hours_ago?, headers?, labels? }
 *   (labels: Gmail labels instead of INBOX, UNREAD; e.g. ['DRAFT'] for a draft the user started in the thread)
 *   drops a message from someone else into a thread (auto: Auto-Submitted:
 *   auto-replied; bounce: multipart/report with report-type=delivery-status
 *   and X-Failed-Recipients) -> { id, threadId }.
 *
 * Fixtures (<fixtures dir>/rules.json): { address, send_error_to: [emails], send_error_message }.
 */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2] || 3301);
const fixtures = resolve(process.argv[3] || join(dirname(fileURLToPath(import.meta.url)), 'fixtures'));
const out = resolve(process.argv[4] || fixtures);
const TOKEN = process.env.MOCK_BRIDGE_TOKEN || 'mock-bridge-token';
if ((port >= 3100 && port <= 3179) || port === 7925 || port === 7926) {
  console.error('refusing live port ' + port);
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const rules = () => {
  try {
    return JSON.parse(readFileSync(join(fixtures, 'rules.json'), 'utf8'));
  } catch {
    return {};
  }
};
const ADDRESS = () => String(rules().address || 'me@outreach.test');

let modes = {};
let seq = 0;
let calls = [];
/** id -> { id, threadId, labelIds, internalDate, headers: [{name, value}], body, mime: 'text/plain'|'text/html'|'multipart/report' } */
let messages = new Map();
/** threadId -> [message ids in order] */
let threads = new Map();

const hex = (n) => n.toString(16).padStart(12, '0');
const nextId = () => hex(0x18c0000000 + ++seq * 7919);

function record(file, obj) {
  appendFileSync(join(out, file), JSON.stringify(obj) + '\n');
}

function lines(file) {
  const p = join(out, file);
  if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l));
}

function snapshot() {
  writeFileSync(join(out, 'mailbox.json'), JSON.stringify({ messages: [...messages.values()], threads: [...threads.entries()] }, null, 1));
}

function addMessage(m) {
  messages.set(m.id, m);
  if (!threads.has(m.threadId)) threads.set(m.threadId, []);
  threads.get(m.threadId).push(m.id);
  snapshot();
  return m;
}

function header(list, name) {
  const h = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : '';
}

/* ------------------------------------------------- decoding what the app sent */

/** RFC 2047 encoded words (B and Q) decoded with Buffer. */
function decodeWords(v) {
  return String(v || '')
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_, cs, enc, text) => {
      if (enc.toUpperCase() === 'B') return Buffer.from(text, 'base64').toString('utf8');
      return Buffer.from(text.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16))), 'binary').toString('utf8');
    });
}

/** The app's raw message: base64url (no padding, no + or /) -> { headers: [{name, value}], body, problems }. */
function decodeRaw(raw) {
  const problems = [];
  if (typeof raw !== 'string' || raw === '') return { headers: [], body: '', problems: ['raw is missing'] };
  if (/[+/=\s]/.test(raw)) problems.push('raw is not base64url without padding');
  const text = Buffer.from(raw, 'base64url').toString('utf8');
  const split = text.indexOf('\r\n\r\n');
  if (split < 0) problems.push('no blank line between the headers and the body (CRLF CRLF)');
  const head = split >= 0 ? text.slice(0, split) : text;
  const rest = split >= 0 ? text.slice(split + 4) : '';
  const headers = [];
  for (const line of head.split('\r\n')) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && headers.length > 0) {
      headers[headers.length - 1].value += line;
      continue;
    }
    const i = line.indexOf(':');
    if (i <= 0) {
      problems.push('bad header line: ' + line.slice(0, 60));
      continue;
    }
    headers.push({ name: line.slice(0, i), value: line.slice(i + 1).trim() });
  }
  const ct = header(headers, 'Content-Type');
  const multi = /^multipart\/mixed;\s*boundary="([^"]+)"$/i.exec(ct);
  for (const need of ['From', 'To', 'Subject', 'Date', 'MIME-Version', 'Content-Type'].concat(multi ? [] : ['Content-Transfer-Encoding'])) if (header(headers, need) === '') problems.push('missing header ' + need);
  if (!multi && !/^text\/plain;\s*charset=UTF-8$/i.test(ct)) problems.push('Content-Type is not text/plain; charset=UTF-8 or multipart/mixed with a boundary');
  for (const h of headers) if (/[^\x20-\x7e\t]/.test(h.value)) problems.push('non-ASCII in header ' + h.name + ' (needs RFC 2047)');
  for (const line of head.split('\r\n')) if (line.length > 78) problems.push('header line over 78 characters: ' + line.slice(0, 40));
  const rawBytes = Buffer.byteLength(text, 'latin1');
  if (rawBytes > 25 * 1024 * 1024) problems.push('message over 25 MB (' + rawBytes + ' bytes)');
  if (!multi) {
    const body = header(headers, 'Content-Transfer-Encoding').toLowerCase() === 'base64' ? Buffer.from(rest.replace(/\r\n/g, ''), 'base64').toString('utf8') : rest;
    return { headers, body, problems, attachments: [], raw_bytes: rawBytes };
  }
  const m = parseMultipart(rest, multi[1], problems);
  return { headers, body: m.body, problems, attachments: m.attachments, raw_bytes: rawBytes };
}

/** A part's headers: [{name, value}] with folded lines joined. */
function partHeaders(block) {
  const out = [];
  for (const line of block.split('\r\n')) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && out.length > 0) {
      out[out.length - 1].value += line;
      continue;
    }
    const i = line.indexOf(':');
    if (i > 0) out.push({ name: line.slice(0, i), value: line.slice(i + 1).trim() });
  }
  return out;
}

/** A parameter of a structured header: plain (key="v"), RFC 2231 (key*=UTF-8''..) or continued (key*0*=..; key*1*=..). */
function paramOf(value, key) {
  const v = String(value || '');
  const pieces = [];
  const re = new RegExp(key + '\\*(\\d+)(\\*?)=("([^"]*)"|[^;\\s]+)', 'g');
  let x;
  while ((x = re.exec(v)) !== null) pieces.push({ i: Number(x[1]), enc: x[2] === '*', text: x[4] !== undefined ? x[4] : x[3] });
  if (pieces.length > 0) {
    pieces.sort((a, b) => a.i - b.i);
    let joined = '';
    let charset = '';
    for (const p of pieces) {
      let t = p.text;
      if (p.i === 0 && p.enc) {
        const q = t.indexOf("'");
        const q2 = t.indexOf("'", q + 1);
        charset = t.slice(0, q).toLowerCase();
        t = t.slice(q2 + 1);
      }
      joined += p.enc ? t : encodeURIComponent(t);
    }
    if (charset !== '' && charset !== 'utf-8') return '(charset ' + charset + ')';
    return decodeURIComponent(joined);
  }
  const one = new RegExp(key + "\\*=([^']*)'[^']*'([^;\\s]+)").exec(v);
  if (one) return decodeURIComponent(one[2]);
  const plain = new RegExp(key + '="([^"]*)"').exec(v) || new RegExp(key + '=([^;\\s]+)').exec(v);
  return plain ? plain[1] : '';
}

/** multipart/mixed: the text part (base64 UTF-8) and every attachment. */
function parseMultipart(rest, boundary, problems) {
  const marker = '--' + boundary;
  if (rest.indexOf(marker + '--') < 0) problems.push('the closing boundary is missing');
  const segs = rest.split(marker);
  let body = '';
  const attachments = [];
  for (const seg of segs.slice(1)) {
    if (seg.startsWith('--')) break;
    const s = seg.replace(/^\r\n/, '');
    const split = s.indexOf('\r\n\r\n');
    if (split < 0) {
      problems.push('a part has no blank line after its headers');
      continue;
    }
    const hs = partHeaders(s.slice(0, split));
    const data = s.slice(split + 4).replace(/\r\n$/, '');
    for (const line of s.slice(0, split).split('\r\n')) if (line.length > 78) problems.push('part header line over 78 characters: ' + line.slice(0, 40));
    const cte = header(hs, 'Content-Transfer-Encoding').toLowerCase();
    const type = header(hs, 'Content-Type');
    const disp = header(hs, 'Content-Disposition');
    if (cte === 'base64') for (const line of data.split('\r\n')) if (line.length > 76 || /[^A-Za-z0-9+/=]/.test(line)) problems.push('a base64 line is not 76 characters of base64');
    const bytes = cte === 'base64' ? Buffer.from(data.replace(/\r\n/g, ''), 'base64') : Buffer.from(data, 'latin1');
    if (/^text\/plain/i.test(type) && !/^attachment/i.test(disp) && body === '' && attachments.length === 0) {
      body = bytes.toString('utf8');
      continue;
    }
    attachments.push({ name: paramOf(disp, 'filename') || paramOf(type, 'name'), name_type: paramOf(type, 'name'), type: type.split(';')[0].trim(), disposition: disp.split(';')[0].trim(), size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  return { body, attachments };
}

/* -------------------------------------------------------------- Gmail shapes */

const b64url = (s) => Buffer.from(String(s), 'utf8').toString('base64url');

function metaOf(m, wanted) {
  const hs = wanted && wanted.length > 0 ? m.headers.filter((h) => wanted.some((w) => w.toLowerCase() === h.name.toLowerCase())) : m.headers;
  return { id: m.id, threadId: m.threadId, labelIds: m.labelIds, snippet: String(m.body || '').replace(/\s+/g, ' ').slice(0, 120), internalDate: String(m.internalDate), payload: { mimeType: m.mime, headers: hs } };
}

function fullOf(m) {
  const base = metaOf(m, null);
  if (m.mime === 'multipart/report') {
    base.payload.parts = [
      { partId: '0', mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset=UTF-8' }], body: { size: m.body.length, data: b64url(m.body) } },
      { partId: '1', mimeType: 'message/delivery-status', headers: [], body: { size: 40, data: b64url('Reporting-MTA: dns; googlemail.com\nAction: failed\nStatus: 5.1.1') } },
    ];
    base.payload.body = { size: 0 };
  } else if (m.mime === 'text/html') {
    base.payload.parts = [{ partId: '0', mimeType: 'text/html', headers: [], body: { size: m.body.length, data: b64url(m.body) } }];
    base.payload.mimeType = 'multipart/alternative';
    base.payload.body = { size: 0 };
  } else {
    // raw_b64: the body's bytes in another charset (the inbox's charset), as Gmail stores them.
    base.payload.body = { size: m.body.length, data: m.raw_b64 ? Buffer.from(m.raw_b64, 'base64').toString('base64url') : b64url(m.body) };
  }
  return base;
}

function modeFor(target) {
  return modes[target] || modes.all || null;
}

function modeAnswer(target) {
  const m = modeFor(target);
  if (!m) return null;
  if (m.mode === 'offline') return { http: 503, body: { status: 503, error: 'CraftBot integration bridge is unavailable' } };
  if (m.mode === 'not_connected') return { http: 424, body: { error: "Integration 'gmail' not connected (no credentials)" } };
  if (m.mode === 'http_error') return { http: 502, body: { error: 'Proxy error: ' + (m.message || 'timeout') } };
  if (m.mode === 'error') return { http: 200, body: { status: 200, data: { status: 'error', message: m.message || 'Failed: the provider refused the request.' } } };
  if (m.mode === 'google_error') return { http: 200, body: { status: 500, data: { error: { code: 500, message: m.message || 'Backend Error', status: 'INTERNAL' } } } };
  return null;
}

const ok = (data) => ({ http: 200, body: { status: 200, data } });
const google = (code, message) => ({ http: 200, body: { status: code, data: { error: { code, message, status: code === 404 ? 'NOT_FOUND' : 'INVALID_ARGUMENT' } } } });

function gmail(method, rawUrl, body) {
  const u = new URL(rawUrl, 'https://www.googleapis.com');
  const path = u.pathname;
  const p = '/gmail/v1/users/me/';
  if (!path.startsWith(p)) return google(404, 'Not Found');
  const rest = path.slice(p.length);
  if (method === 'GET' && rest === 'profile') {
    return modeAnswer('profile') || ok({ emailAddress: ADDRESS(), messagesTotal: messages.size, threadsTotal: threads.size, historyId: String(1000 + seq) });
  }
  if (method === 'POST' && rest === 'messages/send') {
    const m = modes.send_after ? null : modeAnswer('send');
    if (m) return m;
    const d = decodeRaw(body && body.raw);
    if (d.problems.length > 0) {
      record('rejected.jsonl', { at: new Date().toISOString(), problems: d.problems });
      return google(400, 'Invalid message: ' + d.problems.join('; '));
    }
    const to = header(d.headers, 'To');
    const r = rules();
    if ((r.send_error_to || []).some((x) => to.toLowerCase().indexOf(String(x).toLowerCase()) >= 0)) {
      record('failed.jsonl', { at: new Date().toISOString(), to });
      return google(400, r.send_error_message || 'Invalid To header');
    }
    const threadId = body.threadId ? String(body.threadId) : '';
    if (threadId !== '' && !threads.has(threadId)) return google(404, 'Requested entity was not found.');
    const id = nextId();
    const tid = threadId !== '' ? threadId : id;
    // Gmail keeps the Message-ID an API send carries; it makes one when there is none.
    const headers = header(d.headers, 'Message-ID') !== '' ? d.headers : d.headers.concat([{ name: 'Message-ID', value: '<CAmock' + id + '@mail.gmail.com>' }]);
    addMessage({ id, threadId: tid, labelIds: ['SENT'], internalDate: Date.now(), headers, body: d.body, mime: 'text/plain' });
    record('sent.jsonl', {
      at: new Date().toISOString(),
      id,
      threadId: tid,
      thread_given: threadId,
      from: decodeWords(header(d.headers, 'From')),
      to: decodeWords(to),
      subject: decodeWords(header(d.headers, 'Subject')),
      subject_raw: header(d.headers, 'Subject'),
      in_reply_to: header(d.headers, 'In-Reply-To'),
      references: header(d.headers, 'References'),
      message_id: header(headers, 'Message-ID'),
      body: d.body,
      attachments: d.attachments,
      raw_bytes: d.raw_bytes,
    });
    if (modes.send_after && modes.send_after.mode === 'timeout') return { http: 502, body: { status: 502, error: 'Proxy error: timeout' } };
    return ok({ id, threadId: tid, labelIds: ['SENT'] });
  }
  let mm = /^messages\/([^/]+)$/.exec(rest);
  if (method === 'GET' && mm) {
    const format = u.searchParams.get('format') || 'full';
    const m = modeAnswer(format === 'full' ? 'full' : 'metadata');
    if (m) return m;
    const msg = messages.get(decodeURIComponent(mm[1]));
    if (!msg) return google(404, 'Requested entity was not found.');
    return ok(format === 'full' ? fullOf(msg) : metaOf(msg, u.searchParams.getAll('metadataHeaders')));
  }
  mm = /^threads\/([^/]+)$/.exec(rest);
  if (method === 'GET' && mm) {
    const m = modeAnswer('thread');
    if (m) return m;
    const tid = decodeURIComponent(mm[1]);
    if (!threads.has(tid)) return google(404, 'Requested entity was not found.');
    const wanted = u.searchParams.getAll('metadataHeaders');
    return ok({ id: tid, historyId: String(1000 + seq), messages: threads.get(tid).map((id) => metaOf(messages.get(id), wanted)) });
  }
  if (method === 'GET' && rest === 'messages') {
    const m = modeAnswer('search');
    if (m) return m;
    const q = u.searchParams.get('q') || '';
    const max = Number(u.searchParams.get('maxResults') || 100);
    const from = /from:\(([^)]*)\)/.exec(q);
    const emails = from ? from[1].split(/\s+OR\s+/).map((s) => s.trim().toLowerCase()).filter(Boolean) : [];
    const newer = /newer_than:(\d+)d/.exec(q);
    const minMs = newer ? Date.now() - Number(newer[1]) * 86400000 : 0;
    const notSent = /-in:sent/.test(q);
    const onlySent = /(^|\s)in:sent/.test(q);
    const after = /after:(\d+)/.exec(q);
    const afterMs = after ? Number(after[1]) * 1000 : 0;
    const rfc = /rfc822msgid:(\S+)/.exec(q);
    const hits = [...messages.values()].filter((x) => {
      if (notSent && x.labelIds.includes('SENT')) return false;
      if (onlySent && !x.labelIds.includes('SENT')) return false;
      if (x.internalDate < minMs) return false;
      if (afterMs > 0 && x.internalDate <= afterMs) return false;
      if (rfc && header(x.headers, 'Message-ID').replace(/^<|>$/g, '') !== rfc[1].replace(/^<|>$/g, '')) return false;
      if (emails.length > 0) {
        const f = header(x.headers, 'From').toLowerCase();
        if (!emails.some((e) => f.indexOf(e) >= 0)) return false;
      }
      return true;
    });
    return ok({ messages: hits.slice(0, max).map((x) => ({ id: x.id, threadId: x.threadId })), resultSizeEstimate: hits.length });
  }
  return google(404, 'Not Found');
}

/* ------------------------------------------------------------- the mock inbox */

function inbox(b) {
  const kind = String(b.kind || 'human');
  let threadId = String(b.thread_id || '');
  if (!b.off_thread && (threadId === '' || !threads.has(threadId))) return { http: 400, body: { error: 'thread_id must name a thread of the mailbox (or off_thread: true)' } };
  const id = nextId();
  if (b.off_thread) threadId = id;
  const prev = !b.off_thread ? messages.get(threads.get(threadId).slice(-1)[0]) : null;
  const first = !b.off_thread ? messages.get(threads.get(threadId)[0]) : null;
  const subject = b.subject || (first ? 'Re: ' + decodeWords(header(first.headers, 'Subject')) : 'Hello');
  const fromEmail = String(b.from || 'someone@example.com');
  const headers = [];
  if (kind === 'bounce') {
    headers.push({ name: 'From', value: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>' });
    headers.push({ name: 'X-Failed-Recipients', value: fromEmail });
    headers.push({ name: 'Content-Type', value: 'multipart/report; report-type=delivery-status; boundary="0000mockboundary"' });
    headers.push({ name: 'Subject', value: 'Delivery Status Notification (Failure)' });
  } else {
    headers.push({ name: 'From', value: b.from_name ? '"' + b.from_name + '" <' + fromEmail + '>' : fromEmail });
    headers.push({ name: 'Subject', value: subject });
    headers.push({ name: 'Content-Type', value: kind === 'html' ? 'multipart/alternative; boundary="mockalt"' : 'text/plain; charset="UTF-8"' });
    if (kind === 'auto') headers.push({ name: 'Auto-Submitted', value: 'auto-replied' });
  }
  headers.push({ name: 'To', value: b.to || ADDRESS() });
  headers.push({ name: 'Date', value: new Date().toUTCString() });
  headers.push({ name: 'Message-ID', value: '<mock-' + id + '@' + (fromEmail.split('@')[1] || 'example.com') + '>' });
  if (prev) headers.push({ name: 'In-Reply-To', value: header(prev.headers, 'Message-ID') });
  for (const [k, v] of Object.entries(b.headers || {})) headers.push({ name: k, value: String(v) });
  if (b.charset) headers.find((h) => h.name === 'Content-Type').value = 'text/plain; charset="' + b.charset + '"';
  const body = String(b.body || (kind === 'bounce' ? 'Address not found: ' + fromEmail : kind === 'auto' ? 'I am out of the office until Monday.' : 'Thanks for reaching out.'));
  const m = addMessage({ charset: b.charset || '', raw_b64: b.raw_b64 || '', id, threadId, labelIds: Array.isArray(b.labels) ? b.labels : ['INBOX', 'UNREAD'], internalDate: Date.now() - Number(b.hours_ago || 0) * 3600000, headers, body, mime: kind === 'bounce' ? 'multipart/report' : kind === 'html' ? 'text/html' : 'text/plain' });
  return { http: 200, body: { id: m.id, threadId: m.threadId } };
}

/* ----------------------------------------------------------------- server */

function readBody(req) {
  return new Promise((res) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => res(s));
  });
}

const server = createServer(async (req, res) => {
  const send = (code, body) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const url = new URL(req.url, 'http://127.0.0.1');
  const raw = req.method === 'POST' ? await readBody(req) : '';
  let body = {};
  try {
    body = raw === '' ? {} : JSON.parse(raw);
  } catch {
    return send(400, { error: 'Invalid JSON body' });
  }
  if (url.pathname === '/__mock/health') return send(200, { ok: true, fixtures, out, address: ADDRESS() });
  if (url.pathname === '/__mock/sent') return send(200, { sent: lines('sent.jsonl'), failed: lines('failed.jsonl'), rejected: lines('rejected.jsonl') });
  if (url.pathname === '/__mock/fires') return send(200, { fires: lines('fires.jsonl') });
  if (url.pathname === '/__mock/calls') {
    const by = {};
    for (const c of calls) by[c.route] = (by[c.route] || 0) + 1;
    return send(200, { count: calls.length, by, calls: calls.slice(-200) });
  }
  if (url.pathname === '/__mock/mailbox') return send(200, { messages: [...messages.values()], threads: Object.fromEntries(threads) });
  if (url.pathname === '/__mock/reset' && req.method === 'POST') {
    modes = {};
    calls = [];
    messages = new Map();
    threads = new Map();
    for (const f of ['sent.jsonl', 'failed.jsonl', 'rejected.jsonl', 'fires.jsonl']) writeFileSync(join(out, f), '');
    snapshot();
    return send(200, { ok: true });
  }
  if (url.pathname === '/__mock/mode' && req.method === 'POST') {
    const target = String(body.target || 'all');
    if (!body.mode || body.mode === 'ok') delete modes[target];
    else modes[target] = { mode: body.mode, message: body.message || '' };
    return send(200, { ok: true, modes });
  }
  if (url.pathname === '/mock/inbox' && req.method === 'POST') {
    const r = inbox(body);
    return send(r.http, r.body);
  }
  // Everything below is the bridge itself: counted (the demo gate test reads the count).
  calls.push({ at: new Date().toISOString(), route: req.method + ' ' + url.pathname, url: body.url || '', method: body.method || '' });
  const auth = String(req.headers.authorization || '');
  if (auth !== 'Bearer ' + TOKEN) return send(401, { error: 'Unauthorized' });
  if (url.pathname === '/api/integrations/proxy' && req.method === 'POST') {
    if (!body.integration || !body.url) return send(400, { error: 'Missing required fields: integration, url' });
    if (body.integration !== 'gmail') return send(403, { error: "This app is not permitted to use '" + body.integration + "'" });
    if (!String(body.url).startsWith('/') || String(body.url).startsWith('//')) return send(403, { error: "Destination not permitted for 'gmail'" });
    const r = gmail(String(body.method || 'GET').toUpperCase(), String(body.url), body.body || null);
    return send(r.http, r.body);
  }
  if (url.pathname === '/api/bridge/agent_request' && req.method === 'POST') {
    record('fires.jsonl', { at: new Date().toISOString(), request_id: body.request_id || '', trigger: body.trigger || '' });
    return send(200, { ok: true });
  }
  return send(404, { error: 'Not found' });
});

// A new process has an empty mailbox: its records start empty too.
for (const f of ['sent.jsonl', 'failed.jsonl', 'rejected.jsonl', 'fires.jsonl']) writeFileSync(join(out, f), '');
server.listen(port, '127.0.0.1', () => console.log('mock bridge on http://127.0.0.1:' + port + ' (fixtures ' + fixtures + ', records ' + out + ')'));
