/**
 * Settings: the sections on the start side (a strip on phones) and the
 * section beside them. What a person sees follows their role: everyone has
 * Your account; administrators the rest. Advanced values sit behind "More
 * options" inside each section.
 */
import { useEffect } from 'react';
import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Building, Database, IdCard, Lock, MonitorSmartphone, Sparkle, Store, UserRound, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, PageBody, PageHeader } from '../../components/ui.tsx';
import { allowed, useModules, useWho } from '../../lib/auth.tsx';
import { DEVICE_KINDS } from '../../lib/types.ts';
import { deviceView } from '../../routes.tsx';
import type { PageProps, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';
import { AccountSection } from './Account.tsx';
import { AgentSection } from './Agent.tsx';
import { BusinessSection } from './Business.tsx';
import { DataSection } from './Data.tsx';
import { DevicesSection } from './Devices.tsx';
import { MembersSection } from './Members.tsx';
import { OutletPage, OutletsSection } from './Outlets.tsx';
import { StaffSection } from './Staff.tsx';

interface Section {
  key: string;
  label: string;
  icon: LucideIcon;
  perm: string;
  component: ComponentType<PageProps>;
  group: 'restaurant' | 'access' | 'you';
}

function sections(pairable: boolean): Section[] {
  return [
    { key: 'business', label: t('settings.business'), icon: Building, perm: 'admin:view', component: BusinessSection, group: 'restaurant' },
    { key: 'outlets', label: t('settings.outlets'), icon: Store, perm: 'admin:view', component: OutletsSection, group: 'restaurant' },
    { key: 'staff', label: t('settings.staff'), icon: IdCard, perm: 'admin:view', component: StaffSection, group: 'restaurant' },
    ...(pairable ? [{ key: 'devices', label: t('settings.devices'), icon: MonitorSmartphone, perm: 'admin:view', component: DevicesSection, group: 'restaurant' as const }] : []),
    { key: 'agent', label: t('settings.agent'), icon: Sparkle, perm: 'admin:view', component: AgentSection, group: 'access' },
    { key: 'members', label: t('settings.members'), icon: Users, perm: 'admin:view', component: MembersSection, group: 'access' },
    { key: 'data', label: t('settings.data'), icon: Database, perm: 'admin:view', component: DataSection, group: 'access' },
    { key: 'account', label: t('settings.account'), icon: UserRound, perm: 'signed', component: AccountSection, group: 'you' },
  ];
}

const GROUPS: Section['group'][] = ['restaurant', 'access', 'you'];

/** A device can be paired once a shipped module brings the job of at least one device kind. */
function usePairable(): boolean {
  const shipped = useModules();
  return DEVICE_KINDS.some((k) => deviceView(k, shipped) !== null);
}

/** The settings frame: the section list and the section. */
export function SettingsFrame({ current, children, back, title }: { current: string; children: React.ReactNode; back?: string | undefined; title?: string | undefined }): React.JSX.Element {
  const who = useWho();
  const pairable = usePairable();
  const list = sections(pairable).filter((s) => allowed(who, s.perm));
  return (
    <>
      <PageHeader title={title ?? t('settings.title')} back={back} />
      <PageBody>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[208px_minmax(0,1fr)]">
          <nav aria-label={t('settings.title')} className="ro-strip -mx-4 flex gap-1 px-4 pb-1 xl:mx-0 xl:flex-col xl:gap-0 xl:overflow-visible xl:px-0 xl:pb-0">
            {GROUPS.map((g) => {
              const items = list.filter((s) => s.group === g);
              if (items.length === 0) return null;
              return (
                <div key={g} className="flex shrink-0 gap-1 xl:mb-3 xl:flex-col xl:gap-0.5">
                  <div className="ro-label hidden px-2.5 pb-1 xl:block">{t(`settings.group.${g}`)}</div>
                  {items.map((s) => {
                    const Icon = s.icon;
                    const on = s.key === current;
                    return (
                      <a
                        key={s.key}
                        href={`#/settings/${s.key}`}
                        aria-current={on ? 'page' : undefined}
                        className={cn('ro-focus ro-tap relative flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--ro-radius-sm)] px-2.5 text-[13px] transition-colors', on ? 'bg-[var(--ro-active)] font-semibold text-[var(--ro-ink)]' : 'text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]')}
                      >
                        {on && <span aria-hidden className="absolute start-0 top-1.5 hidden h-5 w-[2px] rounded-full bg-[var(--ro-ink)] xl:block" />}
                        <Icon size={14} strokeWidth={1.8} aria-hidden />
                        {s.label}
                      </a>
                    );
                  })}
                </div>
              );
            })}
          </nav>
          <div className="min-w-0 max-w-[920px]">{children}</div>
        </div>
      </PageBody>
    </>
  );
}

function SettingsPage(props: PageProps): React.JSX.Element {
  const who = useWho();
  const pairable = usePairable();
  const list = sections(pairable).filter((s) => allowed(who, s.perm));
  const key = props.params['section'] ?? '';
  const current = list.find((s) => s.key === key) ?? null;
  // A section that exists but is not this role's says so, as every other page does (no silent jump).
  const barred = current === null && key !== '' && sections(pairable).some((s) => s.key === key);
  useEffect(() => {
    if (current === null && !barred && list[0] !== undefined) navigate(`/settings/${list[0].key}`);
  }, [current, barred, list]);
  if (barred)
    return (
      <>
        <PageHeader title={t('shell.not_allowed')} />
        <PageBody>
          <Empty icon={Lock} title={t('shell.not_allowed')} action={<Button onClick={() => navigate('/home')}>{t('shell.go_home')}</Button>} />
        </PageBody>
      </>
    );
  const Body = current?.component;
  return <SettingsFrame current={current?.key ?? ''}>{Body !== undefined && <Body {...props} />}</SettingsFrame>;
}

export const routes: RouteDef[] = [
  { path: '/settings', page: SettingsPage, get title() { return t('settings.title'); } },
  { path: '/settings/:section', page: SettingsPage, get title() { return t('settings.title'); } },
  { path: '/settings/outlets/:id', page: OutletPage, get title() { return t('settings.outlets'); }, perm: 'admin:view' },
  { path: '/settings/:section/:id', page: SettingsPage, get title() { return t('settings.title'); } },
];
