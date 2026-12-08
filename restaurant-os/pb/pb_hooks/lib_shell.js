/// <reference path="../pb_data/types.d.ts" />
/**
 * app.shell: the one read every screen makes on load and refresh
 * (kernel-contract 2.1): who is calling (a member, a paired device and the
 * person switched in, or your AI agent), the business with its setup
 * checklist, the outlets the caller may see and the current one, the
 * shipped modules, the Inbox counts, your AI agent's state, the trading day
 * and the time. Kept to a handful of indexed queries.
 *
 * app.status (public): whether setup is needed, the version, the name.
 */

const AGENT_CONNECTED_MS = 15 * 60 * 1000;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

let _version = null;
function version() {
  if (_version === null) {
    try {
      const m = JSON.parse(toString($os.readFile($filepath.join(__hooks, '..', '..', 'manifest.json'))));
      _version = String(m.appVersion || m.version || '1.0.0');
    } catch {
      _version = '1.0.0';
    }
  }
  return _version;
}

function status(ctx) {
  const u = L('lib_util');
  const s = L('lib_settings').row(ctx.app);
  return { setup_needed: u.count(ctx.app, 'SELECT COUNT(*) AS n FROM members') === 0, version: version(), business_name: s.getString('business_name') };
}

function who(ctx) {
  const auth = L('lib_auth');
  if (ctx.isAgent) return { kind: 'agent', levels: ctx.levels };
  if (ctx.device !== null) {
    return { kind: 'device', device: L('lib_devices').brief(ctx.device), staff: ctx.staff ? L('lib_devices').staffBrief(ctx.app, ctx.staff) : null };
  }
  const m = ctx.member;
  return {
    kind: 'member',
    member: {
      id: m.id,
      name: m.getString('name'),
      email: m.getString('email'),
      role: ctx.role ? { code: ctx.roleCode, name: ctx.role.getString('name') } : null,
      levels: ctx.levels,
      limits: ctx.limits,
      outlets: auth.scope(ctx),
      staff: ctx.staffId || '',
      owner: ctx.owner,
      admin: auth.can(ctx, 'admin', 'edit'),
      lands_on: ctx.role ? ctx.role.getString('lands_on') : '#/home',
      language: String((L('lib_util').jsonOf(m, 'prefs', {}) || {}).language || ''),
    },
  };
}

function shell(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const outlets = L('lib_outlets').list(ctx).filter((o) => o.active);
  const current = L('lib_outlets').pick(ctx, u.str(p, 'outlet', ''));
  if (current !== null && ctx.member !== null && ctx.member.getString('last_outlet') !== current.id) {
    try {
      u.exec(app, 'UPDATE members SET last_outlet = {:o} WHERE id = {:id}', { o: current.id, id: ctx.memberId });
    } catch {
      /* remembered next time */
    }
  }
  const s = L('lib_settings').row(app);
  const setup = L('lib_settings').steps(app, current ? current.id : '');
  const asks = L('lib_agent').counts(app);
  let proposals = 0;
  let alerts = 0;
  let waiting = 0;
  if (ctx.member !== null || ctx.isAgent) proposals = L('lib_proposals').pendingCount(ctx);
  if (ctx.member !== null) {
    alerts = u.count(app, 'SELECT COUNT(*) AS n FROM notifications WHERE member = {:m} AND read = FALSE', { m: ctx.memberId });
    if (L('lib_auth').can(ctx, 'admin', 'edit')) waiting = u.count(app, "SELECT COUNT(*) AS n FROM members WHERE status = 'waiting'");
  }
  const seen = L('lib_settings').agentLastSeen(app);
  const seenMs = Date.parse(seen);
  return {
    who: who(ctx),
    business: { name: s.getString('business_name'), service_style: s.getString('service_style') || 'both', setup: setup },
    outlets: outlets.map((o) => ({ id: o.id, name: o.name, code: o.code, country: o.country, currency: o.currency, locale: o.locale, timezone: o.timezone, tax_mode: o.tax_mode, language: o.language })),
    outlet: current ? current.id : '',
    modules: L('lib_catalog').modules(),
    counts: { inbox: ctx.device !== null ? 0 : proposals + waiting + asks.unanswered, proposals: ctx.device !== null ? 0 : proposals, asks_open: asks.open, alerts: alerts },
    agent: { connected: !Number.isNaN(seenMs) && Date.now() - seenMs < AGENT_CONNECTED_MS, last_seen: seen, open_asks: asks.open },
    today: current ? L('lib_outlets').today(app, current.id) : u.today(app),
    now: u.nowIso(),
  };
}

module.exports = { shell: shell, status: status, version: version };
