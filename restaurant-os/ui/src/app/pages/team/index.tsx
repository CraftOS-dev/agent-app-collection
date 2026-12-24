/**
 * The team module's pages (BUILD_SPEC 2.3 "team", phase4-contract): the
 * Team place (/team: schedule, requests, timesheets, tips, settings), the
 * time clock (device kind `kiosk`), Home's LABOUR and MY SHIFTS panels and
 * the Inbox rows for time off and swaps waiting for a manager. The person's
 * own page (/me) lives in pages/me.
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { Kiosk } from './Kiosk.tsx';
import { TeamPage } from './TeamPage.tsx';
import { LabourWidget, MyShiftsWidget, useLabourShown, useMyShiftsShown, useSwapItems, useTimeOffItems } from './Widgets.tsx';

export const routes: RouteDef[] = [{ path: '/team', page: TeamPage, get title() { return t('tm.title'); }, perm: 'team:view' }];
export const nav: NavChild[] = [];
export const inboxSections: InboxSection[] = [
  { key: 'team_time_off', get label() { return t('tm.inbox.off_section'); }, useItems: useTimeOffItems, order: 50, perm: 'team:edit' },
  { key: 'team_swaps', get label() { return t('tm.inbox.swap_section'); }, useItems: useSwapItems, order: 51, perm: 'team:edit' },
];
export const homeWidgets: HomeWidget[] = [
  { key: 'labour', component: LabourWidget, order: 48, size: 'wide', perm: 'team:view|reports:view', useShow: useLabourShown },
  { key: 'my_shifts', component: MyShiftsWidget, order: 35, size: 'narrow', perm: 'signed', useShow: useMyShiftsShown },
];
export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = { kiosk: Kiosk };
