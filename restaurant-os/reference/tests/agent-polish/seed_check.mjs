// The demo seed's realism (agent polish), on a database seeded by tools/dev/seed_demo.mjs
// (--quick or the default) with its --state file:
//   - the roster the seed copies week to week breaks none of the outlet's own rules (breaks,
//     daily and weekly overtime, the weekly limit): no rule warning this week or next
//   - nothing happens before the history window: no no-show (a published shift without its
//     punches) before the first day of punches
//   - the seeded briefing reads like your AI agent's: the weekday not an ISO date, three to five
//     sentences, the day's own figures, the exceptions as they are, one thing to do
//   - a short history still has regulars (the regulars segment is not empty)
//   - managers sign in, so a hand-over reaches a manager; the queue holds no task of an ask the
//     demo already closed (the first op of each job answers already_done for none of them)
//   node seed_check.mjs <app dir> <port> <state file>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg, stateFile] = process.argv.slice(2);
const st = JSON.parse(readFileSync(stateFile, 'utf8'));
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg), app: appDir, owner: st.owner.email, password: st.owner.password });
const O = { as: 'owner' };
const A = { as: 'agent' };
let pass = 0;
let fail = 0;
const t = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || detail === undefined ? '' : ' :: ' + JSON.stringify(detail).slice(0, 600)));
};
const D = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

for (const o of st.outlets) {
  // The roster: this week (copied) and next week (copied from it) break no rule of the outlet.
  const RULES = ['break', 'overtime', 'max_week', 'long_day'];
  const wk = await api.op('schedule.week', { outlet: o.id }, O);
  for (const w of [wk, await api.op('schedule.copy', { outlet: o.id, week: D(wk.week, 7), from: wk.week }, O).then(() => api.op('schedule.week', { outlet: o.id, week: D(wk.week, 7) }, O))]) {
    const bad = [];
    for (const s of w.shifts || []) for (const x of s.warnings || []) if (RULES.includes(x.code)) bad.push(s.day + ' ' + s.start + '-' + s.end + ' ' + s.staff_name + ': ' + x.text);
    t(o.name + ' week of ' + w.week + ': ' + (w.shifts || []).length + ' shifts, none breaks a break, overtime or weekly rule', (w.shifts || []).length > 0 && bad.length === 0, bad.slice(0, 6));
  }
  // Nothing before the history: no no-show before the first punched day.
  const days = await api.op('days.list', { outlet: o.id, limit: 60 }, O);
  const list = Array.isArray(days) ? days : days.days || [];
  const firstDay = list.map((d) => d.day).sort()[0];
  const ts = await api.op('timesheets.period', { outlet: o.id, from: D(firstDay, -7), to: D(firstDay, -1), detail: true }, A);
  const early = (ts.sheets || []).flatMap((s) => (s.exceptions || []).filter((x) => x.code === 'no_show').map((x) => s.staff.display_name + ' ' + x.day));
  t(o.name + ': no shift before the first trading day (' + firstDay + ') left without punches', early.length === 0, early.slice(0, 6));
  const tsw = await api.op('timesheets.period', { outlet: o.id, from: firstDay, to: D(firstDay, 6) }, A);
  t(o.name + ': the first week of punches has no missed break', !(tsw.exceptions_by_code || {}).no_break, tsw.exceptions_by_code);
}

// The briefing of yesterday at the first outlet.
const A0 = st.outlets[0];
const home = await api.op('home.state', { outlet: A0.id }, O).catch(() => null);
const days = await api.op('days.list', { outlet: A0.id, limit: 3 }, O);
const dl = Array.isArray(days) ? days : days.days || [];
const briefed = [];
for (const d of dl) {
  const full = await api.op('days.get', { day: d.id }, O);
  if (full.briefing) briefed.push(full);
}
const b = briefed[0];
t('a seeded briefing exists', b !== undefined, dl.map((d) => d.day));
if (b) {
  const text = b.briefing;
  const sentences = text.split(/(?<=\.)\s+/).filter((x) => x.trim() !== '');
  const weekday = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' }).format(new Date(b.day + 'T12:00:00Z'));
  t('the briefing names the weekday, never an ISO date', text.indexOf(weekday) === 0 && !/\d{4}-\d{2}-\d{2}/.test(text), text.slice(0, 120));
  t('three to five sentences', sentences.length >= 3 && sentences.length <= 5, sentences.length);
  const rep = await api.op('reports.day', { outlet: A0.id, day: b.day }, O);
  const net = new Intl.NumberFormat('en-MY', { style: 'currency', currency: b.currency }).format(rep.net_minor / 100).replace(/\s/g, ' ');
  t('it carries the day\'s own net sales, checks and covers', text.indexOf(net) >= 0 && text.indexOf(rep.checks + ' checks') >= 0 && text.indexOf(rep.covers + ' covers') >= 0, { net, checks: rep.checks, text: text.slice(0, 200) });
  const ex = (b.exceptions || []).filter((x) => ['void', 'comp', 'discount', 'refund'].includes(x.kind));
  const loose = ex.filter((x) => x.approver === '' || x.reason === '');
  const claim = /each with a manager's approval and a reason/.test(text);
  t('the exceptions as they are (no approval claimed that is missing)', ex.length === 0 ? /No voids, comps, discounts or refunds/.test(text) : loose.length > 0 ? !claim && /has no (approver|reason)/.test(text) : claim, { ex: ex.map((x) => [x.kind, x.approver, x.reason]), text });
  t('one thing to do', /ask the manager on duty|proposal in the Inbox/.test(text), text.slice(-160));
}
void home;

// Regulars after a short history.
const reg = await api.op('guests.list', { segment: 'regulars' }, O);
const regList = reg.guests || reg.items || [];
t('the regulars segment has guests (4 visits or more)', regList.length >= 3, { total: reg.total, n: regList.length });

// Managers sign in; a hand-over reaches one.
const members = await api.op('members.list', { role: 'manager', status: 'active' }, O);
const ml = members.members || members.items || members;
t('the managers sign in to the back office, linked to their staff record', Array.isArray(ml) && ml.length >= 2 && ml.every((m) => m.staff), Array.isArray(ml) ? ml.map((m) => m.name) : ml);
const managers = (st.managers || []).map((m) => m.name);
const route = await api.op('inbox.route', { op: 'checks.void-line', request: 'Seed check: void a fired line on a test check (not a real request)' }, A);
t('a hand-over to managers names them', /^Manager \(/.test(route.to) && managers.some((n) => route.to.indexOf(n) >= 0) && route.to.indexOf('no active') < 0, route.to);
const mg = await api.call('auth.login', { email: st.managers[0].email, password: st.managers[0].password }, { as: 'anon' });
t('a manager signs in with the password in the state file', mg.status === 200, mg.body && mg.body.message);

// The queue holds no task of an ask the demo already closed.
const token = readFileSync(join(appDir, '.agent-token'), 'utf8').trim();
const tl = await (await fetch(api.base + '/api/_a2app/tasks?status=submitted', { headers: { 'X-A2App-Token': token } })).json();
const trig = await api.op('agent.triggers', {}, O);
const jobs = Object.fromEntries(trig.jobs.map((j) => [j.job, j]));
const stale = [];
for (const task of tl.tasks || []) {
  const pay = task.request.payload || {};
  const j = jobs[task.request.capability];
  if (!j || !j.first) continue;
  const r = await api.call(j.first.op, { [j.first.param]: pay[j.param] }, A);
  if (r.status === 200 && (r.body.already_done || []).some((x) => x.request === pay.request)) stale.push(task.request.capability);
}
t('no task in the queue for an ask the demo already closed (' + (tl.tasks || []).length + ' waiting)', stale.length === 0, stale);

console.log('\nseed check: ' + pass + '/' + (pass + fail) + ' passed');
if (fail > 0) process.exitCode = 1;
