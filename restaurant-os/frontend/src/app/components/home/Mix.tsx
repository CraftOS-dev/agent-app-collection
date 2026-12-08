/**
 * Home, CHANNEL MIX, TOP ITEMS and TENDERS: today's sales by order type (a
 * donut, a share of the whole), the best-selling items and the tenders taken.
 * Each row opens the matching drill-down in the sales report.
 */
import { LoadError, Panel, Skeleton } from '../ui.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { t, tn } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';
import { BarList, Donut } from '../reports/charts.tsx';
import { count, fmtShare, money, moneyShort } from '../reports/format.ts';
import { modeColor, modeLabel } from '../reports/parts.tsx';
import type { HomeToday } from '../reports/types.ts';
import { useHome } from './data.ts';

function Frame({ index, label, children }: { index?: string | undefined; label: string; children: (d: HomeToday) => React.ReactNode }): React.JSX.Element {
  const { data, error, reload } = useHome();
  return (
    <Panel index={index} label={label} className="h-full">
      {data === null ? error !== null ? <LoadError message={error} onRetry={reload} /> : <Skeleton className="h-[150px] w-full" /> : children(data)}
    </Panel>
  );
}

/** Today's mix, items and tenders show once something is sold today (Home leaves no empty panel). */
export function useSoldToday(): boolean {
  const { data } = useHome();
  return data !== null && (data.top_items.length > 0 || data.tenders.some((x) => x.amount_minor !== 0));
}

/** The order types an outlet of this service style sells, for the empty mix. */
function baseModes(style: HomeToday['service_style']): string[] {
  return style === 'counter' ? ['counter', 'takeaway'] : style === 'tables' ? ['dine_in', 'takeaway'] : ['dine_in', 'counter', 'takeaway'];
}

export function ChannelMixWidget({ index }: HomeWidgetProps): React.JSX.Element {
  return (
    <Frame index={index} label={t('hw.channel_mix')}>
      {(d) => {
        const cur = d.outlet.currency;
        const rows = d.channels.length > 0 ? d.channels : baseModes(d.service_style).map((m) => ({ mode: m, net_minor: 0, checks: 0, share_bp: 0 }));
        const total = rows.reduce((s, r) => s + r.net_minor, 0);
        const pick = (m: string): void => navigate('/reports', { by: 'hour', mode: m });
        return (
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
            <div className="flex justify-center">
              <Donut
                parts={rows.map((r) => ({ key: r.mode, label: modeLabel(r.mode), value: r.net_minor, color: modeColor(r.mode) }))}
                format={(v) => money(v, cur)}
                label={t('hw.channel_mix')}
                onPick={pick}
                center={
                  <span className="flex flex-col items-center leading-tight">
                    <span className="ro-mono ro-num text-[13px]">{moneyShort(total, cur)}</span>
                    <span className="text-[10px] text-[var(--ro-muted)]">{t('hw.total')}</span>
                  </span>
                }
              />
            </div>
            <ul className="flex min-w-0 flex-1 flex-col">
              {/* Column headings, so the amount and the share are never bare figures. */}
              <li aria-hidden className="flex items-center gap-2 px-1.5 pb-1">
                <span className="ro-label min-w-0 flex-1 truncate">{t('hw.mix.col.type')}</span>
                <span className="ro-label whitespace-nowrap">{t('hw.mix.col.sales')}</span>
                <span className="ro-label w-10 whitespace-nowrap text-end">{t('hw.mix.col.share')}</span>
              </li>
              {rows.map((r) => (
                <li key={r.mode}>
                  <button type="button" onClick={() => pick(r.mode)} className="ro-focus flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[3px] px-1.5 py-1 text-start transition-colors hover:bg-[var(--ro-hover)]">
                    <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: modeColor(r.mode) }} />
                    <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--ro-ink-2)]">{modeLabel(r.mode)}</span>
                    <span className="ro-mono ro-num whitespace-nowrap text-[12px]">{money(r.net_minor, cur)}</span>
                    <span className="ro-mono ro-num w-10 whitespace-nowrap text-end text-[12px] text-[var(--ro-muted)]">{fmtShare(r.share_bp)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      }}
    </Frame>
  );
}

export function TopItemsWidget({ index }: HomeWidgetProps): React.JSX.Element {
  return (
    <Frame index={index} label={t('hw.top_items')}>
      {(d) => (
        <BarList
          rows={d.top_items.map((i) => ({ key: i.item, label: i.name, value: i.net_minor, sub: t('hw.qty', { n: count(i.qty) }) }))}
          format={(v) => money(v, d.outlet.currency)}
          label={t('hw.top_items')}
          onPick={(item) => navigate('/reports', { by: 'hour', item })}
          empty={5}
        />
      )}
    </Frame>
  );
}

const TENDER_COLORS = ['var(--ro-rh)', 'var(--ro-lh)', 'var(--ro-ink-2)', 'var(--ro-muted)', 'var(--ro-line-2)'];

/** Tenders as one row: the share of each in a strip, then each tender's amount, share and count. */
export function TendersWidget({ index }: HomeWidgetProps): React.JSX.Element {
  return (
    <Frame index={index} label={t('hw.tenders')}>
      {(d) => {
        const cur = d.outlet.currency;
        const total = d.tenders.reduce((s2, x) => s2 + x.amount_minor, 0);
        const share = (v: number): number => (total > 0 ? Math.round((v * 10000) / total) : 0);
        const color = (i: number): string => TENDER_COLORS[Math.min(i, TENDER_COLORS.length - 1)] ?? 'var(--ro-line-2)';
        return (
          <div className="flex min-w-0 flex-col gap-3.5">
            <div role="img" aria-label={t('hw.tenders')} className="flex h-2.5 w-full min-w-0 gap-px overflow-hidden rounded-[2px] bg-[var(--ro-sunk)]">
              {d.tenders.map((x, i) => (x.amount_minor > 0 ? <span key={x.tender} title={x.name} style={{ width: `${(x.amount_minor / Math.max(1, total)) * 100}%`, background: color(i) }} /> : null))}
            </div>
            {d.tenders.length === 0 ? (
              <div className="ro-mono ro-num text-[15px] text-[var(--ro-muted)]">{money(0, cur)}</div>
            ) : (
              <ul className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-2">
                {/* As many columns as fit at 132 px each (the panel is a half or a whole row), every text line kept inside its column. */}
                {d.tenders.map((x, i) => (
                  <li key={x.tender} className="min-w-0">
                    <button type="button" onClick={() => navigate('/reports', { by: 'hour', tender: x.tender })} className="ro-focus flex w-full min-w-0 cursor-pointer flex-col items-start gap-1 rounded-[3px] px-1.5 py-1 text-start transition-colors hover:bg-[var(--ro-hover)]">
                      <span className="flex w-full min-w-0 items-center gap-1.5 text-[12px] text-[var(--ro-ink-2)]">
                        <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: color(i) }} />
                        <span className="truncate">{x.name}</span>
                      </span>
                      <span className="ro-mono ro-num w-full truncate text-[15px]">{money(x.amount_minor, cur)}</span>
                      <span className="ro-wrap text-[12px] text-[var(--ro-muted)]">
                        {t('hw.tender_share', { share: fmtShare(share(x.amount_minor)) })} · {tn('hw.payments_n', x.count, { n: count(x.count) })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      }}
    </Frame>
  );
}
