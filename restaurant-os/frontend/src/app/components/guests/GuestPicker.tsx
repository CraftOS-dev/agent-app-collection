/**
 * Choose the guest of a check at the register (or on a handheld): search by
 * phone, name or email, see who they are at a glance (VIP, allergies in red,
 * visits, points), or add them with a name and a phone (an email if they
 * give one) and what they agree to: a question after the visit and offers,
 * per channel, every tick off until the guest says yes. Used by the
 * register's check header.
 *
 *   <GuestPicker outlet={outletId} value={guest} onChange={(g) => ...} />
 *
 * Calls guests.find, guests.upsert and consent.grant, which a person on a
 * paired device may call; onChange gets the guest (or null when taken off).
 * Putting the guest on the check is the caller's (guests.attach).
 */
import { useEffect, useState } from 'react';
import { Search, UserPlus, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Checkbox, IconButton, Input, Spinner } from '../ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { relDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { AllergyChips, CHANNELS, VipMark, channelLabel, useAllergenNames } from './parts.tsx';
import type { Channel, GuestRow } from './types.ts';

type Purpose = 'feedback' | 'marketing';

export function GuestPicker({ outlet, value, onChange, className, autoFocus }: { outlet: string; value: GuestRow | null; onChange: (g: GuestRow | null) => void; className?: string | undefined; autoFocus?: boolean | undefined }): React.JSX.Element {
  const { names } = useAllergenNames(outlet);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<GuestRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  // What the guest agreed to, per purpose and channel: nothing until they say yes.
  const [agreed, setAgreed] = useState<Record<Purpose, Channel[]>>({ feedback: [], marketing: [] });
  const [busy2, setBusy2] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reach = (c: Channel): boolean => (c === 'email' ? email.trim() !== '' : phone.trim() !== '');
  const tick = (purpose: Purpose, c: Channel, on: boolean): void => setAgreed((a) => ({ ...a, [purpose]: on ? a[purpose].concat([c]) : a[purpose].filter((x) => x !== c) }));
  useEffect(() => {
    if (value !== null) return;
    const term = q.trim();
    if (term.length < 2) {
      setFound(null);
      return;
    }
    const ctl = new AbortController();
    const h = setTimeout(() => {
      setBusy(true);
      void op<{ guests: GuestRow[] }>('guests.find', { q: term, outlet }, { quiet: true, signal: ctl.signal })
        .then((r) => setFound(r.guests))
        .catch(() => setFound([]))
        .finally(() => setBusy(false));
    }, 200);
    return () => {
      clearTimeout(h);
      ctl.abort();
    };
  }, [q, outlet, value]);

  const add = async (): Promise<void> => {
    setError(null);
    setBusy2(true);
    try {
      const r = await op<{ guest: GuestRow }>('guests.upsert', { name, phone, email, outlet, source: 'register' }, { quiet: true });
      for (const purpose of ['feedback', 'marketing'] as Purpose[])
        for (const c of agreed[purpose].filter(reach))
          await op('consent.grant', { guest: r.guest.id, channel: c, purpose, outlet, source: t('gu.consent.at_register'), wording: t(purpose === 'marketing' ? 'gu.consent.q.marketing' : 'gu.consent.q.feedback', { channel: channelLabel(c).toLowerCase() }) }, { quiet: true });
      setAdding(false);
      setName('');
      setPhone('');
      setEmail('');
      setAgreed({ feedback: [], marketing: [] });
      setQ('');
      onChange(r.guest);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy2(false);
    }
  };

  if (value !== null)
    return (
      <div className={cn('flex min-w-0 items-start gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2', className)}>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="ro-wrap min-w-0 text-[14px] font-semibold">{value.name}</span>
            {value.vip && <VipMark />}
          </div>
          <span className="text-[12px] text-[var(--ro-muted)]">{[value.phone, t('gu.visits_n', { n: value.visits }), value.last_visit !== '' ? relDay(value.last_visit) : '', value.points > 0 ? t('gu.points_n', { n: value.points }) : ''].filter((x) => x !== '').join(' · ')}</span>
          <AllergyChips codes={value.allergies.codes} note={value.allergies.note} names={names} size="sm" />
        </div>
        <IconButton icon={X} label={t('gu.take_off')} onClick={() => onChange(null)} />
      </div>
    );

  return (
    <div className={cn('flex min-w-0 flex-col gap-2', className)}>
      <span className="relative flex">
        <Search size={15} aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--ro-muted)]" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} autoFocus={autoFocus} aria-label={t('gu.find_guest')} placeholder={t('gu.find_guest')} className="h-10 ps-8 text-[14px]" />
        {busy && <Spinner className="absolute end-2.5 top-1/2 -translate-y-1/2" />}
      </span>
      {found !== null && found.length > 0 && (
        <ul className="flex flex-col overflow-hidden rounded-[var(--ro-radius)] border border-[var(--ro-line)]" role="listbox" aria-label={t('gu.find_guest')}>
          {found.map((g) => (
            <li key={g.id} className="border-b border-[var(--ro-hair)] last:border-b-0">
              <button type="button" role="option" aria-selected={false} onClick={() => onChange(g)} className="ro-focus ro-row flex min-h-12 w-full min-w-0 items-center gap-2 px-3 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="ro-wrap min-w-0 text-[14px] font-medium">{g.name}</span>
                    {g.vip && <VipMark />}
                  </span>
                  <span className="ro-mono truncate text-[12px] text-[var(--ro-muted)]">{g.phone !== '' ? g.phone : g.email}</span>
                </span>
                <AllergyChips codes={g.allergies.codes} names={names} size="sm" />
                <span className="ro-mono shrink-0 text-[12px] text-[var(--ro-muted)]">{t('gu.visits_n', { n: g.visits })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {found !== null && found.length === 0 && !adding && <span className="px-1 text-[12px] text-[var(--ro-muted)]">{t('gu.no_match')}</span>}
      {adding ? (
        <div className="flex flex-col gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] p-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('gu.name')} placeholder={t('gu.name')} className="h-10 text-[14px]" autoFocus />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" aria-label={t('gu.phone')} placeholder={t('gu.phone')} className="h-10 text-[14px]" />
            <Input value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" aria-label={t('gu.email')} placeholder={t('gu.email')} className="h-10 text-[14px]" />
          </div>
          {(['feedback', 'marketing'] as Purpose[]).map((purpose) => (
            <div key={purpose} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 px-1" role="group" aria-label={t(purpose === 'marketing' ? 'gu.agreed_offers' : 'gu.agreed_feedback')}>
              <span className="ro-label w-20 shrink-0">{t(purpose === 'marketing' ? 'gu.consent.marketing' : 'gu.consent.feedback')}</span>
              {CHANNELS.map((c) => (
                <Checkbox key={c} checked={agreed[purpose].includes(c) && reach(c)} disabled={!reach(c)} onChange={(on) => tick(purpose, c, on)} label={channelLabel(c)} />
              ))}
            </div>
          ))}
          {error !== null && <span className="text-[12px] text-[var(--ro-bad)]">{error}</span>}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setAdding(false)}>{t('ui.cancel')}</Button>
            <Button variant="primary" busy={busy2} disabled={name.trim() === '' && phone.trim() === '' && email.trim() === ''} onClick={() => void add()}>
              {t('gu.add_guest')}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          icon={UserPlus}
          onClick={() => {
            setAdding(true);
            const digits = q.replace(/[^0-9+]/g, '');
            if (digits.length >= 6) setPhone(q);
            else setName(q);
          }}
          className="self-start"
        >
          {t('gu.new')}
        </Button>
      )}
    </div>
  );
}
