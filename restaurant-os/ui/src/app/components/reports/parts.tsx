/**
 * Report building blocks (home-reports): the delta chip (a number and an
 * arrow, coloured by whether the change is good), the readout strip, the
 * filter bar (outlet, period presets, compare) kept in the address, the
 * drill-down chips, the CSV export and the panel around a table.
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, Download, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, DateRange, Select, Toggle } from '../ui.tsx';
import type { RangePreset } from '../ui.tsx';
import { errMessage, op, saveText } from '../../lib/api.ts';
import { useShell } from '../../lib/auth.tsx';
import { addDays, fmtDay, outletLocale, today as tradingToday } from '../../lib/format.ts';
import { has, t } from '../../lib/i18n.ts';
import { setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { changePct, fmtSecs } from './format.ts';
import type { Period } from './types.ts';

/* ----------------------------------------------------------------- delta */

export type Better = 'up' | 'down' | 'none';

/**
 * A small change chip: an arrow and a number, green when the change is good,
 * red when bad, grey when neither. `kind`: pct (percent of the base), count
 * (the difference) or secs (a time difference). Nothing when there is no base.
 */
export function Delta({ now, prev, kind = 'pct', better = 'up', title, className }: { now: number; prev: number; kind?: 'pct' | 'count' | 'secs' | undefined; better?: Better | undefined; title?: string | undefined; className?: string | undefined }): React.JSX.Element | null {
  const diff = now - prev;
  if (now === 0 && prev === 0) return null;
  let text: string;
  if (kind === 'pct') {
    const p = changePct(now, prev);
    if (p === null) return null;
    const a = Math.abs(p);
    text = (a >= 10 || a === 0 ? Math.round(a) : Math.round(a * 10) / 10).toLocaleString(outletLocale()) + '%';
    if (Math.round(a * 10) === 0) text = '0%';
  } else if (kind === 'secs') {
    if (prev === 0 && now === 0) return null;
    if (prev === 0) return null;
    text = fmtSecs(Math.abs(diff));
  } else text = Math.abs(diff).toLocaleString(outletLocale());
  const flat = text === '0%' || diff === 0;
  const good = flat || better === 'none' ? null : (diff > 0) === (better === 'up');
  const Icon = diff > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      title={title}
      aria-label={title !== undefined ? `${diff > 0 ? '+' : diff < 0 ? '-' : ''}${text}, ${title}` : undefined}
      className={cn('ro-mono ro-num inline-flex h-[18px] shrink-0 items-center gap-0.5 whitespace-nowrap rounded-[3px] px-1 text-[11px] font-medium', good === true ? 'bg-[var(--ro-good-soft)] text-[var(--ro-good)]' : good === false ? 'bg-[var(--ro-bad-soft)] text-[var(--ro-bad)]' : 'bg-[var(--ro-sunk)] text-[var(--ro-muted)]', className)}
    >
      {!flat && <Icon size={11} strokeWidth={2.2} aria-hidden />}
      {text}
    </span>
  );
}

/* -------------------------------------------------------------- readouts */

export interface Readout {
  key: string;
  label: string;
  value: ReactNode;
  delta?: ReactNode;
  help?: string | undefined;
  tone?: 'bad' | 'warn' | 'good' | undefined;
}

/** A strip of figures: mono values on one baseline, the change beside each. */
export function Readouts({ items, className }: { items: Readout[]; className?: string | undefined }): React.JSX.Element {
  return (
    <div className={cn('ro-panel ro-in grid grid-cols-2 gap-x-5 gap-y-3.5 px-3.5 py-3 sm:grid-cols-3 lg:grid-cols-6', className)}>
      {items.map((x) => (
        <div key={x.key} className="flex min-w-0 flex-col justify-between">
          <div className="ro-label ro-wrap" title={x.help}>
            {x.label}
          </div>
          <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
            <span className={cn('ro-mono ro-num truncate text-[15px] leading-tight', x.tone === 'bad' ? 'text-[var(--ro-bad)]' : x.tone === 'warn' ? 'text-[var(--ro-warn)]' : x.tone === 'good' ? 'text-[var(--ro-good)]' : '')}>{x.value}</span>
            {x.delta}
          </div>
        </div>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------- filters */

export const PRESETS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month'] as const;
export type Preset = (typeof PRESETS)[number];

/** The first day of the week in the outlet's locale (0 Sunday to 6). */
export function weekStart(): number {
  try {
    const loc = new Intl.Locale(outletLocale() ?? navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
    if (info !== undefined && info.firstDay >= 1 && info.firstDay <= 7) return info.firstDay % 7;
  } catch {
    /* the default below */
  }
  return 1;
}

function presetRanges(today: string, ws: number): Record<Preset, { from: string; to: string }> {
  const wd = new Date(today + 'T12:00:00Z').getUTCDay();
  const start = addDays(today, -((wd - ws + 7) % 7));
  const m0 = today.slice(0, 7) + '-01';
  return {
    today: { from: today, to: today },
    yesterday: { from: addDays(today, -1), to: addDays(today, -1) },
    this_week: { from: start, to: today },
    last_week: { from: addDays(start, -7), to: addDays(start, -1) },
    this_month: { from: m0, to: today },
  };
}

/** The report params kept in the address: the outlet, the period and compare; `dflt` is the report's own default period. */
export interface Base {
  outlet: string;
  period: string;
  from: string;
  to: string;
  compare: boolean;
  dflt: Preset;
}

export function useBase(query: URLSearchParams, dflt: Preset = 'today'): Base {
  return { outlet: query.get('outlet') ?? '', period: query.get('period') ?? '', from: query.get('from') ?? '', to: query.get('to') ?? '', compare: query.get('compare') === '1', dflt };
}

/** Op params from the address (empty ones left out so the server's defaults apply). */
export function baseParams(b: Base, extra: Record<string, string | number | boolean | null | undefined> = {}): Record<string, string> {
  const out: Record<string, string> = { week_start: String(weekStart()) };
  if (b.outlet !== '') out['outlet'] = b.outlet;
  if (b.from !== '') {
    out['from'] = b.from;
    out['to'] = b.to !== '' ? b.to : b.from;
  } else out['period'] = b.period !== '' ? b.period : b.dflt;
  if (b.compare) out['compare'] = 'true';
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null && v !== '' && v !== false) out[k] = String(v);
  return out;
}

/**
 * The filter bar: the outlet (two or more), the period (presets or any range
 * on the calendar) and the compare switch. Drill-down chips and the report's
 * own choices go in `children`.
 */
export function FilterBar({ base, period, children }: { base: Base; period: Period | null; children?: ReactNode }): React.JSX.Element {
  const shell = useShell();
  const outlets = shell.outlets;
  const today = period?.today ?? tradingToday();
  const ws = weekStart();
  const ranges = useMemo(() => presetRanges(today, ws), [today, ws]);
  const presets: RangePreset[] = PRESETS.map((k) => ({ label: t('rep.period.' + k), from: ranges[k].from, to: ranges[k].to }));
  const from = period?.from ?? today;
  const to = period?.to ?? today;
  const pick = (a: string, b: string): void => {
    const found = PRESETS.find((k) => ranges[k].from === a && ranges[k].to === b);
    if (found !== undefined) setQuery({ period: found, from: undefined, to: undefined });
    else setQuery({ period: undefined, from: a, to: b });
  };
  return (
    <div className="mb-3 flex min-w-0 flex-wrap items-center gap-2">
      {outlets.length > 1 && (
        <Select value={base.outlet !== '' ? base.outlet : shell.outlet} onChange={(e) => setQuery({ outlet: e.target.value === shell.outlet ? undefined : e.target.value })} aria-label={t('rep.f.outlet')} className="w-full sm:w-[180px]">
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      )}
      <DateRange from={from} to={to} onChange={pick} label={t('rep.f.period')} presets={presets} weekStart={ws} className="w-full sm:w-[230px]" />
      <span className="inline-flex h-8 items-center gap-1.5">
        <Toggle checked={base.compare} onChange={(v) => setQuery({ compare: v ? '1' : undefined })} label={t('rep.f.compare')} />
        <span className="text-[12px] font-medium text-[var(--ro-ink-2)]">{t('rep.f.compare')}</span>
        {period?.compare !== null && period?.compare !== undefined && <span className="ro-label whitespace-nowrap">{fmtSpan(period.compare.from, period.compare.to)}</span>}
      </span>
      {children}
    </div>
  );
}

/** One active drill-down filter as a chip that clears it. */
export function FilterChip({ label, onClear }: { label: string; onClear: () => void }): React.JSX.Element {
  return (
    <button type="button" onClick={onClear} aria-label={t('rep.clear_filter', { what: label })} className="ro-focus inline-flex h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ro-line)] bg-[var(--ro-raised)] ps-2.5 pe-1.5 text-[12px] font-medium transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]">
      <span className="truncate">{label}</span>
      <X size={12} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
    </button>
  );
}

/** The CSV of a report with the same params (reports.export). */
export function ExportButton({ report, params, disabled }: { report: string; params: Record<string, string>; disabled?: boolean | undefined }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const run = (): void => {
    setBusy(true);
    void op<{ csv: string; filename: string }>('reports.export', { ...params, report })
      .then((r) => saveText(r.csv, r.filename))
      .catch((err: unknown) => toast.error(errMessage(err)))
      .finally(() => setBusy(false));
  };
  return (
    <Button icon={Download} onClick={run} busy={busy} disabled={disabled}>
      {t('rep.export')}
    </Button>
  );
}

/** A panel around a report's table (its sticky header wears the panel's surface). */
export function TablePanel({ children, className }: { children: ReactNode; className?: string | undefined }): React.JSX.Element {
  return <div className={cn('ro-panel ro-in min-w-0', className)}>{children}</div>;
}

/** An order type's name ("Dine in"). */
export function modeLabel(m: string): string {
  const k = 'rep.mode.' + m;
  return has(k) ? t(k) : m;
}

/** An exception kind's name ("Void"). */
export function kindLabel(k: string): string {
  const key = 'rep.kind.' + k;
  return has(key) ? t(key) : k;
}

/** Order type colours: dine in blue, takeaway teal (BUILD_SPEC 11.3), the others ink and greys. */
export function modeColor(m: string): string {
  return m === 'dine_in' ? 'var(--ro-rh)' : m === 'takeaway' ? 'var(--ro-lh)' : m === 'delivery' ? 'var(--ro-ink)' : m === 'counter' ? 'var(--ro-muted)' : 'var(--ro-line-2)';
}

/** A span of trading days in words ("19 Nov", "1 Oct to 19 Oct"). */
export function fmtSpan(from: string, to: string): string {
  return from === to ? fmtDay(from) : t('rep.range', { from: fmtDay(from), to: fmtDay(to) });
}

/** "Against <span>" for a compare period. */
export function vsLabel(p: Period | null): string {
  return p?.compare !== null && p?.compare !== undefined ? t('rep.vs', { range: fmtSpan(p.compare.from, p.compare.to) }) : '';
}

