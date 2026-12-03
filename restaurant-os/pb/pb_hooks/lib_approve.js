/// <reference path="../pb_data/types.d.ts" />
/**
 * Manager approvals at the point of action (BUILD_SPEC 3.3.5, POS
 * lib_auth APPROVABLE).
 *
 * An op declares `approve: '<rule>'`. The acting person's role limits
 * decide whether the action needs a manager: when it does, the op answers
 * 409 { code: 'needs_approval', data: { rule, reasons, approvers } } and
 * changes nothing. The screen shows the PIN pad: a staff member of this
 * outlet whose role may approve (limits.approve, and whose own limits allow
 * the action) enters their PIN and picks a reason code; the screen repeats
 * the same call adding `approver` (staff id), `approver_pin` and `reason`.
 * A wrong PIN answers 403 approver_pin_wrong and counts toward that
 * person's lockout (409 pin_locked). The approval is one-time: it covers
 * this one call, is kept in approvals_used, and the audit row names the
 * approver and the reason. Your AI agent never approves.
 *
 * Rules and the role limit each checks:
 *   void_fired      void_after_fire     a line already sent to the kitchen
 *   discount_over   discount_pct_max    a discount above the role's percentage
 *   comp_over       comp_minor_max      a comp above the role's amount (null = no cap)
 *   refund          refund
 *   cash_move       cash
 *   reopen_check    reopen
 *   no_sale         no_sale
 *   price_override  price_override
 *   deposit_waive   deposit_waive
 *
 * How an op uses it:
 *   - Flag rules (all but discount_over and comp_over): the dispatcher checks
 *     before the handler runs, unless the op says `approve_in: 'handler'`.
 *   - `approve_in: 'handler'` (needed for discount_over and comp_over, and for
 *     a flag rule that applies only sometimes, such as void_fired for a line
 *     already fired): the handler calls, before it writes anything,
 *       require(`${__hooks}/lib_approve.js`).need(ctx, { when: line.state !== 'held' })
 *       require(`${__hooks}/lib_approve.js`).need(ctx, { pct: 25 })
 *       require(`${__hooks}/lib_approve.js`).need(ctx, { amount_minor: 1500 })
 *     It returns null (no approval needed) or { rule, approver, reason } and
 *     throws 409 needs_approval otherwise.
 * The approver's PIN is checked by the dispatcher before the handler, outside
 * any transaction, so wrong tries always count.
 */

const RULES = {
  void_fired: { limit: 'void_after_fire', label: 'Void after firing' },
  discount_over: { limit: 'discount_pct_max', label: 'Discount over the limit', value: 'pct' },
  comp_over: { limit: 'comp_minor_max', label: 'Comp over the limit', value: 'amount_minor' },
  refund: { limit: 'refund', label: 'Refund' },
  cash_move: { limit: 'cash', label: 'Cash in or out' },
  reopen_check: { limit: 'reopen', label: 'Reopen a closed check' },
  no_sale: { limit: 'no_sale', label: 'Open the drawer without a sale' },
  price_override: { limit: 'price_override', label: 'Change a price' },
  deposit_waive: { limit: 'deposit_waive', label: 'Waive a deposit' },
};
const APPROVAL_MINUTES = 30;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function ruleDef(rule) {
  const d = RULES[rule];
  if (d === undefined) throw u().fail(400, 'Unknown approval rule ' + rule + '. Rules: ' + Object.keys(RULES).join(', '), 'invalid_param', { param: 'rule' });
  return d;
}

/** Do these limits allow the action without a manager? */
function allows(limits, rule, opts) {
  const d = ruleDef(rule);
  const o = opts || {};
  if (d.value === 'pct') {
    const pct = Number(o.pct);
    if (!Number.isFinite(pct)) throw new Error('lib_approve.need: discount_over needs { pct }');
    return pct <= limits.discount_pct_max;
  }
  if (d.value === 'amount_minor') {
    const amt = Number(o.amount_minor);
    if (!Number.isFinite(amt)) throw new Error('lib_approve.need: comp_over needs { amount_minor }');
    return limits.comp_minor_max === null || amt <= limits.comp_minor_max;
  }
  return limits[d.limit] === true;
}

function reasonsOf(app, rule) {
  return u()
    .findMany(app, 'approve_reasons', 'rule = {:r} && active = true', 'sort,label', 0, { r: rule })
    .map((r) => ({ rule: rule, code: r.getString('code'), label: r.getString('label') }));
}

/** Staff who could approve this here: active, PIN set, at the outlet, role may approve and allows the action. */
function approversFor(app, outletId, rule, opts, exceptStaff) {
  const auth = L('lib_auth');
  const util = u();
  const roles = {};
  for (const r of util.findMany(app, 'roles', '1=1', 'sort')) roles[r.id] = r;
  return util
    .findMany(app, 'staff', 'active = true && pin_set = true', 'name', 0)
    .filter((s) => {
      if (s.id === exceptStaff) return false;
      const lim = auth.limitsOfRole(roles[s.getString('role')] || null);
      if (!lim.approve || !allows(lim, rule, opts)) return false;
      const outs = L('lib_staff').outletsOf(s);
      return !outletId || outs.length === 0 || outs.indexOf(outletId) >= 0;
    })
    .map((s) => ({ id: s.id, display_name: s.getString('display_name') || s.getString('name') }));
}

/** The outlet an approval is checked at: the device's, else the op's outlet param. */
function outletOfCall(ctx, params) {
  if (ctx.device !== null && ctx.outlet) return ctx.outlet;
  return params && typeof params.outlet === 'string' ? params.outlet : '';
}

/**
 * Dispatcher, before the handler: an op with `approve` was called with
 * approver params. Check the approver and their PIN now (wrong tries count
 * outside any transaction) and keep the candidate for need().
 */
function prepare(ctx, spec, input, params) {
  const util = u();
  if (input === null) return;
  if (ctx.isAgent) throw util.fail(403, 'Your AI agent never approves. ' + L('lib_auth').handOff(spec.name), 'agent_not_permitted', { op: spec.name });
  const rule = spec.approve;
  if (input.approver === '' || input.approver_pin === '') throw util.fail(400, 'An approval needs approver (the manager) and approver_pin.', 'missing_param', { param: input.approver === '' ? 'approver' : 'approver_pin' });
  const app = ctx.app;
  const s = L('lib_staff').ref(app, input.approver);
  if (ctx.staffId !== '' && s.id === ctx.staffId) throw util.fail(409, 'Someone else approves your own action.', 'self_approval');
  const role = util.byId(app, 'roles', s.getString('role'));
  const lim = L('lib_auth').limitsOfRole(role);
  if (!lim.approve) throw util.fail(403, (s.getString('display_name') || s.getString('name')) + ' cannot approve.', 'approver_not_permitted');
  const outlet = outletOfCall(ctx, params);
  const outs = L('lib_staff').outletsOf(s);
  if (outlet !== '' && outs.length > 0 && outs.indexOf(outlet) < 0) throw util.fail(403, (s.getString('display_name') || s.getString('name')) + ' does not work at this outlet.', 'approver_not_permitted');
  L('lib_staff').verifyPin(app, s, input.approver_pin, { op: spec.name, device: ctx.deviceId, outlet: outlet, as: 'approver' });
  const reasons = reasonsOf(app, rule);
  const reason = reasons.filter((r) => r.code === input.reason)[0];
  if (reason === undefined) throw util.fail(400, 'Pick a reason: ' + reasons.map((r) => r.code).join(', '), 'invalid_param', { param: 'reason', reasons: reasons });
  ctx.ap.candidate = { rule: rule, approver: s, approver_limits: lim, reason: reason, outlet: outlet };
}

/**
 * Does this action need a manager, and is there one? Returns null (not
 * needed) or the approval { rule, approver: { id, name }, reason: { code,
 * label } }; throws 409 needs_approval when one is needed and none was given.
 * opts: { rule?, when?, pct?, amount_minor?, outlet? }.
 */
function need(ctx, opts) {
  const util = u();
  const o = opts || {};
  const rule = o.rule || (ctx.spec && ctx.spec.approve) || '';
  ruleDef(rule);
  if (o.when === false) return null;
  if (ctx.isAgent) throw util.fail(403, 'Your AI agent cannot do this: it needs a person (and a manager for an approval).', 'agent_not_permitted');
  if (ctx.actor === 'system') return null;
  if (allows(ctx.limits, rule, o)) return null;
  const c = ctx.ap.candidate;
  if (c && c.rule === rule && allows(c.approver_limits, rule, o)) {
    ctx.ap.approval = { rule: rule, approver: { id: c.approver.id, name: c.approver.getString('display_name') || c.approver.getString('name') }, reason: { code: c.reason.code, label: c.reason.label }, outlet: c.outlet || o.outlet || '' };
    return ctx.ap.approval;
  }
  const outlet = o.outlet || outletOfCall(ctx, ctx.params || {});
  const approvers = approversFor(ctx.app, outlet, rule, o, ctx.staffId);
  const wrongApprover = c && c.rule === rule ? (c.approver.getString('display_name') || c.approver.getString('name')) + ' cannot approve this much. ' : '';
  throw util.fail(409, wrongApprover + RULES[rule].label + ' needs a manager\'s approval.', 'needs_approval', { rule: rule, reasons: reasonsOf(ctx.app, rule), approvers: approvers });
}

/** Dispatcher, after the handler succeeded: keep the one-time approval. */
function record(ctx, spec, auditRecord) {
  if (!ctx.ap.approval) return null;
  const util = u();
  const a = ctx.ap.approval;
  const r = util.newRecord(ctx.app, 'approvals_used');
  r.set('rule', a.rule);
  r.set('approver', a.approver.id);
  r.set('approver_name', a.approver.name);
  r.set('actor_kind', ctx.actor || '');
  r.set('actor_staff', ctx.staffId || '');
  r.set('actor_member', ctx.memberId || '');
  r.set('device', ctx.deviceId || '');
  r.set('outlet', a.outlet || '');
  r.set('reason', a.reason.code);
  r.set('reason_label', a.reason.label);
  r.set('op', spec.name);
  r.set('record', util.clip(auditRecord || '', 30));
  r.set('used_at', util.nowIso());
  r.set('expires', new Date(Date.now() + APPROVAL_MINUTES * 60000).toISOString());
  ctx.app.save(r);
  return r.id;
}

/* ------------------------------------------------------------------ ops */

/** approve.reasons: the reason codes, of one rule or all. */
function reasonsOp(ctx, p) {
  const util = u();
  const rule = util.str(p, 'rule', '');
  if (rule !== '') {
    ruleDef(rule);
    return reasonsOf(ctx.app, rule);
  }
  return util.findMany(ctx.app, 'approve_reasons', 'active = true', 'rule,sort,label', 0).map((r) => ({ rule: r.getString('rule'), code: r.getString('code'), label: r.getString('label') }));
}

/** approve.reasons-save: the full list of reason codes of one rule. */
function reasonsSaveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rule = util.req(p, 'rule');
  ruleDef(rule);
  const raw = util.list(p, 'reasons');
  if (raw === undefined || raw.length === 0) throw util.fail(400, 'reasons is a list of {code, label}, at least one.', 'missing_param', { param: 'reasons' });
  if (raw.length > 30) throw util.fail(400, 'At most 30 reasons.', 'invalid_param', { param: 'reasons' });
  const seen = {};
  const rows = raw.map((r, i) => {
    const code = String((r && r.code) || '').trim();
    const label = util.squash(String((r && r.label) || ''));
    if (!/^[a-z0-9_]{1,40}$/.test(code)) throw util.fail(400, 'reasons[' + i + '].code is lower case letters, digits and _.', 'invalid_param', { param: 'reasons' });
    if (label === '' || label.length > 120) throw util.fail(400, 'reasons[' + i + '].label is a short label.', 'invalid_param', { param: 'reasons' });
    if (seen[code]) throw util.fail(400, 'Two reasons use the code ' + code + '.', 'invalid_param', { param: 'reasons' });
    seen[code] = true;
    return { code: code, label: label };
  });
  const before = reasonsOf(app, rule);
  app.runInTransaction((tx) => {
    const cur = util.findMany(tx, 'approve_reasons', 'rule = {:r}', '', 0, { r: rule });
    rows.forEach((v, i) => {
      let rec = cur.filter((x) => x.getString('code') === v.code)[0];
      if (rec === undefined) {
        rec = util.newRecord(tx, 'approve_reasons');
        rec.set('rule', rule);
        rec.set('code', v.code);
      }
      rec.set('label', v.label);
      rec.set('sort', (i + 1) * 10);
      rec.set('active', true);
      tx.save(rec);
    });
    for (const rec of cur) {
      if (!seen[rec.getString('code')]) {
        rec.set('active', false);
        tx.save(rec);
      }
    }
    L('lib_audit').write(L('lib_auth').withApp(ctx, tx), { op: 'approve.reasons-save', collection: 'approve_reasons', record: '', summary: 'Changed the reasons for ' + RULES[rule].label.toLowerCase(), before: before, after: rows });
  });
  ctx.audited = true;
  return reasonsOf(app, rule);
}

/** approve.rules: the rules with the role limit each checks (Settings shows them). */
function rulesOp() {
  return Object.keys(RULES).map((k) => ({ rule: k, label: RULES[k].label, limit: RULES[k].limit }));
}

module.exports = { RULES: RULES, allows: allows, approversFor: approversFor, prepare: prepare, need: need, record: record, reasonsOf: reasonsOf, reasonsOp: reasonsOp, reasonsSaveOp: reasonsSaveOp, rulesOp: rulesOp };
