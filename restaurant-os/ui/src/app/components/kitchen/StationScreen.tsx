/**
 * A station screen (BUILD_SPEC 2.2, 11.3): the station's open tickets as
 * columns in fire order (rush first), never scrolled: long tickets continue
 * in the next column, more than fit go to a next page.
 *
 *   tap an item          done (struck through, a check), tap again: cooking
 *   double-tap the head  bump, or the ticket's Bump
 *   bump bar             1 to 0 pick a ticket, arrows move, Enter bumps,
 *                        R recalls the last bumped, Page Up/Down
 *   top bar              the station, open and late counts, all-day counts
 *                        (fired, and held after a pause icon), the outlet's
 *                        channels and Incoming (only when it has channels),
 *                        Rush only, Recall, Safety and Stock (a person
 *                        switched in), 86, the screen's own settings
 *
 * On a paired kitchen screen the station, the columns and the chit print
 * mode live in the device's prefs (layout); a new ticket chimes when the
 * outlet wants it and prints its chit when the station prints.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlarmClock, Ban, ChefHat, ChevronDown, History, SlidersHorizontal, Zap } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Count, Empty, LoadError, Loading } from '../ui.tsx';
import { EightySixPanel } from '../menu/EightySixBoard.tsx';
import { SafetyButton } from '../safety/SafetyPanel.tsx';
import { StockButton } from '../stock/StockPanel.tsx';
import { ServiceChannels } from '../channels/ServiceBar.tsx';
import { useOutlet } from '../../lib/auth.tsx';
import { op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import type { DeviceWho } from '../../lib/types.ts';
import { AllDaySheet, AllDayStrip, PageControl, RecallSheet, useBumpBar } from './Bar.tsx';
import { Flow } from './Flow.tsx';
import { autoColumns, chime, useArrivals, useClock, useWidth } from './look.tsx';
import { printChit } from './printChit.ts';
import { BumpFoot, CourseRow, ItemRow, TicketHead, TicketNote, TicketShell, ticketBlocks } from './Ticket.tsx';
import type { Block, TicketLook } from './Ticket.tsx';
import type { KItem, KTicket, StationBoard } from './types.ts';
import { KITCHEN_READS } from './types.ts';

export interface StationScreenProps {
  outlet: string;
  /** '' shows every station. */
  station: string;
  /** The paired kitchen screen (null in the back office). */
  device: DeviceWho | null;
  canEdit: boolean;
  /** Columns from the screen's layout (0 fits the width). */
  columns: number;
  /** Chits print as an image on this screen. */
  imageChits?: boolean | undefined;
  /** The station picker of the top bar. */
  onPickStation: () => void;
  /** The screen's own settings (columns, chits). */
  onScreen: () => void;
}

export function StationScreen({ outlet, station, device, canEdit, columns, imageChits, onPickStation, onScreen }: StationScreenProps): React.JSX.Element {
  const [rushOnly, setRushOnly] = useState(false);
  const live = useOp<StationBoard>('kitchen.board', { outlet, station, rush: rushOnly || undefined }, KITCHEN_READS, { keep: true, minGap: 700, name: 'kitchen.board' });
  const now = useClock(15000);
  const [states, setStates] = useState<Record<string, KItem['state']>>({});
  const [gone, setGone] = useState<Record<string, true>>({});
  const [selected, setSelected] = useState('');
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState<{ n: number; firsts: string[] }>({ n: 1, firsts: [] });
  const [area, width] = useWidth();
  const [recall, setRecall] = useState(false);
  const [six, setSix] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const currency = useOutlet().outlet.currency;
  const data = live.data;

  // What the server answered replaces what a tap showed.
  useEffect(() => {
    setStates({});
    setGone({});
  }, [data]);

  const tickets = useMemo(() => (data === null ? [] : data.tickets.filter((x) => gone[x.id] !== true)), [data, gone]);
  const look: TicketLook = { now, th: data?.thresholds ?? { amber_min: 8, red_min: 15 }, courses: data?.courses ?? {}, allergens: data?.allergens ?? {}, dishAllergens: data?.settings.show_dish_allergens === true, states };
  const blocks = useMemo(() => {
    const m: Record<string, Block[]> = {};
    for (const tk of tickets) m[tk.id] = ticketBlocks(tk, data?.courses ?? {}, canEdit);
    return m;
  }, [tickets, data, canEdit]);
  const byId = useMemo(() => {
    const m: Record<string, KTicket> = {};
    for (const tk of tickets) m[tk.id] = tk;
    return m;
  }, [tickets]);

  // New tickets: chime, and print their chits on the screen that owns a printing station.
  const st = data?.station ?? null;
  useArrivals(data === null ? null : data.tickets.map((x) => x.id), (fresh) => {
    if (device === null) return;
    if (data?.settings.chime === true) chime();
    if (st !== null && st.print && canEdit) {
      const paper = String(device.prefs.receipt_width ?? 80) === '58' ? '58' : '80';
      for (const id of fresh)
        void op<{ print: boolean }>('kitchen.printed', { ticket: id }, { quiet: true })
          .then((r) => {
            if (r.print) printChit(id, paper, imageChits === true);
          })
          .catch(() => undefined);
    }
  });

  // The page and the selection follow the tickets.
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

  const tap = (it: KItem): void => {
    const cur = states[it.id] ?? it.state;
    const next = cur === 'done' ? 'open' : 'done';
    setStates((s) => ({ ...s, [it.id]: next }));
    void op('kitchen.done-item', { item: it.id, done: next === 'done' })
      .then(() => changed('kitchen_items'))
      .catch(() => setStates((s) => ({ ...s, [it.id]: cur })));
  };
  const bump = (id: string): void => {
    if (!canEdit || byId[id] === undefined) return;
    setGone((g) => ({ ...g, [id]: true }));
    if (selected === id) {
      const i = tickets.findIndex((x) => x.id === id);
      setSelected(tickets[i + 1]?.id ?? '');
    }
    void op('kitchen.bump', { ticket: id })
      .then(() => changed('kitchen_tickets'))
      .catch(() =>
        setGone((g) => {
          const n = { ...g };
          delete n[id];
          return n;
        }),
      );
  };
  const recallLast = async (): Promise<void> => {
    if (!canEdit) return;
    const r = await op<{ tickets: KTicket[] }>('kitchen.recent', { outlet, station });
    const last = r.tickets[0];
    if (last !== undefined) {
      await op('kitchen.recall', { ticket: last.id });
      changed('kitchen_tickets');
      setSelected(last.id);
    }
  };

  useBumpBar(canEdit, {
    pick: (n) => {
      const id = visible[n - 1];
      if (id !== undefined) setSelected(id);
    },
    move: (d) => {
      const i = tickets.findIndex((x) => x.id === selected);
      const next = tickets[Math.min(tickets.length - 1, Math.max(0, i < 0 ? 0 : i + d))];
      if (next === undefined) return;
      setSelected(next.id);
      const p = pages.firsts.findIndex((f) => f.split(',').includes(next.id));
      if (p >= 0 && p !== page) setPage(p);
    },
    enter: () => bump(selected !== '' ? selected : (visible[0] ?? '')),
    recall: () => void recallLast(),
    page: (d) => setPage((p) => Math.min(pages.n - 1, Math.max(0, p + d))),
  });

  const cols = columns > 0 ? columns : autoColumns(width);
  const signature = useMemo(() => JSON.stringify([tickets.map((x) => [x.id, x.rush, x.items.map((i) => (states[i.id] ?? i.state) + i.paced_until)]), Math.floor(now / 60000)]), [tickets, states, now]);
  const shown = tickets.length - visible.length;

  if (data === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading className="h-full" />;

  const block = (id: string, i: number): React.ReactNode => {
    const tk = byId[id];
    const b = blocks[id]?.[i];
    if (tk === undefined || b === undefined) return null;
    if (b.k === 'head') return <TicketHead tk={tk} look={look} keyNo={canEdit ? keyNo(id) : undefined} station={station === ''} onSelect={() => setSelected(id)} onBump={() => bump(id)} />;
    if (b.k === 'note') return <TicketNote text={tk.note} />;
    if (b.k === 'course') return <CourseRow name={look.courses[b.code]?.name ?? b.code} />;
    if (b.k === 'item') return <ItemRow it={b.item} look={look} onTap={canEdit ? () => tap(b.item) : undefined} />;
    return <BumpFoot primary={selected === id} onBump={() => bump(id)} />;
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="@container flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--ro-line)] bg-[var(--ro-panel)] px-3 py-2">
        <Button icon={ChefHat} iconRight={ChevronDown} className="ro-tap h-12 text-[16px] font-semibold" onClick={onPickStation}>
          <span className="max-w-[180px] truncate">{st !== null ? st.name : t('kitchen.every_station')}</span>
        </Button>
        <span className="inline-flex h-12 items-center gap-1.5 px-1 text-[14px] font-medium">
          <span className="ro-mono ro-num text-[22px] font-semibold">{data.counts.open}</span>
          {t('kitchen.open')}
        </span>
        {data.counts.late > 0 && (
          <span className="inline-flex h-9 items-center gap-1 rounded-[4px] bg-[var(--ro-bad)] px-2 text-[14px] font-semibold text-[var(--ro-page)]">
            <AlarmClock size={15} strokeWidth={2.3} aria-hidden />
            <span className="ro-mono ro-num">{data.counts.late}</span>
            {t('kitchen.age.late')}
          </span>
        )}
        <div className="order-last flex w-full min-w-0 @min-[1200px]:order-none @min-[1200px]:w-auto @min-[1200px]:flex-1">
          <AllDayStrip rows={data.all_day.items} onOpen={() => setAllDay(true)} />
        </div>
        <span className="flex-1 @min-[1200px]:hidden" />
        <ServiceChannels outlet={outlet} currency={currency} buttonClassName="ro-tap h-12" />
        <Button icon={Zap} className={cn('ro-tap h-12', rushOnly && '!border-[var(--ro-ink)] !bg-[var(--ro-ink)] !text-[var(--ro-on-ink)]')} onClick={() => setRushOnly((v) => !v)} aria-pressed={rushOnly}>
          <span className="max-sm:hidden">{t('kitchen.rush_only')}</span>
          <Count n={data.counts.rush} />
        </Button>
        {canEdit && (
          <Button icon={History} className="ro-tap h-12" onClick={() => setRecall(true)}>
            <span className="max-sm:hidden">{t('kitchen.recall')}</span>
          </Button>
        )}
        <SafetyButton className="h-12" />
        <StockButton className="h-12" />
        <Button icon={Ban} className="ro-tap h-12" onClick={() => setSix(true)}>
          {t('kitchen.eighty_six')}
        </Button>
        <Button icon={SlidersHorizontal} className="ro-tap h-12" onClick={onScreen} aria-label={t('kitchen.screen')} />
      </div>
      <div className="relative min-h-0 flex-1 bg-[var(--ro-sunk)] p-2" ref={area}>
        {tickets.length === 0 ? (
          <Empty icon={ChefHat} title={rushOnly ? t('kitchen.no_rush') : t('kitchen.empty')} className="h-full" />
        ) : (
          <Flow
            cards={tickets.map((tk) => ({ id: tk.id, count: blocks[tk.id]?.length ?? 0 }))}
            columns={cols}
            signature={signature}
            page={page}
            onPages={(n, firsts) => setPages((p) => (p.n === n && p.firsts.join('|') === firsts.join('|') ? p : { n, firsts }))}
            shell={(id, cont, children) => {
              const tk = byId[id];
              if (tk === undefined) return null;
              return (
                <TicketShell tk={tk} cont={cont} selected={selected === id} now={now} th={look.th} onSelect={() => setSelected(id)} onBump={() => bump(id)}>
                  {children}
                </TicketShell>
              );
            }}
            block={block}
          />
        )}
        <PageControl page={page} pages={pages.n} more={shown} onPage={setPage} />
      </div>
      <AllDaySheet open={allDay} onClose={() => setAllDay(false)} rows={data.all_day.items} title={t('kitchen.all_day')} />
      {canEdit && (
        <RecallSheet
          open={recall}
          onClose={() => setRecall(false)}
          outlet={outlet}
          station={station}
          expo={false}
          onRecall={(p) => {
            void op('kitchen.recall', p).then(() => {
              changed('kitchen_tickets');
              setRecall(false);
            });
          }}
        />
      )}
      <EightySixPanel open={six} onClose={() => setSix(false)} outlet={device === null ? outlet : undefined} canEdit={canEdit} />
    </div>
  );
}
