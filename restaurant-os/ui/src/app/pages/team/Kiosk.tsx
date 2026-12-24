/**
 * The time clock (device kind `kiosk`). The device frame shows the staff
 * tiles and the PIN pad; once a person is in, this screen shows the one big
 * action that fits where they stand (Clock in, Start break, End break,
 * Clock out), any schedule notices waiting for them, today's shift, their
 * next shifts and this week's hours. After the tap it confirms and hands
 * the clock to the next person.
 */
import { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Clock3, Coffee, LogIn, LogOut } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { TEAM_READS } from '../../components/team/types.ts';
import type { ClockState } from '../../components/team/types.ts';
import { dur } from '../../components/team/util.tsx';
import { Avatar, Button, Disclosure, Empty, Field, LoadError, Loading, MoneyInput, majorParam } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { switchOut } from '../../lib/auth.tsx';
import type { DeviceViewProps } from '../../lib/contract.ts';
import { fmtDay, relDay, time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, useOp } from '../../lib/live.ts';

type Kind = ClockState['primary'];
const ICON: Record<Kind, LucideIcon> = { in: LogIn, out: LogOut, break_start: Coffee, break_end: Clock3 };

export function Kiosk({ outlet, staff }: DeviceViewProps): React.JSX.Element {
  const live = useOp<ClockState>('clock.state', {}, TEAM_READS, { name: 'team.kiosk', skip: staff === null });
  const [done, setDone] = useState<{ kind: Kind; at: string } | null>(null);
  const [busy, setBusy] = useState<Kind | ''>('');
  const [tips, setTips] = useState<number | null>(null);
  useEffect(() => {
    if (done === null) return;
    const id = window.setTimeout(() => void switchOut(), 3500);
    return () => window.clearTimeout(id);
  }, [done]);
  if (staff === null) return <Empty icon={Clock3} title={t('tm.k.locked')} className="flex-1" />;
  const s = live.data;
  if (s === null) return <div className="flex flex-1 items-center justify-center">{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</div>;
  const punch = async (kind: Kind): Promise<void> => {
    setBusy(kind);
    const r = await act([], () => op<ClockState>('clock.punch', { kind, tips: kind === 'out' && tips !== null ? majorParam(tips, outlet.currency) : undefined }), TEAM_READS);
    if (r !== null && s.notices.length > 0) await op('team.notices-seen', {}, { quiet: true }).catch(() => null);
    setBusy('');
    if (r !== null) setDone({ kind, at: r.punch?.at ?? new Date().toISOString() });
  };
  if (done !== null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center" data-kiosk-done={done.kind}>
        <CheckCircle2 size={56} strokeWidth={1.6} className="text-[var(--ro-good)]" aria-hidden />
        <div className="text-[26px] font-semibold">{t('tm.k.done.' + done.kind, { name: s.staff.display_name })}</div>
        <div className="ro-mono ro-num text-[18px] text-[var(--ro-muted)]">{time(done.at)}</div>
        <Button size="lg" onClick={() => void switchOut()} className="min-w-[160px]">
          {t('tm.k.next')}
        </Button>
      </div>
    );
  }
  const Primary = ICON[s.primary];
  const other = s.actions.filter((a) => a !== s.primary);
  const showTips = s.actions.includes('out');
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-4 overflow-y-auto px-4 py-5" data-kiosk="">
      <div className="flex items-center gap-3">
        <Avatar name={s.staff.display_name} colour={s.staff.colour} size={52} />
        <div className="min-w-0">
          <div className="ro-wrap text-[22px] font-semibold leading-7">{s.staff.display_name}</div>
          <div className="text-[14px] text-[var(--ro-muted)]" data-clock-state={s.state}>
            {s.state === 'out' ? t('tm.k.out') : s.state === 'break' ? t('tm.k.on_break', { t: time(s.last?.at ?? s.since) }) : t('tm.k.in_since', { t: time(s.since) })}
            {s.shift !== null && <span className="ms-2">· {t('tm.k.shift', { a: s.shift.start, b: s.shift.end })}</span>}
          </div>
        </div>
      </div>

      {s.notices.length > 0 && (
        <div className="flex flex-col gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-warn)] bg-[var(--ro-warn-soft)] p-3" data-notices="">
          {s.notices.map((n) => (
            <div key={n.id} className="flex min-w-0 items-start gap-2">
              <BellRing size={16} aria-hidden className="mt-0.5 shrink-0 text-[var(--ro-warn)]" />
              <div className="min-w-0">
                <div className="ro-wrap text-[14px] font-semibold">{n.title}</div>
                <div className="ro-wrap whitespace-pre-line text-[13px] text-[var(--ro-ink-2)]">{n.body}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => void punch(s.primary)}
        disabled={busy !== ''}
        data-kiosk-primary={s.primary}
        className="ro-focus flex min-h-[88px] w-full cursor-pointer items-center justify-center gap-3 rounded-[calc(var(--ro-radius)*1.5)] bg-[var(--ro-ink)] px-6 text-[24px] font-semibold text-[var(--ro-on-ink)] transition-[filter] duration-150 hover:brightness-[1.3] active:translate-y-[1px] disabled:opacity-60 dark:hover:brightness-[0.86]"
      >
        <Primary size={28} strokeWidth={1.9} aria-hidden />
        {t('tm.punch.' + s.primary)}
      </button>
      {other.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {other.map((k) => {
            const I = ICON[k];
            return (
              <Button key={k} size="lg" icon={I} onClick={() => void punch(k)} disabled={busy !== ''} className="h-14 text-[16px]" data-kiosk-other={k}>
                {t('tm.punch.' + k)}
              </Button>
            );
          })}
        </div>
      )}
      {showTips && (
        <Disclosure>
          <Field label={t('tm.k.tips')} help={t('tm.k.tips_help')}>
            <MoneyInput value={tips} onChange={setTips} currency={outlet.currency} label={t('tm.k.tips')} />
          </Field>
        </Disclosure>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="ro-panel p-3.5">
          <div className="ro-label mb-2">{t('tm.k.next_shifts')}</div>
          {s.next_shifts.length === 0 ? (
            <div className="text-[13px] text-[var(--ro-muted)]">{t('tm.k.no_shifts')}</div>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {s.next_shifts.map((x) => (
                <li key={x.id} className="flex items-baseline justify-between gap-3 text-[14px]">
                  <span className="min-w-0">
                    <span className="block">{relDay(x.day)}</span>
                    <span className="block text-[12px] text-[var(--ro-muted)]">{fmtDay(x.day, { weekday: true })}</span>
                  </span>
                  <span className="ro-mono ro-num shrink-0 whitespace-nowrap">
                    {x.start} {t('format.to')} {x.end}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="ro-panel p-3.5">
          <div className="ro-label mb-2">{t('tm.k.this_week')}</div>
          <div className="flex items-baseline gap-2">
            <span className="ro-mono ro-num text-[26px] font-semibold" data-week-worked="">
              {dur(s.week.worked_min)}
            </span>
            <span className="text-[13px] text-[var(--ro-muted)]">{t('tm.k.of_scheduled', { h: dur(s.week.scheduled_min) })}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
