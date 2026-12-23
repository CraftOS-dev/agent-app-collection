/**
 * The public pages guests open without a sign-in (by the outlet's public
 * address, then their own token):
 *   #/p/book/<slug>          book a table: party, day, a free time, details
 *   #/p/booking/<token>      the booking: confirm, change or cancel within the policy, add to calendar
 *   #/p/wait/<slug>          join the waitlist from outside (when the outlet allows it)
 *   #/p/wait/status/<token>  your place in line and the quote, live
 * Phone first (360 px), the outlet's own clock and money.
 */
import { useEffect, useMemo, useState } from 'react';
import { BellRing, CalendarCheck2, CalendarPlus, CalendarX2, CheckCircle2, Clock, Copy, ListPlus, LogOut, MapPin, Pencil, Phone, Users, UtensilsCrossed } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AllergyChips, OccasionChips, PartyPicker, TimeChips } from '../../components/bookings/BookingDialog.tsx';
import type { Allergies, Occasion, Slot } from '../../components/bookings/types.ts';
import { calendarFile } from '../../components/bookings/util.tsx';
import { Button, Checkbox, DayPicker, Empty, Field, Input, Loading, Notice, Textarea, confirmAsk, toast } from '../../components/ui.tsx';
import { copyText, op, saveBlob } from '../../lib/api.ts';
import { pubError, usePublicOutlet } from '../../lib/publicText.ts';
import type { PageProps } from '../../lib/contract.ts';
import { addDays, fmtDay, time, weekday } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';

interface OutletFacts {
  name: string;
  address: string;
  city: string;
  phone: string;
  currency: string;
  locale: string;
  timezone: string;
  slug: string;
}

interface BookPage {
  outlet: OutletFacts;
  on: boolean;
  today: string;
  last_day: string;
  lead_min: number;
  note: string;
  max_party: number;
  weekdays: number[];
  allergens: { code: string; name: string }[];
  deposit: { min_party: number; amount_minor: number; per: 'person' | 'booking'; currency: string } | null;
  cancel_hours: number;
  waitlist: boolean;
}

interface Mine {
  token: string;
  name: string;
  phone: string;
  email: string;
  party: number;
  day: string;
  /** The calendar day the guest comes (a late shift's 01:30 is the morning after its day). */
  cal_day?: string | undefined;
  time: string;
  end: string;
  status: 'booked' | 'confirmed' | 'late' | 'seated' | 'finished' | 'cancelled' | 'no_show';
  occasion: string;
  note: string;
  starts_at: string;
  ends_at: string;
  deposit: { status: string; amount_minor: number; currency: string } | null;
  outlet: OutletFacts;
  can_change: boolean;
  can_cancel: boolean;
  can_confirm: boolean;
  change_until: string;
  cancel_hours: number;
}

interface WaitPage {
  outlet: OutletFacts;
  on: boolean;
  enabled: boolean;
  waiting: number;
  quotes: Record<string, number | null>;
  max_party: number;
}

interface WaitMine {
  token: string;
  name: string;
  party: number;
  status: 'waiting' | 'notified' | 'seated' | 'left' | 'cancelled';
  quote_min: number;
  quoted_at: string;
  notified_at: string;
  position: number;
  outlet: OutletFacts;
  now: string;
}

/**
 * The restaurant's way of writing days, times and money, set before the page renders them
 * (during render, not after: the first paint must not show the guest's own phone locale).
 * Idempotent: setting the same locale again changes nothing.
 */
function useOutletFormat(o: OutletFacts | undefined): void {
  usePublicOutlet(o);
}

/** The page frame: the restaurant's name and address on top, the content in one column. */
function Frame({ outlet, children }: { outlet?: OutletFacts | undefined; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex min-h-[100dvh] justify-center px-4 pb-10 pt-6 sm:pt-10">
      <div className="flex w-full min-w-0 max-w-[480px] flex-col gap-5">
        <header className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--ro-ink)] text-[var(--ro-on-ink)]">
            <UtensilsCrossed size={15} aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="ro-wrap text-[18px] font-semibold leading-6">{outlet?.name ?? ''}</h1>
            {outlet !== undefined && (outlet.address !== '' || outlet.city !== '') && (
              <div className="ro-wrap mt-0.5 flex items-start gap-1 text-[12px] text-[var(--ro-ink-2)]">
                <MapPin size={12} aria-hidden className="mt-0.5 shrink-0" />
                <bdi>{[outlet.address, outlet.city].filter((x) => x !== '').join(', ')}</bdi>
              </div>
            )}
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

function Missing({ title }: { title: string }): React.JSX.Element {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center px-4">
      <Empty icon={UtensilsCrossed} title={title} />
    </div>
  );
}

function PhoneLink({ phone }: { phone: string }): React.JSX.Element | null {
  if (phone === '') return null;
  return (
    <a className="ro-link inline-flex items-center gap-1.5 text-[13px]" href={`tel:${phone}`}>
      <Phone size={13} aria-hidden />
      {phone}
    </a>
  );
}

/** Today and the next 13 days as chips (days the restaurant takes bookings), and any later day. */
function DayChips({ page, value, onChange }: { page: BookPage; value: string; onChange: (d: string) => void }): React.JSX.Element {
  const days = useMemo(() => {
    const out: string[] = [];
    for (let i = 0; i < 14; i++) {
      const d = addDays(page.today, i);
      if (d > page.last_day) break;
      out.push(d);
    }
    return out;
  }, [page.today, page.last_day]);
  const open = (d: string): boolean => {
    const w = new Date(d + 'T12:00:00Z').getUTCDay();
    return page.weekdays.includes(w === 0 ? 7 : w);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="ro-strip -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {days.map((d, i) => (
          <button key={d} type="button" data-day={d} disabled={!open(d)} aria-pressed={value === d} onClick={() => onChange(d)} className={cn('ro-focus ro-tap-sq flex h-14 min-w-[56px] shrink-0 flex-col items-center justify-center rounded-[var(--ro-radius-sm)] border px-2 transition-colors disabled:cursor-default disabled:opacity-35', value === d ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
            <span className="text-[11px] font-medium opacity-80">{i === 0 ? t('bk.today') : weekday(d)}</span>
            <span className="ro-mono ro-num text-[15px] font-semibold">{d.slice(8, 10)}</span>
          </button>
        ))}
      </div>
      <DayPicker value={days.includes(value) ? '' : value} onChange={(d) => d !== '' && onChange(d)} min={page.today} max={page.last_day} label={t('bk.pub.other_day')} placeholder={t('bk.pub.other_day')} className="max-w-[220px]" />
    </div>
  );
}

/* --------------------------------------------------------- book a table */

export function BookTablePage({ params }: PageProps): React.JSX.Element {
  const slug = params['slug'] ?? '';
  const page = useOp<BookPage>('book.page', { slug }, []);
  const p = page.data;
  useOutletFormat(p?.outlet);
  const [party, setParty] = useState(2);
  const [day, setDay] = useState('');
  const [tm, setTm] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [occasion, setOccasion] = useState<Occasion | ''>('');
  const [allergies, setAllergies] = useState<Allergies>({ codes: [], note: '' });
  const [keepAllergies, setKeepAllergies] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [done, setDone] = useState<Mine | null>(null);
  useEffect(() => {
    if (p !== null && day === '') setDay(p.today);
  }, [p, day]);
  useEffect(() => setTm(''), [day, party]);
  const slots = useOp<Slot[]>('bookings.availability', { slug, day, party }, ['bookings'], { skip: p === null || !p.on || day === '', keep: true });
  if (p === null) return page.error !== null ? <Missing title={t('bk.pub.no_page')} /> : <Loading className="min-h-[100dvh]" />;
  if (done !== null) return <Booked mine={done} />;
  if (!p.on)
    return (
      <Frame outlet={p.outlet}>
        <Empty icon={CalendarX2} title={t('bk.pub.closed')} action={<PhoneLink phone={p.outlet.phone} />} />
      </Frame>
    );
  const okSlots = (slots.data ?? []).filter((s) => s.ok);
  const depositDue = p.deposit !== null && party >= p.deposit.min_party ? (p.deposit.per === 'person' ? p.deposit.amount_minor * party : p.deposit.amount_minor) : 0;
  const missing = name.trim() === '' || (phone.trim() === '' && email.trim() === '');
  const book = async (): Promise<void> => {
    setTouched(true);
    if (tm === '' || missing) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await op<Mine>('book.create', { slug, day, time: tm, party, name: name.trim(), phone: phone.trim(), email: email.trim(), note: note.trim(), occasion, allergies, ...(keepAllergies && allergies.codes.length > 0 ? { keep_allergies: true } : {}), marketing }, { quiet: true });
      setDone(r);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setErr(pubError(e, 'book'));
      slots.reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame outlet={p.outlet}>
      {p.note !== '' && <Notice>{p.note}</Notice>}
      <Field label={t('bk.party')}>
        <PartyPicker value={party} onChange={setParty} touch max={p.max_party} />
      </Field>
      <Field label={t('bk.day')}>
        <DayChips page={p} value={day} onChange={setDay} />
      </Field>
      <Field label={t('bk.time')} error={touched && tm === '' ? t('bk.pick_time') : null}>
        {slots.data === null ? <Loading /> : okSlots.length === 0 ? <div className="py-2 text-[13px] text-[var(--ro-ink-2)]">{t('bk.pub.full', { n: party, day: fmtDay(day, { weekday: true }) })}</div> : <TimeChips slots={okSlots} value={tm} onChange={(s) => setTm(s.time)} touch people={false} />}
      </Field>
      {tm !== '' && (
        <div className="ro-fade flex flex-col gap-4 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-4">
          <Field label={t('bk.name')} error={touched && name.trim() === '' ? t('bk.name_needed') : null}>
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('bk.name')} autoComplete="name" />
          </Field>
          <Field label={t('bk.phone')} error={touched && phone.trim() === '' && email.trim() === '' ? t('bk.pub.contact_needed') : null}>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t('bk.phone')} inputMode="tel" autoComplete="tel" />
          </Field>
          <Field label={t('bk.email')} optional>
            <Input value={email} onChange={(e) => setEmail(e.target.value)} aria-label={t('bk.email')} inputMode="email" autoComplete="email" />
          </Field>
          <Field label={t('bk.occasion')} optional>
            <OccasionChips value={occasion} onChange={setOccasion} touch />
          </Field>
          {p.allergens.length > 0 && (
            <Field label={t('bk.allergies')} optional>
              <AllergyChips list={p.allergens} value={allergies} onChange={setAllergies} touch />
              {allergies.codes.length > 0 && <div className="mt-2"><Checkbox checked={keepAllergies} onChange={setKeepAllergies} label={t('bk.pub.keep_allergies')} /></div>}
            </Field>
          )}
          <Field label={t('bk.pub.note')} optional>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('bk.pub.note')} minRows={2} />
          </Field>
          <Checkbox checked={marketing} onChange={setMarketing} label={t('bk.pub.marketing')} />
          {depositDue > 0 && p.deposit !== null && (
            <div className="flex items-baseline justify-between gap-3 border-t border-[var(--ro-hair)] pt-3 text-[13px]">
              <span className="font-medium">{t('bk.deposit')}</span>
              <span className="ro-mono ro-num">{formatMoney(depositDue, p.deposit.currency)}</span>
            </div>
          )}
        </div>
      )}
      {err !== null && <Notice tone="bad">{err}</Notice>}
      <Button size="lg" variant="primary" icon={CalendarCheck2} busy={busy} disabled={tm === ''} onClick={() => void book()} className="h-12 w-full text-[15px]">
        {tm !== '' ? t('bk.pub.book_at', { n: party, day: fmtDay(okSlots.find((s) => s.time === tm)?.next_day === true ? addDays(day, 1) : day, { weekday: true }), time: time(tm) }) : t('bk.book')}
      </Button>
    </Frame>
  );
}

function manageLink(token: string): string {
  return window.location.origin + window.location.pathname + '#/p/booking/' + token;
}

function addToCalendar(m: Mine): void {
  saveBlob(calendarFile({ token: m.token, starts_at: m.starts_at, ends_at: m.ends_at, party: m.party }, m.outlet, manageLink(m.token)), 'booking-' + m.day + '.ics');
}

/** The confirmation: what was booked, the reference, the calendar file and the manage link. */
function Booked({ mine }: { mine: Mine }): React.JSX.Element {
  return (
    <Frame outlet={mine.outlet}>
      <div className="flex flex-col items-center gap-2 pt-2 text-center" data-booked="">
        <CheckCircle2 size={40} strokeWidth={1.6} aria-hidden className="text-[var(--ro-good)]" />
        <h2 className="text-[20px] font-semibold">{t('bk.pub.booked')}</h2>
      </div>
      <Summary mine={mine} />
      <div className="flex flex-col gap-1.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-3">
        <span className="ro-label">{t('bk.pub.reference')}</span>
        <div className="flex min-w-0 items-center gap-2">
          <code className="ro-mono ro-wrap min-w-0 flex-1 text-[13px]" data-token="">
            {mine.token}
          </code>
          <Button size="sm" icon={Copy} onClick={() => void copyText(mine.token).then((ok) => (ok ? toast.success(t('bk.set.copied')) : undefined))}>
            {t('bk.pub.copy')}
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Button size="lg" icon={CalendarPlus} className="h-12 w-full" onClick={() => addToCalendar(mine)}>
          {t('bk.pub.add_calendar')}
        </Button>
        <Button size="lg" variant="primary" icon={Pencil} className="h-12 w-full" onClick={() => navigate('/p/booking/' + mine.token)}>
          {t('bk.pub.manage')}
        </Button>
      </div>
    </Frame>
  );
}

function Summary({ mine }: { mine: Mine }): React.JSX.Element {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-4 text-[14px]">
      <dt className="text-[var(--ro-ink-2)]">{t('bk.name')}</dt>
      <dd className="ro-wrap font-medium">{mine.name}</dd>
      <dt className="text-[var(--ro-ink-2)]">{t('bk.party')}</dt>
      <dd className="ro-mono ro-num font-medium">{mine.party}</dd>
      <dt className="text-[var(--ro-ink-2)]">{t('bk.day')}</dt>
      <dd className="font-medium">{fmtDay(mine.cal_day ?? mine.day, { weekday: true, year: 'auto' })}</dd>
      <dt className="text-[var(--ro-ink-2)]">{t('bk.time')}</dt>
      <dd className="ro-mono ro-num font-medium">{time(mine.time)}</dd>
      {mine.deposit !== null && (
        <>
          <dt className="text-[var(--ro-ink-2)]">{t('bk.deposit')}</dt>
          <dd className="ro-mono ro-num font-medium">{formatMoney(mine.deposit.amount_minor, mine.deposit.currency)}</dd>
        </>
      )}
    </dl>
  );
}

/* ------------------------------------------------------- manage a booking */

export function ManageBookingPage({ params }: PageProps): React.JSX.Element {
  const token = params['token'] ?? '';
  const live = useOp<Mine>('book.get', { token }, []);
  const m = live.data;
  useOutletFormat(m?.outlet);
  const [changing, setChanging] = useState(false);
  const [party, setParty] = useState(2);
  const [day, setDay] = useState('');
  const [tm, setTm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const page = useOp<BookPage>('book.page', { slug: m?.outlet.slug ?? '' }, [], { skip: m === null || !changing });
  useEffect(() => {
    if (m === null || !changing) return;
    setParty(m.party);
    setDay(m.day);
    setTm(m.time);
    // Only when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changing]);
  const slots = useOp<Slot[]>('bookings.availability', { slug: m?.outlet.slug ?? '', day, party }, ['bookings'], { skip: m === null || !changing || day === '', keep: true });
  if (m === null) return live.error !== null ? <Missing title={t('bk.pub.no_booking')} /> : <Loading className="min-h-[100dvh]" />;
  const run = async (name: 'book.confirm' | 'book.cancel' | 'book.change', extra: Record<string, unknown> = {}): Promise<void> => {
    setBusy(true);
    setErr(null);
    try {
      await op(name, { token, ...extra }, { quiet: true });
      live.reload();
      setChanging(false);
    } catch (e) {
      setErr(pubError(e, 'book'));
    } finally {
      setBusy(false);
    }
  };
  const open = m.status === 'booked' || m.status === 'confirmed';
  const sameSlot = m.day === day && m.time === tm;
  const okSlots = (slots.data ?? []).filter((s) => s.ok || (sameSlot && s.time === m.time));
  return (
    <Frame outlet={m.outlet}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">{t('bk.pub.your_booking')}</h2>
        <span data-status={m.status} className={cn('inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold', m.status === 'confirmed' ? 'bg-[var(--ro-good-soft)] text-[var(--ro-good)]' : m.status === 'cancelled' || m.status === 'no_show' ? 'bg-[var(--ro-bad-soft)] text-[var(--ro-bad)]' : 'bg-[var(--ro-sunk)] text-[var(--ro-ink-2)]')}>
          {m.status === 'confirmed' ? <CalendarCheck2 size={13} aria-hidden /> : m.status === 'cancelled' ? <CalendarX2 size={13} aria-hidden /> : <Clock size={13} aria-hidden />}
          {t(`bk.pub.status.${m.status}`)}
        </span>
      </div>
      <Summary mine={m} />
      {changing ? (
        <div className="ro-fade flex flex-col gap-4 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-4">
          <Field label={t('bk.party')}>
            <PartyPicker value={party} onChange={(n) => (setParty(n), setTm(''))} touch max={page.data?.max_party ?? 12} />
          </Field>
          {page.data !== null && (
            <Field label={t('bk.day')}>
              <DayChips page={page.data} value={day} onChange={(d) => (setDay(d), setTm(''))} />
            </Field>
          )}
          <Field label={t('bk.time')}>{slots.data === null ? <Loading /> : <TimeChips slots={okSlots} value={tm} onChange={(s) => setTm(s.time)} touch people={false} />}</Field>
          <div className="flex gap-2">
            <Button size="lg" className="flex-1" onClick={() => setChanging(false)}>
              {t('ui.cancel')}
            </Button>
            <Button size="lg" variant="primary" className="flex-1" busy={busy} disabled={tm === '' || (sameSlot && party === m.party)} onClick={() => void run('book.change', { day, time: tm, party })}>
              {t('bk.pub.save_change')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {m.can_confirm && (
            <Button size="lg" variant="primary" icon={CalendarCheck2} busy={busy} className="h-12 w-full" onClick={() => void run('book.confirm')}>
              {t('bk.pub.confirm')}
            </Button>
          )}
          {m.can_change && (
            <Button size="lg" icon={Pencil} className="h-12 w-full" onClick={() => setChanging(true)}>
              {t('bk.pub.change')}
            </Button>
          )}
          {open && (
            <Button size="lg" icon={CalendarPlus} className="h-12 w-full" onClick={() => addToCalendar(m)}>
              {t('bk.pub.add_calendar')}
            </Button>
          )}
          {m.can_cancel && (
            <Button size="lg" variant="danger" icon={CalendarX2} className="h-12 w-full" onClick={() => void confirmAsk(t('bk.pub.cancel_ask'), t('bk.pub.cancel')).then((ok) => (ok ? run('book.cancel') : undefined))}>
              {t('bk.pub.cancel')}
            </Button>
          )}
          {open && !m.can_change && (
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 pt-1 text-[13px] text-[var(--ro-ink-2)]">
              <span>{t('bk.pub.call_to_change')}</span>
              <PhoneLink phone={m.outlet.phone} />
            </div>
          )}
        </div>
      )}
      {err !== null && <Notice tone="bad">{err}</Notice>}
    </Frame>
  );
}

/* ---------------------------------------------------- join the waitlist */

export function WaitJoinPage({ params }: PageProps): React.JSX.Element {
  const slug = params['slug'] ?? '';
  const live = useOp<WaitPage>('wait.page', { slug }, []);
  const w = live.data;
  useOutletFormat(w?.outlet);
  const [party, setParty] = useState(2);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  if (w === null) return live.error !== null ? <Missing title={t('bk.pub.no_page')} /> : <Loading className="min-h-[100dvh]" />;
  if (!w.on)
    return (
      <Frame outlet={w.outlet}>
        <Empty icon={Clock} title={t('bk.pub.wait_closed')} action={<PhoneLink phone={w.outlet.phone} />} />
      </Frame>
    );
  const join = async (): Promise<void> => {
    setTouched(true);
    if (name.trim() === '' || phone.trim() === '') return;
    setBusy(true);
    setErr(null);
    try {
      const r = await op<WaitMine>('wait.join', { slug, name: name.trim(), phone: phone.trim(), party, note: note.trim() }, { quiet: true });
      navigate('/p/wait/status/' + r.token);
    } catch (e) {
      setErr(pubError(e, 'wait'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame outlet={w.outlet}>
      <div className="grid grid-cols-3 gap-2" data-wait-quotes="">
        <div className="flex flex-col gap-0.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-3">
          <span className="ro-label">{t('bk.pub.waiting_now')}</span>
          <span className="ro-num text-[20px] font-semibold">{tn('bk.pub.groups_n', w.waiting)}</span>
        </div>
        {(['2', '4'] as const).map((n) => (
          <div key={n} className="flex flex-col gap-0.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-3">
            <span className="ro-label">{t('bk.pub.wait_for', { n })}</span>
            <span className="ro-num text-[20px] font-semibold">{w.quotes[n] === null || w.quotes[n] === undefined ? t('bk.pub.ask_us') : (w.quotes[n] ?? 0) === 0 ? t('bk.pub.wait_none') : t('bk.pub.about_min', { n: w.quotes[n] ?? 0 })}</span>
          </div>
        ))}
      </div>
      <Field label={t('bk.party')}>
        <PartyPicker value={party} onChange={setParty} touch max={w.max_party} />
      </Field>
      <Field label={t('bk.name')} error={touched && name.trim() === '' ? t('bk.name_needed') : null}>
        <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('bk.name')} autoComplete="name" />
      </Field>
      <Field label={t('bk.phone')} error={touched && phone.trim() === '' ? t('bk.pub.phone_needed') : null}>
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t('bk.phone')} inputMode="tel" autoComplete="tel" />
      </Field>
      <Field label={t('bk.pub.note')} optional>
        <Input value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('bk.pub.note')} />
      </Field>
      {err !== null && <Notice tone="bad">{err}</Notice>}
      <Button size="lg" variant="primary" icon={ListPlus} busy={busy} onClick={() => void join()} className="h-12 w-full text-[15px]">
        {t('bk.pub.join')}
      </Button>
    </Frame>
  );
}

/* --------------------------------------------------- your place in line */

function ordinal(n: number): string {
  try {
    const rule = new Intl.PluralRules('en', { type: 'ordinal' }).select(n);
    return t(`bk.pub.ord.${rule}`, { n });
  } catch {
    return String(n);
  }
}

export function WaitStatusPage({ params }: PageProps): React.JSX.Element {
  const token = params['token'] ?? '';
  const live = useOp<WaitMine>('wait.status', { token }, []);
  const w = live.data;
  useOutletFormat(w?.outlet);
  const [now, setNow] = useState(() => Date.now());
  const reload = live.reload;
  useEffect(() => {
    const a = window.setInterval(() => reload(), 15000);
    const b = window.setInterval(() => setNow(Date.now()), 15000);
    return () => {
      window.clearInterval(a);
      window.clearInterval(b);
    };
  }, [reload]);
  const [busy, setBusy] = useState(false);
  if (w === null) return live.error !== null ? <Missing title={t('bk.pub.no_wait')} /> : <Loading className="min-h-[100dvh]" />;
  const quoted = Date.parse(w.quoted_at.replace(' ', 'T'));
  const left = Number.isNaN(quoted) ? w.quote_min : Math.max(0, w.quote_min - Math.floor((now - quoted) / 60000));
  const leave = async (): Promise<void> => {
    if (!(await confirmAsk(t('bk.pub.leave_ask'), t('bk.pub.leave')))) return;
    setBusy(true);
    try {
      await op('wait.leave', { token }, { quiet: true });
      live.reload();
    } catch (e) {
      toast.error(pubError(e, 'wait'));
    } finally {
      setBusy(false);
    }
  };
  const open = w.status === 'waiting' || w.status === 'notified';
  return (
    <Frame outlet={w.outlet}>
      <div className="flex flex-col items-center gap-3 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-4 py-6 text-center" data-wait-status={w.status}>
        {w.status === 'notified' ? (
          <>
            <BellRing size={36} strokeWidth={1.6} aria-hidden className="text-[var(--ro-good)]" />
            <h2 className="text-[20px] font-semibold text-[var(--ro-good)]">{t('bk.pub.ready')}</h2>
          </>
        ) : w.status === 'waiting' ? (
          <>
            <span className="ro-label">{t('bk.pub.in_line')}</span>
            <span className="ro-mono ro-num text-[44px] font-semibold leading-none" data-position={w.position}>
              {ordinal(w.position)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[15px] font-medium">
              <Clock size={15} aria-hidden />
              {left > 0 ? t('bk.pub.about', { n: left }) : t('bk.pub.any_moment')}
            </span>
          </>
        ) : (
          <>
            {w.status === 'seated' ? <CheckCircle2 size={36} strokeWidth={1.6} aria-hidden className="text-[var(--ro-good)]" /> : <LogOut size={32} strokeWidth={1.6} aria-hidden className="text-[var(--ro-muted)]" />}
            <h2 className="text-[18px] font-semibold">{t(`bk.pub.wait_status.${w.status}`)}</h2>
          </>
        )}
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ro-ink-2)]">
          <Users size={13} aria-hidden />
          {t('bk.pub.party_of', { name: w.name, n: w.party })}
        </span>
      </div>
      {open && (
        <Button size="lg" variant="danger" icon={LogOut} busy={busy} className="h-12 w-full" onClick={() => void leave()}>
          {t('bk.pub.leave')}
        </Button>
      )}
      <div className="flex justify-center">
        <PhoneLink phone={w.outlet.phone} />
      </div>
    </Frame>
  );
}
