/**
 * The stock module's pages (BUILD_SPEC 2.3 stock, phase3-contract section
 * 1): the Stock place (overview, items, recipes, suppliers, orders with
 * receiving, invoices, counts, waste, variance, menu engineering, prep
 * list), the purchase order print view, Home's FOOD COST and PRICE MOVERS,
 * and the stock items waiting for a person in the Inbox.
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxItem, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { useOutlet } from '../../lib/auth.tsx';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { OverviewPage } from './Overview.tsx';
import { ItemsPage } from './Items.tsx';
import { RecipesPage } from './Recipes.tsx';
import { SuppliersPage } from './Suppliers.tsx';
import { OrdersPage } from './Orders.tsx';
import { ReceivePage } from './Receive.tsx';
import { InvoicesPage, InvoicePage } from './Invoices.tsx';
import { CountsPage, CountPage } from './Counts.tsx';
import { WastePage } from './Waste.tsx';
import { VariancePage } from './Variance.tsx';
import { EngineeringPage } from './Engineering.tsx';
import { PrepPage } from './Prep.tsx';
import { OrderPrint } from './OrderPrint.tsx';
import { FoodCostWidget, MoversWidget, useMoversShown, useStockShown } from './HomeWidgets.tsx';
import type { Overview } from '../../components/stock/types.ts';

const V = 'stock:view';

export const routes: RouteDef[] = [
  { path: '/stock', page: OverviewPage, get title() { return t('stock.title'); }, perm: V },
  { path: '/stock/items', page: ItemsPage, get title() { return t('stock.nav.items'); }, perm: V },
  { path: '/stock/recipes', page: RecipesPage, get title() { return t('stock.nav.recipes'); }, perm: 'stock:view|menu:view' },
  { path: '/stock/suppliers', page: SuppliersPage, get title() { return t('stock.nav.suppliers'); }, perm: V },
  { path: '/stock/orders', page: OrdersPage, get title() { return t('stock.nav.orders'); }, perm: V },
  { path: '/stock/orders/:id/receive', page: ReceivePage, get title() { return t('stock.rcv.title'); }, perm: V },
  { path: '/stock/invoices', page: InvoicesPage, get title() { return t('stock.nav.invoices'); }, perm: V },
  { path: '/stock/invoices/:id', page: InvoicePage, get title() { return t('stock.inv.title'); }, perm: V },
  { path: '/stock/counts', page: CountsPage, get title() { return t('stock.nav.counts'); }, perm: 'stock:view|kitchen:edit' },
  { path: '/stock/counts/:id', page: CountPage, get title() { return t('stock.cnt.title'); }, perm: 'stock:view|kitchen:edit' },
  { path: '/stock/waste', page: WastePage, get title() { return t('stock.nav.waste'); }, perm: 'stock:view|kitchen:edit' },
  { path: '/stock/variance', page: VariancePage, get title() { return t('stock.nav.variance'); }, perm: V },
  { path: '/stock/engineering', page: EngineeringPage, get title() { return t('stock.nav.engineering'); }, perm: 'stock:view|menu:view' },
  { path: '/stock/prep', page: PrepPage, get title() { return t('stock.nav.prep'); }, perm: 'stock:view|kitchen:view' },
  { path: '/print/stock/order/:id', page: OrderPrint, get title() { return t('stock.po.print_title'); }, frame: 'print', paper: ['a4', '80'] },
];

export const nav: NavChild[] = [
  { key: 'items', get label() { return t('stock.nav.items'); }, to: '/stock/items', perm: V },
  { key: 'recipes', get label() { return t('stock.nav.recipes'); }, to: '/stock/recipes', perm: 'stock:view|menu:view' },
  { key: 'suppliers', get label() { return t('stock.nav.suppliers'); }, to: '/stock/suppliers', perm: V },
  { key: 'orders', get label() { return t('stock.nav.orders'); }, to: '/stock/orders', perm: V },
  { key: 'invoices', get label() { return t('stock.nav.invoices'); }, to: '/stock/invoices', perm: V },
  { key: 'counts', get label() { return t('stock.nav.counts'); }, to: '/stock/counts', perm: 'stock:view|kitchen:edit' },
  { key: 'waste', get label() { return t('stock.nav.waste'); }, to: '/stock/waste', perm: 'stock:view|kitchen:edit' },
  { key: 'variance', get label() { return t('stock.nav.variance'); }, to: '/stock/variance', perm: V },
  { key: 'engineering', get label() { return t('stock.nav.engineering'); }, to: '/stock/engineering', perm: 'stock:view|menu:view' },
  { key: 'prep', get label() { return t('stock.nav.prep'); }, to: '/stock/prep', perm: 'stock:view|kitchen:view' },
];

/** What waits for a person in stock: invoices read and ready to check, transfers to receive. */
function useStockWaiting(): InboxItem[] | null {
  const { id: outlet } = useOutlet();
  const ov = useOp<Overview>('stock.overview', { outlet, days: 7 }, ['invoices', 'transfers', 'counts'], { minGap: 5000, keep: true, name: 'stock.inbox' });
  if (ov.data === null) return ov.error !== null ? [] : null;
  const out: InboxItem[] = [];
  const toCheck = ov.data.invoices.read + ov.data.invoices.matched;
  if (toCheck > 0) out.push({ id: 'stock:invoices', title: tn('stock.inbox.invoices', toCheck), link: '#/stock/invoices' });
  if (ov.data.transfers_in > 0) out.push({ id: 'stock:transfers', title: tn('stock.inbox.transfers', ov.data.transfers_in), link: '#/stock/items?transfers=1' });
  return out;
}

export const inboxSections: InboxSection[] = [{ key: 'stock', get label() { return t('stock.title'); }, useItems: useStockWaiting, order: 60, perm: 'stock:edit' }];

export const homeWidgets: HomeWidget[] = [
  { key: 'food_cost', component: FoodCostWidget, order: 62, size: 'narrow', perm: V, useShow: useStockShown },
  { key: 'price_movers', component: MoversWidget, order: 64, size: 'narrow', perm: V, useShow: useMoversShown },
];

export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = {};
