/**
 * The register's small dialogs: a number on the keypad (guests, seat,
 * quantity, an amount), a line of text (a note, a tab name), a choice from
 * a list (a reason, a server, a check, a table), a discount, how to split,
 * a guest's allergy, and the guest on the check. Each is a real dialog: a
 * heading, the fields, Cancel and a labelled primary button.
 */
import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Percent, ShieldAlert, Tag as TagIcon } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Checkbox, Dialog, Field, Input, MoneyInput, Notice, Segmented, Textarea, toast } from '../ui.tsx';
import { GuestPicker } from '../guests/GuestPicker.tsx';
import type { GuestRow } from '../guests/types.ts';
import { errMessage, op } from '../../lib/api.ts';
import { Keypad, NO_ENTRY, pressEntry } from '../device/Keypad.tsx';
import type { AmountEntry } from '../device/Keypad.tsx';
import type { KeypadKey } from '../device/Keypad.tsx';
import { exponent, formatMoney, parseDecimal } from '../../lib/money.ts';
import { t } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import type { Allergy, CheckView, Preset } from './types.ts';

/** A whole number on the keypad, with quick picks (guests 1 to 8). */
export function NumberDialog({ open, title, initial, quick, min = 0, max = 999, ok, onClose, onDone }: { open: boolean; title: string; initial: number; quick?: number[] | undefined; min?: number | undefined; max?: number | undefined; ok: string; onClose: () => void; onDone: (n: number) => void }): React.JSX.Element | null {
  const [n, setN] = useState(initial);
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    if (open) {
      setN(initial);
      setFresh(true);
    }
  }, [open, initial]);
  const key = (k: KeypadKey): void => {
    if (k === 'back') setN((v) => Math.floor(v / 10));
    else if (k !== '.' && k !== '00') setN((v) => Math.min(max, (fresh ? 0 : v) * 10 + Number(k)));
    setFresh(false);
  };
  const valid = n >= min && n <= max;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      width={360}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" disabled={!valid} onClick={() => onDone(n)}>
            {ok}
          </Button>
        </>
      }
    >
      <div className="ro-mono ro-num mb-3 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-3 py-2 text-end text-[26px] font-light">{n}</div>
      {quick !== undefined && (
        <div className="mb-3 grid grid-cols-4 gap-2">
          {quick.map((q) => (
            <button key={q} type="button" onClick={() => onDone(q)} className={cn('ro-focus ro-tap ro-press ro-mono h-12 rounded-[var(--ro-radius-sm)] border text-[18px] transition-colors hover:bg-[var(--ro-hover)]', q === n ? 'border-[var(--ro-ink)] bg-[var(--ro-active)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)]')}>
              {q}
            </button>
          ))}
        </div>
      )}
      <Keypad onKey={key} onEnter={() => valid && onDone(n)} size="md" />
    </Dialog>
  );
}

/** An amount in minor units on the keypad (till style: digits fill from the right; a decimal mark typed on a keyboard writes it out). */
export function AmountDialog({ open, title, initial, currency, ok, onClose, onDone }: { open: boolean; title: string; initial: number; currency: string; ok: string; onClose: () => void; onDone: (minor: number) => void }): React.JSX.Element | null {
  const [v, setV] = useState(initial);
  const [fresh, setFresh] = useState(true);
  const entry = useRef<AmountEntry>(NO_ENTRY);
  useEffect(() => {
    if (open) {
      setV(initial);
      setFresh(true);
    }
  }, [open, initial]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      width={360}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" disabled={v <= 0} onClick={() => onDone(v)}>
            {ok}
          </Button>
        </>
      }
    >
      <div className="ro-mono ro-num mb-3 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-3 py-2 text-end text-[26px] font-light">{formatMoney(v, currency)}</div>
      <Keypad
        onKey={(k) => {
          entry.current = pressEntry(fresh ? NO_ENTRY : entry.current, k, exponent(currency));
          setV(entry.current.minor);
          setFresh(false);
        }}
        extra="00"
        onEnter={() => v > 0 && onDone(v)}
        size="md"
      />
    </Dialog>
  );
}

/** A line of text (a kitchen note, a tab or guest name). */
export function TextDialog({ open, title, label, initial, ok, multiline, required, onClose, onDone }: { open: boolean; title: string; label: string; initial: string; ok: string; multiline?: boolean | undefined; required?: boolean | undefined; onClose: () => void; onDone: (v: string) => void }): React.JSX.Element | null {
  const [v, setV] = useState(initial);
  useEffect(() => {
    if (open) setV(initial);
  }, [open, initial]);
  const valid = required !== true || v.trim() !== '';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" disabled={!valid} onClick={() => onDone(v.trim())}>
            {ok}
          </Button>
        </>
      }
    >
      <Field label={label}>
        {multiline === true ? (
          <Textarea value={v} onChange={(e) => setV(e.target.value)} autoFocus maxLength={300} />
        ) : (
          <Input
            value={v}
            autoFocus
            maxLength={120}
            aria-label={label}
            onChange={(e) => setV(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && valid) onDone(v.trim());
            }}
          />
        )}
      </Field>
    </Dialog>
  );
}

export interface Choice {
  value: string;
  label: string;
  sub?: string | undefined;
  icon?: LucideIcon | undefined;
  disabled?: boolean | undefined;
}

/** One pick from a list of big rows (a reason, a server, a check, a table). */
export function ChoiceDialog({ open, title, choices, onClose, onPick, columns = 1 }: { open: boolean; title: string; choices: Choice[]; onClose: () => void; onPick: (v: string) => void; columns?: 1 | 2 | 3 | undefined }): React.JSX.Element | null {
  return (
    <Dialog open={open} onClose={onClose} title={title} width={columns === 1 ? 420 : 560} footer={<Button onClick={onClose}>{t('ui.cancel')}</Button>}>
      <div className={cn('grid gap-2', columns === 2 && 'sm:grid-cols-2', columns === 3 && 'grid-cols-2 sm:grid-cols-3')}>
        {choices.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.value}
              type="button"
              disabled={c.disabled}
              onClick={() => onPick(c.value)}
              className="ro-focus ro-tap ro-row group flex min-h-12 w-full min-w-0 items-center gap-3 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2 text-start transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)] disabled:cursor-default disabled:opacity-45"
            >
              {Icon !== undefined && <Icon size={16} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />}
              <span className="min-w-0 flex-1">
                <span className="ro-wrap block text-[14px] font-medium">{c.label}</span>
                {c.sub !== undefined && c.sub !== '' && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{c.sub}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}

export type DiscountPick = { preset: string } | { kind: 'pct'; value: number } | { kind: 'amount'; amount_minor: number };

/** A discount: a preset, or a percentage, or an amount. */
export function DiscountDialog({ open, title, presets, currency, scope, onClose, onDone }: { open: boolean; title: string; presets: Preset[]; currency: string; scope: 'line' | 'check'; onClose: () => void; onDone: (d: DiscountPick) => void }): React.JSX.Element | null {
  const [kind, setKind] = useState<'pct' | 'amount'>('pct');
  const [pct, setPct] = useState('');
  const [amt, setAmt] = useState<number | null>(null);
  useEffect(() => {
    if (open) {
      setKind('pct');
      setPct('');
      setAmt(null);
    }
  }, [open]);
  const usable = presets.filter((p) => p.kind !== 'comp' && (p.scope === scope || scope === 'line'));
  // "12.5" and "12,5" alike, whatever the locale.
  const pctNum = parseDecimal(pct, 2) ?? Number.NaN;
  const valid = kind === 'pct' ? pct !== '' && Number.isFinite(pctNum) && pctNum > 0 && pctNum <= 100 : amt !== null && amt > 0;
  const custom = (): void => {
    if (!valid) return;
    onDone(kind === 'pct' ? { kind: 'pct', value: Math.round(pctNum * 100) / 100 } : { kind: 'amount', amount_minor: amt ?? 0 });
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" disabled={!valid} onClick={custom}>
            {t('register.apply_discount')}
          </Button>
        </>
      }
    >
      {usable.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-2">
          {usable.map((p) => (
            <button key={p.id} type="button" onClick={() => onDone({ preset: p.id })} className="ro-focus ro-tap ro-press flex min-h-12 min-w-0 items-center gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2 text-start text-[14px] font-medium transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]">
              <TagIcon size={15} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
              <span className="ro-wrap min-w-0 flex-1">{p.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-3">
        <Segmented
          value={kind}
          onChange={setKind}
          label={t('register.discount_kind')}
          options={[
            { value: 'pct', label: t('register.percent'), icon: Percent },
            { value: 'amount', label: t('register.amount') },
          ]}
        />
        {kind === 'pct' ? (
          <Field label={t('register.percent_off')} unit="%">
            <Input value={pct} inputMode="decimal" aria-label={t('register.percent_off')} onChange={(e) => setPct(e.target.value)} className="ro-mono text-end" />
          </Field>
        ) : (
          <Field label={t('register.amount_off')}>
            <MoneyInput value={amt} onChange={setAmt} currency={currency} label={t('register.amount_off')} />
          </Field>
        )}
      </div>
    </Dialog>
  );
}

/**
 * A guest's allergy: the allergens of the outlet's list as toggles and a
 * free note ("no sesame oil"). Save marks it; Remove clears a mark. The
 * kitchen shows it in red on every ticket of the food it covers. With a
 * guest on the check (`guestName`) the whole check's mark is for this visit;
 * "Save to <guest>" (off until ticked) also keeps it on their profile.
 */
export function AllergyDialog({ open, title, allergens, initial, guestName = '', onClose, onDone }: { open: boolean; title: string; allergens: { code: string; name: string }[]; initial: Allergy | null; guestName?: string | undefined; onClose: () => void; onDone: (a: Allergy, toGuest?: boolean) => void }): React.JSX.Element | null {
  const [codes, setCodes] = useState<string[]>(initial?.codes ?? []);
  const [note, setNote] = useState(initial?.note ?? '');
  const [toGuest, setToGuest] = useState(false);
  useEffect(() => {
    if (open) {
      setCodes(initial?.codes ?? []);
      setNote(initial?.note ?? '');
      setToGuest(false);
    }
  }, [open, initial]);
  const marked = initial !== null && (initial.codes.length > 0 || initial.note !== '');
  const empty = codes.length === 0 && note.trim() === '';
  const toggle = (c: string): void => setCodes((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <ShieldAlert size={16} aria-hidden className="shrink-0 text-[var(--ro-bad)]" />
          {title}
        </span>
      }
      width={520}
      footer={
        <>
          {marked && (
            <Button variant="danger" onClick={() => onDone({ codes: [], note: '' }, toGuest)} className="me-auto">
              {t('register.allergy_remove')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" disabled={empty} onClick={() => onDone({ codes, note: note.trim() }, toGuest)}>
            {t('register.allergy_save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div role="group" aria-label={t('register.allergens')} className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {allergens.map((a) => {
            const on = codes.includes(a.code);
            return (
              <button
                key={a.code}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(a.code)}
                className={cn('ro-focus ro-tap flex min-h-11 items-center gap-1.5 rounded-[var(--ro-radius-sm)] border px-2.5 py-1.5 text-start text-[13px] font-medium leading-4 transition-colors', on ? 'border-[var(--ro-bad)] bg-[var(--ro-bad)] text-[var(--ro-page)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}
              >
                {on && <ShieldAlert size={14} strokeWidth={2.2} aria-hidden className="shrink-0" />}
                <span className="ro-wrap min-w-0">{allergenName(a.code, a.name)}</span>
              </button>
            );
          })}
        </div>
        <Field label={t('register.allergy_note')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} />
        </Field>
        {guestName !== '' && <Checkbox checked={toGuest} onChange={setToGuest} label={t('register.allergy_to_guest', { name: guestName })} />}
      </div>
    </Dialog>
  );
}

/**
 * The guest on a check: find them by phone or name, or add them with what
 * they agree to (GuestPicker); a tap puts them on the check (guests.attach),
 * the cross takes them off. Their allergies mark the whole check by
 * themselves (the kitchen sees them in red).
 */
export function GuestDialog({ open, check, outlet, onClose, onDone }: { open: boolean; check: CheckView | null; outlet: string; onClose: () => void; onDone: (v: CheckView) => void }): React.JSX.Element | null {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) setError(null);
  }, [open]);
  const attach = async (g: GuestRow | null): Promise<void> => {
    if (check === null) return;
    setError(null);
    try {
      const r = await op<{ check_view: CheckView }>('guests.attach', { check: check.id, guest: g !== null ? g.id : '' }, { quiet: true });
      toast.success(g !== null ? t('register.guest_on', { name: g.name }) : t('register.guest_off'));
      onDone(r.check_view);
    } catch (err) {
      setError(errMessage(err));
    }
  };
  const has = check !== null && check.guest_profile !== null;
  return (
    <Dialog open={open} onClose={onClose} title={t('register.guest')} width={520} footer={<Button onClick={onClose}>{has ? t('ui.done') : t('ui.cancel')}</Button>}>
      <div className="flex flex-col gap-3">
        {check !== null && <GuestPicker outlet={outlet} value={check.guest_profile} onChange={(g) => void attach(g)} autoFocus />}
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}
