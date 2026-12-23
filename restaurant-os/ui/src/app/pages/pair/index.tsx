/**
 * Use this browser as a device: type the 6-character code a manager made in
 * Settings, Devices (or open its #/pair/<code> link, the QR code, which fills
 * it in). devices.pair answers the device token, kept in this browser; the
 * device then opens straight into its job.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, MonitorSmartphone } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Notice } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { paired } from '../../lib/auth.tsx';
import type { RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';
import { Welcome, WelcomeTitle } from '../auth/Welcome.tsx';

export const routes: RouteDef[] = [];

/** The characters a pairing code is made of (no 0/O or 1/I mix-ups are made by the server; any letter or digit is typed). */
function cleanCode(v: string): string {
  return v
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

/** Six boxes for a pairing code, typed or pasted; big enough to read across a counter. */
export function CodeBoxes({ value, onChange, onDone, label, invalid, readOnly, size = 'md' }: { value: string; onChange?: ((v: string) => void) | undefined; onDone?: ((v: string) => void) | undefined; label: string; invalid?: boolean | undefined; readOnly?: boolean | undefined; size?: 'md' | 'lg' | undefined }): React.JSX.Element {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (readOnly !== true) ref.current?.focus();
  }, [readOnly]);
  const boxes = (
    <div aria-hidden={readOnly !== true} className="flex justify-center gap-2" dir="ltr">
      {Array.from({ length: 6 }, (_, i) => {
        const ch = value.charAt(i);
        const cur = readOnly !== true && i === value.length;
        return (
          <span key={i} className={cn('ro-mono flex items-center justify-center rounded-[var(--ro-radius-sm)] border bg-[var(--ro-raised)] font-light transition-colors', size === 'lg' ? 'h-16 w-12 text-[32px]' : 'h-14 w-11 text-[26px]', invalid === true ? 'border-[var(--ro-bad)]' : cur ? 'border-[var(--ro-ink)]' : 'border-[var(--ro-line)]')}>
            {ch}
          </span>
        );
      })}
    </div>
  );
  if (readOnly === true)
    return (
      <div role="img" aria-label={`${label}: ${value.split('').join(' ')}`}>
        {boxes}
      </div>
    );
  return (
    <div className="relative" onClick={() => ref.current?.focus()}>
      <input
        ref={ref}
        value={value}
        aria-label={label}
        aria-invalid={invalid === true}
        autoComplete="one-time-code"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={6}
        onChange={(e) => {
          const v = cleanCode(e.target.value);
          onChange?.(v);
          if (v.length === 6) onDone?.(v);
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
      {boxes}
    </div>
  );
}

export function PairPage({ code: initial }: { code: string }): React.JSX.Element {
  const [code, setCode] = useState(cleanCode(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pair = async (c: string): Promise<void> => {
    if (c.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ device_token: string }>('devices.pair', { code: c }, { quiet: true });
      navigate('/');
      await paired(r.device_token);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Welcome>
      <button type="button" onClick={() => navigate('/')} className="ro-focus ro-tap -ms-1 mb-3 inline-flex h-7 items-center gap-1 rounded-[var(--ro-radius-sm)] px-1 text-[12px] font-medium text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
        <ArrowLeft size={13} aria-hidden className="rtl:-scale-x-100" />
        {t('ui.back')}
      </button>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void pair(code);
        }}
      >
        <div className="flex items-center gap-2">
          <MonitorSmartphone size={16} aria-hidden />
          <WelcomeTitle>{t('pair.title')}</WelcomeTitle>
        </div>
        <CodeBoxes value={code} onChange={(v) => (setCode(v), setError(null))} label={t('pair.code')} invalid={error !== null} size="lg" />
        {error !== null && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" variant="primary" size="lg" icon={MonitorSmartphone} busy={busy} disabled={code.length !== 6} className="w-full">
          {t('pair.submit')}
        </Button>
      </form>
    </Welcome>
  );
}
