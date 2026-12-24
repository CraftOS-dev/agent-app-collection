/**
 * Orders: one live list across every channel. New orders first (accept or
 * reject), then the ones in the kitchen and ready; done today and the whole
 * day one tap away. A card opens the order with what the platform sent and
 * its history. "Key in order" takes an order from a platform tablet.
 */
import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, ExternalLink, Minus, Plus, Search } from 'lucide-react';
import { Button, Dialog, Empty, Field, Input, Loading, Money, Segmented, Select, Sheet, SheetHeader } from '../../components/ui.tsx';
import { OrderActions, OrderCard } from '../../components/channels/OrderCard.tsx';
import type { ChannelList, ChannelOrder, OrderList } from '../../components/channels/types.ts';
import { CHANNEL_READS } from '../../components/channels/types.ts';
import { statusWord } from '../../components/channels/util.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { fmtDateTime, time } from '../../lib/format.ts';
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { formatMoney } from '../../lib/money.ts';

type Show = 'live' | 'done' | 'all';

interface MenuRead {
  currency: string;
  categories: { id: string; name: string }[];
  items: { id: string; name: string; category: string; price_minor: number; groups: string[]; required: boolean; eighty_six: boolean }[];
  groups: { id: string; name: string; min: number; max: number; options: { id: string; name: string; delta_minor: number; eighty_six: boolean }[] }[];
}

function OrderSheet({ id, currency, onClose }: { id: string; currency: string; onClose: () => void }): React.JSX.Element {
  const live = useOp<ChannelOrder & { check_view: unknown }>('channel-orders.get', { order: id }, CHANNEL_READS, { minGap: 1000 });
  const o = live.data;
  return (
    <Sheet open onClose={onClose} width={520} label={t('ch.order.title')}>
      <SheetHeader title={o !== null ? o.channel_name + (o.number > 0 ? ' #' + o.number : '') : t('ch.order.title')} onClose={onClose} />
      <div className="ro-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {o === null ? (
          <Loading />
        ) : (
          <>
            <OrderCard order={o} currency={currency} actions={false} />
            <OrderActions order={o} />
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
              <dt className="text-[var(--ro-muted)]">{t('ch.order.platform_id')}</dt>
              <dd className="ro-mono ro-wrap min-w-0">{o.external_id}</dd>
              <dt className="text-[var(--ro-muted)]">{t('ch.order.placed')}</dt>
              <dd>{fmtDateTime(o.placed_at)}</dd>
              {o.customer.phone !== undefined && o.customer.phone !== '' && (
                <>
                  <dt className="text-[var(--ro-muted)]">{t('ch.f.phone')}</dt>
                  <dd className="ro-mono">{o.customer.phone}</dd>
                </>
              )}
              {o.customer.address !== undefined && o.customer.address !== '' && (
                <>
                  <dt className="text-[var(--ro-muted)]">{t('ch.f.address')}</dt>
                  <dd className="ro-wrap min-w-0">{o.customer.address}</dd>
                </>
              )}
              {o.totals.total_minor !== undefined && o.totals.total_minor !== null && (
                <>
                  <dt className="text-[var(--ro-muted)]">{t('ch.order.platform_total')}</dt>
                  <dd>
                    <Money minor={o.totals.total_minor} currency={currency} />
                  </dd>
                </>
              )}
              {o.check !== null && (
                <>
                  <dt className="text-[var(--ro-muted)]">{t('ch.order.check')}</dt>
                  <dd>
                    <a className="ro-link inline-flex items-center gap-1" href={'#/register?check=' + o.check.id}>
                      {'#' + o.check.number}
                      <ExternalLink size={12} aria-hidden />
                    </a>
                  </dd>
                </>
              )}
            </dl>
            <section>
              <div className="ro-label mb-2">{t('ch.order.history')}</div>
              <ol className="flex flex-col gap-1.5">
                {o.events.map((e, i) => (
                  <li key={i} className={cn('flex min-w-0 items-baseline gap-2 text-[13px]', e.ignored !== undefined && e.ignored !== '' && 'text-[var(--ro-muted)]')}>
                    <span className="ro-mono w-12 shrink-0 text-[12px] text-[var(--ro-muted)]">{time(e.at)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{statusWord(e.status as ChannelOrder['status'], o.kind)}</span>
                      {e.by !== '' && <span className="text-[var(--ro-muted)]">{' . ' + e.by}</span>}
                      {e.ignored !== undefined && e.ignored !== '' && <span className="ms-1.5 text-[12px]">{t('ch.order.late_status')}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Key in an order from a platform tablet (or the phone): the channel, its number, the items. */
function KeyInDialog({ data, onClose }: { data: ChannelList; onClose: () => void }): React.JSX.Element {
  const chans = data.channels.filter((c) => c.provider === 'manual');
  const [channel, setChannel] = useState(chans[0]?.id ?? '');
  const menu = useOp<MenuRead>('channels.menu', { channel }, ['menu_items', 'eighty_six'], { skip: channel === '' });
  const [ext, setExt] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'delivery' | 'pickup'>('delivery');
  const [q, setQ] = useState('');
  const [lines, setLines] = useState<{ item: string; qty: number; mods: { option: string }[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const m = menu.data;
  const groups = useMemo(() => {
    const out: Record<string, MenuRead['groups'][number]> = {};
    for (const g of m?.groups ?? []) out[g.id] = g;
    return out;
  }, [m]);
  const items = (m?.items ?? []).filter((it) => q.trim() === '' || it.name.toLowerCase().includes(q.trim().toLowerCase()));
  const total = lines.reduce((s, l) => {
    const it = m?.items.find((x) => x.id === l.item);
    const extra = l.mods.reduce((a, md) => a + (Object.values(groups).flatMap((g) => g.options).find((o) => o.id === md.option)?.delta_minor ?? 0), 0);
    return s + ((it?.price_minor ?? 0) + extra) * l.qty;
  }, 0);
  const add = (id: string): void => {
    const it = m?.items.find((x) => x.id === id);
    const mods = (it?.groups ?? []).map((gid) => groups[gid]).filter((g) => g !== undefined && g.min > 0).map((g) => ({ option: g?.options.find((o) => !o.eighty_six)?.id ?? '' }));
    setLines([...lines, { item: id, qty: 1, mods }]);
  };
  const submit = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      await op('channel-orders.add', { channel, external_id: ext.trim() || undefined, display_id: ext.trim() || undefined, name: name.trim() || undefined, mode, lines: lines.map((l) => ({ item: l.item, qty: l.qty, mods: l.mods.filter((x) => x.option !== '') })) }, { quiet: true });
      changed(...CHANNEL_READS);
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('ch.keyin.title')}
      width={620}
      footer={
        <>
          <span className="me-auto text-[13px]">{lines.length > 0 && <Money minor={total} currency={m?.currency ?? data.outlet.currency} className="font-semibold" />}</span>
          <Button onClick={onClose}>{t('ch.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={channel === '' || lines.length === 0} onClick={() => void submit()}>
            {t('ch.keyin.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('ch.keyin.channel')}>
            <Select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label={t('ch.keyin.channel')}>
              {chans.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('ch.keyin.number')} optional>
            <Input value={ext} onChange={(e) => setExt(e.target.value)} aria-label={t('ch.keyin.number')} />
          </Field>
          <Field label={t('ch.f.customer')} optional>
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('ch.f.customer')} />
          </Field>
          <Field label={t('ch.keyin.mode')}>
            <Segmented<'delivery' | 'pickup'> value={mode} onChange={setMode} label={t('ch.keyin.mode')} options={[{ value: 'delivery', label: t('ch.mode.delivery') }, { value: 'pickup', label: t('ch.mode.pickup') }]} />
          </Field>
        </div>
        {lines.length > 0 && (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)] rounded-[var(--ro-radius)] border border-[var(--ro-line)]">
            {lines.map((l, i) => {
              const it = m?.items.find((x) => x.id === l.item);
              return (
                <li key={i} className="flex min-w-0 flex-wrap items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{it?.name ?? ''}</span>
                  {(it?.groups ?? [])
                    .map((gid) => groups[gid])
                    .filter((g): g is MenuRead['groups'][number] => g !== undefined && g.min > 0)
                    .map((g, gi) => (
                      <Select key={g.id} value={l.mods[gi]?.option ?? ''} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, mods: x.mods.map((md, k) => (k === gi ? { option: e.target.value } : md)) } : x)))} aria-label={g.name} className="w-auto">
                        {g.options.map((o) => (
                          <option key={o.id} value={o.id} disabled={o.eighty_six}>
                            {o.name}
                          </option>
                        ))}
                      </Select>
                    ))}
                  <span className="flex items-center gap-1">
                    <Button size="sm" icon={Minus} aria-label={t('ch.less')} onClick={() => setLines(l.qty <= 1 ? lines.filter((_, j) => j !== i) : lines.map((x, j) => (j === i ? { ...x, qty: x.qty - 1 } : x)))} />
                    <span className="ro-mono w-6 text-center text-[13px]">{l.qty}</span>
                    <Button size="sm" icon={Plus} aria-label={t('ch.more')} onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, qty: x.qty + 1 } : x)))} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="relative">
          <Search size={14} aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--ro-muted)]" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('ch.keyin.find')} placeholder={t('ch.keyin.find')} className="ps-8" />
        </div>
        <ul className="ro-scroll grid max-h-[260px] grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
          {items.map((it) => (
            <li key={it.id}>
              <button type="button" disabled={it.eighty_six} onClick={() => add(it.id)} className="ro-focus flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] px-2.5 py-2 text-start text-[13px] transition-colors hover:bg-[var(--ro-hover)] disabled:cursor-default disabled:opacity-45">
                <span className="min-w-0 flex-1 truncate">{it.name}</span>
                <span className="ro-mono shrink-0 text-[12px] text-[var(--ro-muted)]">{it.eighty_six ? t('ch.sold_out') : formatMoney(it.price_minor, m?.currency ?? '')}</span>
              </button>
            </li>
          ))}
        </ul>
        {error !== '' && (
          <p role="alert" className="ro-wrap text-[12px] text-[var(--ro-bad)]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

export function OrdersTab({ data, keyIn, query }: { data: ChannelList; keyIn: number; query: URLSearchParams }): React.JSX.Element {
  const [show, setShow] = useState<Show>('live');
  const [channel, setChannel] = useState('');
  const [keying, setKeying] = useState(false);
  const live = useOp<OrderList>('channel-orders.list', { outlet: data.outlet.id, show, channel: channel || undefined }, CHANNEL_READS, { minGap: 1500, keep: true });
  const open = query.get('order') ?? '';
  useEffect(() => {
    if (keyIn > 0) setKeying(true);
  }, [keyIn]);
  const list = live.data;
  const counts = list?.counts;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Segmented<Show>
          value={show}
          onChange={setShow}
          label={t('ch.orders.show')}
          options={[
            { value: 'live', label: t('ch.orders.live') + (counts !== undefined ? ' ' + (counts.new + counts.accepted + counts.preparing + counts.ready) : '') },
            { value: 'done', label: t('ch.orders.done') + (counts !== undefined ? ' ' + counts.done : '') },
            { value: 'all', label: t('ch.orders.all') },
          ]}
        />
        <Select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label={t('ch.orders.channel')} className="w-auto min-w-[160px]">
          <option value="">{t('ch.orders.every')}</option>
          {data.channels.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        {counts !== undefined && counts.new > 0 && <span className="text-[12px] font-medium text-[var(--ro-warn)]">{t('ch.orders.waiting', { n: counts.new })}</span>}
      </div>
      {list === null ? (
        <Loading />
      ) : list.orders.length === 0 ? (
        <Empty icon={ClipboardList} title={show === 'live' ? t('ch.orders.none_live') : t('ch.orders.none')} />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {list.orders.map((o) => (
            <OrderCard key={o.id} order={o} currency={list.currency} onOpen={() => setQuery({ order: o.id })} />
          ))}
        </div>
      )}
      {open !== '' && <OrderSheet id={open} currency={data.outlet.currency} onClose={() => setQuery({ order: null })} />}
      {keying && <KeyInDialog data={data} onClose={() => setKeying(false)} />}
    </div>
  );
}
