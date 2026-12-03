/**
 * The guests module (BUILD_SPEC 2.3): the Guests place (the list with
 * segments and the profile sheet) and its child row Reach (feedback,
 * reviews, campaigns, journeys, loyalty, catering, messaging), whose pages
 * are the reach module's.
 */
import type { NavChild, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { GuestsPage } from './GuestsPage.tsx';

export const routes: RouteDef[] = [
  { path: '/guests', page: GuestsPage, get title() { return t('gu.title'); }, perm: 'guests:view' },
  { path: '/guests/:id', page: GuestsPage, get title() { return t('gu.title'); }, perm: 'guests:view' },
];

export const nav: NavChild[] = [{ key: 'reach', get label() { return t('re.title'); }, to: '/reach', perm: 'reach:view' }];
