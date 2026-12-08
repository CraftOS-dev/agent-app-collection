/**
 * The kitchen's visual language (BUILD_SPEC 11.3): order type as the card's
 * border colour plus an icon and a word (eat in blue, take away teal); age
 * neutral, then amber, then red, always with an icon and the minutes; paced
 * items grey italic; allergies a solid red chip with the names; void struck
 * through with the word VOID.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlarmClock, Armchair, Bike, Clock3, Globe, QrCode, ShieldAlert, ShoppingBag, Store, Timer, Wine } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { ms, seconds } from '../../lib/format.ts';
import type { Mode, Thresholds } from './types.ts';

export interface ModeLook {
  icon: LucideIcon;
  /** The border colour: eat in (blue) or taken away (teal). */
  color: string;
  label: string;
}

const EAT_IN = 'var(--ro-rh)';
const AWAY = 'var(--ro-lh)';

export function modeLook(mode: Mode | string): ModeLook {
  switch (mode) {
    case 'dine_in':
      return { icon: Armchair, color: EAT_IN, label: t('kitchen.mode.dine_in') };
    case 'qr':
      return { icon: QrCode, color: EAT_IN, label: t('kitchen.mode.qr') };
    case 'tab':
      return { icon: Wine, color: EAT_IN, label: t('kitchen.mode.tab') };
    case 'counter':
      return { icon: Store, color: EAT_IN, label: t('kitchen.mode.counter') };
    case 'takeaway':
      return { icon: ShoppingBag, color: AWAY, label: t('kitchen.mode.takeaway') };
    case 'online':
      return { icon: Globe, color: AWAY, label: t('kitchen.mode.online') };
    case 'delivery':
      return { icon: Bike, color: AWAY, label: t('kitchen.mode.delivery') };
    default:
      return { icon: Store, color: 'var(--ro-line-2)', label: String(mode) };
  }
}

export type Age = 'fresh' | 'amber' | 'red';

/** Whole minutes since `since` at `now`. */
export function minutesSince(since: string, now: number): number {
  const s = ms(since);
  return s === 0 ? 0 : Math.max(0, Math.floor((now - s) / 60000));
}

export function ageOf(minutes: number, th: Thresholds): Age {
  if (minutes >= th.red_min) return 'red';
  if (minutes >= th.amber_min) return 'amber';
  return 'fresh';
}

/** The age readout: an icon and the minutes, and the word Late once red. */
export function AgeChip({ minutes, age, size = 'md' }: { minutes: number; age: Age; size?: 'sm' | 'md' | 'lg' | undefined }): React.JSX.Element {
  const Icon = age === 'red' ? AlarmClock : age === 'amber' ? Timer : Clock3;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-[4px] px-1.5 font-semibold',
        size === 'lg' ? 'h-8 text-[17px]' : size === 'sm' ? 'h-6 px-1 text-[12px]' : 'h-7 text-[15px]',
        age === 'red' && 'bg-[var(--ro-bad)] text-[var(--ro-page)]',
        age === 'amber' && 'bg-[var(--ro-warn)] text-[var(--ro-page)]',
        age === 'fresh' && 'text-[var(--ro-ink-2)]',
      )}
      title={age === 'red' ? t('kitchen.age.late') : age === 'amber' ? t('kitchen.age.getting_late') : undefined}
    >
      <Icon size={size === 'lg' ? 17 : size === 'sm' ? 13 : 15} strokeWidth={2.2} aria-hidden />
      <span className="ro-mono ro-num">{t('kitchen.min', { n: minutes })}</span>
      {age === 'red' && size !== 'sm' && <span className="ms-0.5 text-[12px] uppercase tracking-[0.06em]">{t('kitchen.age.late')}</span>}
    </span>
  );
}

/** The words of a guest allergy: the allergen names, then the note ("Peanuts, no sesame oil"). */
export function allergyWords(a: { codes: string[]; note: string } | null | undefined, names: Record<string, string>): string {
  if (a === null || a === undefined) return '';
  return a.codes
    .map((c) => allergenName(c, names[c]))
    .concat(a.note !== '' ? [a.note] : [])
    .join(', ');
}

/**
 * A guest's allergy (marked at the register): a solid red chip with the
 * icon and the words, never colour alone. Red means a guest is at risk, so
 * it is never used for a dish's own allergens.
 */
export function AllergyChip({ allergy, names, className }: { allergy: { codes: string[]; note: string } | null | undefined; names: Record<string, string>; className?: string | undefined }): React.JSX.Element | null {
  const words = allergyWords(allergy, names);
  if (words === '') return null;
  return (
    <span className={cn('inline-flex max-w-full items-start gap-1 rounded-[4px] bg-[var(--ro-bad)] px-1.5 py-0.5 text-[13px] font-semibold leading-[18px] text-[var(--ro-page)]', className)}>
      <ShieldAlert size={14} strokeWidth={2.3} className="mt-0.5 shrink-0" aria-hidden />
      <span className="ro-wrap min-w-0">{t('kitchen.allergy', { list: words })}</span>
    </span>
  );
}

/** A dish's own allergens (outlet setting "Show dish allergens"): small grey words, no alarm. */
export function DishAllergens({ codes, names, className }: { codes: string[]; names: Record<string, string>; className?: string | undefined }): React.JSX.Element | null {
  if (codes.length === 0) return null;
  return <span className={cn('ro-wrap block text-[12px] leading-4 text-[var(--ro-muted)]', className)}>{t('kitchen.contains', { list: codes.map((c) => allergenName(c, names[c])).join(', ') })}</span>;
}

/** A clock that moves every `every` ms (15 s by default: ages read in whole minutes). */
export function useClock(every = 15000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(id);
  }, [every]);
  return now;
}

/** A short two-note chime for new tickets (Web Audio; silent until the screen was touched once). */
let audio: AudioContext | null = null;
export function chime(): void {
  try {
    if (audio === null) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx === undefined) return;
      audio = new Ctx();
    }
    if (audio.state === 'suspended') void audio.resume();
    const at = audio.currentTime;
    for (const [i, f] of [880, 1320].entries()) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, at + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.25, at + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + i * 0.16 + 0.15);
      o.connect(g).connect(audio.destination);
      o.start(at + i * 0.16);
      o.stop(at + i * 0.16 + 0.16);
    }
  } catch {
    /* no sound on this device */
  }
}

/** Calls `fn` with the ids that appear after the first load (new tickets). */
export function useArrivals(ids: string[] | null, fn: (fresh: string[]) => void): void {
  const seen = useRef<Set<string> | null>(null);
  const ref = useRef(fn);
  ref.current = fn;
  const key = ids === null ? null : ids.join(',');
  useEffect(() => {
    if (key === null) return;
    const list = key === '' ? [] : key.split(',');
    if (seen.current === null) {
      seen.current = new Set(list);
      return;
    }
    const fresh = list.filter((id) => !seen.current!.has(id));
    for (const id of list) seen.current.add(id);
    if (fresh.length > 0) ref.current(fresh);
  }, [key]);
}

/** "2:05" (minutes and seconds) from seconds. */
export function secsText(secs: number): string {
  return seconds(secs);
}

/** Columns that fit a width when the screen does not say (about 260 px each, 1 to 10). */
export function autoColumns(width: number): number {
  return Math.max(1, Math.min(10, Math.floor(width / 270)));
}

/** A box's inner width, kept up to date (for the columns that fit it); the ref may attach after the first render. */
export function useWidth(): [(el: HTMLDivElement | null) => void, number] {
  const [w, setW] = useState(1024);
  const ro = useRef<ResizeObserver | null>(null);
  const setRef = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (el === null) return;
    const read = (): void => setW(el.clientWidth);
    read();
    ro.current = new ResizeObserver(read);
    ro.current.observe(el);
  }, []);
  useEffect(() => () => ro.current?.disconnect(), []);
  return [setRef, w];
}
