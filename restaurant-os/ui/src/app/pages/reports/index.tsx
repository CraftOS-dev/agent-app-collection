/**
 * The reports module (home-reports): the Reports place (Sales, Exceptions,
 * Tax, Z history, Kitchen, each a chart first and its table below, with the
 * period, compare, the outlet, drill-down and CSV export) and Home's widgets
 * (components/home/widgets.ts).
 */
import type { ComponentType } from 'react';
import { HOME_WIDGETS } from '../../components/home/widgets.ts';
import type { DeviceViewProps, HomeWidget, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { ExceptionsPage } from './Exceptions.tsx';
import { KitchenPage } from './Kitchen.tsx';
import { LabourPage } from './Labour.tsx';
import { SalesPage } from './Sales.tsx';
import { TaxPage } from './Tax.tsx';
import { ZPage } from './ZHistory.tsx';

export const routes: RouteDef[] = [
  { path: '/reports', page: SalesPage, get title() { return t('rep.tab.sales'); }, perm: 'reports:view' },
  { path: '/reports/exceptions', page: ExceptionsPage, get title() { return t('rep.tab.exceptions'); }, perm: 'reports:view|money:view' },
  { path: '/reports/tax', page: TaxPage, get title() { return t('rep.tab.tax'); }, perm: 'reports:view|money:view' },
  { path: '/reports/z', page: ZPage, get title() { return t('rep.tab.z'); }, perm: 'reports:view|money:view' },
  { path: '/reports/kitchen', page: KitchenPage, get title() { return t('rep.tab.kitchen'); }, perm: 'reports:view|kitchen:full' },
  { path: '/reports/labour', page: LabourPage, get title() { return t('rep.tab.labour'); }, perm: 'reports:view|team:view' },
];

export const nav: NavChild[] = [];
export const inboxSections: InboxSection[] = [];
export const homeWidgets: HomeWidget[] = HOME_WIDGETS;
export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = {};
