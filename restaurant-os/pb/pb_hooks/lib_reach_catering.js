/// <reference path="../pb_data/types.d.ts" />
/**
 * Catering and event leads (phase2-contract 1, catering_leads): a request
 * taken on the phone, by your AI agent, or sent from the outlet's public
 * request form (#/p/catering/<outlet slug>). Your AI agent drafts a quote
 * when a person asks (catering_lead), or on every new form request when the
 * owner switched that on. A person replies to the client; your AI agent
 * never contacts them itself.
 */

const STATUSES = ['new', 'quoted', 'won', 'lost'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function view(app, r) {
  const util = u();
  const o = util.byId(app, 'outlets', r.getString('outlet'));
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    outlet_name: o ? o.getString('name') : '',
    name: r.getString('name'),
    phone: r.getString('phone'),
    email: r.getString('email'),
    day: r.getString('day'),
    guests: r.getInt('guests'),
    budget_minor: r.getInt('budget_minor'),
    currency: r.getString('currency'),
    note: r.getString('note'),
    status: r.getString('status'),
    quote: util.jsonOf(r, 'quote', {}) || {},
    source: r.getString('source'),
    guest: r.getString('guest'),
    ask: L('lib_agent').view(r, 'catering_lead'),
    created: r.getString('created'),
  };
}

function ref(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'catering_leads', util.req({ lead: id }, 'lead'));
  if (r === null) throw util.fail(404, 'No lead ' + id + '. Run catering.list.', 'not_found');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

/** Fill a lead from params (shared by the people's form and the public one). */
function fill(app, r, p, outlet) {
  const util = u();
  const G = L('lib_guests');
  if (util.has(p, 'name')) r.set('name', util.clip(util.squash(util.str(p, 'name', '')), 120));
  if (util.has(p, 'phone')) {
    const raw = util.str(p, 'phone', '');
    const ph = G.normPhone(raw, outlet.getString('country'));
    if (raw !== '' && ph === '') throw util.fail(400, 'That phone number does not look right.', 'invalid_param', { param: 'phone' });
    r.set('phone', ph);
  }
  if (util.has(p, 'email')) {
    const raw = util.str(p, 'email', '');
    const em = G.normEmail(raw);
    if (raw !== '' && em === '') throw util.fail(400, 'That is not an email address.', 'invalid_param', { param: 'email' });
    r.set('email', em);
  }
  if (util.has(p, 'day')) r.set('day', util.day(p, 'day', ''));
  if (util.has(p, 'guests')) r.set('guests', util.int(p, 'guests', 0, 0, 100000));
  if (util.has(p, 'budget')) r.set('budget_minor', util.money(p, 'budget', outlet.getString('currency')) || 0);
  if (util.has(p, 'note')) r.set('note', util.text(p, 'note', 2000, ''));
  if (r.getString('name') === '') throw util.fail(400, 'Give the name of the person asking.', 'missing_param', { param: 'name' });
  if (r.getString('phone') === '' && r.getString('email') === '') throw util.fail(400, 'Give a phone number or an email to reply to.', 'missing_param', { param: 'phone' });
}

function newLead(app, outlet, source) {
  const r = u().newRecord(app, 'catering_leads');
  r.set('outlet', outlet.id);
  r.set('currency', outlet.getString('currency'));
  r.set('status', 'new');
  r.set('quote', {});
  r.set('source', source);
  r.set('agent_asks', {});
  return r;
}

/** catering.list: leads newest first (status filter). */
function listOp(ctx, p) {
  const util = u();
  const where = [];
  const bind = {};
  const st = util.oneOf(p, 'status', STATUSES.concat(['all', 'open']), 'all');
  if (st === 'open') where.push("(status = 'new' || status = 'quoted')");
  else if (st !== 'all') {
    where.push('status = {:st}');
    bind.st = st;
  }
  const sc = L('lib_auth').scope(ctx);
  if (sc.length > 0) where.push('(' + sc.map((x, i) => ((bind['s' + i] = x), 'outlet = {:s' + i + '}')).join(' || ') + ')');
  const pg = util.page(p, 50, 300);
  return { leads: util.findMany(ctx.app, 'catering_leads', where.length > 0 ? where.join(' && ') : '1=1', '-created', pg.limit + pg.offset, bind).slice(pg.offset).map((r) => view(ctx.app, r)) };
}

function getOp(ctx, p) {
  return view(ctx.app, ref(ctx, u().req(p, 'lead')));
}

/** catering.add: a request taken by a person or your AI agent (name, phone or email, day, guests, budget, note). */
function addOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const r = newLead(ctx.app, outlet, ctx.isAgent ? 'agent' : 'phone');
  fill(ctx.app, r, p, outlet);
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'catering_leads', record: r.id, outlet: outlet.id, summary: 'Catering request from ' + r.getString('name') });
  return { lead: view(ctx.app, r) };
}

/** catering.update: change a lead, its status (new, quoted, won, lost) or its quote (lines, total, the reply to send). */
function updateOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'lead'));
  const outlet = ctx.app.findRecordById('outlets', r.getString('outlet'));
  fill(ctx.app, r, p, outlet);
  if (util.has(p, 'status')) r.set('status', util.oneOf(p, 'status', STATUSES, r.getString('status')));
  if (util.has(p, 'quote')) {
    const q = util.obj(p, 'quote') || {};
    util.keysOnly(q, ['lines', 'total_minor', 'reply', 'valid_until', 'note'], 'quote');
    const lines = Array.isArray(q.lines)
      ? q.lines.slice(0, 60).map((l, i) => {
          util.keysOnly(l, ['name', 'qty', 'unit_minor', 'item'], 'quote.lines[' + i + ']');
          const qty = Number(l.qty || 1);
          const unit = Number(l.unit_minor || 0);
          if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(unit) || unit < 0) throw util.fail(400, 'quote.lines[' + i + ']: qty above 0 and unit_minor a whole number.', 'invalid_param', { param: 'quote' });
          return { name: util.clip(util.squash(l.name || ''), 120), qty: qty, unit_minor: unit, item: String(l.item || '') };
        })
      : [];
    const total = q.total_minor !== undefined ? Number(q.total_minor) : lines.reduce((a, l) => a + Math.round(l.qty * l.unit_minor), 0);
    if (!Number.isInteger(total) || total < 0) throw util.fail(400, 'quote.total_minor is a whole number of minor units.', 'invalid_param', { param: 'quote' });
    r.set('quote', { lines: lines, total_minor: total, reply: util.clip(String(q.reply || ''), 4000), valid_until: util.isDay(String(q.valid_until || '')) ? q.valid_until : '', note: util.clip(String(q.note || ''), 1000), by: ctx.isAgent ? 'agent' : 'person', at: util.nowIso() });
    if (r.getString('status') === 'new') r.set('status', 'quoted');
  }
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'catering_leads', record: r.id, summary: 'Catering lead ' + r.getString('name') + ': ' + r.getString('status') });
  return { lead: view(ctx.app, r) };
}

/** catering.ask: a person asks your AI agent to draft the quote (catering_lead). */
function askOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'lead'));
  const a = L('lib_agent').ask(ctx, r, 'catering_lead', { note: util.text(p, 'note', 1000, ''), defer: true });
  L('lib_audit').note(ctx, { collection: 'catering_leads', record: r.id, summary: 'Asked your AI agent to quote for ' + r.getString('name') });
  return { lead: view(ctx.app, ctx.app.findRecordById('catering_leads', r.id)), asked: a.asked === true, open: a.open === true };
}

function outletBySlug(app, slug) {
  const util = u();
  const s = String(slug || '').trim();
  const o = s !== '' ? util.findOne(app, 'outlets', 'public_slug = {:s} && active = true', { s: s }) : null;
  if (o === null) throw util.fail(404, 'No such restaurant.', 'not_found');
  return o;
}

/** catering.page: the public request form's outlet (name, currency, the business). */
function pageOp(ctx, p) {
  const o = outletBySlug(ctx.app, u().req(p, 'outlet'));
  return { business: L('lib_settings').row(ctx.app).getString('business_name'), outlet: o.getString('name'), city: o.getString('city'), currency: o.getString('currency'), locale: o.getString('locale'), timezone: o.getString('timezone'), language: L('lib_i18n').outletLanguage(o) };
}

/** catering.submit: a request from the public form (rate-limited per outlet). */
function submitOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = outletBySlug(app, util.req(p, 'outlet'));
  const hour = new Date(Date.now() - 3600000).toISOString().replace('T', ' ');
  if (util.count(app, "SELECT COUNT(*) AS n FROM catering_leads WHERE outlet = {:o} AND source = 'form' AND created >= {:h}", { o: o.id, h: hour }) >= 20) throw util.fail(429, 'Too many requests right now. Please call the restaurant.', 'rate_capped');
  const r = newLead(app, o, 'form');
  fill(app, r, p, o);
  app.save(r);
  ctx.auditInfo = { collection: 'catering_leads', record: r.id, outlet: o.id, summary: 'Catering request from the form: ' + r.getString('name') };
  L('lib_notify').notify(app, L('lib_feedback').managersOf(app, o.id), { kind: 'catering', title: 'Catering request from ' + r.getString('name'), body: util.clip(r.getString('note'), 400), link: '#/reach?tab=catering&lead=' + r.id, ref: 'catering|' + r.id });
  if (L('lib_agent').automatic(app, 'catering_on_submit')) {
    try {
      L('lib_agent').ask(app, r, 'catering_lead', { source: 'catering_on_submit', defer: true });
    } catch (err) {
      console.error('[ro] catering_lead ask failed:', err);
    }
  }
  return { received: true };
}

module.exports = { STATUSES: STATUSES, view: view, listOp: listOp, getOp: getOp, addOp: addOp, updateOp: updateOp, askOp: askOp, pageOp: pageOp, submitOp: submitOp };
