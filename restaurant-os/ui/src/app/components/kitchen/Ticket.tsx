/**
 * One kitchen ticket as blocks the column flow can split: the head (order
 * number, table or name, age; order type, server, course, rush), the
 * check's note, course dividers when the ticket mixes courses, the items
 * (quantity, name, seat, modifiers indented, note, the guest's allergy in
 * red, the dish's allergens in grey when the outlet shows them, paced or
 * done or VOID) and the foot (Bump). A continued part repeats the number
 * and the age.
 */
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { CheckCheck, CircleCheck, Hourglass, MessageSquareText, RotateCcw, StickyNote, Zap } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';
import { ms } from '../../lib/format.ts';
import { AgeChip, AllergyChip, DishAllergens, ageOf, minutesSince, modeLook } from './look.tsx';
import type { Age } from './look.tsx';
import type { KItem, KTicket, Thresholds } from './types.ts';

export type Block = { k: 'head' } | { k: 'note' } | { k: 'course'; code: string } | { k: 'item'; item: KItem } | { k: 'foot' };

/** The blocks of a ticket, in order (items grouped by course in serving order). */
export function ticketBlocks(tk: KTicket, courses: Record<string, { name: string; sort: number }>, foot: boolean): Block[] {
  const out: Block[] = [{ k: 'head' }];
  if (tk.note !== '') out.push({ k: 'note' });
  const order = (c: string): number => courses[c]?.sort ?? 999;
  const items = [...tk.items].sort((a, b) => order(a.course) - order(b.course));
  const mixed = new Set(items.map((i) => i.course)).size > 1;
  let last: string | null = null;
  for (const it of items) {
    if (mixed && it.course !== last) out.push({ k: 'course', code: it.course });
    last = it.course;
    out.push({ k: 'item', item: it });
  }
  if (foot) out.push({ k: 'foot' });
  return out;
}

export interface TicketLook {
  now: number;
  th: Thresholds;
  courses: Record<string, { name: string; sort: number }>;
  allergens: Record<string, string>;
  /** The outlet shows each dish's own allergens (small, grey). */
  dishAllergens: boolean;
  /** The item states shown before the server answers (a tap). */
  states: Record<string, KItem['state']>;
}

export function itemState(it: KItem, look: TicketLook): KItem['state'] {
  return look.states[it.id] ?? it.state;
}

/** A tap selects; a second tap within 350 ms bumps (touch screens do not all send double clicks). */
export function useDoubleTap(onSelect: (() => void) | undefined, onBump: (() => void) | undefined): () => void {
  const last = useRef(0);
  return () => {
    const now = Date.now();
    if (now - last.current < 350) {
      last.current = 0;
      onBump?.();
      return;
    }
    last.current = now;
    onSelect?.();
  };
}

/** The card around a ticket's blocks: the order type's border, the selection ring. */
export function TicketShell({ tk, cont, selected, children, now, th, onSelect, onBump }: { tk: KTicket; cont: boolean; selected: boolean; children: ReactNode; now: number; th: Thresholds; onSelect?: (() => void) | undefined; onBump?: (() => void) | undefined }): React.JSX.Element {
  const look = modeLook(tk.mode);
  const min = minutesSince(tk.fired_at, now);
  const tap = useDoubleTap(onSelect, onBump);
  return (
    <article
      className={cn('overflow-hidden rounded-[6px] border-[3px] bg-[var(--ro-raised)] transition-shadow duration-150', selected && 'shadow-[0_0_0_3px_var(--ro-page),0_0_0_6px_var(--ro-ink)]', tk.check_status === 'void' && 'opacity-80')}
      style={{ borderColor: look.color, borderStyle: tk.mode === 'delivery' ? 'dashed' : 'solid' }}
      aria-label={t('kitchen.ticket_label', { n: tk.number })}
    >
      {cont && (
        <div className="@container flex cursor-pointer touch-manipulation select-none flex-wrap items-center gap-x-2 gap-y-0.5 bg-[var(--ro-sunk)] px-2.5 py-1.5" onClick={tap}>
          <span className="ro-mono ro-num text-[18px] font-semibold">
            <span className="text-[13px] text-[var(--ro-muted)]">#</span>
            {tk.number}
          </span>
          <span className="ro-label min-w-0 flex-1 truncate">{t('kitchen.continued')}</span>
          <span className="shrink-0 whitespace-nowrap">
            <NarrowAge minutes={min} age={ageOf(min, th)} />
          </span>
        </div>
      )}
      {children}
    </article>
  );
}

const HEAD_BG = { fresh: 'bg-[var(--ro-sunk)]', amber: 'bg-[var(--ro-warn-soft)]', red: 'bg-[var(--ro-bad-soft)]' } as const;

/** The ticket's age: the small chip on the narrowest tickets (under 130 px of head, ten columns on a tablet), else the usual one. */
function NarrowAge({ minutes, age }: { minutes: number; age: Age }): React.JSX.Element {
  return (
    <>
      <span className="@max-[130px]:hidden">
        <AgeChip minutes={minutes} age={age} />
      </span>
      <span className="hidden @max-[130px]:inline">
        <AgeChip minutes={minutes} age={age} size="sm" />
      </span>
    </>
  );
}

export function TicketHead({ tk, look, keyNo, station, onSelect, onBump }: { tk: KTicket; look: TicketLook; keyNo?: number | undefined; station?: boolean | undefined; onSelect?: (() => void) | undefined; onBump?: (() => void) | undefined }): React.JSX.Element {
  const ml = modeLook(tk.mode);
  const Icon = ml.icon;
  const min = minutesSince(tk.fired_at, look.now);
  const age = ageOf(min, look.th);
  const label = tk.table_label !== '' ? tk.table_label : tk.name;
  const course = tk.course !== '' ? (look.courses[tk.course]?.name ?? tk.course) : '';
  const tap = useDoubleTap(onSelect, onBump);
  return (
    <div className={cn('@container cursor-pointer touch-manipulation select-none px-2.5 pb-2 pt-1.5', HEAD_BG[age])} onClick={tap}>
      {/* The number and the age first (the age wraps under the number on the narrowest tickets); the table or
          name beside them when the ticket is wide, else on its own full line below, wrapping by words (a word
          breaks only when it is wider than the ticket), at most two lines with the whole of it on hover. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="order-1 flex shrink-0 items-center gap-2">
          {keyNo !== undefined && <span title={t('kitchen.key_hint', { n: keyNo })} className="ro-mono flex size-5 shrink-0 items-center justify-center rounded-[3px] border border-[var(--ro-line-2)] text-[11px] font-semibold text-[var(--ro-ink-2)]">{keyNo % 10}</span>}
          <span className="ro-mono ro-num shrink-0 text-[22px] font-semibold leading-7 @max-[130px]:text-[18px]">
            <span className="text-[15px] text-[var(--ro-muted)]">#</span>
            {tk.number}
          </span>
        </span>
        <span className="order-2 ms-auto shrink-0 whitespace-nowrap @min-[280px]:order-3">
          <NarrowAge minutes={min} age={age} />
        </span>
        {label !== '' && (
          <span title={label} className="order-3 line-clamp-2 min-w-0 basis-full break-words text-[19px] font-semibold leading-6 @max-[150px]:text-[16px] @max-[150px]:leading-5 @min-[280px]:order-2 @min-[280px]:flex-1 @min-[280px]:basis-0">
            {label}
          </span>
        )}
      </div>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--ro-ink-2)]">
        <span title={ml.label} className="inline-flex min-w-0 items-center gap-1 font-semibold" style={{ color: ml.color }}>
          <Icon size={14} strokeWidth={2.2} aria-hidden className="shrink-0" />
          <span className="truncate">{ml.label}</span>
        </span>
        {tk.staff_name !== '' && (
          <span title={tk.staff_name} className="min-w-0 truncate">
            {tk.staff_name}
          </span>
        )}
        {course !== '' && (
          <span title={course} className="ro-label min-w-0 truncate !text-[var(--ro-ink-2)]">
            {course}
          </span>
        )}
        {station === true && tk.station_name !== '' && (
          <span title={tk.station_name} className="ro-label min-w-0 truncate !text-[var(--ro-ink-2)]">
            {tk.station_name}
          </span>
        )}
        {tk.rush && (
          <span className="inline-flex h-6 items-center gap-1 rounded-[3px] bg-[var(--ro-ink)] px-1.5 text-[12px] font-bold uppercase tracking-[0.06em] text-[var(--ro-on-ink)]">
            <Zap size={12} strokeWidth={2.4} aria-hidden />
            {t('kitchen.rush')}
          </span>
        )}
        {tk.recalled_at !== '' && (
          <span className="inline-flex items-center gap-1 text-[12px] font-semibold uppercase tracking-[0.06em]">
            <RotateCcw size={12} strokeWidth={2.2} aria-hidden />
            {t('kitchen.recalled')}
          </span>
        )}
        {tk.check_status === 'void' && <span className="rounded-[3px] bg-[var(--ro-bad)] px-1.5 text-[12px] font-bold uppercase text-[var(--ro-page)]">{t('kitchen.void')}</span>}
      </div>
    </div>
  );
}

export function TicketNote({ text }: { text: string }): React.JSX.Element {
  return (
    <div className="flex items-start gap-1.5 border-t border-[var(--ro-hair)] px-2.5 py-1.5 text-[14px] font-medium italic">
      <StickyNote size={14} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden />
      <span className="ro-wrap min-w-0">{text}</span>
    </div>
  );
}

export function CourseRow({ name }: { name: string }): React.JSX.Element {
  return <div className="ro-label border-t border-[var(--ro-hair)] px-2.5 pb-0.5 pt-1.5 !text-[var(--ro-ink-2)]">{name}</div>;
}

/** "in 6 min" until a paced item starts ('' once it has). */
function pacedWords(it: KItem, now: number): string {
  const at = ms(it.paced_until);
  if (at === 0 || at <= now) return '';
  return t('kitchen.starts_in', { n: Math.max(1, Math.ceil((at - now) / 60000)) });
}

export function ItemRow({ it, look, onTap }: { it: KItem; look: TicketLook; onTap?: (() => void) | undefined }): React.JSX.Element {
  const state = itemState(it, look);
  const done = state === 'done';
  const gone = state === 'void';
  const paced = !done && !gone ? pacedWords(it, look.now) : '';
  const body = (
    <>
      <span className={cn('ro-mono ro-num w-7 shrink-0 text-end text-[19px] font-bold leading-6 @max-[130px]:w-5 @max-[130px]:text-[16px]', (done || gone) && 'text-[var(--ro-muted)]')}>{it.qty}</span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-start gap-1.5">
          <span className={cn('min-w-0 flex-1 break-words text-[18px] font-semibold leading-6 @max-[130px]:text-[15px] @max-[130px]:leading-5', paced !== '' && 'font-medium italic text-[var(--ro-muted)]', (done || gone) && 'text-[var(--ro-muted)] line-through decoration-2')}>{it.name}</span>
          {it.seat > 0 && <span className="ro-mono mt-0.5 shrink-0 rounded-[3px] border border-[var(--ro-line-2)] px-1 text-[12px] font-semibold leading-[18px]">{t('kitchen.seat', { n: it.seat })}</span>}
          {done && <CircleCheck size={20} strokeWidth={2.4} className="mt-0.5 shrink-0 text-[var(--ro-good)]" aria-label={t('kitchen.done')} />}
          {gone && <span className="mt-0.5 shrink-0 rounded-[3px] bg-[var(--ro-bad)] px-1.5 text-[13px] font-bold leading-5 tracking-[0.06em] text-[var(--ro-page)]">{t('kitchen.void')}</span>}
        </span>
        {it.mods.length > 0 && (
          <span className={cn('mt-0.5 block ps-1 text-[15px] font-medium leading-5 text-[var(--ro-ink-2)]', paced !== '' && 'italic text-[var(--ro-muted)]', (done || gone) && 'text-[var(--ro-muted)] line-through')}>
            {it.mods.map((m, i) => (
              <span key={i} className="ro-wrap block">
                {m.qty > 1 ? `${m.qty} x ` : ''}
                {m.label}
              </span>
            ))}
          </span>
        )}
        {it.note !== '' && (
          <span className={cn('mt-0.5 flex items-start gap-1 text-[14px] font-medium italic', (done || gone) && 'text-[var(--ro-muted)] line-through')}>
            <MessageSquareText size={14} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden />
            <span className="ro-wrap min-w-0">{it.note}</span>
          </span>
        )}
        {!gone && <AllergyChip allergy={it.allergy} names={look.allergens} className="mt-1" />}
        {!gone && look.dishAllergens && <DishAllergens codes={it.allergens} names={look.allergens} className="mt-0.5" />}
        {paced !== '' && (
          <span className="mt-0.5 flex items-center gap-1 text-[13px] italic text-[var(--ro-muted)]">
            <Hourglass size={13} strokeWidth={2} aria-hidden />
            {paced}
          </span>
        )}
      </span>
    </>
  );
  const cls = '@container flex w-full min-w-0 items-start gap-2 border-t border-[var(--ro-hair)] px-2 py-1.5 text-start';
  if (onTap === undefined || gone) return <div className={cls}>{body}</div>;
  return (
    <button type="button" className={cn(cls, 'ro-focus transition-colors hover:bg-[var(--ro-hover)] active:bg-[var(--ro-active)]')} onClick={onTap} aria-pressed={done}>
      {body}
    </button>
  );
}

export function BumpFoot({ primary, onBump, label, icon, bare }: { primary: boolean; onBump: () => void; label?: string | undefined; icon?: typeof CheckCheck | undefined; bare?: boolean | undefined }): React.JSX.Element {
  const Icon = icon ?? CheckCheck;
  const button = (
    <button
      type="button"
      onClick={onBump}
      className={cn(
        'ro-focus flex h-12 w-full min-w-0 flex-1 items-center justify-center gap-2 rounded-[var(--ro-radius-sm)] text-[16px] font-semibold transition-[background-color,filter] active:translate-y-[0.5px]',
        primary ? 'bg-[var(--ro-ink)] text-[var(--ro-on-ink)] hover:brightness-[1.3] dark:hover:brightness-[0.86]' : 'border border-[var(--ro-line-2)] bg-[var(--ro-raised)] text-[var(--ro-ink)] hover:bg-[var(--ro-hover)]',
      )}
    >
      <Icon size={18} strokeWidth={2.2} aria-hidden />
      {label ?? t('kitchen.bump')}
    </button>
  );
  if (bare === true) return button;
  return <div className="border-t border-[var(--ro-hair)] p-2">{button}</div>;
}
