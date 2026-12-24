/**
 * The Reports place's frame: the title with the CSV export, the five
 * reports as tabs (the period, the outlet and compare travel with you), the
 * filter bar, then the report (a chart first, the table below it).
 */
import type { ReactNode } from 'react';
import { cn } from '../../../kit/index.ts';
import { LoadError, PageBody, PageHeader, Skeleton, Tabs } from '../../components/ui.tsx';
import { ExportButton, FilterBar } from '../../components/reports/parts.tsx';
import type { Base } from '../../components/reports/parts.tsx';
import type { Period } from '../../components/reports/types.ts';
import { op } from '../../lib/api.ts';
import type { OpName } from '../../lib/api.ts';
import { allowed, useWho } from '../../lib/auth.tsx';
import { useLive } from '../../lib/live.ts';
import { t } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';

export type Tab = 'sales' | 'exceptions' | 'tax' | 'z' | 'kitchen' | 'labour';

export const TAB_PATH: Record<Tab, string> = { sales: '/reports', exceptions: '/reports/exceptions', tax: '/reports/tax', z: '/reports/z', kitchen: '/reports/kitchen', labour: '/reports/labour' };
const TAB_PERM: Record<Tab, string> = { sales: 'reports:view', exceptions: 'reports:view|money:view', tax: 'reports:view|money:view', z: 'reports:view|money:view', kitchen: 'reports:view|kitchen:full', labour: 'reports:view|team:view' };
const TABS: Tab[] = ['sales', 'exceptions', 'tax', 'z', 'kitchen', 'labour'];
const EXPORT: Record<Tab, string> = { sales: 'sales', exceptions: 'exceptions', tax: 'tax', z: 'z-history', kitchen: 'kitchen', labour: 'labour' };

/** Collections each report reads: it reloads when one changes, at most every 5 s from other people's changes (a busy service). */
const READS: Record<string, string[]> = {
  'reports.sales': ['sales', 'refunds', 'exceptions', 'days'],
  'reports.exceptions': ['exceptions', 'checks'],
  'reports.tax': ['sales', 'refunds', 'days'],
  'reports.z-history': ['cash_shifts'],
  'reports.kitchen': ['kitchen_tickets'],
};

/**
 * A report as a live view. While new params load, the last answer stays on
 * screen dimmed (`stale`), never passed off as the new one.
 */
export function useReport<T>(name: OpName, params: Record<string, string>): { data: T | null; error: string | null; reload: () => void; stale: boolean } {
  const key = JSON.stringify(params);
  const live = useLive<{ key: string; body: T }>((signal) => op<T>(name, JSON.parse(key) as Record<string, string>, { quiet: true, signal }).then((body) => ({ key, body })), READS[name] ?? ['sales'], [name, key], { name: 'rep.' + name, keep: true, minGap: 5000 });
  return { data: live.data?.body ?? null, error: live.error, reload: live.reload, stale: live.data !== null && live.data.key !== key };
}

export function ReportFrame({ tab, base, period, params, empty, error, reload, stale, filters, children, exportButton }: { tab: Tab; base: Base; period: Period | null; params: Record<string, string>; empty: boolean; error: string | null; reload: () => void; stale: boolean; filters?: ReactNode; children: ReactNode | null; exportButton?: ReactNode }): React.JSX.Element {
  const who = useWho();
  const go = (v: Tab): void => navigate(TAB_PATH[v], { outlet: base.outlet, period: base.period, from: base.from, to: base.to, compare: base.compare ? '1' : undefined });
  return (
    <>
      <PageHeader title={t('rep.title')}>
        {exportButton ?? <ExportButton report={EXPORT[tab]} params={params} disabled={empty} />}
      </PageHeader>
      <PageBody>
        <Tabs
          value={tab}
          onChange={go}
          label={t('rep.title')}
          className="mb-3"
          tabs={TABS.filter((x) => allowed(who, TAB_PERM[x])).map((x) => ({ value: x, label: t('rep.tab.' + x) }))}
        />
        <FilterBar base={base} period={period}>
          {filters}
        </FilterBar>
        {children === null ? (
          error !== null ? (
            <LoadError message={error} onRetry={reload} />
          ) : (
            <div className="flex flex-col gap-3" aria-hidden>
              <div className="ro-panel p-3.5">
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="ro-panel p-3.5">
                <Skeleton className="h-[200px] w-full" />
              </div>
              <div className="ro-panel p-3.5">
                <Skeleton className="h-32 w-full" />
              </div>
            </div>
          )
        ) : (
          <div className={cn('flex min-w-0 flex-col gap-3 transition-opacity duration-150', stale && 'pointer-events-none opacity-50')} aria-busy={stale} data-ready={stale ? undefined : ''}>
            {children}
          </div>
        )}
      </PageBody>
    </>
  );
}
