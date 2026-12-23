/**
 * A kitchen screen's own settings: its station (chosen on the screen itself
 * on first open), how many columns, and whether chits print as text or as
 * an image (for printers without the fonts of the menu's script). On a
 * paired screen they live in the device's prefs; in the back office in this
 * browser.
 */
import { useState } from 'react';
import { Check, ChefHat, Layers, Wine } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Field, Segmented } from '../ui.tsx';
import { t } from '../../lib/i18n.ts';
import type { KStation, ScreenLayout } from './types.ts';

const COLS = ['0', '1', '2', '3', '4', '5', '6', '8', '10'] as const;

/** Big rows to pick a station: every station first. */
export function StationList({ stations, value, onPick, every = true }: { stations: KStation[]; value: string; onPick: (id: string) => void; every?: boolean | undefined }): React.JSX.Element {
  const rows: { id: string; name: string; icon: typeof ChefHat }[] = [];
  if (every) rows.push({ id: '*', name: t('kitchen.every_station'), icon: Layers });
  for (const s of stations) rows.push({ id: s.id, name: s.name, icon: s.kind === 'bar' ? Wine : ChefHat });
  return (
    <div role="radiogroup" aria-label={t('kitchen.station')} className="flex flex-col gap-2">
      {rows.map((r) => {
        const on = r.id === value;
        return (
          <button
            key={r.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(r.id)}
            className={cn('ro-focus flex min-h-14 w-full items-center gap-3 rounded-[var(--ro-radius)] border px-4 text-start text-[17px] font-semibold transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-active)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}
          >
            <r.icon size={20} strokeWidth={1.9} aria-hidden />
            <span className="ro-wrap min-w-0 flex-1">{r.name}</span>
            {on && <Check size={20} strokeWidth={2.4} aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

export function ScreenDialog({ layout, stations, chits, onSave, onClose, station = true }: { layout: ScreenLayout; stations: KStation[]; chits: boolean; onSave: (l: ScreenLayout) => Promise<void>; onClose: () => void; station?: boolean | undefined }): React.JSX.Element {
  const [l, setL] = useState<ScreenLayout>(layout);
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await onSave(l);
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
      title={t('kitchen.screen')}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {station && (
          <Field label={t('kitchen.station')}>
            <StationList stations={stations} value={l.st === '' ? '*' : l.st} onPick={(id) => setL({ ...l, st: id })} />
          </Field>
        )}
        <Field label={t('kitchen.columns')}>
          <Segmented value={String(l.cols) as (typeof COLS)[number]} onChange={(v) => setL({ ...l, cols: Number(v) })} label={t('kitchen.columns')} options={COLS.map((c) => ({ value: c, label: c === '0' ? t('kitchen.columns_fit') : c }))} className="flex-wrap" />
        </Field>
        {chits && (
          <Field label={t('kitchen.chits')} help={t('kitchen.chits_help')}>
            <Segmented value={l.img === 1 ? 'image' : 'text'} onChange={(v) => setL({ ...l, img: v === 'image' ? 1 : 0 })} label={t('kitchen.chits')} options={[{ value: 'text', label: t('kitchen.chits_text') }, { value: 'image', label: t('kitchen.chits_image') }]} />
          </Field>
        )}
      </div>
    </Dialog>
  );
}
