/**
 * The e-receipt a guest opens from the QR code on a receipt: no sign-in,
 * read by the receipt's token (sales.public). Days, times and money read in
 * the outlet's locale, time zone and currency, whatever the guest's phone is
 * set to.
 */
import { ReceiptText } from 'lucide-react';
import { Empty, Loading } from '../../components/ui.tsx';
import { ReceiptBody } from '../../components/register/ReceiptBody.tsx';
import { ReceiptReach } from '../../components/reach/ReceiptReach.tsx';
import type { ReceiptData } from '../../components/register/ReceiptBody.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { useOp } from '../../lib/live.ts';
import { t } from '../../lib/i18n.ts';
import { usePublicOutlet } from '../../lib/publicText.ts';

export function EReceiptPage({ params }: PageProps): React.JSX.Element {
  const r = useOp<ReceiptData & { refunded_minor: number }>('sales.public', { token: params['token'] ?? '' }, []);
  // Before the receipt renders: the outlet's language and way of writing days, times and money (idempotent).
  if (r.data !== null) usePublicOutlet({ locale: r.data.locale ?? r.data.header.locale ?? '', timezone: r.data.timezone ?? r.data.header.timezone ?? '', currency: r.data.currency, language: r.data.language });
  if (r.data === null)
    return r.error !== null ? (
      <div className="flex min-h-[100dvh] items-center justify-center">
        <Empty icon={ReceiptText} title={t('register.no_receipt_found')} />
      </div>
    ) : (
      <Loading className="min-h-[100dvh]" />
    );
  return (
    <div className="flex min-h-[100dvh] justify-center px-3 py-6 md:py-10">
      <article className="ro-mono w-full max-w-[380px] rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-white p-5 text-[13px] leading-[1.45] text-[#111] shadow-[var(--ro-shadow)]" style={{ colorScheme: 'light' }}>
        <ReceiptBody r={r.data} copy={false} qr="" />
        <ReceiptReach token={params['token'] ?? ''} base="" variant="screen" />
      </article>
    </div>
  );
}
