/**
 * The unit choices of a stock item (the screens' twin of
 * pb/pb_hooks/lib_stock_units.js, choices only: the server converts and
 * costs). Standard units by dimension; an item converts within the
 * dimension of its count unit or of its named standard units, and across
 * weight and volume when it has a density.
 */
import type { UnitDef } from './types.ts';

export const STD: Record<string, { d: 'mass' | 'volume' | 'count'; f: number }> = {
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

/** The count units people pick most (the rest are in the full list). */
export const COUNT_UNITS = ['kg', 'g', 'l', 'ml', 'each', 'lb', 'oz', 'bottle', 'case', 'pack'];

export function choices(item: { count_unit: string; units: UnitDef[]; density_g_per_ml: number | null }): string[] {
  const out = [item.count_unit];
  for (const u of item.units) if (!out.includes(u.name)) out.push(u.name);
  const dims = new Set<string>();
  const std = (u: string): (typeof STD)[string] | undefined => STD[u];
  if (std(item.count_unit) !== undefined) dims.add(std(item.count_unit)!.d);
  for (const u of item.units) if (std(u.name) !== undefined) dims.add(std(u.name)!.d);
  if ((item.density_g_per_ml ?? 0) > 0) {
    if (dims.has('mass')) dims.add('volume');
    else if (dims.has('volume')) dims.add('mass');
  }
  for (const k of Object.keys(STD)) if (!out.includes(k) && dims.has(STD[k]!.d)) out.push(k);
  return out;
}
