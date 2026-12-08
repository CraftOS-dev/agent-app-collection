/**
 * The food safety module's pages (BUILD_SPEC 2.3 safety, phase3-contract
 * section 2): the Safety place (Today, a checklist run, Checklists,
 * Temperatures, Labels, HACCP, Certificates, Allergens, Records), the label,
 * allergen, records and HACCP print views, Home's SAFETY TODAY and the
 * Inbox items. No device kind of its own: a cook reaches Safety on a phone
 * with their member account, or on a kitchen screen through
 * components/safety/SafetyPanel.tsx (SafetyButton in the kitchen top bar).
 */
import type { ComponentType } from 'react';
import type { DeviceViewProps, HomeWidget, InboxSection, NavChild, RouteDef } from '../../lib/contract.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { t } from '../../lib/i18n.ts';
import { RunPage, TodayPage } from './Today.tsx';
import { ChecklistsPage } from './Checklists.tsx';
import { TempsPage } from './Temps.tsx';
import { LabelsPage } from './Labels.tsx';
import { HaccpPage } from './Haccp.tsx';
import { CertificatesPage } from './Certificates.tsx';
import { AllergensPage } from './Allergens.tsx';
import { RecordsPage } from './Records.tsx';
import { AllergensPrint, HaccpPrint, LabelsPrint, RecordsPrint } from './Print.tsx';
import { SafetyWidget, useSafetyShown, useSafetyWaiting } from './HomeWidget.tsx';

const V = 'safety:view';

export const routes: RouteDef[] = [
  { path: '/safety', page: TodayPage, get title() { return t('safety.title'); }, perm: V },
  { path: '/safety/run/:id', page: RunPage, get title() { return t('safety.run.title'); }, perm: V },
  { path: '/safety/checklists', page: ChecklistsPage, get title() { return t('safety.nav.checklists'); }, perm: V },
  { path: '/safety/temps', page: TempsPage, get title() { return t('safety.nav.temps'); }, perm: V },
  { path: '/safety/labels', page: LabelsPage, get title() { return t('safety.nav.labels'); }, perm: V },
  { path: '/safety/haccp', page: HaccpPage, get title() { return t('safety.nav.haccp'); }, perm: V },
  { path: '/safety/certificates', page: CertificatesPage, get title() { return t('safety.nav.certs'); }, perm: V },
  { path: '/safety/allergens', page: AllergensPage, get title() { return t('safety.nav.allergens'); }, perm: 'safety:view|menu:view' },
  { path: '/safety/records', page: RecordsPage, get title() { return t('safety.nav.records'); }, perm: V },
  { path: '/print/safety/labels', page: LabelsPrint, get title() { return t('safety.lab.print_title'); }, frame: 'print', paper: ['58'], perm: V },
  { path: '/print/safety/allergens', page: AllergensPrint, get title() { return t('safety.alg.print_title'); }, frame: 'print', paper: ['a4'], perm: 'safety:view|menu:view' },
  { path: '/print/safety/records', page: RecordsPrint, get title() { return t('safety.rec.print_title'); }, frame: 'print', paper: ['a4'], perm: V },
  { path: '/print/safety/haccp', page: HaccpPrint, get title() { return t('safety.nav.haccp'); }, frame: 'print', paper: ['a4'], perm: V },
];

export const nav: NavChild[] = [
  { key: 'checklists', get label() { return t('safety.nav.checklists'); }, to: '/safety/checklists', perm: V },
  { key: 'temps', get label() { return t('safety.nav.temps'); }, to: '/safety/temps', perm: V },
  { key: 'labels', get label() { return t('safety.nav.labels'); }, to: '/safety/labels', perm: V },
  { key: 'haccp', get label() { return t('safety.nav.haccp'); }, to: '/safety/haccp', perm: V },
  { key: 'certificates', get label() { return t('safety.nav.certs'); }, to: '/safety/certificates', perm: V },
  { key: 'allergens', get label() { return t('safety.nav.allergens'); }, to: '/safety/allergens', perm: 'safety:view|menu:view' },
  { key: 'records', get label() { return t('safety.nav.records'); }, to: '/safety/records', perm: V },
];

export const inboxSections: InboxSection[] = [{ key: 'safety', get label() { return t('safety.title'); }, useItems: useSafetyWaiting, order: 55, perm: 'safety:edit' }];

export const homeWidgets: HomeWidget[] = [{ key: 'safety_today', component: SafetyWidget, order: 56, size: 'third', perm: V, useShow: useSafetyShown }];

export const publicRoutes: RouteDef[] = [];
export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = {};
