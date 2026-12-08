/**
 * What a receipt prints for the law (inside components/register/ReceiptBody):
 *
 *   - a TSE signature (Germany, KassenSichV § 6 and AEAO zu § 146a Nr.
 *     2.4.4): TSE serial, the cash system's serial, transaction number,
 *     start and end, the first order of a table, signature counter,
 *     signature, time format and algorithm, as the TSE gave them (unix times
 *     shown as UTC), and the QR code (DSFinV-K) with all of them;
 *   - a TSE failure: "TSE failure", no transaction number or signature;
 *     signed later: the signature and "Signed after a TSE outage";
 *   - "Not a fiscal receipt" where a certified till is used alongside;
 *   - an e-invoice (MyInvois): the QR code a buyer scans to ask for their
 *     own, or the validation link once they did.
 * Printed copy is black on white whatever the theme.
 */
import { Qr } from '../device/Qr.tsx';
import { t } from '../../lib/i18n.ts';
import type { ReceiptFiscal as F } from './types.ts';

function utc(unix: string | undefined): string {
  const n = Number(unix ?? '');
  if (!Number.isFinite(n) || unix === undefined || unix === '') return '';
  return new Date(n * 1000).toISOString().replace('.000Z', 'Z');
}

function Field({ label, value, wrap }: { label: string; value: string; wrap?: boolean | undefined }): React.JSX.Element | null {
  if (value === '') return null;
  return (
    <div className={wrap === true ? 'mt-0.5' : 'flex items-baseline justify-between gap-3'}>
      <span className="shrink-0 text-[#444]">{label}</span>
      <span dir="ltr" className={wrap === true ? 'block break-all text-[0.85em] leading-[1.35]' : 'ro-num min-w-0 break-all text-end'}>{value}</span>
    </div>
  );
}

function rootUrl(base: string): string {
  return base !== '' ? base.replace(/\/+$/, '') + '/' : window.location.origin + window.location.pathname;
}

/** The fiscal block of a receipt. `print`: QR codes (paper); otherwise links (a screen). */
export function ReceiptFiscal({ f, print }: { f: F | null | undefined; print: boolean }): React.JSX.Element | null {
  if (f === null || f === undefined) return null;
  if (f.nonfiscal === true)
    return (
      <div className="mt-2 border-y border-dashed border-[#999] py-1.5 text-center font-bold tracking-[0.06em]" data-fiscal="nonfiscal">
        {t('fiscal.r.not_fiscal')}
      </div>
    );
  if (f.mode === 'tse') {
    if (f.status === 'signed')
      return (
        <div className="mt-2 border-t border-dashed border-[#999] pt-1.5 text-[0.9em]" data-fiscal="tse">
          <div className="mb-0.5 font-semibold">{t('fiscal.r.tse')}</div>
          <Field label={t('fiscal.r.tss_serial')} value={f.tss_serial ?? ''} wrap />
          <Field label={t('fiscal.r.client')} value={f.client_serial ?? ''} />
          <Field label={t('fiscal.r.tx')} value={f.tx_number ?? ''} />
          {(f.first_order ?? '') !== '' && <Field label={t('fiscal.r.first_order')} value={utc(f.first_order)} />}
          <Field label={t('fiscal.r.start')} value={utc(f.time_start)} />
          <Field label={t('fiscal.r.end')} value={utc(f.time_end)} />
          <Field label={t('fiscal.r.counter')} value={f.signature_counter ?? ''} />
          <Field label={t('fiscal.r.time_format')} value={f.time_format ?? ''} />
          <Field label={t('fiscal.r.algorithm')} value={f.algorithm ?? ''} />
          <Field label={t('fiscal.r.signature')} value={f.signature ?? ''} wrap />
          {f.late === true && <div className="mt-1 font-semibold">{t('fiscal.r.late', { at: (f.failed_at ?? '').replace(' ', 'T').slice(0, 19) + 'Z' })}</div>}
          {(f.qr ?? '') !== '' && (
            <div className="mt-2 flex justify-center">
              <Qr value={f.qr ?? ''} size={print ? 128 : 112} label={t('fiscal.r.tse')} />
            </div>
          )}
        </div>
      );
    return (
      <div className="mt-2 border-y border-dashed border-[#999] py-1.5 text-center" data-fiscal="tse-failed">
        <div className="font-bold tracking-[0.04em]">{f.status === 'pending' ? t('fiscal.r.pending') : t('fiscal.r.failed')}</div>
        {f.status === 'failed' && <div className="text-[0.85em] text-[#444]">{t('fiscal.r.failed_at', { at: (f.failed_at ?? '').replace(' ', 'T').slice(0, 19) + 'Z' })}</div>}
      </div>
    );
  }
  if (f.mode === 'einvoice' && f.einvoice !== undefined) {
    const e = f.einvoice;
    if (e.link !== '')
      return (
        <div className="mt-2 flex flex-col items-center gap-1 border-t border-dashed border-[#999] pt-2 text-center" data-fiscal="einvoice">
          <span className="font-semibold">{t('fiscal.r.einvoice_valid')}</span>
          {print ? (
            <Qr value={e.link} size={104} label={t('fiscal.r.einvoice_valid')} />
          ) : (
            <a href={e.link} target="_blank" rel="noreferrer" className="ro-focus break-all text-[0.9em] underline">
              {t('fiscal.r.einvoice_open')}
            </a>
          )}
        </div>
      );
    const url = rootUrl(e.base) + e.path;
    return (
      <div className="mt-2 flex flex-col items-center gap-1 border-t border-dashed border-[#999] pt-2 text-center" data-fiscal="einvoice-request">
        {print ? (
          <>
            <Qr value={url} size={104} label={t('fiscal.r.einvoice_ask')} />
            <span className="text-[0.85em] text-[#444]">{t('fiscal.r.einvoice_ask')}</span>
          </>
        ) : (
          <a href={url} className="ro-focus text-[0.9em] font-semibold underline">
            {t('fiscal.r.einvoice_ask')}
          </a>
        )}
      </div>
    );
  }
  return null;
}
