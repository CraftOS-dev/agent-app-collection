/**
 * The kitchen module (BUILD_SPEC 2.2, 13): the Kitchen place (overview of
 * every station, the pass view of any station or the expo, kitchen
 * settings), the device views (kitchen screen, expo, order board), the
 * printed chit, and the kitchen on Home.
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { t } from '../../lib/i18n.ts';
import { ChitPrint } from '../print/kitchen/ChitPrint.tsx';
import { BoardDevice, ExpoDevice, KitchenDevice } from './devices.tsx';
import { HomeKitchen } from './HomeKitchen.tsx';
import { KitchenPage } from './KitchenPage.tsx';

export const routes: RouteDef[] = [
  { path: '/kitchen', page: KitchenPage, get title() { return t('kitchen.title'); }, perm: 'kitchen:view' },
  { path: '/print/kitchen/ticket/:id', page: ChitPrint, get title() { return t('kitchen.chit'); }, perm: 'kitchen:view|device', frame: 'print', paper: ['80', '58'] },
];
export const nav: NavChild[] = [];
export const inboxSections: InboxSection[] = [];
export const homeWidgets: HomeWidget[] = [{ key: 'kitchen_now', component: HomeKitchen, order: 55, size: 'third', perm: 'kitchen:view' }];
export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = { kitchen: KitchenDevice, expo: ExpoDevice, board: BoardDevice };
