/// <reference path="../pb_data/types.d.ts" />
/**
 * SCRATCH ONLY (home-reports tests). Never shipped. Writes the same shapes
 * the register and the kitchen write (sales with their lines, payments and
 * tax snapshots, refunds, exceptions, cash shifts, days, kitchen tickets,
 * open checks), fast, with raw multi-row inserts in one transaction.
 */
function u() {
  return require(`${__hooks}/lib_util.js`);
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(r, weights) {
  const keys = Object.keys(weights);
  const total = keys.reduce((s, k) => s + weights[k], 0);
  let x = r() * total;
  for (const k of keys) {
    x -= weights[k];
    if (x <= 0) return k;
  }
  return keys[keys.length - 1];
}

const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
function rid(r) {
  let s = '';
  for (let i = 0; i < 15; i++) s += ALPHA.charAt(Math.floor(r() * ALPHA.length));
  return s;
}

function pbDate(ms) {
  return new Date(ms).toISOString().replace('T', ' ');
}

/** Multi-row inserts, `cols` fixed per table, values bound. */
function writer(app) {
  const buf = {};
  const flush = (table) => {
    const b = buf[table];
    if (!b || b.rows.length === 0) return;
    const bind = {};
    const vals = b.rows.map((row, i) => '(' + b.cols.map((c, j) => {
      const k = 'v' + i + '_' + j;
      const v = row[c];
      bind[k] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v === undefined ? '' : v;
      return '{:' + k + '}';
    }).join(', ') + ')');
    app.db().newQuery('INSERT INTO ' + table + ' (' + b.cols.map((c) => '[[' + c + ']]').join(', ') + ') VALUES ' + vals.join(', ')).bind(bind).execute();
    b.rows = [];
  };
  return {
    add: (table, row) => {
      if (!buf[table]) buf[table] = { cols: Object.keys(row), rows: [] };
      buf[table].rows.push(row);
      if (buf[table].rows.length >= 40) flush(table);
    },
    done: () => Object.keys(buf).forEach(flush),
  };
}

const HOURS = { 10: 2, 11: 5, 12: 12, 13: 12, 14: 6, 15: 3, 16: 3, 17: 5, 18: 10, 19: 13, 20: 12, 21: 8, 22: 4, 23: 2, 0: 1, 1: 0.5 };
const WEEK = [1.1, 0.8, 0.85, 0.9, 1.0, 1.25, 1.35];

function context(app, outletId) {
  const util = u();
  const o = app.findRecordById('outlets', outletId);
  const zone = o.getString('timezone');
  const cutoff = o.getString('trading_cutoff') || '04:00';
  const rate = util.one(app, "SELECT name, label, rate_bp FROM tax_rates WHERE outlet = {:o} ORDER BY stack_order LIMIT 1", { name: '', label: '', rate_bp: -0 }, { o: outletId }) || { name: 'Tax', label: 'Tax', rate_bp: 0 };
  const items = util.rows(app, "SELECT mi.id AS id, mi.name AS name, mi.prices AS prices, COALESCE(mc.name, '') AS cat, COALESCE(mc.station, '') AS station FROM menu_items mi LEFT JOIN menu_categories mc ON mc.id = mi.category WHERE mi.status = 'live'", { id: '', name: '', prices: '', cat: '', station: '' }).map((x) => {
    let p = {};
    try {
      p = JSON.parse(x.prices || '{}');
    } catch {
      p = {};
    }
    return { id: x.id, name: x.name, price: Number(p.default) || 1000, cat: x.cat, station: x.station };
  });
  const staff = util.rows(app, "SELECT id, name FROM staff WHERE active = 1", { id: '', name: '' });
  const devices = util.rows(app, "SELECT id, name FROM devices WHERE outlet = {:o} AND kind = 'register'", { id: '', name: '' }, { o: outletId });
  const tenders = (util.jsonOf(o, 'tenders', []) || []).filter((t) => t && t.active !== false);
  const sc = util.jsonOf(o, 'service_charge', {}) || {};
  return { o: o, zone: zone, cutoff: cutoff, cutH: Number(cutoff.slice(0, 2)), rate: rate, inclusive: o.getString('tax_mode') === 'inclusive', currency: o.getString('currency'), code: o.getString('code') || 'R', items: items, staff: staff, devices: devices, tenders: tenders, service_bp: sc.applies === 'always' ? Number(sc.rate_bp) || 0 : 0, step: (util.jsonOf(o, 'rounding', {}) || {}).cash_step_minor || 0 };
}

/** A sale's figures from its lines, as the register's engine would (one rate, inclusive or exclusive). */
function price(cx, lines, mode, discountPct) {
  let items = 0;
  for (const l of lines) {
    l.gross = l.unit_minor * l.qty;
    l.net = l.comp ? 0 : l.gross;
    items += l.net;
  }
  let disc = 0;
  if (discountPct > 0 && items > 0) {
    disc = Math.round((items * discountPct) / 100);
    let left = disc;
    lines.forEach((l, i) => {
      const share = i === lines.length - 1 ? left : Math.round((disc * l.net) / items);
      l.check_discount = Math.min(share, l.net);
      l.net -= l.check_discount;
      left -= l.check_discount;
    });
    items -= disc;
  }
  const eatIn = mode === 'dine_in' || mode === 'counter';
  const service = eatIn && cx.service_bp > 0 ? Math.round((items * cx.service_bp) / 10000) : 0;
  const bp = Number(cx.rate.rate_bp) || 0;
  let tax;
  let total;
  if (cx.inclusive) {
    tax = Math.round(((items + service) * bp) / (10000 + bp));
    for (const l of lines) l.tax_included = Math.round((l.net * bp) / (10000 + bp));
    total = items + service;
  } else {
    tax = Math.round(((items + service) * bp) / 10000);
    for (const l of lines) l.tax_added = Math.round((l.net * bp) / 10000);
    total = items + service + tax;
  }
  return { items: items, service: service, tax: tax, total: total, net: total - tax, discount: disc, comps: lines.reduce((s, l) => s + (l.comp ? l.gross : 0), 0), base: cx.inclusive ? items + service - tax : items + service };
}

function tenderOf(cx, kind) {
  return cx.tenders.filter((t) => t.kind === kind)[0] || cx.tenders.filter((t) => t.kind === 'card')[0] || cx.tenders[0] || { code: 'cash', name: 'Cash', kind: 'cash' };
}

/** test.rseed: realistic trading days for an outlet, from_ago to to_ago days before today (0 = today up to now). */
function bulk(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outletId = String(p.outlet);
  const per = Number(p.per_day);
  const r = rng(Number(p.seed || 7) + outletId.charCodeAt(0) * 31 + Number(p.from_ago) * 7);
  const counts = { sales: 0, tickets: 0, exceptions: 0, refunds: 0, shifts: 0, days: 0, open_checks: 0 };
  app.runInTransaction((tx) => {
    const cx = context(tx, outletId);
    const W = writer(tx);
    const today = require(`${__hooks}/lib_outlets.js`).today(tx, outletId);
    const now = Date.now();
    const counter = (key) => util.one(tx, 'SELECT num FROM counters WHERE [[key]] = {:k}', { num: 0 }, { k: key });
    let number = (counter('sale:' + outletId) || { num: 0 }).num;
    let tnumber = (counter('training:' + outletId) || { num: 0 }).num;
    let rnumber = (counter('refund:' + outletId) || { num: 0 }).num;
    let znumber = util.one(tx, 'SELECT CAST(COALESCE(MAX(z_number), 0) AS INTEGER) AS z FROM cash_shifts WHERE outlet = {:o}', { z: 0 }, { o: outletId }).z;
    for (let ago = Number(p.from_ago); ago >= Number(p.to_ago); ago--) {
      const day = util.dayAdd(today, -ago);
      const wd = util.weekday(day);
      const n = Math.round(per * WEEK[wd] * (0.9 + 0.2 * r()));
      let cashTaken = 0;
      const dayStart = util.utcOf(cx.zone, day, cx.cutoff);
      for (let i = 0; i < n; i++) {
        const h = Number(pick(r, HOURS));
        const mi = Math.floor(r() * 60);
        const calDay = h < cx.cutH ? util.dayAdd(day, 1) : day;
        const at = util.utcOf(cx.zone, calDay, util.pad(h) + ':' + util.pad(mi)) + Math.floor(r() * 60000);
        if (at > now) continue;
        const mode = pick(r, { dine_in: 50, takeaway: 25, delivery: 12, counter: 13 });
        const covers = mode === 'dine_in' ? 1 + Math.floor(r() * r() * 6) : mode === 'counter' ? 1 : 0;
        const nl = 1 + Math.floor(r() * 4);
        const lines = [];
        for (let k = 0; k < nl && cx.items.length > 0; k++) {
          const it = cx.items[Math.floor(r() * r() * cx.items.length)];
          lines.push({ key: rid(r), item: it.id, name: it.name, qty: r() < 0.2 ? 2 : 1, unit_minor: it.price, mods: [], seat: 0, course: '', tax_class: '', station: it.station, gross: 0, comp: r() < 0.015, line_discount: 0, check_discount: 0, net: 0, tax_included: 0, tax_added: 0, discount: '', comp_reason: '' });
        }
        const disc = r() < 0.03 ? 10 : 0;
        const f = price(cx, lines, mode, disc);
        for (const l of lines) {
          if (l.comp) l.comp_reason = 'Guest complaint';
          l.comp = l.comp ? l.gross : 0;
        }
        const training = r() < 0.015;
        if (training) tnumber++;
        else number++;
        const staff = cx.staff.length > 0 ? cx.staff[Math.floor(r() * cx.staff.length)] : { id: '', name: '' };
        const kind = pick(r, { cash: 35, card: 50, qr: 15 });
        const t = tenderOf(cx, kind);
        const tip = t.kind === 'card' && r() < 0.3 ? Math.round(f.net * (0.05 + r() * 0.05)) : 0;
        let rounding = 0;
        if (t.kind === 'cash' && cx.step > 1) rounding = Math.round(f.total / cx.step) * cx.step - f.total;
        if (t.kind === 'cash' && !training) cashTaken += f.total + rounding;
        const id = rid(r);
        W.add('sales', {
          id: id,
          outlet: outletId,
          number: training ? tnumber : number,
          receipt_no: (training ? 'TR-' : '') + cx.code + '-' + String(training ? tnumber : number).padStart(6, '0'),
          check: '',
          day: day,
          mode: mode,
          currency: cx.currency,
          totals: { items_minor: f.items, service_minor: f.service, tax_minor: f.tax, total_minor: f.total, net_minor: f.net, discounts_minor: f.discount, comps_minor: f.comps },
          lines: lines,
          payments: [{ id: rid(r), tender: t.code, tender_name: t.name, kind: t.kind, amount_minor: f.total + rounding, tip_minor: tip, tendered_minor: f.total + rounding, change_minor: 0, rounding_minor: rounding, ref: '', at: pbDate(at), staff_name: staff.name }],
          tax: f.tax > 0 ? [{ key: 'r1', name: cx.rate.name, label: cx.rate.label, rate_bp: Number(cx.rate.rate_bp), inclusive: cx.inclusive, compound: false, stack_order: 1, base_minor: f.base, tax_minor: f.tax }] : [],
          total_minor: f.total,
          net_minor: f.net,
          tax_minor: f.tax,
          discount_minor: f.discount,
          comp_minor: f.comps,
          service_minor: f.service,
          tips_minor: tip,
          rounding_minor: rounding,
          paid_minor: f.total + rounding,
          covers: covers,
          channel: '',
          source: 'register',
          table_label: mode === 'dine_in' ? 'T' + (1 + Math.floor(r() * 20)) : '',
          staff: staff.id,
          staff_name: staff.name,
          device: cx.devices.length > 0 ? cx.devices[0].id : '',
          header: {},
          training: training,
          prev_hash: '',
          hash: '',
          refunded_minor: 0,
          receipt_email: '',
          token: rid(r) + rid(r),
          printed: 1,
          closed_at: pbDate(at),
          created: pbDate(at),
          updated: pbDate(at),
        });
        counts.sales++;
        if (training) continue;
        // Kitchen tickets: one per station the lines go to.
        const stations = [];
        for (const l of lines) if (l.station !== '' && stations.indexOf(l.station) < 0) stations.push(l.station);
        const load = HOURS[h] || 1;
        for (const st of stations) {
          const fired = at - (mode === 'dine_in' ? 25 + r() * 45 : 8 + r() * 15) * 60000;
          const secs = Math.round((180 + r() * 420 + load * 30 * r() + (r() < 0.06 ? 600 + r() * 600 : 0)) * (st === stations[0] ? 1 : 0.4));
          const doneAt = fired + secs * 1000;
          const open = doneAt > now;
          W.add('kitchen_tickets', { outlet: outletId, check: '', station: st, day: day, number: i + 1, table_label: '', name: '', mode: mode, staff_name: staff.name, course: '', note: '', fire: 'send', round: 1, fired_at: pbDate(fired), done_at: open ? '' : pbDate(doneAt), status: open ? 'open' : 'done', rush: false, recalled_at: '', secs: open ? 0 : secs, done_by: '', printed_at: '', created: pbDate(fired), updated: pbDate(open ? fired : doneAt) });
          counts.tickets++;
        }
        // Exceptions written at close: comps and check discounts.
        for (const l of lines) {
          if (l.comp > 0) {
            W.add('exceptions', { outlet: outletId, day: day, kind: 'comp', check: '', sale: id, shift: '', label: l.qty + ' x ' + l.name, amount_minor: l.comp, staff: staff.id, staff_name: staff.name, approver: '', reason: 'Guest complaint', note: '', note_by: '', note_at: '', over: l.comp >= 3000, agent_asks: {}, created: pbDate(at), updated: pbDate(at) });
            counts.exceptions++;
          }
        }
        if (f.discount > 0) {
          W.add('exceptions', { outlet: outletId, day: day, kind: 'discount', check: '', sale: id, shift: '', label: '10% off: check ' + (i + 1), amount_minor: f.discount, staff: staff.id, staff_name: staff.name, approver: '', reason: 'Regular', note: '', note_by: '', note_at: '', over: false, agent_asks: {}, created: pbDate(at), updated: pbDate(at) });
          counts.exceptions++;
        }
        if (r() < 0.012) {
          const vl = lines[0];
          const amt = vl.unit_minor;
          W.add('exceptions', { outlet: outletId, day: day, kind: 'void', check: '', sale: '', shift: '', label: '1 x ' + vl.name, amount_minor: amt, staff: staff.id, staff_name: staff.name, approver: 'Mia', reason: pick(r, { 'Wrong item': 3, 'Guest changed mind': 2, 'Kitchen error': 1 }), note: '', note_by: '', note_at: '', over: amt >= 3000, agent_asks: {}, created: pbDate(at - 1800000), updated: pbDate(at - 1800000) });
          counts.exceptions++;
        }
        if (r() < 0.004) {
          rnumber++;
          const l0 = lines[0];
          const amt = l0.net + (l0.tax_added || 0);
          const tx2 = (l0.tax_included || 0) + (l0.tax_added || 0);
          const rat = at + 1800000;
          W.add('refunds', { outlet: outletId, sale: id, number: rnumber, refund_no: 'RF-' + cx.code + '-' + String(rnumber).padStart(6, '0'), day: day, kind: 'lines', lines: [{ key: l0.key, name: l0.name, qty: l0.qty, amount_minor: amt, tax_minor: tx2 }], amount_minor: amt, tax_minor: tx2, tips_minor: 0, tender: t.code, tender_kind: t.kind, shift: '', reason: 'Cold food', staff: staff.id, staff_name: staff.name, approver: 'Mia', device: '', at: pbDate(rat), training: false, prev_hash: '', hash: '', created: pbDate(rat), updated: pbDate(rat) });
          W.add('exceptions', { outlet: outletId, day: day, kind: 'refund', check: '', sale: id, shift: '', label: 'Receipt ' + cx.code + '-' + String(number).padStart(6, '0'), amount_minor: amt, staff: staff.id, staff_name: staff.name, approver: 'Mia', reason: 'Cold food', note: '', note_by: '', note_at: '', over: false, agent_asks: {}, created: pbDate(rat), updated: pbDate(rat) });
          counts.refunds++;
          counts.exceptions++;
        }
      }
      const closedDay = day < today;
      if (closedDay) {
        for (let k = 0; k < 2; k++) {
          znumber++;
          const expected = Math.round(cashTaken / 2) + 20000;
          const diff = r() < 0.7 ? 0 : Math.round((r() - 0.6) * 4000);
          const closeAt = util.utcOf(cx.zone, util.dayAdd(day, 1), '00:30') + k * 600000;
          W.add('cash_shifts', { outlet: outletId, device: cx.devices.length > 0 ? cx.devices[0].id : '', member: '', opened_by: '', opened_by_name: 'Cara', opened_at: pbDate(dayStart + 6 * 3600000), day: day, float: {}, float_minor: 20000, status: 'closed', counted: {}, counted_minor: expected + diff, expected_minor: expected, diff_minor: diff, closed_at: pbDate(closeAt), closed_by: '', closed_by_name: 'Mia', z_number: znumber, blind: true, summary: {}, note: '', created: pbDate(closeAt), updated: pbDate(closeAt) });
          counts.shifts++;
          if (diff !== 0) {
            W.add('exceptions', { outlet: outletId, day: day, kind: 'cash_diff', check: '', sale: '', shift: '', label: 'Z ' + znumber, amount_minor: Math.abs(diff), staff: '', staff_name: 'Mia', approver: '', reason: diff > 0 ? 'Over' : 'Short', note: '', note_by: '', note_at: '', over: false, agent_asks: {}, created: pbDate(closeAt), updated: pbDate(closeAt) });
            counts.exceptions++;
          }
        }
      }
      if (util.one(tx, 'SELECT id FROM days WHERE outlet = {:o} AND day = {:d}', { id: '' }, { o: outletId, d: day }) === null) {
        W.add('days', { outlet: outletId, day: day, status: closedDay ? 'closed' : 'open', opened_at: pbDate(dayStart), closed_at: closedDay ? pbDate(util.utcOf(cx.zone, util.dayAdd(day, 1), '00:45')) : '', closed_by: closedDay ? 'Mia' : '', summary: {}, briefing: '', briefing_at: '', agent_asks: {}, created: pbDate(dayStart), updated: pbDate(dayStart) });
        counts.days++;
      }
      // Open checks now (today), and checks that were open at this moment a week ago.
      if (day === today) {
        const k = 3 + Math.floor(r() * 5);
        for (let j = 0; j < k; j++) {
          const op = now - (5 + r() * 70) * 60000;
          W.add('checks', { outlet: outletId, number: 900 + j, day: day, mode: 'dine_in', status: 'open', table: '', table_label: 'T' + (j + 1), covers: 2, name: '', label: 'T' + (j + 1), staff: '', staff_name: '', channel: '', source: 'register', external_ref: '', guest: '', booking: '', opened_at: pbDate(op), opened_by: '', first_sent_at: '', printed_at: '', closed_at: '', version: 1, totals: { total_minor: 4000 + Math.floor(r() * 12000) }, discounts: [], service_charge: {}, split: {}, note: '', device: '', training: false, agent_draft: false, agent_asks: {}, created: pbDate(op), updated: pbDate(op) });
          counts.open_checks++;
        }
      }
      if (day === util.dayAdd(today, -7)) {
        const cut = now - 7 * 86400000;
        for (let j = 0; j < 4; j++) {
          const op = cut - (5 + r() * 50) * 60000;
          const cl = cut + (5 + r() * 40) * 60000;
          W.add('checks', { outlet: outletId, number: 800 + j, day: day, mode: 'dine_in', status: 'paid', table: '', table_label: 'T' + (j + 1), covers: 2, name: '', label: 'T' + (j + 1), staff: '', staff_name: '', channel: '', source: 'register', external_ref: '', guest: '', booking: '', opened_at: pbDate(op), opened_by: '', first_sent_at: '', printed_at: '', closed_at: pbDate(cl), version: 1, totals: { total_minor: 5000 }, discounts: [], service_charge: {}, split: {}, note: '', device: '', training: false, agent_draft: false, agent_asks: {}, created: pbDate(op), updated: pbDate(cl) });
        }
      }
    }
    W.done();
    const setCounter = (key, num) => {
      const c = util.findOne(tx, 'counters', 'key = {:k}', { k: key });
      const rec = c !== null ? c : util.newRecord(tx, 'counters');
      rec.set('key', key);
      rec.set('num', num);
      tx.save(rec);
    };
    setCounter('sale:' + outletId, number);
    setCounter('training:' + outletId, tnumber);
    setCounter('refund:' + outletId, rnumber);
  });
  ctx.audited = true;
  return counts;
}

/** test.rrows: explicit fixture rows; each row lists its own fields (defaults filled in). */
function rows(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outletId = String(p.outlet);
  const data = typeof p.data === 'string' ? JSON.parse(p.data) : p.data;
  const ids = {};
  app.runInTransaction((tx) => {
    const save = (col, fields) => {
      const rec = util.newRecord(tx, col);
      for (const k of Object.keys(fields)) if (k !== 'ref') rec.set(k, fields[k]);
      tx.save(rec);
      if (fields.ref) ids[fields.ref] = rec.id;
      return rec;
    };
    for (const c of data.checks || []) save('checks', Object.assign({ outlet: outletId, mode: 'dine_in', status: 'paid', source: 'register', version: 1, totals: {}, training: false, agent_asks: {} }, c));
    for (const s of data.sales || []) {
      const f = Object.assign({ outlet: outletId, mode: 'dine_in', currency: 'USD', source: 'register', training: false, payments: [], tax: [], lines: [], totals: {}, header: {}, printed: 1, receipt_no: 'FX-' + s.number }, s);
      if (f.check_ref) {
        f.check = ids[f.check_ref];
        delete f.check_ref;
      }
      save('sales', f);
    }
    for (const r0 of data.refunds || []) {
      const f = Object.assign({ outlet: outletId, training: false, lines: [], refund_no: 'RF-' + r0.number }, r0);
      f.sale = ids[f.sale_ref];
      delete f.sale_ref;
      save('refunds', f);
    }
    for (const e of data.exceptions || []) {
      const f = Object.assign({ outlet: outletId, agent_asks: {}, over: false }, e);
      if (f.check_ref) {
        f.check = ids[f.check_ref];
        delete f.check_ref;
      }
      save('exceptions', f);
    }
    for (const k of data.tickets || []) save('kitchen_tickets', Object.assign({ outlet: outletId, status: 'done', round: 1, fire: 'send' }, k));
    for (const z of data.shifts || []) save('cash_shifts', Object.assign({ outlet: outletId, status: 'closed', float: {}, counted: {}, summary: {}, blind: true }, z));
    for (const d of data.days || []) save('days', Object.assign({ outlet: outletId, summary: {}, agent_asks: {} }, d));
  });
  ctx.audited = true;
  return { ids: ids };
}

module.exports = { bulk: bulk, rows: rows };
/** test.sql: time a read-only query (scratch only). */
module.exports.sql = function (ctx, p) {
  const n = Number(p.n || 3);
  const out = [];
  let rows = 0;
  for (let i = 0; i < n; i++) {
    const t0 = Date.now();
    const res = arrayOf(new DynamicModel({ x: '' }));
    ctx.app.db().newQuery('SELECT COUNT(*) AS x FROM (' + p.sql + ')').all(res);
    rows = res.length > 0 ? res[0].x : 0;
    out.push(Date.now() - t0);
  }
  ctx.audited = true;
  return { ms: out, rows: rows };
};
