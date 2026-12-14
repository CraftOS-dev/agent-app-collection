/// <reference path="../pb_data/types.d.ts" />
/**
 * The app as a whole: a small status for the sidebar and the agent, what the
 * person is looking at (app.context), and the agent's last visit.
 */

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function status(app) {
  const u = U();
  const S = require(`${__hooks}/lib_settings.js`);
  const Mail = require(`${__hooks}/lib_mail.js`);
  const st = S.row(app);
  const ch = Mail.publicChannel(app);
  const seen = u.ms(st.getString('agent_seen_at'));
  return {
    newsletter: st.getString('newsletter_name') || st.getString('sender_name'),
    timezone: st.getString('timezone'),
    subscribers: u.count(app, "SELECT COUNT(*) AS n FROM subscribers WHERE status = 'subscribed'"),
    drafts: u.count(app, "SELECT COUNT(*) AS n FROM issues WHERE kind = 'issue' AND status = 'draft'"),
    scheduled: u.count(app, "SELECT COUNT(*) AS n FROM issues WHERE kind = 'issue' AND status = 'scheduled'"),
    sending: u.count(app, "SELECT COUNT(*) AS n FROM issues WHERE kind = 'issue' AND status IN ('sending','paused')"),
    // Something to send now (a sending issue, or one due within 15 s): the screens keep the sending going.
    send_due: u.count(app, "SELECT COUNT(*) AS n FROM jobs WHERE status = 'asked' AND request_id = ''") > 0 || (ch.set_up && ch.kind !== 'agent' && u.count(app, "SELECT COUNT(*) AS n FROM issues WHERE (status = 'sending' AND (wait_until = '' OR wait_until <= {:t})) OR (status = 'scheduled' AND scheduled_at <= {:soon})", { t: u.pbTime(), soon: u.pbTime(Date.now() + 15000) }) > 0),
    channel: { set_up: ch.set_up, preset: ch.preset || '', name: ch.name || '', kind: ch.kind || '', verified: !!ch.verified, error: ch.last_error || '' },
    public_ok: S.publicBase(st) !== '',
    public_temporary: S.publicBase(st) !== '' && S.isTemporary(st.getString('public_url')),
    // The free web address is on its way: the screens keep it going.
    tunnel_busy: require(`${__hooks}/lib_tunnel.js`).busy(app, st),
    ai: require(`${__hooks}/_craftbot_bridge.js`).llmAvailable(),
    agent_seen: seen ? new Date(seen).toISOString() : '',
    agent_recent: seen > Date.now() - 10 * 60000,
    jobs_open: u.count(app, "SELECT COUNT(*) AS n FROM jobs WHERE status IN ('asked','working')"),
    craftbot: Mail.craftbotHere(),
  };
}

/** The screens report where the person is (so the agent can ask app.context). */
function ui(app, e, p) {
  const u = U();
  const view = {
    view: u.str(p, 'view', '').slice(0, 40),
    issue: u.str(p, 'issue', '').slice(0, 20),
    subscriber: u.str(p, 'subscriber', '').slice(0, 20),
    at: Date.now(),
  };
  app.store().set('nl.view', view);
  return { ok: true };
}

function context(app) {
  const v = app.store().get('nl.view');
  if (!v || Date.now() - v.at > 30 * 60000) return { looking_at: 'nothing open (no screen reported in the last 30 minutes)' };
  const out = { view: v.view, since: new Date(v.at).toISOString() };
  const u = U();
  if (v.issue) {
    const i = u.byId(app, 'issues', v.issue);
    if (i) out.issue = { id: i.id, subject: i.getString('subject') || 'Untitled issue', status: i.getString('status') };
  }
  if (v.subscriber) {
    const s = u.byId(app, 'subscribers', v.subscriber);
    if (s) out.subscriber = { id: s.id, email: s.getString('email') };
  }
  return out;
}

/** Note the agent's visit (at most once a minute). */
function touchAgent(app) {
  const store = app.store();
  const last = store.get('nl.agentTouch') || 0;
  if (Date.now() - last < 60000) return;
  store.set('nl.agentTouch', Date.now());
  try {
    const st = require(`${__hooks}/lib_settings.js`).row(app);
    st.set('agent_seen_at', U().pbTime());
    app.saveNoValidate(st);
  } catch (err) {
    console.error('[newsletter] agent visit not noted:', err);
  }
}

/** An operation's parameters (or every operation in one line each), from operations.json. */
function help(app, p) {
  const u = U();
  let ops = [];
  try {
    ops = JSON.parse(toString($os.readFile($filepath.join(__hooks, '..', '..', 'operations.json')))).operations || [];
  } catch {
    ops = [];
  }
  const name = u.str(p, 'op', '');
  if (name === '') {
    const out = {};
    for (const o of ops) (out[o.module] = out[o.module] || []).push(o.name + (o.destructive ? ' (needs the person\u2019s approval)' : '') + ': ' + o.description);
    return { operations: out, more: 'app.help --op {name} lists one operation\u2019s parameters.' };
  }
  const op = ops.find((o) => o.name === name || o.name.split('.')[1] === name);
  if (!op) throw u.fail(404, 'No operation "' + name + '". app.help without --op lists them all.');
  const params = {};
  for (const k of Object.keys(op.params || {})) {
    const v = op.params[k];
    params[k] = (v.required ? 'required ' : '') + v.type + (v.values ? ' (' + v.values.join('|') + ')' : '') + ': ' + (v.description || '');
  }
  return { operation: op.name, module: op.module, description: op.description, needs_approval: !!op.destructive, params: params };
}

module.exports = { status: status, ui: ui, context: context, touchAgent: touchAgent, help: help };
