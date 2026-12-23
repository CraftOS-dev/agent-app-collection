/**
 * The channels module (BUILD_SPEC 2.3, phase5-contract): the Channels place
 * (/channels: channels, orders from every channel, payouts, the online
 * ordering page, QR codes; /channels/c/<id>: one channel), the printed
 * order ticket and the sheet of table QR codes, Home's INCOMING panel (only
 * while something waits), and the guests' own pages without a sign-in:
 *   #/p/order/<slug>            order online (pickup or delivery)
 *   #/p/order/status/<token>    the order, live
 *   #/p/t/<token>               QR at the table: order, call the server, ask for the bill
 */
import type { HomeWidget, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { ChannelsPage } from './ChannelsPage.tsx';
import { ChannelPage } from './ChannelPage.tsx';
import { OrderPrint, QrSheetPrint } from './Prints.tsx';
import { PublicOrderPage, PublicStatusPage } from './PublicOrder.tsx';
import { PublicTablePage } from './PublicTable.tsx';
import { IncomingWidget, useIncomingShown } from './Widget.tsx';

export const routes: RouteDef[] = [
  { path: '/channels', page: ChannelsPage, get title() { return t('ch.title'); }, perm: 'channels:view' },
  { path: '/channels/c/:id', page: ChannelPage, get title() { return t('ch.title'); }, perm: 'channels:view' },
  { path: '/channels/:tab', page: ChannelsPage, get title() { return t('ch.title'); }, perm: 'channels:view' },
  { path: '/print/channels/order/:id', page: OrderPrint, get title() { return t('ch.print.order'); }, perm: 'channels:view|register:view|kitchen:view|device', frame: 'print', paper: ['80', '58', 'a4'] },
  { path: '/print/channels/qr', page: QrSheetPrint, get title() { return t('ch.print.qr'); }, perm: 'channels:view|service:view', frame: 'print', paper: ['a4'] },
];

export const publicRoutes: RouteDef[] = [
  { path: '/p/order/status/:token', page: PublicStatusPage, get title() { return t('ch.pub.title_status'); } },
  { path: '/p/order/:slug', page: PublicOrderPage, get title() { return t('ch.pub.title_order'); } },
  { path: '/p/t/:token', page: PublicTablePage, get title() { return t('ch.pub.title_table'); } },
];

// Declared as a value so Home reads its optional useShow (only while something waits).
const incoming = { key: 'incoming', component: IncomingWidget, order: 32, size: 'narrow' as const, perm: 'channels:view|register:view', useShow: useIncomingShown };
export const homeWidgets: HomeWidget[] = [incoming];
