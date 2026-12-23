/**
 * FloorLive (phase1-contract 6): the live floor of an outlet for any screen.
 *
 *   <FloorLive outlet={id} mode="pick" onTable={(t) => openTable(t)} />
 *
 * Areas as tabs, status fill, the owner's badge, timers, covers, totals and
 * the course counter, from floor.live with realtime refresh. `mode: 'pick'`
 * only reports taps; `mode: 'manage'` also offers the table actions (seat,
 * move, merge, transfer, print, dirty or clean, block) through the
 * register's operations, and reports "Open check" through onTable.
 * `compact` draws the floor in miniature (names and badges), every tap
 * reported. It scales from a 390 px handheld to a 27 inch screen; touch
 * screens pinch or use the zoom buttons.
 */
import { useMemo, useState } from 'react';
import { cn } from '../../../kit/index.ts';
import { useShell } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { LoadError, Loading, Segmented } from '../ui.tsx';
import { FloorView } from './FloorView.tsx';
import { LiveCanvas } from './LiveCanvas.tsx';
import type { TableTap } from './types.ts';
import { isSeating } from './types.ts';
import { useFloor, useServerNow } from './useFloor.ts';

export interface FloorLiveProps {
  outlet: string;
  area?: string;
  mode: 'pick' | 'manage';
  onTable: (t: { table: string; label: string; check?: string }) => void;
  compact?: boolean;
  /** Inside a panel: the area fits the panel on opening and on resize (the person's own zoom is kept). */
  fit?: boolean;
}

function currencyOf(outlets: { id: string; currency: string }[], id: string): string {
  return outlets.find((o) => o.id === id)?.currency ?? outlets[0]?.currency ?? 'USD';
}

export function FloorLive({ outlet, area, mode, onTable, compact, fit }: FloorLiveProps): React.JSX.Element {
  const shell = useShell();
  const currency = currencyOf(shell.outlets, outlet);
  const tap = (x: TableTap): void => onTable(x.check !== undefined ? { table: x.table, label: x.label, check: x.check } : { table: x.table, label: x.label });
  if (compact === true) return <FloorMini outlet={outlet} area={area} currency={currency} onTable={tap} />;
  return <FloorView outlet={outlet} currency={currency} mode={mode} area={area} onTable={tap} touch={shell.who.kind === 'device'} fit={fit === true} />;
}

/** The floor in miniature (Home, a small panel): one area at a time, names and owner badges. */
export function FloorMini({ outlet, area, currency, onTable, className }: { outlet: string; area?: string | undefined; currency: string; onTable: (t: TableTap) => void; className?: string | undefined }): React.JSX.Element {
  const live = useFloor(outlet);
  const floor = live.data;
  const now = useServerNow(floor?.now);
  const [pick, setPick] = useState(area ?? '');
  const areas = useMemo(() => (floor?.areas ?? []).filter((a) => a.tables > 0), [floor]);
  const cur = areas.find((a) => a.id === pick) ?? areas[0];
  const items = useMemo(() => (floor !== null && cur !== undefined ? floor.items.filter((l) => l.area === cur.id) : []), [floor, cur]);
  if (floor === null) return <div className={cn('flex h-full items-center justify-center', className)}>{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</div>;
  if (cur === undefined) return <div className={cn('h-full', className)} />;
  return (
    <div className={cn('flex h-full min-h-0 flex-col gap-2', className)}>
      {areas.length > 1 && <Segmented size="sm" value={cur.id} onChange={setPick} label={t('service.areas')} options={areas.map((a) => ({ value: a.id, label: a.name }))} />}
      <div className="min-h-0 flex-1">
        <LiveCanvas compact area={cur} items={items} staff={floor.staff} sections={floor.sections} bySection={false} selected={null} onTap={(l) => isSeating(l) && onTable({ table: l.id, label: l.label, check: l.check?.id })} now={now} currency={currency} />
      </div>
    </div>
  );
}
