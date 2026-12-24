/**
 * The QR code of one table (phase5-contract): guests scan it to order and
 * call from their table. For the floor's table sheet ("Print QR", shown
 * while the outlet takes QR orders: useTableQr().qr_on): the code, Copy
 * link, Print, and Make QR code when the table has none yet (people who
 * may change channels). The link uses the public address (Settings,
 * Business) when set, else this app's own address on the local network.
 */
import { Copy, Printer, QrCode } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { copyText, op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { Qr } from '../device/Qr.tsx';
import { Button, Loading, Tag } from '../ui.tsx';

export interface TableQrRead {
  table: string;
  label: string;
  outlet: string;
  qr_on: boolean;
  token: string;
  active: boolean;
  path: string;
  link: string;
}

/** The address a guest's phone opens: the public one when set, else this app's own. */
export function guestLink(link: string, path: string): string {
  if (link !== '') return link;
  return window.location.origin + window.location.pathname + path;
}

/** The table's QR read (the floor's sheet asks it to know whether to offer Print QR). */
export function useTableQr(table: string, skip = false): TableQrRead | null {
  const live = useOp<TableQrRead>('qr.get', { table }, ['table_qr', 'channels'], { keep: true, skip, call: { quiet: true } });
  return skip ? null : live.data;
}

export function TableQr({ table, size = 132, className }: { table: string; size?: number | undefined; className?: string | undefined }): React.JSX.Element {
  const q = useTableQr(table);
  const who = useWho();
  if (q === null) return <Loading />;
  if (q.token === '') {
    return (
      <div className={cn('flex flex-col items-start gap-2', className)}>
        {can(who, 'channels', 'edit') ? (
          <Button icon={QrCode} onClick={() => void op('qr.make', { outlet: q.outlet, table }).then(() => changed('table_qr'))}>
            {t('ch.qr.make_one')}
          </Button>
        ) : (
          <span className="text-[13px] text-[var(--ro-muted)]">{t('ch.qr.none_yet')}</span>
        )}
      </div>
    );
  }
  const url = guestLink(q.link, q.path);
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center gap-3', className)}>
      <Qr value={url} size={size} label={t('ch.qr.code_of', { table: q.label })} />
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-semibold">{q.label}</span>
          {!q.active && <Tag tone="faint">{t('ch.qr.off')}</Tag>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={Copy} onClick={() => void copyText(url).then((ok) => (ok ? toast.success(t('ch.copied')) : toast.error(t('ch.copy_failed'))))}>
            {t('ch.copy_link')}
          </Button>
          <Button size="sm" icon={Printer} onClick={() => navigate('/print/channels/qr?table=' + table)}>
            {t('ch.qr.print')}
          </Button>
        </div>
      </div>
    </div>
  );
}
