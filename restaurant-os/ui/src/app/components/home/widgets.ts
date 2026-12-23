/**
 * Home's widgets from the reports module. Today's figures lead Home in the
 * pulse (components/home/Pulse.tsx); these are panels below the floor:
 * SALES BY HOUR, the briefing slot, OUTLETS (two or more), CHANNEL MIX, TOP
 * ITEMS and TENDERS. Home's own layout (pages/home/index.tsx) places them.
 */
import type { HomeWidget } from '../../lib/contract.ts';
import { BriefingWidget } from './Briefing.tsx';
import { HoursWidget } from './Hours.tsx';
import { ChannelMixWidget, TendersWidget, TopItemsWidget, useSoldToday } from './Mix.tsx';
import { OutletsWidget, useOutletsShown } from './Now.tsx';

export const HOME_WIDGETS: HomeWidget[] = [
  { key: 'sales-by-hour', component: HoursWidget, order: 20, size: 'wide', perm: 'reports:view' },
  { key: 'briefing', component: BriefingWidget, order: 40, size: 'narrow', perm: 'reports:view', slot: 'briefing' },
  { key: 'outlets', component: OutletsWidget, order: 24, size: 'wide', perm: 'reports:view', useShow: useOutletsShown },
  { key: 'channel-mix', component: ChannelMixWidget, order: 60, size: 'third', perm: 'reports:view', useShow: useSoldToday },
  { key: 'top-items', component: TopItemsWidget, order: 70, size: 'third', perm: 'reports:view', useShow: useSoldToday },
  { key: 'tenders', component: TendersWidget, order: 80, size: 'wide', perm: 'reports:view', useShow: useSoldToday },
];
