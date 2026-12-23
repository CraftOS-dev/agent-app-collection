/**
 * The buyer's e-invoice request (public, #/p/einvoice/<receipt token>), from
 * the QR code on a Malaysian receipt: the receipt in the outlet's language,
 * locale and currency; the buyer's TIN, id, contact and address; checked by
 * the tax office and submitted at once; then the validated e-invoice's
 * link. Closed after the outlet's cut-off day, once the month's
 * consolidated e-invoice is submitted, or for a refunded sale. Works on a
 * 360 px phone.
 */
import { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, ExternalLink, FileText, ReceiptText } from 'lucide-react';
import { Button, Disclosure, Empty, Field, Input, Loading, Money, Notice, Select } from '../../components/ui.tsx';
import type { RequestPage } from '../../components/fiscal/types.ts';
import { op, OpError } from '../../lib/api.ts';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDateTime } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { pubError, usePublicOutlet } from '../../lib/publicText.ts';

type Form = { name: string; tin: string; id_type: string; id_value: string; phone: string; email: string; address: string; city: string; postcode: string; state: string; sst: string };
const EMPTY: Form = { name: '', tin: '', id_type: 'NRIC', id_value: '', phone: '', email: '', address: '', city: '', postcode: '', state: '', sst: '' };
const NEED: (keyof Form)[] = ['name', 'tin', 'id_type', 'id_value', 'phone', 'address', 'city', 'postcode', 'state'];

function Closed({ state, cutoff }: { state: RequestPage['state']; cutoff: string }): React.JSX.Element {
  return <Empty icon={FileText} title={t('fiscal.pub.closed_' + state, { day: cutoff })} />;
}

export function EInvoiceRequestPage({ params }: PageProps): React.JSX.Element {
  const token = params['token'] ?? '';
  const r = useOp<RequestPage>('einvoices.request-get', { token }, [], { call: { quiet: true } });
  const [page, setPage] = useState<RequestPage | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [err, setErr] = useState<{ param: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const v = page ?? r.data;
  // The outlet's language, locale and currency before anything renders (idempotent).
  if (v !== null) usePublicOutlet({ locale: v.locale, timezone: v.timezone, currency: v.currency, language: v.language });
  // While the tax office validates, ask again every few seconds.
  const waiting = v !== null && v.request !== null && (v.request.status === 'submitted' || v.request.status === 'waiting');
  useEffect(() => {
    if (!waiting) return undefined;
    const id = setInterval(() => {
      void op<RequestPage>('einvoices.request-get', { token }, { quiet: true })
        .then(setPage)
        .catch(() => undefined);
    }, 4000);
    return () => clearInterval(id);
  }, [waiting, token]);
  if (v === null)
    return r.error !== null ? (
      <div className="flex min-h-[100dvh] items-center justify-center px-4">
        <Empty icon={ReceiptText} title={t('fiscal.pub.not_found')} />
      </div>
    ) : (
      <Loading className="min-h-[100dvh]" />
    );
  const set = (k: keyof Form, val: string): void => {
    setForm((f) => ({ ...f, [k]: val }));
    if (err !== null && err.param === k) setErr(null);
  };
  const ok = NEED.every((k) => form[k].trim() !== '');
  const send = async (): Promise<void> => {
    setBusy(true);
    setErr(null);
    try {
      const body: Record<string, string> = { token };
      for (const [k, val] of Object.entries(form)) if (val.trim() !== '') body[k] = val.trim();
      setPage(await op<RequestPage>('einvoices.request', body, { quiet: true }));
    } catch (e) {
      const param = e instanceof OpError && typeof e.data?.['param'] === 'string' ? (e.data['param'] as string) : '';
      setErr({ param, message: pubError(e, 'einvoice') });
    } finally {
      setBusy(false);
    }
  };
  const fieldErr = (k: keyof Form): string | null => (err !== null && err.param === k ? err.message : null);
  const text = (k: keyof Form, label: string, o: { optional?: boolean; inputMode?: 'numeric' | 'tel' | 'email'; auto?: string } = {}): React.JSX.Element => (
    <Field label={label} optional={o.optional} error={fieldErr(k)}>
      <Input value={form[k]} inputMode={o.inputMode} autoComplete={o.auto ?? 'off'} onChange={(e) => set(k, e.target.value)} aria-label={label} aria-invalid={fieldErr(k) !== null} />
    </Field>
  );
  const q = v.request;
  return (
    <div className="flex min-h-[100dvh] justify-center px-3 py-5 md:py-10">
      <main className="flex w-full max-w-[440px] min-w-0 flex-col gap-4">
        <header className="ro-panel flex flex-col gap-1 p-4">
          <span className="ro-label">{t('fiscal.pub.title')}</span>
          <h1 className="ro-wrap text-[15px] font-semibold">{v.outlet.business !== '' ? v.outlet.business : v.outlet.name}</h1>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[13px]">
            <span className="ro-mono">{v.receipt_no}</span>
            <span className="text-[var(--ro-muted)]">{fmtDateTime(v.closed_at)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="ro-label">{t('fiscal.pub.total')}</span>
            <Money minor={v.total_minor} currency={v.currency} className="text-[15px] font-semibold" />
          </div>
        </header>
        {q !== null && v.state === 'done' ? (
          <section className="ro-panel flex flex-col items-center gap-3 p-5 text-center">
            {q.status === 'valid' ? <CheckCircle2 size={28} className="text-[var(--ro-good)]" aria-hidden /> : <Clock3 size={28} className="text-[var(--ro-muted)]" aria-hidden />}
            <h2 className="text-[15px] font-semibold">{t('fiscal.pub.status_' + q.status)}</h2>
            <span className="ro-mono text-[12px] text-[var(--ro-muted)]">{q.code}</span>
            {q.status === 'valid' && q.link !== '' && (
              <a href={q.link} target="_blank" rel="noreferrer" className="ro-focus inline-flex min-h-11 items-center gap-2 rounded-[var(--ro-radius)] bg-[var(--ro-ink)] px-4 text-[14px] font-medium text-[var(--ro-on-ink)]">
                {t('fiscal.pub.open')} <ExternalLink size={14} aria-hidden />
              </a>
            )}
          </section>
        ) : v.state !== 'open' ? (
          <section className="ro-panel">
            <Closed state={v.state} cutoff={v.cutoff} />
          </section>
        ) : (
          <section className="ro-panel flex flex-col gap-3 p-4">
            {q !== null && q.status === 'invalid' && <Notice tone="bad">{q.errors.map((x) => x.message).join(' · ') || t('fiscal.pub.status_invalid')}</Notice>}
            {text('name', t('fiscal.pub.name'), { auto: 'name' })}
            {text('tin', t('fiscal.pub.tin'))}
            <div className="grid grid-cols-[minmax(0,120px)_minmax(0,1fr)] gap-2">
              <Field label={t('fiscal.pub.id_type')}>
                <Select value={form.id_type} onChange={(e) => set('id_type', e.target.value)} aria-label={t('fiscal.pub.id_type')}>
                  {v.id_types.map((x) => (
                    <option key={x} value={x}>
                      {t('fiscal.pub.id_' + x)}
                    </option>
                  ))}
                </Select>
              </Field>
              {text('id_value', t('fiscal.pub.id_value'))}
            </div>
            {text('phone', t('fiscal.pub.phone'), { inputMode: 'tel', auto: 'tel' })}
            {text('email', t('fiscal.pub.email'), { optional: true, inputMode: 'email', auto: 'email' })}
            {text('address', t('fiscal.pub.address'), { auto: 'street-address' })}
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,110px)] gap-2">
              {text('city', t('fiscal.pub.city'), { auto: 'address-level2' })}
              {text('postcode', t('fiscal.pub.postcode'), { inputMode: 'numeric', auto: 'postal-code' })}
            </div>
            <Field label={t('fiscal.pub.state')} error={fieldErr('state')}>
              <Select value={form.state} onChange={(e) => set('state', e.target.value)} aria-label={t('fiscal.pub.state')}>
                <option value="">{t('fiscal.f.choose')}</option>
                {v.states.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Disclosure label={t('ui.more_options')}>
              <div className="pt-2">{text('sst', t('fiscal.pub.sst'), { optional: true })}</div>
            </Disclosure>
            {err !== null && err.param === '' && <Notice tone="bad">{err.message}</Notice>}
            <Button variant="primary" size="lg" busy={busy} disabled={!ok} onClick={() => void send()} className="w-full">
              {t('fiscal.pub.send')}
            </Button>
          </section>
        )}
        {v.seller !== null && (
          <footer className="ro-wrap text-center text-[11.5px] text-[var(--ro-muted)]">
            {v.seller.name} · {t('fiscal.pub.seller_tin', { tin: v.seller.tin })}
          </footer>
        )}
      </main>
    </div>
  );
}
