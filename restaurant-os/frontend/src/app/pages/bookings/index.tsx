/**
 * The bookings module's pages (BUILD_SPEC 2.3, phase2-contract 2): the
 * Bookings place (/bookings: timeline, list, waitlist, settings), the host
 * stand (device kind `host`), Home's BOOKINGS panel (once the outlet has
 * booking shifts), the Inbox rows for no-shows to mark, and the public pages
 * guests open without a sign-in.
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxItem, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import { useOutlet } from '../../lib/auth.tsx';
import { op } from '../../lib/api.ts';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import type { DeviceKind } from '../../lib/types.ts';
import type { DayData } from '../../components/bookings/types.ts';
import { BOOKING_READS } from '../../components/bookings/types.ts';
import { BookingsPage } from './BookingsPage.tsx';
import { HostStand } from './HostStand.tsx';
import { BookTablePage, ManageBookingPage, WaitJoinPage, WaitStatusPage } from './Public.tsx';
import { UpNextWidget } from './UpNext.tsx';
import { BookingsWidget, useBookingsShown } from './Widget.tsx';

/** No-shows to mark (the plain-code prompt after the outlet's grace): one tap each. */
function useNoShows(): InboxItem[] | null {
  const { id: outlet } = useOutlet();
  const live = useOp<DayData>('bookings.day', { outlet }, BOOKING_READS, { minGap: 5000, keep: true, name: 'bookings.day.inbox' });
  if (live.data === null) return null;
  const d = live.data;
  return d.prompts
    .filter((p) => p.kind === 'no_show')
    .map((p) => {
      const b = d.bookings.find((x) => x.id === p.booking);
      if (b === undefined) return null;
      return {
        id: 'bk-noshow-' + b.id,
        title: t('bk.inbox.no_show', { name: b.name, n: b.party }),
        sub: time(b.time),
        link: '#/bookings?booking=' + b.id,
        actions: [
          { label: t('bk.still_coming'), run: () => act([patch(b.id, { status: 'late' })], () => op('bookings.confirm', { booking: b.id }), BOOKING_READS), outcome: 'dismissed' as const },
          { label: t('bk.no_show'), primary: true, run: () => act([patch(b.id, { status: 'no_show' })], () => op('bookings.no-show', { booking: b.id }), BOOKING_READS), outcome: 'done' as const },
        ],
      } satisfies InboxItem;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

export const routes: RouteDef[] = [{ path: '/bookings', page: BookingsPage, get title() { return t('bk.title'); }, perm: 'bookings:view' }];
export const nav: NavChild[] = [];
export const inboxSections: InboxSection[] = [{ key: 'bookings_no_show', get label() { return t('bk.inbox.section'); }, useItems: useNoShows, order: 40, perm: 'bookings:edit' }];
export const homeWidgets: HomeWidget[] = [
  { key: 'up_next', component: UpNextWidget, order: 12, size: 'third', perm: 'bookings:view', useShow: useBookingsShown },
  { key: 'bookings', component: BookingsWidget, order: 45, size: 'wide', perm: 'bookings:view', useShow: useBookingsShown },
];
export const publicRoutes: RouteDef[] = [
  { path: '/p/book/:slug', page: BookTablePage, get title() { return t('bk.pub.title_book'); } },
  { path: '/p/booking/:token', page: ManageBookingPage, get title() { return t('bk.pub.title_booking'); } },
  { path: '/p/wait/status/:token', page: WaitStatusPage, get title() { return t('bk.pub.title_wait'); } },
  { path: '/p/wait/:slug', page: WaitJoinPage, get title() { return t('bk.pub.title_wait'); } },
];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = { host: HostStand };
