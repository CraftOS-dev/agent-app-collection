/**
 * Home's INCOMING panel: new orders from every channel and guests calling
 * from their table, shown only while something waits. A row opens the
 * Channels place on that order.
 */
import { ConciergeBell, Receipt } from 'lucide-react';
import { Money, Panel } from '../../components/ui.tsx';
import { useIncoming } from '../../components/channels/IncomingOrders.tsx';
import { age, itemsLine, providerIcon } from '../../components/channels/util.tsx';
import { allowed, useOutlet, useShell } from '../../lib/auth.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';

function useAllowedOutlet(): string {
  const shell = useShell();
  const { id } = useOutlet();
  return allowed(shell.who, 'channels:view|register:view') && shell.modules.includes('channels') ? id : '';
}

export function useIncomingShown(): boolean {
  const outlet = useAllowedOutlet();
  const data = useIncoming(outlet, outlet === '');
  return data !== null && data.orders.length + data.calls.length > 0;
}

export function IncomingWidget({ index }: HomeWidgetProps): React.JSX.Element | null {
  const outlet = useAllowedOutlet();
  const { outlet: o } = useOutlet();
  const data = useIncoming(outlet, outlet === '');
  if (data === null) return null;
  return (
    <Panel index={index} label={t('ch.home.incoming')} aside={<a className="ro-link text-[12px]" href="#/channels/orders">{t('ch.home.all')}</a>}>
      <ul className="flex flex-col">
        {data.orders.slice(0, 6).map((x) => {
          const Icon = providerIcon(x.provider, x.kind);
          return (
            <li key={x.id}>
              <a href={'#/channels/orders?order=' + x.id} className="ro-focus -mx-1.5 flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-[var(--ro-radius-sm)] px-1.5 py-1.5 hover:bg-[var(--ro-hover)]">
                <Icon size={15} aria-hidden className="shrink-0 text-[var(--ro-warn)]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{x.channel_name + (x.number > 0 ? ' #' + x.number : '')}</span>
                  <span className="block truncate text-[12px] text-[var(--ro-muted)]">{itemsLine(x.items)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  <Money minor={x.check !== null ? x.check.total_minor : x.total_minor} currency={o.currency} className="text-[12px]" />
                  <span className="ro-mono text-[11px] text-[var(--ro-warn)]">{age(x.age_sec)}</span>
                </span>
              </a>
            </li>
          );
        })}
        {data.calls.slice(0, 6).map((c) => (
          <li key={c.id}>
            <a href="#/channels/orders" className="ro-focus -mx-1.5 flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-[var(--ro-radius-sm)] px-1.5 py-1.5 hover:bg-[var(--ro-hover)]">
              {c.kind === 'bill' ? <Receipt size={15} aria-hidden className="shrink-0 text-[var(--ro-warn)]" /> : <ConciergeBell size={15} aria-hidden className="shrink-0 text-[var(--ro-warn)]" />}
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{c.table_label + ' . ' + (c.kind === 'bill' ? t('ch.call.bill') : t('ch.call.server'))}</span>
              <span className="ro-mono shrink-0 text-[11px] text-[var(--ro-muted)]">{ago(c.at)}</span>
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
