/**
 * The money and tax engine of a check: the line-for-line twin of
 * pb/pb_hooks/lib_calc.js (BUILD_SPEC 6). Keep them in step;
 * tools/calc_parity.mjs runs 5,000 random checks through both and must
 * report zero differences. The register shows these numbers; the server
 * re-prices every write and refuses a client total that differs.
 *
 * Rules, in order:
 * 1. A line's gross is unit x qty (the unit already holds its modifiers).
 *    A comped line is free: its whole gross is the comp. A line discount
 *    (percent in basis points or an amount) comes off the line.
 * 2. Check discounts come next, in order, each on what is left, shared
 *    across the lines by largest remainder (ties to the earlier line).
 * 3. The service charge is a percentage of the lines after discounts. It is
 *    taxed with its own tax class when the outlet says it is taxable.
 * 4. Tax is computed once per rate per check over the summed base, never per
 *    line. A class may carry several rates: they stack in stack_order, and a
 *    compound rate is charged on the base plus every rate below it. A rate
 *    is inclusive or exclusive (the outlet's mode unless the rate says
 *    otherwise). rate_bp may carry two decimals, so rates are parts per
 *    million and every tax is an exact fraction, rounded half up once per
 *    rate, then shared back to its lines by largest remainder.
 * 5. Total = the lines after discounts + the service charge + the exclusive
 *    taxes. Tips are outside the bill and outside tax.
 * 6. Cash rounding is never part of the total: it applies only to the cash
 *    that settles the rest of a check (cashDue), never to card.
 */

export const PPM = 1000000;

export interface Frac {
  n: bigint;
  d: bigint;
}

export interface CalcRate {
  id: string;
  class: string;
  name: string;
  label: string;
  rate_bp: number;
  stack_order: number;
  compound: boolean;
  inclusive: boolean | null;
}

export type CalcDiscount = { kind: 'pct'; bp: number; name?: string } | { kind: 'amount'; minor: number; name?: string };

export interface CalcLine {
  key: string;
  qty: number;
  unit_minor: number;
  tax_class: string;
  discount: CalcDiscount | null;
  comp: boolean;
}

export interface CalcService {
  rate_bp: number;
  taxable: boolean;
  tax_class: string;
  label: string;
}

export interface CalcInput {
  tax_mode: 'inclusive' | 'exclusive' | string;
  rates: CalcRate[];
  lines: CalcLine[];
  discounts: CalcDiscount[];
  service: CalcService | null;
}

export interface LineTotals {
  key: string;
  gross: number;
  comp: number;
  line_discount: number;
  check_discount: number;
  net: number;
  tax_included: number;
  tax_added: number;
  ex_tax: number;
}

export interface TaxRow {
  key: string;
  name: string;
  label: string;
  rate_bp: number;
  inclusive: boolean;
  compound: boolean;
  stack_order: number;
  base_minor: number;
  tax_minor: number;
}

export interface Totals {
  lines: LineTotals[];
  subtotal_minor: number;
  comps_minor: number;
  line_discounts_minor: number;
  check_discounts_minor: number;
  discounts_minor: number;
  discounts: { name: string; kind: string; amount_minor: number }[];
  items_minor: number;
  service_minor: number;
  service_tax_minor: number;
  service_label: string;
  tax_minor: number;
  tax_included_minor: number;
  tax_added_minor: number;
  taxes: TaxRow[];
  total_minor: number;
  net_minor: number;
}

function big(n: number | bigint): bigint {
  return BigInt(n);
}

const B0 = big(0);
const B1 = big(1);
const B2 = big(2);

function gcd(a: bigint, b: bigint): bigint {
  let x = a < B0 ? -a : a;
  let y = b < B0 ? -b : b;
  while (y !== B0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** An exact fraction n / d (BigInt, d > 0, reduced). */
export function frac(n: number | bigint, d?: number | bigint): Frac {
  let nn = big(n);
  let dd = big(d === undefined ? 1 : d);
  if (dd < B0) {
    nn = -nn;
    dd = -dd;
  }
  const g = gcd(nn, dd);
  if (g > B1) {
    nn = nn / g;
    dd = dd / g;
  }
  return { n: nn, d: dd };
}

function fadd(a: Frac, b: Frac): Frac {
  return frac(a.n * b.d + b.n * a.d, a.d * b.d);
}

function fmul(a: Frac, b: Frac): Frac {
  return frac(a.n * b.n, a.d * b.d);
}

function fdiv(a: Frac, b: Frac): Frac {
  return frac(a.n * b.d, a.d * b.n);
}

/** A fraction >= 0 rounded half up to a whole number. */
export function fround(a: Frac): number {
  if (a.n <= B0) return 0;
  return Number((B2 * a.n + a.d) / (B2 * a.d));
}

/** round(a * b / c) half up, exact, for a, b >= 0 and c > 0. */
export function mulDiv(a: number, b: number, c: number): number {
  if (a <= 0 || b <= 0 || c <= 0) return 0;
  return fround(frac(big(a) * big(b), c));
}

/** A rate in parts per million (600 bp = 60000 ppm, 997.5 bp = 99750 ppm). */
export function ppm(rateBp: number): number {
  const v = Math.round(Number(rateBp || 0) * 100);
  return v > 0 ? v : 0;
}

/**
 * Share `total` across weights in proportion, by largest remainder: whole
 * shares that add up to `total` exactly; ties go to the earlier weight.
 * Weights are fractions or whole numbers >= 0.
 */
export function allocate(total: number, weights: (Frac | number)[]): number[] {
  const out = weights.map(() => 0);
  if (total <= 0 || weights.length === 0) return out;
  const ws = weights.map((w) => (typeof w === 'object' && w !== null ? w : frac(Math.max(0, Number(w) || 0), 1)));
  let den = B1;
  for (const w of ws) den = (den / gcd(den, w.d)) * w.d;
  const ints = ws.map((w) => (w.n * den) / w.d);
  let sum = B0;
  for (const x of ints) sum = sum + x;
  if (sum <= B0) return out;
  const T = big(total);
  const rema: { i: number; r: bigint }[] = [];
  let given = 0;
  for (let i = 0; i < ints.length; i++) {
    const exact = T * (ints[i] as bigint);
    const q = exact / sum;
    out[i] = Number(q);
    given += out[i] as number;
    rema.push({ i: i, r: exact - q * sum });
  }
  rema.sort((x, y) => (y.r > x.r ? 1 : y.r < x.r ? -1 : x.i - y.i));
  for (let k = 0; k < total - given; k++) {
    const at = (rema[k % rema.length] as { i: number }).i;
    out[at] = (out[at] as number) + 1;
  }
  return out;
}

/** A discount on `base`: { kind: 'pct', bp } or { kind: 'amount', minor }. */
export function discountOn(base: number, d: CalcDiscount | null | undefined): number {
  if (d === null || d === undefined || base <= 0) return 0;
  if (d.kind === 'pct') return Math.min(base, mulDiv(base, Math.max(0, Math.round(Number(d.bp) || 0)), 10000));
  if (d.kind === 'amount') return Math.min(base, Math.max(0, Math.round(Number(d.minor) || 0)));
  return 0;
}

/** Is a rate inclusive, given the outlet's mode? */
export function inclusiveOf(rate: CalcRate, taxMode: string): boolean {
  if (rate.inclusive === true) return true;
  if (rate.inclusive === false) return false;
  return taxMode === 'inclusive';
}

/** One rate's identity: rates with the same identity are one rate on the check. */
export function rateKey(rate: CalcRate, taxMode: string): string {
  return [rate.name || '', rate.label || '', String(ppm(rate.rate_bp)), String(rate.stack_order || 0), rate.compound ? 'c' : 's', inclusiveOf(rate, taxMode) ? 'i' : 'e'].join('|');
}

interface StackRate {
  rate: CalcRate;
  key: string;
  T: Frac;
  M: Frac;
  inclusive: boolean;
}

/**
 * The stack of one tax class: its rates in stack order, each with its
 * share of the base (T, a fraction of the pre-tax base), the factor of the
 * amount it is charged on (M) and whether it is inclusive; F is what the
 * price holds per unit of base (1 + the inclusive shares).
 */
function stackOf(rates: CalcRate[], cls: string, taxMode: string): { rates: StackRate[]; F: Frac } {
  const list = rates.filter((r) => r.class === cls && ppm(r.rate_bp) > 0);
  list.sort((a, b) => (a.stack_order || 0) - (b.stack_order || 0) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  const out: StackRate[] = [];
  let F = frac(1, 1);
  for (let i = 0; i < list.length; i++) {
    const r = list[i] as CalcRate;
    let M = frac(1, 1);
    if (r.compound) {
      for (const p of out) if ((p.rate.stack_order || 0) < (r.stack_order || 0)) M = fadd(M, p.T);
    }
    const T = fmul(frac(ppm(r.rate_bp), PPM), M);
    const inc = inclusiveOf(r, taxMode);
    if (inc) F = fadd(F, T);
    out.push({ rate: r, key: rateKey(r, taxMode), T: T, M: M, inclusive: inc });
  }
  return { rates: out, F: F };
}

interface Work {
  key: string;
  tax_class: string;
  gross: number;
  comp: number;
  line_discount: number;
  check_discount: number;
  net: number;
  tax_included: number;
  tax_added: number;
  ex_tax: number;
}

interface Group {
  rate: CalcRate;
  inclusive: boolean;
  tax: Frac;
  base: Frac;
  parts: { i: number; w: Frac }[];
}

/** The totals of a check (see the rules above). */
export function compute(input: CalcInput): Totals {
  const taxMode = input.tax_mode === 'inclusive' ? 'inclusive' : 'exclusive';
  const rates = input.rates || [];
  const lines = input.lines || [];
  const out: Work[] = [];

  // 1. Gross, comps and line discounts.
  let subtotal = 0;
  let comps = 0;
  let lineDiscounts = 0;
  for (const l of lines) {
    const qty = Math.max(0, Math.round(Number(l.qty) || 0));
    const unit = Math.max(0, Math.round(Number(l.unit_minor) || 0));
    const gross = unit * qty;
    const comp = l.comp === true ? gross : 0;
    const ld = comp > 0 ? 0 : discountOn(gross, l.discount);
    subtotal += gross;
    comps += comp;
    lineDiscounts += ld;
    out.push({ key: l.key === undefined ? '' : String(l.key), tax_class: l.tax_class || '', gross: gross, comp: comp, line_discount: ld, check_discount: 0, net: gross - comp - ld, tax_included: 0, tax_added: 0, ex_tax: 0 });
  }

  // 2. Check discounts, in order, shared across the lines.
  const applied: { name: string; kind: string; amount_minor: number }[] = [];
  let checkDiscounts = 0;
  for (const d of input.discounts || []) {
    const nets = out.map((x) => x.net);
    const base = nets.reduce((s, x) => s + x, 0);
    const amount = discountOn(base, d);
    const shares = allocate(amount, nets);
    out.forEach((x, i) => {
      x.check_discount += shares[i] as number;
      x.net -= shares[i] as number;
    });
    checkDiscounts += amount;
    applied.push({ name: d.name || '', kind: d.kind, amount_minor: amount });
  }
  const items = out.reduce((s, x) => s + x.net, 0);

  // 3. The service charge.
  const sv = input.service;
  let service = 0;
  if (sv && ppm(sv.rate_bp) > 0 && items > 0) service = mulDiv(items, ppm(sv.rate_bp), PPM);
  const svcLine: Work = { key: '__service', tax_class: sv && sv.taxable ? sv.tax_class || '' : '', gross: 0, comp: 0, line_discount: 0, check_discount: 0, net: service, tax_included: 0, tax_added: 0, ex_tax: 0 };

  // 4. Tax once per rate over the summed base.
  const taxed = out.concat(service > 0 ? [svcLine] : []);
  const classes: string[] = [];
  for (const x of taxed) if (x.tax_class !== '' && classes.indexOf(x.tax_class) < 0) classes.push(x.tax_class);
  const groups: Record<string, Group> = {};
  const order: string[] = [];
  for (const cls of classes) {
    const st = stackOf(rates, cls, taxMode);
    if (st.rates.length === 0) continue;
    const idx: number[] = [];
    let N = 0;
    taxed.forEach((x, i) => {
      if (x.tax_class === cls) {
        idx.push(i);
        N += x.net;
      }
    });
    const B = fdiv(frac(N, 1), st.F);
    for (const p of st.rates) {
      if (groups[p.key] === undefined) {
        groups[p.key] = { rate: p.rate, inclusive: p.inclusive, tax: frac(0, 1), base: frac(0, 1), parts: [] };
        order.push(p.key);
      }
      const g = groups[p.key] as Group;
      g.tax = fadd(g.tax, fmul(B, p.T));
      g.base = fadd(g.base, fmul(B, p.M));
      const w = fdiv(p.T, st.F);
      for (const i of idx) g.parts.push({ i: i, w: fmul(frac((taxed[i] as Work).net, 1), w) });
    }
  }
  const taxes: TaxRow[] = [];
  let taxIncluded = 0;
  let taxAdded = 0;
  for (const k of order) {
    const g = groups[k] as Group;
    const tax = fround(g.tax);
    const shares = allocate(
      tax,
      g.parts.map((p) => p.w),
    );
    g.parts.forEach((p, j) => {
      const row = taxed[p.i] as Work;
      if (g.inclusive) row.tax_included += shares[j] as number;
      else row.tax_added += shares[j] as number;
    });
    if (g.inclusive) taxIncluded += tax;
    else taxAdded += tax;
    taxes.push({ key: k, name: g.rate.name || '', label: g.rate.label || g.rate.name || '', rate_bp: Number(g.rate.rate_bp) || 0, inclusive: g.inclusive, compound: g.rate.compound === true, stack_order: g.rate.stack_order || 0, base_minor: fround(g.base), tax_minor: tax });
  }
  taxes.sort((a, b) => a.stack_order - b.stack_order || b.rate_bp - a.rate_bp || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  for (const x of taxed) x.ex_tax = x.net - x.tax_included;

  // 5. Totals.
  const tax = taxIncluded + taxAdded;
  const total = items + service + taxAdded;
  return {
    lines: out.map((x) => ({ key: x.key, gross: x.gross, comp: x.comp, line_discount: x.line_discount, check_discount: x.check_discount, net: x.net, tax_included: x.tax_included, tax_added: x.tax_added, ex_tax: x.ex_tax })),
    subtotal_minor: subtotal,
    comps_minor: comps,
    line_discounts_minor: lineDiscounts,
    check_discounts_minor: checkDiscounts,
    discounts_minor: lineDiscounts + checkDiscounts,
    discounts: applied,
    items_minor: items,
    service_minor: service,
    service_tax_minor: svcLine.tax_included + svcLine.tax_added,
    service_label: sv && service > 0 ? sv.label || '' : '',
    tax_minor: tax,
    tax_included_minor: taxIncluded,
    tax_added_minor: taxAdded,
    taxes: taxes,
    total_minor: total,
    net_minor: total - tax,
  };
}

/**
 * The cash that settles a balance, rounded to the outlet's smallest coin
 * (step) by mode nearest (half up), down or up: { due, rounded, rounding }.
 */
export function cashDue(balance: number, step: number, mode: string): { due: number; rounded: number; rounding: number } {
  const b = Math.round(Number(balance) || 0);
  const s = Math.round(Number(step) || 0);
  if (b <= 0 || s <= 1) return { due: b, rounded: b, rounding: 0 };
  let r: number;
  if (mode === 'down') r = Math.floor(b / s) * s;
  else if (mode === 'up') r = Math.ceil(b / s) * s;
  else r = Math.floor((2 * b + s) / (2 * s)) * s;
  return { due: b, rounded: r, rounding: r - b };
}

/** A tip of `pct` percent (two decimals at most) on the outlet's basis: pre_tax (net) or post_tax (total). */
export function tipFor(totals: Pick<Totals, 'total_minor' | 'net_minor'>, pct: number, basis: string): number {
  const base = basis === 'post_tax' ? totals.total_minor : totals.net_minor;
  return mulDiv(base, Math.max(0, Math.round(Number(pct) * 100)), 10000);
}

export interface SettlePayment {
  kind?: string;
  amount_minor: number;
  tip_minor: number;
  rounding_minor: number;
}

/**
 * The money state of a check with its payments (ok payments only): the
 * total, cash rounding, what is due (total plus rounding), paid, the
 * balance and the tips.
 */
export function settle(totals: Pick<Totals, 'total_minor'>, payments: SettlePayment[]): { total: number; rounding: number; due: number; paid: number; balance: number; tips: number } {
  let paid = 0;
  let rounding = 0;
  let tips = 0;
  for (const p of payments || []) {
    paid += Math.round(Number(p.amount_minor) || 0);
    rounding += Math.round(Number(p.rounding_minor) || 0);
    tips += Math.round(Number(p.tip_minor) || 0);
  }
  const due = totals.total_minor + rounding;
  return { total: totals.total_minor, rounding: rounding, due: due, paid: paid, balance: due - paid, tips: tips };
}

/** Consumption mode for tax: the check's mode as the rates read it. */
export function taxMode(checkMode: string): 'dine_in' | 'takeaway' | 'delivery' {
  if (checkMode === 'takeaway' || checkMode === 'online') return 'takeaway';
  if (checkMode === 'delivery') return 'delivery';
  return 'dine_in';
}

export interface ServiceRule {
  rate_bp: number;
  applies: string;
  party_min: number;
  taxable: boolean | null;
  label: string;
}

/** Does the outlet's service charge apply to a check (eat-in only; always, or by party size)? */
export function serviceApplies(sc: ServiceRule | null | undefined, checkMode: string, covers: number, override: { waived?: boolean | undefined } | null): boolean {
  if (override && override.waived === true) return false;
  if (!sc || ppm(sc.rate_bp) <= 0) return false;
  if (taxMode(checkMode) !== 'dine_in') return false;
  if (sc.applies === 'always') return true;
  if (sc.applies === 'party') return (Number(covers) || 0) >= (Number(sc.party_min) || 0) && (Number(sc.party_min) || 0) > 0;
  return false;
}
