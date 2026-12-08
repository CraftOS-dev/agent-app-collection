// The demo's labour against its sales (fix 8): every outlet's labour report over the history the seed made.
// Malaysia (lower wages) between 12% and 20%, the other countries between 18% and 32%; everyone rostered punched.
//   node labour_check.mjs <app dir> <port> <seed state file>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [appDir, port, stateFile] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const st = JSON.parse(readFileSync(stateFile, 'utf8'));
const api = client({ port: Number(port), app: appDir, owner: st.owner.email, password: st.owner.password });
const O = { as: 'owner' };
let pass = 0;
let fail = 0;
const t = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail).slice(0, 300) : ''));
};
for (const o of st.outlets) {
  const today = (await api.op('days.current', { outlet: o.id }, O)).day;
  const to = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  const days = await api.op('days.list', { outlet: o.id, limit: 100 }, O);
  const closed = (days.days || days).filter((d) => d.status === 'closed' && d.day <= to);
  const from = closed.map((d) => d.day).sort()[0];
  const rep = await api.op('labour.report', { outlet: o.id, from, to }, O);
  const sum = rep.totals;
  const sales = sum.sales_minor;
  const cost = sum.actual_cost_minor;
  const pct = sales > 0 ? (cost / sales) * 100 : 0;
  const malaysia = o.country === 'MY';
  t(o.name + ' (' + o.country + '): labour ' + pct.toFixed(1) + '% of net sales from ' + from + ' to ' + to, malaysia ? pct >= 12 && pct <= 20 : pct >= 18 && pct <= 32, { sales, cost, worked_h: Math.round(sum.actual_min / 60), scheduled_h: Math.round(sum.scheduled_min / 60), ot_h: Math.round(sum.ot_min / 60) });
  // Everyone on the roster punched: the timesheets of the last full week have every rostered person.
  const crew = Object.values(st.staff).filter((s) => s.outlet === (st.outlets.indexOf(o) === 0 ? 'A' : 'B'));
  const ps = await api.op('timesheets.period', { outlet: o.id, from, to }, O);
  const rows = ps.sheets || [];
  const worked = rows.filter((r) => (r.days || []).some((d) => d.paid_min > 0)).length;
  t(o.name + ': every one of the ' + crew.length + ' crew punched shifts', worked >= crew.length, { worked, rows: rows.length });
}
console.log('\nlabour check: ' + pass + '/' + (pass + fail) + ' passed');
process.exitCode = fail > 0 ? 1 : 0;
