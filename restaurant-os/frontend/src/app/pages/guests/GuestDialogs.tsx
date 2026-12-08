/**
 * The guest dialogs: a new guest (with what they agreed to), editing the
 * details, merging two profiles of one person, and adjusting points.
 */
import { useEffect, useState } from 'react';
import { cn } from '../../../kit/index.ts';
import { Button, Checkbox, Dialog, Disclosure, Field, Input, Notice, Picker, Row, Select, Textarea, Toggle } from '../../components/ui.tsx';
import type { PickItem } from '../../components/ui.tsx';
import { AllergyChips, channelLabel } from '../../components/guests/parts.tsx';
import type { Channel, GuestFull, GuestRow } from '../../components/guests/types.ts';
import { errMessage, op } from '../../lib/api.ts';
import { monthName } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { changed } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';

export const DIETS = ['vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'nut_free', 'halal', 'kosher'];

/** A birthday or an anniversary: a month and a day (no year needed). */
export function OccasionInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }): React.JSX.Element {
  const md = value.length === 10 ? value.slice(5) : value;
  const m = md !== '' ? Number(md.slice(0, 2)) : 0;
  const d = md !== '' ? Number(md.slice(3, 5)) : 0;
  const days = m === 0 ? 31 : [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 31;
  const put = (mm: number, dd: number): void => {
    if (mm === 0) return onChange('');
    const day = Math.min(dd === 0 ? 1 : dd, [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mm - 1] ?? 31);
    onChange(String(mm).padStart(2, '0') + '-' + String(day).padStart(2, '0'));
  };
  return (
    <div className="flex min-w-0 gap-2">
      <Select value={String(m)} onChange={(e) => put(Number(e.target.value), d)} aria-label={label + ' ' + t('gu.month')} className="min-w-0 flex-1">
        <option value="0">{t('gu.month')}</option>
        {Array.from({ length: 12 }, (_, i) => (
          <option key={i} value={i + 1}>
            {monthName(i + 1)}
          </option>
        ))}
      </Select>
      <Select value={String(d)} onChange={(e) => put(m === 0 ? 1 : m, Number(e.target.value))} aria-label={label + ' ' + t('gu.day')} className="w-[84px]" disabled={m === 0}>
        <option value="0">{t('gu.day')}</option>
        {Array.from({ length: days }, (_, i) => (
          <option key={i} value={i + 1}>
            {i + 1}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** Pick allergens from the outlet's list, as chips that switch. */
export function AllergenPicker({ value, onChange, list }: { value: string[]; onChange: (v: string[]) => void; list: { code: string; name: string }[] }): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((a) => {
        const on = value.includes(a.code);
        return (
          <button
            key={a.code}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== a.code) : value.concat([a.code]))}
            className={cn('ro-focus ro-tap inline-flex h-7 items-center rounded-[var(--ro-radius-sm)] border px-2 text-[12px] font-medium transition-colors', on ? 'border-[var(--ro-bad)] bg-[var(--ro-bad)] text-[var(--ro-page)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]')}
          >
            {allergenName(a.code, a.name)}
          </button>
        );
      })}
    </div>
  );
}

function DietPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1.5">
      {DIETS.map((d) => {
        const on = value.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== d) : value.concat([d]))}
            className={cn('ro-focus ro-tap inline-flex h-7 items-center rounded-[var(--ro-radius-sm)] border px-2 text-[12px] font-medium transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]')}
          >
            {t('gu.diet.' + d)}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------ new guest */

export function NewGuestDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }): React.JSX.Element {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [offers, setOffers] = useState<Channel[]>([]);
  const [askAfter, setAskAfter] = useState(false);
  const [birthday, setBirthday] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const can = (c: Channel): boolean => (c === 'email' ? email.trim() !== '' : phone.trim() !== '');
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ guest: GuestRow }>('guests.upsert', { name, phone, email, source: 'staff' }, { quiet: true });
      const id = r.guest.id;
      if (birthday !== '') await op('guests.update', { guest: id, birthday }, { quiet: true });
      if (notes.trim() !== '') await op('guests.note', { guest: id, text: notes }, { quiet: true });
      for (const c of offers.filter(can)) await op('consent.grant', { guest: id, channel: c, purpose: 'marketing', wording: t('gu.consent.q.marketing', { channel: channelLabel(c).toLowerCase() }) }, { quiet: true });
      if (askAfter) {
        const c: Channel = phone.trim() !== '' ? 'sms' : 'email';
        await op('consent.grant', { guest: id, channel: c, purpose: 'feedback', wording: t('gu.consent.q.feedback', { channel: channelLabel(c).toLowerCase() }) }, { quiet: true });
      }
      changed('guests', 'guest_consents');
      toast.success(t('gu.added', { name: r.guest.name }));
      onClose();
      onCreated(id);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('gu.new')}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={name.trim() === '' && phone.trim() === '' && email.trim() === ''} onClick={() => void save()}>
            {t('gu.add_guest')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('gu.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label={t('gu.name')} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('gu.phone')}>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" aria-label={t('gu.phone')} />
          </Field>
          <Field label={t('gu.email')}>
            <Input value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" aria-label={t('gu.email')} />
          </Field>
        </div>
        <Field label={t('gu.agreed_offers')}>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {(['sms', 'whatsapp', 'email'] as Channel[]).map((c) => (
              <Checkbox key={c} checked={offers.includes(c) && can(c)} disabled={!can(c)} onChange={(v) => setOffers(v ? offers.concat([c]) : offers.filter((x) => x !== c))} label={channelLabel(c)} />
            ))}
          </div>
        </Field>
        <Checkbox checked={askAfter && (phone.trim() !== '' || email.trim() !== '')} disabled={phone.trim() === '' && email.trim() === ''} onChange={setAskAfter} label={t('gu.agreed_feedback')} />
        <Disclosure>
          <div className="flex flex-col gap-3">
            <Field label={t('gu.birthday')}>
              <OccasionInput value={birthday} onChange={setBirthday} label={t('gu.birthday')} />
            </Field>
            <Field label={t('gu.p.notes')}>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} aria-label={t('gu.p.notes')} />
            </Field>
          </div>
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

/* ----------------------------------------------------------------- edit */

export function EditGuestDialog({ guest, allergens, onClose }: { guest: GuestFull; allergens: { code: string; name: string }[]; onClose: () => void }): React.JSX.Element {
  const [f, setF] = useState({ name: guest.name, phone: guest.phone, email: guest.email, birthday: guest.birthday, anniversary: guest.anniversary, language: guest.language, vip: guest.vip, codes: guest.allergies.codes, note: guest.allergies.note, diets: guest.diets });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('guests.update', { guest: guest.id, name: f.name, phone: f.phone, email: f.email, birthday: f.birthday, anniversary: f.anniversary, language: f.language, vip: f.vip, allergies: { codes: f.codes, note: f.note }, diets: f.diets }, { quiet: true });
      changed('guests');
      toast.success(t('ui.saved'));
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const names: Record<string, string> = {};
  for (const a of allergens) names[a.code] = allergenName(a.code, a.name);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('gu.edit', { name: guest.name })}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={f.name.trim() === ''} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('gu.name')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label={t('gu.name')} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('gu.phone')}>
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" aria-label={t('gu.phone')} />
          </Field>
          <Field label={t('gu.email')}>
            <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} inputMode="email" aria-label={t('gu.email')} />
          </Field>
        </div>
        <Field label={t('gu.birthday')}>
          <OccasionInput value={f.birthday} onChange={(v) => setF({ ...f, birthday: v })} label={t('gu.birthday')} />
        </Field>
        <Field label={t('gu.allergies')}>
          <AllergenPicker value={f.codes} onChange={(v) => setF({ ...f, codes: v })} list={allergens} />
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} aria-label={t('gu.allergy_note')} placeholder={t('gu.allergy_note')} className="mt-1.5" />
          <AllergyChips codes={f.codes} note={f.note} names={names} className="mt-1.5" />
        </Field>
        <Field label={t('gu.diets')}>
          <DietPicker value={f.diets} onChange={(v) => setF({ ...f, diets: v })} />
        </Field>
        <Row label={t('gu.vip_guest')} className="py-0">
          <Toggle checked={f.vip} onChange={(v) => setF({ ...f, vip: v })} label={t('gu.vip_guest')} />
        </Row>
        <Disclosure>
          <div className="flex flex-col gap-3">
            <Field label={t('gu.anniversary')}>
              <OccasionInput value={f.anniversary} onChange={(v) => setF({ ...f, anniversary: v })} label={t('gu.anniversary')} />
            </Field>
            <Field label={t('gu.language')}>
              <Input value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} aria-label={t('gu.language')} className="w-[120px]" />
            </Field>
          </div>
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- merge */

export function MergeDialog({ guest, onClose, onMerged }: { guest: GuestFull; onClose: () => void; onMerged: (keep: string) => void }): React.JSX.Element {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<GuestRow[]>([]);
  const [other, setOther] = useState<GuestRow | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const term = q.trim() !== '' ? q.trim() : guest.name;
    const h = setTimeout(() => {
      void op<{ guests: GuestRow[] }>('guests.find', { q: term }, { quiet: true })
        .then((r) => setFound(r.guests.filter((x) => x.id !== guest.id)))
        .catch(() => setFound([]));
    }, 200);
    return () => clearTimeout(h);
  }, [q, guest.id, guest.name]);
  const items: PickItem[] = found.map((x) => ({ value: x.id, label: x.name, sub: x.phone !== '' ? x.phone : x.email }));
  const merge = async (): Promise<void> => {
    if (other === null) return;
    setBusy(true);
    try {
      await op('guests.merge', { keep: guest.id, merge: other.id });
      changed('guests', 'guest_visits', 'guest_consents', 'loyalty_moves');
      toast.success(t('gu.merged'));
      onMerged(guest.id);
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const row = (label: string, a: string, b: string): React.JSX.Element => (
    <div className="contents">
      <span className="ro-label self-center">{label}</span>
      <span className="ro-wrap min-w-0 text-[13px]">{a !== '' ? a : '-'}</span>
      <span className="ro-wrap min-w-0 text-[13px] text-[var(--ro-ink-2)]">{b !== '' ? b : '-'}</span>
    </div>
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('gu.merge_title', { name: guest.name })}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={other === null} onClick={() => void merge()}>
            {t('gu.merge')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('gu.merge_with')}>
          <Picker value={other?.id ?? ''} onChange={(v) => setOther(found.find((x) => x.id === v) ?? null)} items={items} onSearch={setQ} label={t('gu.merge_with')} placeholder={t('gu.find_guest')} />
        </Field>
        {other !== null && (
          <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] p-3">
            <span />
            <span className="ro-label">{t('gu.keep')}</span>
            <span className="ro-label">{t('gu.merged_in')}</span>
            {row(t('gu.name'), guest.name, other.name)}
            {row(t('gu.phone'), guest.phone, other.phone)}
            {row(t('gu.email'), guest.email, other.email)}
            {row(t('gu.visits'), String(guest.visits), String(other.visits))}
          </div>
        )}
      </div>
    </Dialog>
  );
}

/* --------------------------------------------------------------- adjust */

export function AdjustDialog({ guest, onClose }: { guest: GuestFull; onClose: () => void }): React.JSX.Element {
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Number(points);
  const ok = points.trim() !== '' && Number.isInteger(n) && n !== 0 && reason.trim() !== '';
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('loyalty.adjust', { guest: guest.id, points: n, reason });
      changed('loyalty_moves', 'guests');
      toast.success(t('ui.saved'));
      onClose();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('gu.adjust_title', { name: guest.name })}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={!ok} onClick={() => void save()}>
            {t('gu.adjust')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('gu.points_change')} help={t('gu.points_change_hint')}>
          <Input value={points} onChange={(e) => setPoints(e.target.value)} inputMode="numeric" aria-label={t('gu.points_change')} className="ro-mono w-[120px]" />
        </Field>
        <Field label={t('gu.reason')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} aria-label={t('gu.reason')} />
        </Field>
      </div>
    </Dialog>
  );
}
