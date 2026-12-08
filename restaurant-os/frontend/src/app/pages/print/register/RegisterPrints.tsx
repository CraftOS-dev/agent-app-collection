/**
 * The register's print views (BUILD_SPEC 10), inside the kernel's print
 * frame: the receipt (58 or 80 mm, COPY once printed, TRAINING), the guest
 * check before payment, and the X or Z report of a register shift. With
 * ?auto=1 the receipt prints at once and goes back after printing.
 */
import { useEffect, useRef } from 'react';
import { Empty, LoadError, Loading } from '../../../components/ui.tsx';
import { ReceiptBody } from '../../../components/register/ReceiptBody.tsx';
import { receiptUrl } from '../../../components/register/PayPanel.tsx';
import { ReceiptReach } from '../../../components/reach/ReceiptReach.tsx';
import type { CheckView, SaleView, Shift } from '../../../components/register/types.ts';
import { op } from '../../../lib/api.ts';
import type { PageProps } from '../../../lib/contract.ts';
import { fmtDateTime } from '../../../lib/format.ts';
import { useOp } from '../../../lib/live.ts';
import { formatMoney } from '../../../lib/money.ts';
import { t, tn } from '../../../lib/i18n.ts';
import { useSession } from '../../../lib/auth.tsx';
import { useGuestCopy } from '../../../lib/publicText.ts';
import { PrintHead, PrintTable } from '../index.tsx';
import { FileX } from 'lucide-react';

/** The receipt of a sale. Every print after the first says COPY. */
export function ReceiptPrint({ params, query }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const s = useOp<SaleView & { copy: boolean; public_base_url: string; locale?: string | undefined; language?: string | undefined }>('sales.receipt', { sale: id }, []);
  const counted = useRef(false);
  const auto = query.get('auto') === '1';
  useEffect(() => {
    const before = (): void => {
      if (counted.current) return;
      counted.current = true;
      void op('sales.print', { sale: id }, { quiet: true }).catch(() => undefined);
    };
    window.addEventListener('beforeprint', before);
    return () => window.removeEventListener('beforeprint', before);
  }, [id]);
  useEffect(() => {
    if (!auto || s.data === null) return;
    const after = (): void => {
      window.removeEventListener('afterprint', after);
      if (window.history.length > 1) window.history.back();
    };
    window.addEventListener('afterprint', after);
    const tm = setTimeout(() => window.print(), 300);
    return () => {
      clearTimeout(tm);
      window.removeEventListener('afterprint', after);
    };
  }, [auto, s.data]);
  if (s.data === null) return s.error !== null ? <LoadError message={s.error} /> : <Loading />;
  const d = s.data;
  // The guest's paper reads in the outlet's language, whoever prints it.
  const g = useGuestCopy({ language: d.language, locale: d.locale });
  return (
    <div lang={g.lang} dir={g.dir}>
      <ReceiptBody r={d} copy={d.copy} qr={receiptUrl(d.public_base_url, d.token)} />
      <ReceiptReach token={d.token} base={d.public_base_url} variant="print" />
    </div>
  );
}

/** The guest check before payment (the floor shows the table as printed). */
export function CheckPrint({ params }: PageProps): React.JSX.Element {
  const c = useOp<CheckView>('checks.get', { check: params['id'] ?? '' }, []);
  const shell = useSession().shell;
  if (c.data === null) return c.error !== null ? <LoadError message={c.error} /> : <Loading />;
  const v = c.data;
  const outlet = shell?.outlets.find((o) => o.id === v.outlet);
  const cur = outlet?.currency ?? '';
  // The guest's paper reads in the outlet's language, whoever prints it.
  const g = useGuestCopy(outlet);
  const m = (x: number): string => formatMoney(x, cur);
  const lines = v.lines.filter((l) => l.state !== 'void');
  return (
    <div lang={g.lang} dir={g.dir}>
      <PrintHead issuer={shell?.business.name ?? ''} title={t('register.check')} meta={`#${v.number} · ${v.table_label !== '' ? v.table_label + ' · ' : ''}${fmtDateTime(new Date().toISOString())}`} />
      <PrintTable
        head={[{ label: t('register.item') }, { label: t('register.amount'), end: true }]}
        rows={lines.map((l) => [`${l.qty} x ${l.name}${l.mods.length > 0 ? ' (' + l.mods.map((x) => x.name).join(', ') + ')' : ''}`, l.comp ? t('register.comp') : m(l.totals?.net ?? l.unit_minor * l.qty)])}
      />
      <div className="mt-2 flex flex-col gap-0.5">
        {v.totals.discounts_minor > 0 && <Line label={t('register.discounts')} value={m(-v.totals.discounts_minor)} />}
        {v.totals.service_minor > 0 && <Line label={v.totals.service_label || t('register.service')} value={m(v.totals.service_minor)} />}
        {v.totals.taxes.map((x, i) => (
          <Line key={i} label={`${x.label || x.name}${x.inclusive ? ' ' + t('register.incl') : ''}`} value={m(x.tax_minor)} />
        ))}
        <Line label={t('register.total')} value={m(v.totals.total_minor)} strong />
        {v.money.paid > 0 && <Line label={t('register.paid')} value={m(-v.money.paid)} />}
        {v.money.paid > 0 && <Line label={t('register.balance')} value={m(v.money.balance)} strong />}
      </div>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean | undefined }): React.JSX.Element {
  return (
    <div className={`flex justify-between gap-3 ${strong === true ? 'border-t border-dashed border-[#999] pt-1 font-semibold' : ''}`}>
      <span>{label}</span>
      <span className="ro-num">{value}</span>
    </div>
  );
}

/** The X report of an open shift, or the Z report of a closed one. */
export function ShiftPrint({ params }: PageProps): React.JSX.Element {
  const s = useOp<Shift>('shifts.get', { shift: params['id'] ?? '' }, []);
  if (s.data === null) return s.error !== null ? <LoadError message={s.error} /> : <Loading />;
  return <ShiftReportBody v={s.data} />;
}

/** The X report of the drawer this person runs (a cashier; without the cash part while drawers close blind). */
export function OwnXPrint(): React.JSX.Element {
  const s = useOp<Shift>('shifts.x', {}, []);
  if (s.data === null) return s.error !== null ? <LoadError message={s.error} /> : <Loading />;
  return <ShiftReportBody v={s.data} />;
}

function ShiftReportBody({ v }: { v: Shift }): React.JSX.Element {
  const rep = v.report;
  if (rep === null || rep === undefined) return <Empty icon={FileX} title={t('register.no_report')} />;
  const cur = v.currency ?? '';
  const m = (x: number): string => formatMoney(x, cur);
  const closed = v.status === 'closed';
  return (
    <div>
      <PrintHead issuer={v.outlet_name ?? ''} address={v.device_name} title={closed ? t('register.z_report_n', { n: v.z_number }) : t('register.x_report')} meta={`${fmtDateTime(v.opened_at)}${closed ? ' to ' + fmtDateTime(v.closed_at) : ''}`} />
      <PrintTable head={[{ label: t('register.tender') }, { label: t('register.payments_col'), end: true }, { label: t('register.amount'), end: true }]} rows={rep.tenders.map((x) => [x.name, String(x.count), m(x.amount_minor)])} foot={[t('register.taken'), String(rep.checks), m(rep.taken_minor)]} />
      <div className="mt-3 flex flex-col gap-0.5">
        <Line label={t('register.tips')} value={m(rep.tips_minor)} />
        <Line label={t('register.refunds')} value={m(-rep.refunds_minor)} />
        {rep.cash !== null && (
          <>
            <Line label={t('register.float')} value={m(rep.cash.float_minor)} />
            <Line label={t('register.cash_sales')} value={m(rep.cash.sales_minor)} />
            <Line label={t('register.cash_in')} value={m(rep.cash.in_minor)} />
            <Line label={t('register.cash_out')} value={m(-rep.cash.out_minor)} />
            <Line label={t('register.safe_drops')} value={m(-rep.cash.drops_minor)} />
            <Line label={t('register.cash_refunds')} value={m(-rep.cash.refunds_minor)} />
            <Line label={t('money.no_sales')} value={tn('register.times_n', rep.cash.no_sales)} />
          </>
        )}
        {rep.expected_minor !== null && <Line label={t('register.expected')} value={m(rep.expected_minor)} strong />}
        {closed && <Line label={t('register.counted')} value={m(v.counted_minor ?? 0)} />}
        {closed && <Line label={t('register.difference')} value={m(v.diff_minor ?? 0)} strong />}
      </div>
      {rep.moves.length > 0 && (
        <div className="mt-3">
          <PrintTable head={[{ label: t('register.cash_moves') }, { label: t('register.amount'), end: true }]} rows={rep.moves.map((x) => [`${t('register.move_' + x.kind)} · ${x.by_name}${x.approver !== '' ? ' / ' + x.approver : ''}${x.reason !== '' ? ' · ' + x.reason : ''}`, m(x.amount_minor)])} />
        </div>
      )}
    </div>
  );
}
