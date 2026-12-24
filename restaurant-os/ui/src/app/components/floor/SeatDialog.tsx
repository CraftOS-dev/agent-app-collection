/**
 * Seat a party: how many guests, then the table. For a walk-in the best free
 * table that fits is chosen already (tables.suggest: fewest empty seats,
 * walk-in tables first, the least busy section), so seating is one tap;
 * other tables that fit sit beside it. Seating opens the check on the table
 * through the register (checks.open) and gives it to the section's server.
 */
import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, useOp } from '../../lib/live.ts';
import { Button, Dialog, Field, IconButton, Spinner, toast } from '../ui.tsx';
import { FLOOR_READS } from './useFloor.ts';
import type { LiveFloor, LiveLayer, Suggestion } from './types.ts';
import { isSeating } from './types.ts';

interface Opened {
  id: string;
  staff?: string | undefined;
}

export function SeatDialog({ open, onClose, outlet, floor, area, table, touch, onSeated }: { open: boolean; onClose: () => void; outlet: string; floor: LiveFloor; area?: string | undefined; table?: LiveLayer | null | undefined; touch?: boolean | undefined; onSeated?: ((table: string) => void) | undefined }): React.JSX.Element | null {
  const [covers, setCovers] = useState(2);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setCovers(table !== null && table !== undefined ? Math.max(1, Math.min(table.seats || 2, 2)) : 2);
    setPick(null);
    setBusy(false);
  }, [open, table]);
  useEffect(() => setPick(null), [covers]);
  const fixed = table !== null && table !== undefined;
  const sug = useOp<Suggestion>('tables.suggest', { outlet, covers }, FLOOR_READS, { skip: !open || fixed, keep: true });
  const names = useMemo(() => new Map(floor.areas.map((a) => [a.id, a.name])), [floor.areas]);
  const freeAll = useMemo(() => floor.items.filter((l) => isSeating(l) && l.state === 'free').sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })), [floor.items]);
  // Tables of the area on screen come first; another area's only when none here fits.
  const fits = useMemo(() => {
    const list = sug.data?.tables ?? [];
    return [...list.filter((x) => x.area === area), ...list.filter((x) => x.area !== area)];
  }, [sug.data, area]);
  const best = fits[0] ?? null;
  const chosenId = fixed ? table.id : (pick ?? best?.id ?? null);
  const chosen = chosenId !== null ? (floor.items.find((l) => l.id === chosenId) ?? null) : null;
  const choices = fits.length > 0 ? fits.map((f) => f.id) : freeAll.map((l) => l.id);

  const seat = async (): Promise<void> => {
    if (chosen === null) return;
    setBusy(true);
    const sec = floor.sections.find((s) => s.active && s.tables.includes(chosen.id));
    const owner = sec?.staff ?? '';
    const done = await act<Opened>(
      [],
      async () => {
        const r = await op<Opened>('checks.open', { outlet, table: chosen.id, covers, mode: 'dine_in' });
        if (owner !== '' && r.staff !== owner) await op('checks.transfer', { check: r.id, to_staff: owner }, { quiet: true }).catch(() => undefined);
        return r;
      },
      ['checks', 'floor_items'],
    );
    setBusy(false);
    if (done === null) return;
    toast.success(t('service.seated_ok', { label: chosen.label }));
    onSeated?.(chosen.id);
    onClose();
  };

  const size = touch === true ? 'h-12 text-[16px]' : 'h-10 text-[14px]';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={fixed ? t('service.seat_at', { label: table.label }) : t('service.seat_walkin')}
      width={460}
      footer={
        <>
          <Button onClick={onClose} size={touch === true ? 'lg' : 'md'}>
            {t('ui.cancel')}
          </Button>
          <Button variant="primary" size={touch === true ? 'lg' : 'md'} icon={Users} disabled={chosen === null} busy={busy} onClick={() => void seat()}>
            {chosen !== null ? t('service.seat_at', { label: chosen.label }) : t('service.seat')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label={t('service.how_many')}>
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={covers === n}
                onClick={() => setCovers(n)}
                className={cn('ro-focus ro-mono ro-num ro-tap rounded-[var(--ro-radius-sm)] border font-medium transition-colors', size, covers === n ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <IconButton icon={Minus} label={t('service.how_many')} size={touch === true ? 48 : 32} disabled={covers <= 1} onClick={() => setCovers((c) => Math.max(1, c - 1))} />
            <span className="ro-mono ro-num min-w-10 text-center text-[15px]">{covers}</span>
            <IconButton icon={Plus} label={t('service.how_many')} size={touch === true ? 48 : 32} disabled={covers >= 99} onClick={() => setCovers((c) => Math.min(99, c + 1))} />
            <span className="text-[12px] text-[var(--ro-muted)]">{tn('service.covers_n', covers)}</span>
          </div>
        </Field>
        {!fixed && (
          <Field label={t('service.best_table')} error={sug.data !== null && best === null ? (freeAll.length === 0 ? t('service.no_free') : t('service.nothing_fits', { n: covers })) : null}>
            {sug.data === null ? (
              <div className="flex h-14 items-center">
                <Spinner />
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {choices.map((id) => {
                  const l = floor.items.find((x) => x.id === id);
                  if (l === undefined) return null;
                  const on = chosenId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setPick(id)}
                      className={cn('ro-focus ro-tap flex min-w-[84px] flex-col items-start rounded-[var(--ro-radius-sm)] border px-3 py-1.5 text-start transition-colors', touch === true && 'min-h-12', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}
                    >
                      <span className="text-[14px] font-semibold">{l.label}</span>
                      <span className={cn('ro-mono text-[11px]', on ? 'opacity-80' : 'text-[var(--ro-muted)]')}>
                        {[tn('service.seats_n', l.seats), names.get(l.area) ?? ''].filter((x) => x !== '').join(' · ')}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Field>
        )}
      </div>
    </Dialog>
  );
}
