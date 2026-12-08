/**
 * A staff PIN on the keypad: dots for the digits typed (4 to 6), a shake on
 * a wrong PIN, the server's words under the dots, and the keys. The sixth
 * digit sends at once; a shorter PIN goes with the pad's OK key (touch
 * screens have no Enter) or the keyboard's Enter.
 *
 *   const pad = usePinPad(async (pin) => { await op(...); });   // throw to shake
 *   <PinPad pad={pad} />
 */
import { useCallback, useState } from 'react';
import { cn } from '../../../kit/index.ts';
import { errCode, errMessage, toOpError } from '../../lib/api.ts';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { Keypad } from './Keypad.tsx';
import type { KeypadKey } from './Keypad.tsx';

export interface PinPadState {
  pin: string;
  message: string;
  shake: boolean;
  busy: boolean;
  /** Enough digits typed to send (the OK key lights up). */
  ready: boolean;
  /** 'HH:MM' style time the person is locked until (five wrong PINs), else ''. */
  lockedUntil: string;
  onKey: (k: KeypadKey) => void;
  submit: () => void;
  /** Show a message and shake (a check made outside the pad failed). */
  fail: (message: string) => void;
  clear: () => void;
}

/** The PIN pad's state. `send` gets the PIN; throwing (an OpError) shakes and shows the error. */
export function usePinPad(send: (pin: string) => Promise<void>, opts: { min?: number | undefined; max?: number | undefined; disabled?: boolean | undefined } = {}): PinPadState {
  const min = opts.min ?? 4;
  const max = opts.max ?? 6;
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lockedUntil, setLockedUntil] = useState('');

  const fail = useCallback((m: string) => {
    setMessage(m);
    setShake(true);
    setPin('');
    window.setTimeout(() => setShake(false), 260);
  }, []);

  const go = useCallback(
    async (value: string): Promise<void> => {
      if (value.length < min || busy || opts.disabled === true) return;
      setBusy(true);
      try {
        await send(value);
        setPin('');
        setMessage('');
        setLockedUntil('');
      } catch (e) {
        if (errCode(e) === 'aborted') {
          setPin('');
          return;
        }
        const err = toOpError(e);
        if (err.code === 'pin_locked') {
          const until = typeof err.data['until'] === 'string' ? (err.data['until'] as string) : '';
          setLockedUntil(until);
          fail(until !== '' ? t('device.locked_until', { time: time(until) }) : errMessage(e));
        } else fail(errMessage(e));
      } finally {
        setBusy(false);
      }
    },
    [min, busy, send, fail, opts.disabled],
  );

  const onKey = useCallback(
    (k: KeypadKey): void => {
      if (busy) return;
      if (k === 'back') {
        setPin(pin.slice(0, -1));
        return;
      }
      if (k === '.' || k === '00' || pin.length >= max) return;
      if (lockedUntil === '') setMessage('');
      const next = pin + k;
      setPin(next);
      if (next.length === max) void go(next);
    },
    [busy, pin, max, go, lockedUntil],
  );

  return { pin, message, shake, busy, ready: pin.length >= min && !busy && opts.disabled !== true, lockedUntil, onKey, submit: () => void go(pin), fail, clear: () => setPin('') };
}

/** The dots: one per digit typed (at least `length`), filled as typed; they shake on a wrong PIN. */
export function PinDots({ filled, length = 4, shake, label }: { filled: number; length?: number | undefined; shake: boolean; label: string }): React.JSX.Element {
  const n = Math.max(length, filled);
  return (
    <div role="status" aria-label={label} className={cn('flex h-6 items-center justify-center gap-3', shake && 'ro-shake')} dir="ltr">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={cn('size-3.5 rounded-full border transition-colors duration-150', i < filled ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)]' : 'border-[var(--ro-line-2)] bg-transparent')} />
      ))}
    </div>
  );
}

/** The whole pad: dots, the message line, the keys. */
export function PinPad({ pad, size = 'lg', className }: { pad: PinPadState; size?: 'md' | 'lg' | undefined; className?: string | undefined }): React.JSX.Element {
  return (
    <div className={cn('flex w-full flex-col items-center gap-3', className)}>
      <PinDots filled={pad.pin.length} shake={pad.shake} label={t('device.pin_digits', { n: pad.pin.length })} />
      <p className={cn('min-h-4 text-center text-[13px] font-medium leading-4', pad.message !== '' ? 'text-[var(--ro-bad)]' : 'text-transparent')} role="alert">
        {pad.message !== '' ? pad.message : ' '}
      </p>
      <Keypad onKey={pad.onKey} onEnter={pad.submit} ok={{ onOk: pad.submit, disabled: !pad.ready }} size={size} className="w-full" />
    </div>
  );
}
