/**
 * The live floor with its tools: the areas as tabs, the floor filling the
 * space, and (manage mode) the selected table's facts and actions in a slim
 * rail beside it from 1024 px, or a sheet from the bottom on smaller screens.
 *
 * Table actions go through the register's operations (checks.open,
 * checks.move, checks.merge, checks.transfer, checks.print) and the floor's
 * tables.status; the floor never writes a check itself. Move and Merge ask
 * for the other table on the floor itself (the tables that can take it light
 * up); dragging an occupied table onto another does the same in one gesture.
 *
 * Who works now sits in the rail (OnShift: the On shift list when no table
 * is chosen; a strip of chips above the floor when there is no rail); a
 * person chosen lights up their tables.
 *
 * Used by the Floor page (/service), the host stand and FloorLive (the
 * register's table picker).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeftRight, Ban, BellRing, Brush, Combine, ExternalLink, MoveRight, Printer, QrCode, Receipt, Send, SprayCan, UserRound, Users, X, Zap } from 'lucide-react';
import { TableQr, useTableQr } from '../channels/TableQr.tsx';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { ms, time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { Button, Dialog, Empty, Field, Input, LoadError, Loading, Tabs, Toggle, toast } from '../ui.tsx';
import { LiveCanvas } from './LiveCanvas.tsx';
import type { Mark } from './LiveCanvas.tsx';
import { SeatDialog } from './SeatDialog.tsx';
import { STATE_ICON, STATES, elapsed, stateWord, swatchStyle } from './status.ts';
import { useFloor, useServerNow, useWidth } from './useFloor.ts';
import { OrderLines, TableFacts } from './TableFacts.tsx';
import { OnShiftList, OnShiftStrip, tableOwner, useOnShift } from './OnShift.tsx';
import { StaffAvatar } from '../team/StaffPhoto.tsx';
import type { OnShift } from './OnShift.tsx';
import type { CheckView } from '../register/types.ts';
import type { LiveFloor, LiveLayer, TableState, TableTap } from './types.ts';
import { isSeating } from './types.ts';

export interface FloorViewProps {
  outlet: string;
  currency: string;
  mode: 'pick' | 'manage';
  area?: string | undefined;
  /** Open (or start) the check of a table: every tap in pick mode; "Open check" in manage mode. */
  onTable?: ((tap: TableTap) => void) | undefined;
  /** Device screens: 48 px controls. */
  touch?: boolean | undefined;
  /** The walk-in dialog, opened by the screen's primary action. */
  walkIn?: boolean | undefined;
  onWalkInClose?: (() => void) | undefined;
  /** Select this table (a link such as #/service?table=). */
  focus?: string | null | undefined;
  /** Extra tools at the end of the area strip (the page's Sections button). */
  tools?: ((floor: LiveFloor) => ReactNode) | undefined;
  /** Inside a panel (the host stand, the register's tables): the area fits the panel (LiveCanvas fit). */
  fit?: boolean | undefined;
  /**
   * A strip above the floor while the screen waits for a table (the host stand's party to seat). It sits in
   * the flow, as the move and merge strip does, so a fitted floor fits below it and no table hides under it.
   */
  banner?: ReactNode;
  className?: string | undefined;
}

type Pick = { kind: 'move' | 'merge'; from: LiveLayer } | null;

const READS = ['checks', 'check_lines', 'floor_items'];

function tapOf(l: LiveLayer): TableTap {
  return { table: l.id, label: l.label, check: l.check?.id };
}

export function FloorView({ outlet, currency, mode, area: areaProp, onTable, touch = false, walkIn = false, onWalkInClose, focus, tools, fit = false, banner, className }: FloorViewProps): React.JSX.Element {
  const live = useFloor(outlet);
  const floor = live.data;
  const who = useWho();
  const canSell = can(who, 'service', 'edit') || can(who, 'register', 'edit');
  const canMark = can(who, 'service', 'edit');
  // The rail sits beside the floor when the floor keeps at least about 700 px; otherwise a sheet rises from the bottom.
  const [root, width] = useWidth();
  const wide = width >= 1000;
  const now = useServerNow(floor?.now);
  const [areaId, setAreaId] = useState<string>(areaProp ?? '');
  const [selected, setSelected] = useState<string | null>(null);
  const [bySection, setBySection] = useState(false);
  const [pick, setPick] = useState<Pick>(null);
  const [seatFor, setSeatFor] = useState<LiveLayer | null>(null);
  const [busyMove, setBusyMove] = useState<{ from: LiveLayer; to: LiveLayer } | null>(null);
  const [mergeAsk, setMergeAsk] = useState<{ into: LiveLayer; from: LiveLayer } | null>(null);
  const [transferFor, setTransferFor] = useState<LiveLayer | null>(null);
  const [blockFor, setBlockFor] = useState<LiveLayer | null>(null);
  const [qrFor, setQrFor] = useState<LiveLayer | null>(null);
  // Who works now; one of them chosen lights up their tables and dims the rest.
  const shift = useOnShift(outlet, floor);
  const [person, setPerson] = useState<string | null>(null);

  const areas = floor?.areas ?? [];
  // Until someone picks an area, open on the first one with tables (an area drawn later, or left empty, is not where service starts).
  const area = areas.find((a) => a.id === areaId) ?? areas.find((a) => a.tables > 0) ?? areas[0];
  useEffect(() => {
    if (areaProp !== undefined && areaProp !== '') setAreaId(areaProp);
  }, [areaProp]);
  // A link to a table opens its area and selects it.
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (floor === null || focus === undefined || focus === null || focus === '' || focused.current === focus) return;
    const l = floor.items.find((x) => x.id === focus);
    if (l === undefined) return;
    focused.current = focus;
    setAreaId(l.area);
    setSelected(l.id);
  }, [floor, focus]);
  const items = useMemo(() => (floor !== null && area !== undefined ? floor.items.filter((l) => l.area === area.id) : []), [floor, area]);
  const sel = selected !== null ? (floor?.items.find((l) => l.id === selected) ?? null) : null;
  useEffect(() => {
    if (selected !== null && floor !== null && !floor.items.some((l) => l.id === selected)) setSelected(null);
  }, [floor, selected]);

  /* --------------------------------------------------------- the actions */

  const moveTo = useCallback(
    async (from: LiveLayer, to: LiveLayer) => {
      if (from.check === null || from.check === undefined) return;
      if (to.check !== null && to.check !== undefined) {
        setBusyMove({ from, to });
        return;
      }
      const r = await act([patch(from.id, { state: 'free', check: null, checks: 0, covers: 0 }), patch(to.id, { state: from.state, check: from.check, checks: 1, covers: from.covers })], () => op('checks.move', { check: from.check?.id, table: to.id }), READS);
      if (r === null) return;
      if (to.state === 'dirty' || to.state === 'blocked') await op('tables.status', { table: to.id, status: 'free' }, { quiet: true }).catch(() => undefined);
      toast.success(t('service.moved_ok', { label: to.label }));
      setSelected(to.id);
    },
    [],
  );

  const merge = async (into: LiveLayer, from: LiveLayer): Promise<void> => {
    if (!into.check || !from.check) return;
    const r = await act([patch(from.id, { state: 'free', check: null, checks: 0, covers: 0 })], () => op('checks.merge', { check: into.check?.id, from: from.check?.id }), READS);
    if (r === null) return;
    toast.success(t('service.merged_ok', { from: from.label, to: into.label }));
    setSelected(into.id);
  };

  const share = async (from: LiveLayer, to: LiveLayer): Promise<void> => {
    const r = await act([patch(from.id, { state: 'free', check: null, checks: 0, covers: 0 })], () => op('checks.move', { check: from.check?.id, table: to.id, share: true }), READS);
    if (r === null) return;
    toast.success(t('service.moved_ok', { label: to.label }));
    setSelected(to.id);
  };

  const mark = async (l: LiveLayer, status: 'free' | 'dirty' | 'blocked', note = ''): Promise<void> => {
    await act([patch(l.id, { state: status, status, status_note: note })], () => op('tables.status', { table: l.id, status, note }), ['floor_items']);
  };

  const print = async (l: LiveLayer): Promise<void> => {
    if (!l.check) return;
    const id = l.check.id;
    const r = await act([patch(l.id, { state: 'printed' })], () => op('checks.print', { check: id }), READS);
    if (r === null) return;
    navigate(`/print/register/check/${id}`);
  };

  const tap = (l: LiveLayer): void => {
    if (pick !== null) {
      if (l.id === pick.from.id) {
        setPick(null);
        return;
      }
      const target = markOf(l) === 'target';
      if (!target) {
        toast.info(pick.kind === 'merge' ? t('service.pick_occupied') : t('service.not_free', { label: l.label }));
        return;
      }
      const from = pick.from;
      setPick(null);
      if (pick.kind === 'move') void moveTo(from, l);
      else setMergeAsk({ into: from, from: l });
      return;
    }
    if (mode === 'pick') {
      onTable?.(tapOf(l));
      return;
    }
    setSelected((s) => (s === l.id && wide ? null : l.id));
  };

  const markOf = (l: LiveLayer): Mark => {
    if (!isSeating(l)) return null;
    // A person chosen in the On shift list: their tables lit, the rest dimmed.
    if (pick === null) return person !== null ? (tableOwner(l) === person ? 'target' : 'dim') : null;
    if (l.id === pick.from.id) return null;
    const busy = l.check !== null && l.check !== undefined;
    if (pick.kind === 'merge') return busy ? 'target' : 'dim';
    return busy || l.state === 'free' || l.state === 'dirty' ? 'target' : 'dim';
  };

  const onDrop = mode === 'manage' && canSell ? (from: LiveLayer, to: LiveLayer) => void moveTo(from, to) : undefined;

  /* ------------------------------------------------------------- render */

  if (floor === null) return <div className={cn('flex h-full items-center justify-center', className)}>{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</div>;
  if (area === undefined) return <div className={cn('flex h-full items-center justify-center', className)}><Loading /></div>;

  const tablesHere = items.filter(isSeating);
  const rail =
    mode === 'manage' ? (
      sel !== null ? (
        <TableRail
          l={sel}
          floor={floor}
          now={now}
          currency={currency}
          touch={touch}
          compact={!wide}
          canSell={canSell}
          canMark={canMark}
          onClose={() => setSelected(null)}
          onOpen={onTable !== undefined ? () => onTable(tapOf(sel)) : undefined}
          onSeat={() => setSeatFor(sel)}
          onMove={() => setPick({ kind: 'move', from: sel })}
          onMerge={() => setPick({ kind: 'merge', from: sel })}
          onTransfer={() => setTransferFor(sel)}
          onPrint={() => void print(sel)}
          onQr={() => setQrFor(sel)}
          onMark={(s) => (s === 'blocked' ? setBlockFor(sel) : void mark(sel, s))}
        />
      ) : wide ? (
        <Summary floor={floor} shift={shift} person={person} onPerson={setPerson} touch={touch} />
      ) : null
    ) : null;

  return (
    <div ref={root} className={cn('flex h-full min-h-0 flex-col', className)}>
      <div className="flex shrink-0 items-center gap-3 border-b border-[var(--ro-line)] px-4 md:px-6">
        <div className="min-w-0 flex-1">
          {areas.length > 1 ? (
            <Tabs value={area.id} onChange={(v) => setAreaId(v)} label={t('service.areas')} tabs={areas.map((a) => {
              const n = floor.items.filter((l) => l.area === a.id && l.check).length;
              return { value: a.id, label: a.name, count: n, countText: tn('service.tab_in_use', n) };
            })} className={touch ? '[&_[role=tab]]:h-12 [&_[role=tab]]:text-[15px]' : ''} />
          ) : (
            <div className={cn('flex items-center text-[13px] font-medium', touch ? 'h-12' : 'h-9')}>{area.name}</div>
          )}
        </div>
        {floor.sections.length > 0 && (
          <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[12px] font-medium text-[var(--ro-ink-2)]">
            <Toggle checked={bySection} onChange={setBySection} label={t('service.sections')} />
            <span>{t('service.sections')}</span>
          </label>
        )}
        {tools?.(floor)}
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col">
          {/* The strips above the floor take their own room: the floor below never hides a table under them. */}
          {banner}
          {pick !== null && (
            <div className="ro-up flex shrink-0 justify-center px-3 pt-3">
              <div className="flex max-w-full items-center gap-3 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] py-1.5 pe-1.5 ps-4 shadow-[var(--ro-shadow-lg)]">
                <span className="ro-wrap min-w-0 text-[13px] font-medium">{pick.kind === 'move' ? t('service.pick_move', { n: pick.from.check?.number ?? '' }) : t('service.pick_merge', { n: pick.from.check?.number ?? '' })}</span>
                <Button size={touch ? 'lg' : 'md'} icon={X} onClick={() => setPick(null)}>
                  {t('service.cancel_pick')}
                </Button>
              </div>
            </div>
          )}
          <div className="relative min-h-0 flex-1">
            {tablesHere.length === 0 && items.length === 0 ? (
              <div className="flex h-full items-center justify-center">
                <NoTables />
              </div>
            ) : (
              <LiveCanvas area={area} items={items} staff={floor.staff} sections={floor.sections} bySection={bySection} selected={pick !== null ? pick.from.id : selected} mark={pick !== null || person !== null ? markOf : undefined} onTap={tap} onDrop={onDrop} now={now} currency={currency} touch={touch} sheet={mode === 'manage' && !wide} fit={fit} />
            )}
          </div>
          {/* Who works now, under the floor when there is no rail (the guests first). */}
          {mode === 'manage' && !wide && <OnShiftStrip shift={shift} focus={person} onFocus={setPerson} touch={touch} />}
        </div>
        {rail !== null && wide && <aside className="ro-scroll w-[300px] shrink-0 overflow-y-auto border-s border-[var(--ro-line)] bg-[var(--ro-panel)]">{rail}</aside>}
        {rail !== null && !wide && sel !== null && pick === null && (
          <div className="ro-up absolute inset-x-0 bottom-0 z-30 max-h-[70%] overflow-y-auto rounded-t-[calc(var(--ro-radius)*1.5)] border-t border-[var(--ro-line)] bg-[var(--ro-panel)] shadow-[var(--ro-shadow-lg)] ro-scroll" role="dialog" aria-label={sel.label}>
            {rail}
          </div>
        )}
      </div>

      <SeatDialog open={walkIn || seatFor !== null} onClose={() => (seatFor !== null ? setSeatFor(null) : onWalkInClose?.())} outlet={outlet} floor={floor} area={area.id} table={seatFor} touch={touch} onSeated={(id) => setSelected(id)} />
      {busyMove !== null && (
        <Dialog
          open
          onClose={() => setBusyMove(null)}
          title={t('service.busy_title', { label: busyMove.to.label, n: busyMove.to.check?.number ?? '' })}
          width={420}
          footer={
            <>
              <Button size={touch ? 'lg' : 'md'} onClick={() => setBusyMove(null)}>
                {t('ui.cancel')}
              </Button>
              <Button size={touch ? 'lg' : 'md'} icon={Users} onClick={() => (setBusyMove(null), void share(busyMove.from, busyMove.to))}>
                {t('service.share_table')}
              </Button>
              <Button size={touch ? 'lg' : 'md'} variant="primary" icon={Combine} onClick={() => (setBusyMove(null), void merge(busyMove.to, busyMove.from))}>
                {t('service.merge_checks')}
              </Button>
            </>
          }
        >
          <MovePair from={busyMove.from} to={busyMove.to} />
        </Dialog>
      )}
      {mergeAsk !== null && (
        <Dialog
          open
          onClose={() => setMergeAsk(null)}
          title={t('service.merge_title', { from: mergeAsk.from.label, to: mergeAsk.into.label })}
          width={420}
          footer={
            <>
              <Button size={touch ? 'lg' : 'md'} onClick={() => setMergeAsk(null)}>
                {t('ui.cancel')}
              </Button>
              <Button size={touch ? 'lg' : 'md'} variant="primary" icon={Combine} onClick={() => (setMergeAsk(null), void merge(mergeAsk.into, mergeAsk.from))}>
                {t('service.merge_ok')}
              </Button>
            </>
          }
        >
          <MovePair from={mergeAsk.from} to={mergeAsk.into} />
        </Dialog>
      )}
      {transferFor !== null && <TransferDialog l={transferFor} floor={floor} touch={touch} onClose={() => setTransferFor(null)} />}
      {blockFor !== null && <BlockDialog l={blockFor} touch={touch} onClose={() => setBlockFor(null)} onBlock={(note) => (setBlockFor(null), void mark(blockFor, 'blocked', note))} />}
      {qrFor !== null && (
        <Dialog open onClose={() => setQrFor(null)} title={t('service.qr_title', { table: qrFor.label })} width={420}>
          <TableQr table={qrFor.id} size={160} />
        </Dialog>
      )}
    </div>
  );
}

function NoTables(): React.JSX.Element {
  const who = useWho();
  return <Empty icon={Receipt} title={t('service.no_tables')} action={can(who, 'service', 'full') ? <Button variant="default" onClick={() => navigate('/service/edit')}>{t('service.draw_floor')}</Button> : undefined} />;
}

/* -------------------------------------------------------------- the rail */

function StateTag({ state, touch }: { state: TableState; touch?: boolean | undefined }): React.JSX.Element {
  const Icon = STATE_ICON[state];
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2 font-medium', touch === true ? 'h-8 text-[13px]' : 'h-6 text-[12px]')}>
      <span aria-hidden className="size-2.5 rounded-[3px]" style={swatchStyle(state)} />
      <Icon size={13} strokeWidth={1.9} aria-hidden />
      {stateWord(state)}
    </span>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }): React.JSX.Element {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3 border-b border-[var(--ro-hair)] py-1.5 last:border-b-0">
      <span className="ro-label shrink-0">{label}</span>
      <span className="ro-wrap min-w-0 text-end text-[13px]">{children}</span>
    </div>
  );
}

function TableRail({ l, floor, now, currency, touch, compact, canSell, canMark, onClose, onOpen, onSeat, onMove, onMerge, onTransfer, onPrint, onQr, onMark }: { l: LiveLayer; floor: LiveFloor; now: number; currency: string; touch: boolean; compact: boolean; canSell: boolean; canMark: boolean; onClose: () => void; onOpen?: (() => void) | undefined; onSeat: () => void; onMove: () => void; onMerge: () => void; onTransfer: () => void; onPrint: () => void; onQr: () => void; onMark: (s: 'free' | 'dirty' | 'blocked') => void }): React.JSX.Element {
  const state: TableState = l.state ?? 'free';
  // Print QR only where guests order from the table (the outlet's QR channel is on); the kitchen, reading the floor on Home, never asks.
  const who = useWho();
  const qr = useTableQr(l.id, !(can(who, 'channels', 'view') || can(who, 'service', 'view')));
  const check = l.check ?? null;
  const owner = check !== null && check.staff !== '' ? floor.staff[check.staff] : l.owner !== undefined && l.owner !== '' ? floor.staff[l.owner] : undefined;
  const section = floor.sections.find((s) => s.id === l.section);
  const area = floor.areas.find((a) => a.id === l.area);
  const size = touch ? 'lg' : 'md';
  const btn = cn('w-full justify-start', touch ? 'h-12 text-[15px]' : 'h-9');
  const occupied = check !== null;
  // The kitchen acts on a table's food from the floor: ready (the pass sends it out) and rush.
  const kitchen = can(who, 'kitchen', 'edit');
  const [busy, setBusy] = useState('');
  const kitchenAct = async (key: 'ready' | 'rush' | 'fire'): Promise<void> => {
    if (check === null) return;
    setBusy(key);
    const id = check.id;
    const r =
      key === 'ready'
        ? await act([patch(l.id, { check: { ...check, ready: 0 } })], () => op('kitchen.ready', { check: id }), READS)
        : key === 'rush'
          ? await act([], () => op('kitchen.rush', { check: id, rush: true }), READS)
          : await act([patch(l.id, { state: 'ordered' })], () => op('checks.fire', { check: id }), READS);
    setBusy('');
    if (r !== null) toast.success(key === 'ready' ? t('service.ready_ok', { label: l.label }) : key === 'rush' ? t('service.rush_ok', { label: l.label }) : t('service.sent_ok', { label: l.label }));
  };
  // The dishes on the check and where each one is: the kitchen's buttons only while something cooks or waits on the pass.
  const detail = useOp<CheckView>('checks.get', { check: check?.id ?? '' }, ['checks', 'check_lines'], { skip: check === null, keep: true, minGap: 1000, name: 'floor.check' });
  const lines = check !== null ? (detail.data?.lines ?? []).filter((x) => x.state !== 'void') : [];
  const unsent = check !== null && (lines.length > 0 ? lines.some((x) => x.state === 'held') : check.lines > 0 && check.state === 'seated');
  const cooking = lines.some((x) => x.state === 'fired');
  const onPass = lines.some((x) => x.state === 'ready') || (check !== null && check.ready > 0);
  const summaryEl = <TableFacts l={l} staff={floor.staff} now={now} currency={currency} owner={owner !== undefined ? owner.id : undefined} />;
  const detailEl = (
      <div className="flex flex-col gap-3">
        {lines.length > 0 && <OrderLines lines={lines} />}
        <div>
          {check !== null && <Row label={t('service.check_no')}>{<span className="ro-mono ro-num">{check.number}</span>}</Row>}
          {section !== undefined && <Row label={t('service.section')}>{section.name}</Row>}
          {area !== undefined && floor.areas.length > 1 && <Row label={t('service.area')}>{area.name}</Row>}
        </div>
      </div>
  );
  const actionsEl = (
      <div className={cn('grid gap-1.5', compact ? 'grid-cols-2' : 'grid-cols-1')}>
        {occupied && onOpen !== undefined && (
          <Button size={size} variant="primary" className={btn} icon={ExternalLink} onClick={onOpen}>
            {t('service.open_check')}
          </Button>
        )}
        {unsent && canSell && (
          <Button size={size} className={btn} icon={Send} busy={busy === 'fire'} onClick={() => void kitchenAct('fire')}>
            {t('service.send_kitchen')}
          </Button>
        )}
        {occupied && kitchen && (cooking || onPass) && (
          <Button size={size} variant={onOpen === undefined ? 'primary' : 'default'} className={btn} icon={BellRing} busy={busy === 'ready'} onClick={() => void kitchenAct('ready')}>
            {t('service.food_ready')}
          </Button>
        )}
        {occupied && kitchen && cooking && (
          <Button size={size} className={btn} icon={Zap} busy={busy === 'rush'} onClick={() => void kitchenAct('rush')}>
            {t('service.rush')}
          </Button>
        )}
        {!occupied && state !== 'blocked' && canSell && (
          <Button size={size} variant="primary" className={btn} icon={Users} onClick={onSeat}>
            {t('service.seat')}
          </Button>
        )}
        {!occupied && state !== 'blocked' && onOpen !== undefined && canSell && (
          <Button size={size} className={btn} icon={Receipt} onClick={onOpen}>
            {t('service.start_check')}
          </Button>
        )}
        {occupied && canSell && (
          <>
            <Button size={size} className={btn} icon={MoveRight} onClick={onMove}>
              {t('service.move')}
            </Button>
            <Button size={size} className={btn} icon={Combine} onClick={onMerge}>
              {t('service.merge')}
            </Button>
            <Button size={size} className={btn} icon={ArrowLeftRight} onClick={onTransfer}>
              {t('service.transfer')}
            </Button>
            <Button size={size} className={btn} icon={Printer} onClick={onPrint}>
              {t('service.print')}
            </Button>
          </>
        )}
        {!occupied && canMark && state === 'free' && (
          <Button size={size} className={btn} icon={SprayCan} onClick={() => onMark('dirty')}>
            {t('service.mark_dirty')}
          </Button>
        )}
        {!occupied && canMark && state === 'dirty' && (
          <Button size={size} className={btn} icon={Brush} onClick={() => onMark('free')}>
            {t('service.mark_clean')}
          </Button>
        )}
        {!occupied && canMark && state !== 'blocked' && (
          <Button size={size} className={btn} icon={Ban} onClick={() => onMark('blocked')}>
            {t('service.block')}
          </Button>
        )}
        {!occupied && canMark && state === 'blocked' && (
          <Button size={size} className={btn} icon={Ban} onClick={() => onMark('free')}>
            {t('service.unblock')}
          </Button>
        )}
        {qr !== null && qr.qr_on && (
          <Button size={size} className={btn} icon={QrCode} onClick={onQr}>
            {t('ch.qr.print_qr')}
          </Button>
        )}
      </div>
  );
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="ro-wrap text-[15px] font-semibold leading-6">{l.label}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StateTag state={state} touch={touch} />
            {check !== null && check.ready > 0 && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--ro-good-soft)] px-2 text-[12px] font-medium text-[var(--ro-good)]">{t('service.ready_n', { n: check.ready })}</span>
            )}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label={t('service.close')} title={t('service.close')} className={cn('ro-focus ro-tap-sq flex shrink-0 items-center justify-center rounded-[var(--ro-radius-sm)] text-[var(--ro-muted)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]', touch ? 'size-12' : 'size-8')}>
          <X size={16} aria-hidden />
        </button>
      </div>
      {/* What to do comes before the detail: the summary, the buttons, then the dishes (a sheet: the buttons first). */}
      {compact ? (
        <>
          {actionsEl}
          {summaryEl}
          {detailEl}
        </>
      ) : (
        <>
          {summaryEl}
          {actionsEl}
          {detailEl}
        </>
      )}
    </div>
  );
}

/** The floor at a glance (the rail when no table is chosen). */
function Summary({ floor, shift, person, onPerson, touch }: { floor: LiveFloor; shift: OnShift; person: string | null; onPerson: (id: string | null) => void; touch: boolean }): React.JSX.Element {
  const c = floor.counts;
  const shown = STATES.filter((s) => (c[s] ?? 0) > 0 || s === 'free');
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="ro-label">{t('service.summary')}</div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2">
          <div className="ro-label">{t('service.covers')}</div>
          <div className="ro-mono ro-num mt-0.5 text-[26px] font-light leading-8">{c.covers}</div>
        </div>
        <div className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2">
          <div className="ro-label">{t('service.seats_free')}</div>
          <div className="ro-mono ro-num mt-0.5 text-[26px] font-light leading-8">{c.seats_free}</div>
        </div>
      </div>
      <ul className="flex flex-col">
        {shown.map((s) => {
          const Icon = STATE_ICON[s];
          return (
            <li key={s} className="flex h-9 items-center gap-2 border-b border-[var(--ro-hair)] last:border-b-0">
              <span aria-hidden className="size-3.5 shrink-0 rounded-[3px]" style={swatchStyle(s)} />
              <Icon size={14} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
              <span className="min-w-0 flex-1 truncate text-[13px]">{stateWord(s)}</span>
              <span className="ro-num text-[13px]">{tn('service.tables_n', c[s] ?? 0)}</span>
            </li>
          );
        })}
      </ul>
      {floor.sections.some((s) => s.active) && (
        <div>
          <div className="ro-label mb-1.5">{t('service.sections')}</div>
          <ul className="flex flex-col">
            {floor.sections
              .filter((s) => s.active)
              .map((s) => {
                const who = s.staff !== '' ? floor.staff[s.staff] : undefined;
                const busy = floor.items.filter((l) => s.tables.includes(l.id) && l.check).length;
                return (
                  <li key={s.id} className="flex h-9 items-center gap-2 border-b border-[var(--ro-hair)] last:border-b-0">
                    {who !== undefined ? <StaffAvatar id={who.id} name={who.display_name} colour={who.colour} photo={who.photo} size={20} /> : <UserRound size={16} aria-hidden className="text-[var(--ro-muted)]" />}
                    <span className="ro-wrap min-w-0 flex-1 text-[13px]">{s.name}</span>
                    <span className="text-[12px] text-[var(--ro-muted)]">{tn('service.busy_of', s.tables.length, { busy })}</span>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
      {/* The guests come first; who works now closes the rail. */}
      <OnShiftList shift={shift} focus={person} onFocus={onPerson} touch={touch} />
    </div>
  );
}

function MovePair({ from, to }: { from: LiveLayer; to: LiveLayer }): React.JSX.Element {
  return (
    <div className="flex items-center justify-center gap-3 py-3">
      <span className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-3 py-1.5 text-[15px] font-semibold">{from.label}</span>
      <MoveRight size={18} aria-hidden className="text-[var(--ro-muted)] rtl:-scale-x-100" />
      <span className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-3 py-1.5 text-[15px] font-semibold">{to.label}</span>
    </div>
  );
}

function TransferDialog({ l, floor, touch, onClose }: { l: LiveLayer; floor: LiveFloor; touch: boolean; onClose: () => void }): React.JSX.Element {
  const current = l.check?.staff ?? '';
  const go = async (staff: string, name: string): Promise<void> => {
    onClose();
    const r = await act([], () => op('checks.transfer', { check: l.check?.id, to_staff: staff }), READS);
    if (r !== null) toast.success(t('service.transferred_ok', { label: l.label, name }));
  };
  return (
    <Dialog open onClose={onClose} title={t('service.transfer_title', { n: l.check?.number ?? '' })} width={420}>
      <ul className="-mx-2 flex flex-col">
        {floor.servers.map((s) => (
          <li key={s.id}>
            <button type="button" disabled={s.id === current} onClick={() => void go(s.id, s.display_name)} className={cn('ro-focus ro-row ro-tap flex w-full items-center gap-3 rounded-[var(--ro-radius-sm)] px-2 text-start transition-colors hover:bg-[var(--ro-hover)] disabled:cursor-default disabled:hover:bg-transparent', touch ? 'min-h-14' : 'min-h-11')}>
              <StaffAvatar id={s.id} name={s.display_name} colour={s.colour} photo={s.photo} size={touch ? 36 : 28} />
              <span className="min-w-0 flex-1">
                <span className="ro-wrap block text-[14px] font-medium">{s.display_name}</span>
                <span className="block truncate text-[12px] text-[var(--ro-muted)]">{s.role.name}</span>
              </span>
              {s.id === current && <span className="text-[12px] text-[var(--ro-muted)]">{t('service.server')}</span>}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function BlockDialog({ l, touch, onClose, onBlock }: { l: LiveLayer; touch: boolean; onClose: () => void; onBlock: (note: string) => void }): React.JSX.Element {
  const [note, setNote] = useState('');
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('service.block_title', { label: l.label })}
      width={400}
      footer={
        <>
          <Button size={touch ? 'lg' : 'md'} onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button size={touch ? 'lg' : 'md'} variant="primary" icon={Ban} onClick={() => onBlock(note.trim())}>
            {t('service.block')}
          </Button>
        </>
      }
    >
      <Field label={t('service.block_reason')} optional>
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} aria-label={t('service.block_reason')} className={touch ? 'h-12 px-3' : 'h-8 px-2.5'} autoFocus onKeyDown={(e) => e.key === 'Enter' && onBlock(note.trim())} />
      </Field>
    </Dialog>
  );
}
