/// <reference path="../pb_data/types.d.ts" />
/**
 * Reach, the shared parts (phase2-contract 1): the outlet's public review
 * links for receipts and the feedback page, the receipt's feedback link,
 * slow-shift records, Home's feedback panel, and the unsubscribe page.
 *
 * Contract:
 *   publicLinks(app, outletId) -> [{ platform, name, url }]
 *   noteSlowShift(app, { outlet, day, period, booked_covers, capacity, note? }) -> { slow_shift, created }
 *     Plain code (the bookings module's cron) writes these 48 hours ahead.
 *     The first write of an (outlet, day, period) record makes a draft
 *     campaign and asks your AI agent once (campaign_draft) when the owner
 *     switched "When a slow shift is found" on, and starts the slow-shift
 *     journey when that journey is on. Writing it again changes the figures only.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/** Contract: the outlet's public "leave a review" links, in the owner's order. */
function publicLinks(app, outletId) {
  return u()
    .findMany(app, 'review_sources', "outlet = {:o} && active = true && public_url != ''", 'sort,created', 20, { o: outletId })
    .map((r) => ({ platform: r.getString('platform'), name: r.getString('name'), url: r.getString('public_url') }));
}

/** reach.links: the public review links of an outlet by its public slug (or id). */
function linksOp(ctx, p) {
  const util = u();
  const slug = util.req(p, 'outlet');
  let o = util.findOne(ctx.app, 'outlets', 'public_slug = {:s} && active = true', { s: slug });
  if (o === null) o = util.byId(ctx.app, 'outlets', slug);
  if (o === null) throw util.fail(404, 'No such outlet.', 'not_found');
  return { outlet: o.getString('name'), links: publicLinks(ctx.app, o.id) };
}

/** reach.receipt: for a receipt (by its e-receipt token): the feedback link token and the public review links. */
function receiptOp(ctx, p) {
  const util = u();
  const token = util.req(p, 'token');
  const s = token.length >= 16 ? util.findOne(ctx.app, 'sales', 'token = {:t}', { t: token }) : null;
  if (s === null) throw util.fail(404, 'No such receipt.', 'not_found');
  const f = util.findOne(ctx.app, 'feedback', 'sale = {:s}', { s: s.id });
  return { feedback: f !== null ? f.getString('token') : '', links: publicLinks(ctx.app, s.getString('outlet')) };
}

/** Pending proposals of one op, by the value of one of their params: { <value>: proposal id }. */
function pendingProposals(app, opName, param) {
  const util = u();
  const out = {};
  for (const r of util.rows(app, "SELECT id, items FROM proposals WHERE status = 'pending' AND kind = 'reach'", { id: '', items: '' })) {
    let items = [];
    try {
      items = JSON.parse(r.items || '[]') || [];
    } catch {
      items = [];
    }
    for (const it of items) if (it && it.op === opName && it.state === 'pending' && it.params && it.params[param]) out[String(it.params[param])] = r.id;
  }
  return out;
}

/* ---------------------------------------------------------- slow shifts */

function shiftView(app, r) {
  const util = u();
  const o = util.byId(app, 'outlets', r.getString('outlet'));
  const c = r.getString('campaign') !== '' ? util.byId(app, 'campaigns', r.getString('campaign')) : null;
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    outlet_name: o ? o.getString('name') : '',
    day: r.getString('day'),
    period: r.getString('period'),
    booked_covers: r.getInt('booked_covers'),
    capacity: r.getInt('capacity'),
    fill_pct: r.getFloat('fill_pct'),
    note: r.getString('note'),
    campaign: r.getString('campaign'),
    campaign_status: c ? c.getString('status') : '',
    created: r.getString('created'),
  };
}

/** Contract: note a slow shift (plain code, 48 hours ahead). */
function noteSlowShift(app, o) {
  const util = u();
  const outlet = L('lib_outlets').ref(app, o.outlet);
  const day = String(o.day || '');
  if (!util.isDay(day)) throw util.fail(400, 'day is YYYY-MM-DD.', 'invalid_param', { param: 'day' });
  const period = util.clip(util.squash(o.period || 'Dinner'), 40);
  const booked = Math.max(0, Math.round(Number(o.booked_covers || 0)));
  const cap = Math.max(0, Math.round(Number(o.capacity || 0)));
  let r = util.findOne(app, 'slow_shifts', 'outlet = {:o} && day = {:d} && period = {:p}', { o: outlet.id, d: day, p: period });
  const created = r === null;
  if (created) {
    r = util.newRecord(app, 'slow_shifts');
    r.set('outlet', outlet.id);
    r.set('day', day);
    r.set('period', period);
    r.set('agent_asks', {});
  }
  r.set('booked_covers', booked);
  r.set('capacity', cap);
  r.set('fill_pct', cap > 0 ? Math.round((booked * 1000) / cap) / 10 : 0);
  r.set('note', util.clip(o.note || '', 300));
  app.save(r);
  if (created) {
    if (L('lib_agent').automatic(app, 'campaign_on_slow_shift')) {
      const c = L('lib_campaigns').draftFor(app, { outlet: outlet.id, name: 'Fill ' + period + ' ' + day, slow_shift: r.id, made_by: 'agent' });
      r.set('campaign', c.id);
      app.save(r);
      try {
        L('lib_agent').ask(app, c, 'campaign_draft', { source: 'campaign_on_slow_shift', defer: true });
      } catch (err) {
        console.error('[ro] campaign_draft ask failed:', err);
      }
    }
    L('lib_journeys').onSlowShift(app, r);
  }
  return { slow_shift: shiftView(app, app.findRecordById('slow_shifts', r.id)), created: created };
}

/** slow-shifts.list: slow shifts from today on (and the last 7 days), with their campaign. */
function slowShiftsOp(ctx, p) {
  const util = u();
  const from = util.dayAdd(util.today(ctx.app), -7);
  return {
    slow_shifts: util
      .findMany(ctx.app, 'slow_shifts', 'day >= {:f}', 'day,period', 100, { f: from })
      .filter((r) => L('lib_auth').inScope(ctx, r.getString('outlet')))
      .map((r) => shiftView(ctx.app, r)),
  };
}

/* ------------------------------------------------------------- home */

/** reach.summary: Home's feedback panel: the weekly score (8 weeks), answers this week, low scores open, reviews per platform (30 days). */
function summaryOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const bind = {};
  let where = "answered_at != ''";
  const o = util.str(p, 'outlet', '');
  if (o !== '') {
    const rec = L('lib_outlets').ref(app, o);
    L('lib_outlets').mustSee(ctx, rec.id);
    where += ' AND outlet = {:o}';
    bind.o = rec.id;
  }
  const today = util.today(app);
  const wd = util.weekday(today);
  const start = util.dayAdd(util.dayAdd(today, -((wd + 6) % 7)), -49);
  const weeks = [];
  for (let i = 0; i < 8; i++) weeks.push({ week: util.dayAdd(start, i * 7), count: 0, avg: null });
  for (const r of util.rows(app, 'SELECT day, score FROM feedback WHERE ' + where + ' AND day >= {:s}', { day: '', score: 0 }, Object.assign({ s: start }, bind))) {
    const i = Math.floor(util.daysBetween(start, r.day) / 7);
    if (i < 0 || i > 7) continue;
    const w = weeks[i];
    w.avg = ((w.avg || 0) * w.count + r.score) / (w.count + 1);
    w.count++;
  }
  for (const w of weeks) if (w.avg !== null) w.avg = Math.round(w.avg * 100) / 100;
  const open = util.one(app, 'SELECT COUNT(*) AS n FROM feedback WHERE ' + where + " AND low = TRUE AND recovery_status IN ('none', 'drafted')", { n: 0 }, bind).n;
  const since = new Date(Date.now() - 30 * 86400000).toISOString().replace('T', ' ');
  const rv = util.rows(
    app,
    "SELECT platform, COUNT(*) AS n, CAST(COALESCE(ROUND(AVG(rating) * 10), 0) AS INTEGER) AS avg10, CAST(COALESCE(SUM(CASE WHEN reply_status IN ('none', 'drafted') THEN 1 ELSE 0 END), 0) AS INTEGER) AS waiting FROM reviews WHERE posted_at >= {:s}" + (bind.o ? ' AND outlet = {:o}' : '') + ' GROUP BY platform ORDER BY n DESC',
    { platform: '', n: 0, avg10: 0, waiting: 0 },
    Object.assign({ s: since }, bind),
  );
  const total = weeks.reduce((a, w) => a + w.count, 0);
  return { weeks: weeks, answered_8w: total, open_low: open, reviews: rv.map((r) => ({ platform: r.platform, count: r.n, avg: r.avg10 / 10, waiting: r.waiting })), has_data: total > 0 || rv.length > 0 || open > 0 };
}

/* ------------------------------------------------------- unsubscribe */

function guestByUnsub(app, token) {
  const util = u();
  const t = String(token || '').trim();
  const g = t.length >= 16 ? util.findOne(app, 'guests', 'unsub_token = {:t}', { t: t }) : null;
  if (g === null || g.getBool('deleted')) throw util.fail(404, 'This link is not known.', 'not_found');
  return g;
}

function unsubView(app, g) {
  const c = L('lib_guests').consentView(g);
  // The page reads in the language of the outlet the guest last visited, else the business default.
  const o = g.getString('last_outlet') !== '' ? u().byId(app, 'outlets', g.getString('last_outlet')) : null;
  const locale = o !== null ? o.getString('locale') : L('lib_settings').row(app).getString('default_locale');
  return { business: L('lib_settings').row(app).getString('business_name'), first_name: L('lib_guests').firstName(g.getString('name')), locale: locale, timezone: o !== null ? o.getString('timezone') : '', language: L('lib_i18n').outletLanguage(o !== null ? o : L('lib_messaging').outletRec(app, '')), channels: ['email', 'sms', 'whatsapp'].map((ch) => ({ channel: ch, marketing: c[ch].marketing === 'granted' })) };
}

/** unsubscribe.view: the unsubscribe page by its token: which channels still send offers. */
function unsubViewOp(ctx, p) {
  return unsubView(ctx.app, guestByUnsub(ctx.app, u().req(p, 'token')));
}

/** unsubscribe.save: no more marketing (all channels, or one); recorded in the consent ledger at once. */
function unsubSaveOp(ctx, p) {
  const util = u();
  const g = guestByUnsub(ctx.app, util.req(p, 'token'));
  const ch = util.oneOf(p, 'channel', ['all', 'email', 'sms', 'whatsapp'], 'all');
  const list = ch === 'all' ? ['email', 'sms', 'whatsapp'] : [ch];
  for (const c of list) L('lib_guests_consent').setConsent(ctx.app, g, { channel: c, purpose: 'marketing', status: 'revoked', source: 'Unsubscribe link', proof: 'unsubscribe page' });
  ctx.auditInfo = { collection: 'guests', record: g.id, summary: 'Unsubscribed from marketing (' + list.join(', ') + ')' };
  return unsubView(ctx.app, ctx.app.findRecordById('guests', g.id));
}

/** The minute job: due campaigns write their messages, then queued messages go out. */
function minute(app) {
  const c = L('lib_campaigns').runDue(app);
  const m = L('lib_messaging').deliverDue(app);
  return { campaigns: c, messages: m };
}

module.exports = { minute: minute, publicLinks: publicLinks, linksOp: linksOp, receiptOp: receiptOp, pendingProposals: pendingProposals, shiftView: shiftView, noteSlowShift: noteSlowShift, slowShiftsOp: slowShiftsOp, summaryOp: summaryOp, unsubViewOp: unsubViewOp, unsubSaveOp: unsubSaveOp };
