/**
 * New booking (and Edit): party, day, a time from the free times of that day
 * for that party (amber over pacing, grey when no table is free: people may
 * still book it, unassigned), the guest found by name or phone or typed in,
 * a note. Occasion, allergies and a chosen table sit under "More options".
 */
import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Minus, Plus, Save, Search, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { errCode, op } from '../../lib/api.ts';
import type { OpError } from '../../lib/api.ts';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { changed, useOp } from '../../lib/live.ts';
import { Button, Checkbox, DayPicker, Dialog, Disclosure, Field, IconButton, Input, Notice, Select, Spinner, Textarea, toast } from '../ui.tsx';
import type { Allergies, BTable, Booking, GuestHit, Occasion, Slot } from './types.ts';
import { BOOKING_READS, OCCASIONS } from './types.ts';

export interface BookingDialogProps {
  open: boolean;
  onClose: () => void;
  outlet: string;
  day: string;
  time?: string | undefined;
  table?: string | undefined;
  tables: BTable[];
  edit?: Booking | null | undefined;
  touch?: boolean | undefined;
  onDone?: ((b: Booking) => void) | undefined;
}

/** Guests 1 to 8 as big chips, and a stepper beyond. */
export function PartyPicker({ value, onChange, touch, max = 50 }: { value: number; onChange: (n: number) => void; touch?: boolean | undefined; max?: number | undefined }): React.JSX.Element {
  const size = touch === true ? 'h-12 min-w-12 text-[16px]' : 'h-9 min-w-9 text-[14px]';
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t('bk.party')}>
      {[1, 2, 3, 4, 5, 6, 7, 8].filter((n) => n <= max).map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(n)} className={cn('ro-focus ro-tap-sq ro-mono ro-num inline-flex items-center justify-center rounded-[var(--ro-radius-sm)] border px-2 font-semibold transition-colors', size, value === n ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]')}>
          {n}
        </button>
      ))}
      {max > 8 && (
        <div className="flex items-center gap-1 ps-1">
          <IconButton icon={Minus} label={t('bk.fewer')} size={touch === true ? 48 : 36} onClick={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} />
          <span className={cn('ro-mono ro-num inline-flex min-w-9 items-center justify-center rounded-[var(--ro-radius-sm)] border px-2 font-semibold', size, value > 8 ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] text-[var(--ro-muted)]')}>{value > 8 ? value : '9+'}</span>
          <IconButton icon={Plus} label={t('bk.more_guests')} size={touch === true ? 48 : 36} onClick={() => onChange(Math.min(max, Math.max(9, value + 1)))} disabled={value >= max} />
        </div>
      )}
    </div>
  );
}

/** The times of a day as chips, grouped by shift. */
export function TimeChips({ slots, value, onChange, touch, people }: { slots: Slot[]; value: string; onChange: (s: Slot) => void; touch?: boolean | undefined; people: boolean }): React.JSX.Element {
  const shown = slots.filter((s) => s.reason !== 'past' && s.reason !== 'lead');
  const groups: { name: string; slots: Slot[] }[] = [];
  for (const s of shown) {
    const g = groups.find((x) => x.name === s.shift_name);
    if (g === undefined) groups.push({ name: s.shift_name, slots: [s] });
    else g.slots.push(s);
  }
  if (groups.length === 0) return <div className="py-2 text-[13px] text-[var(--ro-muted)]">{t('bk.no_times')}</div>;
  return (
    <div className="flex flex-col gap-2.5">
      {groups.map((g) => (
        <div key={g.name} className="flex min-w-0 flex-col gap-1.5">
          <span className="ro-label">{g.name}</span>
          <div className="flex flex-wrap gap-1.5">
            {g.slots.map((s) => {
              const pick = people ? s.reason !== 'blocked' && s.reason !== 'closed' : s.ok;
              const over = people && s.reason === 'pacing';
              const none = people && s.reason === 'tables';
              const on = value === s.time;
              return (
                <button
                  key={s.time}
                  type="button"
                  data-time={s.time}
                  disabled={!pick}
                  aria-pressed={on}
                  title={over ? t('bk.over_pacing') : none ? t('bk.no_table_then') : undefined}
                  onClick={() => onChange(s)}
                  className={cn(
                    'ro-focus ro-tap-sq ro-mono ro-num inline-flex items-center justify-center gap-1 rounded-[var(--ro-radius-sm)] border px-2.5 font-medium transition-colors disabled:cursor-default disabled:opacity-35',
                    touch === true ? 'h-12 min-w-[76px] text-[15px]' : 'h-8 min-w-[64px] text-[13px]',
                    on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : over ? 'border-[var(--ro-warn)] text-[var(--ro-warn)] hover:bg-[var(--ro-warn-soft)]' : none ? 'border-dashed border-[var(--ro-line-2)] text-[var(--ro-muted)] hover:bg-[var(--ro-hover)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]',
                  )}
                >
                  {time(s.time)}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Allergen chips from the outlet's list (red when on: an allergy). */
export function AllergyChips({ list, value, onChange, touch }: { list: { code: string; name: string }[]; value: Allergies; onChange: (a: Allergies) => void; touch?: boolean | undefined }): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((a) => {
        const on = value.codes.includes(a.code);
        return (
          <button key={a.code} type="button" aria-pressed={on} onClick={() => onChange({ ...value, codes: on ? value.codes.filter((c) => c !== a.code) : [...value.codes, a.code] })} className={cn('ro-focus ro-tap inline-flex items-center rounded-full border px-2.5 font-medium transition-colors', touch === true ? 'h-10 text-[14px]' : 'h-7 text-[12px]', on ? 'border-[var(--ro-bad)] bg-[var(--ro-bad)] text-[var(--ro-page)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
            {allergenName(a.code, a.name)}
          </button>
        );
      })}
    </div>
  );
}

export function OccasionChips({ value, onChange, touch }: { value: Occasion | ''; onChange: (o: Occasion | '') => void; touch?: boolean | undefined }): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1.5">
      {OCCASIONS.map((o) => (
        <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(value === o ? '' : o)} className={cn('ro-focus ro-tap inline-flex items-center rounded-full border px-2.5 font-medium transition-colors', touch === true ? 'h-10 text-[14px]' : 'h-7 text-[12px]', value === o ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
          {t(`bk.occasion.${o}`)}
        </button>
      ))}
    </div>
  );
}

export function BookingDialog({ open, onClose, outlet, day: day0, time: time0, table: table0, tables, edit, touch, onDone }: BookingDialogProps): React.JSX.Element | null {
  const [party, setParty] = useState(2);
  const [day, setDay] = useState(day0);
  const [tm, setTm] = useState('');
  const [slot, setSlot] = useState<Slot | null>(null);
  const [q, setQ] = useState('');
  const [guest, setGuest] = useState<GuestHit | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [occasion, setOccasion] = useState<Occasion | ''>('');
  const [allergies, setAllergies] = useState<Allergies>({ codes: [], note: '' });
  const [keepAllergies, setKeepAllergies] = useState(false);
  const [table, setTable] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ message: string; alts: string[]; code: string } | null>(null);
  const [nameErr, setNameErr] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    setNameErr(false);
    setBusy(false);
    setQ('');
    if (edit) {
      setParty(edit.party);
      setDay(edit.day);
      setTm(edit.time);
      setName(edit.name);
      setPhone(edit.phone);
      setEmail(edit.email);
      setNote(edit.note);
      setOccasion(edit.occasion);
      setAllergies(edit.allergies);
      setTable(edit.tables.length === 1 ? (edit.tables[0] ?? '') : '');
      setGuest(null);
    } else {
      setParty(2);
      setDay(day0);
      setTm(time0 ?? '');
      setName('');
      setPhone('');
      setEmail('');
      setNote('');
      setOccasion('');
      setAllergies({ codes: [], note: '' });
      setTable(table0 ?? '');
      setGuest(null);
    }
    setSlot(null);
  }, [open, edit, day0, time0, table0]);

  const slots = useOp<Slot[]>('bookings.availability', { outlet, day, party, ...(edit ? { exclude: edit.id } : {}) }, BOOKING_READS, { skip: !open || day === '', keep: true });
  const hits = useOp<{ guests: GuestHit[] }>('guests.find', { q: q.trim(), outlet }, ['guests'], { skip: !open || q.trim().length < 2, keep: true });
  const found = hits.data?.guests ?? [];
  const allergens = useOp<{ allergens: { code: string; name: string }[] }>('allergens.list', { outlet }, [], { skip: !open });
  useEffect(() => {
    if (slots.data === null || tm === '') return;
    setSlot(slots.data.find((s) => s.time === tm) ?? null);
  }, [slots.data, tm]);

  const tableOptions = useMemo(() => tables.filter((x) => x.kind === 'table' || x.seats >= party), [tables, party]);
  const pickGuest = (g: GuestHit): void => {
    setGuest(g);
    setName(g.name);
    setPhone(g.phone);
    setEmail(g.email);
    if (g.allergies && (g.allergies.codes.length > 0 || g.allergies.note !== '')) setAllergies(g.allergies);
    setQ('');
  };

  const submit = async (force = false): Promise<void> => {
    if (name.trim() === '') {
      setNameErr(true);
      return;
    }
    if (tm === '') {
      setErr({ message: t('bk.pick_time'), alts: [], code: '' });
      return;
    }
    setBusy(true);
    setErr(null);
    const base = { name: name.trim(), phone: phone.trim(), email: email.trim(), note: note.trim(), occasion, allergies };
    try {
      let out: Booking;
      if (edit) {
        const p: Record<string, unknown> = { booking: edit.id, ...base };
        if (day !== edit.day) p['day'] = day;
        if (tm !== edit.time) p['time'] = tm;
        if (party !== edit.party) p['party'] = party;
        if (table !== '' && !(edit.tables.length === 1 && edit.tables[0] === table)) p['tables'] = [table];
        if (force) p['force'] = true;
        out = await op<Booking>('bookings.update', p, { quiet: true });
      } else {
        out = await op<Booking>('bookings.create', { outlet, day, time: tm, party, ...base, ...(keepAllergies && (allergies.codes.length > 0 || allergies.note.trim() !== '') ? { keep_allergies: true } : {}), ...(guest !== null ? { guest: guest.id } : {}), ...(table !== '' ? { tables: [table] } : {}), ...(force || (slot !== null && slot.reason === 'tables') ? { force: true } : {}) }, { quiet: true });
      }
      changed('bookings');
      toast.success(edit ? t('bk.saved_ok') : t('bk.booked_ok', { name: out.name, time: time(out.time) }));
      onDone?.(out);
      onClose();
    } catch (e) {
      const oe = e as OpError;
      const alts = Array.isArray(oe.data?.['alternatives']) ? (oe.data['alternatives'] as string[]) : [];
      setErr({ message: oe.message, alts, code: errCode(e) });
    } finally {
      setBusy(false);
    }
  };

  const people = true;
  const size = touch === true ? 'lg' : 'md';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={edit ? t('bk.edit_title') : t('bk.new')}
      width={560}
      footer={
        <>
          <Button size={size} onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          {err !== null && (err.code === 'too_small' || err.code === 'table_taken') && (
            <Button size={size} onClick={() => void submit(true)} disabled={busy}>
              {t('bk.book_anyway')}
            </Button>
          )}
          <Button size={size} variant="primary" icon={edit ? Save : CalendarPlus} busy={busy} onClick={() => void submit()}>
            {edit ? t('ui.save') : t('bk.book')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('bk.party')}>
          <PartyPicker value={party} onChange={setParty} touch={touch} />
        </Field>
        <Field label={t('bk.day')}>
          <DayPicker value={day} onChange={setDay} label={t('bk.day')} className="max-w-[240px]" />
        </Field>
        <Field label={t('bk.time')} error={err !== null && err.alts.length === 0 && err.code !== 'too_small' && err.code !== 'table_taken' ? err.message : null}>
          {slots.data === null ? <Spinner /> : <TimeChips slots={slots.data} value={tm} onChange={(s) => (setTm(s.time), setSlot(s), setErr(null))} touch={touch} people={people} />}
        </Field>
        {slot !== null && slot.reason === 'pacing' && <Notice tone="warn">{t('bk.over_pacing')}</Notice>}
        {slot !== null && slot.reason === 'tables' && <Notice tone="warn">{t('bk.books_unassigned')}</Notice>}
        {err !== null && (err.alts.length > 0 || err.code === 'too_small' || err.code === 'table_taken') && (
          <Notice tone="bad">
            <span className="ro-wrap">{err.message}</span>
            {err.alts.length > 0 && (
              <span className="mt-2 flex flex-wrap gap-1.5">
                {err.alts.map((a) => (
                  <Button key={a} size="sm" onClick={() => (setTm(a), setErr(null))}>
                    {time(a)}
                  </Button>
                ))}
              </span>
            )}
          </Notice>
        )}
        {!edit && (
          <div className="relative flex flex-col gap-1.5">
            <div className="relative">
              <Search size={14} aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--ro-muted)]" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('bk.find_guest')} aria-label={t('bk.find_guest')} className="ps-8" />
            </div>
            {q.trim().length >= 2 && found.length > 0 && (
              <div className="flex flex-col overflow-hidden rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)]">
                {found.slice(0, 5).map((g) => (
                  <button key={g.id} type="button" onClick={() => pickGuest(g)} className="ro-focus flex min-h-10 items-center gap-2 border-b border-[var(--ro-hair)] px-3 text-start text-[13px] last:border-b-0 hover:bg-[var(--ro-hover)]">
                    <Users size={13} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
                    <span className="ro-wrap min-w-0 flex-1 font-medium">{g.name}</span>
                    <span className="ro-mono shrink-0 text-[12px] text-[var(--ro-muted)]">{g.phone || g.email}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('bk.name')} error={nameErr ? t('bk.name_needed') : null} className="sm:col-span-2">
            <Input value={name} onChange={(e) => (setName(e.target.value), setNameErr(false))} aria-label={t('bk.name')} autoComplete="off" />
          </Field>
          <Field label={t('bk.phone')}>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t('bk.phone')} inputMode="tel" autoComplete="off" />
          </Field>
          <Field label={t('bk.email')} optional>
            <Input value={email} onChange={(e) => setEmail(e.target.value)} aria-label={t('bk.email')} inputMode="email" autoComplete="off" />
          </Field>
        </div>
        <Field label={t('bk.note')} optional>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('bk.note')} minRows={2} />
        </Field>
        <Disclosure>
          <div className="flex flex-col gap-4">
            <Field label={t('bk.occasion')}>
              <OccasionChips value={occasion} onChange={setOccasion} touch={touch} />
            </Field>
            <Field label={t('bk.allergies')}>
              <AllergyChips list={allergens.data?.allergens ?? []} value={allergies} onChange={setAllergies} touch={touch} />
              <Input value={allergies.note} onChange={(e) => setAllergies({ ...allergies, note: e.target.value })} placeholder={t('bk.allergy_note')} aria-label={t('bk.allergy_note')} className="mt-1.5" />
              {!edit && (allergies.codes.length > 0 || allergies.note.trim() !== '') && <div className="mt-2"><Checkbox checked={keepAllergies} onChange={setKeepAllergies} label={t('bk.keep_allergies')} /></div>}
            </Field>
            <Field label={t('bk.table')}>
              <Select value={table} onChange={(e) => setTable(e.target.value)} aria-label={t('bk.table')} className="max-w-[260px]">
                <option value="">{t('bk.table_best')}</option>
                {tableOptions.map((x) => (
                  <option key={x.id} value={x.id}>
                    {t('bk.table_option', { label: x.label, n: x.seats, area: x.area_name })}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Disclosure>
      </div>
    </Dialog>
  );
}
