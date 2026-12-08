/**
 * The kitchen at a glance for a manager on a laptop or phone: open tickets,
 * late ones, today's average ticket time and tickets done; every station
 * with its open tickets, the oldest one's age, items cooking, today's
 * average and its screens; the expo and the order board. A station opens
 * its pass view.
 */
import { AlarmClock, ChefHat, HandPlatter, Monitor, MonitorOff, Presentation, Timer, Wine } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Empty, LoadError, Loading, Panel, StatTile, Tag } from '../../components/ui.tsx';
import { AgeChip, ageOf, minutesSince, secsText, useClock } from '../../components/kitchen/look.tsx';
import type { Overview, OverviewStation } from '../../components/kitchen/types.ts';
import { KITCHEN_READS } from '../../components/kitchen/types.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';

function Screens({ n, online }: { n: number; online: number }): React.JSX.Element {
  if (n === 0)
    return (
      <span className="inline-flex items-center gap-1 text-[12px] text-[var(--ro-muted)]">
        <MonitorOff size={13} strokeWidth={1.9} aria-hidden />
        {t('kitchen.no_screen')}
      </span>
    );
  return (
    <span className={cn('inline-flex items-center gap-1 text-[12px]', online > 0 ? 'text-[var(--ro-ink-2)]' : 'text-[var(--ro-warn)]')}>
      <Monitor size={13} strokeWidth={1.9} aria-hidden />
      {t('kitchen.screens_online', { n: online, of: n })}
    </span>
  );
}

const GRID = 'md:grid-cols-[minmax(120px,1.3fr)_minmax(110px,1fr)_minmax(84px,0.8fr)_minmax(60px,0.6fr)_minmax(110px,1fr)_minmax(100px,0.9fr)]';

function StationRow({ s, data, now, onOpen }: { s: OverviewStation; data: Overview; now: number; onOpen: () => void }): React.JSX.Element {
  const Icon = s.kind === 'bar' ? Wine : ChefHat;
  const oldest = s.oldest_fired_at !== '' ? minutesSince(s.oldest_fired_at, now) : -1;
  return (
    <button type="button" onClick={onOpen} className={cn('ro-focus ro-row grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2.5 text-start transition-colors first:border-t-0 hover:bg-[var(--ro-hover)]', GRID)}>
      <span className="flex min-w-0 items-center gap-2">
        <Icon size={16} strokeWidth={1.9} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
        <span className="ro-wrap min-w-0 text-[14px] font-semibold">{s.name}</span>
        {s.print && <Tag tone="faint">{t('kitchen.prints')}</Tag>}
      </span>
      <span className="flex min-w-0 items-center justify-end gap-2 md:justify-start">
        <span className="ro-mono ro-num text-[20px] font-light">{s.open}</span>
        <span className="text-[12px] text-[var(--ro-muted)] md:hidden">{t('kitchen.open')}</span>
        {s.late > 0 && (
          <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[var(--ro-bad)]">
            <AlarmClock size={13} strokeWidth={2.2} aria-hidden />
            <span className="ro-num">{t('kitchen.n_late', { n: s.late })}</span>
          </span>
        )}
        {s.amber > 0 && (
          <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[var(--ro-warn)]">
            <Timer size={13} strokeWidth={2.2} aria-hidden />
            <span className="ro-num">{t('kitchen.n_amber', { n: s.amber })}</span>
          </span>
        )}
      </span>
      <span className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1 md:contents">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-label md:hidden">{t('kitchen.oldest')}</span>
          {oldest >= 0 ? <AgeChip minutes={oldest} age={ageOf(oldest, data.thresholds)} size="sm" /> : <span className="text-[13px] text-[var(--ro-muted)]">{t('kitchen.none')}</span>}
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-label md:hidden">{t('kitchen.col.dishes_cooking')}</span>
          <span className="ro-mono ro-num text-[14px]">{s.items_open}</span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-label md:hidden">{t('kitchen.avg_today')}</span>
          <span className="ro-mono ro-num text-[14px]">{secsText(s.avg_secs)}</span>
          <span className="truncate text-[12px] text-[var(--ro-muted)]">{t('kitchen.n_done', { n: s.done_today })}</span>
        </span>
        <span className="min-w-0">
          <Screens n={s.screens} online={s.screens_online} />
        </span>
      </span>
    </button>
  );
}

export function KitchenOverview({ outlet, onOpen }: { outlet: string; onOpen: (station: string) => void }): React.JSX.Element {
  const live = useOp<Overview>('kitchen.overview', { outlet }, [...KITCHEN_READS, 'devices'], { keep: true, minGap: 1500, name: 'kitchen.overview' });
  const now = useClock(15000);
  const d = live.data;
  if (d === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={t('kitchen.open_tickets')} value={d.totals.open} />
        <StatTile label={t('kitchen.age.late')} value={d.totals.late} tone={d.totals.late > 0 ? 'bad' : undefined} />
        <StatTile label={t('kitchen.avg_ticket_time')} value={secsText(d.totals.avg_secs)} sub={t('kitchen.today')} />
        <StatTile label={t('kitchen.done_today')} value={d.totals.done_today} />
      </div>
      <Panel index="01" label={t('kitchen.stations')} flush>
        <div className={cn('ro-label hidden gap-x-4 border-b border-[var(--ro-hair)] px-3.5 pb-2 md:grid', GRID)}>
          <span>{t('kitchen.station')}</span>
          <span>{t('kitchen.col.open_tickets')}</span>
          <span>{t('kitchen.oldest')}</span>
          <span>{t('kitchen.col.dishes_cooking')}</span>
          <span>{t('kitchen.avg_today')}</span>
          <span>{t('kitchen.screens')}</span>
        </div>
        {d.stations.length === 0 ? <Empty icon={ChefHat} title={t('kitchen.no_stations')} /> : d.stations.map((s) => <StationRow key={s.id} s={s} data={d} now={now} onOpen={() => onOpen(s.id)} />)}
      </Panel>
      <div className="grid gap-3 md:grid-cols-2">
        <Panel index="02" label={t('kitchen.expo')}>
          <button type="button" onClick={() => onOpen('expo')} className="ro-focus flex w-full items-center gap-3 rounded-[var(--ro-radius-sm)] text-start transition-colors hover:bg-[var(--ro-hover)]">
            <HandPlatter size={18} strokeWidth={1.9} aria-hidden className="text-[var(--ro-ink-2)]" />
            <span className="flex-1 text-[14px] font-medium">{t('kitchen.expo_view')}</span>
            <Screens n={d.expo.screens} online={d.expo.online} />
          </button>
        </Panel>
        <Panel index="03" label={t('kitchen.order_board')}>
          <div className="flex items-center gap-4">
            <Presentation size={18} strokeWidth={1.9} aria-hidden className="text-[var(--ro-ink-2)]" />
            <span className="flex items-baseline gap-1.5">
              <span className="ro-mono ro-num text-[20px] font-light">{d.board.preparing}</span>
              <span className="text-[12px] text-[var(--ro-muted)]">{t('kitchen.board.preparing')}</span>
            </span>
            <span className="flex items-baseline gap-1.5">
              <span className="ro-mono ro-num text-[20px] font-light text-[var(--ro-good)]">{d.board.ready}</span>
              <span className="text-[12px] text-[var(--ro-muted)]">{t('kitchen.board.ready')}</span>
            </span>
            <span className="ms-auto">
              <Screens n={d.board.screens} online={d.board.online} />
            </span>
          </div>
        </Panel>
      </div>
    </div>
  );
}
