/**
 * The expo (BUILD_SPEC 2.2): every order cooking, in fire order (rush
 * first), with each station's mark (done, or how many tickets still open)
 * and its items grouped by station; paced items grey italic. "Ready" bumps
 * what is left, marks the food served and puts the number on the order
 * board; Rush puts the order first on every screen; Start now starts its
 * paced items. Bump bar: 1 to 0 pick, arrows move, Enter is Ready, R
 * recalls the last ready order.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlarmClock, Ban, Check, ChevronDown, CircleCheckBig, Clock3, HandPlatter, History, Play, SlidersHorizontal, Zap } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Count, Empty, IconButton, LoadError, Loading } from '../ui.tsx';
import { EightySixPanel } from '../menu/EightySixBoard.tsx';
import { op } from '../../lib/api.ts';
import { ms } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { AllDaySheet, AllDayStrip, PageControl, RecallSheet, useBumpBar } from './Bar.tsx';
import { Flow } from './Flow.tsx';
import { autoColumns, chime, useArrivals, useClock, useWidth } from './look.tsx';
import { BumpFoot, ItemRow, TicketHead, TicketNote, TicketShell } from './Ticket.tsx';
import type { TicketLook } from './Ticket.tsx';
import type { ExpoBoard, ExpoOrder, KItem, KTicket } from './types.ts';
import { KITCHEN_READS } from './types.ts';

type EBlock = { k: 'head' } | { k: 'note' } | { k: 'marks' } | { k: 'station'; ticket: KTicket } | { k: 'item'; item: KItem } | { k: 'foot' };

function orderBlocks(o: ExpoOrder, foot: boolean): EBlock[] {
  const out: EBlock[] = [{ k: 'head' }];
  if (o.note !== '') out.push({ k: 'note' });
  if (o.stations.length > 1) out.push({ k: 'marks' });
  for (const tk of o.tickets) {
    out.push({ k: 'station', ticket: tk });
    for (const it of tk.items) out.push({ k: 'item', item: it });
  }
  if (foot) out.push({ k: 'foot' });
  return out;
}

/** The order as a ticket-like head (number, table or name, order type, server, age). */
function headOf(o: ExpoOrder): KTicket {
  return { id: o.id, check: o.check, check_status: o.check_status, number: o.number, table_label: o.table_label, name: o.name, mode: o.mode, staff_name: o.staff_name, course: '', note: o.note, station: '', station_name: '', fire: '', round: o.round, fired_at: o.fired_at, done_at: '', status: 'open', rush: o.rush, recalled_at: '', printed_at: '', secs: 0, done_by: '', items: [] };
}

function Marks({ o }: { o: ExpoOrder }): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1.5 border-t border-[var(--ro-hair)] px-2.5 py-1.5">
      {o.stations.map((s) => {
        const done = s.open === 0;
        return (
          <span key={s.station} className={cn('inline-flex h-8 items-center gap-1 rounded-[4px] border px-2 text-[14px] font-semibold', done ? 'border-transparent bg-[var(--ro-good-soft)] text-[var(--ro-good)]' : 'border-[var(--ro-line)] text-[var(--ro-ink-2)]')}>
            {done ? <Check size={15} strokeWidth={2.6} aria-hidden /> : <Clock3 size={14} strokeWidth={2.2} aria-hidden />}
            <span className="max-w-[120px] truncate">{s.name !== '' ? s.name : t('kitchen.kitchen')}</span>
          </span>
        );
      })}
    </div>
  );
}

function StationRow({ tk }: { tk: KTicket }): React.JSX.Element {
  const done = tk.status === 'done';
  return (
    <div className={cn('flex items-center gap-1.5 border-t border-[var(--ro-line)] px-2.5 pb-0.5 pt-1.5', done && 'text-[var(--ro-good)]')}>
      <span className="ro-label min-w-0 flex-1 truncate !text-current">{tk.station_name !== '' ? tk.station_name : t('kitchen.kitchen')}</span>
      {done ? <CircleCheckBig size={15} strokeWidth={2.4} aria-label={t('kitchen.done')} /> : <span className="ro-label !text-[var(--ro-muted)]">{t('kitchen.cooking')}</span>}
    </div>
  );
}

export function ExpoScreen({ outlet, device, canEdit, columns, onScreen, onPickStation }: { outlet: string; device: boolean; canEdit: boolean; columns: number; onScreen: () => void; onPickStation?: (() => void) | undefined }): React.JSX.Element {
  const live = useOp<ExpoBoard>('kitchen.board', { outlet, view: 'expo' }, KITCHEN_READS, { keep: true, minGap: 700, name: 'kitchen.expo' });
  const now = useClock(15000);
  const [gone, setGone] = useState<Record<string, true>>({});
  const [selected, setSelected] = useState('');
  const [rushOnly, setRushOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState<{ n: number; firsts: string[] }>({ n: 1, firsts: [] });
  const [area, width] = useWidth();
  const [recall, setRecall] = useState(false);
  const [six, setSix] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const data = live.data;
  useEffect(() => setGone({}), [data]);

  const orders = useMemo(() => (data === null ? [] : data.orders.filter((o) => gone[o.id] !== true && (!rushOnly || o.rush))), [data, gone, rushOnly]);
  const byId = useMemo(() => {
    const m: Record<string, ExpoOrder> = {};
    for (const o of orders) m[o.id] = o;
    return m;
  }, [orders]);
  const blocks = useMemo(() => {
    const m: Record<string, EBlock[]> = {};
    for (const o of orders) m[o.id] = orderBlocks(o, canEdit);
    return m;
  }, [orders, canEdit]);
  const look: TicketLook = { now, th: data?.thresholds ?? { amber_min: 8, red_min: 15 }, courses: data?.courses ?? {}, allergens: data?.allergens ?? {}, dishAllergens: data?.settings.show_dish_allergens === true, states: {} };

  useArrivals(data === null ? null : data.orders.map((o) => o.id + ':' + o.round), () => {
    if (device && data?.settings.chime === true) chime();
  });
  useEffect(() => {
    if (page > pages.n - 1) setPage(Math.max(0, pages.n - 1));
  }, [pages.n, page]);
  useEffect(() => {
    if (selected !== '' && byId[selected] === undefined) setSelected('');
  }, [byId, selected]);

  const visible = (pages.firsts[page] ?? '').split(',').filter((x) => x !== '' && byId[x] !== undefined);
  const keyNo = (id: string): number | undefined => {
    const i = visible.indexOf(id);
    return i >= 0 && i < 10 ? i + 1 : undefined;
  };

  const ready = (id: string): void => {
    const o = byId[id];
    if (!canEdit || o === undefined) return;
    setGone((g) => ({ ...g, [id]: true }));
    void op('kitchen.ready', { check: o.check })
      .then(() => changed('kitchen_orders'))
      .catch(() =>
        setGone((g) => {
          const n = { ...g };
          delete n[id];
          return n;
        }),
      );
  };
  const rush = (o: ExpoOrder): void => void op('kitchen.rush', { check: o.check, rush: !o.rush }).then(() => changed('kitchen_tickets'));
  const startNow = (o: ExpoOrder): void => void op('kitchen.start-now', { check: o.check }).then(() => changed('kitchen_items'));
  const recallLast = async (): Promise<void> => {
    const r = await op<{ orders: { check: string }[] }>('kitchen.recent', { outlet, view: 'expo' });
    const last = r.orders[0];
    if (last !== undefined) {
      await op('kitchen.recall', { check: last.check });
      changed('kitchen_tickets');
    }
  };

  useBumpBar(canEdit, {
    pick: (n) => {
      const id = visible[n - 1];
      if (id !== undefined) setSelected(id);
    },
    move: (d) => {
      const i = orders.findIndex((x) => x.id === selected);
      const next = orders[Math.min(orders.length - 1, Math.max(0, i < 0 ? 0 : i + d))];
      if (next === undefined) return;
      setSelected(next.id);
      const p = pages.firsts.findIndex((f) => f.split(',').includes(next.id));
      if (p >= 0 && p !== page) setPage(p);
    },
    enter: () => ready(selected !== '' ? selected : (visible[0] ?? '')),
    recall: () => void recallLast(),
    page: (d) => setPage((p) => Math.min(pages.n - 1, Math.max(0, p + d))),
  });

  const cols = columns > 0 ? columns : autoColumns(width);
  const signature = useMemo(() => JSON.stringify([orders.map((o) => [o.id, o.rush, o.done, o.tickets.map((tk) => [tk.status, tk.items.map((i) => i.state + i.paced_until)])]), Math.floor(now / 60000)]), [orders, now]);

  if (data === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading className="h-full" />;

  const block = (id: string, i: number): React.ReactNode => {
    const o = byId[id];
    const b = blocks[id]?.[i];
    if (o === undefined || b === undefined) return null;
    if (b.k === 'head') return <TicketHead tk={headOf(o)} look={look} keyNo={canEdit ? keyNo(id) : undefined} onSelect={() => setSelected(id)} onBump={() => ready(id)} />;
    if (b.k === 'note') return <TicketNote text={o.note} />;
    if (b.k === 'marks') return <Marks o={o} />;
    if (b.k === 'station') return <StationRow tk={b.ticket} />;
    if (b.k === 'item') return <ItemRow it={b.item} look={look} />;
    const paced = o.tickets.some((tk) => tk.items.some((it) => it.state === 'open' && ms(it.paced_until) > now));
    return (
      <div className="flex items-stretch gap-1.5 border-t border-[var(--ro-hair)] p-2">
        <IconButton icon={Zap} label={o.rush ? t('kitchen.rush_off') : t('kitchen.rush')} onClick={() => rush(o)} size={48} active={o.rush} className={cn('border border-[var(--ro-line-2)]', o.rush && '!bg-[var(--ro-ink)] !text-[var(--ro-on-ink)]')} />
        {paced && <IconButton icon={Play} label={t('kitchen.start_now')} onClick={() => startNow(o)} size={48} className="border border-[var(--ro-line-2)]" />}
        <BumpFoot primary={selected === id || o.done} onBump={() => ready(id)} label={t('kitchen.ready')} icon={HandPlatter} bare />
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="@container flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--ro-line)] bg-[var(--ro-panel)] px-3 py-2">
        {onPickStation !== undefined ? (
          <Button icon={HandPlatter} iconRight={ChevronDown} className="ro-tap h-12 text-[16px] font-semibold" onClick={onPickStation}>
            {t('kitchen.expo')}
          </Button>
        ) : (
          <span className="inline-flex h-12 items-center gap-2 px-1 text-[16px] font-semibold">
            <HandPlatter size={18} strokeWidth={2} aria-hidden />
            {t('kitchen.expo')}
          </span>
        )}
        <span className="inline-flex h-12 items-center gap-1.5 px-1 text-[14px] font-medium">
          <span className="ro-mono ro-num text-[22px] font-semibold">{data.counts.open}</span>
          {t('kitchen.cooking')}
        </span>
        {data.counts.late > 0 && (
          <span className="inline-flex h-9 items-center gap-1 rounded-[4px] bg-[var(--ro-bad)] px-2 text-[14px] font-semibold text-[var(--ro-page)]">
            <AlarmClock size={15} strokeWidth={2.3} aria-hidden />
            <span className="ro-mono ro-num">{data.counts.late}</span>
            {t('kitchen.age.late')}
          </span>
        )}
        <div className="order-last flex w-full min-w-0 @min-[920px]:order-none @min-[920px]:w-auto @min-[920px]:flex-1">
          <AllDayStrip rows={data.all_day.items} onOpen={() => setAllDay(true)} />
        </div>
        <span className="flex-1 @min-[920px]:hidden" />
        <Button icon={Zap} className={cn('ro-tap h-12', rushOnly && '!border-[var(--ro-ink)] !bg-[var(--ro-ink)] !text-[var(--ro-on-ink)]')} onClick={() => setRushOnly((v) => !v)} aria-pressed={rushOnly}>
          <span className="max-sm:hidden">{t('kitchen.rush_only')}</span>
          <Count n={data.counts.rush} />
        </Button>
        {canEdit && (
          <Button icon={History} className="ro-tap h-12" onClick={() => setRecall(true)}>
            <span className="max-sm:hidden">{t('kitchen.recall')}</span>
          </Button>
        )}
        <Button icon={Ban} className="ro-tap h-12" onClick={() => setSix(true)} aria-label={t('kitchen.eighty_six')}>
          86
        </Button>
        <Button icon={SlidersHorizontal} className="ro-tap h-12" onClick={onScreen} aria-label={t('kitchen.screen')} />
      </div>
      <div className="relative min-h-0 flex-1 bg-[var(--ro-sunk)] p-2" ref={area}>
        {orders.length === 0 ? (
          <Empty icon={HandPlatter} title={rushOnly ? t('kitchen.no_rush') : t('kitchen.expo_empty')} className="h-full" />
        ) : (
          <Flow
            cards={orders.map((o) => ({ id: o.id, count: blocks[o.id]?.length ?? 0 }))}
            columns={cols}
            signature={signature}
            page={page}
            onPages={(n, firsts) => setPages((p) => (p.n === n && p.firsts.join('|') === firsts.join('|') ? p : { n, firsts }))}
            shell={(id, cont, children) => {
              const o = byId[id];
              if (o === undefined) return null;
              return (
                <TicketShell tk={headOf(o)} cont={cont} selected={selected === id} now={now} th={look.th} onSelect={() => setSelected(id)} onBump={() => ready(id)}>
                  {children}
                </TicketShell>
              );
            }}
            block={block}
          />
        )}
        <PageControl page={page} pages={pages.n} more={orders.length - visible.length} onPage={setPage} />
      </div>
      <AllDaySheet open={allDay} onClose={() => setAllDay(false)} rows={data.all_day.items} title={t('kitchen.all_day')} />
      {canEdit && (
        <RecallSheet
          open={recall}
          onClose={() => setRecall(false)}
          outlet={outlet}
          station=""
          expo
          onRecall={(p) => {
            void op('kitchen.recall', p).then(() => {
              changed('kitchen_tickets');
              setRecall(false);
            });
          }}
          onCollect={(check, collected) => void op('board.collect', { check, collected }).then(() => changed('kitchen_orders'))}
        />
      )}
      <EightySixPanel open={six} onClose={() => setSix(false)} outlet={device ? undefined : outlet} canEdit={canEdit} />
    </div>
  );
}
