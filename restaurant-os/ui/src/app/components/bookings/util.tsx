/**
 * Small pieces every bookings screen shares: minutes of a day, how a status
 * looks (an icon and a word, colour only with meaning), the waitlist quote
 * timer (amber within 5 minutes of the quote, red past it), seating with the
 * section's server, and the calendar file a guest saves.
 */
import type { LucideIcon } from 'lucide-react';
import { AlarmClock, Armchair, CalendarCheck2, CalendarClock, CalendarX2, CheckCheck, Clock, Footprints, Globe, Phone, Sparkle, Timer, UserX } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { outletLocale, time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import type { Tone } from '../ui.tsx';
import type { BookingSource, BookingStatus, Seated, WaitEntry } from './types.ts';

let night = -1;

/** The night part of the day on screen (bookings.day answers night_until: a late shift's last seating after midnight, or -1). */
export function setServiceNight(m: number | undefined): void {
  night = m !== undefined && Number.isFinite(m) ? m : -1;
}

/**
 * Minutes of a time in its day: in the night part of a shift past midnight it runs on past
 * midnight, so a late shift reads in order ("01:30" is 1530, after "23:30" at 1410).
 */
export function mins(hm: string): number {
  if (!/^\d{1,2}:\d{2}$/.test(hm)) return 0;
  const [h, m] = hm.split(':').map(Number);
  const v = (h ?? 0) * 60 + (m ?? 0);
  return night >= 0 && v <= night ? v + 1440 : v;
}

/** Minutes of its day a block holds: 00:00 to 23:59 is the whole day (and night); an end before the start runs past midnight. */
export function blockSpan(bl: { from: string; to: string }): [number, number] {
  if (bl.from === '00:00' && bl.to === '23:59') return [0, 2880];
  const a = mins(bl.from);
  let e = mins(bl.to);
  while (e <= a) e += 1440;
  return [a, e];
}

export function hhmm(m: number): string {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
}

/** "19:30 to 21:00" in the outlet's clock (never a dash). */
export function span(from: string, to: string): string {
  return t('bk.span', { from: time(from), to: time(to) });
}

/** Minutes a booking holds its tables (its end may pass midnight). */
export function holdOf(b: { time: string; end: string }): [number, number] {
  const s = mins(b.time);
  let e = mins(b.end);
  while (e <= s) e += 1440;
  return [s, e];
}

export const STATUS_ICON: Record<BookingStatus, LucideIcon> = {
  booked: CalendarClock,
  confirmed: CalendarCheck2,
  late: AlarmClock,
  seated: Armchair,
  finished: CheckCheck,
  cancelled: CalendarX2,
  no_show: UserX,
};

export const STATUS_TONE: Record<BookingStatus, Tone> = {
  booked: 'neutral',
  confirmed: 'neutral',
  late: 'warn',
  seated: 'neutral',
  finished: 'faint',
  cancelled: 'faint',
  no_show: 'bad',
};

export function statusWord(s: BookingStatus): string {
  return t(`bk.status.${s}`);
}

export const SOURCE_ICON: Record<BookingSource, LucideIcon> = {
  phone: Phone,
  walk_in: Footprints,
  online: Globe,
  agent: Sparkle,
  google: Globe,
  other: Phone,
};

export function sourceWord(s: BookingSource): string {
  return t(`bk.source.${s}`);
}

/** A status as an icon and a word. */
export function StatusChip({ status, className, size = 'md' }: { status: BookingStatus; className?: string | undefined; size?: 'sm' | 'md' | undefined }): React.JSX.Element {
  const Icon = STATUS_ICON[status];
  const tone = STATUS_TONE[status];
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 font-medium', size === 'sm' ? 'h-5 text-[11px]' : 'h-6 text-[12px]', tone === 'warn' ? 'border-transparent bg-[var(--ro-warn-soft)] text-[var(--ro-warn)]' : tone === 'bad' ? 'border-transparent bg-[var(--ro-bad-soft)] text-[var(--ro-bad)]' : tone === 'faint' ? 'border-[var(--ro-line)] text-[var(--ro-muted)]' : status === 'seated' ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)]', className)}>
      <Icon size={size === 'sm' ? 11 : 12} strokeWidth={2} aria-hidden />
      {statusWord(status)}
    </span>
  );
}

/* ------------------------------------------------------------ quote timer */

export type QuoteState = 'ok' | 'near' | 'over';

/** Minutes waited since the quote and how it stands (amber within 5 minutes of the quote, red past it). */
export function quoteState(w: Pick<WaitEntry, 'quoted_at' | 'quote_min'>, nowMs: number): { waited: number; left: number; state: QuoteState } {
  const at = Date.parse(String(w.quoted_at).replace(' ', 'T'));
  const waited = Number.isNaN(at) ? 0 : Math.max(0, Math.floor((nowMs - at) / 60000));
  const left = w.quote_min - waited;
  return { waited, left, state: left < 0 ? 'over' : left <= 5 ? 'near' : 'ok' };
}

export const QUOTE_ICON: Record<QuoteState, LucideIcon> = { ok: Clock, near: Timer, over: AlarmClock };

/** The quote timer: minutes waited of the quote, with an icon and its colour. */
export function QuoteTimer({ w, now, className }: { w: Pick<WaitEntry, 'quoted_at' | 'quote_min'>; now: number; className?: string | undefined }): React.JSX.Element {
  const q = quoteState(w, now);
  const Icon = QUOTE_ICON[q.state];
  return (
    <span data-quote={q.state} title={q.state === 'over' ? t('bk.wait.over') : q.state === 'near' ? t('bk.wait.near') : t('bk.wait.on_time')} className={cn('ro-mono ro-num inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium', q.state === 'over' ? 'bg-[var(--ro-bad-soft)] text-[var(--ro-bad)]' : q.state === 'near' ? 'bg-[var(--ro-warn-soft)] text-[var(--ro-warn)]' : 'bg-[var(--ro-sunk)] text-[var(--ro-ink-2)]', className)}>
      <Icon size={12} strokeWidth={2} aria-hidden />
      {t('bk.wait.timer', { waited: q.waited, quote: w.quote_min })}
    </span>
  );
}

/* ------------------------------------------------------------------ seating */

export interface SectionRef {
  id: string;
  tables: string[];
  staff: string;
  active: boolean;
}

/**
 * After seating: the table's section server owns the check (as the floor's walk-in does). The
 * booking's guest and allergies are on the check already (bookings.seat puts them there).
 */
export async function handToSection(seated: Seated, sections: SectionRef[] | null | undefined): Promise<void> {
  const sec = (sections ?? []).find((s) => s.active && s.tables.includes(seated.check.table));
  if (sec === undefined || sec.staff === '') return;
  await op('checks.transfer', { check: seated.check.id, to_staff: sec.staff }, { quiet: true }).catch(() => undefined);
}

/* --------------------------------------------------------------- calendar */

function icsTime(iso: string): string {
  const d = new Date(String(iso).replace(' ', 'T'));
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** A calendar file (.ics) for a booking. */
export function calendarFile(b: { token: string; starts_at: string; ends_at: string; party: number }, outlet: { name: string; address: string; city: string }, link: string): Blob {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Restaurant OS//Bookings//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + b.token + '@restaurant-os',
    'DTSTAMP:' + icsTime(new Date().toISOString()),
    'DTSTART:' + icsTime(b.starts_at),
    'DTEND:' + icsTime(b.ends_at),
    'SUMMARY:' + icsText(t('bk.ics.summary', { name: outlet.name, n: b.party })),
    'LOCATION:' + icsText([outlet.address, outlet.city].filter((x) => x !== '').join(', ')),
    'URL:' + link,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar' });
}

/** Weekday names, Monday first (1 to 7). */
export function weekdayShort(d: number): string {
  return new Intl.DateTimeFormat(outletLocale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d)));
}
