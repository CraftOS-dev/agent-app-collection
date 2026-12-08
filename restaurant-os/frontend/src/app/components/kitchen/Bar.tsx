/**
 * Pieces shared by the station and expo screens: the strip of all-day
 * counts, the all-day sheet, the recall sheet, the page control and the
 * bump-bar keys (1 to 0 pick a ticket, arrows move, Enter bumps, R recalls,
 * Page Up and Page Down turn the page).
 */
import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, CirclePause, History, RotateCcw, UtensilsCrossed } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, Loading, Sheet, SheetHeader } from '../ui.tsx';
import { ago } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { modeLook } from './look.tsx';
import type { AllDayRow, KTicket, RecentExpo, RecentStation } from './types.ts';
import { KITCHEN_READS } from './types.ts';

/** All-day counts as one row of chips: the fired count bold, the held count after a pause icon. */
export function AllDayStrip({ rows, onOpen }: { rows: AllDayRow[]; onOpen: () => void }): React.JSX.Element {
  return (
    <button type="button" onClick={onOpen} className="ro-focus ro-strip flex h-12 min-w-0 flex-1 items-center gap-1.5 overflow-hidden rounded-[var(--ro-radius-sm)] px-1 text-start hover:bg-[var(--ro-hover)]" aria-label={t('kitchen.all_day')}>
      <span className="ro-label shrink-0 px-1">{t('kitchen.all_day')}</span>
      {rows.length === 0 && <span className="text-[14px] text-[var(--ro-muted)]">{t('kitchen.nothing_on_order')}</span>}
      {rows.map((r) => (
        <span key={r.name} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[4px] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2">
          {r.fired > 0 && <span className="ro-mono ro-num text-[17px] font-bold">{r.fired}</span>}
          <span className="max-w-[160px] truncate text-[14px] font-medium">{r.name}</span>
          {r.held > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[13px] text-[var(--ro-muted)]">
              <CirclePause size={13} strokeWidth={2} aria-hidden />
              <span className="ro-num">{t('kitchen.held_n', { n: r.held })}</span>
            </span>
          )}
        </span>
      ))}
    </button>
  );
}

export function AllDaySheet({ open, onClose, rows, title }: { open: boolean; onClose: () => void; rows: AllDayRow[]; title: string }): React.JSX.Element | null {
  return (
    <Sheet open={open} onClose={onClose} label={title} width={440}>
      <SheetHeader title={title} onClose={onClose} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 ? (
          <Empty icon={UtensilsCrossed} title={t('kitchen.nothing_on_order')} />
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr className="ro-label">
                <th className="px-4 py-2 text-start font-medium">{t('kitchen.item')}</th>
                <th className="px-4 py-2 text-end font-medium">{t('kitchen.fired')}</th>
                <th className="px-4 py-2 text-end font-medium">{t('kitchen.held')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="ro-row border-t border-[var(--ro-hair)]">
                  <td className="ro-wrap px-4 py-2 text-[16px] font-medium">{r.name}</td>
                  <td className="ro-mono ro-num px-4 py-2 text-end text-[18px] font-bold">{r.fired}</td>
                  <td className="ro-mono ro-num px-4 py-2 text-end text-[16px] text-[var(--ro-muted)]">{r.held}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Sheet>
  );
}

function itemsLine(tk: KTicket): string {
  return tk.items
    .filter((i) => i.state !== 'void')
    .map((i) => `${i.qty} ${i.name}`)
    .join(', ');
}

/** The last 10 bumped tickets of a station (or ready orders of the expo), each with Recall. */
export function RecallSheet({ open, onClose, outlet, station, expo, onRecall, onCollect }: { open: boolean; onClose: () => void; outlet: string; station: string; expo: boolean; onRecall: (p: { ticket?: string; check?: string }) => void; onCollect?: ((check: string, collected: boolean) => void) | undefined }): React.JSX.Element | null {
  const live = useOp<RecentStation | RecentExpo>('kitchen.recent', expo ? { outlet, view: 'expo' } : { outlet, station }, KITCHEN_READS, { skip: !open, minGap: 1000 });
  const data = live.data;
  return (
    <Sheet open={open} onClose={onClose} label={t('kitchen.recall')} width={480}>
      <SheetHeader title={t('kitchen.recall')} onClose={onClose} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto">
        {data === null ? (
          <Loading />
        ) : data.view === 'station' ? (
          data.tickets.length === 0 ? (
            <Empty icon={History} title={t('kitchen.recall_none')} />
          ) : (
            data.tickets.map((tk) => {
              const ml = modeLook(tk.mode);
              return (
                <div key={tk.id} className="ro-row flex items-center gap-3 border-b border-[var(--ro-hair)] px-4 py-2">
                  <span className="ro-mono ro-num w-12 shrink-0 text-[22px] font-semibold">{tk.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold">
                      <ml.icon size={14} strokeWidth={2.2} style={{ color: ml.color }} aria-hidden />
                      <span className="truncate">{tk.table_label !== '' ? tk.table_label : tk.name !== '' ? tk.name : ml.label}</span>
                      <span className="shrink-0 text-[12px] font-normal text-[var(--ro-muted)]">{ago(tk.done_at)}</span>
                    </span>
                    <span className="ro-wrap block text-[13px] text-[var(--ro-ink-2)]">{itemsLine(tk)}</span>
                  </span>
                  <Button icon={RotateCcw} className="ro-tap" onClick={() => onRecall({ ticket: tk.id })}>
                    {t('kitchen.recall_one')}
                  </Button>
                </div>
              );
            })
          )
        ) : data.orders.length === 0 ? (
          <Empty icon={History} title={t('kitchen.recall_none')} />
        ) : (
          data.orders.map((o) => (
            <div key={o.check} className="ro-row flex flex-wrap items-center gap-3 border-b border-[var(--ro-hair)] px-4 py-2">
              <span className="ro-mono ro-num w-12 shrink-0 text-[22px] font-semibold">{o.number}</span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold">
                  <span className="truncate">{o.table_label !== '' ? o.table_label : o.name !== '' ? o.name : modeLook(o.mode).label}</span>
                  <span className={cn('ro-label shrink-0', o.status === 'collected' ? '' : '!text-[var(--ro-good)]')}>{o.status === 'collected' ? t('kitchen.collected') : t('kitchen.ready_word')}</span>
                </span>
                <span className="ro-wrap block text-[13px] text-[var(--ro-ink-2)]">{o.tickets.map(itemsLine).join(', ')}</span>
              </span>
              {onCollect !== undefined && (
                <Button className="ro-tap" onClick={() => onCollect(o.check, o.status !== 'collected')}>
                  {o.status === 'collected' ? t('kitchen.uncollect') : t('kitchen.collect')}
                </Button>
              )}
              <Button icon={RotateCcw} className="ro-tap" onClick={() => onRecall({ check: o.check })}>
                {t('kitchen.recall_one')}
              </Button>
            </div>
          ))
        )}
      </div>
    </Sheet>
  );
}

/** "+N" and the page arrows when the tickets need more than one screen. */
export function PageControl({ page, pages, more, onPage }: { page: number; pages: number; more: number; onPage: (p: number) => void }): React.JSX.Element | null {
  if (pages <= 1) return null;
  return (
    <div className="absolute bottom-3 end-3 z-10 flex items-center gap-1 rounded-[var(--ro-radius)] border border-[var(--ro-line-2)] bg-[var(--ro-raised)] p-1 shadow-[var(--ro-shadow-lg)]">
      <Button icon={ChevronLeft} className="ro-tap rtl:[&_svg]:-scale-x-100" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label={t('kitchen.page_prev')} />
      <span className="ro-num px-2 text-[15px] font-semibold">{t('kitchen.page_of', { page: page + 1, pages })}</span>
      {more > 0 && <span className="rounded-[3px] bg-[var(--ro-ink)] px-1.5 text-[13px] font-bold text-[var(--ro-on-ink)]">{tn('kitchen.more_tickets', more)}</span>}
      <Button icon={ChevronRight} className="ro-tap rtl:[&_svg]:-scale-x-100" disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label={t('kitchen.page_next')} />
    </div>
  );
}

export interface KeyActions {
  pick: (n: number) => void;
  move: (d: 1 | -1) => void;
  enter: () => void;
  recall: () => void;
  page: (d: 1 | -1) => void;
}

/** Bump bar keys (a bump bar types like a keyboard) while no dialog or field has the focus. */
export function useBumpBar(on: boolean, actions: KeyActions): void {
  const ref = useRef(actions);
  ref.current = actions;
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
      if (document.querySelector('[role="dialog"]') !== null) return;
      const a = ref.current;
      if (/^[0-9]$/.test(e.key)) {
        a.pick(e.key === '0' ? 10 : Number(e.key));
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') a.move(1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') a.move(-1);
      else if (e.key === 'Enter') a.enter();
      else if (e.key === 'r' || e.key === 'R') a.recall();
      else if (e.key === 'PageDown') a.page(1);
      else if (e.key === 'PageUp') a.page(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [on]);
}
