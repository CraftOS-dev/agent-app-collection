/// <reference path="../pb_data/types.d.ts" />
/**
 * Payouts: the statements platforms pay against (CSV), matched to the orders
 * they cover, with the commission each one took against the channel's rate.
 *
 * Import: a person (or your AI agent) gives the CSV and says which column is
 * what (order, day, gross, commission, fees, net); the columns chosen for a
 * channel are offered again when the next file has the same headers. Lines
 * match their order by the platform's order id or number (exact), plain
 * code. Each matched line shows the commission expected from the channel's
 * rate and fee per order, and the difference.
 *
 * Your AI agent (payout_reconcile, fired by "Reconcile" or, with the switch
 * on, once per import): matches what plain code could not, notes
 * differences and disputes, proposes adjustments, and finishes the payout.
 */

const FIELDS = ['order', 'day', 'gross', 'commission', 'fees', 'net'];
const DATE_FORMATS = ['ymd', 'dmy', 'mdy'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function ref(ctx, id) {
  const util = u();
  const rec = util.byId(ctx.app, 'channel_payouts', String(id || ''));
  if (rec === null) throw util.fail(404, 'No payout ' + id + ' (payouts.list).', 'not_found', { param: 'payout' });
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

/* -------------------------------------------------------------- parsing */

/** An amount as written in a statement ("RM 1,234.50", "-12,50", "(3.00)") in minor units. */
function amount(text, currency) {
  let s = String(text === undefined || text === null ? '' : text).trim();
  if (s === '') return 0;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.indexOf('-') >= 0) neg = true;
  s = s.replace(/[^0-9.,]/g, '');
  if (s === '') return 0;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let dec = '';
  if (lastDot >= 0 && lastComma >= 0) dec = lastDot > lastComma ? '.' : ',';
  else if (lastComma >= 0) dec = s.length - lastComma - 1 <= 2 ? ',' : '';
  else if (lastDot >= 0) dec = s.split('.').length === 2 ? '.' : '';
  let whole = s;
  let frac = '';
  if (dec !== '') {
    const at = s.lastIndexOf(dec);
    whole = s.slice(0, at);
    frac = s.slice(at + 1);
  }
  whole = whole.replace(/[.,]/g, '');
  const exp = L('lib_money').exponent(currency);
  const f = (frac + '000000').slice(0, exp);
  const n = Number(whole || '0') * Math.pow(10, exp) + (exp > 0 ? Number(f) : 0);
  const extra = frac.length > exp ? Number(frac.charAt(exp)) : 0;
  const v = Math.round(n + (extra >= 5 ? 1 : 0));
  return neg ? -v : v;
}

/** A day as written ("2026-11-03", "03/11/2026" with the chosen order) as YYYY-MM-DD, '' when unreadable. */
function dayOf(text, fmt) {
  const util = u();
  const s = String(text || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return pad3(m[1], m[2], m[3], util);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    return fmt === 'mdy' ? pad3(y, m[1], m[2], util) : pad3(y, m[2], m[1], util);
  }
  return '';
}

function pad3(y, mo, d, util) {
  const t = y + '-' + util.pad(Number(mo)) + '-' + util.pad(Number(d));
  return util.isDay(t) ? t : '';
}

function readMapping(raw, header) {
  const util = u();
  const m = raw || {};
  util.keysOnly(m, FIELDS.concat(['date_format']), 'mapping');
  const out = {};
  for (const f of FIELDS) {
    const col = String(m[f] || '');
    if (col === '') continue;
    if (header.indexOf(col) < 0) throw util.fail(400, 'mapping.' + f + ': there is no column "' + col + '" in the file. Columns: ' + header.join(', ') + '.', 'invalid_param', { param: 'mapping' });
    out[f] = col;
  }
  if (!out.order) throw util.fail(400, 'Say which column holds the order id (mapping.order).', 'missing_param', { param: 'mapping' });
  if (!out.gross && !out.net) throw util.fail(400, 'Say which column holds the order amount (mapping.gross) or the payout (mapping.net).', 'missing_param', { param: 'mapping' });
  out.date_format = DATE_FORMATS.indexOf(m.date_format) >= 0 ? m.date_format : 'ymd';
  return out;
}

function table(text) {
  const util = u();
  const rows = util.csvParse(text).filter((r) => r.some((c) => String(c).trim() !== ''));
  if (rows.length < 2) throw util.fail(400, 'The file has no lines under its header.', 'invalid_param', { param: 'csv' });
  if (rows.length > 20001) throw util.fail(400, 'At most 20,000 lines in one statement.', 'invalid_param', { param: 'csv' });
  const header = rows[0].map((h) => String(h).trim());
  return { header: header, rows: rows.slice(1) };
}

/* ------------------------------------------------------------- matching */

/** Match lines to the channel's orders by their id or number at the platform (exact). */
function autoMatch(app, chId, lines) {
  const util = u();
  const refs = [];
  for (const l of lines) if (l.order_ref !== '' && refs.indexOf(l.order_ref) < 0) refs.push(l.order_ref);
  const byRef = {};
  for (let i = 0; i < refs.length; i += 200) {
    const part = refs.slice(i, i + 200);
    const bind = { c: chId };
    const list = part.map((r, j) => {
      bind['r' + j] = r;
      return '{:r' + j + '}';
    });
    for (const r of util.rows(app, 'SELECT id, external_id, display_id FROM channel_orders WHERE channel = {:c} AND (external_id IN (' + list.join(',') + ') OR display_id IN (' + list.join(',') + '))', { id: '', external_id: '', display_id: '' }, bind)) {
      if (byRef[r.external_id] === undefined) byRef[r.external_id] = r.id;
      if (byRef[r.display_id] === undefined) byRef[r.display_id] = r.id;
    }
  }
  for (const l of lines) {
    if (l.match !== '' || l.order_ref === '') continue;
    if (byRef[l.order_ref] !== undefined) {
      l.match = byRef[l.order_ref];
      l.match_by = 'auto';
    }
  }
}

/** Fill the reconciliation of each line: expected commission, the difference, our total. */
function reckon(app, rec, lines) {
  const util = u();
  const ch = util.byId(app, 'channels', rec.getString('channel'));
  const bp = ch !== null ? ch.getFloat('commission_bp') : 0;
  const fee = ch !== null ? ch.getInt('order_fee_minor') : 0;
  const ids = lines.map((l) => l.match).filter((x) => x !== '');
  const ours = {};
  if (ids.length > 0) {
    for (let i = 0; i < ids.length; i += 300) {
      const part = ids.slice(i, i + 300).map((x) => "'" + x.replace(/[^a-z0-9]/g, '') + "'");
      for (const r of util.rows(app, 'SELECT id, minor_total, display_id, status FROM channel_orders WHERE id IN (' + part.join(',') + ')', { id: '', minor_total: 0, display_id: '', status: '' })) ours[r.id] = r;
    }
  }
  const taken = {};
  for (const l of lines) {
    l.expected_commission_minor = l.gross_minor !== 0 ? Math.round((l.gross_minor * bp) / 10000) + (l.match !== '' ? fee : 0) : 0;
    l.diff_minor = l.gross_minor !== 0 ? l.commission_minor + l.fees_minor - l.expected_commission_minor : 0;
    const o = l.match !== '' ? ours[l.match] : undefined;
    l.our_total_minor = o ? o.minor_total : null;
    l.order_status = o ? o.status : '';
    l.duplicate = l.match !== '' && taken[l.match] === true && l.gross_minor > 0;
    if (l.match !== '') taken[l.match] = true;
    const tol = Math.max(2, Math.round(Math.abs(l.gross_minor) * 0.005));
    l.flag = l.match === '' ? 'unmatched' : l.duplicate ? 'duplicate' : Math.abs(l.diff_minor) > tol ? 'commission' : '';
  }
  return lines;
}

function totalsOf(lines) {
  const t = { gross_minor: 0, commission_minor: 0, fees_minor: 0, net_minor: 0, matched: 0, unmatched: 0, flagged: 0, expected_commission_minor: 0, diff_minor: 0 };
  for (const l of lines) {
    t.gross_minor += l.gross_minor;
    t.commission_minor += l.commission_minor;
    t.fees_minor += l.fees_minor;
    t.net_minor += l.net_minor;
    t.expected_commission_minor += l.expected_commission_minor || 0;
    t.diff_minor += l.diff_minor || 0;
    if (l.match !== '') t.matched++;
    else t.unmatched++;
    if (l.flag) t.flagged++;
  }
  return t;
}

/* ---------------------------------------------------------------- views */

function view(app, rec, full) {
  const util = u();
  const ch = util.byId(app, 'channels', rec.getString('channel'));
  const lines = util.jsonOf(rec, 'lines', []) || [];
  const t = totalsOf(lines);
  const out = {
    id: rec.id,
    channel: rec.getString('channel'),
    channel_name: ch !== null ? ch.getString('name') : '',
    provider: ch !== null ? ch.getString('provider') : '',
    commission_bp: ch !== null ? ch.getFloat('commission_bp') : 0,
    outlet: rec.getString('outlet'),
    period_from: rec.getString('period_from'),
    period_to: rec.getString('period_to'),
    filename: rec.getString('filename'),
    currency: rec.getString('currency'),
    gross_minor: rec.getInt('gross_minor'),
    commission_minor: rec.getInt('commission_minor'),
    fees_minor: rec.getInt('fees_minor'),
    net_minor: rec.getInt('net_minor'),
    lines_count: lines.length,
    matched: t.matched,
    unmatched: t.unmatched,
    flagged: t.flagged,
    expected_commission_minor: t.expected_commission_minor,
    diff_minor: t.diff_minor,
    disputes: util.jsonOf(rec, 'disputes', []) || [],
    adjustments: util.jsonOf(rec, 'adjustments', []) || [],
    status: rec.getString('status'),
    note: rec.getString('note'),
    by_name: rec.getString('by_name'),
    created: L('lib_channels').iso(rec.getString('created')),
    agent: L('lib_agent').view(rec, 'payout_reconcile'),
  };
  if (full) {
    out.lines = lines;
    out.mapping = util.jsonOf(rec, 'mapping', {}) || {};
  }
  return out;
}

/* ------------------------------------------------------------------ ops */

function channelRef(ctx, id) {
  const ch = L('lib_channels').seen(ctx, id);
  if (ch.getString('kind') === 'qr') throw u().fail(400, 'Table QR orders are paid at the table: no payouts.', 'invalid_param', { param: 'channel' });
  return ch;
}

/** payouts.preview: the columns of a statement and the first lines, with the columns used last time for this channel. */
function previewOp(ctx, p) {
  const util = u();
  const ch = channelRef(ctx, util.req(p, 'channel'));
  const t = table(L('lib_files').csvInput(ctx, p, 'file', 'csv'));
  ctx.audited = true;
  let suggest = {};
  const last = util.findOne(ctx.app, 'channel_payouts', 'channel = {:c}', { c: ch.id });
  const prev = last !== null ? util.findMany(ctx.app, 'channel_payouts', 'channel = {:c}', '-created', 1, { c: ch.id })[0] : null;
  if (prev) {
    const m = util.jsonOf(prev, 'mapping', {}) || {};
    if (FIELDS.every((f) => !m[f] || t.header.indexOf(m[f]) >= 0)) suggest = m;
  }
  return { channel: ch.id, header: t.header, sample: t.rows.slice(0, 5), lines: t.rows.length, mapping: suggest, fields: FIELDS };
}

/** payouts.import: a statement in; lines matched to orders by plain code. */
function importOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ch = channelRef(ctx, util.req(p, 'channel'));
  const outlet = app.findRecordById('outlets', ch.getString('outlet'));
  const cur = outlet.getString('currency');
  const text = L('lib_files').csvInput(ctx, p, 'file', 'csv');
  const t = table(text);
  const mapping = readMapping(util.obj(p, 'mapping') || {}, t.header);
  const col = {};
  for (const f of FIELDS) col[f] = mapping[f] ? t.header.indexOf(mapping[f]) : -1;
  const lines = t.rows.map((r, i) => {
    const cell = (f) => (col[f] >= 0 ? String(r[col[f]] === undefined ? '' : r[col[f]]).trim() : '');
    const gross = col.gross >= 0 ? amount(cell('gross'), cur) : 0;
    const commission = col.commission >= 0 ? Math.abs(amount(cell('commission'), cur)) : 0;
    const fees = col.fees >= 0 ? Math.abs(amount(cell('fees'), cur)) : 0;
    const net = col.net >= 0 ? amount(cell('net'), cur) : gross - commission - fees;
    return { i: i, order_ref: util.clip(cell('order'), 120), day: dayOf(cell('day'), mapping.date_format), gross_minor: gross, commission_minor: commission, fees_minor: fees, net_minor: net, match: '', match_by: '', note: '', flag: '' };
  });
  autoMatch(app, ch.id, lines);
  reckon(app, { getString: () => ch.id }, lines);
  const days = lines.map((l) => l.day).filter((d) => d !== '');
  days.sort();
  const from = util.day(p, 'period_from', days.length > 0 ? days[0] : L('lib_outlets').today(app, outlet.id));
  const to = util.day(p, 'period_to', days.length > 0 ? days[days.length - 1] : from);
  const tt = totalsOf(lines);
  const rec = util.newRecord(app, 'channel_payouts');
  rec.set('channel', ch.id);
  rec.set('outlet', outlet.id);
  rec.set('period_from', from);
  rec.set('period_to', to);
  const fname = util.clip(util.str(p, 'filename', '') || 'statement.csv', 200);
  rec.set('filename', fname);
  try {
    rec.set('file', $filesystem.fileFromBytes(text, fname.replace(/[^A-Za-z0-9._-]/g, '_') || 'statement.csv'));
  } catch (err) {
    console.error('[ro] channels: keeping the statement file failed:', err);
  }
  rec.set('currency', cur);
  rec.set('lines', lines);
  rec.set('gross_minor', tt.gross_minor);
  rec.set('commission_minor', tt.commission_minor);
  rec.set('fees_minor', tt.fees_minor);
  rec.set('net_minor', tt.net_minor);
  rec.set('matched', lines.filter((l) => l.match !== '').map((l) => ({ line: l.i, order: l.match })));
  rec.set('disputes', []);
  rec.set('adjustments', []);
  rec.set('mapping', mapping);
  rec.set('status', 'imported');
  rec.set('by_name', util.clip(ctx.isAgent ? 'Your AI agent' : ctx.name || '', 120));
  rec.set('agent_asks', {});
  app.save(rec);
  ctx.auditInfo = { collection: 'channel_payouts', record: rec.id, outlet: outlet.id, summary: 'Imported a ' + ch.getString('name') + ' payout of ' + lines.length + ' lines (' + tt.matched + ' matched)' };
  let asked = false;
  if (!ctx.isAgent && L('lib_agent').automatic(app, 'payout_reconcile_on_import')) {
    try {
      const a = L('lib_agent').ask(app, app.findRecordById('channel_payouts', rec.id), 'payout_reconcile', { source: 'payout_reconcile_on_import', defer: true });
      asked = a.asked === true || a.waiting === true;
    } catch (err) {
      console.error('[ro] channels: asking to reconcile failed:', err);
    }
  }
  const v = view(app, app.findRecordById('channel_payouts', rec.id), true);
  v.asked = asked;
  return v;
}

function listOp(ctx, p) {
  const util = u();
  const o = L('lib_outlets').outletOf(ctx, p);
  const chan = util.str(p, 'channel', '');
  const rows = util.findMany(ctx.app, 'channel_payouts', 'outlet = {:o}' + (chan !== '' ? ' && channel = {:c}' : ''), '-period_to,-created', util.int(p, 'limit', 100, 1, 500), { o: o.id, c: chan });
  return { outlet: o.id, currency: o.getString('currency'), payouts: rows.map((r) => view(ctx.app, r, false)) };
}

function getOp(ctx, p) {
  return view(ctx.app, ref(ctx, u().req(p, 'payout')), true);
}

function fileOp(ctx, p) {
  const rec = ref(ctx, u().req(p, 'payout'));
  return L('lib_files').serve(ctx, rec, 'file', rec.getString('filename') || 'statement.csv', true);
}

function save(app, rec, lines) {
  reckon(app, rec, lines);
  const t = totalsOf(lines);
  rec.set('lines', lines);
  rec.set('gross_minor', t.gross_minor);
  rec.set('commission_minor', t.commission_minor);
  rec.set('fees_minor', t.fees_minor);
  rec.set('net_minor', t.net_minor);
  rec.set('matched', lines.filter((l) => l.match !== '').map((l) => ({ line: l.i, order: l.match })));
  app.save(rec);
}

/** payouts.match: match lines to orders (or unmatch with an empty order). */
function matchOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = ref(ctx, util.req(p, 'payout'));
  const list = util.list(p, 'matches') || [];
  if (list.length === 0) throw util.fail(400, 'matches is a list like [{"line":3,"order":"<channel order id>"}].', 'missing_param', { param: 'matches' });
  const lines = util.jsonOf(rec, 'lines', []) || [];
  let n = 0;
  for (const m of list) {
    util.keysOnly(m, ['line', 'order', 'note'], 'matches');
    const l = lines[Number(m.line)];
    if (l === undefined) throw util.fail(400, 'No line ' + m.line + ' in this payout.', 'invalid_param', { param: 'matches' });
    const order = String(m.order || '');
    if (order !== '') {
      const o = util.byId(app, 'channel_orders', order);
      if (o === null || o.getString('channel') !== rec.getString('channel')) throw util.fail(400, 'Order ' + order + ' is not an order of this channel.', 'invalid_param', { param: 'matches' });
    }
    l.match = order;
    l.match_by = order === '' ? '' : ctx.isAgent ? 'agent' : 'person';
    if (m.note !== undefined) l.note = util.clip(util.squash(String(m.note || '')), 300);
    n++;
  }
  save(app, rec, lines);
  ctx.auditInfo = { collection: 'channel_payouts', record: rec.id, outlet: rec.getString('outlet'), summary: 'Matched ' + n + ' payout line' + (n === 1 ? '' : 's') };
  return view(app, rec, true);
}

/** payouts.dispute: a line to claim back from the platform (or the claim withdrawn). */
function disputeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = ref(ctx, util.req(p, 'payout'));
  const line = util.int(p, 'line', null, 0);
  const lines = util.jsonOf(rec, 'lines', []) || [];
  if (line === null || lines[line] === undefined) throw util.fail(400, 'line is the number of a line of this payout.', 'invalid_param', { param: 'line' });
  const all = (util.jsonOf(rec, 'disputes', []) || []).filter((d) => d.line !== line);
  if (!util.bool(p, 'withdraw', false)) {
    const reason = util.squash(util.text(p, 'reason', 300, ''));
    if (reason === '') throw util.fail(400, 'Say why (reason).', 'missing_param', { param: 'reason' });
    const amt = util.money(p, 'amount', rec.getString('currency'), {});
    all.push({ line: line, reason: reason, amount_minor: amt === null ? Math.abs(lines[line].diff_minor || 0) : amt, by: ctx.isAgent ? 'Your AI agent' : ctx.name || '', at: util.nowIso(), order_ref: lines[line].order_ref });
  }
  rec.set('disputes', all);
  app.save(rec);
  ctx.auditInfo = { collection: 'channel_payouts', record: rec.id, outlet: rec.getString('outlet'), summary: (util.bool(p, 'withdraw', false) ? 'Withdrew the dispute on line ' : 'Disputed line ') + line };
  return view(app, rec, true);
}

/** payouts.adjust: an adjustment of what the payout should have been (from your AI agent: a proposal). */
function adjustOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = ref(ctx, util.req(p, 'payout'));
  const kind = util.oneOf(p, 'kind', ['commission', 'fee', 'refund', 'other'], 'other');
  const amt = util.money(p, 'amount', rec.getString('currency'), { required: true, allowNegative: true });
  const note = util.squash(util.text(p, 'note', 300, ''));
  if (note === '') throw util.fail(400, 'Say what the adjustment is for (note).', 'missing_param', { param: 'note' });
  const line = util.int(p, 'line', null, 0);
  const all = util.jsonOf(rec, 'adjustments', []) || [];
  all.push({ kind: kind, amount_minor: amt, note: note, line: line, by: ctx.name || '', at: util.nowIso() });
  rec.set('adjustments', all);
  app.save(rec);
  ctx.auditInfo = { collection: 'channel_payouts', record: rec.id, outlet: rec.getString('outlet'), summary: 'Adjustment on a payout: ' + note };
  return view(app, rec, true);
}

/** payouts.finish: the payout is reconciled (disputed when a claim is open); closes the ask. */
function finishOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = ref(ctx, util.req(p, 'payout'));
  const note = util.squash(util.text(p, 'note', 2000, ''));
  const disputes = util.jsonOf(rec, 'disputes', []) || [];
  rec.set('status', disputes.length > 0 ? 'disputed' : 'reconciled');
  if (note !== '') rec.set('note', note);
  app.save(rec);
  L('lib_agent').end(app, rec, 'payout_reconcile', 'done', note);
  ctx.auditInfo = { collection: 'channel_payouts', record: rec.id, outlet: rec.getString('outlet'), summary: 'Payout ' + (disputes.length > 0 ? 'disputed' : 'reconciled') + (note !== '' ? ': ' + note : '') };
  return view(app, app.findRecordById('channel_payouts', rec.id), true);
}

/** payouts.reconcile: ask your AI agent to reconcile a payout. */
function reconcileOp(ctx, p) {
  const util = u();
  const rec = ref(ctx, util.req(p, 'payout'));
  const a = L('lib_agent').ask(ctx, rec, 'payout_reconcile', { note: util.text(p, 'note', 1000, ''), defer: true });
  ctx.auditInfo = { collection: 'channel_payouts', record: rec.id, outlet: rec.getString('outlet'), summary: 'Asked your AI agent to reconcile a payout' };
  const v = view(ctx.app, ctx.app.findRecordById('channel_payouts', rec.id), false);
  v.asked = a.asked === true || a.waiting === true;
  v.open = a.open === true;
  return v;
}

function removeOp(ctx, p) {
  const rec = ref(ctx, u().req(p, 'payout'));
  L('lib_agent').endAll(ctx.app, rec, ['payout_reconcile'], 'cancelled');
  ctx.app.delete(rec);
  ctx.auditInfo = { collection: 'channel_payouts', record: rec.id, outlet: rec.getString('outlet'), summary: 'Removed a payout statement (' + rec.getString('filename') + ')' };
  return { removed: rec.id };
}

/**
 * payouts.summary: gross, commission, fees and net by channel over a period
 * (and the orders behind them): sales_minor, of it platform_paid_minor (paid
 * through the platform, closed with its platform tender) and paid_here_minor
 * (paid at the door or the counter).
 */
function summaryOp(ctx, p) {
  const util = u();
  const o = L('lib_outlets').outletOf(ctx, p);
  const today = L('lib_outlets').today(ctx.app, o.id);
  const from = util.day(p, 'from', util.dayAdd(today, -29));
  const to = util.day(p, 'to', today);
  const out = {};
  const ensure = (id) => {
    if (out[id] === undefined) {
      const ch = util.byId(ctx.app, 'channels', id);
      out[id] = { channel: id, name: ch !== null ? ch.getString('name') : '', provider: ch !== null ? ch.getString('provider') : '', commission_bp: ch !== null ? ch.getFloat('commission_bp') : 0, gross_minor: 0, commission_minor: 0, fees_minor: 0, net_minor: 0, payouts: 0, orders: 0, sales_minor: 0, platform_paid_minor: 0, paid_here_minor: 0, expected_commission_minor: 0 };
    }
    return out[id];
  };
  for (const r of util.rows(ctx.app, 'SELECT channel, CAST(COALESCE(SUM(gross_minor), 0) AS INTEGER) AS g, CAST(COALESCE(SUM(commission_minor), 0) AS INTEGER) AS c, CAST(COALESCE(SUM(fees_minor), 0) AS INTEGER) AS f, CAST(COALESCE(SUM(net_minor), 0) AS INTEGER) AS n, COUNT(*) AS k FROM channel_payouts WHERE outlet = {:o} AND period_to >= {:f} AND period_from <= {:t} GROUP BY channel', { channel: '', g: 0, c: 0, f: 0, n: 0, k: 0 }, { o: o.id, f: from, t: to })) {
    const x = ensure(r.channel);
    x.gross_minor = r.g;
    x.commission_minor = r.c;
    x.fees_minor = r.f;
    x.net_minor = r.n;
    x.payouts = r.k;
  }
  for (const r of util.rows(ctx.app, "SELECT o.channel AS channel, COUNT(*) AS k, CAST(COALESCE(SUM(o.minor_total), 0) AS INTEGER) AS s, CAST(COALESCE(SUM(CASE WHEN o.payment = 'platform' THEN o.minor_total ELSE 0 END), 0) AS INTEGER) AS pp FROM channel_orders o JOIN channels c ON c.id = o.channel WHERE o.outlet = {:o} AND o.day >= {:f} AND o.day <= {:t} AND o.status NOT IN ('rejected', 'cancelled') AND c.kind != 'qr' GROUP BY o.channel", { channel: '', k: 0, s: 0, pp: 0 }, { o: o.id, f: from, t: to })) {
    const x = ensure(r.channel);
    x.orders = r.k;
    x.sales_minor = r.s;
    x.platform_paid_minor = r.pp;
    x.paid_here_minor = r.s - r.pp;
  }
  const rows = Object.keys(out).map((k) => out[k]);
  for (const x of rows) x.expected_commission_minor = Math.round((x.sales_minor * x.commission_bp) / 10000);
  rows.sort((a, b) => b.sales_minor + b.gross_minor - (a.sales_minor + a.gross_minor));
  return { outlet: o.id, currency: o.getString('currency'), from: from, to: to, channels: rows };
}

module.exports = { FIELDS: FIELDS, amount: amount, dayOf: dayOf, previewOp: previewOp, importOp: importOp, listOp: listOp, getOp: getOp, fileOp: fileOp, matchOp: matchOp, disputeOp: disputeOp, adjustOp: adjustOp, finishOp: finishOp, reconcileOp: reconcileOp, removeOp: removeOp, summaryOp: summaryOp };
