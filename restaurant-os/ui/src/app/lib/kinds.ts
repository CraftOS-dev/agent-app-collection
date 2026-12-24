/** Names for the kinds the server sends (inbox items, proposal kinds, search hits): 'kind.<kind>' in i18n, else the code in words. */
import { humanize } from './format.ts';
import { has, t } from './i18n.ts';

export function kindLabel(kind: string): string {
  return has(`kind.${kind}`) ? t(`kind.${kind}`) : humanize(kind);
}
