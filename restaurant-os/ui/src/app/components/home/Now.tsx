/**
 * Home, OUTLETS (two or more outlets): one row per outlet with today's net
 * sales, the change against the same time last week, covers and the last
 * seven days, sortable; a row switches the outlet Home shows. Today's own
 * figures lead Home in the pulse (Pulse.tsx).
 */
import { useState } from 'react';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { LoadError, Panel, Skeleton } from '../ui.tsx';
import { chooseOutlet, useShell } from '../../lib/auth.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { Sparkline } from '../reports/charts.tsx';
import { count, money } from '../reports/format.ts';
import { Delta } from '../reports/parts.tsx';
import type { HomeRow } from '../reports/types.ts';
import { useHome } from './data.ts';

type SortKey = 'net' | 'covers' | 'change';

function OutletStrip({ rows, current }: { rows: HomeRow[]; current: string }): React.JSX.Element {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'net', dir: -1 });
  const ch = (r: HomeRow): number => (r.net_prev_minor === 0 ? 0 : (r.net_minor - r.net_prev_minor) / Math.abs(r.net_prev_minor));
  const val = (r: HomeRow): number => (sort.key === 'net' ? r.net_minor : sort.key === 'covers' ? r.covers : ch(r));
  // Outlets keep their own currencies: sorting by money compares within each currency first.
  const sorted = [...rows].sort((a, b) => (sort.key === 'net' && a.currency !== b.currency ? (a.currency < b.currency ? -1 : 1) : (val(a) - val(b)) * sort.dir));
  const head = (key: SortKey, label: string, cls: string): React.JSX.Element => {
    const on = sort.key === key;
    const Icon = sort.dir === 1 ? ArrowUp : ArrowDown;
    return (
      <button type="button" onClick={() => setSort({ key, dir: on ? (sort.dir === 1 ? -1 : 1) : -1 })} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} className={cn('ro-focus ro-label inline-flex cursor-pointer items-center gap-1 rounded-[3px] hover:!text-[var(--ro-ink)]', on && '!text-[var(--ro-ink)]', cls)}>
        {label}
        {on && <Icon size={11} aria-hidden />}
      </button>
    );
  };
  return (
    <div className="border-b border-[var(--ro-hair)]">
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 pb-1.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_64px_72px_92px]">
        <span className="ro-label">{t('hw.outlet')}</span>
        <span className="text-end">{head('net', t('hw.net_sales'), 'justify-end')}</span>
        <span className="text-end">{head('change', t('hw.change'), 'justify-end')}</span>
        <span className="hidden text-end sm:block">{head('covers', t('hw.covers'), 'justify-end')}</span>
        <span className="ro-label hidden text-end sm:block">{t('hw.week')}</span>
      </div>
      <ul>
        {sorted.map((r) => {
          const on = r.id === current;
          return (
            <li key={r.id} className="border-t border-[var(--ro-hair)]">
              <button type="button" onClick={() => chooseOutlet(r.id)} aria-pressed={on} className={cn('ro-focus grid min-h-11 w-full cursor-pointer grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-1.5 text-start transition-colors hover:bg-[var(--ro-hover)] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_64px_72px_92px]', on && 'bg-[var(--ro-sunk)]')}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-full', on ? 'bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border border-[var(--ro-line-2)]')}>{on && <Check size={10} strokeWidth={3} aria-hidden />}</span>
                  <span className="ro-wrap min-w-0 text-[13px] font-medium">{r.name}</span>
                </span>
                <span className="ro-mono ro-num truncate text-end text-[13px]">{money(r.net_minor, r.currency)}</span>
                <span className="flex justify-end">
                  <Delta now={r.net_minor} prev={r.net_prev_minor} title={t('hw.vs_same_time')} />
                </span>
                <span className="ro-mono ro-num hidden text-end text-[13px] sm:block">{count(r.covers)}</span>
                <span className="hidden justify-end sm:flex">
                  <Sparkline values={r.week} width={84} height={22} color="var(--ro-rh)" label={t('hw.week')} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function useOutletsShown(): boolean {
  return useShell().outlets.length > 1;
}

export function OutletsWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const shell = useShell();
  const { data, error, reload } = useHome();
  return (
    <Panel index={index} label={t('hw.outlets')} flush className="h-full">
      {data === null ? (
        error !== null ? (
          <LoadError message={error} onRetry={reload} />
        ) : (
          <div className="flex flex-col gap-3 px-3.5 pb-3.5 pt-1" aria-hidden>
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        )
      ) : (
        <OutletStrip rows={data.outlets} current={shell.outlet} />
      )}
    </Panel>
  );
}
