/**
 * The service module's pages (BUILD_SPEC 2.2, 13): the Floor (/service), the
 * floor editor (/service/edit) and Home's lead panel, FLOOR (the host stand is the
 * bookings module's). The live floor itself is
 * components/floor/FloorLive.tsx, which the register embeds.
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { EditorPage } from './editor/Editor.tsx';
import { FloorPage } from './FloorPage.tsx';
import { FloorWidget, useFloorShown } from './FloorWidget.tsx';

export const routes: RouteDef[] = [
  { path: '/service', page: FloorPage, get title() { return t('service.title'); }, perm: 'service:view' },
  { path: '/service/edit', page: EditorPage, get title() { return t('service.edit_title'); }, perm: 'service:full' },
];
export const nav: NavChild[] = [];
export const inboxSections: InboxSection[] = [];
// Home's lead panel (slot 'hero'): the kitchen reads the floor too (floor.live answers kitchen:view).
export const homeWidgets: HomeWidget[] = [{ key: 'floor', component: FloorWidget, order: 50, size: 'wide', perm: 'service:view|register:view|kitchen:view', slot: 'hero', useShow: useFloorShown }];
export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = {};
