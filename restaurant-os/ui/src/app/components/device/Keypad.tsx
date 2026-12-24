/**
 * The touch keypad: big keys for hurried, wet fingers (56 to 64px), with the
 * physical keyboard working too (digits, Backspace, Enter). Used for PINs,
 * and by modules for cash, prices, quantities and counts.
 *
 *   <Keypad onKey={(k) => ...} onEnter={submit} />
 *   <Keypad onKey={...} onEnter={submit} ok={{ onOk: submit, disabled }} />   // an OK key in the free cell (PINs)
 *   const next = pressAmount(minor, key);        // calculator-style amounts in minor units
 *   const entry = pressEntry(entry, key, 2);     // the same, and a decimal mark typed on a keyboard ("14.9", "14,90")
 *
 * Only the newest keypad on screen listens to the keyboard (an approval pad
 * over the register gets the keys, not the register under it).
 */
import { useEffect, useRef } from 'react';
import { Check, Delete } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '00' | 'back';

const stack: number[] = [];
let nextId = 1;

/**
 * `ok`: an OK key in the bottom-left cell (when `extra` leaves it free) that sends what was typed,
 * so a touch-only screen needs no keyboard Enter (PINs of 4 or 5 digits).
 */
export function Keypad({ onKey, extra = 'none', onEnter, ok, keyboard = true, size = 'lg', className }: { onKey: (k: KeypadKey) => void; extra?: '.' | '00' | 'none' | undefined; onEnter?: (() => void) | undefined; ok?: { onOk: () => void; disabled?: boolean | undefined } | undefined; keyboard?: boolean | undefined; size?: 'md' | 'lg' | undefined; className?: string | undefined }): React.JSX.Element {
  const handlers = useRef({ onKey, onEnter, extra });
  handlers.current = { onKey, onEnter, extra };
  useEffect(() => {
    if (!keyboard) return;
    const id = nextId++;
    stack.push(id);
    const onDown = (e: KeyboardEvent): void => {
      if (stack[stack.length - 1] !== id) return;
      const tg = e.target as HTMLElement | null;
      if (tg !== null && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { onKey: key, onEnter: enter, extra: ex } = handlers.current;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        key(e.key as KeypadKey);
      } else if ((e.key === '.' || e.key === ',' || e.key === 'Decimal') && ex !== 'none') {
        // Either decimal mark, whatever the locale: amounts read "14.90" and "14,90" alike.
        e.preventDefault();
        key('.');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        key('back');
      } else if (e.key === 'Enter' && enter !== undefined) {
        e.preventDefault();
        enter();
      }
    };
    window.addEventListener('keydown', onDown);
    return () => {
      window.removeEventListener('keydown', onDown);
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [keyboard]);
  const keys: (KeypadKey | null)[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', extra === 'none' ? null : extra, '0', 'back'];
  return (
    <div className={cn('grid grid-cols-3 gap-2', className)} dir="ltr">
      {keys.map((k, i) =>
        k === null ? (
          ok !== undefined ? (
            <button
              key="ok"
              type="button"
              aria-label={t('device.ok')}
              disabled={ok.disabled === true}
              onClick={ok.onOk}
              className={cn(
                'ro-focus ro-press flex items-center justify-center gap-1.5 rounded-[var(--ro-radius)] border font-semibold transition-colors disabled:cursor-default',
                // A key like the others (a dialog's own footer keeps the one primary button), plain until enough digits are typed.
                ok.disabled === true ? 'border-[var(--ro-line)] bg-[var(--ro-sunk)] text-[var(--ro-muted)]' : 'border-[var(--ro-line-2)] bg-[var(--ro-raised)] text-[var(--ro-ink)] hover:border-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)] active:bg-[var(--ro-active)]',
                size === 'lg' ? 'h-16 text-[18px]' : 'h-14 text-[16px]',
              )}
            >
              <Check size={size === 'lg' ? 22 : 18} strokeWidth={2} aria-hidden />
              {t('device.ok')}
            </button>
          ) : (
            <span key={i} aria-hidden />
          )
        ) : (
          <button
            key={k}
            type="button"
            aria-label={k === 'back' ? t('device.delete_digit') : k}
            onClick={() => onKey(k)}
            className={cn(
              'ro-focus ro-press ro-mono flex items-center justify-center rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink)] transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)] active:bg-[var(--ro-active)]',
              size === 'lg' ? 'h-16 text-[26px] font-light' : 'h-14 text-[22px] font-light',
            )}
          >
            {k === 'back' ? <Delete size={size === 'lg' ? 24 : 20} strokeWidth={1.7} aria-hidden /> : k}
          </button>
        ),
      )}
    </div>
  );
}

/**
 * Typing an amount on the keypad: digits fill from the right like a till
 * ("1", "12", "1.25" for cents), so nobody has to find a decimal point.
 * Returns minor units.
 */
export function pressAmount(current: number, key: KeypadKey, max = 99999999999): number {
  if (key === 'back') return Math.floor(current / 10);
  if (key === '.') return current;
  if (key === '00') {
    const next = current * 100;
    return next > max ? current : next;
  }
  const next = current * 10 + Number(key);
  return next > max ? current : next;
}

/** An amount being typed: minor units, and the decimals typed after a decimal mark (null: none typed yet). */
export interface AmountEntry {
  minor: number;
  frac: number | null;
}

export const NO_ENTRY: AmountEntry = { minor: 0, frac: null };

/**
 * Typing an amount: digits fill from the right like a till ("1", "12", "1.25"
 * for cents) until a decimal mark is typed ("." or "," on a keyboard, either
 * one in any locale); then the digits so far are whole units and at most the
 * currency's `decimals` follow: "14.9", "14.90" and "14,90" are all 14.90
 * (JPY: "1490" is 1,490 and nothing follows a mark).
 */
export function pressEntry(e: AmountEntry, key: KeypadKey, decimals: number, max = 99999999999): AmountEntry {
  const unit = 10 ** decimals;
  if (key === '.') return e.frac !== null ? e : { minor: Math.min(max, e.minor * unit), frac: 0 };
  if (key === 'back') {
    if (e.frac === null) return { minor: Math.floor(e.minor / 10), frac: null };
    if (e.frac === 0) return { minor: Math.floor(e.minor / unit / 10) * unit, frac: 0 };
    const place = 10 ** (decimals - e.frac);
    return { minor: e.minor - (Math.floor(e.minor / place) % 10) * place, frac: e.frac - 1 };
  }
  let out = e;
  for (const d of key === '00' ? ['0', '0'] : [key]) {
    if (out.frac === null) {
      const next = out.minor * 10 + Number(d);
      if (next <= max) out = { minor: next, frac: null };
    } else if (out.frac < decimals) out = { minor: out.minor + Number(d) * 10 ** (decimals - out.frac - 1), frac: out.frac + 1 };
  }
  return out;
}
