/**
 * Campaigns: the month's budget, slow shifts ahead (draft a campaign with
 * your AI agent), and every campaign. A campaign opens in the builder.
 */
import { useEffect, useState } from 'react';
import { Megaphone, Sparkle } from 'lucide-react';
import { Button, DataTable, Empty, LoadError, Loading, Money, Panel, Tag } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { CHANNEL_ICON, channelLabel } from '../../components/guests/parts.tsx';
import type { Budget, Campaign, SlowShift } from '../../components/reach/types.ts';
import { op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { fmtDay, number } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { CampaignSheet } from './CampaignSheet.tsx';

const READS = ['campaigns', 'messages', 'slow_shifts', 'proposals', 'asks', 'settings'];

export function statusTone(s: Campaign['status']): 'neutral' | 'agent' | 'rh' | 'good' | 'faint' | 'warn' {
  return s === 'draft' ? 'neutral' : s === 'proposed' ? 'agent' : s === 'scheduled' ? 'rh' : s === 'sent' || s === 'sending' ? 'good' : 'faint';
}

export function BudgetBar({ b }: { b: Budget }): React.JSX.Element {
  const pct = b.cap_minor !== null && b.cap_minor > 0 ? Math.min(100, (b.spent_minor / b.cap_minor) * 100) : 0;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <span className="ro-label">{t('re.camp.budget')}</span>
      <span className="ro-num text-[13px]">
        {b.cap_minor !== null ? t('re.camp.spent_of', { spent: formatMoney(b.spent_minor, b.currency), cap: formatMoney(b.cap_minor, b.currency) }) : t('re.camp.spent', { spent: formatMoney(b.spent_minor, b.currency) })}
      </span>
      {b.cap_minor !== null ? (
        <span className="h-1.5 min-w-[80px] flex-1 overflow-hidden rounded-full bg-[var(--ro-sunk)]" aria-hidden>
          <span className="block h-full rounded-full" style={{ width: pct + '%', background: pct >= 90 ? 'var(--ro-bad)' : pct >= 70 ? 'var(--ro-warn)' : 'var(--ro-ink-2)' }} />
        </span>
      ) : (
        <Tag tone="faint">{t('re.camp.no_cap')}</Tag>
      )}
    </div>
  );
}

export function CampaignsTab({ adding, query }: { adding: number; query: URLSearchParams }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'reach', 'edit');
  const list = useOp<{ campaigns: Campaign[]; budget: Budget }>('campaigns.list', {}, READS, { keep: true, minGap: 1500, name: 'campaigns.list' });
  const shifts = useOp<{ slow_shifts: SlowShift[] }>('campaigns.slow-shifts', {}, READS, { name: 'campaigns.slow-shifts' });
  const open = query.get('campaign') ?? '';
  const [busy, setBusy] = useState('');
  useEffect(() => {
    if (adding > 0) setQuery({ campaign: 'new' });
  }, [adding]);
  const draftFor = async (s: SlowShift): Promise<void> => {
    setBusy(s.id);
    try {
      const r = await op<{ campaign: Campaign }>('campaigns.ask', { outlet: s.outlet, slow_shift: s.id, name: t('re.camp.fill', { period: s.period, day: fmtDay(s.day) }) });
      changed('campaigns', 'slow_shifts');
      toast.success(t('re.asked'));
      setQuery({ campaign: r.campaign.id });
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const d = list.data;
  if (d === null) return list.error !== null ? <LoadError message={list.error} onRetry={list.reload} /> : <Loading />;
  const cols: Column<Campaign>[] = [
    {
      key: 'name',
      label: t('re.camp.col.name'),
      width: 'minmax(180px,2fr)',
      phone: 'title',
      render: (c) => (
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="ro-wrap min-w-0 font-medium">{c.name}</span>
          {c.made_by === 'agent' && (
            <Tag tone="agent">
              <Sparkle size={10} aria-hidden className="me-1" />
              {t('ui.agent_short')}
            </Tag>
          )}
        </span>
      ),
    },
    {
      key: 'channel',
      label: t('re.camp.col.channel'),
      width: '120px',
      render: (c) => {
        const Icon = CHANNEL_ICON[c.channel];
        return (
          <span className="inline-flex items-center gap-1.5">
            <Icon size={14} aria-hidden className="text-[var(--ro-muted)]" />
            {channelLabel(c.channel)}
          </span>
        );
      },
    },
    { key: 'status', label: t('re.camp.col.status'), width: '120px', phone: 'end', render: (c) => <Tag tone={statusTone(c.status)}>{t('re.camp.st.' + c.status)}</Tag> },
    { key: 'recipients', label: t('re.camp.col.recipients'), width: '110px', align: 'right', mono: true, render: (c) => number(c.status === 'sent' ? c.sent.sent + c.sent.queued : (c.estimate.recipients ?? 0)) },
    { key: 'cost', label: t('re.camp.col.cost'), width: '120px', align: 'right', mono: true, hideBelow: 'lg', render: (c) => (c.status === 'sent' ? <Money minor={c.sent.cost_minor} currency={c.currency} /> : c.estimate.cost_minor !== undefined && c.estimate.cost_minor !== null ? <Money minor={c.estimate.cost_minor} currency={c.currency} /> : '') },
    { key: 'when', label: t('re.camp.col.when'), width: '110px', render: (c) => fmtDay(c.sent_at !== '' ? c.sent_at : c.schedule_at !== '' ? c.schedule_at : c.created) },
  ];
  const ss = (shifts.data?.slow_shifts ?? []).filter((s) => s.campaign_status !== 'sent');
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="ro-panel px-3.5 py-3">
        <BudgetBar b={d.budget} />
      </div>
      {ss.length > 0 && (
        <Panel index="01" label={t('re.camp.slow')} flush>
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {ss.map((s) => (
              <li key={s.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-[13px]">
                <span className="ro-mono ro-num w-[96px] shrink-0">{fmtDay(s.day, { weekday: true })}</span>
                <span className="min-w-0 flex-1 font-medium">{s.period}</span>
                <span className="text-[12px] text-[var(--ro-muted)]">{t('re.camp.booked', { n: s.booked_covers, cap: s.capacity })}</span>
                <Tag tone={s.fill_pct < 30 ? 'bad' : 'warn'}>{Math.round(s.fill_pct)}%</Tag>
                {s.campaign !== '' ? (
                  <Button size="sm" onClick={() => setQuery({ campaign: s.campaign })}>
                    {t('re.camp.open')}
                  </Button>
                ) : (
                  edit && (
                    <Button size="sm" variant="ghost" icon={Sparkle} busy={busy === s.id} onClick={() => void draftFor(s)}>
                      {t('re.camp.draft_agent')}
                    </Button>
                  )
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {d.campaigns.length === 0 ? (
        <Empty icon={Megaphone} title={t('re.camp.empty')} />
      ) : (
        <div className="ro-panel">
          <DataTable columns={cols} rows={d.campaigns} rowKey={(c) => c.id} onRowClick={(c) => setQuery({ campaign: c.id })} label={t('re.tab.campaigns')} />
        </div>
      )}
      {open !== '' && <CampaignSheet key={open} id={open} onClose={() => setQuery({ campaign: null })} onOpen={(id) => setQuery({ campaign: id })} />}
    </div>
  );
}
