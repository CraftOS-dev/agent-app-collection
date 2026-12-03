/// <reference path="../pb_data/types.d.ts" />
/**
 * Post-visit feedback (BUILD_SPEC 0.4 and 2.3, phase2-contract 1).
 *
 * Every sale (not training) gets a feedback row with an unguessable token
 * when its check closes; the receipt, the e-receipt and the post-visit
 * message carry its link (#/p/feedback/<token>). The public page asks for a
 * score from 1 to 5 in one tap and an optional comment.
 *
 * Review requests never gate (Google's policy, the FTC, the UK DMCC Act):
 * the outlet's public review links are on the same page before and after a
 * score, for every score and for guests who never answer; nothing in the
 * settings can hide them, and no reward is tied to a public review. A low
 * score (at or under the owner's mark, 3 by default) ALSO goes privately to
 * the manager on duty, and, when the owner switched it on, your AI agent
 * drafts a recovery (guest_recovery), which a person sends (proposed, capped).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/** lib_guests.onCheckClosed: the feedback row of a sale (one per sale; a re-closed check updates its guest). */
function forSale(app, sale, checkRec, guest) {
  const util = u();
  let f = util.findOne(app, 'feedback', 'check = {:c}', { c: sale.check });
  if (f === null) {
    f = util.newRecord(app, 'feedback');
    f.set('token', util.token(24));
    f.set('score', 0);
    f.set('recovery_status', 'none');
    f.set('recovery', {});
    f.set('agent_asks', {});
    if (sale.check) f.set('check', sale.check);
  }
  f.set('outlet', sale.outlet);
  f.set('sale', sale.id);
  f.set('day', sale.day);
  f.set('table_label', util.clip(sale.table_label || '', 40));
  f.set('staff_name', util.clip(sale.staff_name || '', 120));
  if (guest !== null && guest !== undefined) f.set('guest', guest.id);
  app.save(f);
  return f;
}

function lowAt(app) {
  return L('lib_messaging').optionsOf(L('lib_messaging').row(app)).low_at;
}

function view(app, f) {
  const util = u();
  const g = f.getString('guest') !== '' ? util.byId(app, 'guests', f.getString('guest')) : null;
  const o = util.byId(app, 'outlets', f.getString('outlet'));
  return {
    id: f.id,
    outlet: f.getString('outlet'),
    outlet_name: o ? o.getString('name') : '',
    guest: f.getString('guest'),
    guest_name: g && !g.getBool('deleted') ? g.getString('name') : '',
    guest_phone: g && !g.getBool('deleted') ? g.getString('phone') : '',
    check: f.getString('check'),
    sale: f.getString('sale'),
    day: f.getString('day'),
    score: f.getInt('score'),
    comment: f.getString('comment'),
    answered_at: f.getString('answered_at'),
    asked_at: f.getString('asked_at'),
    low: f.getBool('low'),
    alerted: f.getBool('alerted'),
    recovery_status: f.getString('recovery_status'),
    recovery: util.jsonOf(f, 'recovery', {}) || {},
    table_label: f.getString('table_label'),
    staff_name: f.getString('staff_name'),
    ask: L('lib_agent').view(f, 'guest_recovery'),
    created: f.getString('created'),
  };
}

function ref(ctx, id) {
  const util = u();
  const f = util.byId(ctx.app, 'feedback', util.req({ feedback: id }, 'feedback'));
  if (f === null) throw util.fail(404, 'No feedback ' + id + '. Run feedback.list.', 'not_found');
  L('lib_outlets').mustSee(ctx, f.getString('outlet'));
  return f;
}

/* ------------------------------------------------------------- public */

function byToken(app, token) {
  const util = u();
  const t = String(token || '').trim();
  const f = t.length >= 16 ? util.findOne(app, 'feedback', 'token = {:t}', { t: t }) : null;
  if (f === null) throw util.fail(404, 'This feedback link is not known.', 'not_found');
  return f;
}

/** What the public page shows: the place, the score given (0 = none yet), and the public review links, always. */
function publicView(app, f) {
  const util = u();
  const o = util.byId(app, 'outlets', f.getString('outlet'));
  const answered = f.getString('answered_at') !== '';
  const editable = !answered || Date.now() - Date.parse(f.getString('answered_at').replace(' ', 'T')) < 24 * 3600000;
  return {
    business: L('lib_settings').row(app).getString('business_name'),
    outlet: o ? o.getString('name') : '',
    city: o ? o.getString('city') : '',
    day: f.getString('day'),
    score: f.getInt('score'),
    comment: f.getString('comment'),
    answered: answered,
    editable: editable,
    links: L('lib_reach').publicLinks(app, f.getString('outlet')),
    // The page reads in the outlet's language and way of writing.
    locale: o ? o.getString('locale') : '',
    timezone: o ? o.getString('timezone') : '',
    currency: o ? o.getString('currency') : '',
    language: L('lib_i18n').outletLanguage(o),
  };
}

/** feedback.public: the feedback page by its token (no sign-in). */
function publicOp(ctx, p) {
  return publicView(ctx.app, byToken(ctx.app, u().req(p, 'token')));
}

/** The manager on duty at the outlet (a manager switched in on a device there), else the members who run reach for it. */
function managersOf(app, outletId) {
  const util = u();
  const auth = L('lib_auth');
  const cut = new Date(Date.now() - 12 * 3600000).toISOString();
  const onDuty = util.rows(
    app,
    "SELECT DISTINCT st.member AS member, st.role AS role FROM staff_sessions ss JOIN devices d ON d.id = ss.device JOIN staff st ON st.id = ss.staff WHERE ss.ended = '' AND ss.last_active > {:c} AND d.outlet = {:o} AND st.member != ''",
    { member: '', role: '' },
    { o: outletId, c: cut },
  );
  const out = [];
  for (const r of onDuty) {
    const role = util.byId(app, 'roles', r.role);
    if (role !== null && auth.limitsOfRole(role).approve === true) out.push(r.member);
  }
  if (out.length > 0) return out;
  for (const m of util.findMany(app, 'members', "status = 'active'", 'created', 0)) {
    const role = util.byId(app, 'roles', m.getString('role'));
    const lv = auth.levelsOfRole(role);
    if (auth.rank(lv.reach || 'none') < auth.rank('edit')) continue;
    const outs = util.jsonOf(m, 'outlets', []) || [];
    const owner = role !== null && role.getString('code') === 'owner';
    if (!owner && outs.length > 0 && outs.indexOf(outletId) < 0) continue;
    out.push(m.id);
  }
  return out;
}

/** A low score: a private note to the manager on duty (once), and your AI agent asked for a recovery when switched on. */
function alertLow(app, f) {
  const util = u();
  if (f.getBool('alerted')) return;
  const o = util.byId(app, 'outlets', f.getString('outlet'));
  const g = f.getString('guest') !== '' ? util.byId(app, 'guests', f.getString('guest')) : null;
  const who = g !== null && !g.getBool('deleted') ? g.getString('name') : 'A guest';
  L('lib_notify').notify(app, managersOf(app, f.getString('outlet')), {
    kind: 'feedback',
    title: who + ' scored ' + f.getInt('score') + ' of 5' + (o ? ' at ' + o.getString('name') : ''),
    body: util.clip(f.getString('comment'), 600),
    link: '#/reach?tab=feedback&feedback=' + f.id,
    ref: 'feedback|' + f.id,
    facts: [{ type: 'number', label: 'Score', value: f.getInt('score'), unit: 'of 5' }].concat(f.getString('table_label') !== '' ? [{ type: 'text', label: 'Table', value: f.getString('table_label') }] : []),
  });
  f.set('alerted', true);
  app.save(f);
  if (g !== null && L('lib_agent').automatic(app, 'recovery_on_low')) {
    try {
      L('lib_agent').ask(app, f, 'guest_recovery', { source: 'recovery_on_low', defer: true });
    } catch (err) {
      console.error('[ro] guest_recovery ask failed:', err);
    }
  }
}

/** feedback.answer: the guest's score (1 to 5, one tap) and an optional comment; a change is allowed for 24 hours. */
function answerOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const f = byToken(app, util.req(p, 'token'));
  const pv = publicView(app, f);
  if (!pv.editable) throw util.fail(409, 'Thank you: this feedback is already in.', 'answered');
  const score = util.int(p, 'score', 0, 1, 5);
  if (score === 0 && f.getInt('score') === 0) throw util.fail(400, 'score is 1 to 5.', 'missing_param', { param: 'score' });
  if (score > 0) f.set('score', score);
  if (util.has(p, 'comment')) f.set('comment', util.clip(util.text(p, 'comment', 2000, ''), 2000));
  if (f.getString('answered_at') === '') f.set('answered_at', util.nowIso());
  const low = f.getInt('score') <= lowAt(app);
  f.set('low', low);
  app.save(f);
  if (f.getString('guest') !== '') {
    const g = util.byId(app, 'guests', f.getString('guest'));
    if (g !== null && !g.getBool('deleted')) L('lib_guests').retag(app, g);
  }
  if (low) alertLow(app, f);
  L('lib_events').emit(ctx, 'feedback.received', { feedback: f.id, outlet: f.getString('outlet'), score: f.getInt('score'), low: low });
  ctx.auditInfo = { collection: 'feedback', record: f.id, outlet: f.getString('outlet'), summary: 'Feedback: ' + f.getInt('score') + ' of 5' };
  return publicView(app, app.findRecordById('feedback', f.id));
}

/* ------------------------------------------------------------- people */

function monday(dayText) {
  const util = u();
  const wd = util.weekday(dayText);
  return util.dayAdd(dayText, -((wd + 6) % 7));
}

/** feedback.list: answered feedback with the score trend (12 weeks), the counts, and the rows (filter all, low, comments, open). */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const where = ["answered_at != ''"];
  const bind = {};
  const o = util.str(p, 'outlet', '');
  if (o !== '') {
    const rec = L('lib_outlets').ref(app, o);
    L('lib_outlets').mustSee(ctx, rec.id);
    where.push('outlet = {:o}');
    bind.o = rec.id;
  } else {
    const sc = L('lib_auth').scope(ctx);
    if (sc.length > 0) where.push('outlet IN (' + sc.map((x, i) => ((bind['s' + i] = x), '{:s' + i + '}')).join(',') + ')');
  }
  const today = util.today(app);
  const from = util.day(p, 'from', util.dayAdd(today, -29));
  const to = util.day(p, 'to', today);
  const base = where.join(' AND ');
  const sum = util.one(
    app,
    'SELECT COUNT(*) AS n, CAST(COALESCE(ROUND(AVG(score) * 100), 0) AS INTEGER) AS avg100, CAST(COALESCE(SUM(CASE WHEN low THEN 1 ELSE 0 END), 0) AS INTEGER) AS low FROM feedback WHERE ' + base + ' AND day >= {:f} AND day <= {:t}',
    { n: 0, avg100: 0, low: 0 },
    Object.assign({ f: from, t: to }, bind),
  );
  const asked = util.one(app, "SELECT COUNT(*) AS n FROM feedback WHERE day >= {:f} AND day <= {:t}" + (bind.o ? ' AND outlet = {:o}' : ''), { n: 0 }, Object.assign({ f: from, t: to }, bind));
  const open = util.one(app, "SELECT COUNT(*) AS n FROM feedback WHERE " + base + " AND low = TRUE AND recovery_status IN ('none', 'drafted')", { n: 0 }, bind);
  const start = monday(util.dayAdd(today, -7 * 11));
  const weeks = [];
  for (let i = 0; i < 12; i++) weeks.push({ week: util.dayAdd(start, i * 7), count: 0, avg: null, low: 0 });
  for (const r of util.rows(app, 'SELECT day, score, low FROM feedback WHERE ' + base + ' AND day >= {:st}', { day: '', score: 0, low: false }, Object.assign({ st: start }, bind))) {
    const i = Math.floor(util.daysBetween(start, r.day) / 7);
    if (i < 0 || i > 11) continue;
    const w = weeks[i];
    w.avg = ((w.avg || 0) * w.count + r.score) / (w.count + 1);
    w.count++;
    if (r.low) w.low++;
  }
  for (const w of weeks) if (w.avg !== null) w.avg = Math.round(w.avg * 100) / 100;
  const filter = util.oneOf(p, 'filter', ['all', 'low', 'comments', 'open'], 'all');
  const rw = [base, 'day >= {:f}', 'day <= {:t}'];
  if (filter === 'low') rw.push('low = TRUE');
  if (filter === 'comments') rw.push("comment != ''");
  if (filter === 'open') rw.push("low = TRUE AND recovery_status IN ('none', 'drafted')");
  const pg = util.page(p, 60, 500);
  const ids = util.rows(app, 'SELECT id FROM feedback WHERE ' + rw.join(' AND ') + ' ORDER BY answered_at DESC LIMIT ' + pg.limit + ' OFFSET ' + pg.offset, { id: '' }, Object.assign({ f: from, t: to }, bind));
  return {
    from: from,
    to: to,
    low_at: lowAt(app),
    summary: { answered: sum.n, avg_score: sum.n > 0 ? sum.avg100 / 100 : null, low: sum.low, asked: asked.n, response_pct: asked.n > 0 ? Math.round((sum.n * 100) / asked.n) : null, open_low: open.n },
    trend: weeks,
    rows: ids.map((r) => view(app, app.findRecordById('feedback', r.id))),
  };
}

/** feedback.get: one feedback with the guest, the visit and the recovery. */
function getOp(ctx, p) {
  const app = ctx.app;
  const f = ref(ctx, u().req(p, 'feedback'));
  const v = view(app, f);
  if (f.getString('guest') !== '') {
    const g = u().byId(app, 'guests', f.getString('guest'));
    if (g !== null && !g.getBool('deleted')) v.guest_profile = L('lib_guests').view(g);
  }
  if (f.getString('sale') !== '') {
    const s = u().byId(app, 'sales', f.getString('sale'));
    if (s !== null) v.visit = { receipt_no: s.getString('receipt_no'), total_minor: s.getInt('total_minor'), currency: s.getString('currency'), lines: (u().jsonOf(s, 'lines', []) || []).map((l) => ({ name: l.name, qty: l.qty })) };
  }
  v.recovery_cap_minor = L('lib_settings').guards(app).recovery_offer_cap_minor;
  return v;
}

/** feedback.ask-recovery: a person asks your AI agent to draft a recovery for a low score. */
function askRecoveryOp(ctx, p) {
  const util = u();
  const f = ref(ctx, util.req(p, 'feedback'));
  if (f.getString('guest') === '') throw util.fail(409, 'This feedback has no guest to reply to.', 'no_guest');
  const r = L('lib_agent').ask(ctx, f, 'guest_recovery', { note: util.text(p, 'note', 2000, ''), defer: true });
  L('lib_audit').note(ctx, { collection: 'feedback', record: f.id, summary: 'Asked your AI agent to draft a recovery' });
  return { feedback: view(ctx.app, ctx.app.findRecordById('feedback', f.id)), asked: r.asked === true, open: r.open === true };
}

/** An offer's amount as the guest reads it: its currency in the outlet's locale ("RM 10.00", "10,00 €"), never a code. */
function offerWords(app, f, minor, currency) {
  const m = L('lib_messaging');
  return m.moneyWords(minor, currency, m.localeOf(app, u().byId(app, 'outlets', f.getString('outlet'))));
}

/** feedback.recovery-draft: the apology (and an offer within the cap) to send to the guest; a person or your AI agent writes it. */
function recoveryDraftOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const f = ref(ctx, util.req(p, 'feedback'));
  if (f.getString('guest') === '') throw util.fail(409, 'This feedback has no guest to reply to.', 'no_guest');
  if (f.getString('recovery_status') === 'sent' || f.getString('recovery_status') === 'resolved') throw util.fail(409, 'This recovery is already ' + f.getString('recovery_status') + '.', 'conflict');
  const message = util.text(p, 'message', 1000, '');
  if (util.squash(message) === '') throw util.fail(400, 'Write the message.', 'missing_param', { param: 'message' });
  const cur = L('lib_settings').row(app).getString('reporting_currency');
  const offer = util.money(p, 'offer', cur) || 0;
  const cap = L('lib_settings').guards(app).recovery_offer_cap_minor;
  if (offer > 0 && ctx.isAgent && (cap === null || offer > cap)) throw util.fail(409, cap === null ? 'No recovery offer cap is set; draft the apology without an offer.' : 'Your offer is over the cap of ' + L('lib_money').format(cap, cur) + '.', 'over_cap', { cap_minor: cap });
  const channel = util.oneOf(p, 'channel', ['sms', 'whatsapp', 'email'], '');
  const g = app.findRecordById('guests', f.getString('guest'));
  const rec = {
    message: message,
    offer_minor: offer,
    offer_name: offer > 0 ? util.text(p, 'offer_name', 80, '') || L('lib_i18n').t(L('lib_i18n').outletLanguage(util.byId(app, 'outlets', f.getString('outlet'))), 'offer.next_visit', { amount: offerWords(app, f, offer, cur) }) : '',
    currency: cur,
    channel: channel !== '' ? channel : g.getString('phone') !== '' ? 'sms' : 'email',
    drafted_at: util.nowIso(),
    by: ctx.isAgent ? 'agent' : 'person',
    by_name: ctx.isAgent ? 'Your AI agent' : ctx.name || '',
  };
  f.set('recovery', rec);
  f.set('recovery_status', 'drafted');
  app.save(f);
  L('lib_audit').note(ctx, { collection: 'feedback', record: f.id, summary: 'Recovery drafted for ' + g.getString('name') });
  return { feedback: view(app, app.findRecordById('feedback', f.id)) };
}

/** Guard for automatic recovery: the offer within the owner's cap. */
function recoveryGuard(ctx, p, guards) {
  const f = u().byId(ctx.app, 'feedback', String(p.feedback || ''));
  const rec = f ? u().jsonOf(f, 'recovery', {}) || {} : {};
  const offer = Number(rec.offer_minor || 0);
  if (offer === 0) return { ok: true, reasons: [] };
  if (guards.recovery_offer_cap_minor === null) return { ok: false, reasons: ['no recovery offer cap is set'] };
  return offer <= guards.recovery_offer_cap_minor ? { ok: true, reasons: [] } : { ok: false, reasons: ['the offer is over the cap'] };
}

function recoveryPreview(ctx, p) {
  const f = u().byId(ctx.app, 'feedback', String(p.feedback || ''));
  if (f === null) return { label: 'Send a recovery message', fields: [] };
  const rec = u().jsonOf(f, 'recovery', {}) || {};
  const g = f.getString('guest') !== '' ? u().byId(ctx.app, 'guests', f.getString('guest')) : null;
  const fields = [
    { name: 'message', before: '', after: rec.message || '' },
    { name: 'channel', before: '', after: rec.channel || '' },
  ];
  if (rec.offer_minor > 0) fields.push({ name: 'offer', before: '', after: offerWords(ctx.app, f, rec.offer_minor, rec.currency) });
  return { label: 'Send a recovery message to ' + (g ? g.getString('name') : 'the guest') + ' (scored ' + f.getInt('score') + ')', target: 'feedback:' + f.id, fields: fields, notes: [], risk: rec.offer_minor > 0 ? 'medium' : 'low' };
}

/** feedback.recovery-send: send the drafted recovery to the guest (and give the offer); proposed when your AI agent asks. */
function recoverySendOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const f = ref(ctx, util.req(p, 'feedback'));
  const rec = util.jsonOf(f, 'recovery', {}) || {};
  if (f.getString('recovery_status') !== 'drafted' || !rec.message) throw util.fail(409, 'Draft the recovery message first.', 'no_draft');
  const g = L('lib_guests').ref(app, f.getString('guest'));
  if (ctx.dryRun === true) return { feedback: view(app, f) };
  const m = L('lib_messaging').send(app, { outlet: f.getString('outlet'), guest: g, channel: rec.channel, purpose: 'feedback', text: rec.message, subject: 'About your visit', ref_collection: 'feedback', ref_id: f.id, by_name: ctx.name || '' });
  if (m.status === 'blocked' || m.status === 'failed') throw util.fail(409, 'Not sent: ' + m.error + (m.error.indexOf('no_consent') === 0 ? '. Call ' + (g.getString('phone') || 'the guest') + ' instead.' : ''), m.error.split(':')[0], { message: m });
  let offer = null;
  if (rec.offer_minor > 0) offer = L('lib_loyalty').grantOffer(app, g, { name: rec.offer_name, kind: 'amount', value_minor: rec.offer_minor, from: 'recovery', days: 60 });
  rec.sent_at = util.nowIso();
  rec.message_id = m.id;
  rec.sent_by = ctx.name || '';
  if (offer) rec.offer_code = offer.code;
  f.set('recovery', rec);
  f.set('recovery_status', 'sent');
  app.save(f);
  L('lib_agent').endAll(app, f, ['guest_recovery'], 'done');
  L('lib_audit').note(ctx, { collection: 'feedback', record: f.id, summary: 'Recovery sent to ' + g.getString('name') + (offer ? ' with ' + offer.name : '') });
  return { feedback: view(app, app.findRecordById('feedback', f.id)), message: m };
}

/** feedback.resolve: the low score is dealt with (called, settled in person); a note says how. */
function resolveOp(ctx, p) {
  const util = u();
  const f = ref(ctx, util.req(p, 'feedback'));
  const rec = util.jsonOf(f, 'recovery', {}) || {};
  rec.resolved_at = util.nowIso();
  rec.resolved_by = ctx.isAgent ? 'Your AI agent' : ctx.name || '';
  rec.note = util.text(p, 'note', 500, '');
  f.set('recovery', rec);
  f.set('recovery_status', 'resolved');
  ctx.app.save(f);
  L('lib_agent').endAll(ctx.app, f, ['guest_recovery'], 'resolved');
  L('lib_audit').note(ctx, { collection: 'feedback', record: f.id, summary: 'Feedback resolved' + (rec.note ? ': ' + util.clip(rec.note, 120) : '') });
  return { feedback: view(ctx.app, ctx.app.findRecordById('feedback', f.id)) };
}

module.exports = {
  forSale: forSale,
  lowAt: lowAt,
  view: view,
  byToken: byToken,
  publicView: publicView,
  publicOp: publicOp,
  managersOf: managersOf,
  alertLow: alertLow,
  answerOp: answerOp,
  listOp: listOp,
  getOp: getOp,
  askRecoveryOp: askRecoveryOp,
  recoveryDraftOp: recoveryDraftOp,
  recoveryGuard: recoveryGuard,
  recoveryPreview: recoveryPreview,
  recoverySendOp: recoverySendOp,
  resolveOp: resolveOp,
};
