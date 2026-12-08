/**
 * Units and conversions for stock (pure code, no PocketBase calls).
 *
 * Every stock item is counted in one count unit (kg, l, each, or a named
 * pack such as "bottle"). An item may also carry units: [{ name, to_count }]
 * meaning one <name> is to_count count units ("case" = 12 bottles, "ml" =
 * 1/750 bottle, "each" = 0.15 kg), and a density in grams per millilitre that
 * bridges weight and volume.
 *
 * factor(item, unit) answers how many count units one <unit> is (null when
 * nothing converts): the count unit itself, a named unit of the item, or a
 * standard unit reached through the count unit or one of the item's
 * standard units, within its dimension or across weight and volume with
 * the density.
 *
 * Standard units (code -> dimension and size in grams, millilitres or
 * pieces). Cups and pints come in metric and US sizes so nothing is
 * country-specific by default.
 */

const STD = {
  mg: { d: 'mass', f: 0.001 },
  g: { d: 'mass', f: 1 },
  kg: { d: 'mass', f: 1000 },
  oz: { d: 'mass', f: 28.349523125 },
  lb: { d: 'mass', f: 453.59237 },
  ml: { d: 'volume', f: 1 },
  cl: { d: 'volume', f: 10 },
  dl: { d: 'volume', f: 100 },
  l: { d: 'volume', f: 1000 },
  tsp: { d: 'volume', f: 5 },
  tbsp: { d: 'volume', f: 15 },
  cup: { d: 'volume', f: 250 },
  us_cup: { d: 'volume', f: 236.5882365 },
  floz: { d: 'volume', f: 29.5735295625 },
  pt: { d: 'volume', f: 473.176473 },
  uk_pt: { d: 'volume', f: 568.26125 },
  qt: { d: 'volume', f: 946.352946 },
  gal: { d: 'volume', f: 3785.411784 },
  each: { d: 'count', f: 1 },
  dozen: { d: 'count', f: 12 },
};

/** Other spellings of the standard codes (exact, case-insensitive lookups only). */
const ALIAS = {
  gram: 'g', grams: 'g', gr: 'g', kgs: 'kg', kilo: 'kg', kilogram: 'kg', kilograms: 'kg',
  lbs: 'lb', pound: 'lb', pounds: 'lb', ounce: 'oz', ounces: 'oz',
  litre: 'l', liter: 'l', litres: 'l', liters: 'l', ltr: 'l', lt: 'l',
  millilitre: 'ml', milliliter: 'ml', millilitres: 'ml', milliliters: 'ml',
  teaspoon: 'tsp', teaspoons: 'tsp', tablespoon: 'tbsp', tablespoons: 'tbsp', cups: 'cup',
  pc: 'each', pcs: 'each', piece: 'each', pieces: 'each', ea: 'each', unit: 'each', units: 'each',
};

/** A unit name as stored: trimmed, lower case, a standard alias resolved. */
function norm(unit) {
  const s = String(unit === undefined || unit === null ? '' : unit)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return ALIAS[s] !== undefined ? ALIAS[s] : s;
}

function isStd(unit) {
  return STD[norm(unit)] !== undefined;
}

function dimOf(unit) {
  const s = STD[norm(unit)];
  return s === undefined ? '' : s.d;
}

/** How many <to> one <from> is, within a dimension or across weight and volume with a density (g per ml); null otherwise. */
function between(from, to, density) {
  const a = STD[norm(from)];
  const b = STD[norm(to)];
  if (a === undefined || b === undefined) return null;
  if (a.d === b.d) return a.f / b.f;
  const dens = Number(density) || 0;
  if (dens <= 0) return null;
  if (a.d === 'mass' && b.d === 'volume') return a.f / dens / b.f;
  if (a.d === 'volume' && b.d === 'mass') return (a.f * dens) / b.f;
  return null;
}

/** The item's unit list, cleaned: [{ name, to_count }] with positive factors. */
function unitsOf(item) {
  const raw = Array.isArray(item.units) ? item.units : [];
  const out = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const n = norm(x.name);
    const f = Number(x.to_count);
    if (n === '' || !(f > 0)) continue;
    out.push({ name: n, to_count: f });
  }
  return out;
}

/**
 * How many count units one <unit> is for this item (null when it cannot be
 * converted). item: { count_unit, units, density_g_per_ml }.
 */
function factor(item, unit) {
  const u = norm(unit);
  const cu = norm(item.count_unit);
  if (u === '' || u === cu) return 1;
  const units = unitsOf(item);
  for (const x of units) if (x.name === u) return x.to_count;
  if (!isStd(u)) return null;
  const anchors = [];
  if (isStd(cu)) anchors.push({ unit: cu, f: 1 });
  for (const x of units) if (isStd(x.name)) anchors.push({ unit: x.name, f: x.to_count });
  // Same dimension first (exact), then across weight and volume.
  for (const a of anchors) if (dimOf(a.unit) === dimOf(u)) return between(u, a.unit, 0) * a.f;
  for (const a of anchors) {
    const k = between(u, a.unit, item.density_g_per_ml);
    if (k !== null) return k * a.f;
  }
  return null;
}

/** qty <unit> in count units, or null. */
function toCount(item, qty, unit) {
  const f = factor(item, unit);
  if (f === null) return null;
  return Number(qty) * f;
}

/** The units a person may pick for an item: its count unit, its named units, and the standard units that convert. */
function choices(item) {
  const out = [norm(item.count_unit)];
  for (const x of unitsOf(item)) if (out.indexOf(x.name) < 0) out.push(x.name);
  for (const k of Object.keys(STD)) if (out.indexOf(k) < 0 && factor(item, k) !== null) out.push(k);
  return out;
}

/** A quantity rounded for storage and display (6 significant decimals at most). */
function q(n) {
  const v = Number(n) || 0;
  return Math.round(v * 1e6) / 1e6;
}

/** Short text of a quantity: up to 3 decimals, trailing zeros dropped. */
function qtyText(n) {
  const v = Math.round((Number(n) || 0) * 1000) / 1000;
  return String(v);
}

module.exports = { STD: STD, ALIAS: ALIAS, norm: norm, isStd: isStd, dimOf: dimOf, between: between, unitsOf: unitsOf, factor: factor, toCount: toCount, choices: choices, q: q, qtyText: qtyText };
