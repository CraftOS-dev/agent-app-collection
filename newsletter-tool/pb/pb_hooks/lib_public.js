/// <reference path="../pb_data/types.d.ts" />
/**
 * The public pages under /nl/: what recipients and visitors reach through
 * the web address (and what this computer shows locally). Nothing here
 * reveals the list: every page works from a private token or shows only
 * what the newsletter publishes.
 *
 *   GET  /nl/ping                     the public-address check
 *   GET  /nl/u/{token}                unsubscribe page (asks for one click)
 *   POST /nl/u/{token}                unsubscribe (also RFC 8058 one-click from mail apps)
 *   POST /nl/u/{token}/again          subscribe again from that page
 *   GET  /nl/s   POST /nl/s           the signup page and form (also the embed form's target)
 *   GET  /nl/c/{token}  POST          confirm a signup (double opt-in; a click, never the GET)
 *   GET  /nl/i/{id}/{file}            an image
 *   GET  /nl/o/{token}.gif            open pixel (when open counting is on)
 *   GET  /nl/l/{token}/{n}            a link, counted, then redirected
 *   GET  /nl/w   /nl/w/{slug}         the web copies of issues
 */

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function S() {
  return require(`${__hooks}/lib_settings.js`);
}

function esc(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A small self-contained page in the newsletter's colours. */
function page(title, body) {
  const st = S().row($app);
  const d = S().brand(st);
  const name = st.getString('newsletter_name') || st.getString('sender_name') || 'Newsletter';
  const font = require(`${__hooks}/lib_render.js`).FONT_STACK[d.font];
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>' +
    esc(title) +
    ' · ' +
    esc(name) +
    '</title><style>' +
    '*{box-sizing:border-box}body{margin:0;background:' +
    d.background +
    ';color:' +
    d.text +
    ';font:16px/1.55 ' +
    font +
    ';}main{max-width:520px;margin:48px auto;padding:0 16px}' +
    '.card{background:' +
    d.content +
    ';border-radius:' +
    d.radius +
    'px;padding:32px;box-shadow:0 1px 2px rgba(0,0,0,.06)}' +
    '.brand{font-weight:700;font-size:15px;color:' +
    d.heading +
    ';margin-bottom:18px;text-align:center}h1{font-size:24px;line-height:1.25;margin:0 0 12px;color:' +
    d.heading +
    '}p{margin:0 0 14px}' +
    'label{display:block;font-size:14px;font-weight:600;margin:14px 0 6px}input[type=email],input[type=text]{width:100%;font:inherit;padding:11px 12px;border:1px solid rgba(0,0,0,.18);border-radius:' +
    Math.min(d.radius, 10) +
    'px;background:#fff;color:#111}' +
    'button{font:inherit;font-weight:600;cursor:pointer;border:0;border-radius:' +
    Math.min(d.radius, 24) +
    'px;background:' +
    d.button +
    ';color:' +
    d.button_text +
    ';padding:12px 22px;margin-top:18px}button.plain{background:transparent;color:' +
    d.link +
    ';padding:0;margin-top:8px;text-decoration:underline}' +
    '.muted{opacity:.7;font-size:14px}.hp{position:absolute;left:-5000px}a{color:' +
    d.link +
    '}ul.issues{list-style:none;padding:0;margin:0}ul.issues li{padding:12px 0;border-top:1px solid rgba(0,0,0,.08)}ul.issues time{display:block;font-size:13px;opacity:.65}' +
    '</style></head><body><main><div class="brand">' +
    esc(name) +
    '</div><div class="card">' +
    body +
    '</div></main></body></html>'
  );
}

function html(e, status, title, body) {
  e.response.header().set('Cache-Control', 'no-store');
  e.response.header().set('Referrer-Policy', 'no-referrer');
  e.response.header().set('X-Frame-Options', 'SAMEORIGIN');
  return e.html(status, page(title, body));
}

function maskEmail(email) {
  const at = email.indexOf('@');
  if (at < 1) return email;
  return email.charAt(0) + '•••' + email.slice(at);
}

function formBody(e) {
  try {
    return e.requestInfo().body || {};
  } catch {
    return {};
  }
}

/* ---------------------------------------------------------- the check */

function ping(e) {
  const code = String(e.request.url.query().get('code') || '');
  const want = $app.store().get('nl.pingcode') || '';
  if (code !== '' && code === want) return e.string(200, 'newsletter-ok ' + code);
  return e.string(200, 'newsletter-ok');
}

/* -------------------------------------------------------- unsubscribing */

function sendOf(token) {
  if (!/^[A-Za-z0-9]{16,40}$/.test(token)) return null;
  return U().byToken($app, 'sends', token);
}

function unsubPage(e) {
  const token = e.request.pathValue('token');
  if (token === 'test') return html(e, 200, 'Unsubscribe', '<h1>Unsubscribe</h1><p>This is the unsubscribe page your readers see. In a test email nothing changes.</p>');
  const sub = require(`${__hooks}/lib_subscribers.js`).byToken($app, token);
  if (!sub) return html(e, 404, 'Link not found', '<h1>This link has expired</h1><p>Reply to any email from us and we will take you off the list.</p>');
  const email = maskEmail(sub.getString('email'));
  if (sub.getString('status') !== 'subscribed' && sub.getString('status') !== 'pending') {
    return html(e, 200, 'Unsubscribed', '<h1>You are unsubscribed</h1><p>' + esc(email) + ' will not get any more emails from us.</p><form method="post" action="/nl/u/' + esc(token) + '/again"><button class="plain" type="submit">Subscribe again</button></form>');
  }
  return html(e, 200, 'Unsubscribe', '<h1>Unsubscribe?</h1><p>' + esc(email) + ' will stop getting these emails.</p><form method="post" action="/nl/u/' + esc(token) + '"><button type="submit">Unsubscribe</button></form>');
}

function unsubscribe(e) {
  const g = require(`${__hooks}/lib_guard.js`);
  if (!g.allow(e, 'unsub', 30, 600)) return e.string(429, 'Too many requests');
  const token = e.request.pathValue('token');
  const Subs = require(`${__hooks}/lib_subscribers.js`);
  const sub = Subs.byToken($app, token);
  const oneClick = String(formBody(e)['List-Unsubscribe'] || '') === 'One-Click';
  if (!sub) return oneClick ? e.string(200, 'ok') : html(e, 404, 'Link not found', '<h1>This link has expired</h1><p>Reply to any email from us and we will take you off the list.</p>');
  Subs.unsubscribeRec($app, sub, { reason: oneClick ? 'Unsubscribed from their mail app' : 'Unsubscribed with the link in an email', send: sendOf(token), by: 'reader' });
  U().pulse($app, 'reader', '');
  if (oneClick) return e.string(200, 'ok');
  return html(e, 200, 'Unsubscribed', '<h1>You are unsubscribed</h1><p>' + esc(maskEmail(sub.getString('email'))) + ' will not get any more emails from us.</p><form method="post" action="/nl/u/' + esc(token) + '/again"><button class="plain" type="submit">That was a mistake, subscribe me again</button></form>');
}

function again(e) {
  const g = require(`${__hooks}/lib_guard.js`);
  if (!g.allow(e, 'unsub', 30, 600)) return e.string(429, 'Too many requests');
  const u = U();
  const sub = require(`${__hooks}/lib_subscribers.js`).byToken($app, e.request.pathValue('token'));
  if (!sub) return html(e, 404, 'Link not found', '<h1>This link has expired</h1>');
  // Only someone who unsubscribed themselves comes back this way (not bounces or complaints).
  if (sub.getString('status') === 'unsubscribed') {
    sub.set('status', 'subscribed');
    sub.set('confirmed_at', u.pbTime());
    sub.set('consent', 'Subscribed again from the unsubscribe page');
    $app.save(sub);
    require(`${__hooks}/lib_events.js`).log($app, 'resubscribed', { subscriber: sub.id, detail: 'From the unsubscribe page', by: 'reader' });
    u.pulse($app, 'reader', '');
  }
  return html(e, 200, 'Subscribed', '<h1>Welcome back</h1><p>You will get our next email.</p>');
}

/* ------------------------------------------------------------- signups */

function signupForm(msg) {
  const st = S().row($app);
  const f = S().form(st);
  const name = st.getString('newsletter_name') || st.getString('sender_name') || 'our newsletter';
  return (
    '<h1>' +
    esc(f.heading || 'Subscribe to ' + name) +
    '</h1>' +
    (f.text || st.getString('about') ? '<p>' + esc(f.text || st.getString('about')) + '</p>' : '') +
    (msg ? '<p class="muted">' + esc(msg) + '</p>' : '') +
    '<form method="post" action="/nl/s"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email">' +
    (f.ask_name ? '<label for="first_name">First name</label><input id="first_name" name="first_name" type="text" autocomplete="given-name">' : '') +
    '<div class="hp" aria-hidden="true"><label>Leave empty<input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>' +
    '<button type="submit">' +
    esc(f.button || 'Subscribe') +
    '</button></form>'
  );
}

function signupPage(e) {
  return html(e, 200, 'Subscribe', signupForm(''));
}

/**
 * A signup. With double opt-in (and a way to send the confirmation) the
 * person is pending until they click the link in the email; otherwise they
 * are subscribed and get the welcome email.
 */
function signup(e) {
  const u = U();
  const g = require(`${__hooks}/lib_guard.js`);
  if (!g.allow(e, 'signup', 8, 600)) return html(e, 429, 'Slow down', '<h1>Too many tries</h1><p>Please wait a few minutes and try again.</p>');
  const body = formBody(e);
  const st = S().row($app);
  const f = S().form(st);
  if (String(body.website || '') !== '') return html(e, 200, 'Thanks', '<h1>Thanks!</h1><p>' + esc(f.success) + '</p>');
  const email = String(body.email || '')
    .trim()
    .toLowerCase();
  if (!u.isEmail(email)) return html(e, 400, 'Subscribe', signupForm('Please enter a valid email address.'));
  const Subs = require(`${__hooks}/lib_subscribers.js`);
  const Send = require(`${__hooks}/lib_send.js`);
  const Mail = require(`${__hooks}/lib_mail.js`);
  const ch = Mail.channel($app);
  const canConfirm = st.getBool('double_opt_in') && S().publicBase(st) !== '' && ch && ch.kind !== 'agent';
  const first = String(body.first_name || '').trim().slice(0, 100);
  const existing = Subs.byEmail($app, email);
  const ref = String(e.request.header.get('Referer') || '').slice(0, 200);
  if (existing && existing.getString('status') === 'subscribed') {
    return html(e, 200, 'Subscribed', '<h1>You are already subscribed</h1><p>Look out for our next email.</p>');
  }
  if (existing && (existing.getString('status') === 'bounced' || existing.getString('status') === 'complained')) {
    // Never reveal that; never re-add automatically.
    return html(e, 200, 'Thanks', '<h1>Thanks!</h1><p>' + esc(canConfirm ? f.success : f.success_direct) + '</p>');
  }
  let rec;
  if (existing) {
    rec = existing;
    if (first && rec.getString('first_name') === '') rec.set('first_name', first);
  } else {
    const r = Subs.upsert($app, { email: email, first_name: first, tags: f.tags, source: 'form', status: canConfirm ? 'pending' : 'subscribed', consent: 'Signed up on the form' + (ref ? ' (' + ref + ')' : ''), event_detail: 'Signed up on the form' }, 'reader');
    rec = r.rec;
  }
  if (canConfirm) {
    if (rec.getString('status') !== 'pending') {
      rec.set('status', 'pending');
      $app.save(rec);
    }
    const res = Send.sendConfirm($app, rec);
    u.pulse($app, 'reader', '');
    if (!res.ok) return html(e, 200, 'Thanks', '<h1>Almost there</h1><p>We could not send the confirmation email just now. Please try again later.</p>');
    return html(e, 200, 'Check your inbox', '<h1>Check your inbox</h1><p>' + esc(f.success) + '</p>');
  }
  if (rec.getString('status') !== 'subscribed') {
    rec.set('status', 'subscribed');
    rec.set('confirmed_at', u.pbTime());
    rec.set('consent', 'Signed up on the form');
    $app.save(rec);
    require(`${__hooks}/lib_events.js`).log($app, existing ? 'resubscribed' : 'confirmed', { subscriber: rec.id, detail: 'Signed up on the form', by: 'reader' });
  }
  Send.queueWelcome($app, rec);
  u.pulse($app, 'reader', '');
  return html(e, 200, 'Subscribed', '<h1>You are subscribed</h1><p>' + esc(f.success_direct) + '</p>');
}

function confirmPage(e) {
  const token = e.request.pathValue('token');
  const sub = require(`${__hooks}/lib_subscribers.js`).byToken($app, token);
  if (!sub) return html(e, 404, 'Link not found', '<h1>This link has expired</h1><p>Sign up again to get a new one.</p>');
  if (sub.getString('status') === 'subscribed') return html(e, 200, 'Subscribed', '<h1>You are subscribed</h1><p>Look out for our next email.</p>');
  return html(e, 200, 'Confirm', '<h1>Confirm your subscription</h1><p>' + esc(maskEmail(sub.getString('email'))) + '</p><form method="post" action="/nl/c/' + esc(token) + '"><button type="submit">Yes, subscribe me</button></form>');
}

function confirm(e) {
  const g = require(`${__hooks}/lib_guard.js`);
  if (!g.allow(e, 'confirm', 20, 600)) return e.string(429, 'Too many requests');
  const u = U();
  const sub = require(`${__hooks}/lib_subscribers.js`).byToken($app, e.request.pathValue('token'));
  if (!sub) return html(e, 404, 'Link not found', '<h1>This link has expired</h1><p>Sign up again to get a new one.</p>');
  if (sub.getString('status') === 'pending' || sub.getString('status') === 'unsubscribed') {
    sub.set('status', 'subscribed');
    sub.set('confirmed_at', u.pbTime());
    sub.set('consent', (sub.getString('consent') || 'Signed up on the form') + '; confirmed by email ' + new Date().toISOString().slice(0, 10));
    $app.save(sub);
    require(`${__hooks}/lib_events.js`).log($app, 'confirmed', { subscriber: sub.id, detail: 'Clicked the confirmation link', by: 'reader' });
    require(`${__hooks}/lib_send.js`).queueWelcome($app, sub);
    u.pulse($app, 'reader', '');
  }
  return html(e, 200, 'Subscribed', '<h1>You are subscribed</h1><p>' + esc(S().form(S().row($app)).success_direct) + '</p>');
}

/* ------------------------------------------------------ opens and clicks */

const GIF = [71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255, 33, 249, 4, 1, 0, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59];

function opened(e) {
  const u = U();
  const token = String(e.request.pathValue('token') || '').replace(/\.gif$/, '');
  try {
    const send = sendOf(token);
    if (send) {
      const now = u.pbTime();
      const first = send.getString('opened_at') === '';
      $app.db().newQuery('UPDATE sends SET opened_at = CASE WHEN opened_at = \'\' OR opened_at IS NULL THEN {:t} ELSE opened_at END, open_count = COALESCE(open_count, 0) + 1 WHERE id = {:id}').bind({ t: now, id: send.id }).execute();
      if (first) {
        $app.db().newQuery('UPDATE issues SET open_count = COALESCE(open_count, 0) + 1 WHERE id = {:id}').bind({ id: send.getString('issue') }).execute();
        if (send.getString('subscriber')) {
          $app.db().newQuery('UPDATE subscribers SET last_opened_at = {:t}, open_count = COALESCE(open_count, 0) + 1 WHERE id = {:id}').bind({ t: now, id: send.getString('subscriber') }).execute();
          require(`${__hooks}/lib_events.js`).log($app, 'opened', { subscriber: send.getString('subscriber'), issue: send.getString('issue'), send: send.id });
        }
      }
    }
  } catch (err) {
    console.error('[newsletter] open count failed:', err);
  }
  e.response.header().set('Cache-Control', 'no-store, private');
  return e.blob(200, 'image/gif', GIF);
}

function clicked(e) {
  const u = U();
  const token = e.request.pathValue('token');
  const n = parseInt(e.request.pathValue('n'), 10);
  const send = sendOf(token);
  if (!send) return html(e, 404, 'Link not found', '<h1>This link has expired</h1>');
  const issue = u.byId($app, 'issues', send.getString('issue'));
  const links = issue ? u.getJson(issue, 'links') || [] : [];
  const url = links[n];
  if (!url || !/^https?:\/\//i.test(url)) return html(e, 404, 'Link not found', '<h1>This link has expired</h1>');
  try {
    const now = u.pbTime();
    const first = send.getString('clicked_at') === '';
    $app.db().newQuery('UPDATE sends SET clicked_at = CASE WHEN clicked_at = \'\' OR clicked_at IS NULL THEN {:t} ELSE clicked_at END, click_count = COALESCE(click_count, 0) + 1 WHERE id = {:id}').bind({ t: now, id: send.id }).execute();
    if (first) $app.db().newQuery('UPDATE issues SET click_count = COALESCE(click_count, 0) + 1 WHERE id = {:id}').bind({ id: send.getString('issue') }).execute();
    // A click is an open too (images may be off).
    // Counted everywhere an open is: the send, the issue, the person and their timeline.
    if (send.getString('opened_at') === '') {
      $app.db().newQuery('UPDATE sends SET opened_at = {:t}, open_count = COALESCE(open_count, 0) + 1 WHERE id = {:id}').bind({ t: now, id: send.id }).execute();
      $app.db().newQuery('UPDATE issues SET open_count = COALESCE(open_count, 0) + 1 WHERE id = {:id}').bind({ id: send.getString('issue') }).execute();
      if (send.getString('subscriber')) {
        $app.db().newQuery('UPDATE subscribers SET last_opened_at = {:t}, open_count = COALESCE(open_count, 0) + 1 WHERE id = {:id}').bind({ t: now, id: send.getString('subscriber') }).execute();
        require(`${__hooks}/lib_events.js`).log($app, 'opened', { subscriber: send.getString('subscriber'), issue: send.getString('issue'), send: send.id });
      }
    }
    if (send.getString('subscriber')) {
      $app.db().newQuery('UPDATE subscribers SET last_clicked_at = {:t}, click_count = COALESCE(click_count, 0) + 1 WHERE id = {:id}').bind({ t: now, id: send.getString('subscriber') }).execute();
    }
    require(`${__hooks}/lib_events.js`).log($app, 'clicked', { subscriber: send.getString('subscriber'), issue: send.getString('issue'), send: send.id, url: url });
  } catch (err) {
    console.error('[newsletter] click count failed:', err);
  }
  return e.redirect(302, url);
}

/* ------------------------------------------------------------ web copies */

function webIssue(e) {
  const u = U();
  const slug = e.request.pathValue('slug');
  const rec = u.findOne($app, 'issues', "slug = {:s} && web = true && (status = 'sent' || status = 'stopped' || status = 'sending')", { s: slug });
  if (!rec) return html(e, 404, 'Not found', '<h1>This issue is not online</h1><p><a href="/nl/w">See all issues</a></p>');
  const Send = require(`${__hooks}/lib_send.js`);
  const base = S().publicBase(S().row($app));
  const ctx = Send.context($app, rec, { mode: base ? 'public' : 'app', preview: true });
  ctx.unsub_mailbox = '';
  ctx.base = '';
  const r = Send.renderFor($app, ctx, null, 'preview');
  e.response.header().set('Cache-Control', 'public, max-age=300');
  return e.html(200, r.html.replace('</body>', '<p style="text-align:center;font:14px system-ui;margin:0 0 40px"><a href="/nl/w">All issues</a> &middot; <a href="/nl/s">Subscribe</a></p></body>'));
}

function webIndex(e) {
  const u = U();
  const rows = $app.findRecordsByFilter('issues', "web = true && slug != '' && (status = 'sent' || status = 'stopped')", '-sent_at', 200, 0);
  const items = rows.map((r) => '<li><a href="/nl/w/' + esc(r.getString('slug')) + '">' + esc(r.getString('subject') || 'Untitled issue') + '</a><time>' + esc(u.iso(r.getString('sent_at')).slice(0, 10)) + '</time></li>');
  return html(e, 200, 'All issues', '<h1>All issues</h1>' + (items.length ? '<ul class="issues">' + items.join('') + '</ul>' : '<p>Nothing published yet.</p>') + '<p><a href="/nl/s">Subscribe</a></p>');
}

module.exports = { ping: ping, unsubPage: unsubPage, unsubscribe: unsubscribe, again: again, signupPage: signupPage, signup: signup, confirmPage: confirmPage, confirm: confirm, opened: opened, clicked: clicked, webIssue: webIssue, webIndex: webIndex, page: page };
