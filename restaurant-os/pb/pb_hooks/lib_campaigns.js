/// <reference path="../pb_data/types.d.ts" />
/**
 * Campaigns (BUILD_SPEC 2.3 and 8, phase2-contract 1): a message to an
 * audience of guests on one channel.
 *
 *   audience   segments from guest fields: a preset (everyone, regulars,
 *              first-timers, lapsed, birthdays, VIP, happy) narrowed by staff
 *              tags, visits, the last visit, spend and the outlet visited
 *   consent    only guests who granted marketing consent on the channel; the
 *              others are counted, never messaged; a guest messaged with
 *              marketing in the last `gap_days` days is skipped
 *   cost       the price per message (Messaging) times the recipients, before
 *              anything is sent, against the monthly budget cap (Settings,
 *              your AI agent's guards): over the cap a campaign is refused
 *   send       now or at a time; the minute job writes the messages (consent
 *              read again then) and lib_messaging delivers them
 *
 * Your AI agent drafts (campaigns.save, allowed); sending is proposed
 * (campaigns.send): the Inbox shows the recipients and the cost. A person
 * sends directly.
 */

const PRESETS = ['everyone', 'regulars', 'first_timers', 'lapsed', 'birthdays', 'vip', 'happy'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function M() {
  return L('lib_messaging');
}

/* ------------------------------------------------------------ audience */

/** A clean audience object (refuses unknown keys). */
function readAudience(raw) {
  const util = u();
  const a = raw || {};
  util.keysOnly(a, ['preset', 'tags', 'visits_min', 'visits_max', 'last_visit_within', 'last_visit_over', 'spend_min_minor', 'outlet_only', 'lapsed_days'], 'audience');
  const out = { preset: PRESETS.indexOf(a.preset) >= 0 ? a.preset : 'everyone' };
  if (Array.isArray(a.tags) && a.tags.length > 0) out.tags = a.tags.map((t) => util.clip(util.squash(t), 40)).filter((t) => t !== '');
  for (const k of ['visits_min', 'visits_max', 'last_visit_within', 'last_visit_over', 'spend_min_minor', 'lapsed_days']) {
    if (a[k] === undefined || a[k] === null || a[k] === '') continue;
    const n = Number(a[k]);
    if (!Number.isInteger(n) || n < 0) throw util.fail(400, 'audience.' + k + ' is a whole number.', 'invalid_param', { param: 'audience' });
    out[k] = n;
  }
  if (a.outlet_only === true) out.outlet_only = true;
  return out;
}

/**
 * Who a campaign reaches now: { matched, eligible: [guest records],
 * blocked_no_consent, no_address, recent }.
 */
function audienceOf(app, outletId, channel, audience) {
  const util = u();
  const a = audience || { preset: 'everyone' };
  const today = util.today(app);
  const where = ['deleted = FALSE', "merged_into = ''"];
  const bind = {};
  if (a.preset === 'regulars') where.push('visits >= ' + L('lib_guests').REGULAR_AT);
  if (a.preset === 'first_timers') where.push('visits = 1');
  if (a.preset === 'lapsed') {
    where.push('visits >= 2', "last_visit != ''", 'last_visit < {:lapsed}');
    bind.lapsed = util.dayAdd(today, -(a.lapsed_days || 60));
  }
  if (a.preset === 'vip') where.push('vip = TRUE');
  if (a.preset === 'happy') where.push("auto_tags LIKE '%\"happy\"%'");
  if (a.preset === 'birthdays') where.push("birthday != ''");
  (a.tags || []).forEach((t, i) => {
    where.push('tags LIKE {:tag' + i + "} ESCAPE '\\'");
    bind['tag' + i] = '%"' + String(t).replace(/[\\%_]/g, (c) => '\\' + c) + '"%';
  });
  if (a.visits_min !== undefined) where.push('visits >= ' + a.visits_min);
  if (a.visits_max !== undefined) where.push('visits <= ' + a.visits_max);
  if (a.last_visit_within !== undefined) {
    where.push('last_visit >= {:within}');
    bind.within = util.dayAdd(today, -a.last_visit_within);
  }
  if (a.last_visit_over !== undefined) {
    where.push("last_visit != ''", 'last_visit <= {:over}');
    bind.over = util.dayAdd(today, -a.last_visit_over);
  }
  if (a.spend_min_minor !== undefined) where.push('spend_minor >= ' + a.spend_min_minor);
  if (a.outlet_only === true && outletId) {
    where.push('outlets LIKE {:ol}');
    bind.ol = '%"' + outletId + '"%';
  }
  const rows = util.rows(app, 'SELECT id, phone, email, birthday, consent FROM guests WHERE ' + where.join(' AND '), { id: '', phone: '', email: '', birthday: '', consent: '' }, bind);
  const gap = M().optionsOf(M().row(app)).gap_days;
  const recent = {};
  if (gap > 0) {
    const since = new Date(Date.now() - gap * 86400000).toISOString().replace('T', ' ');
    for (const r of util.rows(app, "SELECT DISTINCT guest FROM messages WHERE purpose = 'marketing' AND status IN ('sent', 'queued') AND created >= {:s} AND guest != ''", { guest: '' }, { s: since })) recent[r.guest] = true;
  }
  const out = { matched: 0, eligible: [], blocked_no_consent: 0, no_address: 0, recent: 0 };
  for (const r of rows) {
    if (a.preset === 'birthdays') {
      const d = L('lib_guests').daysUntil(today, r.birthday);
      if (d === null || d > 30) continue;
    }
    out.matched++;
    const addr = channel === 'email' ? r.email : r.phone;
    if (addr === '') {
      out.no_address++;
      continue;
    }
    let c = {};
    try {
      c = JSON.parse(r.consent || '{}') || {};
    } catch {
      c = {};
    }
    if (c[channel + ':marketing'] !== 'granted') {
      out.blocked_no_consent++;
      continue;
    }
    if (recent[r.id]) {
      out.recent++;
      continue;
    }
    out.eligible.push(r.id);
  }
  return out;
}

/** Recipients, cost, budget and the rule problems of a campaign as it stands. */
function estimate(app, c) {
  const outlet = M().outletRec(app, c.outlet);
  const aud = audienceOf(app, c.outlet, c.channel, c.audience);
  const words = M().render(app, { outlet: outlet, channel: c.channel, purpose: 'marketing', text: c.body, subject: c.subject, guest: null, vars: { first_name: 'Sam', name: 'Sam', day: c.day || '' } });
  const cost = M().costOf(app, outlet, c.channel, 'marketing', words.segments);
  const total = cost.per_message_minor === null ? null : cost.per_message_minor * aud.eligible.length;
  const b = M().budget(app);
  const sameCur = b.currency === cost.currency;
  const over = b.cap_minor !== null && (total === null ? aud.eligible.length > 0 && c.channel !== 'email' : sameCur && total > b.left_minor);
  return {
    matched: aud.matched,
    recipients: aud.eligible.length,
    blocked_no_consent: aud.blocked_no_consent,
    no_address: aud.no_address,
    recent: aud.recent,
    per_message_minor: cost.per_message_minor,
    cost_minor: total,
    currency: cost.currency,
    segments: words.segments,
    preview: words.text,
    subject: words.subject,
    problems: words.problems,
    budget: b,
    over_budget: over,
    ready: M().ready(app, c.channel),
  };
}

/**
 * Everything campaigns.send would refuse, in the order it checks, with the
 * same codes (blockers), whether it can be sent now (can_send), and why a
 * cost is not known (cost_note). e: an estimate; c: the plain campaign.
 */
function blockersOf(app, c, e) {
  const chan = c.channel === 'email' ? 'email' : c.channel === 'sms' ? 'SMS' : 'WhatsApp';
  const out = [];
  if (c.status !== undefined && ['draft', 'scheduled'].indexOf(c.status) < 0) out.push({ code: 'conflict', message: 'This campaign is ' + c.status + '.' });
  if (u().squash(String(c.body || '')) === '') out.push({ code: 'no_message', message: 'Write the message first.' });
  for (const x of e.problems || []) out.push({ code: x.code, message: x.message });
  if (e.recipients === 0) out.push({ code: 'no_recipients', message: 'Nobody in this audience agreed to ' + c.channel + ' offers' + (e.recent > 0 ? ' or everyone got one in the last days' : '') + ' (' + e.blocked_no_consent + ' without consent, ' + e.no_address + ' without an address).' });
  if (!e.ready) out.push({ code: 'no_provider', message: 'Set up ' + chan + ' in Messaging first (an owner, in Settings).' });
  if (e.over_budget) out.push({ code: 'budget_cap', message: e.cost_minor === null ? 'Set a price per message in Messaging: a budget cap is on.' : 'This campaign costs ' + L('lib_money').format(e.cost_minor, e.currency) + '; ' + L('lib_money').format(e.budget.left_minor, e.budget.currency) + " of this month's budget is left." });
  let note = '';
  if (e.cost_minor === null) note = c.channel === 'email' ? 'Email has no price per message here, so no cost is shown.' : 'No price per ' + chan + ' message is set in Messaging for this outlet, so the cost is not known' + (e.budget && e.budget.cap_minor !== null ? ' and a budget cap refuses the send until it is set' : '') + '.';
  return { blockers: out, can_send: out.length === 0, cost_note: note };
}

/* ---------------------------------------------------------------- views */

function counts(app, id) {
  const out = { queued: 0, sent: 0, failed: 0, blocked: 0, cost_minor: 0 };
  for (const r of u().rows(app, 'SELECT status, COUNT(*) AS n, CAST(COALESCE(SUM(cost_minor), 0) AS INTEGER) AS cost FROM messages WHERE campaign = {:c} GROUP BY status', { status: '', n: 0, cost: 0 }, { c: id })) {
    out[r.status] = r.n;
    if (r.status === 'sent' || r.status === 'queued') out.cost_minor += r.cost;
  }
  return out;
}

function view(app, r, pending) {
  const util = u();
  const o = util.byId(app, 'outlets', r.getString('outlet'));
  const proposal = pending && pending[r.id] ? pending[r.id] : '';
  const status = r.getString('status') === 'draft' && proposal !== '' ? 'proposed' : r.getString('status');
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    outlet_name: o ? o.getString('name') : '',
    currency: o ? o.getString('currency') : '',
    name: r.getString('name'),
    channel: r.getString('channel'),
    audience: util.jsonOf(r, 'audience', { preset: 'everyone' }) || { preset: 'everyone' },
    subject: r.getString('subject'),
    body: r.getString('body'),
    offer: util.jsonOf(r, 'offer', {}) || {},
    status: status,
    schedule_at: r.getString('schedule_at'),
    estimate: util.jsonOf(r, 'estimate', {}) || {},
    sent: counts(app, r.id),
    made_by: r.getString('made_by'),
    made_by_name: r.getString('made_by_name'),
    slow_shift: r.getString('slow_shift'),
    sent_at: r.getString('sent_at'),
    sent_by: r.getString('sent_by'),
    proposal: proposal,
    ask: L('lib_agent').view(r, 'campaign_draft'),
    created: r.getString('created'),
  };
}

function ref(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'campaigns', util.req({ campaign: id }, 'campaign'));
  if (r === null) throw util.fail(404, 'No campaign ' + id + '. Run campaigns.list.', 'not_found');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function plain(app, r) {
  const util = u();
  const ss = r.getString('slow_shift') !== '' ? util.byId(app, 'slow_shifts', r.getString('slow_shift')) : null;
  return { outlet: r.getString('outlet'), channel: r.getString('channel'), audience: util.jsonOf(r, 'audience', { preset: 'everyone' }), body: r.getString('body'), subject: r.getString('subject'), day: ss ? ss.getString('day') : '' };
}

/** campaigns.list: campaigns newest first (status filter), with what was sent. */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const where = [];
  const bind = {};
  const st = util.oneOf(p, 'status', ['all', 'draft', 'scheduled', 'sent', 'cancelled'], 'all');
  if (st !== 'all') {
    where.push('status = {:st}');
    bind.st = st;
  }
  const sc = L('lib_auth').scope(ctx);
  if (sc.length > 0) where.push('(' + sc.map((x, i) => ((bind['s' + i] = x), 'outlet = {:s' + i + '}')).join(' || ') + ')');
  const pg = util.page(p, 50, 300);
  const pending = L('lib_reach').pendingProposals(app, 'campaigns.send', 'campaign');
  const rows = util.findMany(app, 'campaigns', where.length > 0 ? where.join(' && ') : '1=1', '-created', pg.limit + pg.offset, bind).slice(pg.offset);
  let live = 0;
  const out = rows.map((r) => {
    const v = view(app, r, pending);
    // Drafts show who they would reach now (the first 20; a sent campaign keeps its own figures).
    if ((r.getString('status') === 'draft' || r.getString('status') === 'scheduled') && live++ < 20) {
      const e = estimate(app, plain(app, r));
      v.estimate = { recipients: e.recipients, cost_minor: e.cost_minor, currency: e.currency };
    }
    return v;
  });
  return { campaigns: out, budget: M().budget(app) };
}

/** campaigns.get: one campaign with its live estimate (recipients, consent, cost, budget) and the words guests get. */
function getOp(ctx, p) {
  const app = ctx.app;
  const r = ref(ctx, u().req(p, 'campaign'));
  const v = view(app, r, L('lib_reach').pendingProposals(app, 'campaigns.send', 'campaign'));
  const pl = plain(app, r);
  v.live = estimate(app, pl);
  Object.assign(v.live, blockersOf(app, Object.assign({ status: r.getString('status') }, pl), v.live));
  return v;
}

/** campaigns.audience: recipients, consent, cost and budget for a campaign being written (nothing is saved). */
function audienceOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const channel = util.oneOf(p, 'channel', ['sms', 'whatsapp', 'email'], 'sms');
  return estimate(ctx.app, { outlet: outlet.id, channel: channel, audience: readAudience(util.obj(p, 'audience') || {}), body: util.text(p, 'body', 1600, ''), subject: util.text(p, 'subject', 200, '') });
}

/* -------------------------------------------------------------- writes */

/** A new draft campaign (plain code: a slow shift, Draft with agent). */
function draftFor(app, o) {
  const util = u();
  const r = util.newRecord(app, 'campaigns');
  r.set('outlet', o.outlet);
  r.set('name', util.clip(o.name || 'New campaign', 120));
  const chan = ['sms', 'whatsapp', 'email'].filter((c) => M().ready(app, c))[0] || 'sms';
  r.set('channel', o.channel || chan);
  r.set('audience', o.audience || { preset: 'regulars' });
  r.set('body', o.body || '');
  r.set('offer', {});
  r.set('status', 'draft');
  r.set('estimate', {});
  r.set('sent', {});
  r.set('made_by', o.made_by === 'agent' ? 'agent' : 'person');
  r.set('made_by_name', util.clip(o.made_by_name || (o.made_by === 'agent' ? 'Your AI agent' : ''), 120));
  if (o.slow_shift) r.set('slow_shift', o.slow_shift);
  r.set('agent_asks', {});
  app.save(r);
  return r;
}

/** campaigns.save: make or change a draft (name, outlet, channel, audience, message, offer); your AI agent's drafts are allowed. */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.str(p, 'campaign', '');
  let r;
  let created = false;
  if (id !== '') {
    r = ref(ctx, id);
    if (['draft', 'scheduled', 'cancelled'].indexOf(r.getString('status')) < 0) throw util.fail(409, 'This campaign is ' + r.getString('status') + '; make a new one.', 'conflict');
    if (r.getString('status') !== 'draft') r.set('status', 'draft');
  } else {
    const outlet = L('lib_outlets').outletOf(ctx, p);
    r = draftFor(app, { outlet: outlet.id, name: util.text(p, 'name', 120, '') || 'New campaign', made_by: ctx.isAgent ? 'agent' : 'person', made_by_name: ctx.isAgent ? 'Your AI agent' : ctx.name || '' });
    created = true;
  }
  if (util.has(p, 'outlet') && !created) {
    const o = L('lib_outlets').outletOf(ctx, p);
    r.set('outlet', o.id);
  }
  if (util.has(p, 'name')) r.set('name', util.text(p, 'name', 120, '') || 'New campaign');
  if (util.has(p, 'channel')) r.set('channel', util.oneOf(p, 'channel', ['sms', 'whatsapp', 'email'], 'sms'));
  if (util.has(p, 'audience')) {
    const asked = util.obj(p, 'audience') || {};
    const read = readAudience(asked);
    if (asked.preset !== undefined && asked.preset !== read.preset) util.note(ctx, 'audience preset "' + asked.preset + '" is not one of ' + PRESETS.join(', ') + ': it was saved as "' + read.preset + '".');
    r.set('audience', read);
  }
  if (util.has(p, 'subject')) r.set('subject', util.text(p, 'subject', 200, ''));
  if (util.has(p, 'body')) r.set('body', util.text(p, 'body', 1600, ''));
  if (util.has(p, 'offer')) {
    const o = util.obj(p, 'offer') || {};
    util.keysOnly(o, ['name', 'value_minor', 'item'], 'offer');
    r.set('offer', o);
  }
  r.set('schedule_at', '');
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'campaigns', record: r.id, outlet: r.getString('outlet'), summary: (created ? 'Drafted' : 'Changed') + ' the campaign ' + r.getString('name') });
  return { campaign: view(app, app.findRecordById('campaigns', r.id), {}), created: created };
}

/** Undo of your AI agent's draft (Activity): a campaign it made is removed while it is still a draft. */
function undoSave(ctx, x) {
  const util = u();
  const id = x.result && x.result.campaign ? x.result.campaign.id : '';
  const r = util.byId(ctx.app, 'campaigns', id);
  if (r === null || !x.result.created || r.getString('status') !== 'draft') throw util.fail(409, 'Only a new draft that was never sent is taken back.', 'conflict');
  ctx.app.delete(r);
  return { ok: true };
}

/** When a campaign may go out ('' = now), from an ISO time. */
function whenOf(p) {
  const util = u();
  const at = util.str(p, 'at', '');
  if (at === '') return '';
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) throw util.fail(400, 'at is a time, e.g. 2026-11-20T18:00:00+08:00.', 'invalid_param', { param: 'at' });
  if (ms < Date.now() - 60000) throw util.fail(400, 'That time has passed.', 'invalid_param', { param: 'at' });
  return ms <= Date.now() + 60000 ? '' : new Date(ms).toISOString();
}

/** Can this campaign go out now? Throws the reason it cannot (no message, nobody, no provider, a rule, the budget). */
function checkSendable(app, r) {
  const util = u();
  if (['draft', 'scheduled'].indexOf(r.getString('status')) < 0) throw util.fail(409, 'This campaign is ' + r.getString('status') + '.', 'conflict');
  if (util.squash(r.getString('body')) === '') throw util.fail(409, 'Write the message first.', 'no_message');
  const e = estimate(app, plain(app, r));
  if (e.problems.length > 0) throw util.fail(409, e.problems[0].message, e.problems[0].code, { estimate: e });
  if (e.recipients === 0) throw util.fail(409, 'Nobody in this audience agreed to ' + r.getString('channel') + ' offers' + (e.recent > 0 ? ' or everyone got one in the last days' : '') + '.', 'no_recipients', { estimate: e });
  if (!e.ready) throw util.fail(409, 'Set up ' + (r.getString('channel') === 'email' ? 'email' : r.getString('channel') === 'sms' ? 'SMS' : 'WhatsApp') + ' in Messaging first.', 'no_provider', { estimate: e });
  if (e.over_budget) throw util.fail(409, e.cost_minor === null ? 'Set a price per message in Messaging: a budget cap is on.' : 'This campaign costs ' + L('lib_money').format(e.cost_minor, e.currency) + '; ' + L('lib_money').format(e.budget.left_minor, e.budget.currency) + ' of this month\'s budget is left.', 'budget_cap', { estimate: e });
  return e;
}

/** Guard for automatic sending: within the month's budget cap (a cap must be set). */
function sendGuard(ctx, p, guards) {
  const r = u().byId(ctx.app, 'campaigns', String(p.campaign || ''));
  if (r === null) return { ok: false, reasons: ['unknown campaign'] };
  if (guards.campaign_budget_minor_month === null) return { ok: false, reasons: ['no monthly campaign budget is set'] };
  const e = estimate(ctx.app, plain(ctx.app, r));
  return !e.over_budget && e.cost_minor !== null ? { ok: true, reasons: [] } : { ok: false, reasons: ['over the monthly budget'] };
}

function sendPreview(ctx, p) {
  const r = u().byId(ctx.app, 'campaigns', String(p.campaign || ''));
  if (r === null) return { label: 'Send a campaign', fields: [] };
  const e = estimate(ctx.app, plain(ctx.app, r));
  const money = (v) => (v === null ? 'price not set' : L('lib_money').format(v, e.currency));
  return {
    label: 'Send the campaign ' + r.getString('name') + ' to ' + e.recipients + ' guests by ' + r.getString('channel'),
    target: 'campaigns:' + r.id,
    fields: [
      { name: 'recipients', before: '', after: e.recipients },
      { name: 'no consent', before: '', after: e.blocked_no_consent },
      { name: 'cost', before: '', after: money(e.cost_minor) },
      { name: 'budget left', before: '', after: e.budget.cap_minor === null ? 'no cap' : L('lib_money').format(e.budget.left_minor, e.budget.currency) },
      { name: 'message', before: '', after: e.preview },
      { name: 'when', before: '', after: p.at && !Number.isNaN(Date.parse(String(p.at).replace(' ', 'T'))) ? L('lib_outlets').whenWords(ctx.app, r.getString('outlet'), String(p.at)) : 'now' },
    ],
    notes: e.problems.map((x) => x.message),
    risk: e.recipients > 200 ? 'high' : 'medium',
  };
}

/** campaigns.send: send now or at a time (consent, cost and the budget are checked); proposed when your AI agent asks. */
function sendOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = ref(ctx, util.req(p, 'campaign'));
  const e = checkSendable(app, r);
  const at = whenOf(p);
  r.set('status', 'scheduled');
  r.set('schedule_at', at !== '' ? at : util.nowIso());
  r.set('estimate', { recipients: e.recipients, blocked_no_consent: e.blocked_no_consent, no_address: e.no_address, recent: e.recent, cost_minor: e.cost_minor, currency: e.currency, per_message_minor: e.per_message_minor });
  r.set('sent_by', ctx.isAgent ? 'Your AI agent' : ctx.name || '');
  app.save(r);
  if (at === '' && ctx.dryRun !== true) expand(app, app.findRecordById('campaigns', r.id));
  L('lib_agent').endAll(app, r, ['campaign_draft'], 'done');
  L('lib_audit').note(ctx, { collection: 'campaigns', record: r.id, outlet: r.getString('outlet'), summary: (at !== '' ? 'Scheduled' : 'Sent') + ' the campaign ' + r.getString('name') + ' to ' + e.recipients + ' guests' });
  return { campaign: view(app, app.findRecordById('campaigns', r.id), {}), estimate: e };
}

/**
 * Write a due campaign's messages (queued; lib_messaging delivers them):
 * the audience and consent as they are now, stopping at the budget cap.
 */
function expand(app, r) {
  const util = u();
  const c = plain(app, r);
  const aud = audienceOf(app, c.outlet, c.channel, c.audience);
  const outlet = M().outletRec(app, c.outlet);
  const b = M().budget(app);
  let spent = 0;
  let queued = 0;
  let skipped = 0;
  for (const gid of aud.eligible) {
    if (b.cap_minor !== null && c.channel !== 'email') {
      const one = M().costOf(app, outlet, c.channel, 'marketing', 1).per_message_minor;
      if (one === null || spent + one > (b.left_minor || 0)) {
        skipped++;
        continue;
      }
    }
    const m = M().send(app, { outlet: c.outlet, guest: gid, channel: c.channel, purpose: 'marketing', text: c.body, subject: c.subject, vars: { day: c.day }, campaign: r.id, ref_collection: 'campaigns', ref_id: r.id }, { queue: true });
    if (m.status === 'queued') {
      queued++;
      spent += m.cost_minor;
    }
  }
  r.set('status', 'sent');
  r.set('sent_at', util.nowIso());
  r.set('sent', { queued: queued, skipped_budget: skipped, blocked_no_consent: aud.blocked_no_consent, no_address: aud.no_address, recent: aud.recent });
  app.save(r);
  return queued;
}

/** The minute job: scheduled campaigns that are due go out. */
function runDue(app) {
  const util = u();
  const now = new Date().toISOString().replace('T', ' ');
  let n = 0;
  for (const r of util.findMany(app, 'campaigns', "status = 'scheduled' && schedule_at != '' && schedule_at <= {:n}", 'schedule_at', 5, { n: now })) {
    try {
      expand(app, r);
      n++;
    } catch (err) {
      console.error('[ro] campaign ' + r.id + ' failed:', err);
    }
  }
  return n;
}

/** campaigns.cancel: stop a draft or scheduled campaign (messages not yet out are not sent). */
function cancelOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = ref(ctx, util.req(p, 'campaign'));
  if (['draft', 'scheduled', 'sent'].indexOf(r.getString('status')) < 0) throw util.fail(409, 'This campaign is ' + r.getString('status') + '.', 'conflict');
  let stopped = 0;
  for (const m of util.findMany(app, 'messages', "campaign = {:c} && status = 'queued'", '', 0, { c: r.id })) {
    m.set('status', 'blocked');
    m.set('error', 'cancelled');
    m.set('cost_minor', 0);
    app.save(m);
    stopped++;
  }
  r.set('status', 'cancelled');
  app.save(r);
  L('lib_agent').endAll(app, r, ['campaign_draft'], 'cancelled');
  L('lib_audit').note(ctx, { collection: 'campaigns', record: r.id, summary: 'Cancelled the campaign ' + r.getString('name') + (stopped > 0 ? ' (' + stopped + ' messages stopped)' : '') });
  return { campaign: view(app, app.findRecordById('campaigns', r.id), {}), stopped: stopped };
}

/** campaigns.delete: remove a draft or cancelled campaign. */
function deleteOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'campaign'));
  if (['draft', 'cancelled'].indexOf(r.getString('status')) < 0) throw util.fail(409, 'Only a draft or a cancelled campaign is removed.', 'conflict');
  if (ctx.isAgent && r.getString('made_by') !== 'agent') throw util.fail(403, 'Your AI agent removes only the campaigns it drafted; hand this one to a person with inbox.route.', 'not_own');
  if (util.count(ctx.app, 'SELECT COUNT(*) AS n FROM messages WHERE campaign = {:c}', { c: r.id }) > 0) throw util.fail(409, 'Messages went out for this campaign; it stays as a record.', 'conflict');
  for (const s of util.findMany(ctx.app, 'slow_shifts', 'campaign = {:c}', '', 0, { c: r.id })) {
    s.set('campaign', '');
    ctx.app.save(s);
  }
  const name = r.getString('name');
  ctx.app.delete(r);
  L('lib_audit').note(ctx, { collection: 'campaigns', record: p.campaign, summary: 'Removed the campaign ' + name });
  return { removed: true };
}

/** campaigns.ask: Draft with agent: your AI agent writes the campaign (a new draft unless one is named). */
function askOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  let r;
  const id = util.str(p, 'campaign', '');
  if (id !== '') r = ref(ctx, id);
  else {
    const outlet = L('lib_outlets').outletOf(ctx, p);
    r = draftFor(app, { outlet: outlet.id, name: util.text(p, 'name', 120, '') || 'Drafted by your AI agent', made_by: 'agent', slow_shift: util.str(p, 'slow_shift', '') });
    const ss = util.str(p, 'slow_shift', '');
    if (ss !== '') {
      const s = util.byId(app, 'slow_shifts', ss);
      if (s !== null && s.getString('campaign') === '') {
        s.set('campaign', r.id);
        app.save(s);
      }
    }
  }
  if (r.getString('status') !== 'draft') throw util.fail(409, 'This campaign is ' + r.getString('status') + '.', 'conflict');
  const a = L('lib_agent').ask(ctx, r, 'campaign_draft', { note: util.text(p, 'note', 2000, ''), defer: true });
  L('lib_audit').note(ctx, { collection: 'campaigns', record: r.id, summary: 'Asked your AI agent to draft the campaign ' + r.getString('name') });
  return { campaign: view(app, app.findRecordById('campaigns', r.id), {}), asked: a.asked === true, open: a.open === true };
}

/**
 * campaign_draft's line for the person who asked (lib_agent summary): who it
 * goes to, how many and what it costs, and that a person approves sending.
 */
function askResult(ctx, rec) {
  const app = ctx.app;
  const pl = plain(app, rec);
  const e = estimate(app, pl);
  const b = blockersOf(app, Object.assign({ status: rec.getString('status') }, pl), e);
  const cost = e.cost_minor === null ? 'cost not known' : L('lib_money').format(e.cost_minor, e.currency);
  return 'Campaign ' + rec.getString('name') + ' by ' + rec.getString('channel') + ': ' + e.recipients + ' guests with consent (' + e.blocked_no_consent + ' without), ' + cost + '. ' + (b.can_send ? 'Sending waits for your approval in the Inbox.' : 'Not sendable yet: ' + b.blockers.map((x) => x.message).join(' '));
}

module.exports = {
  askResult: askResult,
  blockersOf: blockersOf,
  PRESETS: PRESETS,
  readAudience: readAudience,
  audienceOf: audienceOf,
  estimate: estimate,
  view: view,
  listOp: listOp,
  getOp: getOp,
  audienceOp: audienceOp,
  draftFor: draftFor,
  saveOp: saveOp,
  undoSave: undoSave,
  checkSendable: checkSendable,
  sendGuard: sendGuard,
  sendPreview: sendPreview,
  sendOp: sendOp,
  expand: expand,
  runDue: runDue,
  cancelOp: cancelOp,
  deleteOp: deleteOp,
  askOp: askOp,
};
