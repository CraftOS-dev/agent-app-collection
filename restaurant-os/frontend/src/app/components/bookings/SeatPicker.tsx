/**
 * Seat a party at tables now, from a list (the back office; the host stand
 * seats on the floor itself). The booking's own tables come first and are
 * chosen already when free, so seating is one tap; any free table can be
 * added for a party that needs two. Seating opens the check through the
 * booking (or the waitlist party) and hands it to the table section's server.
 */
import { useEffect, useMemo, useState } from 'react';
import { Armchair, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { act } from '../../lib/live.ts';
import { useFloor } from '../floor/useFloor.ts';
import type { LiveLayer } from '../floor/types.ts';
import { Button, Dialog, Loading, toast } from '../ui.tsx';
import type { Seated } from './types.ts';
import { BOOKING_READS } from './types.ts';
import { handToSection } from './util.tsx';

export interface SeatTarget {
  kind: 'booking' | 'wait';
  id: string;
  name: string;
  party: number;
  tables: string[];
}

/** A table a party can sit at now: no open check, not blocked. */
export function seatable(l: LiveLayer): boolean {
  return (l.kind === 'table' || l.kind === 'bar_seat') && (l.check === null || l.check === undefined) && l.state !== 'blocked';
}

/** Seat a booking or a waitlist party at tables; answers what was seated (null when refused). */
export async function seatAt(target: SeatTarget, tables: string[], sections: { id: string; tables: string[]; staff: string; active: boolean }[] | null): Promise<Seated | null> {
  const out = await act<Seated>(
    [],
    async () => {
      const r = target.kind === 'booking' ? await op<Seated>('bookings.seat', { booking: target.id, tables }) : await op<{ booking: Seated['booking']; check: Seated['check'] }>('waitlist.seat', { entry: target.id, tables });
      await handToSection(r, sections);
      return r;
    },
    [...BOOKING_READS, 'check_lines'],
  );
  if (out !== null) toast.success(t('bk.seated_ok', { name: target.name, tables: out.booking.table_labels.join(' + ') }));
  return out;
}

export function SeatPicker({ open, onClose, outlet, target, touch, onSeated }: { open: boolean; onClose: () => void; outlet: string; target: SeatTarget | null; touch?: boolean | undefined; onSeated?: ((s: Seated) => void) | undefined }): React.JSX.Element | null {
  const live = useFloor(outlet);
  const floor = live.data;
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const tables = useMemo(() => (floor?.items ?? []).filter((l) => l.kind === 'table' || l.kind === 'bar_seat'), [floor]);
  useEffect(() => {
    if (!open || target === null || floor === null) return;
    const mine = target.tables.filter((id) => {
      const l = tables.find((x) => x.id === id);
      return l !== undefined && seatable(l);
    });
    setPick(mine.length === target.tables.length && mine.length > 0 ? mine : []);
    setBusy(false);
    // Only when the dialog opens for a party.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target?.id, floor === null]);
  if (!open || target === null) return null;
  const areas = floor?.areas ?? [];
  const seats = pick.reduce((n, id) => n + (tables.find((x) => x.id === id)?.seats ?? 0), 0);
  const label = pick.map((id) => tables.find((x) => x.id === id)?.label ?? '').join(' + ');
  const go = async (): Promise<void> => {
    if (pick.length === 0) return;
    setBusy(true);
    const r = await seatAt(target, pick, floor?.sections ?? null);
    setBusy(false);
    if (r !== null) {
      onSeated?.(r);
      onClose();
    }
  };
  const tile = (l: LiveLayer): React.JSX.Element => {
    const ok = seatable(l);
    const on = pick.includes(l.id);
    const mine = target.tables.includes(l.id);
    return (
      <button
        key={l.id}
        type="button"
        data-seat={l.label}
        disabled={!ok}
        aria-pressed={on}
        onClick={() => setPick((p) => (on ? p.filter((x) => x !== l.id) : [...p, l.id]))}
        className={cn('ro-focus ro-tap-sq flex flex-col items-center justify-center rounded-[var(--ro-radius-sm)] border px-2 transition-colors disabled:cursor-default disabled:opacity-35', touch === true ? 'h-16 min-w-[72px]' : 'h-14 min-w-[64px]', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : mine ? 'border-2 border-dashed border-[var(--ro-ink-2)] bg-[var(--ro-raised)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}
      >
        <span className="text-[14px] font-semibold">{l.label}</span>
        <span className="ro-mono ro-num flex items-center gap-0.5 text-[11px] opacity-80">
          <Users size={10} aria-hidden />
          {l.seats}
        </span>
      </button>
    );
  };
  const size = touch === true ? 'lg' : 'md';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('bk.seat_who', { name: target.name, n: target.party })}
      width={560}
      footer={
        <>
          <Button size={size} onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button size={size} variant="primary" icon={Armchair} busy={busy} disabled={pick.length === 0} onClick={() => void go()}>
            {pick.length > 0 ? t('bk.seat_at', { tables: label }) : t('bk.seat')}
          </Button>
        </>
      }
    >
      {floor === null ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-3">
          {areas.map((a) => {
            const here = tables.filter((l) => l.area === a.id);
            if (here.length === 0) return null;
            return (
              <div key={a.id} className="flex flex-col gap-1.5">
                <span className="ro-label">{a.name}</span>
                <div className="flex flex-wrap gap-1.5">{here.map(tile)}</div>
              </div>
            );
          })}
          {pick.length > 0 && seats < target.party && <div className="text-[12px] text-[var(--ro-warn)]">{t('bk.seats_short', { seats, n: target.party })}</div>}
        </div>
      )}
    </Dialog>
  );
}

/**
 * Seating from a list or a sheet: a booking whose tables are free sits there
 * in one tap; otherwise (or a waitlist party) the picker opens.
 */
export function useSeating(outlet: string, touch?: boolean | undefined): { seatBooking: (b: { id: string; name: string; party: number; tables: string[] }) => Promise<void>; seatWait: (w: { id: string; name: string; party: number; table: string }) => void; element: React.JSX.Element } {
  const floor = useFloor(outlet);
  const [target, setTarget] = useState<SeatTarget | null>(null);
  const seatBooking = async (b: { id: string; name: string; party: number; tables: string[] }): Promise<void> => {
    const items = floor.data?.items ?? [];
    const free = b.tables.length > 0 && b.tables.every((id) => {
      const l = items.find((x) => x.id === id);
      return l !== undefined && seatable(l);
    });
    const tg: SeatTarget = { kind: 'booking', id: b.id, name: b.name, party: b.party, tables: b.tables };
    if (free) await seatAt(tg, b.tables, floor.data?.sections ?? null);
    else setTarget(tg);
  };
  const seatWait = (w: { id: string; name: string; party: number; table: string }): void => setTarget({ kind: 'wait', id: w.id, name: w.name, party: w.party, tables: w.table !== '' ? [w.table] : [] });
  return { seatBooking, seatWait, element: <SeatPicker open={target !== null} onClose={() => setTarget(null)} outlet={outlet} target={target} touch={touch} /> };
}
