/// <reference path="../pb_data/types.d.ts" />
/**
 * Who may reach the app from outside this computer.
 *
 * The app is one person's, on their own machine. When they give it a public
 * address (a tunnel to the app's port, so recipients can click unsubscribe,
 * see hosted images and use the signup form), the requests a tunnel forwards
 * carry the relay's marks (Cloudflare's Cf-* headers, X-Forwarded-For and the
 * like). Such a request may reach only the public pages under /nl/. Everything
 * else (the screens, the operations, the records, realtime) answers 403, so a
 * web address never exposes the list.
 *
 * CraftBot's own share channels (a share link with a secret) publish
 * .tunnel-origin / .lan-origin files in the app folder while open; through
 * those, the toolkit and CraftBot's proxy check the share secret, so this
 * guard steps aside while one is open.
 */

const REMOTE_MARKERS = ['Cf-Ray', 'Cf-Connecting-Ip', 'Cf-Visitor', 'Cdn-Loop', 'X-Forwarded-For', 'X-Forwarded-Host', 'X-Forwarded-Proto', 'Forwarded', 'X-Real-Ip', 'Ngrok-Trace-Id', 'Tailscale-User-Login'];
const LOOPBACK = /^(127\.\d{1,3}\.\d{1,3}\.\d{1,3}|localhost|\[::1\])(:\d+)?$/i;

function header(e, name) {
  try {
    return String(e.request.header.get(name) || '');
  } catch {
    return '';
  }
}

/** True when the request came through a relay or names a host other than this machine. */
function isRemote(e) {
  for (const h of REMOTE_MARKERS) if (header(e, h) !== '') return true;
  let host = '';
  try {
    host = String(e.request.host || '');
  } catch {
    host = '';
  }
  return host !== '' && !LOOPBACK.test(host);
}

function shareOpen() {
  for (const name of ['.tunnel-origin', '.lan-origin']) {
    try {
      const text = toString($os.readFile($filepath.join(__hooks, '..', '..', name))).trim();
      if (text !== '') return true;
    } catch {
      /* not open */
    }
  }
  return false;
}

function pathOf(e) {
  try {
    return String(e.request.url.path || '');
  } catch {
    return '';
  }
}

function guard(e) {
  const path = pathOf(e);
  if (path.indexOf('/nl/') === 0 || path === '/nl') return e.next();
  if (!isRemote(e)) return e.next();
  if (shareOpen()) return e.next();
  if (path.indexOf('/api/') === 0) {
    return e.json(403, { status: 403, message: 'This newsletter app is private. Only its public pages can be reached from outside this computer.' });
  }
  return e.html(403, '<!doctype html><meta charset="utf-8"><title>Private</title><p style="font:16px system-ui;margin:40px">This page is private.</p>');
}

/** The client address of a public request (for rate limits), best effort. */
function clientIp(e) {
  const cf = header(e, 'Cf-Connecting-Ip');
  if (cf !== '') return cf;
  const xff = header(e, 'X-Forwarded-For');
  if (xff !== '') return xff.split(',')[0].trim();
  try {
    return String(e.realIP() || '');
  } catch {
    return '';
  }
}

/**
 * A small per-address rate limit for public writes (signup, unsubscribe):
 * `max` calls per `windowSec` per address and key. Returns false when over.
 */
function allow(e, key, max, windowSec) {
  const store = $app.store();
  const slot = Math.floor(Date.now() / (windowSec * 1000));
  const k = 'nl.rate.' + key + '.' + clientIp(e) + '.' + slot;
  const n = (store.get(k) || 0) + 1;
  store.set(k, n);
  return n <= max;
}

module.exports = { guard: guard, isRemote: isRemote, clientIp: clientIp, allow: allow };
