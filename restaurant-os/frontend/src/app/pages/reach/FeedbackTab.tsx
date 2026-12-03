/**
 * Feedback: the score by week, the figures of the last 30 days and the
 * answers; a low score opens with its recovery (your AI agent drafts it, a
 * person sends it or marks it resolved).
 */
import { useEffect, useState } from 'react';
import { Check, MessageSquareText, Send, Sparkle, ThumbsUp } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AgentAskStatus } from '../../components/agent.tsx';
import { Bars, C, Legend } from '../../components/reports/charts.tsx';
import { Button, Disclosure, Empty, Fact, Field, LoadError, Loading, MoneyInput, majorParam, Notice, Panel, Segmented, Select, Sheet, SheetHeader, StatTile, Tag, Textarea } from '../../components/ui.tsx';
import { CHANNEL_ICON, ScoreChip, channelLabel } from '../../components/guests/parts.tsx';
import type { Channel } from '../../components/guests/types.ts';
import type { Feedback, FeedbackList, MessagingSettings } from '../../components/reach/types.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useShell, useWho } from '../../lib/auth.tsx';
import { ago, fmtDay, number } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { href, setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';

const READS = ['feedback', 'asks', 'messaging_settings'];
type Filter = 'all' | 'low' | 'comments' | 'open';

export function FeedbackTab({ query }: { query: URLSearchParams }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'reach', 'edit');
  const [filter, setFilter] = useState<Filter>((query.get('filter') as Filter | null) ?? 'all');
  const list = useOp<FeedbackList>('feedback.list', { filter }, READS, { keep: true, minGap: 1500, name: 'feedback.list' });
  const open = query.get('feedback') ?? '';
  const d = list.data;
  if (d === null) return list.error !== null ? <LoadError message={list.error} onRetry={list.reload} /> : <Loading />;
  const s = d.summary;
  const labels = d.trend.map((w) => fmtDay(w.week));
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <StatTile label={t('re.fb.avg')} value={s.avg_score !== null ? s.avg_score.toFixed(1) : '0.0'} sub={t('re.fb.of5')} tone={s.avg_score === null ? undefined : s.avg_score <= d.low_at ? 'bad' : s.avg_score >= 4 ? 'good' : 'warn'} />
        <StatTile label={t('re.fb.answers')} value={number(s.answered)} />
        <StatTile label={t('re.fb.low')} value={number(s.low)} tone={s.low > 0 ? 'bad' : undefined} />
        <StatTile label={t('re.fb.response')} value={s.response_pct !== null ? s.response_pct + '%' : '0%'} />
        <StatTile label={t('re.fb.open')} value={number(s.open_low)} tone={s.open_low > 0 ? 'warn' : undefined} onClick={s.open_low > 0 ? () => setFilter('open') : undefined} />
      </div>
      <Panel
        index="01"
        label={t('re.fb.by_week')}
        aside={
          <Legend
            items={[
              { label: t('re.fb.legend_avg'), color: C.good },
              { label: t('re.fb.legend_answers'), color: C.ink2, line: true },
            ]}
          />
        }
      >
        <Bars
          labels={labels}
          series={[{ key: 'avg', label: t('re.fb.avg'), color: C.rh, values: d.trend.map((w) => w.avg ?? 0) }]}
          line={{ key: 'count', label: t('re.fb.answers'), values: d.trend.map((w) => w.count), axis: 'right', color: C.ink2, format: (v) => number(v) }}
          colorOf={(i, v) => (d.trend[i]?.count === 0 ? C.grey : v <= d.low_at ? C.bad : v >= 4 ? C.good : C.warn)}
          format={(v) => v.toFixed(1)}
          tickFormat={(v) => v.toFixed(0)}
          floor={5}
          height={180}
          label={t('re.fb.by_week')}
          tipTitle={(i) => t('re.fb.week_of', { day: labels[i] ?? '' })}
        />
      </Panel>
      <Panel
        index="02"
        label={t('re.fb.answers_label')}
        aside={
          <Segmented
            value={filter}
            onChange={setFilter}
            size="sm"
            label={t('re.fb.show')}
            options={[
              { value: 'all', label: t('re.fb.f.all') },
              { value: 'low', label: t('re.fb.f.low') },
              { value: 'comments', label: t('re.fb.f.comments') },
              { value: 'open', label: t('re.fb.f.open') },
            ]}
          />
        }
        flush
      >
        {d.rows.length === 0 ? (
          <Empty icon={ThumbsUp} title={filter === 'all' ? t('re.fb.empty') : t('re.fb.none_here')} />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {d.rows.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => setQuery({ feedback: f.id })} className="ro-focus group flex w-full min-w-0 items-start gap-3 px-3.5 py-3 text-start transition-colors hover:bg-[var(--ro-hover)]">
                  <ScoreChip score={f.score} lowAt={d.low_at} className="mt-0.5" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="ro-wrap text-[13px]">{f.comment !== '' ? f.comment : <span className="text-[var(--ro-muted)]">{t('re.fb.no_comment')}</span>}</span>
                    <span className="ro-wrap text-[12px] text-[var(--ro-muted)]">{[f.guest_name !== '' ? f.guest_name : t('re.fb.guest'), fmtDay(f.day), f.outlet_name, f.table_label, f.staff_name].filter((x) => x !== '').join(' · ')}</span>
                  </span>
                  {f.low && <RecoveryTag status={f.recovery_status} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {edit && <LowMark lowAt={d.low_at} />}
      {open !== '' && <FeedbackSheet key={open} id={open} lowAt={d.low_at} onClose={() => setQuery({ feedback: null })} />}
    </div>
  );
}

function RecoveryTag({ status }: { status: Feedback['recovery_status'] }): React.JSX.Element {
  return <Tag tone={status === 'none' ? 'bad' : status === 'drafted' ? 'warn' : 'good'}>{t('re.fb.rec.' + status)}</Tag>;
}

function LowMark({ lowAt }: { lowAt: number }): React.JSX.Element {
  return (
    <Disclosure>
      <Field label={t('re.fb.low_at')} help={t('re.fb.low_at_hint')}>
        <Select
          value={String(lowAt)}
          onChange={(e) => void op<MessagingSettings>('messages.settings-save', { options: { low_at: Number(e.target.value) } }).then(() => (changed('messaging_settings', 'feedback'), toast.success(t('ui.saved'))))}
          aria-label={t('re.fb.low_at')}
          className="w-[120px]"
        >
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {n}/5
            </option>
          ))}
        </Select>
      </Field>
    </Disclosure>
  );
}

/** One answer with the guest, the visit and the recovery. */
function FeedbackSheet({ id, lowAt, onClose }: { id: string; lowAt: number; onClose: () => void }): React.JSX.Element {
  const who = useWho();
  const shell = useShell();
  const edit = can(who, 'reach', 'edit');
  const f = useOp<Feedback>('feedback.get', { feedback: id }, READS);
  const d = f.data;
  return (
    <Sheet open onClose={onClose} width={560} label={t('re.fb.title')}>
      <SheetHeader title={d !== null ? (d.guest_name !== '' ? d.guest_name : t('re.fb.guest')) : t('re.fb.title')} onClose={onClose} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-4">
        {d === null ? (
          f.error !== null ? (
            <LoadError message={f.error} onRetry={f.reload} />
          ) : (
            <Loading />
          )
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <ScoreChip score={d.score} lowAt={lowAt} className="h-7 px-2 text-[13px]" />
              <p className="ro-wrap min-w-0 flex-1 text-[14px] leading-6">{d.comment !== '' ? d.comment : <span className="text-[var(--ro-muted)]">{t('re.fb.no_comment')}</span>}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Fact label={t('re.fb.day')}>{fmtDay(d.day)}</Fact>
              <Fact label={t('re.fb.outlet')}>{d.outlet_name}</Fact>
              {d.table_label !== '' && <Fact label={t('re.fb.table')}>{d.table_label}</Fact>}
              {d.staff_name !== '' && <Fact label={t('re.fb.server')}>{d.staff_name}</Fact>}
              {d.guest !== '' && (
                <Fact label={t('re.fb.guest')}>
                  <a className="ro-link" href={href('/guests/' + d.guest)}>
                    {d.guest_name}
                  </a>
                </Fact>
              )}
              {d.visit !== undefined && <Fact label={t('re.fb.receipt')}>{d.visit.receipt_no + ' · ' + formatMoney(d.visit.total_minor, d.visit.currency)}</Fact>}
            </div>
            {d.visit !== undefined && d.visit.lines.length > 0 && <div className="ro-wrap text-[13px] text-[var(--ro-ink-2)]">{d.visit.lines.map((l) => (l.qty > 1 ? l.qty + ' x ' : '') + l.name).join(', ')}</div>}
            {d.low && <Recovery d={d} edit={edit} currency={shell.outlets.find((o) => o.id === d.outlet)?.currency ?? d.recovery.currency ?? ''} />}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function Recovery({ d, edit, currency }: { d: Feedback; edit: boolean; currency: string }): React.JSX.Element {
  const r = d.recovery;
  const [message, setMessage] = useState(r.message ?? '');
  const [offer, setOffer] = useState<number | null>(r.offer_minor !== undefined && r.offer_minor > 0 ? r.offer_minor : null);
  const [channel, setChannel] = useState<Channel>(r.channel ?? (d.guest_phone !== '' ? 'sms' : 'email'));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setMessage(r.message ?? '');
    setOffer(r.offer_minor !== undefined && r.offer_minor > 0 ? r.offer_minor : null);
  }, [r.message, r.offer_minor]);
  const cur = r.currency ?? currency;
  const dirty = message !== (r.message ?? '') || (offer ?? 0) !== (r.offer_minor ?? 0) || channel !== (r.channel ?? channel);
  const act = async (name: 'feedback.recovery-draft' | 'feedback.recovery-send' | 'feedback.resolve' | 'feedback.ask-recovery', params: Record<string, unknown>): Promise<void> => {
    setBusy(name);
    setError(null);
    try {
      await op(name, { feedback: d.id, ...params }, { quiet: true });
      changed('feedback', 'asks');
      toast.success(name === 'feedback.recovery-send' ? t('re.fb.sent') : name === 'feedback.ask-recovery' ? t('re.asked') : t('ui.saved'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy('');
    }
  };
  const save = (): Promise<void> => act('feedback.recovery-draft', { message, channel, ...(offer !== null ? { offer: majorParam(offer, cur) } : {}) });
  const done = d.recovery_status === 'sent' || d.recovery_status === 'resolved';
  return (
    <Panel label={t('re.fb.recovery')} aside={<Tag tone={d.recovery_status === 'none' ? 'bad' : d.recovery_status === 'drafted' ? 'warn' : 'good'}>{t('re.fb.rec.' + d.recovery_status)}</Tag>} className="mt-1">
      {d.guest === '' ? (
        <Notice>{t('re.fb.no_guest')}</Notice>
      ) : done ? (
        <div className="flex flex-col gap-2 text-[13px]">
          {r.message !== undefined && r.message !== '' && <p className="ro-wrap whitespace-pre-line">{r.message}</p>}
          {r.offer_minor !== undefined && r.offer_minor > 0 && <Tag tone="rh">{r.offer_name}</Tag>}
          {r.note !== undefined && r.note !== '' && <p className="ro-wrap text-[var(--ro-muted)]">{r.note}</p>}
          <span className="text-[12px] text-[var(--ro-muted)]">{[r.sent_at !== undefined ? ago(r.sent_at) : '', r.resolved_by ?? ''].filter((x) => x !== '').join(' · ')}</span>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {d.ask !== null && <AgentAskStatus ask={d.ask} reads={['feedback']} collection="feedback" />}
          {r.by === 'agent' && (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ro-ink-2)]">
              <Sparkle size={12} aria-hidden />
              {t('re.fb.drafted_by_agent')}
            </span>
          )}
          <Field label={t('re.fb.message')}>
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} disabled={!edit} minRows={3} aria-label={t('re.fb.message')} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('re.fb.offer')} optional help={d.recovery_cap_minor !== null && d.recovery_cap_minor !== undefined ? t('re.fb.cap', { cap: formatMoney(d.recovery_cap_minor, cur) }) : undefined}>
              <MoneyInput value={offer} onChange={setOffer} currency={cur} label={t('re.fb.offer')} />
            </Field>
            <Field label={t('re.fb.send_by')}>
              <Segmented
                value={channel}
                onChange={setChannel}
                size="sm"
                label={t('re.fb.send_by')}
                options={(['sms', 'whatsapp', 'email'] as Channel[]).map((c) => ({ value: c, label: channelLabel(c), icon: CHANNEL_ICON[c] }))}
              />
            </Field>
          </div>
          {error !== null && <Notice tone="bad">{error}</Notice>}
          {edit && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="ghost" icon={Check} busy={busy === 'feedback.resolve'} onClick={() => void act('feedback.resolve', {})}>
                {t('re.fb.resolved')}
              </Button>
              {(d.ask === null || !d.ask.open) && (
                <Button icon={Sparkle} busy={busy === 'feedback.ask-recovery'} onClick={() => void act('feedback.ask-recovery', {})}>
                  {t('re.fb.ask_agent')}
                </Button>
              )}
              <Button icon={MessageSquareText} busy={busy === 'feedback.recovery-draft'} disabled={message.trim() === '' || !dirty} onClick={() => void save()}>
                {t('re.save_draft')}
              </Button>
              <Button variant="primary" icon={Send} busy={busy === 'feedback.recovery-send'} disabled={d.recovery_status !== 'drafted' || dirty} onClick={() => void act('feedback.recovery-send', {})} className={cn(dirty && 'opacity-45')}>
                {t('re.fb.send')}
              </Button>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
