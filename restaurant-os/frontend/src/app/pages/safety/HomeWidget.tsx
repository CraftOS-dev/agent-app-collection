/**
 * Home's SAFETY TODAY panel (shown once the outlet has food safety set up):
 * checks done of those due, temperatures due or late, readings out of range
 * today, certificates running out; then the most urgent things, each one tap
 * away. It shares the one safety.today read with the Safety place.
 */
import { AlarmClock, ArrowUpRight, CircleCheck, FileBadge, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { LoadError, Panel, Skeleton } from '../../components/ui.tsx';
import type { HomeWidgetProps, InboxItem } from '../../lib/contract.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { t, tn } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';
import { fmtTemp, useSafetyToday } from '../../components/safety/bits.tsx';
import type { Today } from '../../components/safety/types.ts';

export function useSafetyShown(): boolean {
  const live = useSafetyToday({ minGap: 5000 });
  return live.data?.configured === true;
}

interface Urgent {
  key: string;
  icon: LucideIcon;
  tone: 'bad' | 'warn';
  title: string;
  to: string;
}

function urgent(d: Today): Urgent[] {
  const out: Urgent[] = [];
  for (const r of d.checklists) if (r.state === 'late') out.push({ key: 'r' + r.checklist, icon: TriangleAlert, tone: 'bad', title: t('safety.home.late_check', { name: r.name, time: r.due }), to: r.run !== '' ? `/safety/run/${r.run}` : '/safety' });
  for (const p of d.points) {
    if (p.last !== null && !p.last.ok) out.push({ key: 'o' + p.id, icon: TriangleAlert, tone: 'bad', title: t('safety.home.out', { name: p.name, v: fmtTemp(p.last.value, p.unit) }), to: `/safety/temps?point=${p.id}` });
    else if (p.state === 'late') out.push({ key: 'p' + p.id, icon: AlarmClock, tone: 'bad', title: t('safety.home.temp_late', { name: p.name }), to: '/safety' });
  }
  for (const c of d.certificates) {
    const name = c.staff_name !== '' ? t('safety.home.cert_of', { name: c.name, who: c.staff_name }) : c.name;
    out.push({ key: 'c' + c.id, icon: FileBadge, tone: c.days_left < 0 ? 'bad' : 'warn', title: c.days_left < 0 ? t('safety.home.cert_expired', { name }) : t('safety.home.cert_soon', { name, n: c.days_left }), to: `/safety/certificates?certificate=${c.id}` });
  }
  return out;
}

export function SafetyWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const live = useSafetyToday({ minGap: 5000 });
  const d = live.data;
  const go = (): void => navigate('/safety');
  return (
    <Panel
      index={index}
      label={t('safety.home.title')}
      aside={
        <button type="button" onClick={go} aria-label={t('safety.title')} className="ro-focus rounded-[var(--ro-radius-sm)] p-1 text-[var(--ro-muted)] transition-colors hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
          <ArrowUpRight size={15} aria-hidden />
        </button>
      }
      flush
    >
      {d === null ? (
        <div className="px-3.5 pb-3.5">{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Skeleton className="h-24 w-full" />}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 px-3.5 pb-3">
            <Fig label={t('safety.home.checks')} value={String(d.counts.done)} sub={tn('safety.home.of_done', d.counts.checks)} tone={d.counts.late > 0 ? 'bad' : undefined} />
            <Fig label={t('safety.home.temps')} value={String(d.counts.temps_due + d.counts.temps_late)} tone={d.counts.temps_late > 0 ? 'bad' : d.counts.temps_due > 0 ? 'warn' : undefined} />
            <Fig label={t('safety.home.out_today')} value={String(d.counts.out_today)} tone={d.counts.out_today > 0 ? 'bad' : undefined} />
          </div>
          {urgent(d).length === 0 ? (
            <div className="flex items-center gap-2 border-t border-[var(--ro-hair)] px-3.5 py-3 text-[13px] text-[var(--ro-good)]">
              <CircleCheck size={15} aria-hidden />
              {t('safety.home.on_track')}
            </div>
          ) : (
            <ul>
              {urgent(d)
                .slice(0, 4)
                .map((u) => {
                  const Icon = u.icon;
                  return (
                    <li key={u.key}>
                      <button type="button" onClick={() => navigate(u.to)} className="ro-focus flex min-h-10 w-full items-center gap-2 border-t border-[var(--ro-hair)] px-3.5 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]">
                        <Icon size={14} aria-hidden className={cn('shrink-0', u.tone === 'bad' ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-warn)]')} />
                        <span className="ro-wrap min-w-0 flex-1 text-[13px]">{u.title}</span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}

function Fig({ label, value, sub, tone }: { label: string; value: string; sub?: string | undefined; tone?: 'bad' | 'warn' | undefined }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <div className="truncate text-[12px] text-[var(--ro-muted)]">{label}</div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        <span className={cn('ro-mono ro-num text-[22px] font-light leading-none', tone === 'bad' && 'text-[var(--ro-bad)]', tone === 'warn' && 'text-[var(--ro-warn)]')}>{value}</span>
        {sub !== undefined && <span className="ro-wrap min-w-0 text-[12px] text-[var(--ro-muted)]">{sub}</span>}
      </div>
    </div>
  );
}

/** The Inbox's food safety items for the viewer (Home's Needs you shows them too). */
export function useSafetyWaiting(): InboxItem[] | null {
  const who = useWho();
  const full = can(who, 'safety', 'full');
  const live = useSafetyToday({ minGap: 5000 });
  const d = live.data;
  if (d === null) return live.error !== null ? [] : null;
  const out: InboxItem[] = [];
  for (const r of d.checklists) if (r.state === 'late') out.push({ id: 'safety:late:' + r.checklist, title: t('safety.inbox.late', { name: r.name }), sub: r.due !== '' ? t('safety.inbox.was_due', { time: r.due }) : undefined, link: r.run !== '' ? `#/safety/run/${r.run}` : '#/safety' });
  const lateTemps = d.points.filter((p) => p.state === 'late').length;
  if (lateTemps > 0) out.push({ id: 'safety:temps', title: tn('safety.inbox.temps', lateTemps), link: '#/safety' });
  if (full && d.counts.missed_open > 0) out.push({ id: 'safety:missed', title: tn('safety.inbox.missed', d.counts.missed_open), link: '#/safety/records' });
  if (full)
    for (const c of d.certificates) {
      const name = c.staff_name !== '' ? t('safety.home.cert_of', { name: c.name, who: c.staff_name }) : c.name;
      out.push({ id: 'safety:cert:' + c.id, title: c.days_left < 0 ? t('safety.inbox.cert_expired', { name }) : t('safety.inbox.cert_soon', { name }), due: c.expires, link: `#/safety/certificates?certificate=${c.id}` });
    }
  if (full && d.haccp.draft) out.push({ id: 'safety:haccp', title: t('safety.inbox.haccp'), link: '#/safety/haccp' });
  return out;
}
