/**
 * Print views (BUILD_SPEC 10): a channel order's ticket (80 or 58 mm, or A4)
 * for the bag or the courier, and a sheet of table QR codes (A4) to cut and
 * stand on the tables (?table=<id> prints one).
 */
import { useEffect } from 'react';
import { Qr } from '../../components/device/Qr.tsx';
import { LoadError, Loading } from '../../components/ui.tsx';
import type { ChannelOrder, QrList } from '../../components/channels/types.ts';
import { guestLink } from '../../components/channels/TableQr.tsx';
import { modeWord } from '../../components/channels/OrderCard.tsx';
import { useOutlet } from '../../lib/auth.tsx';
import { op } from '../../lib/api.ts';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDateTime, time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { PrintHead, usePaper } from '../print/index.tsx';

export function OrderPrint({ params }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const live = useOp<ChannelOrder>('channel-orders.get', { order: id }, ['channel_orders']);
  const { outlet } = useOutlet();
  const paper = usePaper();
  const o = live.data;
  useEffect(() => {
    if (o !== null && o.printed_at === '') void op('channel-orders.printed', { order: o.id }, { quiet: true }).catch(() => undefined);
  }, [o]);
  if (o === null) return live.error !== null ? <LoadError message={live.error} /> : <Loading />;
  const cur = o.currency !== '' ? o.currency : outlet.currency;
  const big = paper === 'a4' ? 'text-[28px]' : 'text-[34px]';
  return (
    <div className="flex flex-col gap-2">
      <PrintHead issuer={outlet.name} title={o.channel_name} meta={fmtDateTime(o.placed_at)} />
      <div className={'text-center font-bold leading-none ' + big}>{o.number > 0 ? '#' + o.number : o.display_id}</div>
      {o.display_id !== '' && <div className="text-center text-[13px]">{o.display_id}</div>}
      <div className="text-center text-[14px] font-semibold uppercase">{modeWord(o)}</div>
      {(o.customer.name ?? '') !== '' && <div className="text-center text-[14px]">{o.customer.name}</div>}
      {!o.asap && o.due_at !== '' && <div className="border border-black px-2 py-1 text-center text-[14px] font-bold">{t('ch.order.for', { time: time(o.due_at) })}</div>}
      {o.mode === 'delivery' && (o.customer.address ?? '') !== '' && <div className="whitespace-pre-line text-[12px]">{o.customer.address}</div>}
      <div className="border-t border-dashed border-[#999]" />
      <ul className="flex flex-col gap-1.5">
        {o.items.map((it, i) => (
          <li key={i}>
            <div className="flex gap-2 text-[15px] font-bold">
              <span className="w-8 shrink-0">{it.qty}x</span>
              <span className="min-w-0 flex-1">{it.name}</span>
            </div>
            {it.mods.map((m, j) => (
              <div key={j} className="ps-10 text-[13px]">
                {(m.qty > 1 ? m.qty + ' x ' : '') + m.name}
              </div>
            ))}
            {it.note !== '' && <div className="ps-10 text-[13px] italic">{it.note}</div>}
          </li>
        ))}
      </ul>
      {o.note !== '' && <div className="border border-black px-2 py-1 text-[13px]">{o.note}</div>}
      <div className="border-t border-dashed border-[#999]" />
      <div className="flex justify-between text-[14px] font-bold">
        <span>{t('ch.print.total')}</span>
        <span className="ro-mono">{formatMoney(o.check !== null ? o.check.total_minor : o.total_minor, cur)}</span>
      </div>
      <div className="text-[12px]">{o.payment === 'platform' ? t('ch.pay.platform') : o.payment === 'cash_on_delivery' ? t('ch.pay.cash_on_delivery') : o.payment === 'at_pickup' ? t('ch.pay.at_pickup') : ''}</div>
    </div>
  );
}

export function QrSheetPrint({ query }: PageProps): React.JSX.Element {
  const { id: outlet, outlet: o } = useOutlet();
  const live = useOp<QrList>('qr.list', { outlet }, ['table_qr']);
  const one = query.get('table') ?? '';
  const d = live.data;
  if (d === null) return live.error !== null ? <LoadError message={live.error} /> : <Loading />;
  const tables = d.tables.filter((x) => x.token !== '' && x.active && (one === '' || x.table === one));
  return (
    <div className="grid grid-cols-2 gap-[8mm] sm:grid-cols-3">
      {tables.map((tb) => (
        <div key={tb.table} className="flex break-inside-avoid flex-col items-center gap-2 rounded-[3mm] border border-[#999] p-[5mm] text-center">
          <div className="text-[13px] font-semibold">{o.name}</div>
          <Qr value={guestLink(tb.link, tb.path)} size={150} label={t('ch.qr.code_of', { table: tb.label })} className="border-0" />
          <div className="text-[22px] font-bold leading-none">{tb.label}</div>
          <div className="text-[12px]">{t('ch.print.scan')}</div>
        </div>
      ))}
    </div>
  );
}
