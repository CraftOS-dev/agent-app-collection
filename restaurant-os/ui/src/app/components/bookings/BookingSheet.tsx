/**
 * One booking in a sheet: who, when, where, what to know (allergies in red,
 * the occasion, the note, the deposit, the guest's visits and no-shows), the
 * messages sent, the history, and what to do now. Seating comes first and is
 * one tap when the booking's tables are free.
 */
import { useState } from 'react';
import { Armchair, BadgeCheck, CalendarCheck2, Mail, MoreHorizontal, Pencil, Phone, Receipt, RotateCcw, Sparkle, TriangleAlert, UserX, X } from 'lucide-react';
import { op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { fmtDateTime, fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { useFloor } from '../floor/useFloor.ts';
import { Button, Disclosure, Fact, LoadError, Loading, Menu, MenuItem, MenuSep, Sheet, SheetHeader, confirmAsk } from '../ui.tsx';
import { BookingDialog } from './BookingDialog.tsx';
import { SeatPicker, seatAt, seatable } from './SeatPicker.tsx';
import type { SeatTarget } from './SeatPicker.tsx';
import type { BTable, BookingFull } from './types.ts';
import { BOOKING_READS, WAITING } from './types.ts';
import { SOURCE_ICON, StatusChip, sourceWord, span } from './util.tsx';

export function BookingSheet({ id, onClose, outlet, tables, touch }: { id: string | null; onClose: () => void; outlet: string; tables: BTable[]; touch?: boolean | undefined }): React.JSX.Element | null {
  const who = useWho();
  const edit = can(who, 'bookings', 'edit');
  // Servers seat bookings too (service edit), as walk-ins; the other booking actions stay with bookings edit.
  const seats = edit || can(who, 'service', 'edit');
  const live = useOp<BookingFull>('bookings.get', { booking: id ?? '' }, BOOKING_READS, { skip: id === null || id === '' });
  const floor = useFloor(outlet);
  const allergens = useOp<{ allergens: { code: string; name: string }[] }>('allergens.list', { outlet }, [], { skip: id === null });
  const [editing, setEditing] = useState(false);
  const [seat, setSeat] = useState<SeatTarget | null>(null);
  if (id === null || id === '') return null;
  const b = live.data;
  const run = async (name: 'bookings.confirm' | 'bookings.cancel' | 'bookings.no-show' | 'bookings.restore', fields: Record<string, unknown>): Promise<void> => {
    if (b === null) return;
    await act([patch(b.id, fields)], () => op(name, { booking: b.id }), BOOKING_READS);
  };
  const seatNow = async (): Promise<void> => {
    if (b === null) return;
    const items = floor.data?.items ?? [];
    const free = b.tables.length > 0 && b.tables.every((tb) => {
      const l = items.find((x) => x.id === tb);
      return l !== undefined && seatable(l);
    });
    const target: SeatTarget = { kind: 'booking', id: b.id, name: b.name, party: b.party, tables: b.tables };
    if (free) await seatAt(target, b.tables, floor.data?.sections ?? null);
    else setSeat(target);
  };
  const names = new Map((allergens.data?.allergens ?? []).map((a) => [a.code, allergenName(a.code, a.name)]));
  const SourceIcon = b !== null ? SOURCE_ICON[b.source] : Phone;
  const size = touch === true ? 'lg' : 'md';
  const waiting = b !== null && WAITING.includes(b.status);
  const started = b !== null && Date.parse(b.starts_at.replace(' ', 'T')) <= Date.now();
  return (
    <Sheet open={id !== null} onClose={onClose} width={460} label={b?.name ?? t('bk.booking')}>
      <SheetHeader title={b?.name ?? t('bk.booking')} onClose={onClose} actions={b !== null ? <StatusChip status={b.status} /> : undefined} />
      {b === null ? (
        live.error !== null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
              <Fact label={t('bk.party')} mono>
                {b.party}
              </Fact>
              <Fact label={t('bk.when')}>
                <span className="block">{fmtDay(b.day, { weekday: true })}</span>
                <span className="ro-mono ro-num">{span(b.time, b.end)}</span>
              </Fact>
              <Fact label={t('bk.tables')}>{b.table_labels.length > 0 ? b.table_labels.join(' + ') : <span className="text-[var(--ro-warn)]">{t('bk.unassigned')}</span>}</Fact>
              <Fact label={t('bk.source')}>
                <span className="inline-flex items-center gap-1.5">
                  <SourceIcon size={13} aria-hidden />
                  {b.source === 'agent' ? t('bk.source.agent') : sourceWord(b.source)}
                </span>
              </Fact>
              {b.phone !== '' && (
                <Fact label={t('bk.phone')} mono>
                  <a className="ro-link inline-flex items-center gap-1" href={`tel:${b.phone}`}>
                    <Phone size={12} aria-hidden />
                    {b.phone}
                  </a>
                </Fact>
              )}
              {b.email !== '' && (
                <Fact label={t('bk.email')}>
                  <a className="ro-link inline-flex min-w-0 items-center gap-1 break-all" href={`mailto:${b.email}`}>
                    <Mail size={12} aria-hidden className="shrink-0" />
                    {b.email}
                  </a>
                </Fact>
              )}
              {(b.allergies.codes.length > 0 || b.allergies.note !== '') && (
                <Fact label={t('bk.allergies')} className="col-span-2">
                  <span className="flex flex-wrap gap-1.5">
                    {b.allergies.codes.map((c) => (
                      <span key={c} className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--ro-bad)] px-2 text-[12px] font-semibold text-[var(--ro-page)]">
                        <TriangleAlert size={11} aria-hidden />
                        {names.get(c) ?? c}
                      </span>
                    ))}
                    {b.allergies.note !== '' && <span className="ro-wrap text-[13px] text-[var(--ro-bad)]">{b.allergies.note}</span>}
                  </span>
                </Fact>
              )}
              {b.occasion !== '' && <Fact label={t('bk.occasion')}>{t(`bk.occasion.${b.occasion}`)}</Fact>}
              {b.deposit.status !== 'none' && (
                <Fact label={t('bk.deposit')}>
                  {formatMoney(b.deposit.amount_minor ?? 0, b.deposit.currency ?? 'USD')} · {t(`bk.deposit.${b.deposit.status}`)}
                </Fact>
              )}
              {b.note !== '' && (
                <Fact label={t('bk.note')} className="col-span-2">
                  {b.note}
                </Fact>
              )}
              {b.guest_profile !== null && (
                <Fact label={t('bk.guest')} className="col-span-2">
                  <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                    {b.guest_profile.vip && (
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <BadgeCheck size={13} aria-hidden />
                        {t('bk.vip')}
                      </span>
                    )}
                    <span className="ro-mono ro-num">{t('bk.visits', { n: b.guest_profile.visits })}</span>
                    {b.guest_profile.no_shows > 0 && <span className="ro-mono ro-num text-[var(--ro-bad)]">{t('bk.no_shows', { n: b.guest_profile.no_shows })}</span>}
                  </span>
                </Fact>
              )}
              <Fact label={t('bk.messages')} className="col-span-2">
                <span className="flex flex-wrap gap-1.5">
                  {Object.entries(b.reminders)
                    .filter(([k]) => k === 'confirm' || /^h\d+$/.test(k))
                    .map(([k, r]) => (
                      <span key={k} className="inline-flex h-6 items-center gap-1 rounded-full border border-[var(--ro-line)] px-2 text-[12px]" title={fmtDateTime(r.at)}>
                        {k === 'confirm' ? t('bk.msg.confirm') : t('bk.msg.hours', { n: k.slice(1) })}
                        <span className="text-[var(--ro-muted)]">{r.skipped ? t('bk.msg.skipped') : r.status === 'sent' || r.status === 'queued' ? (r.channel ?? '') : t('bk.msg.not_sent')}</span>
                      </span>
                    ))}
                  {Object.keys(b.reminders).filter((k) => k === 'confirm' || /^h\d+$/.test(k)).length === 0 && <span className="text-[var(--ro-muted)]">{t('bk.msg.none')}</span>}
                </span>
              </Fact>
            </div>
            <Disclosure label={t('bk.history')} className="mt-4">
              <ol className="flex flex-col">
                {b.history.map((h, i) => (
                  <li key={i} className="flex gap-2 border-b border-[var(--ro-hair)] py-1.5 text-[12px] last:border-b-0">
                    <span className="ro-mono ro-num w-[84px] shrink-0 text-[var(--ro-muted)]">{fmtDateTime(h.at)}</span>
                    <span className="ro-wrap min-w-0 flex-1">
                      {h.who === 'Your AI agent' && <Sparkle size={11} aria-hidden className="me-1 inline" />}
                      {h.summary}
                    </span>
                  </li>
                ))}
              </ol>
            </Disclosure>
          </div>
          {seats && (
            <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ro-line)] bg-[var(--ro-panel)] px-4 py-3">
              {waiting && (
                <Menu icon={MoreHorizontal} label={t('ui.more')} align="start">
                  {(close) => (
                    <>
                      <MenuItem
                        icon={Armchair}
                        onClick={() => {
                          close();
                          setSeat({ kind: 'booking', id: b.id, name: b.name, party: b.party, tables: b.tables });
                        }}
                      >
                        {t('bk.seat_other')}
                      </MenuItem>
                      {edit && started && (
                        <MenuItem
                          icon={UserX}
                          onClick={() => {
                            close();
                            void run('bookings.no-show', { status: 'no_show' });
                          }}
                        >
                          {t('bk.no_show')}
                        </MenuItem>
                      )}
                      {edit && <MenuSep />}
                      {edit && (
                      <MenuItem
                        icon={X}
                        danger
                        onClick={() => {
                          close();
                          void confirmAsk(t('bk.cancel_ask', { name: b.name }), t('bk.cancel_booking')).then((ok) => (ok ? run('bookings.cancel', { status: 'cancelled' }) : undefined));
                        }}
                      >
                        {t('bk.cancel_booking')}
                      </MenuItem>
                      )}
                    </>
                  )}
                </Menu>
              )}
              {edit && waiting && (
                <Button size={size} icon={Pencil} onClick={() => setEditing(true)}>
                  {t('ui.edit')}
                </Button>
              )}
              {edit && b.status === 'booked' && (
                <Button size={size} icon={CalendarCheck2} onClick={() => void run('bookings.confirm', { status: 'confirmed' })}>
                  {t('bk.confirm')}
                </Button>
              )}
              {edit && b.status === 'late' && (
                <Button size={size} onClick={() => void run('bookings.confirm', {})}>
                  {t('bk.still_coming')}
                </Button>
              )}
              {waiting && (
                <Button size={size} variant="primary" icon={Armchair} onClick={() => void seatNow()}>
                  {b.table_labels.length > 0 ? t('bk.seat_at', { tables: b.table_labels.join(' + ') }) : t('bk.seat')}
                </Button>
              )}
              {b.status === 'seated' && b.check !== '' && can(who, 'register', 'view') && (
                <Button size={size} variant="primary" icon={Receipt} onClick={() => navigate('/register', { check: b.check })}>
                  {t('bk.open_check')}
                </Button>
              )}
              {edit && (b.status === 'cancelled' || b.status === 'no_show') && (
                <Button size={size} variant="primary" icon={RotateCcw} onClick={() => void run('bookings.restore', { status: 'booked' })}>
                  {t('bk.put_back')}
                </Button>
              )}
            </footer>
          )}
          <BookingDialog open={editing} onClose={() => setEditing(false)} outlet={outlet} day={b.day} tables={tables} edit={b} touch={touch} />
          <SeatPicker open={seat !== null} onClose={() => setSeat(null)} outlet={outlet} target={seat} touch={touch} />
        </>
      )}
    </Sheet>
  );
}

