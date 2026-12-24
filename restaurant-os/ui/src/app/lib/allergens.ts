/**
 * Allergen names on staff screens, in the staff language. Server reads give
 * the outlet list's allergens as codes with the list's own English names
 * (data/allergens.js: "Cereals containing gluten" in the EU list, "Wheat" in
 * the US one). English keeps those names; another language reads
 * `allergen.<code>` from its catalog (i18n/allergens.<lang>.ts, the same words
 * the guest pages get from pb/pb_hooks/data/i18n). A code without a name
 * shows the code.
 */
import { has, language, t } from './i18n.ts';

export function allergenName(code: string, name?: string | undefined): string {
  if (language() !== 'en' && has('allergen.' + code)) return t('allergen.' + code);
  return name !== undefined && name !== '' ? name : code;
}

/** A list of { code, name } with each name in the staff language. */
export function allergenList<T extends { code: string; name: string }>(list: T[]): T[] {
  return list.map((a) => ({ ...a, name: allergenName(a.code, a.name) }));
}

/** Names that came as text with their codes beside them (labels): each in the staff language. */
export function allergenWords(codes: string[] | undefined, names: string[]): string[] {
  if (codes === undefined || codes.length !== names.length) return names;
  return codes.map((c, i) => allergenName(c, names[i]));
}
