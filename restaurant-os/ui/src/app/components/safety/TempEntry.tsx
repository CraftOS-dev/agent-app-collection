/**
 * Taking a reading at the fridge: a big readout and a touch keypad (with a
 * minus key for freezers; the keyboard works too), checked against the safe
 * band as it is typed. Out of range turns the readout red and asks for the
 * corrective action (preset chips, or the cook's own words) before Save
 * works: the server refuses it otherwise (409 action_needed), so the record
 * always carries what was done.
 */
import { useEffect, useRef, useState } from 'react';
import { Delete, TriangleAlert } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { errCode, errMessage } from '../../lib/api.ts';
import type { OpError } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { Button, Dialog, Input, Notice } from '../ui.tsx';
import { POINT_ICON, fmtTemp, inBand, limitText } from './bits.tsx';
import type { PointKind, Unit } from './types.ts';

export interface Band {
  name: string;
  kind: PointKind;
  min: number | null;
  max: number | null;
  unit: Unit | string;
}

/** The preset corrective actions of a kind of point (codes; the copy is safety.act.<code>). */
export function presetsFor(kind: PointKind | 'check' | 'number'): string[] {
  if (kind === 'hot_hold') return ['reheated', 'adjusted', 'discarded', 'other'];
  if (kind === 'delivery') return ['rejected', 'moved', 'discarded', 'other'];
  if (kind === 'check' || kind === 'number') return ['fixed', 'reported', 'other'];
  if (kind === 'freezer') return ['moved', 'defrost', 'door', 'discarded', 'engineer', 'other'];
  return ['moved', 'adjusted', 'door', 'discarded', 'engineer', 'other'];
}

function plainBand(b: Band): string {
  const u = String(b.unit);
  const f = (v: number): string => `${v}${u !== '' ? ' ' + u : ''}`;
  if (b.min !== null && b.max !== null) return t('safety.limit.between', { min: f(b.min), max: f(b.max) });
  if (b.max !== null) return t('safety.limit.max', { v: f(b.max) });
  if (b.min !== null) return t('safety.limit.min', { v: f(b.min) });
  return '';
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '-', '0', '.'] as const;

function press(cur: string, k: string): string {
  if (k === 'back') return cur.slice(0, -1);
  if (k === '-') return cur.startsWith('-') ? cur.slice(1) : '-' + cur;
  if (k === '.') return cur.includes('.') ? cur : (cur === '' || cur === '-' ? cur + '0' : cur) + '.';
  const next = cur + k;
  const digits = next.replace(/[^0-9]/g, '');
  if (digits.length > 4) return cur;
  if (/\.\d{2,}$/.test(next)) return cur;
  return next;
}

/** The keypad: digits, minus and point in 56 px keys (64 on a coarse pointer). */
export function TempPad({ value, onChange, onEnter }: { value: string; onChange: (v: string) => void; onEnter?: (() => void) | undefined }): React.JSX.Element {
  const ref = useRef({ value, onChange, onEnter });
  ref.current = { value, onChange, onEnter };
  useEffect(() => {
    const onDown = (e: KeyboardEvent): void => {
      const tg = e.target as HTMLElement | null;
      if (tg !== null && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { value: v, onChange: set, onEnter: enter } = ref.current;
      if (/^[0-9]$/.test(e.key) || e.key === '-' || e.key === '.' || e.key === ',') {
        e.preventDefault();
        set(press(v, e.key === ',' ? '.' : e.key));
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        set(press(v, 'back'));
      } else if (e.key === 'Enter' && enter !== undefined) {
        e.preventDefault();
        enter();
      }
    };
    window.addEventListener('keydown', onDown);
    return () => window.removeEventListener('keydown', onDown);
  }, []);
  return (
    <div className="grid grid-cols-4 gap-2" dir="ltr">
      {KEYS.map((k, i) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(press(value, k))}
          className={cn('ro-focus ro-press ro-mono flex h-14 items-center justify-center rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[22px] transition-colors hover:bg-[var(--ro-hover)]', i % 3 === 2 ? 'col-start-3' : '', k === '-' && 'text-[var(--ro-ink-2)]')}
          style={{ gridColumn: (i % 3) + 1 }}
          aria-label={k === '-' ? t('safety.pad.minus') : k === '.' ? t('safety.pad.point') : k}
        >
          {k === '-' ? '±' : k}
        </button>
      ))}
      <button type="button" onClick={() => onChange(press(value, 'back'))} aria-label={t('safety.pad.back')} className="ro-focus ro-press col-start-4 row-span-2 row-start-1 flex items-center justify-center rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] transition-colors hover:bg-[var(--ro-hover)]">
        <Delete size={22} aria-hidden />
      </button>
      <button type="button" onClick={() => onChange('')} aria-label={t('safety.pad.clear')} className="ro-focus ro-press col-start-4 row-span-2 row-start-3 flex items-center justify-center rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[13px] font-medium text-[var(--ro-ink-2)] transition-colors hover:bg-[var(--ro-hover)]">
        {t('safety.pad.clear')}
      </button>
    </div>
  );
}

/** The action chips and the free words of a corrective action. */
export function ActionPicker({ presets, code, text, onCode, onText, tone = 'bad' }: { presets: string[]; code: string; text: string; onCode: (c: string) => void; onText: (s: string) => void; tone?: 'bad' | 'warn' | undefined }): React.JSX.Element {
  return (
    <div className={cn('flex flex-col gap-2 rounded-[var(--ro-radius)] border p-3', tone === 'bad' ? 'border-[var(--ro-bad)] bg-[var(--ro-bad-soft)]' : 'border-[var(--ro-warn)] bg-[var(--ro-warn-soft)]')}>
      <div className="text-[13px] font-semibold">{t('safety.action.what')}</div>
      <div role="radiogroup" aria-label={t('safety.action.what')} className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={code === p} onClick={() => onCode(p)} className={cn('ro-focus min-h-10 rounded-full border px-3.5 text-[13px] transition-colors', code === p ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink)] hover:bg-[var(--ro-hover)]')}>
            {t(`safety.act.${p}`)}
          </button>
        ))}
      </div>
      {code === 'other' && <Input autoFocus value={text} onChange={(e) => onText(e.target.value)} aria-label={t('safety.action.words')} placeholder={t('safety.action.words')} maxLength={500} className="h-11 text-[15px]" />}
    </div>
  );
}

/**
 * The reading dialog. `save(value, action_code, action)` calls the op;
 * a 409 action_needed from the server (limits changed meanwhile) opens the
 * action picker in place.
 */
export function ReadingDialog({ band, title, save, onClose, initial, plain }: { band: Band; title?: string | undefined; save: (value: number, code: string, action: string) => Promise<unknown>; onClose: () => void; initial?: string | undefined; plain?: boolean | undefined }): React.JSX.Element {
  const [v, setV] = useState(initial ?? '');
  const [code, setCode] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forced, setForced] = useState(false);
  const n = v === '' || v === '-' || v.endsWith('.') ? null : Number(v);
  const valid = n !== null && Number.isFinite(n);
  const out = valid && !inBand({ min: band.min, max: band.max }, n);
  const needAction = out || forced;
  const actionOk = !needAction || (code !== '' && (code !== 'other' || text.trim() !== ''));
  const Icon = POINT_ICON[band.kind];
  const unitText = plain === true ? String(band.unit) : `°${String(band.unit).toUpperCase()}`;
  const bandText = plain === true ? plainBand(band) : limitText({ min: band.min, max: band.max, unit: band.unit as Unit });
  const go = async (): Promise<void> => {
    if (!valid || !actionOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      await save(n, needAction && code !== 'other' ? code : needAction ? 'other' : '', needAction && code === 'other' ? text.trim() : '');
      onClose();
    } catch (err) {
      if (errCode(err) === 'action_needed') setForced(true);
      else setError(errMessage(err as OpError));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      width={460}
      title={
        <span className="flex min-w-0 items-center gap-2">
          <Icon size={16} aria-hidden className="shrink-0" />
          <span className="ro-wrap min-w-0">{title ?? band.name}</span>
        </span>
      }
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={!valid || !actionOk} onClick={() => void go()} className="h-11 px-5 text-[14px]">
            {t('safety.reading.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className={cn('flex min-h-[76px] items-center justify-between gap-3 rounded-[var(--ro-radius)] border px-4 py-2 transition-colors duration-150', out ? 'border-[var(--ro-bad)] bg-[var(--ro-bad-soft)]' : 'border-[var(--ro-line)] bg-[var(--ro-sunk)]')}>
          <div className="min-w-0">
            <div className={cn('flex items-center gap-1.5 text-[12px] font-medium', out ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-muted)]')}>
              {out && <TriangleAlert size={13} aria-hidden />}
              {out ? t('safety.reading.out') : bandText}
            </div>
            {out && <div className="text-[12px] text-[var(--ro-bad)]">{bandText}</div>}
          </div>
          <div role="status" aria-live="polite" className={cn('ro-mono ro-num text-end text-[40px] font-light leading-none tracking-tight', out ? 'text-[var(--ro-bad)]' : v === '' ? 'text-[var(--ro-faint)]' : 'text-[var(--ro-ink)]')} dir="ltr">
            {v === '' ? '--' : v}
            {unitText !== '' && <span className="ms-1 text-[20px]">{unitText}</span>}
          </div>
        </div>
        {needAction && <ActionPicker presets={presetsFor(plain === true ? 'number' : band.kind)} code={code} text={text} onCode={setCode} onText={setText} />}
        <TempPad value={v} onChange={(x) => (setV(x), setForced(false))} onEnter={() => void go()} />
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export { fmtTemp };
