/**
 * The menu module's pages (BUILD_SPEC 2.2, 13): the Menu place (items by
 * category, modifiers, menus and hours, routing, the 86 board), the review
 * of a menu file your AI agent read, and the 86 list in the Inbox and on
 * Home's "Needs you".
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxItem, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { op } from '../../lib/api.ts';
import { allowed, useWho } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { backWords } from '../../components/menu/EightySixBoard.tsx';
import type { SixRow } from '../../components/menu/EightySixBoard.tsx';
import { MenuPage } from './MenuPage.tsx';
import { ImportPage } from './ImportPage.tsx';

export const routes: RouteDef[] = [
  { path: '/menu', page: MenuPage, get title() { return t('menu.title'); }, perm: 'menu:view' },
  { path: '/menu/items/:id', page: MenuPage, get title() { return t('menu.title'); }, perm: 'menu:view' },
  { path: '/menu/imports/:id', page: ImportPage, get title() { return t('menu.import.title'); }, perm: 'menu:view' },
];

export const nav: NavChild[] = [];

/** What is 86 right now, with its return time and one tap to put it back. */
function useEightySixed(): InboxItem[] | null {
  const who = useWho();
  const edit = allowed(who, 'menu:edit|kitchen:edit|service:edit|register:edit');
  const live = useOp<{ active: SixRow[] }>('eighty-six.list', {}, ['eighty_six'], { minGap: 3000, keep: true });
  if (live.data === null) return null;
  return live.data.active.map((r) => ({
    id: 'eighty_six:' + r.id,
    title: t('menu.86.inbox', { name: r.name }),
    sub: backWords(r),
    link: '#/menu?tab=86',
    actions: edit
      ? [
          {
            label: t('menu.86.back_on'),
            outcome: 'done' as const,
            run: async () => {
              await op('eighty-six.clear', r.item !== '' ? { item: r.item } : { option: r.option });
              changed('eighty_six');
            },
          },
        ]
      : [],
  }));
}

export const inboxSections: InboxSection[] = [{ key: 'eighty_six', get label() { return t('menu.86.section'); }, useItems: useEightySixed, order: 30, perm: 'menu:view|kitchen:view|register:view|service:view' }];
export const homeWidgets: HomeWidget[] = [];
export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = {};
