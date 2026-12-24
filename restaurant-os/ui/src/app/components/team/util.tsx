/**
 * Small pieces shared by the team screens: hours and labour figures, the
 * icon and words of each rule warning, the warning chips with their hover
 * reason, and the CSV download.
 */
import { useRef, useState } from 'react';
import { Ban, BellRing, CalendarX, Clock4, Coffee, Layers, MoonStar, ShieldAlert, TimerReset, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { number, outletLocale } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { formatMoney } from '../../lib/money.ts';
import { Tip } from '../ui.tsx';
import type { Target, Warning, WarnCode } from './types.ts';

/** Minutes as hours with one decimal ("8.5 h"). */
export function hrs(m: number | null | undefined): string {
  const v = Math.max(0, m ?? 0) / 60;
  return t('tm.h', { n: number(v, Number.isInteger(v) ? 0 : 1) });
}

/** Minutes as "8 h 30 m". */
export function dur(m: number | null | undefined): string {
  const v = Math.max(0, Math.round(m ?? 0));
  const h = Math.floor(v / 60);
  const r = v % 60;
  if (h === 0) return t('tm.m', { n: r });
  return r === 0 ? t('tm.h', { n: h }) : t('tm.hm', { h, m: r });
}

/** A labour percent in basis points ("27.4%"). */
export function pct(bp: number | null | undefined): string {
  if (bp === null || bp === undefined) return '';
  return (bp / 10000).toLocaleString(outletLocale(), { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function money(minor: number | null | undefined, currency: string): string {
  return formatMoney(minor ?? 0, currency);
}

/** The target in words ("28% of sales" or "MYR 180.00 per labour hour"). */
export function targetText(tg: Target, currency: string): string {
  return tg.kind === 'pct' ? t('tm.pct_of_sales', { v: pct(tg.value) }) : t('tm.per_hour', { v: money(tg.value, currency) });
}

export const STATUS_COLOUR: Record<string, string> = { good: 'var(--ro-good)', warn: 'var(--ro-warn)', bad: 'var(--ro-bad)', none: 'var(--ro-ink-2)' };

export const WARN_ICON: Record<WarnCode, LucideIcon> = {
  overtime: Clock4,
  max_week: TriangleAlert,
  long_day: TimerReset,
  clopening: MoonStar,
  break: Coffee,
  notice: BellRing,
  minor: ShieldAlert,
  unavailable: Ban,
  time_off: CalendarX,
  time_off_pending: CalendarX,
  overlap: Layers,
};

/** The reason of a warning in plain words, from its data (the server's text when nothing better fits). */
export function warnText(w: Warning): string {
  const d = w.data as Record<string, number | string | boolean | string[] | undefined>;
  switch (w.code) {
    case 'overtime':
      return d['scope'] === 'week' ? t('tm.w.ot_week', { total: dur(d['minutes'] as number), rule: dur(d['rule_min'] as number) }) : t('tm.w.ot_day', { total: dur(d['minutes'] as number), rule: dur(d['rule_min'] as number) });
    case 'max_week':
      return t('tm.w.max_week', { total: dur(d['minutes'] as number), rule: dur(d['rule_min'] as number) });
    case 'long_day':
      return d['span_min'] !== undefined ? t('tm.w.span', { total: dur(d['span_min'] as number), rule: dur(d['rule_min'] as number) }) : t('tm.w.long_day', { total: dur(d['minutes'] as number), rule: dur(d['rule_min'] as number) });
    case 'clopening':
      return t('tm.w.clopening', { rest: dur(d['rest_min'] as number), rule: dur(d['rule_min'] as number) });
    case 'break':
      return t(d['premium_hours'] ? 'tm.w.break_premium' : 'tm.w.break', { need: dur(d['need_min'] as number), planned: dur(d['planned_min'] as number), h: String(d['premium_hours'] ?? '') });
    case 'notice':
      return t(d['pay'] === true ? 'tm.w.notice_pay' : 'tm.w.notice', { days: String(d['days']), rule: String(d['rule_days']) });
    case 'minor':
      return t('tm.w.minor', { age: String(d['under_age']), why: Array.isArray(d['reasons']) ? (d['reasons'] as string[]).join(', ') : '' });
    case 'unavailable':
      return t('tm.w.unavailable');
    case 'time_off':
      return t('tm.w.time_off');
    case 'time_off_pending':
      return t('tm.w.time_off_pending');
    case 'overlap':
      return t('tm.w.overlap');
    default:
      return w.text;
  }
}

/** One warning as an icon with its reason on hover (and to screen readers). */
export function WarnIcon({ w, size = 12 }: { w: Warning; size?: number }): React.JSX.Element {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const Icon = WARN_ICON[w.code] ?? TriangleAlert;
  const text = warnText(w);
  return (
    <span ref={ref} className="inline-flex" onPointerEnter={() => setOpen(true)} onPointerLeave={() => setOpen(false)} data-warn={w.code}>
      <Icon size={size} strokeWidth={2} aria-label={text} role="img" style={{ color: w.sev === 'bad' ? 'var(--ro-bad)' : 'var(--ro-warn)' }} />
      <Tip anchor={ref} open={open}>
        <span className="block max-w-[260px] text-[12px] leading-4">
          {w.block && <span className="me-1 font-semibold text-[var(--ro-bad)]">{t('tm.blocks')}</span>}
          {text}
        </span>
      </Tip>
    </span>
  );
}

/** A row of warning chips with their reasons written out (dialogs and approval queues). */
export function WarnList({ list, className }: { list: Warning[]; className?: string | undefined }): React.JSX.Element | null {
  if (list.length === 0) return null;
  return (
    <ul className={cn('flex flex-col gap-1', className)}>
      {list.map((w, i) => {
        const Icon = WARN_ICON[w.code] ?? TriangleAlert;
        return (
          <li key={w.code + i} className="flex min-w-0 items-start gap-2 text-[12px] leading-4" data-warn={w.code}>
            <Icon size={13} strokeWidth={2} aria-hidden className="mt-px shrink-0" style={{ color: w.sev === 'bad' ? 'var(--ro-bad)' : 'var(--ro-warn)' }} />
            <span className="ro-wrap min-w-0">
              {w.block && <span className="me-1 font-semibold text-[var(--ro-bad)]">{t('tm.blocks')}</span>}
              {warnText(w)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** "HH:MM" to minutes and back. */
export function mins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function hhmm(m: number): string {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
}

export function span(start: string, end: string): number {
  const a = mins(start);
  const b = mins(end);
  return b > a ? b - a : b + 1440 - a;
}
