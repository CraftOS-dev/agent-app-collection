/// <reference path="../pb_data/types.d.ts" />
/**
 * Loyalty (BUILD_SPEC 2.3, phase2-contract 1): one program for the business
 * (points per visit or per unit of spend, tiers by points earned, rewards
 * with a points price, a birthday reward), a ledger of moves per guest
 * (earn, redeem, adjust, expire) and one-time offers kept on the guest
 * (a recovery offer, a birthday reward).
 *
 * Points are earned when a check with a guest closes (lib_guests.onCheckClosed);
 * a re-closed check corrects its points with an adjust move. A reward is
 * redeemed at the register as a check discount (reason loyalty, no manager
 * approval); the points come back if the check is voided or the discount
 * comes off before it closes.
 *
 * Reward and offer values are minor units of the business currency; an
 * outlet that sells in another currency redeems item rewards only.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* ------------------------------------------------------------- program */

function programRec(app) {
  const list = u().findMany(app, 'loyalty_programs', '1=1', 'sort,created', 1);
  return list.length > 0 ? list[0] : null;
}

function programView(r) {
  if (r === null) return null;
  const util = u();
  return {
    id: r.id,
    name: r.getString('name'),
    active: r.getBool('active'),
    earn: r.getString('earn'),
    earn_rate: r.getFloat('earn_rate'),
    tiers: util.jsonOf(r, 'tiers', []) || [],
    rewards: util.jsonOf(r, 'rewards', []) || [],
    birthday_reward: util.jsonOf(r, 'birthday_reward', null),
    outlets: util.jsonOf(r, 'outlets', []) || [],
  };
}

/** The active program for an outlet, or null. */
function activeFor(app, outletId) {
  const r = programRec(app);
  if (r === null || !r.getBool('active')) return null;
  const outs = u().jsonOf(r, 'outlets', []) || [];
  if (outletId && outs.length > 0 && outs.indexOf(outletId) < 0) return null;
  return r;
}

/** loyalty.program: the program (null before one is made) with its members and points out. */
function programOp(ctx) {
  const util = u();
  const app = ctx.app;
  const s = util.one(app, 'SELECT COUNT(*) AS members, CAST(COALESCE(SUM(points), 0) AS INTEGER) AS points FROM guests WHERE deleted = FALSE AND merged_into = \'\' AND points != 0', { members: 0, points: 0 });
  const month = util.today(app).slice(0, 8) + '01';
  const red = util.one(app, "SELECT COUNT(*) AS n FROM loyalty_moves WHERE kind = 'redeem' AND at >= {:m}", { n: 0 }, { m: month });
  return { program: programView(programRec(app)), currency: L('lib_settings').row(app).getString('reporting_currency'), members: s.members, points_out: s.points, redeemed_month: red.n };
}

function slugOf(s) {
  return u().slug(s).replace(/-/g, '_').slice(0, 40);
}

/** loyalty.program-save: make or change the program (earning, tiers, rewards, birthday reward, outlets). */
function programSaveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  let r = programRec(app);
  const before = programView(r);
  if (r === null) {
    r = util.newRecord(app, 'loyalty_programs');
    r.set('name', 'Loyalty');
    r.set('active', false);
    r.set('earn', 'visit');
    r.set('earn_rate', 1);
    r.set('tiers', []);
    r.set('rewards', []);
    r.set('outlets', []);
    r.set('sort', 10);
  }
  if (util.has(p, 'name')) r.set('name', util.text(p, 'name', 120, '') || 'Loyalty');
  if (util.has(p, 'active')) r.set('active', util.bool(p, 'active', false));
  if (util.has(p, 'earn')) r.set('earn', util.oneOf(p, 'earn', ['visit', 'spend'], 'visit'));
  if (util.has(p, 'earn_rate')) {
    const v = util.num(p, 'earn_rate', { min: 0, max: 100000 });
    r.set('earn_rate', v === null ? 1 : v);
  }
  if (util.has(p, 'tiers')) {
    const list = util.list(p, 'tiers') || [];
    let last = -1;
    const out = list.map((t, i) => {
      util.keysOnly(t, ['name', 'min_points'], 'tiers[' + i + ']');
      const name = util.clip(util.squash(t && t.name), 60);
      const min = Number(t && t.min_points);
      if (name === '') throw util.fail(400, 'Every tier needs a name.', 'invalid_param', { param: 'tiers' });
      if (!Number.isInteger(min) || min < 0 || min <= last) throw util.fail(400, 'Tier points go up from one tier to the next (whole numbers).', 'invalid_param', { param: 'tiers' });
      last = min;
      return { name: name, min_points: min };
    });
    r.set('tiers', out);
  }
  if (util.has(p, 'rewards')) {
    const list = util.list(p, 'rewards') || [];
    const codes = {};
    const out = list.map((w, i) => readReward(app, w, 'rewards[' + i + ']', true));
    for (const w of out) {
      if (codes[w.code]) throw util.fail(400, 'Two rewards share the code ' + w.code + '.', 'invalid_param', { param: 'rewards' });
      codes[w.code] = true;
    }
    r.set('rewards', out);
  }
  if (util.has(p, 'birthday_reward')) {
    const raw = util.obj(p, 'birthday_reward');
    r.set('birthday_reward', raw && Object.keys(raw).length > 0 ? readReward(app, raw, 'birthday_reward', false) : null);
  }
  if (util.has(p, 'outlets')) {
    const outs = (util.list(p, 'outlets') || []).map((x) => L('lib_outlets').ref(app, String(x)).id);
    r.set('outlets', outs);
  }
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'loyalty_programs', record: r.id, summary: 'Saved the loyalty program', before: before, after: programView(r) });
  return { program: programView(r) };
}

function readReward(app, w, where, needPoints) {
  const util = u();
  util.keysOnly(w, ['code', 'name', 'points', 'kind', 'value_minor', 'item'], where);
  const name = util.clip(util.squash(w && w.name), 80);
  if (name === '') throw util.fail(400, where + ': a reward needs a name.', 'invalid_param', { param: where });
  const kind = w.kind === 'item' ? 'item' : 'amount';
  const out = { code: slugOf(w.code || name) || 'reward', name: name, kind: kind };
  if (needPoints) {
    const pts = Number(w.points);
    if (!Number.isInteger(pts) || pts <= 0) throw util.fail(400, where + ': points is a whole number above 0.', 'invalid_param', { param: where });
    out.points = pts;
  }
  if (kind === 'amount') {
    const v = Number(w.value_minor);
    if (!Number.isInteger(v) || v <= 0) throw util.fail(400, where + ': value_minor is the money off in minor units (above 0).', 'invalid_param', { param: where });
    out.value_minor = v;
  } else {
    const it = util.byId(app, 'menu_items', String(w.item || ''));
    if (it === null) throw util.fail(400, where + ': item is a menu item id (menu.grid lists them).', 'invalid_param', { param: where });
    out.item = it.id;
    out.item_name = it.getString('name');
  }
  return out;
}

/* ------------------------------------------------------------- balance */

function sumOf(app, guestId, kinds) {
  const util = u();
  const where = kinds ? ' AND kind IN (' + kinds.map((k) => "'" + k + "'").join(',') + ')' : '';
  return util.one(app, 'SELECT CAST(COALESCE(SUM(points), 0) AS INTEGER) AS n FROM loyalty_moves WHERE guest = {:g}' + where, { n: 0 }, { g: guestId }).n;
}

/** The tier a lifetime of earned points reaches, and the next one. */
function tierOf(prog, earned) {
  const tiers = prog ? u().jsonOf(prog, 'tiers', []) || [] : [];
  let cur = null;
  let next = null;
  for (const t of tiers) {
    if (earned >= t.min_points) cur = t;
    else if (next === null) next = t;
  }
  return { tier: cur ? cur.name : '', next: next ? { name: next.name, points_needed: next.min_points - earned } : null };
}

/** Points and tier into the guest record. */
function refresh(app, guestId) {
  const g = u().byId(app, 'guests', guestId);
  if (g === null) return null;
  const pts = sumOf(app, guestId, null);
  const earned = sumOf(app, guestId, ['earn']);
  g.set('points', pts);
  g.set('tier', tierOf(programRec(app), earned).tier);
  app.save(g);
  return g;
}

function moveView(r) {
  return {
    id: r.id,
    kind: r.getString('kind'),
    points: r.getInt('points'),
    check: r.getString('check'),
    sale: r.getString('sale'),
    outlet: r.getString('outlet'),
    by_name: r.getString('by_name'),
    reason: r.getString('reason'),
    reward: r.getString('reward'),
    value_minor: r.getInt('value_minor'),
    currency: r.getString('currency'),
    at: r.getString('at'),
  };
}

/** What a guest has: points, tier, the next tier, rewards they can take now, their open offers. */
function balance(app, g) {
  const util = u();
  const prog = programRec(app);
  const pts = sumOf(app, g.id, null);
  const earned = sumOf(app, g.id, ['earn']);
  const tier = tierOf(prog, earned);
  const rewards = prog !== null && prog.getBool('active') ? (util.jsonOf(prog, 'rewards', []) || []).map((w) => Object.assign({}, w, { can: pts >= w.points })) : [];
  const today = util.today(app);
  const offers = (util.jsonOf(g, 'offers', []) || []).filter((o) => !o.used_at && (!o.expires || o.expires >= today));
  return { guest: g.id, program: programView(prog), points: pts, earned: earned, tier: tier.tier, next_tier: tier.next, rewards: rewards, offers: offers, currency: L('lib_settings').row(app).getString('reporting_currency') };
}

/** loyalty.balance: a guest's points, tier, rewards and offers (the register's loyalty panel). */
function balanceOp(ctx, p) {
  return balance(ctx.app, L('lib_guests').ref(ctx.app, u().req(p, 'guest')));
}

/** loyalty.moves: a guest's ledger, newest first. */
function movesOp(ctx, p) {
  const util = u();
  const g = L('lib_guests').ref(ctx.app, util.req(p, 'guest'), { deleted: true });
  const pg = util.page(p, 50, 500);
  const rows = util.findMany(ctx.app, 'loyalty_moves', 'guest = {:g}', '-at,-created', pg.limit + pg.offset, { g: g.id }).slice(pg.offset);
  return { moves: rows.map(moveView), points: sumOf(ctx.app, g.id, null) };
}

function writeMove(app, o) {
  const util = u();
  const r = util.newRecord(app, 'loyalty_moves');
  r.set('guest', o.guest);
  if (o.program) r.set('program', o.program);
  r.set('kind', o.kind);
  r.set('points', o.points);
  if (o.check) r.set('check', o.check);
  if (o.sale) r.set('sale', o.sale);
  if (o.staff) r.set('staff', o.staff);
  if (o.outlet) r.set('outlet', o.outlet);
  r.set('by_name', util.clip(o.by_name || '', 120));
  r.set('reason', util.clip(o.reason || '', 300));
  r.set('reward', util.clip(o.reward || '', 60));
  r.set('value_minor', o.value_minor || 0);
  r.set('currency', o.currency || '');
  r.set('at', util.nowIso());
  app.save(r);
  return r;
}

/* ---------------------------------------------------------- earning */

/** Points a sale earns under the program. */
function pointsFor(prog, sale) {
  const rate = prog.getFloat('earn_rate');
  if (prog.getString('earn') === 'visit') return Math.max(0, Math.round(rate));
  const exp = L('lib_money').exponent(sale.currency);
  return Math.max(0, Math.floor((Number(sale.net_minor || 0) / Math.pow(10, exp)) * rate));
}

/**
 * A redeem on a check whose loyalty discount went (or whose check was
 * voided) is given back once: its points by an adjust move marked
 * 'returned', its offer opened again.
 */
function giveBack(app, checkId, reason) {
  const util = u();
  if (!checkId) return;
  const rows = util.rows(app, "SELECT guest, CAST(COALESCE(SUM(points), 0) AS INTEGER) AS n FROM loyalty_moves WHERE `check` = {:c} AND (kind = 'redeem' OR reward = 'returned') GROUP BY guest", { guest: '', n: 0 }, { c: checkId });
  for (const r of rows) {
    if (r.n < 0) writeMove(app, { guest: r.guest, kind: 'adjust', points: -r.n, check: checkId, reason: reason, reward: 'returned' });
    refresh(app, r.guest);
    const g = util.byId(app, 'guests', r.guest);
    if (g !== null) {
      const offers = util.jsonOf(g, 'offers', []) || [];
      let changed = false;
      for (const o of offers)
        if (o.check === checkId && o.used_at) {
          delete o.used_at;
          delete o.check;
          changed = true;
        }
      if (changed) {
        g.set('offers', offers);
        app.save(g);
      }
    }
  }
}

/** lib_guests.onCheckClosed: earn the visit's points (a re-closed check corrects them), settle redeems whose discount went. */
function onVisit(app, g, visit, sale, checkRec) {
  const util = u();
  const discounts = checkRec !== null ? util.jsonOf(checkRec, 'discounts', []) || [] : [];
  if (!discounts.some((d) => d && d.reason === 'loyalty')) giveBack(app, sale.check || (checkRec ? checkRec.id : ''), 'The reward came off the check');
  const prog = activeFor(app, sale.outlet);
  if (prog !== null) {
    const want = pointsFor(prog, sale);
    const had = util.one(app, "SELECT CAST(COALESCE(SUM(points), 0) AS INTEGER) AS n, COUNT(*) AS c FROM loyalty_moves WHERE `check` = {:c} AND (kind = 'earn' OR reward = 'reclose')", { n: 0, c: 0 }, { c: sale.check });
    if (had.c === 0 && want > 0) writeMove(app, { guest: g.id, program: prog.id, kind: 'earn', points: want, check: sale.check, sale: sale.id, outlet: sale.outlet, reason: 'Visit ' + sale.receipt_no });
    else if (had.c > 0 && had.n !== want) writeMove(app, { guest: g.id, program: prog.id, kind: 'adjust', points: want - had.n, check: sale.check, sale: sale.id, outlet: sale.outlet, reason: 'Check closed again', reward: 'reclose' });
  }
  refresh(app, g.id);
}

/**
 * The loyalty lines of a receipt: the points this visit earned, the points it
 * redeemed and the guest's balance now. Null when the sale has no guest in a
 * program (and moved no points).
 */
function receiptOf(app, sale) {
  const util = u();
  const checkId = sale.getString('check');
  if (checkId === '') return null;
  const moves = util.one(app, "SELECT CAST(COALESCE(SUM(CASE WHEN kind = 'earn' OR reward = 'reclose' THEN points ELSE 0 END), 0) AS INTEGER) AS earned, CAST(COALESCE(SUM(CASE WHEN kind = 'redeem' THEN -points ELSE 0 END), 0) AS INTEGER) AS used, COUNT(*) AS c, COALESCE(MAX(guest), '') AS guest FROM loyalty_moves WHERE `check` = {:c}", { earned: 0, used: 0, c: 0, guest: '' }, { c: checkId });
  let guest = moves.c > 0 ? moves.guest || '' : '';
  if (guest === '') {
    const chk = util.one(app, 'SELECT guest FROM checks WHERE id = {:c}', { guest: '' }, { c: checkId });
    guest = chk !== null ? chk.guest : '';
  }
  if (guest === '') return null;
  const prog = activeFor(app, sale.getString('outlet'));
  if (prog === null && moves.c === 0) return null;
  return { program: prog !== null ? prog.getString('name') : '', earned: moves.earned, redeemed: moves.used, balance: sumOf(app, guest, null) };
}

/** lib_guests.onCheckVoided: the points of a redeem come back. */
function onCheckVoided(app, checkId) {
  giveBack(app, checkId, 'The check was voided');
}

/* ------------------------------------------------------------- redeem */

/**
 * loyalty.redeem: a reward (by points) or an offer becomes a check discount
 * (reason loyalty) on an open check; the guest is attached when the check
 * has none. No manager approval: the guest pays with points.
 */
function redeemOp(ctx, p) {
  const util = u();
  const C = L('lib_checks');
  let out = null;
  ctx.app.runInTransaction((tx) => {
    const c = Object.assign({}, ctx, { app: tx });
    const g = L('lib_guests').ref(tx, util.req(p, 'guest'));
    const rec = C.editable(c, util.req(p, 'check'), util.has(p, 'expected_version') ? util.int(p, 'expected_version', null, 0) : null);
    const outlet = tx.findRecordById('outlets', rec.getString('outlet'));
    const cur = outlet.getString('currency');
    if ((util.jsonOf(rec, 'discounts', []) || []).length > 0) throw util.fail(409, 'This check already has a discount. Take it off first.', 'check_has_discount');
    const code = util.str(p, 'reward', '');
    const offerCode = util.str(p, 'offer', '');
    if ((code === '') === (offerCode === '')) throw util.fail(400, 'Give a reward code or an offer code.', 'missing_param', { param: 'reward' });
    const bal = balance(tx, g);
    let w;
    let pts = 0;
    if (code !== '') {
      w = bal.rewards.filter((x) => x.code === code)[0];
      if (w === undefined) throw util.fail(404, 'No reward ' + code + ' (loyalty.balance lists them).', 'not_found', { param: 'reward' });
      if (bal.points < w.points) throw util.fail(409, g.getString('name') + ' has ' + bal.points + ' points; ' + w.name + ' needs ' + w.points + '.', 'not_enough_points', { points: bal.points, needs: w.points });
      pts = w.points;
    } else {
      w = bal.offers.filter((x) => x.code === offerCode)[0];
      if (w === undefined) throw util.fail(404, 'No open offer ' + offerCode + ' for this guest.', 'not_found', { param: 'offer' });
    }
    let value = 0;
    if (w.kind === 'item') {
      const line = C.lineRecs(tx, rec.id).filter((l) => l.getString('item') === w.item && l.getString('state') !== 'void' && !l.getBool('comp'))[0];
      if (line === undefined) throw util.fail(409, 'Add ' + (w.item_name || 'the item') + ' to the check first.', 'item_not_on_check', { item: w.item });
      value = line.getInt('unit_minor');
    } else {
      if (cur !== bal.currency) throw util.fail(409, 'This outlet sells in ' + cur + '; money rewards are in ' + bal.currency + '.', 'currency_differs');
      value = w.value_minor;
    }
    const d = { kind: 'amount', minor: value, name: w.name, preset: '', by: c.name || '', staff: c.staffId || '', approver: '', reason: 'loyalty', loyalty: { guest: g.id, reward: code, offer: offerCode } };
    rec.set('discounts', [d]);
    const changed = rec.getString('guest') === '' ? C.putGuest(tx, rec, g.id) : [];
    C.commit(tx, rec);
    C.allergyEvent(c, rec, changed);
    if (code !== '') writeMove(tx, { guest: g.id, program: bal.program ? bal.program.id : '', kind: 'redeem', points: -pts, check: rec.id, outlet: outlet.id, staff: c.staffId || '', by_name: c.name || '', reason: w.name, reward: code, value_minor: value, currency: cur });
    else {
      const offers = util.jsonOf(g, 'offers', []) || [];
      for (const o of offers) if (o.code === offerCode && !o.used_at) {
        o.used_at = util.nowIso();
        o.check = rec.id;
        break;
      }
      g.set('offers', offers);
      tx.save(g);
      writeMove(tx, { guest: g.id, kind: 'redeem', points: 0, check: rec.id, outlet: outlet.id, staff: c.staffId || '', by_name: c.name || '', reason: 'Offer: ' + w.name, reward: offerCode, value_minor: value, currency: cur });
    }
    refresh(tx, g.id);
    out = { check: C.view(tx, tx.findRecordById('checks', rec.id)), balance: balance(tx, tx.findRecordById('guests', g.id)) };
    L('lib_audit').note(ctx, { collection: 'checks', record: rec.id, outlet: outlet.id, summary: 'Loyalty: ' + w.name + ' for ' + g.getString('name') + ' on check ' + rec.getInt('number') });
  });
  return out;
}

/** loyalty.adjust: add or take points by hand, with the reason. */
function adjustOp(ctx, p) {
  const util = u();
  const g = L('lib_guests').ref(ctx.app, util.req(p, 'guest'));
  const pts = util.int(p, 'points', 0, -1000000, 1000000);
  if (pts === 0) throw util.fail(400, 'points is the change, e.g. 50 or -20.', 'missing_param', { param: 'points' });
  const reason = util.text(p, 'reason', 300, '');
  if (reason === '') throw util.fail(400, 'Say why (reason).', 'missing_param', { param: 'reason' });
  const prog = programRec(ctx.app);
  writeMove(ctx.app, { guest: g.id, program: prog ? prog.id : '', kind: 'adjust', points: pts, staff: ctx.staffId || '', by_name: ctx.name || '', reason: reason });
  refresh(ctx.app, g.id);
  L('lib_audit').note(ctx, { collection: 'guests', record: g.id, summary: (pts > 0 ? 'Added ' : 'Took ') + Math.abs(pts) + ' points (' + g.getString('name') + '): ' + reason });
  return balance(ctx.app, ctx.app.findRecordById('guests', g.id));
}

/** A one-time offer for a guest (a recovery offer, a birthday reward). o: { name, kind, value_minor, item, from, days }. */
function grantOffer(app, g, o) {
  const util = u();
  const offers = util.jsonOf(g, 'offers', []) || [];
  const code = slugOf(o.from + '_' + util.token(6).toLowerCase());
  const offer = { code: code, name: util.clip(o.name, 80), kind: o.kind === 'item' ? 'item' : 'amount', from: o.from, created_at: util.nowIso(), expires: util.dayAdd(util.today(app), o.days || 60) };
  if (offer.kind === 'item') {
    offer.item = o.item;
    offer.item_name = o.item_name || '';
  } else offer.value_minor = o.value_minor;
  offers.push(offer);
  g.set('offers', offers.slice(-30));
  app.save(g);
  return offer;
}

module.exports = {
  programRec: programRec,
  programView: programView,
  activeFor: activeFor,
  programOp: programOp,
  programSaveOp: programSaveOp,
  tierOf: tierOf,
  refresh: refresh,
  moveView: moveView,
  balance: balance,
  balanceOp: balanceOp,
  movesOp: movesOp,
  writeMove: writeMove,
  pointsFor: pointsFor,
  onVisit: onVisit,
  onCheckVoided: onCheckVoided,
  receiptOf: receiptOf,
  redeemOp: redeemOp,
  adjustOp: adjustOp,
  grantOffer: grantOffer,
};
