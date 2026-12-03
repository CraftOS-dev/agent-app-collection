/**
 * The calc twins must agree (BUILD_SPEC 6): pb/pb_hooks/lib_calc.js (the
 * server) and frontend/src/app/lib/calc.ts (the register screen).
 *
 * Runs fixed cases with known answers, then N random checks (default 5,000)
 * through both twins and compares every figure: inclusive and exclusive
 * outlets, dine-in and takeaway rate sets, stacked and compound taxes,
 * per-rate inclusive overrides, fractional basis points (Quebec 997.5),
 * service charge taxable or not, line and check discounts (largest
 * remainder), comps, tips, cash rounding on the cash part, split tenders.
 * It also checks the invariants (shares add up, totals reconcile).
 *
 *   node tools/calc_parity.mjs [count] [seed]
 *
 * Exits 1 on any difference or broken invariant. Needs Node 22.6 or later
 * (it imports the TypeScript twin with type stripping).
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const S = require(join(root, 'pb', 'pb_hooks', 'lib_calc.js'));
const C = await import(pathToFileURL(join(root, 'frontend', 'src', 'app', 'lib', 'calc.ts')).href);

const COUNT = Number(process.argv[2] || 5000);
let seed = Number(process.argv[3] || 20261119) >>> 0;
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (list) => list[int(0, list.length - 1)];
const chance = (p) => rnd() < p;

let failures = 0;
const problems = [];
function fail(what, detail) {
  failures++;
  if (problems.length < 15) problems.push(what + (detail ? ': ' + detail : ''));
}

/* ------------------------------------------------------- fixed cases */

const r = (id, cls, rate_bp, extra) => Object.assign({ id, class: cls, name: 'Tax ' + id, label: 'T' + id, rate_bp, stack_order: 0, compound: false, inclusive: null }, extra || {});
const line = (key, qty, unit, cls, extra) => Object.assign({ key, qty, unit_minor: unit, tax_class: cls, discount: null, comp: false }, extra || {});

function expect(name, input, want) {
  for (const [label, E] of [
    ['server', S],
    ['screen', C],
  ]) {
    const got = E.compute(input);
    for (const k of Object.keys(want)) {
      const g = JSON.stringify(got[k]);
      const w = JSON.stringify(want[k]);
      if (g !== w) fail(name + ' (' + label + ') ' + k, 'got ' + g + ', want ' + w);
    }
  }
}

// Malaysia: exclusive SST 6% on food and drink (one rate), 10% service charge taxable.
expect(
  'MY exclusive, service taxable',
  {
    tax_mode: 'exclusive',
    rates: [r('a', 'food', 600, { name: 'Service tax', label: 'SST 6%' }), r('b', 'drink', 600, { name: 'Service tax', label: 'SST 6%' }), r('c', 'service', 600, { name: 'Service tax', label: 'SST 6%' })],
    lines: [line('1', 2, 1290, 'food'), line('2', 1, 650, 'drink')],
    discounts: [],
    service: { rate_bp: 1000, taxable: true, tax_class: 'service', label: 'Service charge' },
  },
  { items_minor: 3230, service_minor: 323, tax_minor: 213, total_minor: 3766 },
);
// UK: VAT 20% inclusive; a 10% check discount.
expect(
  'GB inclusive, check discount',
  {
    tax_mode: 'inclusive',
    rates: [r('v', 'food', 2000, { name: 'VAT', label: 'VAT 20%' })],
    lines: [line('1', 1, 1200, 'food'), line('2', 3, 450, 'food')],
    discounts: [{ kind: 'pct', bp: 1000, name: '10% off' }],
    service: null,
  },
  { items_minor: 2295, tax_minor: 383, total_minor: 2295, net_minor: 1912 },
);
// Quebec: GST 5% and QST 9.975% exclusive, not compound.
expect(
  'QC GST plus QST',
  {
    tax_mode: 'exclusive',
    rates: [r('g', 'food', 500, { name: 'GST', label: 'GST' }), r('q', 'food', 997.5, { name: 'QST', label: 'QST', stack_order: 1 })],
    lines: [line('1', 1, 2000, 'food'), line('2', 1, 1599, 'food')],
    discounts: [],
    service: null,
  },
  { items_minor: 3599, tax_minor: 539, total_minor: 4138 },
);
// A compound rate on top of a base rate: 10% then 5% on (base + 10%): 1000 -> 100 + 55.
expect(
  'compound',
  {
    tax_mode: 'exclusive',
    rates: [r('x', 'food', 1000), r('y', 'food', 500, { compound: true, stack_order: 1 })],
    lines: [line('1', 1, 1000, 'food')],
    discounts: [],
    service: null,
  },
  { tax_minor: 155, total_minor: 1155 },
);
// The same compound pair inclusive: 1155 holds 100 + 55.
expect(
  'compound inclusive',
  {
    tax_mode: 'inclusive',
    rates: [r('x', 'food', 1000), r('y', 'food', 500, { compound: true, stack_order: 1 })],
    lines: [line('1', 1, 1155, 'food')],
    discounts: [],
    service: null,
  },
  { tax_minor: 155, total_minor: 1155, net_minor: 1000 },
);
// A comp and a line discount; tax once per rate (3 x 333 at 8% is 80, not 3 x 27).
expect(
  'once per rate',
  {
    tax_mode: 'exclusive',
    rates: [r('j', 'food', 800)],
    lines: [line('1', 1, 333, 'food'), line('2', 1, 333, 'food'), line('3', 1, 333, 'food'), line('4', 1, 500, 'food', { comp: true }), line('5', 1, 1000, 'food', { discount: { kind: 'amount', minor: 250 } })],
    discounts: [],
    service: null,
  },
  { comps_minor: 500, line_discounts_minor: 250, items_minor: 1749, tax_minor: 140, total_minor: 1889 },
);
// Cash rounding on the cash part only (5 sen, nearest) and tips.
for (const E of [S, C]) {
  const due = E.cashDue(1003, 5, 'nearest');
  if (due.rounded !== 1005 || due.rounding !== 2) fail('cashDue nearest', JSON.stringify(due));
  if (E.cashDue(1002, 5, 'nearest').rounded !== 1000) fail('cashDue nearest down');
  if (E.cashDue(1001, 10, 'up').rounded !== 1010) fail('cashDue up');
  if (E.cashDue(1009, 10, 'down').rounded !== 1000) fail('cashDue down');
  if (E.tipFor({ total_minor: 1150, net_minor: 1000 }, 15, 'pre_tax') !== 150) fail('tip pre tax');
  if (E.tipFor({ total_minor: 1150, net_minor: 1000 }, 12.5, 'post_tax') !== 144) fail('tip post tax');
  const st = E.settle({ total_minor: 1003 }, [
    { amount_minor: 500, tip_minor: 0, rounding_minor: 0 },
    { amount_minor: 505, tip_minor: 50, rounding_minor: 2 },
  ]);
  if (st.balance !== 0 || st.due !== 1005 || st.tips !== 50) fail('settle', JSON.stringify(st));
  const al = E.allocate(1000, [1, 1, 1]);
  if (JSON.stringify(al) !== '[334,333,333]') fail('allocate even', JSON.stringify(al));
}

/* ------------------------------------------------------ random cases */

const CLASSES = ['food', 'drink', 'alcohol', 'service', 'exempt'];
const BPS = [0, 500, 600, 700, 800, 825, 997.5, 1000, 1200, 1300, 1500, 1800, 1900, 2000, 2100, 2300, 2500, 33.33, 0.01, 1234.56];

function randomRates(taxMode) {
  const rates = [];
  let n = 0;
  for (const cls of CLASSES) {
    if (cls === 'exempt' || chance(0.15)) continue;
    const count = chance(0.25) ? int(2, 3) : 1;
    for (let k = 0; k < count; k++) {
      const same = chance(0.4) && rates.length > 0;
      const base = same ? pick(rates) : null;
      rates.push({
        id: 'r' + n++,
        class: cls,
        name: base ? base.name : pick(['GST', 'VAT', 'SST', 'QST', 'PST', 'Sales tax', 'Liquor tax', 'City tax']),
        label: base ? base.label : 'L' + int(1, 9),
        rate_bp: base ? base.rate_bp : pick(BPS),
        stack_order: k,
        compound: k > 0 && chance(0.3),
        inclusive: chance(0.15) ? (taxMode === 'inclusive' ? false : true) : null,
      });
    }
  }
  return rates;
}

function randomDiscount() {
  if (chance(0.5)) return { kind: 'pct', bp: pick([500, 1000, 1500, 2000, 2500, 3333, 5000, 10000, int(1, 10000)]), name: 'd' };
  return { kind: 'amount', minor: int(0, 5000), name: 'a' };
}

for (let n = 0; n < COUNT; n++) {
  const taxMode = chance(0.5) ? 'inclusive' : 'exclusive';
  const checkMode = pick(['dine_in', 'takeaway', 'delivery', 'counter', 'tab', 'online', 'qr']);
  const dineRates = randomRates(taxMode);
  const awayRates = chance(0.5) ? dineRates : randomRates(taxMode);
  const rates = S.taxMode(checkMode) === 'dine_in' ? dineRates : awayRates;
  const lines = [];
  const count = int(0, 14);
  for (let i = 0; i < count; i++) {
    lines.push({
      key: 'l' + i,
      qty: int(1, chance(0.8) ? 3 : 40),
      unit_minor: chance(0.05) ? 0 : int(1, chance(0.9) ? 5000 : 5000000),
      tax_class: pick(CLASSES),
      discount: chance(0.2) ? randomDiscount() : null,
      comp: chance(0.07),
    });
  }
  const discounts = [];
  if (chance(0.3)) discounts.push(randomDiscount());
  if (chance(0.1)) discounts.push(randomDiscount());
  const rule = { rate_bp: pick([0, 500, 1000, 1250, 997.5]), applies: pick(['never', 'always', 'party']), party_min: int(0, 8), taxable: pick([true, false, null]), label: 'Service' };
  const covers = int(0, 12);
  const override = chance(0.1) ? { waived: true } : null;
  const applies = S.serviceApplies(rule, checkMode, covers, override);
  if (applies !== C.serviceApplies(rule, checkMode, covers, override)) fail('serviceApplies #' + n);
  if (S.taxMode(checkMode) !== C.taxMode(checkMode)) fail('taxMode #' + n);
  const input = {
    tax_mode: taxMode,
    rates: rates,
    lines: lines,
    discounts: discounts,
    service: applies ? { rate_bp: rule.rate_bp, taxable: rule.taxable === true, tax_class: 'service', label: rule.label } : null,
  };
  const a = S.compute(JSON.parse(JSON.stringify(input)));
  const b = C.compute(JSON.parse(JSON.stringify(input)));
  const ja = JSON.stringify(a);
  const jb = JSON.stringify(b);
  if (ja !== jb) {
    fail('compute #' + n + ' differs', ja.slice(0, 200) + ' vs ' + jb.slice(0, 200));
    continue;
  }

  // Invariants.
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  if (sum(a.lines, (x) => x.net) !== a.items_minor) fail('#' + n + ' line nets do not add up');
  if (sum(a.lines, (x) => x.gross) !== a.subtotal_minor) fail('#' + n + ' gross does not add up');
  if (a.subtotal_minor - a.comps_minor - a.discounts_minor !== a.items_minor) fail('#' + n + ' discounts do not reconcile');
  if (sum(a.taxes, (x) => x.tax_minor) !== a.tax_minor) fail('#' + n + ' tax rows do not add up');
  const shared = sum(a.lines, (x) => x.tax_included + x.tax_added) + a.service_tax_minor;
  if (shared !== a.tax_minor) fail('#' + n + ' tax shares do not add up', shared + ' vs ' + a.tax_minor);
  if (a.items_minor + a.service_minor + a.tax_added_minor !== a.total_minor) fail('#' + n + ' total does not reconcile');
  if (a.lines.some((x) => x.net < 0 || x.ex_tax < 0 && x.net > 0)) fail('#' + n + ' negative line');
  if (a.discounts_minor > a.subtotal_minor) fail('#' + n + ' discount over the subtotal');

  // Paying it: some card, the rest cash rounded, tips.
  const step = pick([0, 1, 5, 10, 25, 50, 100]);
  const rmode = pick(['nearest', 'down', 'up']);
  const card = a.total_minor > 0 && chance(0.5) ? int(0, a.total_minor) : 0;
  const ca = S.cashDue(a.total_minor - card, step, rmode);
  const cb = C.cashDue(a.total_minor - card, step, rmode);
  if (JSON.stringify(ca) !== JSON.stringify(cb)) fail('cashDue #' + n);
  if (step > 1 && a.total_minor - card > 0 && Math.abs(ca.rounding) > step) fail('#' + n + ' rounding larger than the step');
  const pct = pick([0, 5, 10, 12.5, 15, 18, 20, 22.75]);
  const basis = pick(['pre_tax', 'post_tax']);
  const ta = S.tipFor(a, pct, basis);
  if (ta !== C.tipFor(b, pct, basis)) fail('tipFor #' + n);
  const pays = [
    { amount_minor: card, tip_minor: ta, rounding_minor: 0 },
    { amount_minor: ca.rounded, tip_minor: 0, rounding_minor: ca.rounding },
  ];
  const sa = S.settle(a, pays);
  if (JSON.stringify(sa) !== JSON.stringify(C.settle(b, pays))) fail('settle #' + n);
  if (sa.balance !== 0 && a.total_minor - card > 0) fail('#' + n + ' not settled', JSON.stringify(sa));
  const parts = int(1, 6);
  const ea = S.allocate(a.total_minor, new Array(parts).fill(1));
  if (JSON.stringify(ea) !== JSON.stringify(C.allocate(b.total_minor, new Array(parts).fill(1)))) fail('allocate #' + n);
  if (ea.reduce((s, x) => s + x, 0) !== (a.total_minor > 0 ? a.total_minor : 0)) fail('#' + n + ' even split does not add up');
}

if (failures > 0) {
  console.error('calc parity: ' + failures + ' difference(s) or broken invariant(s)');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log('calc parity: ' + COUNT + ' random checks plus the fixed cases, zero differences');
