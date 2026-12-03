/**
 * The waitlist of today: parties in order with their quote timers (amber
 * within 5 minutes of the quote, red past it, each with its icon), a bell
 * once the table-ready text went, and one tap to seat, to text, or to take
 * a party off. Quote accuracy of the day sits in the header.
 */
import { useState } from 'react';
import { Armchair, BellRing, Clock, LogOut, MessageSquareText, MoreHorizontal, Phone, Plus, Users, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { ago } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, patch } from '../../lib/live.ts';
import { Button, Empty, IconButton, Menu, MenuItem, MenuSep } from '../ui.tsx';
import type { WaitEntry } from './types.ts';
import { BOOKING_READS } from './types.ts';
import { QuoteTimer } from './util.tsx';

/** Quote accuracy of seated parties: mean minutes off and the share within 5 minutes. */
export function accuracyOf(list: WaitEntry[]): { n: number; off: number; within: number } | null {
  const done = list.filter((w) => w.status === 'seated');
  if (done.length === 0) return null;
  let off = 0;
  let within = 0;
  for (const w of done) {
    const d = Math.abs(w.actual_min - w.first_quote_min);
    off += d;
    if (d <= 5) within++;
  }
  return { n: done.length, off: Math.round(off / done.length), within: Math.round((within * 100) / done.length) };
}

export function WaitList({ list, now, touch, canEdit, onSeat, onAdd, className }: { list: WaitEntry[]; now: number; touch?: boolean | undefined; canEdit: boolean; onSeat: (w: WaitEntry) => void; onAdd?: (() => void) | undefined; className?: string | undefined }): React.JSX.Element {
  const waiting = list.filter((w) => w.status === 'waiting' || w.status === 'notified');
  const acc = accuracyOf(list);
  const [busy, setBusy] = useState<string | null>(null);
  const notify = async (w: WaitEntry): Promise<void> => {
    setBusy(w.id);
    await act([patch(w.id, { status: 'notified', notified_at: new Date().toISOString() })], () => op('waitlist.notify', { entry: w.id }), BOOKING_READS);
    setBusy(null);
  };
  const remove = async (w: WaitEntry, status: 'left' | 'cancelled'): Promise<void> => {
    await act([patch(w.id, { status })], () => op('waitlist.remove', { entry: w.id, status }), BOOKING_READS);
  };
  const requote = async (w: WaitEntry, add: number): Promise<void> => {
    const at = Date.parse(w.quoted_at.replace(' ', 'T'));
    const waited = Number.isNaN(at) ? 0 : Math.floor((Date.now() - at) / 60000);
    const q = Math.max(0, w.quote_min - waited) + add;
    await act([patch(w.id, { quote_min: q, quoted_at: new Date().toISOString() })], () => op('waitlist.update', { entry: w.id, quote_min: q }), BOOKING_READS);
  };
  const btn = touch === true ? 48 : 32;
  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-[var(--ro-line)] px-3.5">
        <span className="ro-label">{t('bk.tab.waitlist')}</span>
        <span className="ro-num text-[12px] text-[var(--ro-ink-2)]">{tn('bk.tab.waiting_n', waiting.length)}</span>
        {acc !== null && (
          <span className="ro-mono ro-num ms-auto inline-flex items-center gap-1 text-[12px] text-[var(--ro-muted)]" title={t('bk.wait.accuracy_title', { n: acc.n })} data-accuracy="">
            <Clock size={12} aria-hidden />
            {t('bk.wait.accuracy', { off: acc.off, within: acc.within })}
          </span>
        )}
        {onAdd !== undefined && canEdit && (
          <Button size={touch === true ? 'lg' : 'sm'} icon={Plus} className={acc === null ? 'ms-auto' : ''} onClick={onAdd}>
            {t('bk.wait.add')}
          </Button>
        )}
      </div>
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto">
        {waiting.length === 0 ? (
          <Empty icon={Users} title={t('bk.wait.empty')} className="py-8" />
        ) : (
          <ol className="flex flex-col">
            {waiting.map((w, i) => (
              <li key={w.id} data-wait={w.id} className="ro-row flex min-h-14 shrink-0 gap-2.5 border-b border-[var(--ro-hair)] px-3.5 py-2">
                <span className="ro-mono ro-num w-5 shrink-0 pt-0.5 text-center text-[13px] text-[var(--ro-muted)]">{i + 1}</span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="ro-wrap min-w-0 text-[14px] font-semibold">{w.name}</span>
                    <span className="ro-mono ro-num inline-flex shrink-0 items-center gap-0.5 text-[12px] text-[var(--ro-ink-2)]">
                      <Users size={12} aria-hidden />
                      {w.party}
                    </span>
                    {w.source === 'remote' && <MessageSquareText size={12} aria-label={t('bk.wait.remote')} className="shrink-0 text-[var(--ro-muted)]" />}
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <QuoteTimer w={w} now={now} />
                    {w.status === 'notified' && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ro-good)]">
                        <BellRing size={12} aria-hidden />
                        {t('bk.wait.texted', { when: ago(w.notified_at) })}
                      </span>
                    )}
                    {w.note !== '' && <span className="ro-wrap min-w-0 text-[12px] text-[var(--ro-muted)]">{w.note}</span>}
                    {canEdit && (
                      <span className="ms-auto flex shrink-0 items-center gap-1">
                        {w.phone !== '' && <IconButton icon={BellRing} label={w.status === 'notified' ? t('bk.wait.text_again') : t('bk.wait.notify')} size={btn} disabled={busy === w.id} onClick={() => void notify(w)} />}
                        <Menu icon={MoreHorizontal} label={t('ui.more')}>
                          {(close) => (
                            <>
                              <MenuItem icon={Clock} onClick={() => (close(), void requote(w, 5))}>
                                {t('bk.wait.plus', { n: 5 })}
                              </MenuItem>
                              <MenuItem icon={Clock} onClick={() => (close(), void requote(w, 10))}>
                                {t('bk.wait.plus', { n: 10 })}
                              </MenuItem>
                              {w.phone !== '' && (
                                <MenuItem icon={Phone} onClick={() => (close(), window.open(`tel:${w.phone}`))}>
                                  {w.phone}
                                </MenuItem>
                              )}
                              <MenuSep />
                              <MenuItem icon={LogOut} onClick={() => (close(), void remove(w, 'left'))}>
                                {t('bk.wait.left')}
                              </MenuItem>
                              <MenuItem icon={X} danger onClick={() => (close(), void remove(w, 'cancelled'))}>
                                {t('bk.wait.cancelled')}
                              </MenuItem>
                            </>
                          )}
                        </Menu>
                        <Button size={touch === true ? 'lg' : 'sm'} variant="default" icon={Armchair} onClick={() => onSeat(w)}>
                          {t('bk.seat')}
                        </Button>
                      </span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
