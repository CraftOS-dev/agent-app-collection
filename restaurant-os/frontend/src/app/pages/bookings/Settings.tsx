/**
 * Booking settings of the outlet (owners and managers), saved as you change
 * them:
 *   01 SHIFTS        Lunch and Dinner to start; each shift's days, first and
 *                    last seating, slot, pacing and turn times (the measured
 *                    turn beside each), more under "More options"
 *   02 POLICIES      late and no-show minutes, reminders, channels, the
 *                    online cancel window; deposit and slow-shift threshold
 *                    under "More options"
 *   03 PUBLIC PAGES  the booking page and the remote waitlist, their links
 *   04 BLOCKS        closed hours or tables held on a day
 */
import { useEffect, useState } from 'react';
import { ArrowUp, Ban, CalendarClock, Copy, ExternalLink, Plus, Sparkles, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import type { Band, Block, BookingSettings as BS, DayData, Policies, PublicSettings, Shift, ShiftList } from '../../components/bookings/types.ts';
import { BANDS } from '../../components/bookings/types.ts';
import { span, weekdayShort } from '../../components/bookings/util.tsx';
import { Button, Checkbox, DayPicker, Dialog, Disclosure, Empty, Field, IconButton, Input, LoadError, Loading, MoneyInput, Panel, Row, Segmented, Textarea, Toggle, confirmAsk, toast } from '../../components/ui.tsx';
import { copyText, errMessage, op } from '../../lib/api.ts';
import { fmtDay, today } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';

const SETTINGS_READS = ['booking_settings', 'booking_shifts', 'booking_blocks', 'outlets', 'settings'];

/* ------------------------------------------------------------- numbers */

/** A whole number saved when it changes and is valid (min to max). */
function NumberBox({ value, min, max, onSave, label, unit, className }: { value: number; min: number; max: number; onSave: (n: number) => void; label: string; unit?: string | undefined; className?: string | undefined }): React.JSX.Element {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const n = Number(text);
  const bad = text.trim() === '' || !Number.isInteger(n) || n < min || n > max;
  return (
    // One width for every box, the unit inside it: the boxes end on the same line as the switches beside them.
    <span className={cn('relative inline-flex w-[112px] shrink-0', className)}>
      <Input
        value={text}
        inputMode="numeric"
        aria-label={unit !== undefined ? label + ' (' + unit + ')' : label}
        aria-invalid={bad}
        className={cn('ro-mono ro-num w-full text-end', unit !== undefined && 'pe-[50px]', bad && 'border-[var(--ro-bad)]')}
        onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={() => {
          if (!bad && n !== value) onSave(n);
          if (bad) setText(String(value));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      {unit !== undefined && <span aria-hidden className="ro-mono pointer-events-none absolute end-2.5 top-[calc(50%+1px)] w-8 -translate-y-1/2 text-start text-[12px] leading-none text-[var(--ro-muted)]">{unit}</span>}
    </span>
  );
}

/** A money amount saved when the field is left. */
function DepositAmount({ value, currency, onSave }: { value: number; currency: string; onSave: (v: number) => void }): React.JSX.Element {
  const [v, setV] = useState<number | null>(value);
  useEffect(() => setV(value), [value]);
  return (
    <span className="block" onBlur={() => (v !== null && v > 0 && v !== value ? onSave(v) : undefined)}>
      <MoneyInput value={v} onChange={setV} currency={currency} label={t('bk.set.deposit_amount')} invalid={v === null || v <= 0} />
    </span>
  );
}

/* --------------------------------------------------------------- shifts */

function ShiftDialog({ open, onClose, outlet, shift, measured }: { open: boolean; onClose: () => void; outlet: string; shift: Shift | null; measured: ShiftList['measured'] | null }): React.JSX.Element | null {
  const [name, setName] = useState('');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [from, setFrom] = useState('17:30');
  const [to, setTo] = useState('21:30');
  const [slot, setSlot] = useState<'15' | '30' | '60'>('15');
  const [pace, setPace] = useState('10');
  const [turn, setTurn] = useState<Record<Band, string>>({ '1-2': '75', '3-4': '90', '5-6': '120', '7+': '150' });
  const [maxParty, setMaxParty] = useState('8');
  const [online, setOnline] = useState(true);
  const [perSlot, setPerSlot] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setBusy(false);
    if (shift !== null) {
      setName(shift.name);
      setDays(shift.days);
      setFrom(shift.from);
      setTo(shift.to);
      setSlot(String(shift.slot_min) as '15' | '30' | '60');
      setPace(shift.pacing.default_covers === null ? '' : String(shift.pacing.default_covers));
      setTurn({ '1-2': String(shift.turn['1-2']), '3-4': String(shift.turn['3-4']), '5-6': String(shift.turn['5-6']), '7+': String(shift.turn['7+']) });
      setMaxParty(String(shift.max_party));
      setOnline(shift.online);
      setPerSlot(Object.fromEntries(Object.entries(shift.pacing.per_slot).map(([k, v]) => [k, String(v)])));
    } else {
      setName('');
      setDays([1, 2, 3, 4, 5, 6, 7]);
      setFrom('17:30');
      setTo('21:30');
      setSlot('15');
      setPace('10');
      setTurn({ '1-2': '75', '3-4': '90', '5-6': '120', '7+': '150' });
      setMaxParty('8');
      setOnline(true);
      setPerSlot({});
    }
  }, [open, shift]);
  const slots: string[] = [];
  if (/^\d{2}:\d{2}$/.test(from) && /^\d{2}:\d{2}$/.test(to)) {
    const f = Number(from.slice(0, 2)) * 60 + Number(from.slice(3));
    const t0 = Number(to.slice(0, 2)) * 60 + Number(to.slice(3));
    // A last seating before the first runs past midnight (a late shift, 20:00 to 02:00).
    const tt = t0 < f ? t0 + 1440 : t0;
    for (let m = f; m <= tt && slots.length < 96; m += Number(slot)) slots.push(String(Math.floor((m % 1440) / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
  }
  const save = async (): Promise<void> => {
    if (name.trim() === '') {
      setErr(t('bk.set.name_needed'));
      return;
    }
    setBusy(true);
    setErr(null);
    const per: Record<string, number> = {};
    for (const [k, v] of Object.entries(perSlot)) if (v.trim() !== '' && slots.includes(k)) per[k] = Number(v);
    const p = {
      name: name.trim(),
      days,
      from,
      to,
      slot_min: Number(slot),
      pacing: { default_covers: pace.trim() === '' ? null : Number(pace), per_slot: per },
      turn: Object.fromEntries(BANDS.map((b) => [b, Number(turn[b])])),
      max_party: Number(maxParty) || 0,
      online,
    };
    try {
      if (shift !== null) await op('booking-shifts.update', { shift: shift.id, ...p }, { quiet: true });
      else await op('booking-shifts.add', { outlet, ...p }, { quiet: true });
      changed('booking_shifts');
      onClose();
    } catch (e) {
      setErr(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (shift === null) return;
    if (!(await confirmAsk(t('bk.set.delete_ask', { name: shift.name }), t('ui.delete')))) return;
    try {
      await op('booking-shifts.delete', { shift: shift.id }, { quiet: true });
      changed('booking_shifts');
      onClose();
    } catch (e) {
      setErr(errMessage(e));
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={shift !== null ? shift.name : t('bk.set.add_shift')}
      width={600}
      footer={
        <>
          {shift !== null && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
              {t('ui.delete')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            {shift !== null ? t('ui.save') : t('bk.set.add_shift')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('bk.set.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('bk.set.name')} />
        </Field>
        <Field label={t('bk.set.days_label')}>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7].map((dd) => {
              const on = days.includes(dd);
              return (
                <button key={dd} type="button" aria-pressed={on} onClick={() => setDays(on ? days.filter((x) => x !== dd) : [...days, dd].sort())} className={cn('ro-focus ro-tap-sq h-8 min-w-11 rounded-[var(--ro-radius-sm)] border px-2 text-[12px] font-medium transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                  {weekdayShort(dd)}
                </button>
              );
            })}
          </div>
        </Field>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field label={t('bk.set.first')}>
            <Input type="time" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t('bk.set.first')} step={900} />
          </Field>
          <Field label={t('bk.set.last')}>
            <Input type="time" value={to} onChange={(e) => setTo(e.target.value)} aria-label={t('bk.set.last')} step={900} />
          </Field>
          <Field label={t('bk.set.slot')}>
            <Segmented value={slot} onChange={setSlot} label={t('bk.set.slot')} options={(['15', '30', '60'] as const).map((v) => ({ value: v, label: t('bk.min', { n: v }) }))} />
          </Field>
        </div>
        <Field label={t('bk.set.pacing')} unit={t('bk.set.covers_slot')} help={t('bk.set.pacing_help')}>
          <Input value={pace} onChange={(e) => setPace(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" aria-label={t('bk.set.pacing')} className="ro-mono ro-num w-[96px]" />
        </Field>
        <Field label={t('bk.set.turns')} unit={t('bk.set.minutes')} help={t('bk.set.turns_help')}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {BANDS.map((b) => {
              const m = measured?.[b];
              return (
                <label key={b} className="flex flex-col gap-1">
                  <span className="ro-label">{t('bk.set.party_band', { band: b })}</span>
                  <Input value={turn[b]} onChange={(e) => setTurn({ ...turn, [b]: e.target.value.replace(/[^0-9]/g, '') })} inputMode="numeric" aria-label={t('bk.set.party_band', { band: b })} className="ro-mono ro-num" />
                  {m !== undefined && m.median !== null && m.n >= 3 && (
                    <button type="button" className="ro-link self-start text-[11px]" onClick={() => setTurn({ ...turn, [b]: String(m.median) })}>
                      {t('bk.set.measured', { m: m.median, n: m.n })}
                    </button>
                  )}
                </label>
              );
            })}
          </div>
        </Field>
        <Disclosure>
          <div className="flex flex-col gap-4">
            <Row label={t('bk.set.online')}>
              <Toggle checked={online} onChange={setOnline} label={t('bk.set.online')} />
            </Row>
            <Field label={t('bk.set.max_party')} unit={t('bk.guests')}>
              <Input value={maxParty} onChange={(e) => setMaxParty(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" aria-label={t('bk.set.max_party')} className="ro-mono ro-num w-[96px]" />
            </Field>
            <Field label={t('bk.set.per_slot')} unit={t('bk.set.covers_slot')}>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {slots.map((s) => (
                  <label key={s} className="flex flex-col gap-1">
                    <span className="ro-mono ro-num text-[11px] text-[var(--ro-muted)]">{s}</span>
                    <Input value={perSlot[s] ?? ''} placeholder={pace} onChange={(e) => setPerSlot({ ...perSlot, [s]: e.target.value.replace(/[^0-9]/g, '') })} inputMode="numeric" aria-label={t('bk.set.per_slot_at', { time: s })} className="ro-mono ro-num" />
                  </label>
                ))}
              </div>
            </Field>
          </div>
        </Disclosure>
        {err !== null && (
          <div role="alert" className="ro-wrap text-[12px] text-[var(--ro-bad)]">
            {err}
          </div>
        )}
      </div>
    </Dialog>
  );
}

function ShiftsPanel({ outlet }: { outlet: string }): React.JSX.Element {
  const live = useOp<ShiftList>('booking-shifts.list', { outlet }, SETTINGS_READS, { keep: true });
  const [edit, setEdit] = useState<Shift | null | 'new'>(null);
  const [busy, setBusy] = useState(false);
  const d = live.data;
  const toggle = async (s: Shift, key: 'online' | 'active', v: boolean): Promise<void> => {
    try {
      await op('booking-shifts.update', { shift: s.id, [key]: v });
      changed('booking_shifts');
    } catch {
      live.reload();
    }
  };
  const start = async (): Promise<void> => {
    setBusy(true);
    await op('booking-shifts.defaults', { outlet }).catch(() => null);
    changed('booking_shifts');
    setBusy(false);
  };
  return (
    <Panel
      index="01"
      label={t('bk.set.shifts')}
      flush
      aside={
        d !== null && d.shifts.length > 0 ? (
          <Button size="sm" icon={Plus} onClick={() => setEdit('new')}>
            {t('bk.set.add_shift')}
          </Button>
        ) : undefined
      }
    >
      {d === null ? (
        live.error !== null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : (
          <Loading />
        )
      ) : d.shifts.length === 0 ? (
        <Empty
          icon={CalendarClock}
          title={t('bk.no_shifts')}
          action={
            <>
              <Button onClick={() => setEdit('new')}>{t('bk.set.add_shift')}</Button>
              <Button variant="primary" icon={Sparkles} busy={busy} onClick={() => void start()}>
                {t('bk.start_shifts')}
              </Button>
            </>
          }
        />
      ) : (
        <div className="flex flex-col">
          {d.shifts.map((s) => (
            <div key={s.id} data-shift={s.name} className={cn('flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[var(--ro-hair)] px-3.5 py-2', !s.active && 'opacity-60')}>
              <button type="button" onClick={() => setEdit(s)} className="ro-focus flex min-w-0 flex-1 basis-56 flex-col items-start gap-0.5 rounded-[var(--ro-radius-sm)] text-start hover:underline">
                <span className="text-[14px] font-semibold">{s.name}</span>
                <span className="ro-mono ro-num text-[12px] text-[var(--ro-ink-2)]">
                  {span(s.from, s.to)} · {s.days.length === 7 ? t('bk.set.every_day') : s.days.map(weekdayShort).join(' ')}
                </span>
              </button>
              {/* Pace, turns and the two switches wrap as one group, always against the right edge (where the switches below end). */}
              <div className="ms-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1.5">
                <span className="text-[12px] text-[var(--ro-ink-2)]">{s.pacing.default_covers === null ? t('bk.set.pace_none') : t('bk.set.pace_short', { n: s.pacing.default_covers, m: s.slot_min })}</span>
                <span className="text-[12px] text-[var(--ro-ink-2)]">{t('bk.set.turn_short', { a: s.turn['1-2'], b: s.turn['3-4'], c: s.turn['5-6'] })}</span>
                <span className="flex items-center gap-4">
                  <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-[var(--ro-ink-2)]">
                    <Toggle checked={s.online} onChange={(v) => void toggle(s, 'online', v)} label={t('bk.set.online')} />
                    {t('bk.set.online_short')}
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-[var(--ro-ink-2)]">
                    <Toggle checked={s.active} onChange={(v) => void toggle(s, 'active', v)} label={t('bk.set.active')} />
                    {t('bk.set.active')}
                  </label>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      <ShiftDialog open={edit !== null} onClose={() => setEdit(null)} outlet={outlet} shift={edit === 'new' || edit === null ? null : edit} measured={d?.measured ?? null} />
    </Panel>
  );
}

/* ------------------------------------------------------------- policies */

const REMINDER_HOURS = [48, 24, 6, 2, 1];
const CHANNEL_NAMES: Record<string, string> = { whatsapp: 'WhatsApp', sms: 'SMS', email: 'Email' };

function PoliciesPanel({ s, save }: { s: BS; save: (patch: { policies?: Partial<Policies>; public?: Partial<PublicSettings> }) => void }): React.JSX.Element {
  const p = s.policies;
  const channels = p.channels;
  const all: ('whatsapp' | 'sms' | 'email')[] = [...channels, ...(['whatsapp', 'sms', 'email'] as const).filter((c) => !channels.includes(c))];
  return (
    <Panel index="02" label={t('bk.set.policies')} bodyClass="flex flex-col gap-3.5">
      <Row label={t('bk.set.late_after')}>
        <NumberBox value={p.late_after_min} min={5} max={120} unit={t('bk.set.minutes')} label={t('bk.set.late_after')} onSave={(n) => save({ policies: { late_after_min: n } })} />
      </Row>
      <Row label={t('bk.set.no_show_after')}>
        <NumberBox value={p.no_show_after_min} min={10} max={240} unit={t('bk.set.minutes')} label={t('bk.set.no_show_after')} onSave={(n) => save({ policies: { no_show_after_min: n } })} />
      </Row>
      <Row label={t('bk.set.confirmation')}>
        <Toggle checked={p.confirmation} onChange={(v) => save({ policies: { confirmation: v } })} label={t('bk.set.confirmation')} />
      </Row>
      <Field label={t('bk.set.reminders')}>
        <div className="flex flex-wrap gap-1.5">
          {REMINDER_HOURS.map((h) => {
            const on = p.reminder_hours.includes(h);
            return (
              <button key={h} type="button" aria-pressed={on} disabled={!on && p.reminder_hours.length >= 3} onClick={() => save({ policies: { reminder_hours: on ? p.reminder_hours.filter((x) => x !== h) : [...p.reminder_hours, h] } })} className={cn('ro-focus ro-tap-sq ro-mono ro-num h-8 min-w-12 rounded-[var(--ro-radius-sm)] border px-2.5 text-[12px] font-medium transition-colors disabled:opacity-40', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                {t('bk.set.hours_before', { n: h })}
              </button>
            );
          })}
        </div>
      </Field>
      <Field label={t('bk.set.channels')} help={t('bk.set.channels_help')}>
        <div className="flex flex-col gap-1">
          {all.map((c) => {
            const on = channels.includes(c);
            const i = channels.indexOf(c);
            return (
              <div key={c} className="flex min-h-9 items-center gap-2">
                {/* One column each: the channel, its place in the order, the move-up button (or its room). */}
                <span className="w-32 shrink-0">
                  <Checkbox checked={on} onChange={(v) => (v || channels.length > 1 ? save({ policies: { channels: v ? [...channels, c] : channels.filter((x) => x !== c) } }) : undefined)} label={CHANNEL_NAMES[c] ?? c} />
                </span>
                <span className="ro-mono ro-num w-4 shrink-0 text-end text-[11px] text-[var(--ro-muted)]">{on ? i + 1 : ''}</span>
                {on && i > 0 ? <IconButton icon={ArrowUp} label={t('bk.set.try_first', { name: CHANNEL_NAMES[c] ?? c })} size={28} onClick={() => save({ policies: { channels: [...channels.slice(0, i - 1), c, channels[i - 1] as 'whatsapp' | 'sms' | 'email', ...channels.slice(i + 1)] } })} /> : <span aria-hidden className="size-7 shrink-0" />}
              </div>
            );
          })}
        </div>
      </Field>
      <Row label={t('bk.set.cancel_hours')}>
        <NumberBox value={p.cancel_hours} min={0} max={168} unit={t('bk.set.hours')} label={t('bk.set.cancel_hours')} onSave={(n) => save({ policies: { cancel_hours: n } })} />
      </Row>
      <Disclosure>
        <div className="flex flex-col gap-3.5">
          <Row label={t('bk.set.deposit')}>
            <Toggle checked={p.deposit.on} onChange={(v) => save({ policies: { deposit: { ...p.deposit, on: v, amount_minor: v && p.deposit.amount_minor <= 0 ? 1000 : p.deposit.amount_minor } } })} label={t('bk.set.deposit')} />
          </Row>
          {p.deposit.on && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t('bk.set.deposit_from')} unit={t('bk.guests')}>
                <NumberBox value={p.deposit.min_party} min={1} max={100} label={t('bk.set.deposit_from')} onSave={(n) => save({ policies: { deposit: { ...p.deposit, min_party: n } } })} />
              </Field>
              <Field label={t('bk.set.deposit_amount')}>
                <DepositAmount value={p.deposit.amount_minor} currency={s.currency} onSave={(v) => save({ policies: { deposit: { ...p.deposit, amount_minor: v } } })} />
              </Field>
              <Field label={t('bk.set.deposit_per')}>
                <Segmented value={p.deposit.per} onChange={(v) => save({ policies: { deposit: { ...p.deposit, per: v } } })} label={t('bk.set.deposit_per')} options={[{ value: 'person', label: t('bk.set.per_person') }, { value: 'booking', label: t('bk.set.per_booking') }]} />
              </Field>
            </div>
          )}
          <Row label={t('bk.set.slow_fill')} help={t('bk.set.slow_fill_help')}>
            <NumberBox value={p.slow_fill_pct} min={0} max={100} unit="%" label={t('bk.set.slow_fill')} onSave={(n) => save({ policies: { slow_fill_pct: n } })} />
          </Row>
        </div>
      </Disclosure>
    </Panel>
  );
}

/* --------------------------------------------------------- public pages */

function LinkRow({ link, path }: { link: string; path: string }): React.JSX.Element {
  const here = link !== '' ? link : window.location.origin + window.location.pathname + path;
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <code className="ro-mono ro-wrap min-w-0 flex-1 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-2 py-1.5 text-[12px]">{here}</code>
      <IconButton icon={Copy} label={t('bk.set.copy_link')} onClick={() => void copyText(here).then((ok) => (ok ? toast.success(t('bk.set.copied')) : undefined))} />
      <IconButton icon={ExternalLink} label={t('bk.set.open_link')} onClick={() => window.open(here, '_blank', 'noopener')} />
    </div>
  );
}

function PublicPanel({ s, save }: { s: BS; save: (patch: { policies?: Partial<Policies>; public?: Partial<PublicSettings> }) => void }): React.JSX.Element {
  const pub = s.public;
  const [note, setNote] = useState(pub.note);
  useEffect(() => setNote(pub.note), [pub.note]);
  return (
    <Panel index="03" label={t('bk.set.public')} bodyClass="flex flex-col gap-3.5">
      <Row label={t('bk.set.book_page')}>
        <Toggle checked={pub.on} onChange={(v) => save({ public: { on: v } })} label={t('bk.set.book_page')} />
      </Row>
      {pub.on && s.slug !== '' && <LinkRow link={s.book_link} path={s.book_path} />}
      <Row label={t('bk.set.lead')}>
        <NumberBox value={pub.lead_min} min={0} max={2880} unit={t('bk.set.minutes')} label={t('bk.set.lead')} onSave={(n) => save({ public: { lead_min: n } })} />
      </Row>
      <Row label={t('bk.set.days_ahead')}>
        <NumberBox value={pub.days_ahead} min={1} max={365} unit={t('bk.set.days')} label={t('bk.set.days_ahead')} onSave={(n) => save({ public: { days_ahead: n } })} />
      </Row>
      <Field label={t('bk.set.guest_note')} optional>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => (note !== pub.note ? save({ public: { note } }) : undefined)} aria-label={t('bk.set.guest_note')} minRows={2} />
      </Field>
      <Row label={t('bk.set.remote_wait')}>
        <Toggle checked={pub.waitlist} onChange={(v) => save({ public: { waitlist: v } })} label={t('bk.set.remote_wait')} />
      </Row>
      {pub.waitlist && s.slug !== '' && <LinkRow link={s.wait_link} path={s.wait_path} />}
    </Panel>
  );
}

/* ---------------------------------------------------------------- blocks */

function BlockDialog({ open, onClose, outlet, tables }: { open: boolean; onClose: () => void; outlet: string; tables: DayData['tables'] }): React.JSX.Element | null {
  const [day, setDay] = useState(today());
  const [from, setFrom] = useState('00:00');
  const [to, setTo] = useState('23:59');
  const [pick, setPick] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setDay(today());
    setFrom('00:00');
    setTo('23:59');
    setPick([]);
    setReason('');
    setErr(null);
  }, [open]);
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('booking-shifts.block', { outlet, day, from, to, tables: pick, reason: reason.trim() }, { quiet: true });
      changed('booking_blocks');
      onClose();
    } catch (e) {
      setErr(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('bk.set.block')}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Ban} busy={busy} onClick={() => void save()}>
            {t('bk.set.block')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('bk.day')}>
            <DayPicker value={day} onChange={setDay} label={t('bk.day')} />
          </Field>
          <Field label={t('bk.set.from')}>
            <Input type="time" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t('bk.set.from')} />
          </Field>
          <Field label={t('bk.set.to')}>
            <Input type="time" value={to} onChange={(e) => setTo(e.target.value)} aria-label={t('bk.set.to')} />
          </Field>
        </div>
        <Field label={t('bk.tables')} unit={pick.length === 0 ? t('bk.set.all_tables') : undefined}>
          <div className="flex flex-wrap gap-1.5">
            {tables.map((x) => {
              const on = pick.includes(x.id);
              return (
                <button key={x.id} type="button" aria-pressed={on} onClick={() => setPick(on ? pick.filter((y) => y !== x.id) : [...pick, x.id])} className={cn('ro-focus ro-tap-sq h-8 min-w-11 rounded-[var(--ro-radius-sm)] border px-2 text-[12px] font-semibold transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
                  {x.label}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label={t('bk.set.reason')} optional>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} aria-label={t('bk.set.reason')} />
        </Field>
        {err !== null && (
          <div role="alert" className="ro-wrap text-[12px] text-[var(--ro-bad)]">
            {err}
          </div>
        )}
      </div>
    </Dialog>
  );
}

function BlocksPanel({ outlet }: { outlet: string }): React.JSX.Element {
  const live = useOp<Block[]>('booking-shifts.blocks', { outlet }, SETTINGS_READS, { keep: true });
  const day = useOp<DayData>('bookings.day', { outlet }, ['floor_items', 'areas'], { keep: true, name: 'bookings.day.tables' });
  const [open, setOpen] = useState(false);
  const labels = new Map((day.data?.tables ?? []).map((x) => [x.id, x.label]));
  const remove = async (b: Block): Promise<void> => {
    await op('booking-shifts.unblock', { block: b.id }).catch(() => null);
    changed('booking_blocks');
  };
  return (
    <Panel
      index="04"
      label={t('bk.set.blocks')}
      flush
      aside={
        <Button size="sm" icon={Ban} onClick={() => setOpen(true)}>
          {t('bk.set.block')}
        </Button>
      }
    >
      {live.data === null ? (
        <Loading />
      ) : live.data.length === 0 ? (
        <Empty icon={Ban} title={t('bk.set.no_blocks')} />
      ) : (
        <div className="flex flex-col">
          {live.data.map((b) => (
            <div key={b.id} className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2">
              <span className="w-28 shrink-0 text-[13px] font-medium">{fmtDay(b.day, { weekday: true })}</span>
              <span className="ro-mono ro-num shrink-0 text-[12px] text-[var(--ro-ink-2)]">{span(b.from, b.to)}</span>
              <span className="ro-wrap min-w-0 flex-1 text-[13px]">{b.tables.length > 0 ? b.tables.map((x) => labels.get(x) ?? '').join(', ') : t('bk.set.all_tables')}</span>
              {b.reason !== '' && <span className="ro-wrap min-w-0 text-[12px] text-[var(--ro-muted)]">{b.reason}</span>}
              <IconButton icon={Trash2} label={t('bk.set.unblock')} tone="danger" onClick={() => void remove(b)} />
            </div>
          ))}
        </div>
      )}
      <BlockDialog open={open} onClose={() => setOpen(false)} outlet={outlet} tables={day.data?.tables ?? []} />
    </Panel>
  );
}

/* ----------------------------------------------------------------- page */

export function BookingSettings({ outlet }: { outlet: string }): React.JSX.Element {
  const live = useOp<BS>('booking-settings.get', { outlet }, SETTINGS_READS, { keep: true });
  const [s, setS] = useState<BS | null>(null);
  useEffect(() => {
    if (live.data !== null) setS(live.data);
  }, [live.data]);
  const save = (patch: { policies?: Partial<Policies>; public?: Partial<PublicSettings> }): void => {
    if (s === null) return;
    const before = s;
    setS({ ...s, policies: { ...s.policies, ...(patch.policies ?? {}) }, public: { ...s.public, ...(patch.public ?? {}) } });
    void op<BS>('booking-settings.save', { outlet, ...patch })
      .then((r) => {
        setS(r);
        changed('booking_settings');
      })
      .catch(() => setS(before));
  };
  return (
    <div className="flex flex-col gap-4">
      <ShiftsPanel outlet={outlet} />
      {s === null ? (
        live.error !== null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : (
          <Loading />
        )
      ) : (
        // Each card on its own row: two cards of different heights side by side leave a hole under the shorter one.
        <div className="flex flex-col gap-4">
          <PoliciesPanel s={s} save={save} />
          <PublicPanel s={s} save={save} />
        </div>
      )}
      <BlocksPanel outlet={outlet} />
    </div>
  );
}
