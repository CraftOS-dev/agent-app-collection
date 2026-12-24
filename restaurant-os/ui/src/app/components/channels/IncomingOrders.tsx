/**
 * Incoming orders (phase5-contract): a button with the count of what needs a
 * person (new orders from every channel, guests calling from their table,
 * cancelled orders whose check is still open). New orders ring (a chime,
 * again every 30 seconds while one waits) and open the sheet by themselves;
 * the sheet shows the oldest new order big, one primary action: Accept,
 * with the minutes to quote. For the register and kitchen top bars
 * (ServiceChannels, ServiceBar.tsx) and the Channels place.
 */
import { useEffect, useRef, useState } from 'react';
import { BellRing, ConciergeBell, Receipt } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, drop, useOp } from '../../lib/live.ts';
import { Button, Count, Empty, Segmented, Sheet, SheetHeader } from '../ui.tsx';
import type { Incoming } from './types.ts';
import { CHANNEL_READS } from './types.ts';
import { OrderActions, OrderCard } from './OrderCard.tsx';
import { chime } from './util.tsx';

const PREP = ['10', '15', '20', '30', '45'] as const;

/** The incoming read (shared by the button, the sheet and Home). */
export function useIncoming(outlet: string, skip = false): Incoming | null {
  const live = useOp<Incoming>('channel-orders.incoming', { outlet }, ['channel_orders', 'qr_calls', 'checks'], { minGap: 1500, keep: true, name: 'channel-orders.incoming', skip });
  return live.data;
}

function IncomingSheet({ data, currency, onClose }: { data: Incoming; currency: string; onClose: () => void }): React.JSX.Element {
  const first = data.orders[0];
  const [prep, setPrep] = useState<string>('');
  const def = first !== undefined ? String(first.prep_min > 0 ? first.prep_min : 20) : '20';
  const minutes = prep !== '' ? Number(prep) : undefined;
  return (
    <>
      <SheetHeader title={t('ch.incoming.title')} onClose={onClose} />
      <div className="ro-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {first !== undefined && (
          <section className="flex flex-col gap-3">
            <div className="ro-label flex items-center gap-2">
              <span>{t('ch.incoming.new')}</span>
              {data.orders.length > 1 && <span className="ro-mono text-[var(--ro-muted)]">{t('ch.incoming.of', { n: 1, total: data.orders.length })}</span>}
            </div>
            <OrderCard order={first} currency={currency} actions={false} />
            {first.kind !== 'qr' && (
            <Segmented<string>
              value={prep === '' ? '' : prep}
              onChange={setPrep}
              label={t('ch.incoming.ready_in')}
              options={[{ value: '', label: t('ch.min', { n: def }) }, ...PREP.filter((x) => x !== def).map((x) => ({ value: x, label: t('ch.min', { n: x }) }))]}
            />
            )}
            <OrderActions order={first} primary prep={minutes ?? Number(def)} big />
          </section>
        )}
        {data.calls.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="ro-label">{t('ch.incoming.calls')}</div>
            {data.calls.map((c) => (
              <div key={c.id} className="ro-panel flex min-w-0 items-center gap-3 px-3.5 py-2.5">
                {c.kind === 'bill' ? <Receipt size={16} aria-hidden className="shrink-0 text-[var(--ro-warn)]" /> : <ConciergeBell size={16} aria-hidden className="shrink-0 text-[var(--ro-warn)]" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold">{c.table_label}</div>
                  <div className="text-[12px] text-[var(--ro-muted)]">{(c.kind === 'bill' ? t('ch.call.bill') : t('ch.call.server')) + ' . ' + ago(c.at)}</div>
                </div>
                <Button onClick={() => void act([drop(c.id)], () => op('qr.call-done', { call: c.id }), ['qr_calls'])}>{t('ch.call.done')}</Button>
              </div>
            ))}
          </section>
        )}
        {data.cancelled.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="ro-label">{t('ch.incoming.cancelled')}</div>
            {data.cancelled.map((o) => (
              <OrderCard key={o.id} order={o} currency={currency} />
            ))}
          </section>
        )}
        {data.orders.length > 1 && (
          <section className="flex flex-col gap-2">
            <div className="ro-label">{t('ch.incoming.next')}</div>
            {data.orders.slice(1).map((o) => (
              <OrderCard key={o.id} order={o} currency={currency} />
            ))}
          </section>
        )}
        {data.count === 0 && <Empty icon={BellRing} title={t('ch.incoming.none')} />}
      </div>
    </>
  );
}

export function IncomingOrders({ outlet, currency, autoOpen = true, className }: { outlet: string; currency: string; autoOpen?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const data = useIncoming(outlet);
  const [open, setOpen] = useState(false);
  const seen = useRef<Set<string> | null>(null);
  const newCount = data?.orders.length ?? 0;
  const count = data?.count ?? 0;

  // A new order (or a guest calling) rings and opens the sheet; the first load only remembers what is there.
  useEffect(() => {
    if (data === null) return;
    const ids = [...data.orders.map((o) => o.id), ...data.calls.map((c) => c.id)];
    if (seen.current === null) {
      seen.current = new Set(ids);
      return;
    }
    const fresh = ids.filter((id) => !(seen.current as Set<string>).has(id));
    for (const id of ids) seen.current.add(id);
    if (fresh.length > 0) {
      chime();
      if (autoOpen) setOpen(true);
    }
  }, [data, autoOpen]);

  // While a new order waits, ring again every 30 seconds.
  useEffect(() => {
    if (newCount === 0) return;
    const timer = window.setInterval(chime, 30000);
    return () => window.clearInterval(timer);
  }, [newCount]);

  return (
    <>
      <Button
        icon={BellRing}
        onClick={() => setOpen(true)}
        aria-label={t('ch.incoming.button', { n: count })}
        className={cn(newCount > 0 && 'border-[var(--ro-warn)] bg-[var(--ro-warn-soft)] text-[var(--ro-warn)] hover:bg-[var(--ro-warn-soft)]', className)}
      >
        {t('ch.incoming.short')}
        <Count n={count} tone={newCount > 0 ? 'bad' : 'neutral'} />
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} width={520} label={t('ch.incoming.title')}>
        {data !== null && <IncomingSheet data={data} currency={currency} onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}
