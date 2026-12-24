/**
 * The rule packs pages (phase6-contract 1): the list of packs and one pack.
 * No place in the sidebar: Settings, Outlets, Rules leads here (the outlet's
 * Rules section is components/packs/OutletRules.tsx, shown by the outlet
 * page). Administrators read them; activating, completing and retiring are
 * for people with full admin rights.
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { t } from '../../lib/i18n.ts';
import { PacksPage } from './PacksPage.tsx';
import { PackPage } from './PackPage.tsx';

export const routes: RouteDef[] = [
  { path: '/packs', page: PacksPage, get title() { return t('packs.title'); }, perm: 'admin:view' },
  { path: '/packs/:id', page: PackPage, get title() { return t('packs.title'); }, perm: 'admin:view' },
];

export const nav: NavChild[] = [];
export const inboxSections: InboxSection[] = [];
export const homeWidgets: HomeWidget[] = [];
export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = {};
