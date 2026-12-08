/**
 * The register module (BUILD_SPEC 2.2): the back-office page /register for
 * members who sell, the device views (register and handheld run the
 * register; display is the customer display), the print views (receipt,
 * guest check, X and Z), the public e-receipt behind a receipt's QR code,
 * the "Cash and day" page under the Register place, and the Inbox section
 * of orders your AI agent drafted.
 */
import { Landmark } from 'lucide-react';
import { Button, PageHeader } from '../../components/ui.tsx';
import { CustomerDisplay } from '../../components/register/CustomerDisplay.tsx';
import { RegisterScreen } from '../../components/register/RegisterScreen.tsx';
import { checkTitle } from '../../components/register/CheckPanel.tsx';
import type { RegisterMode } from '../../components/register/store.ts';
import type { CheckSummary } from '../../components/register/types.ts';
import type { DeviceViewProps, InboxItem, InboxSection, NavChild, PageProps, RouteDef } from '../../lib/contract.ts';
import type { DeviceKind } from '../../lib/types.ts';
import { allowed, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import { useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { t } from '../../lib/i18n.ts';
import type { ComponentType } from 'react';
import { CheckPrint, OwnXPrint, ReceiptPrint, ShiftPrint } from '../print/register/RegisterPrints.tsx';
import { EReceiptPage } from './EReceipt.tsx';

function startMode(style: string, kind: string): RegisterMode {
  if (style === 'counter') return 'counter';
  if (style === 'tables') return 'tables';
  return kind === 'handheld' ? 'tables' : 'counter';
}

function RegisterPage({ query }: PageProps): React.JSX.Element {
  const { id } = useOutlet();
  const who = useWho();
  const shell = useShell();
  const link = { check: query.get('check') ?? undefined, table: query.get('table') ?? undefined };
  return (
    <div className="flex h-full flex-col max-md:pb-[calc(56px+env(safe-area-inset-bottom))]">
      <PageHeader title={t('register.title')}>
        {allowed(who, 'money:view|register:full') && (
          <Button icon={Landmark} onClick={() => navigate('/money')}>
            {t('money.title')}
          </Button>
        )}
      </PageHeader>
      <div className="mx-0 mb-0 flex min-h-0 flex-1 flex-col overflow-hidden border-y border-[var(--ro-line)] md:mx-6 md:mb-6 md:rounded-[var(--ro-radius)] md:border">
        <RegisterScreen outlet={id} device={false} owner={who.member?.id ?? ''} startMode={startMode(shell.business.service_style, 'member')} link={link} />
      </div>
    </div>
  );
}

function RegisterDevice({ device, outlet }: DeviceViewProps): React.JSX.Element {
  const shell = useShell();
  const staff = shell.who.staff;
  return (
    <div className="flex h-full flex-col">
      <RegisterScreen outlet={outlet.id} device owner={(staff?.id ?? '') + '@' + device.id} startMode={startMode(shell.business.service_style, device.kind)} />
    </div>
  );
}

function DisplayDevice(): React.JSX.Element {
  return <CustomerDisplay />;
}

/** Open checks your AI agent drafted (phone and chat orders) that wait for a person to check and send. */
function useAgentOrders(): InboxItem[] | null {
  const { outlet } = useOutlet();
  const list = useOp<{ checks: CheckSummary[] }>('checks.list', { status: 'open' }, ['checks'], { minGap: 2000 });
  if (list.data === null) return null;
  return list.data.checks
    .filter((c) => c.agent_draft)
    .map((c) => ({ id: c.id, title: checkTitle(c), sub: formatMoney(c.total_minor, outlet.currency), link: `#/register?check=${c.id}` }));
}

export const routes: RouteDef[] = [
  { path: '/register', page: RegisterPage, get title() { return t('register.title'); }, perm: 'register:view' },
  { path: '/print/register/receipt/:id', page: ReceiptPrint, get title() { return t('register.receipt'); }, frame: 'print', paper: ['80', '58', 'a4'], perm: 'register:view|money:view|reports:view' },
  { path: '/print/register/check/:id', page: CheckPrint, get title() { return t('register.check'); }, frame: 'print', paper: ['80', '58', 'a4'], perm: 'register:view|service:view' },
  { path: '/print/register/shift/:id', page: ShiftPrint, get title() { return t('register.shift_report'); }, frame: 'print', paper: ['80', '58', 'a4'], perm: 'money:view|register:full' },
  { path: '/print/register/x', page: OwnXPrint, get title() { return t('register.x_report'); }, frame: 'print', paper: ['80', '58', 'a4'], perm: 'register:edit' },
];

export const publicRoutes: RouteDef[] = [{ path: '/register/receipt/:token', page: EReceiptPage, get title() { return t('register.e_receipt'); } }];

export const nav: NavChild[] = [{ key: 'money', get label() { return t('money.title'); }, to: '/money', perm: 'money:view|register:full' }];

export const inboxSections: InboxSection[] = [{ key: 'agent_orders', get label() { return t('register.agent_orders'); }, useItems: useAgentOrders, order: 25, perm: 'register:edit' }];

export const deviceViews: Partial<Record<DeviceKind, ComponentType<DeviceViewProps>>> = { register: RegisterDevice, handheld: RegisterDevice, display: DisplayDevice };

