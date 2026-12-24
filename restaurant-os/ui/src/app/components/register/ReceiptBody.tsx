/**
 * A receipt as it prints (58 or 80 mm roll, or A4) and as the e-receipt
 * page shows it: the header from the outlet's receipt settings, the lines,
 * discounts and comps, the service charge, the taxes per rate, the total,
 * cash rounding, the payments with change and tips, refunds, the guest's
 * loyalty points (earned this visit and the balance), the footer and the
 * country's legends, and the e-receipt QR code. A reprint says COPY; a
 * training sale says TRAINING.
 */
import type { ReactNode } from 'react';
import { Qr } from '../device/Qr.tsx';
import { ReceiptFiscal } from '../fiscal/ReceiptFiscal.tsx';
import type { ReceiptFiscal as ReceiptFiscalData } from '../fiscal/types.ts';
import { fmtDateTime, number } from '../../lib/format.ts';
import { formatMoney } from '../../lib/money.ts';
import { t } from '../../lib/i18n.ts';

export interface ReceiptData {
  receipt_no: string;
  closed_at: string;
  currency: string;
  header: { business: string; outlet: string; locale?: string | undefined; timezone?: string | undefined; address?: string | undefined; city?: string | undefined; phone?: string | undefined; tax_id_label?: string | undefined; tax_id?: string | undefined; lines?: string[] | undefined; footer?: string[] | undefined; legends?: string[] | undefined; show_tax_breakdown?: boolean | undefined };
  lines: { name: string; qty: number; mods: { name: string }[]; net: number; comp: number; discount: string }[];
  tax: { label: string; name: string; rate_bp: number; inclusive: boolean; base_minor: number; tax_minor: number }[];
  totals: { subtotal_minor: number; discounts_minor: number; comps_minor: number; service_minor: number; service_label: string; tax_added_minor: number; total_minor: number };
  tax_minor: number;
  rounding_minor: number;
  tips_minor: number;
  payments: { tender_name: string; amount_minor: number; tip_minor: number; change_minor: number }[];
  refunds?: { refund_no: string; amount_minor: number; kind: string }[] | undefined;
  table_label?: string | undefined;
  staff_name?: string | undefined;
  training: boolean;
  /** The guest's points: earned by this visit, used on it, and their balance now (null: no guest in a program). */
  loyalty?: { program: string; earned: number; redeemed: number; balance: number } | null | undefined;
  /** The outlet's locale and time zone (the e-receipt formats with them). */
  locale?: string | undefined;
  /** The outlet's guest language (receipts read in it). */
  language?: string | undefined;
  timezone?: string | undefined;
  /** What the law makes it print: TSE fields, a TSE failure, "Not a fiscal receipt", the e-invoice request (lib_fiscal.receiptOf). */
  fiscal?: ReceiptFiscalData | null | undefined;
}

function Row({ left, right, strong, muted }: { left: ReactNode; right: ReactNode; strong?: boolean | undefined; muted?: boolean | undefined }): React.JSX.Element {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${strong === true ? 'text-[1.15em] font-semibold' : ''} ${muted === true ? 'text-[#555]' : ''}`}>
      <span className="min-w-0 break-words">{left}</span>
      <span className="ro-num shrink-0 whitespace-nowrap">{right}</span>
    </div>
  );
}

function Rule(): React.JSX.Element {
  return <div className="my-1.5 border-t border-dashed border-[#999]" />;
}

export function ReceiptBody({ r, copy, qr }: { r: ReceiptData; copy: boolean; qr: string }): React.JSX.Element {
  const m = (v: number): string => formatMoney(v, r.currency);
  const h = r.header;
  const address = [h.business !== '' && h.outlet !== h.business ? h.outlet : '', h.address ?? '', h.city ?? '', h.phone ?? ''].filter((x) => x !== '').join('\n');
  return (
    <div className="relative">
      {(copy || r.training) && (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
          <span className="-rotate-[28deg] select-none text-[42px] font-bold tracking-[0.2em] text-[#000] opacity-[0.07]">{r.training ? t('register.training_mark') : t('register.copy_mark')}</span>
        </div>
      )}
      <header className="mb-2 text-center">
        <div className="text-[1.15em] font-semibold">{h.business !== '' ? h.business : h.outlet}</div>
        {address !== '' && <div className="whitespace-pre-line text-[0.9em] text-[#444]"><bdi>{address}</bdi></div>}
        {h.tax_id !== undefined && h.tax_id !== '' && (
          <div className="text-[0.9em] text-[#444]">
            {h.tax_id_label ?? ''} {h.tax_id}
          </div>
        )}
        {(h.lines ?? []).map((l, i) => (
          <div key={i} className="text-[0.9em]">
            {l}
          </div>
        ))}
        {(copy || r.training) && <div className="mt-1 font-bold tracking-[0.2em]">{r.training ? t('register.training_mark') : t('register.copy_mark')}</div>}
      </header>
      <Rule />
      <Row left={r.receipt_no} right={fmtDateTime(r.closed_at)} muted />
      {((r.table_label ?? '') !== '' || (r.staff_name ?? '') !== '') && <Row left={r.table_label ?? ''} right={r.staff_name ?? ''} muted />}
      <Rule />
      {r.lines.map((l, i) => (
        <div key={i} className="mb-0.5">
          <Row left={`${l.qty} x ${l.name}`} right={l.comp > 0 ? t('register.comp') : m(l.net)} />
          {l.mods.length > 0 && <div className="ps-4 text-[0.9em] text-[#444]">{l.mods.map((x) => x.name).join(', ')}</div>}
          {l.discount !== '' && l.comp === 0 && <div className="ps-4 text-[0.9em] text-[#444]">{l.discount}</div>}
        </div>
      ))}
      <Rule />
      <Row left={t('register.subtotal')} right={m(r.totals.subtotal_minor)} />
      {r.totals.comps_minor > 0 && <Row left={t('register.comps')} right={m(-r.totals.comps_minor)} />}
      {r.totals.discounts_minor > 0 && <Row left={t('register.discounts')} right={m(-r.totals.discounts_minor)} />}
      {r.totals.service_minor > 0 && <Row left={r.totals.service_label || t('register.service')} right={m(r.totals.service_minor)} />}
      {(h.show_tax_breakdown ?? true) &&
        r.tax.map((x, i) => (
          <Row key={i} left={`${x.label || x.name}${x.inclusive ? ' ' + t('register.incl') : ''}`} right={m(x.tax_minor)} muted={x.inclusive} />
        ))}
      {!(h.show_tax_breakdown ?? true) && r.tax_minor > 0 && <Row left={t('register.tax')} right={m(r.tax_minor)} />}
      <Rule />
      <Row left={t('register.total')} right={m(r.totals.total_minor)} strong />
      {r.rounding_minor !== 0 && <Row left={t('register.rounding')} right={m(r.rounding_minor)} muted />}
      {r.rounding_minor !== 0 && <Row left={t('register.total_paid')} right={m(r.totals.total_minor + r.rounding_minor)} strong />}
      <Rule />
      {r.payments.map((p, i) => (
        <div key={i}>
          <Row left={p.tender_name} right={m(p.amount_minor + p.change_minor + p.tip_minor)} />
          {p.tip_minor > 0 && <Row left={t('register.tip')} right={m(p.tip_minor)} muted />}
          {p.change_minor > 0 && <Row left={t('register.change')} right={m(p.change_minor)} muted />}
        </div>
      ))}
      {(r.refunds ?? []).filter((x) => x.kind !== 'reopen').length > 0 && (
        <>
          <Rule />
          {(r.refunds ?? [])
            .filter((x) => x.kind !== 'reopen')
            .map((x) => (
              <Row key={x.refund_no} left={`${t('register.refund')} ${x.refund_no}`} right={m(-x.amount_minor)} />
            ))}
        </>
      )}
      {r.loyalty !== null && r.loyalty !== undefined && (
        <>
          <Rule />
          {r.loyalty.program !== '' && <div className="text-center font-semibold">{r.loyalty.program}</div>}
          {r.loyalty.redeemed > 0 && <Row left={t('register.points_used')} right={number(-r.loyalty.redeemed)} />}
          <Row left={t('register.points_earned')} right={'+' + number(r.loyalty.earned)} />
          <Row left={t('register.points_balance')} right={number(r.loyalty.balance)} strong />
        </>
      )}
      {((h.footer ?? []).length > 0 || (h.legends ?? []).length > 0) && <Rule />}
      {(h.footer ?? []).map((l, i) => (
        <div key={'f' + i} className="text-center text-[0.9em]">
          {l}
        </div>
      ))}
      {(h.legends ?? []).map((l, i) => (
        <div key={'l' + i} className="text-center text-[0.85em] text-[#444]">
          {l}
        </div>
      ))}
      <ReceiptFiscal f={r.fiscal} print={qr !== ''} />
      {qr !== '' && (
        <div className="mt-3 flex flex-col items-center gap-1">
          <Qr value={qr} size={112} label={t('register.e_receipt')} />
          <span className="text-[0.8em] text-[#555]">{t('register.e_receipt')}</span>
        </div>
      )}
    </div>
  );
}
