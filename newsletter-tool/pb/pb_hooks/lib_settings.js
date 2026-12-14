/// <reference path="../pb_data/types.d.ts" />
/**
 * The one settings row: who sends, the footer every email carries, the brand
 * every issue starts from, the web address, tracking, double opt-in, the
 * signup form and the welcome email.
 */

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function row(app) {
  const rows = app.findRecordsByFilter('settings', "id != ''", '', 1, 0);
  if (rows.length > 0) return rows[0];
  const rec = new Record(app.findCollectionByNameOrId('settings'));
  rec.set('double_opt_in', true);
  rec.set('brand', {});
  rec.set('form', {});
  app.save(rec);
  return rec;
}

const FORM_DEFAULT = {
  heading: '',
  text: '',
  button: 'Subscribe',
  success: 'Check your inbox to confirm your subscription.',
  success_direct: 'You are subscribed. Thank you!',
  tags: [],
  ask_name: true,
};

function form(rec) {
  const f = U().getJson(rec, 'form') || {};
  const out = {};
  for (const k of Object.keys(FORM_DEFAULT)) out[k] = f[k] !== undefined ? f[k] : FORM_DEFAULT[k];
  if (!Array.isArray(out.tags)) out.tags = [];
  out.ask_name = out.ask_name !== false;
  return out;
}

function brand(rec) {
  return require(`${__hooks}/lib_blocks.js`).design(U().getJson(rec, 'brand') || {});
}

/** The web address when it is set and its last check passed ('' otherwise). */
function publicBase(rec) {
  const url = rec.getString('public_url');
  if (url === '' || rec.getString('public_ok_at') === '') return '';
  return url.replace(/\/+$/, '');
}

/** A free Cloudflare quick-tunnel address: it changes when the tunnel restarts. */
function isTemporary(url) {
  return /^https:\/\/[a-z0-9-]+\.trycloudflare\.com(\/|$)/i.test(String(url || ''));
}

/**
 * Whether what goes into an email may lean on the web address for good:
 * hosted images, counted (rewritten) links and the web-copy link would break
 * in every email already sent once a temporary address changes, so with one
 * images stay inside the email and links go straight to their pages.
 */
function lasting(rec) {
  return publicBase(rec) !== '' && !isTemporary(rec.getString('public_url'));
}

function shape(app, rec) {
  const r = rec || row(app);
  return {
    sender_name: r.getString('sender_name'),
    sender_email: r.getString('sender_email'),
    reply_to: r.getString('reply_to'),
    newsletter_name: r.getString('newsletter_name'),
    about: r.getString('about'),
    org_name: r.getString('organization_name'),
    org_address: r.getString('organization_address'),
    footer_note: r.getString('footer_note'),
    brand: brand(r),
    public_url: r.getString('public_url'),
    public_ok: r.getString('public_ok_at') !== '',
    public_temporary: isTemporary(r.getString('public_url')),
    public_checked_at: U().iso(r.getString('public_ok_at')),
    public_error: r.getString('public_error'),
    tunnel: require(`${__hooks}/lib_tunnel.js`).view(app, r),
    track_opens: r.getBool('track_opens'),
    track_clicks: r.getBool('track_clicks'),
    double_opt_in: r.getBool('double_opt_in'),
    welcome_on: r.getBool('welcome_on'),
    form: form(r),
    auto_check_replies: r.getBool('auto_check_replies'),
    timezone: r.getString('timezone'),
  };
}

/** What the renderer needs to dress every email. */
function renderContext(app) {
  const r = row(app);
  return {
    newsletter_name: r.getString('newsletter_name') || r.getString('sender_name'),
    org_name: r.getString('organization_name'),
    org_address: r.getString('organization_address'),
    footer_note: r.getString('footer_note'),
    sender_name: r.getString('sender_name'),
  };
}

function update(app, e, p) {
  const u = U();
  // Another address than the free one: the tunnel stops first.
  if (u.has(p, 'public_url')) {
    const T = require(`${__hooks}/lib_tunnel.js`);
    const t = T.conf(row(app));
    const next = u.str(p, 'public_url', '').replace(/\/+$/, '');
    if (t.on && next !== t.url) {
      if (next !== '' && !/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[^\s]*)?$/i.test(next)) throw u.fail(400, 'public_url must be an https:// address, e.g. https://news.example.com');
      app.save(T.halt(app).rec);
    }
  }
  if (u.bool(p, 'address_change_seen', false)) require(`${__hooks}/lib_tunnel.js`).seen(app);
  const r = row(app);
  const text = (name, field, max) => {
    if (u.has(p, name)) r.set(field || name, u.str(p, name, '').slice(0, max || 300));
  };
  text('sender_name', 'sender_name', 200);
  if (u.has(p, 'sender_email')) r.set('sender_email', u.email(p, 'sender_email', false));
  if (u.has(p, 'reply_to')) r.set('reply_to', u.email(p, 'reply_to', false));
  text('newsletter_name', 'newsletter_name', 120);
  text('about', 'about', 600);
  text('org_name', 'organization_name', 200);
  text('org_address', 'organization_address', 500);
  text('footer_note', 'footer_note', 500);
  if (u.has(p, 'brand')) {
    const prev = u.getJson(r, 'brand') || {};
    const next = u.obj(p, 'brand', '{"button":"#111111","font":"serif"}') || {};
    r.set('brand', require(`${__hooks}/lib_blocks.js`).design(Object.assign({}, prev, next)));
  }
  for (const k of ['track_opens', 'track_clicks', 'double_opt_in', 'welcome_on', 'auto_check_replies']) {
    if (u.has(p, k)) r.set(k, u.bool(p, k, false));
  }
  if (u.has(p, 'timezone')) r.set('timezone', u.str(p, 'timezone', '').slice(0, 60));
  if (u.has(p, 'form')) {
    const prev = form(r);
    const next = u.obj(p, 'form', '{"heading":"Join the newsletter"}') || {};
    const f = Object.assign({}, prev);
    for (const k of ['heading', 'text', 'button', 'success', 'success_direct']) if (next[k] !== undefined) f[k] = String(next[k]).slice(0, k === 'text' ? 600 : 200);
    if (next.tags !== undefined) f.tags = u.words({ t: next.tags }, 't') || [];
    if (next.ask_name !== undefined) f.ask_name = next.ask_name === true || next.ask_name === 'true';
    r.set('form', f);
  }
  if (u.has(p, 'public_url')) {
    let url = u.str(p, 'public_url', '');
    if (url !== '') {
      if (!/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[^\s]*)?$/i.test(url)) throw u.fail(400, 'public_url must be an https:// address, e.g. https://news.example.com');
      url = url.replace(/\/+$/, '');
    }
    if (url !== r.getString('public_url')) {
      r.set('public_url', url);
      r.set('public_ok_at', '');
      r.set('public_error', '');
    }
  }
  if (r.getString('sender_email') !== '' && !r.getBool('onboarded')) r.set('onboarded', true);
  app.save(r);
  return { settings: shape(app, r) };
}

/**
 * Check the web address: ask it for /nl/ping from here (through the
 * tunnel and back). The answer carries a code only this app knows.
 */
function checkPublic(app) {
  const u = U();
  const r = row(app);
  const url = r.getString('public_url');
  if (url === '') throw u.fail(400, 'Set a web address first (settings.update --public_url https://...)');
  const code = u.token().slice(0, 12);
  app.store().set('nl.pingcode', code);
  let ok = false;
  let error = '';
  try {
    const res = $http.send({ url: url + '/nl/ping?code=' + code, method: 'GET', timeout: 15, headers: { 'user-agent': 'NewsletterTool/2.0 address-check' } });
    const body = res.raw ? toString(res.raw) : '';
    if (res.statusCode === 200 && body.indexOf(code) >= 0) ok = true;
    else if (res.statusCode === 403 && body.indexOf('forbidden_host') >= 0) error = 'The address reaches this app, but the tunnel keeps its own host name. Start it with the host header rewritten to 127.0.0.1 (see the setup steps).';
    else error = 'The address answered ' + res.statusCode + ' instead of this app.';
  } catch (err) {
    const m = String((err && err.message) || err);
    error = /no such host|lookup/i.test(m) ? url + ' does not exist (no such address).' : /timeout|deadline/i.test(m) ? url + ' did not answer within 15 seconds. Is the tunnel running?' : /certificate|x509|tls/i.test(m) ? url + ' has no valid HTTPS certificate.' : /refused/i.test(m) ? url + ' refused the connection. Is the tunnel running?' : 'Could not reach ' + url + '.';
  }
  r.set('public_ok_at', ok ? u.pbTime() : '');
  r.set('public_error', ok ? '' : error);
  app.save(r);
  return { ok: ok, error: error, settings: shape(app, r) };
}

function getOp(app, e) {
  try {
    require(`${__hooks}/lib_tunnel.js`).pump(app, e, false);
  } catch (err) {
    console.error('[newsletter] tunnel pump failed:', err);
  }
  return { settings: shape(app) };
}

/** The Growth screen: signup page, embed code, double opt-in, welcome email, people waiting to confirm, sources. */
function growth(app) {
  const u = U();
  const r = row(app);
  const base = publicBase(r);
  const f = form(r);
  const signup = (base || '') + '/nl/s';
  const embed = base
    ? '<form action="' + base + '/nl/s" method="post" style="display:flex;gap:8px;flex-wrap:wrap;max-width:480px">\n  <input type="email" name="email" placeholder="you@example.com" required style="flex:1;min-width:200px;padding:10px;border:1px solid #ccc;border-radius:6px">\n  <input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-5000px" aria-hidden="true">\n  <button type="submit" style="padding:10px 16px;border:0;border-radius:6px;background:' + brand(r).button + ';color:' + brand(r).button_text + ';font-weight:600;cursor:pointer">' + String(f.button || 'Subscribe').replace(/[<>&"]/g, '') + '</button>\n</form>'
    : '';
  const welcome = u.findOne(app, 'issues', "kind = 'welcome'", {});
  const Mail = require(`${__hooks}/lib_mail.js`);
  const ch = Mail.channel(app);
  const sources = u.rows(app, "SELECT source, COUNT(*) AS n FROM subscribers WHERE status != 'pending' GROUP BY source ORDER BY n DESC", { source: '', n: 0 });
  return {
    public_ok: base !== '',
    public_url: r.getString('public_url'),
    public_temporary: isTemporary(r.getString('public_url')),
    address_changed_at: require(`${__hooks}/lib_tunnel.js`).view(app, r).changed_at,
    signup_url: signup,
    archive_url: (base || '') + '/nl/w',
    embed: embed,
    form: f,
    double_opt_in: r.getBool('double_opt_in'),
    can_confirm: base !== '' && !!ch && ch.kind !== 'agent',
    welcome_on: r.getBool('welcome_on'),
    welcome: welcome ? require(`${__hooks}/lib_issues.js`).shape(app, welcome, false) : null,
    pending: u.count(app, "SELECT COUNT(*) AS n FROM subscribers WHERE status = 'pending'"),
    signups_30d: u.count(app, "SELECT COUNT(*) AS n FROM subscribers WHERE source = 'form' AND joined_at >= {:t}", { t: u.pbTime(Date.now() - 30 * 86400000) }),
    sources: sources.map((s) => ({ source: s.source || 'manual', people: s.n })),
  };
}

module.exports = {
  getOp: getOp,
  growth: growth, row: row, shape: shape, update: update, brand: brand, form: form, publicBase: publicBase, isTemporary: isTemporary, lasting: lasting, renderContext: renderContext, checkPublic: checkPublic };
