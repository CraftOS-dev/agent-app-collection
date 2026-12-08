/**
 * The Channels place: tabs Channels (every channel with its state, today's
 * orders and sync), Orders (one live list across all channels), Payouts,
 * Online ordering (the outlet's own page) and QR codes. One primary action
 * per tab in the header; the incoming button rings when an order waits.
 */
import { useState } from 'react';
import { AlertTriangle, Bike, ClipboardList, Globe, Link2, Plus, Printer, QrCode, RefreshCw, Upload, Wallet } from 'lucide-react';
import { Button, Empty, LoadError, Loading, Money, PageBody, PageHeader, StatusDot, Tabs } from '../../components/ui.tsx';
import type { TabDef } from '../../components/ui.tsx';
import { ChannelStrip } from '../../components/channels/ChannelStrip.tsx';
import { IncomingOrders } from '../../components/channels/IncomingOrders.tsx';
import type { Channel, ChannelList } from '../../components/channels/types.ts';
import { CHANNEL_READS } from '../../components/channels/types.ts';
import { ChannelStateDot, providerIcon, providerName } from '../../components/channels/util.tsx';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { ago } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { ConnectDialog } from './ConnectDialog.tsx';
import { OrdersTab } from './OrdersTab.tsx';
import { PayoutsTab } from './PayoutsTab.tsx';
import { OnlineTab } from './OnlineTab.tsx';
import { QrTab } from './QrTab.tsx';

export type ChTab = 'channels' | 'orders' | 'payouts' | 'online' | 'qr';
const TABS: ChTab[] = ['channels', 'orders', 'payouts', 'online', 'qr'];

function SyncWord({ c }: { c: Channel }): React.JSX.Element {
  const s = c.sync;
  if (c.provider === 'own') return <StatusDot tone="good" label={t('ch.sync.live')} />;
  if (s.state === 'error') return <StatusDot tone="bad" label={t('ch.sync.error', { n: s.errors.length })} />;
  if (s.state === 'pending') return <StatusDot tone="warn" label={t('ch.sync.pending', { n: s.queued })} />;
  if (s.state === 'manual') return <StatusDot tone="warn" label={t('ch.sync.todo', { n: s.manual.length })} />;
  if (s.menu_status === 'never') return <StatusDot tone="faint" label={t('ch.sync.never')} />;
  return <StatusDot tone="good" label={s.menu_at !== '' ? t('ch.sync.menu_at', { when: ago(s.menu_at) }) : t('ch.sync.ok')} />;
}

function ChannelRow({ c, currency }: { c: Channel; currency: string }): React.JSX.Element {
  const Icon = providerIcon(c.provider, c.kind);
  return (
    <a href={'#/channels/c/' + c.id} className="ro-panel ro-focus grid min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 p-3.5 transition-colors hover:bg-[var(--ro-hover)] md:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)]">
        <Icon size={17} aria-hidden className="text-[var(--ro-ink-2)]" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-semibold">{c.name}</span>
        {(c.provider === 'own' ? t('ch.kind.' + c.kind) : providerName(c.provider)) !== c.name && <span className="block truncate text-[12px] text-[var(--ro-muted)]">{c.provider === 'own' ? t('ch.kind.' + c.kind) : providerName(c.provider)}</span>}
      </span>
      <span className="col-start-2 min-w-0 md:col-start-auto">
        <ChannelStateDot c={c} />
      </span>
      <span className="col-start-2 flex min-w-0 items-center gap-2 text-[12px] md:col-start-auto">
        <span className="ro-mono text-[var(--ro-ink-2)]">{t('ch.list.orders', { n: c.today.orders })}</span>
        <Money minor={c.today.total_minor} currency={currency} className="text-[12px] text-[var(--ro-muted)]" />
        {c.today.waiting > 0 && <span className="shrink-0 rounded-full bg-[var(--ro-bad)] px-1.5 text-[11px] font-semibold leading-[18px] text-white">{tn('ch.strip.new_n', c.today.waiting)}</span>}
      </span>
      <span className="col-start-2 min-w-0 md:col-start-auto">
        <SyncWord c={c} />
      </span>
    </a>
  );
}

function ChannelsTab({ data, onConnect }: { data: ChannelList; onConnect: () => void }): React.JSX.Element {
  const errors = data.channels.filter((c) => c.sync.state === 'error');
  if (data.channels.length === 0) {
    return (
      <Empty
        icon={Bike}
        title={t('ch.list.empty')}
        action={
          <Button variant="primary" icon={Link2} onClick={onConnect}>
            {t('ch.connect.title')}
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <ChannelStrip outlet={data.outlet.id} />
      {errors.length > 0 && (
        <div role="alert" className="flex min-w-0 flex-wrap items-center gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-bad)] bg-[var(--ro-bad-soft)] px-3.5 py-2.5 text-[13px] text-[var(--ro-bad)]">
          <AlertTriangle size={15} aria-hidden className="shrink-0" />
          <span className="ro-wrap min-w-0 flex-1">{t('ch.list.sync_errors', { names: errors.map((c) => c.name).join(', ') })}</span>
          <Button size="sm" icon={RefreshCw} onClick={() => navigate('/channels/c/' + (errors[0]?.id ?? ''))}>
            {t('ch.list.see')}
          </Button>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {data.channels.map((c) => (
          <ChannelRow key={c.id} c={c} currency={data.outlet.currency} />
        ))}
      </div>
    </div>
  );
}

export function ChannelsPage({ params, query }: PageProps): React.JSX.Element {
  const who = useWho();
  const { id: outlet, outlet: o } = useOutlet();
  const edit = can(who, 'channels', 'edit');
  const full = can(who, 'channels', 'full');
  const tq = params['tab'] ?? query.get('tab') ?? 'channels';
  const tab: ChTab = (TABS as string[]).includes(tq) ? (tq as ChTab) : 'channels';
  const live = useOp<ChannelList>('channels.list', { outlet }, CHANNEL_READS, { minGap: 1500, keep: true, name: 'channels.list' });
  const [connect, setConnect] = useState(false);
  const [action, setAction] = useState(0);
  const data = live.data;
  const hasManual = (data?.channels ?? []).some((c) => c.provider === 'manual');
  const tabs: TabDef<ChTab>[] = [
    { value: 'channels', label: t('ch.tab.channels'), icon: Bike },
    { value: 'orders', label: t('ch.tab.orders'), icon: ClipboardList },
    { value: 'payouts', label: t('ch.tab.payouts'), icon: Wallet },
    { value: 'online', label: t('ch.tab.online'), icon: Globe },
    { value: 'qr', label: t('ch.tab.qr'), icon: QrCode },
  ];
  const primary =
    tab === 'channels' && full ? (
      <Button variant="primary" icon={Link2} onClick={() => setConnect(true)}>
        {t('ch.connect.title')}
      </Button>
    ) : tab === 'orders' && edit && hasManual ? (
      <Button variant="primary" icon={Plus} onClick={() => setAction((n) => n + 1)}>
        {t('ch.keyin.title')}
      </Button>
    ) : tab === 'payouts' && edit ? (
      <Button variant="primary" icon={Upload} onClick={() => setAction((n) => n + 1)}>
        {t('ch.pay.import')}
      </Button>
    ) : tab === 'qr' ? (
      <Button variant="primary" icon={Printer} onClick={() => navigate('/print/channels/qr')}>
        {t('ch.qr.print_all')}
      </Button>
    ) : null;
  return (
    <>
      <PageHeader title={t('ch.title')}>
        <IncomingOrders outlet={outlet} currency={o.currency} />
        {primary}
      </PageHeader>
      <PageBody>
        <Tabs
          value={tab}
          onChange={(v) => {
            setAction(0);
            navigate('/channels/' + v);
          }}
          tabs={tabs}
          label={t('ch.title')}
          className="mb-4"
        />
        {data === null && live.error !== null && <LoadError message={live.error} onRetry={live.reload} />}
        {data === null && live.error === null && <Loading />}
        {data !== null && tab === 'channels' && <ChannelsTab data={data} onConnect={() => setConnect(true)} />}
        {data !== null && tab === 'orders' && <OrdersTab data={data} keyIn={action} query={query} />}
        {data !== null && tab === 'payouts' && <PayoutsTab data={data} importing={action} query={query} />}
        {data !== null && tab === 'online' && <OnlineTab outlet={outlet} />}
        {data !== null && tab === 'qr' && <QrTab outlet={outlet} />}
      </PageBody>
      {connect && data !== null && <ConnectDialog data={data} onClose={() => setConnect(false)} />}
    </>
  );
}
