/**
 * QR codes: ordering at the table (the server owns the check; guests add,
 * call the server and ask for the bill). Whether guest orders go to the
 * kitchen at once or wait for the server, whether a guest may start a table,
 * and every table's code: print, switch off, or make a new one (the printed
 * one stops working).
 */
import { useRef, useState } from 'react';
import { MoreHorizontal, QrCode, RefreshCw } from 'lucide-react';
import { Qr } from '../../components/device/Qr.tsx';
import { Button, Empty, IconButton, Loading, MenuItem, Panel, Popover, Row, Tag, Toggle, confirmAsk } from '../../components/ui.tsx';
import type { QrList, QrTable } from '../../components/channels/types.ts';
import { CHANNEL_READS } from '../../components/channels/types.ts';
import { guestLink } from '../../components/channels/TableQr.tsx';
import { ChannelStateDot } from '../../components/channels/util.tsx';
import { can, useWho } from '../../lib/auth.tsx';
import { op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { act, changed, patch, useOp } from '../../lib/live.ts';

const READS = ['table_qr', 'channels', 'floor_items'];

function TableCard({ tb, edit }: { tb: QrTable; edit: boolean }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <div className="ro-panel flex min-w-0 flex-col items-center gap-2 p-3">
      <div className="flex w-full min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{tb.label}</span>
        {!tb.active && tb.token !== '' && <Tag tone="faint">{t('ch.qr.off')}</Tag>}
        {edit && tb.token !== '' && (
          <>
            <IconButton ref={ref} icon={MoreHorizontal} label={t('ch.more')} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" />
            <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={220} align="end">
              <MenuItem
                icon={RefreshCw}
                onClick={() => {
                  setOpen(false);
                  void confirmAsk(t('ch.qr.rotate_ask', { table: tb.label }), t('ch.qr.rotate'), 'primary').then((ok) => {
                    if (ok) void op('qr.rotate', { table: tb.table }).then(() => changed(...READS));
                  });
                }}
              >
                {t('ch.qr.rotate')}
              </MenuItem>
            </Popover>
          </>
        )}
      </div>
      {tb.token !== '' ? <Qr value={guestLink(tb.link, tb.path)} size={104} label={t('ch.qr.code_of', { table: tb.label })} className={tb.active ? '' : 'opacity-40'} /> : <span className="flex size-[118px] items-center justify-center rounded-[var(--ro-radius-sm)] border border-dashed border-[var(--ro-line)] text-[var(--ro-faint)]"><QrCode size={28} aria-hidden /></span>}
      <span className="w-full truncate text-center text-[12px] text-[var(--ro-muted)]">{tb.area}</span>
      {edit && tb.token !== '' && (
        <span className="flex w-full items-center justify-between gap-2 text-[12px] text-[var(--ro-ink-2)]">
          {t('ch.qr.ordering')}
          <Toggle checked={tb.active} onChange={(v) => void act([patch(tb.table, { active: v })], () => op('qr.set', { table: tb.table, active: v }), READS)} label={t('ch.qr.ordering_of', { table: tb.label })} />
        </span>
      )}
    </div>
  );
}

export function QrTab({ outlet }: { outlet: string }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'channels', 'edit');
  const full = can(who, 'channels', 'full');
  const live = useOp<QrList>('qr.list', { outlet }, READS, { keep: true, name: 'qr.list' });
  const d = live.data;
  if (d === null) return <Loading />;
  if (d.channel === null) {
    return (
      <Empty
        icon={QrCode}
        title={t('ch.qr.off_title')}
        action={
          full ? (
            <Button variant="primary" icon={QrCode} onClick={() => void op('channels.connect', { outlet, provider: 'own', kind: 'qr', name: t('ch.dflt.qr') }).then(() => changed(...CHANNEL_READS, ...READS))}>
              {t('ch.qr.turn_on')}
            </Button>
          ) : undefined
        }
      />
    );
  }
  const ch = d.channel;
  const missing = d.tables.filter((x) => x.token === '').length;
  return (
    <div className="flex flex-col gap-4">
      <Panel index="01" label={t('ch.qr.at_table')} aside={<ChannelStateDot c={ch} />}>
        <div className="flex flex-col">
          <Row label={t('ch.qr.send_now')} help={t('ch.qr.send_now_help')}>
            <Toggle checked={ch.auto_fire} disabled={!edit} onChange={(v) => void act([patch(ch.id, { auto_fire: v })], () => op('channels.update', { channel: ch.id, auto_fire: v }), CHANNEL_READS)} label={t('ch.qr.send_now')} />
          </Row>
          <Row label={t('ch.qr.guest_start')}>
            <Toggle checked={ch.options.guest_start !== false} disabled={!edit} onChange={(v) => void op('channels.update', { channel: ch.id, options: { guest_start: v } }).then(() => changed(...CHANNEL_READS, ...READS))} label={t('ch.qr.guest_start')} />
          </Row>
        </div>
      </Panel>
      <Panel
        index="02"
        label={t('ch.qr.tables', { n: d.tables.length })}
        aside={
          edit && missing > 0 ? (
            <Button size="sm" icon={QrCode} onClick={() => void op('qr.make', { outlet }).then(() => changed(...READS))}>
              {t('ch.qr.make', { n: missing })}
            </Button>
          ) : undefined
        }
      >
        {d.tables.length === 0 ? (
          <Empty icon={QrCode} title={t('ch.qr.no_tables')} action={<a className="ro-link text-[13px]" href="#/service/edit">{t('ch.qr.draw_floor')}</a>} />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-6">
            {d.tables.map((tb) => (
              <TableCard key={tb.table} tb={tb} edit={edit} />
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
