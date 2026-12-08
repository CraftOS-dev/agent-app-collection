// Rule packs end to end on a freshly reset database (phase6-contract 1):
// empty-database sweep (anonymous, agent, then owner, a manager member and
// the agent), built-ins seeded active and draft, apply on a fresh outlet
// writes the expected dated rows and undo takes them back, a dated change
// takes effect on its trading day in lib_calc, forbidden options at the
// register with the reason (Mexico automatic tip, California undisclosed
// fee until the menu is confirmed, Australia card surcharge from
// 2026-10-01), completing a draft and activating it with the PIN only when
// its vectors pass, the agent's check fires once and its draft lands as a
// draft, and the agent can neither activate nor apply.
//
// Needs the scratch-only op test.price (testhooks/) and events.json with
// pack_update_check (scratch_events.mjs).
//   node flows.mjs <app dir> <port>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3253);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const base = 'http://127.0.0.1:' + port;
const agentToken = readFileSync(join(appDir, '.agent-token'), 'utf8').trim();

const results = [];
function t(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : ''));
  return !!ok;
}
const O = { as: 'owner' };
const P = { as: 'owner', pin: true };
const A = { as: 'agent' };
const tasks = async () => {
  const r = await fetch(base + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': agentToken } });
  const j = await r.json();
  return j.tasks || (j.result && j.result.tasks) || j.items || [];
};

/* ------------------------------------------------- sweep before setup */

const READS = (outlet) => [
  ['packs.list', {}],
  ['packs.list', { country: 'US', status: 'active', level: 'city' }],
  ['packs.get', { pack: 'my' }],
  ['packs.get', { pack: 'br' }],
  ['packs.get', { pack: 'nope' }],
  ['packs.get', {}],
  ['outlet-packs.get', outlet ? { outlet } : {}],
  ['outlet-packs.preview', outlet ? { outlet } : {}],
  ['outlet-packs.resolve', { domain: 'tax' }],
  ['outlet-packs.resolve', { domain: 'labour', day: '2027-01-01' }],
  ['outlet-packs.resolve', {}],
  ['outlet-packs.check', { option: 'card_surcharge' }],
  ['outlet-packs.check', { option: 'auto_tip', day: 'bad' }],
  ['outlet-packs.check', {}],
];
async function sweep(label, as, outlet) {
  const bad = [];
  for (const [name, params] of READS(outlet)) {
    const r = await api.call(name, params, { as });
    if (r.status >= 500) bad.push(name + ' ' + JSON.stringify(params) + ' -> ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
  }
  t('sweep ' + label + ': no 5xx on ' + READS(outlet).length + ' reads', bad.length === 0, bad);
}
await sweep('before setup, anonymous', 'anon');
await sweep('before setup, agent', 'agent');

/* --------------------------------------------------------------- setup */

const s = await api.setup();
const my = s.outlet.id;
await sweep('empty outlet, owner', 'owner', my);
await sweep('empty outlet, agent', 'agent', my);
const su = await api.call('auth.signup', { name: 'Mina Manager', email: 'mina@restaurant.test', password: 'mgr-pass-123' }, { as: 'anon' });
const members = await api.op('members.list', {}, O);
const mina = members.members.filter((m) => m.email === 'mina@restaurant.test')[0];
await api.op('members.update', { member: mina.id, role: 'manager' }, P);
const M = { as: { email: 'mina@restaurant.test', password: 'mgr-pass-123' } };
t('a manager member signs up and is made manager', su.status === 200 && mina !== undefined, su.body);
await sweep('empty outlet, manager', M.as, my);

/* ------------------------------------------------- built-ins and reads */

const list = await api.op('packs.list', {}, O);
const byCode = {};
for (const p of list.packs) byCode[p.code] = p;
t('21 built-in packs seeded: 19 active, 2 drafts', list.packs.length === 21 && list.counts.active === 19 && list.counts.draft === 2, list.counts);
t('ae-du and br ship as drafts', byCode['ae-du'].status === 'draft' && byCode.br.status === 'draft');
t('every active pack passes its vectors', list.packs.filter((p) => p.status === 'active').every((p) => p.vectors.total > 0 && p.vectors.passed === p.vectors.total), list.packs.map((p) => p.code + ' ' + p.vectors.passed + '/' + p.vectors.total));
const gmy = await api.op('packs.get', { pack: 'my' }, A);
t('the agent reads a pack: data, sources with dates, vectors run now', gmy.readiness.ok && gmy.pack.sources.length >= 10 && gmy.pack.sources.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.retrieved)) && gmy.vectors.passed === gmy.vectors.total, gmy.vectors);
const official = gmy.pack.vectors.filter((v) => v.name.indexOf('Customs Example 5') === 0)[0];
t('Malaysia: the Customs example vector passes (SST 1.30, total 25.06, cash 25.05)', official && official.result.status === 'pass', official);
const gbr = await api.op('packs.get', { pack: 'br' }, O);
t('Brazil draft lists its unknowns and waits', gbr.pack.unknowns.length === 6 && !gbr.readiness.ok && gbr.vectors.waiting === 3 && gbr.can.complete === true && gbr.can.activate === false, gbr.readiness);
const gdu = await api.op('packs.get', { pack: 'ae-du' }, O);
t('Dubai draft: vectors pass, two values to confirm', gdu.vectors.passed === 2 && gdu.pack.unknowns.length === 2 && gdu.pack.unknowns.every((x) => x.kind === 'confirm'), gdu.pack.unknowns);

/* ------------------------------------------------- apply on Malaysia */

const taxBefore = await api.op('tax.list', { outlet: my }, O);
let rules = await api.op('outlet-packs.get', { outlet: my }, O);
t('Malaysia stack: country my active, no state, no city', rules.levels[0].code === 'my' && rules.levels[0].status === 'active' && rules.levels[1].status === 'none' && rules.levels[2].status === 'none', rules.levels);
t('the preview replaces the setup rows with the pack rows and sets labour', rules.preview && rules.preview.tax.add.length === 3 && rules.preview.tax.add.every((a) => a.code === 'my' && a.rate_bp === 600) && rules.preview.labour !== null && !rules.up_to_date, rules.preview);
const denied = await api.call('outlet-packs.apply', { outlet: my }, A);
t('the agent cannot apply a pack', denied.status >= 400 && denied.status < 500, denied);
const noPin = await api.call('outlet-packs.apply', { outlet: my }, O);
t('apply needs the PIN', noPin.status >= 400 && noPin.status < 500, noPin.body);
let ap = await api.op('outlet-packs.apply', { outlet: my }, P);
t('apply writes 3 dated tax rows with source my', ap.applied === true && ap.apply.counts.tax_added === 3, ap.apply && ap.apply.counts);
const taxAfter = await api.op('tax.list', { outlet: my }, O);
t('tax.list: SST 6% rows sourced from the pack, from today', taxAfter.filter((r) => r.in_force).length === 3 && taxAfter.every((r) => r.source === 'my' && r.rate_bp === 600 && r.effective_from === rules.today), taxAfter);
const lab = await api.op('labour.settings', { outlet: my }, O);
t('labour settings: Malaysia, the pack values in force', lab.country === 'MY' && lab.saved === true && lab.rules.max_week_min === 2700, { country: lab.country, saved: lab.saved });
const again = await api.op('outlet-packs.apply', { outlet: my }, P);
t('applying again changes nothing', again.applied === false && again.up_to_date === true, again);
rules = await api.op('outlet-packs.get', { outlet: my }, O);
t('the Rules read says up to date with the apply in the history', rules.up_to_date === true && rules.history[0].status === 'applied' && rules.levels[0].applied !== null, rules.history[0]);
const un = await api.op('outlet-packs.undo', { apply: ap.apply.id }, P);
const taxUndone = await api.op('tax.list', { outlet: my }, O);
const sig = (rows) => rows.map((r) => r.class_code + r.rate_bp + r.label + r.source + r.mode).sort().join(';');
t('undo removes the pack rows and puts the setup rows back', un.apply.status === 'undone' && sig(taxUndone) === sig(taxBefore), { before: sig(taxBefore), after: sig(taxUndone) });
const lab2 = await api.op('labour.settings', { outlet: my }, O);
t('undo removes the labour settings the apply created', lab2.saved === false, lab2.saved);
const un2 = await api.call('outlet-packs.undo', { apply: ap.apply.id }, P);
t('an apply is undone once', un2.status === 409, un2.body);
ap = await api.op('outlet-packs.apply', { outlet: my }, P);
t('apply again after undo', ap.applied === true);

/* ----------------------------------------- the register: Malaysia stays */

await api.op('outlets.update', { outlet: my, service_charge: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: false, label: 'Service charge' } }, O);
let st = await api.op('register.state', { outlet: my }, O);
t('Malaysia: the 10% service charge is allowed', st.outlet.service_charge.applies === 'always' && !st.outlet.service_charge.blocked, st.outlet.service_charge);
let pr = await api.op('test.price', { outlet: my, day: rules.today, mode: 'counter', lines: JSON.stringify([{ class: 'food', unit_minor: 1560 }, { class: 'drink', unit_minor: 600 }]) }, O);
t('Malaysia priced as the Customs example: service 2.16, SST 1.30, total 25.06', pr.service_minor === 216 && pr.tax_minor === 130 && pr.total_minor === 2506, pr);

/* ---------------------------------------- Mexico: no automatic tip */

const mx = (await api.op('outlets.add', { name: 'Polanco', country: 'MX', city: 'Mexico City', taxes: [{ class: 'food', name: 'IVA', label: 'IVA 16%', rate_bp: 1600, mode: 'all' }, { class: 'drink', name: 'IVA', label: 'IVA 16%', rate_bp: 1600, mode: 'all' }] }, O)).id;
await api.op('outlets.update', { outlet: mx, service_charge: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: true, label: 'Propina' } }, O);
st = await api.op('register.state', { outlet: mx }, O);
t('Mexico: the register gets no automatic tip, with the reason', st.outlet.service_charge.applies === 'never' && st.outlet.service_charge.blocked && st.outlet.service_charge.blocked.option === 'auto_tip' && /Mexico/.test(st.outlet.service_charge.blocked.reason), st.outlet.service_charge);
pr = await api.op('test.price', { outlet: mx, day: rules.today, mode: 'counter', lines: JSON.stringify([{ class: 'food', unit_minor: 10000 }]) }, O);
t('Mexico: lib_calc charges no service on an eat-in check', pr.service_minor === 0 && pr.total_minor === 10000, pr);
const cats = await api.op('categories.add', { name: 'Platos' }, O);
const taco = await api.op('items.add', { name: 'Tacos', category: cats.id, price: '100', outlet_prices: JSON.stringify({ [mx]: { default: '100.00' } }), tax_class: 'food' }, O);
await api.op('menus.add', { outlet: mx, name: 'Todo el dia' }, O);
let chk = await api.op('checks.open', { outlet: mx, mode: 'counter', lines: [{ item: taco.id, qty: 1 }] }, O);
t('Mexico: a real counter check has no service charge', chk.totals.service_minor === 0, chk.totals);
chk = await api.op('checks.update', { check: chk.id, service: 'waive', expected_version: chk.version }, O);
const back = await api.call('checks.update', { check: chk.id, service: 'apply', expected_version: chk.version }, O);
t('Mexico: putting the service charge back is refused with the reason', back.status === 409 && back.body.code === 'forbidden_option' && /voluntary/.test(back.body.message), back.body);
let chkMx = await api.op('outlet-packs.check', { outlet: mx, option: 'auto_tip' }, A);
t('the agent reads why: auto_tip forbidden by mx with its source', chkMx.forbidden === true && chkMx.code === 'mx' && chkMx.source && /PROFECO|propina/i.test(chkMx.source.title + chkMx.reason), chkMx);

/* ------------------------- California: a fee only when the menu shows it */

const la = (await api.op('outlets.add', { name: 'Silver Lake', country: 'US', region: 'CA', city: 'Los Angeles', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 950, mode: 'all' }] }, O)).id;
await api.op('outlets.update', { outlet: la, service_charge: { rate_bp: 1800, applies: 'party', party_min: 6, taxable: false, label: 'Service fee' } }, O);
st = await api.op('register.state', { outlet: la }, O);
t('California: an undisclosed fee is refused at the register with the reason', st.outlet.service_charge.applies === 'never' && st.outlet.service_charge.blocked && st.outlet.service_charge.blocked.option === 'undisclosed_fee' && /California/.test(st.outlet.service_charge.blocked.reason), st.outlet.service_charge);
pr = await api.op('test.price', { outlet: la, day: rules.today, mode: 'dine_in', covers: 8, lines: JSON.stringify([{ class: 'food', unit_minor: 10000 }]) }, O);
t('California: lib_calc charges no fee for a party of 8 before the confirmation', pr.service_minor === 0, pr);
const agentConf = await api.call('outlet-packs.settings', { outlet: la, fee_disclosed: true }, A);
t('the agent cannot confirm the menu disclosure', agentConf.status >= 400 && agentConf.status < 500, agentConf.status);
await api.op('outlet-packs.settings', { outlet: la, fee_disclosed: true }, P);
st = await api.op('register.state', { outlet: la }, O);
pr = await api.op('test.price', { outlet: la, day: rules.today, mode: 'dine_in', covers: 8, lines: JSON.stringify([{ class: 'food', unit_minor: 10000 }]) }, O);
t('California: once the menu shows it, the fee is charged', st.outlet.service_charge.applies === 'party' && !st.outlet.service_charge.blocked && pr.service_minor === 1800, { sc: st.outlet.service_charge, pr });
await api.op('outlet-packs.settings', { outlet: la, fee_disclosed: false }, P);

/* ------------------------------ Los Angeles: city pack, dated rows, labour */

rules = await api.op('outlet-packs.get', { outlet: la }, O);
t('Los Angeles stack: us, us-ca, and the city to choose', rules.levels[0].code === 'us' && rules.levels[1].code === 'us-ca' && rules.levels[2].status === 'none' && rules.cities.some((c) => c.code === 'us-ca-la'), { levels: rules.levels, cities: rules.cities });
const badCity = await api.call('outlet-packs.settings', { outlet: la, city: 'us-ny-nyc' }, P);
t('a city pack of another state is refused', badCity.status === 400, badCity.body);
ap = await api.op('outlet-packs.apply', { outlet: la, pack: 'us-ca-la' }, P);
const laTax = await api.op('tax.list', { outlet: la }, O);
t('applying the Los Angeles pack: 10.25% sourced us-ca-la, the 9.75% row skipped as past', ap.applied && laTax.filter((r) => r.in_force).every((r) => r.source === 'us-ca-la' && r.rate_bp === 1025) && laTax.length === 3, laTax.map((r) => r.class_code + ' ' + r.rate_bp + ' ' + r.source));
rules = await api.op('outlet-packs.get', { outlet: la }, O);
t('the apply chose the city: stack us, us-ca, us-ca-la', rules.levels[2].code === 'us-ca-la' && rules.levels[2].status === 'active', rules.levels);
const labLa = await api.op('labour.settings', { outlet: la }, O);
t('labour: Los Angeles Fair Workweek jurisdiction', labLa.region === 'US-LA' && labLa.rules.notice_days === 14, { region: labLa.region });
pr = await api.op('test.price', { outlet: la, day: rules.today, lines: JSON.stringify([{ class: 'food', unit_minor: 10000 }]) }, O);
t('lib_calc: 100.00 in Los Angeles is 110.25', pr.tax_minor === 1025 && pr.total_minor === 11025, pr);

/* ------------------------------ New York City: city overlay replaces state */

const ny = (await api.op('outlets.add', { name: 'Tribeca', country: 'US', region: 'NY', city: 'New York', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 800, mode: 'all' }] }, O)).id;
await api.op('outlet-packs.settings', { outlet: ny, city: 'us-ny-nyc' }, P);
ap = await api.op('outlet-packs.apply', { outlet: ny }, P);
const nyTax = await api.op('tax.list', { outlet: ny }, O);
pr = await api.op('test.price', { outlet: ny, day: rules.today, lines: JSON.stringify([{ class: 'food', unit_minor: 10000 }]) }, O);
t('New York City: one combined 8.875% row per class, 100.00 is 108.88', nyTax.length === 3 && nyTax.every((r) => r.rate_bp === 887.5 && r.source === 'us-ny-nyc') && pr.total_minor === 10888, nyTax.map((r) => r.class_code + ' ' + r.rate_bp));

/* --------------------------------------------- Australia: surcharge ban */

const au = (await api.op('outlets.add', { name: 'Surry Hills', country: 'AU', region: 'NSW', city: 'Sydney' }, O)).id;
const before = await api.op('outlet-packs.check', { outlet: au, option: 'card_surcharge', scope: 'visa', day: '2026-09-30' }, O);
const after = await api.op('outlet-packs.check', { outlet: au, option: 'card_surcharge', scope: 'visa', day: '2026-10-01' }, O);
const amex = await api.op('outlet-packs.check', { outlet: au, option: 'card_surcharge', scope: 'amex', day: '2026-10-01' }, O);
t('Australia: a Visa surcharge was allowed on 30 September 2026 (the ban pending)', before.forbidden === false && before.pending.length === 1, before);
t('Australia: refused from 1 October 2026 with the reason and the RBA source', after.forbidden === true && /1 October 2026/.test(after.reason) && /Reserve Bank/.test(after.source.title), after);
t('Australia: American Express stays outside the ban', amex.forbidden === false);
rules = await api.op('outlet-packs.get', { outlet: au }, O);
t('the Rules read lists the surcharge ban', rules.forbidden.some((f) => f.option === 'card_surcharge' && f.code === 'au'), rules.forbidden);
ap = await api.op('outlet-packs.apply', { outlet: au }, P);
const auO = await api.op('outlets.get', { outlet: au }, O);
t('Australia apply: GST rows, inclusive, 5 cent rounding', ap.applied && auO.tax_mode === 'inclusive' && auO.rounding.cash_step_minor === 5, { counts: ap.apply.counts, mode: auO.tax_mode, rounding: auO.rounding });

/* ------------------------ a dated change takes effect on its trading day */

const ie = (await api.op('outlets.add', { name: 'Temple Bar', country: 'IE', city: 'Dublin', taxes: [{ class: 'food', name: 'VAT', label: 'VAT 13.5%', rate_bp: 1350, mode: 'all' }, { class: 'drink', name: 'VAT', label: 'VAT 23%', rate_bp: 2300, mode: 'all' }, { class: 'alcohol', name: 'VAT', label: 'VAT 23%', rate_bp: 2300, mode: 'all' }] }, O)).id;
const ieGet = await api.op('packs.get', { pack: 'ie' }, O);
const today = rules.today;
const d = new Date(today + 'T00:00:00Z');
const nextMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
const body = JSON.parse(JSON.stringify({ code: 'ie', name: ieGet.pack.name, country: 'IE', region: '', level: 'country', parent: '', version: '2026.9-test', effective_from: ieGet.pack.effective_from, effective_to: '', domains: ieGet.pack.domains, data: ieGet.pack.data, sources: ieGet.pack.sources, unknowns: [], gaps: ieGet.pack.gaps, notes: 'Scratch test: a rate change next month.', vectors: ieGet.pack.vectors.map((v) => ({ name: v.name, kind: v.kind, day: v.day, reference: v.reference, input: v.input, expect: v.expect })) }));
body.data.tax.rows[1].effective_to = lastDay;
body.data.tax.rows.push({ key: 'vat', class: 'food', name: 'VAT', label: 'VAT 11%', rate_bp: 1100, mode: 'all', stack_order: 0, effective_from: nextMonth, src: 0 });
body.vectors.push({ name: 'Next month at 11%', kind: 'tax', day: nextMonth, reference: 'scratch', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 1110 }] }, expect: { tax_minor: 110 } });
const dr = await api.op('packs.draft', { body: JSON.stringify(body), note: 'scratch test' }, O);
t('a person drafts a new version: a draft, vectors pass', dr.pack.status === 'draft' && dr.readiness.ok === true, dr);
const act = await api.op('packs.activate', { pack: dr.pack.id }, P);
t('activated with the PIN; the old version retired', act.pack.status === 'active' && act.retired.indexOf('2026.1') >= 0, act);
ap = await api.op('outlet-packs.apply', { outlet: ie }, P);
const ieTax = await api.op('tax.list', { outlet: ie }, O);
t('apply writes the food rate in force and the dated row of next month', ieTax.some((r) => r.class_code === 'food' && r.rate_bp === 900 && r.in_force && r.effective_to === lastDay) && ieTax.some((r) => r.class_code === 'food' && r.rate_bp === 1100 && r.upcoming && r.effective_from === nextMonth), ieTax.map((r) => r.class_code + ' ' + r.rate_bp + ' ' + r.effective_from + '..' + r.effective_to));
t('drinks the pack does not cover stay as the owner set them', ieTax.filter((r) => r.class_code === 'drink' && r.rate_bp === 2300 && r.source !== 'ie').length === 1);
const p1 = await api.op('test.price', { outlet: ie, day: lastDay, lines: JSON.stringify([{ class: 'food', unit_minor: 1090 }]) }, O);
const p2 = await api.op('test.price', { outlet: ie, day: nextMonth, lines: JSON.stringify([{ class: 'food', unit_minor: 1110 }]) }, O);
t('lib_calc: 9% on the last day, 11% on the first day of next month', p1.tax_minor === 90 && p2.tax_minor === 110, { p1: p1.tax_minor, p2: p2.tax_minor });
rules = await api.op('outlet-packs.get', { outlet: ie }, O);
t('the Rules read lists the dated change with its date', rules.pending.some((x) => x.kind === 'tax' && x.day === nextMonth && x.rate_bp === 1100 && x.applied === true), rules.pending);

/* ------------------------------------------ completing a draft (Brazil) */

const brDone = await api.call('packs.complete', { pack: 'br', values: JSON.stringify({ food_rate: 865 }), source_title: 'Our accountant, letter of 18 November 2026' }, O);
t('a partial completion is a new person version, still a draft', brDone.status === 200 && brDone.body.pack.status === 'draft' && brDone.body.left === 5 && brDone.body.pack.version === '2026.1.p1', brDone.body);
const wrong = await api.call('packs.complete', { pack: brDone.body.pack.id, values: JSON.stringify({ drink_rate: 865, alcohol_rate: 1200, food_check: 800, drink_check: 796, alcohol_check: 1071 }), source_title: 'Our accountant' }, O);
t('a wrong check figure leaves the draft failing', wrong.status === 200 && wrong.body.readiness.ok === false && wrong.body.vectors.failed === 1, wrong.body);
const early = await api.call('packs.activate', { pack: brDone.body.pack.id }, P);
t('a failing draft cannot be activated', early.status === 409 && early.body.code === 'not_ready', early.body);
const agentAct = await api.call('packs.activate', { pack: brDone.body.pack.id }, A);
t('the agent cannot activate a pack', agentAct.status >= 400 && agentAct.status < 500, agentAct.status);

const disc = await api.call('packs.discard', { pack: brDone.body.pack.id }, O);
t('a person discards the failing draft', disc.status === 200, disc.body);
const brOk = await api.op('packs.complete', { pack: 'br', values: JSON.stringify({ food_rate: 865, drink_rate: 865, alcohol_rate: 1200, food_check: 796, drink_check: 796, alcohol_check: 1071 }), source_title: 'Our accountant, letter of 18 November 2026', source_url: 'https://example.com/letter' }, O);
t('completed with every value and check figure: ready', brOk.left === 0 && brOk.readiness.ok === true && brOk.vectors.passed === 3, brOk);
const brAct = await api.op('packs.activate', { pack: brOk.pack.id }, P);
t('the completed Brazil pack is activated with the PIN', brAct.pack.status === 'active', brAct.pack);
const brGet = await api.op('packs.get', { pack: 'br' }, O);
t('its source names the letter with the day it was given', brGet.pack.sources.some((x) => /accountant/.test(x.title) && x.retrieved === rules.today), brGet.pack.sources.slice(-1));

/* --------------------------------------- the agent: check once, draft */

const ask1 = await api.op('packs.ask-check', { pack: 'gb', note: 'Did the NLW change?' }, O);
const ask2 = await api.op('packs.ask-check', { pack: 'gb' }, O);
const gbTasks = (await tasks()).filter((x) => JSON.stringify(x).indexOf('pack_update_check') >= 0);
t('Check for changes fires once; a second click finds the open ask', (ask1.asked || ask1.waiting) && ask2.asked === false && ask2.open === true && gbTasks.length === 1, { ask1, ask2, n: gbTasks.length });
const agentAsk = await api.call('packs.ask-check', { pack: 'gb' }, A);
t('the agent does not fire its own checks', agentAsk.status >= 400 && agentAsk.status < 500, agentAsk.status);
const gbGet = await api.op('packs.get', { pack: 'gb' }, A);
const gbBody = { code: 'gb', name: gbGet.pack.name, country: 'GB', region: '', level: 'country', parent: '', version: '2026.2', effective_from: gbGet.pack.effective_from, effective_to: '', domains: gbGet.pack.domains, data: gbGet.pack.data, sources: gbGet.pack.sources, unknowns: [], gaps: gbGet.pack.gaps, notes: 'Agent draft (scratch).', vectors: gbGet.pack.vectors.map((v) => ({ name: v.name, kind: v.kind, day: v.day, reference: v.reference, input: v.input, expect: v.expect })) };
const agentDraft = await api.op('packs.draft', { pack: gbGet.ask_on, body: JSON.stringify(gbBody), note: 'No change found; re-dated the sources.' }, A);
t('the agent drafts: it lands as a draft', agentDraft.pack.status === 'draft' && agentDraft.pack.made_by === 'agent', agentDraft.pack);
const gbAfter = await api.op('packs.get', { pack: 'gb' }, O);
t('the draft closes the open check', gbAfter.ask && gbAfter.ask.ended_at !== '' && gbAfter.ask.open === false, gbAfter.ask);
const actByAgent = await api.call('packs.activate', { pack: agentDraft.pack.id }, A);
t('the agent cannot activate its own draft', actByAgent.status >= 400 && actByAgent.status < 500, actByAgent.status);
const ask3 = await api.op('packs.ask-check', { pack: 'jp' }, O);
const ch = await api.op('packs.checked', { pack: ask3.ask.record, changed: 'no', note: 'Read the NTA guide and the MFAT report: no change.' }, A);
t('packs.checked closes a check with no draft', ch.outcome === 'unchanged' && ch.ask.ended_at !== '', ch);
const personChecked = await api.call('packs.checked', { pack: 'jp', note: 'x' }, O);
t('packs.checked is the agent\'s answer only', personChecked.status === 403, personChecked.status);

/* ------------------------------------------------------- resolve, end */

const rs = await api.op('outlet-packs.resolve', { outlet: ny, domain: 'labour' }, A);
t('resolve labour for New York City: the Fair Workweek jurisdiction from us-ny-nyc', rs.values.jurisdiction === 'US-NYC' && rs.values.jurisdiction_from === 'us-ny-nyc', rs.values);
const rt = await api.op('outlet-packs.resolve', { outlet: ny, domain: 'tax' }, A);
t('resolve tax: rows say the pack they came from', rt.values.rows.length === 3 && rt.values.rows.every((r) => r.code === 'us-ny-nyc'), rt.values.rows.map((r) => r.code));

const failed = results.filter((r) => !r.ok);
console.log('\npacks flows: ' + (results.length - failed.length) + '/' + results.length + ' passed');
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
