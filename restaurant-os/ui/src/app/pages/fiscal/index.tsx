/**
 * The fiscal module (phase6-contract 2). No place in the sidebar: its
 * screens live where the work is. Settings, Outlets, Fiscal
 * (components/fiscal/OutletFiscal.tsx) connects the provider; the register
 * shows components/fiscal/FiscalBlocked.tsx while an outlet may not sell;
 * receipts print components/fiscal/ReceiptFiscal.tsx; Money has the
 * E-invoices and Month close tabs (components/fiscal/EInvoices.tsx). The
 * one page of its own is public: a buyer's e-invoice request from the
 * receipt QR (#/p/einvoice/<token>).
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { t } from '../../lib/i18n.ts';
import { EInvoiceRequestPage } from './EInvoiceRequest.tsx';

export const routes: RouteDef[] = [];
export const nav: NavChild[] = [];
export const inboxSections: InboxSection[] = [];
export const homeWidgets: HomeWidget[] = [];
export const publicRoutes: RouteDef[] = [{ path: '/p/einvoice/:token', page: EInvoiceRequestPage, get title() { return t('fiscal.pub.title'); } }];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = {};
