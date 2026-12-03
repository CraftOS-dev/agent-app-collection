/**
 * A purchase order as a print view (BUILD_SPEC 10): A4 or a receipt roll,
 * the outlet that orders and where to deliver, the supplier, each line with
 * its code, packs and price, the total, and the expected day.
 */
import { LoadError, Loading } from '../../components/ui.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { useShell } from '../../lib/auth.tsx';
import { fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { PrintHead, PrintTable } from '../print/index.tsx';
import { qty } from '../../components/stock/bits.tsx';
import type { PoFull } from '../../components/stock/types.ts';

export function OrderPrint({ params }: PageProps): React.JSX.Element {
  const shell = useShell();
  const live = useOp<PoFull>('orders.get', { order: params['id'] ?? '' }, []);
  const po = live.data;
  if (po === null) return live.error !== null ? <LoadError message={live.error} /> : <Loading />;
  const m = (v: number): string => formatMoney(v, po.currency);
  return (
    <>
      <PrintHead issuer={shell.business.name} address={[po.outlet_name, po.outlet_address].filter((x) => x !== '').join('\n')} title={t('stock.po.title', { number: po.number })} meta={[po.supplier_name, po.expected !== '' ? t('stock.po.deliver_by', { day: fmtDay(po.expected) }) : ''].filter((x) => x !== '').join(' · ')} />
      <PrintTable
        head={[{ label: t('stock.f.name') }, { label: t('stock.sup.sku') }, { label: t('stock.sup.pack') }, { label: t('stock.po.packs'), end: true }, { label: t('stock.sup.price'), end: true }, { label: t('stock.po.amount'), end: true }]}
        rows={po.lines.map((l) => [l.name, l.sku, l.pack, qty(l.qty_packs), m(l.price_minor), m(Math.round(l.qty_packs * l.price_minor))])}
        foot={[t('stock.po.total'), '', '', '', '', m(po.total_minor)]}
      />
      {po.note !== '' && <p className="mt-4 whitespace-pre-line text-[12px]">{po.note}</p>}
    </>
  );
}
