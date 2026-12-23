/**
 * A walk-in at the stand: how many, then either the free table now (one tap
 * seats them there) or a quote for the waitlist (the suggested one chosen
 * already; name and phone for the table-ready text).
 */
import { useEffect, useState } from 'react';
import { Armchair, ListPlus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { act, useOp } from '../../lib/live.ts';
import { useFloor } from '../floor/useFloor.ts';
import { Button, Dialog, Field, Input, Notice, Spinner, toast } from '../ui.tsx';
import { PartyPicker } from './BookingDialog.tsx';
import type { Quote, Seated } from './types.ts';
import { BOOKING_READS } from './types.ts';
import { handToSection } from './util.tsx';

const QUOTES = [5, 10, 15, 20, 30, 45, 60];

export function WaitDialog({ open, onClose, outlet, touch, onSeated }: { open: boolean; onClose: () => void; outlet: string; touch?: boolean | undefined; onSeated?: ((s: Seated) => void) | undefined }): React.JSX.Element | null {
  const [party, setParty] = useState(2);
  const [quote, setQuote] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [nameErr, setNameErr] = useState(false);
  const floor = useFloor(outlet);
  const q = useOp<Quote>('waitlist.quote', { outlet, party }, BOOKING_READS, { skip: !open, keep: true });
  useEffect(() => {
    if (!open) return;
    setParty(2);
    setName('');
    setPhone('');
    setNote('');
    setQuote(null);
    setBusy(false);
    setNameErr(false);
  }, [open]);
  useEffect(() => setQuote(null), [party]);
  const suggested = q.data?.quote_min ?? null;
  const chosen = quote ?? suggested ?? 15;
  const ready = q.data !== null && q.data.ready && q.data.table !== '';

  const seatNow = async (): Promise<void> => {
    if (q.data === null) return;
    setBusy(true);
    const r = await act<Seated>(
      [],
      async () => {
        const s = await op<Seated>('bookings.walk-in', { outlet, party, table: q.data?.table ?? '', name: name.trim(), phone: phone.trim() });
        await handToSection(s, floor.data?.sections ?? null);
        return s;
      },
      [...BOOKING_READS, 'check_lines'],
    );
    setBusy(false);
    if (r === null) return;
    toast.success(t('bk.walkin_ok', { n: party, tables: r.booking.table_labels.join(' + ') }));
    onSeated?.(r);
    onClose();
  };
  const addToList = async (): Promise<void> => {
    if (name.trim() === '') {
      setNameErr(true);
      return;
    }
    setBusy(true);
    const r = await act([], () => op('waitlist.add', { outlet, party, name: name.trim(), phone: phone.trim(), quote_min: chosen, note: note.trim() }), BOOKING_READS);
    setBusy(false);
    if (r === null) return;
    toast.success(t('bk.wait.added', { name: name.trim(), n: chosen }));
    onClose();
  };
  const size = touch === true ? 'lg' : 'md';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('bk.walkin')}
      width={520}
      footer={
        <>
          <Button size={size} onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          {ready ? (
            <>
              <Button size={size} icon={ListPlus} onClick={() => void addToList()} disabled={busy}>
                {t('bk.wait.add')}
              </Button>
              <Button size={size} variant="primary" icon={Armchair} busy={busy} onClick={() => void seatNow()}>
                {t('bk.seat_at', { tables: q.data?.table_label ?? '' })}
              </Button>
            </>
          ) : (
            <Button size={size} variant="primary" icon={ListPlus} busy={busy} onClick={() => void addToList()}>
              {t('bk.wait.add')}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('bk.party')}>
          <PartyPicker value={party} onChange={setParty} touch={touch} />
        </Field>
        {q.data === null ? (
          <Spinner />
        ) : ready ? (
          <Notice tone="good">{t('bk.wait.free_now', { table: q.data.table_label })}</Notice>
        ) : (
          <Field label={t('bk.wait.quote')}>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('bk.wait.quote')}>
              {[...new Set([...(suggested !== null && suggested > 0 ? [suggested] : []), ...QUOTES])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={chosen === m} onClick={() => setQuote(m)} className={cn('ro-focus ro-tap-sq ro-mono ro-num inline-flex items-center justify-center gap-1 rounded-[var(--ro-radius-sm)] border px-2.5 font-medium transition-colors', touch === true ? 'h-12 min-w-[64px] text-[15px]' : 'h-8 min-w-[52px] text-[13px]', chosen === m ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : m === suggested ? 'border-[var(--ro-ink-2)] bg-[var(--ro-raised)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
                    {t('bk.min', { n: m })}
                  </button>
                ))}
            </div>
            {suggested === null && <span className="text-[12px] text-[var(--ro-warn)]">{t('bk.wait.no_fit')}</span>}
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('bk.name')} error={nameErr ? t('bk.name_needed') : null}>
            <Input value={name} onChange={(e) => (setName(e.target.value), setNameErr(false))} aria-label={t('bk.name')} autoComplete="off" />
          </Field>
          <Field label={t('bk.phone')} optional>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t('bk.phone')} inputMode="tel" autoComplete="off" />
          </Field>
          <Field label={t('bk.note')} optional className="sm:col-span-2">
            <Input value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('bk.note')} autoComplete="off" />
          </Field>
        </div>
      </div>
    </Dialog>
  );
}
