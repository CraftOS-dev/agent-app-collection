/**
 * The person's own page (/me): a member linked to a staff record sees
 * their shifts, the clock, requests, availability and tips (team module).
 * Not a place in the sidebar: Home's MY SHIFTS panel and the schedule
 * notifications link here.
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { MePage } from './MePage.tsx';

export const routes: RouteDef[] = [{ path: '/me', page: MePage, get title() { return t('tm.me.title'); }, perm: 'signed' }];
export const nav: NavChild[] = [];
export const inboxSections: InboxSection[] = [];
export const homeWidgets: HomeWidget[] = [];
export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = {};
