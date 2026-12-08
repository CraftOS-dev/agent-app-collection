/**
 * Small shared pieces of the food safety screens: temperatures and limits
 * in words, the states as an icon and a word in their meaning colour, the
 * icons of point and checklist kinds, and the one read of Today.
 */
import type { LucideIcon } from 'lucide-react';
import { AlarmClock, CheckCheck, CircleCheck, CircleDashed, ClipboardList, Clock3, Flame, ListChecks, MoonStar, OctagonAlert, Refrigerator, RotateCcw, Snowflake, SprayCan, Sunrise, Thermometer, ThermometerSnowflake, Truck, TriangleAlert } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { useOutlet } from '../../lib/auth.tsx';
import { fmtDay, number } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import type { Live } from '../../lib/live.ts';
import type { Tone } from '../ui.tsx';
import type { ChecklistKind, LocalParts, Point, PointKind, PointState, RunState, Today, Unit } from './types.ts';

/** The collections a safety screen reloads on. */
export const READS = {
  today: ['checklists', 'checklist_runs', 'temp_points', 'temp_logs', 'certificates', 'labels', 'haccp_plans'],
  temps: ['temp_points', 'temp_logs'],
  runs: ['checklist_runs', 'temp_logs'],
  lists: ['checklists', 'checklist_runs', 'temp_points'],
};

/** "3.5 °C": one decimal only when the reading has one. */
export function fmtTemp(v: number | null | undefined, unit: Unit | string): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const digits = Math.round(v * 10) % 10 === 0 ? 0 : 1;
  return `${number(v, digits)} °${unit.toUpperCase()}`;
}

/** A reading set large: the figure in mono, the unit beside it in the text face (mono would space it out). */
export function TempBig({ v, unit, className, size = 28 }: { v: number | null | undefined; unit: Unit | string; className?: string | undefined; size?: number | undefined }): React.JSX.Element {
  if (v === null || v === undefined || !Number.isFinite(v)) return <span className={cn('ro-mono ro-num font-light leading-none text-[var(--ro-faint)]', className)} style={{ fontSize: size }}>--</span>;
  const digits = Math.round(v * 10) % 10 === 0 ? 0 : 1;
  return (
    <span className={cn('inline-flex items-baseline gap-0.5 leading-none', className)} dir="ltr">
      <span className="ro-mono ro-num font-light" style={{ fontSize: size }}>{number(v, digits)}</span>
      <span className="font-normal" style={{ fontSize: Math.round(size * 0.55) }}>{`°${String(unit).toUpperCase()}`}</span>
    </span>
  );
}

/** A point's safe band in words: "at most 5 °C", "at least 63 °C", "2 to 8 °C". */
export function limitText(p: Pick<Point, 'min' | 'max' | 'unit'>): string {
  if (p.min !== null && p.max !== null) return t('safety.limit.between', { min: fmtTemp(p.min, p.unit), max: fmtTemp(p.max, p.unit) });
  if (p.max !== null) return t('safety.limit.max', { v: fmtTemp(p.max, p.unit) });
  if (p.min !== null) return t('safety.limit.min', { v: fmtTemp(p.min, p.unit) });
  return '';
}

export function inBand(p: { min: number | null; max: number | null }, v: number): boolean {
  if (p.min !== null && v < p.min) return false;
  if (p.max !== null && v > p.max) return false;
  return true;
}

export const POINT_ICON: Record<PointKind, LucideIcon> = {
  fridge: Refrigerator,
  freezer: Snowflake,
  hot_hold: Flame,
  cooling: ThermometerSnowflake,
  delivery: Truck,
  other: Thermometer,
};

export const LIST_ICON: Record<ChecklistKind, LucideIcon> = {
  opening: Sunrise,
  closing: MoonStar,
  cleaning: SprayCan,
  custom: ListChecks,
};

interface StateLook {
  tone: Tone;
  icon: LucideIcon;
  label: string;
}

export function runLook(state: RunState): StateLook {
  switch (state) {
    case 'done':
      return { tone: 'good', icon: CircleCheck, label: t('safety.state.done') };
    case 'late':
      return { tone: 'bad', icon: TriangleAlert, label: t('safety.state.late') };
    case 'missed':
      return { tone: 'bad', icon: OctagonAlert, label: t('safety.state.missed') };
    case 'open':
      return { tone: 'warn', icon: ClipboardList, label: t('safety.state.open') };
    default:
      return { tone: 'neutral', icon: Clock3, label: t('safety.state.todo') };
  }
}

export function pointLook(state: PointState, outNow: boolean): StateLook {
  if (state === 'late') return { tone: 'bad', icon: AlarmClock, label: t('safety.state.overdue') };
  if (state === 'recheck') return { tone: 'warn', icon: RotateCcw, label: t('safety.state.recheck') };
  if (state === 'due') return { tone: 'warn', icon: Clock3, label: t('safety.state.due') };
  if (outNow) return { tone: 'bad', icon: TriangleAlert, label: t('safety.state.out') };
  if (state === 'ok') return { tone: 'good', icon: CheckCheck, label: t('safety.state.ok') };
  return { tone: 'faint', icon: CircleDashed, label: t('safety.state.idle') };
}

const CHIP: Record<Tone, string> = {
  neutral: 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)]',
  faint: 'border-[var(--ro-line)] bg-transparent text-[var(--ro-muted)]',
  agent: 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]',
  rh: 'border-transparent bg-[var(--ro-rh-soft)] text-[var(--ro-rh)]',
  lh: 'border-transparent bg-[var(--ro-lh-soft)] text-[var(--ro-lh)]',
  bad: 'border-transparent bg-[var(--ro-bad-soft)] text-[var(--ro-bad)]',
  warn: 'border-transparent bg-[var(--ro-warn-soft)] text-[var(--ro-warn)]',
  good: 'border-transparent bg-[var(--ro-good-soft)] text-[var(--ro-good)]',
};

/** A state as an icon and a word on its meaning colour. */
export function StateChip({ look, className, big }: { look: StateLook; className?: string | undefined; big?: boolean | undefined }): React.JSX.Element {
  const Icon = look.icon;
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border font-medium', big === true ? 'h-7 px-2.5 text-[13px]' : 'h-[22px] px-2 text-[12px]', CHIP[look.tone], className)}>
      <Icon size={big === true ? 14 : 12} strokeWidth={2} aria-hidden />
      {look.label}
    </span>
  );
}

/** The days left before an expiry as a chip: red when past, amber within the reminder days. */
export function ExpiryChip({ state, days, expires }: { state: 'valid' | 'soon' | 'expired' | 'none'; days: number | null; expires: string }): React.JSX.Element {
  if (state === 'none') return <StateChip look={{ tone: 'faint', icon: CircleDashed, label: t('safety.cert.no_expiry') }} />;
  const label = state === 'expired' ? t('safety.cert.expired_ago', { n: Math.abs(days ?? 0) }) : days === 0 ? t('safety.cert.today') : t('safety.cert.days_left', { n: days ?? 0 });
  return (
    <span title={fmtDay(expires)}>
      <StateChip look={{ tone: state === 'expired' ? 'bad' : state === 'soon' ? 'warn' : 'good', icon: state === 'expired' ? OctagonAlert : state === 'soon' ? AlarmClock : CircleCheck, label }} />
    </span>
  );
}

/** A preset corrective action in words (the screen's copy), else the words kept on the record. */
export function actionText(code: string, text: string): string {
  if (code !== '' && code !== 'other') {
    const key = `safety.act.${code}`;
    const v = t(key);
    if (v !== key) return v;
  }
  return text;
}

/** The weekday, day and time of local parts the server worked out in the outlet's zone. */
export function localWhen(p: LocalParts | null, opts: { weekday?: boolean } = {}): string {
  if (p === null) return '';
  return `${fmtDay(p.day, { weekday: opts.weekday !== false, year: 'auto' })} ${p.time}`;
}

/** The one read of Today (shared by Today, the Home panel and the Inbox section). */
export function useSafetyToday(opts: { minGap?: number; skip?: boolean } = {}): Live<Today> {
  const { id: outlet } = useOutlet();
  return useOp<Today>('safety.today', { outlet }, READS.today, { name: 'safety.today', keep: true, minGap: opts.minGap ?? 2000, skip: opts.skip });
}
