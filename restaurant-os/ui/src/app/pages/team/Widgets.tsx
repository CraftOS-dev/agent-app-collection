/**
 * Home panels of the team module:
 *   LABOUR     (owners and managers) today's scheduled against worked hours,
 *              who is on and late, and labour % or SPLH in the target band
 *   MY SHIFTS  (a member linked to a staff record) the next shifts and the clock
 * and the Inbox rows for time off and swaps waiting for a manager.
 */
import { ArrowRight, CalendarClock } from 'lucide-react';
import { TEAM_READS } from '../../components/team/types.ts';
import type { LabourToday, MeData, SwapView, TimeOff } from '../../components/team/types.ts';
import { STATUS_COLOUR, dur, money, pct } from '../../components/team/util.tsx';
import { Empty, Loading, Panel } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { HomeWidgetProps, InboxItem } from '../../lib/contract.ts';
import { fmtDay, fmtRange, relDay } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, patch, useOp } from '../../lib/live.ts';

function useToday(): LabourToday | null {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const ok = can(who, 'team', 'view') || can(who, 'reports', 'view');
  return useOp<LabourToday>('labour.today', { outlet }, TEAM_READS, { name: 'team.today', keep: true, minGap: 5000, skip: !ok }).data;
}

export function useLabourShown(): boolean {
  const d = useToday();
  return d !== null && d.has_shifts;
}

export function LabourWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const d = useToday();
  // Labour cost as a share of sales when the viewer may see cost and the target is a percent; else sales per labour hour.
  const showPct = d !== null && d.target.kind === 'pct' && d.pct_bp !== undefined;
  return (
    <Panel
      index={index}
      label={t('tm.w.labour')}
      aside={
        <a href="#/team" className="ro-focus inline-flex items-center gap-1 rounded-[4px] text-[12px] text-[var(--ro-ink-2)] hover:text-[var(--ro-ink)]">
          {t('tm.title')}
          <ArrowRight size={12} aria-hidden className="rtl:-scale-x-100" />
        </a>
      }
    >
      {d === null ? (
        <Loading />
      ) : (
        <div className="flex flex-wrap items-end gap-x-7 gap-y-3" data-labour-widget="">
          <div className="min-w-[180px] flex-1">
            <div className="flex items-baseline gap-2">
              <span className="ro-mono ro-num text-[26px] font-semibold leading-8">{dur(d.actual_min)}</span>
              <span className="text-[12px] text-[var(--ro-muted)]">{t('tm.w.of_scheduled', { h: dur(d.scheduled_min) })}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--ro-sunk)]" aria-hidden>
              <div className="h-full rounded-full bg-[var(--ro-lh)] transition-[width] duration-200" style={{ width: `${d.scheduled_min > 0 ? Math.min(100, (d.actual_min / d.scheduled_min) * 100) : 0}%` }} />
            </div>
          </div>
          <span className="inline-flex items-baseline gap-1.5">
            <span className="ro-mono ro-num text-[18px] font-semibold">{d.on_now}</span>
            <span className="ro-label">{tn('tm.w.on_now_word', d.on_now)}</span>
          </span>
          {d.late > 0 && (
            <span className="inline-flex items-baseline gap-1.5">
              <span className="ro-mono ro-num text-[18px] font-semibold text-[var(--ro-warn)]">{d.late}</span>
              <span className="ro-label">{tn('tm.w.late_word', d.late)}</span>
            </span>
          )}
          {/* "Labour 3.8% of sales · target 15.0%" or "Sales per labour hour MYR 52.00 · target MYR 40.00" */}
          <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
            <span className="ro-label">{showPct ? t('tm.w.labour') : t('tm.strip.splh')}</span>
            <span className="ro-mono ro-num text-[18px] font-semibold" style={{ color: STATUS_COLOUR[d.status] }} data-labour-pct="">
              {showPct ? pct(d.pct_bp ?? 0) : money(d.splh_minor ?? 0, d.currency)}
            </span>
            {showPct && <span className="text-[12px] text-[var(--ro-muted)]">{t('tm.w.of_sales')}</span>}
            {(showPct || d.target.kind === 'splh') && <span className="text-[12px] text-[var(--ro-muted)]">{'· ' + t('tm.w.target', { v: showPct ? pct(d.target.value) : money(d.target.value, d.currency) })}</span>}
          </span>
          {d.actual_cost_minor !== undefined && (
            <span className="inline-flex items-baseline gap-1.5">
              <span className="ro-mono ro-num text-[14px]">{money(d.actual_cost_minor, d.currency)}</span>
              <span className="ro-label">{t('tm.strip.cost')}</span>
            </span>
          )}
        </div>
      )}
    </Panel>
  );
}

export function useMyShiftsShown(): boolean {
  const who = useWho();
  return who.kind === 'member' && (who.member?.staff ?? '') !== '' && !can(who, 'team', 'edit');
}

export function MyShiftsWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const me = useOp<MeData>('team.me', { outlet }, TEAM_READS, { name: 'team.me', keep: true });
  const d = me.data;
  return (
    <Panel
      index={index}
      label={t('tm.w.my_shifts')}
      aside={
        <a href="#/me" className="ro-focus inline-flex items-center gap-1 rounded-[4px] text-[12px] text-[var(--ro-ink-2)] hover:text-[var(--ro-ink)]">
          {t('tm.me.open')}
          <ArrowRight size={12} aria-hidden className="rtl:-scale-x-100" />
        </a>
      }
    >
      {d === null ? (
        <Loading />
      ) : d.shifts.length === 0 ? (
        <Empty icon={CalendarClock} title={t('tm.me.no_shifts')} />
      ) : (
        <ul className="flex flex-col gap-1.5">
          {d.shifts.slice(0, 4).map((s) => (
            <li key={s.id} className="flex items-baseline justify-between gap-3 text-[13px]">
              <span>
                {relDay(s.day)} <span className="text-[var(--ro-muted)]">{fmtDay(s.day, { weekday: true })}</span>
              </span>
              <span className="ro-mono ro-num">
                {s.start} {t('format.to')} {s.end}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Time off waiting for a manager (Inbox and Home's Needs you). */
export function useTimeOffItems(): InboxItem[] | null {
  const { id: outlet } = useOutlet();
  const ok = can(useWho(), 'team', 'edit');
  const live = useOp<TimeOff[]>('time-off.list', { outlet, status: 'requested' }, TEAM_READS, { name: 'team.inbox.off', keep: true, minGap: 5000, skip: !ok });
  if (!ok) return [];
  if (live.data === null) return null;
  return live.data.map((r) => ({
    id: 'tm-off-' + r.id,
    title: t('tm.inbox.off', { name: r.display_name }),
    sub: fmtRange(r.from, r.to),
    link: '#/team?tab=requests',
    person: r.display_name,
    actions: [
      { label: t('tm.decline'), run: () => act([patch(r.id, { status: 'declined' })], () => op('time-off.decline', { request: r.id }), TEAM_READS), outcome: 'declined' as const },
      { label: t('tm.approve'), primary: true, run: () => act([patch(r.id, { status: 'approved' })], () => op('time-off.approve', { request: r.id }), TEAM_READS), outcome: 'approved' as const },
    ],
  }));
}

/** Swaps, give-aways and pick-ups waiting for a manager. */
export function useSwapItems(): InboxItem[] | null {
  const { id: outlet } = useOutlet();
  const ok = can(useWho(), 'team', 'edit');
  const live = useOp<SwapView[]>('swaps.list', { outlet }, TEAM_READS, { name: 'team.inbox.swaps', keep: true, minGap: 5000, skip: !ok });
  if (!ok) return [];
  if (live.data === null) return null;
  return live.data
    .filter((s) => s.waiting_for === 'manager')
    .map((s) => ({
      id: 'tm-swap-' + s.id,
      title: t('tm.inbox.swap.' + s.kind, { name: (s.kind === 'pick_up' ? s.to?.display_name : s.from?.display_name) ?? '', other: s.to?.display_name ?? '' }),
      sub: s.shift !== null ? fmtDay(s.shift.day, { weekday: true }) + ' ' + s.shift.start : '',
      link: '#/team?tab=requests',
      actions: [
        { label: t('tm.decline'), run: () => act([patch(s.id, { status: 'declined' })], () => op('swaps.decline', { swap: s.id }), TEAM_READS), outcome: 'declined' as const },
        { label: t('tm.approve'), primary: true, run: () => act([patch(s.id, { status: 'approved' })], () => op('swaps.approve', { swap: s.id }), TEAM_READS), outcome: 'approved' as const },
      ],
    }));
}
