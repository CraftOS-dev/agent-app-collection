/**
 * The campaign builder: name, channel, audience (a few big choices, finer
 * rules under More options), the message, and beside it what a guest will
 * get on a phone, who receives it (only guests who agreed), what it costs
 * and what is left of the month's budget. Send is the one primary action and
 * stays off while a rule is broken, nobody can receive it or the budget is
 * short. A sent campaign shows what went out.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Cake, Crown, Hourglass, Repeat, Save, Send, Sparkle, Sparkles, Trash2, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AgentAskStatus } from '../../components/agent.tsx';
import { Button, Checkbox, ChoiceTiles, Dialog, Disclosure, Field, Input, LoadError, Loading, Money, MoneyInput, Notice, Picker, Segmented, Sheet, SheetHeader, Tag, Textarea, confirmAsk } from '../../components/ui.tsx';
import { CHANNEL_ICON, channelLabel } from '../../components/guests/parts.tsx';
import type { Channel } from '../../components/guests/types.ts';
import { PhoneFrame } from '../../components/reach/PhoneFrame.tsx';
import type { Audience, Campaign, Estimate } from '../../components/reach/types.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import { fmtDateTime, number } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { href } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { statusTone } from './CampaignsTab.tsx';

const READS = ['campaigns', 'messages', 'asks', 'proposals', 'guests', 'guest_consents', 'messaging_settings', 'settings'];

interface Draft {
  name: string;
  outlet: string;
  channel: Channel;
  audience: Audience;
  subject: string;
  body: string;
}

export function CampaignSheet({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }): React.JSX.Element {
  const isNew = id === 'new';
  const c = useOp<Campaign>('campaigns.get', { campaign: id }, READS, { skip: isNew });
  const data = isNew ? null : c.data;
  return (
    <Sheet open onClose={onClose} width={1000} label={data?.name ?? t('re.camp.new')}>
      <SheetHeader title={isNew ? t('re.camp.new') : (data?.name ?? t('re.tab.campaigns'))} onClose={onClose} actions={data !== null ? <Tag tone={statusTone(data.status)}>{t('re.camp.st.' + data.status)}</Tag> : undefined} />
      {!isNew && data === null ? (
        c.error !== null ? (
          <LoadError message={c.error} onRetry={c.reload} />
        ) : (
          <Loading />
        )
      ) : data !== null && (data.status === 'sent' || data.status === 'sending' || data.status === 'cancelled') ? (
        <SentView c={data} />
      ) : (
        <Builder campaign={data} onClose={onClose} onOpen={onOpen} />
      )}
    </Sheet>
  );
}

const PRESETS: { value: Audience['preset']; icon: typeof Users }[] = [
  { value: 'everyone', icon: Users },
  { value: 'regulars', icon: Repeat },
  { value: 'first_timers', icon: Sparkles },
  { value: 'lapsed', icon: Hourglass },
  { value: 'birthdays', icon: Cake },
  { value: 'vip', icon: Crown },
];

function Builder({ campaign, onClose, onOpen }: { campaign: Campaign | null; onClose: () => void; onOpen: (id: string) => void }): React.JSX.Element {
  const who = useWho();
  const shell = useShell();
  const { id: here } = useOutlet();
  const edit = can(who, 'reach', 'edit');
  const [d, setD] = useState<Draft>(() => ({
    name: campaign?.name ?? '',
    outlet: campaign?.outlet ?? here,
    channel: campaign?.channel ?? 'sms',
    audience: campaign?.audience ?? { preset: 'regulars' },
    subject: campaign?.subject ?? '',
    body: campaign?.body ?? '',
  }));
  const [est, setEst] = useState<Estimate | null>(campaign?.live ?? null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const tags = useOp<{ tags: { tag: string; count: number }[] }>('guests.list', { limit: 1 }, ['guests'], { name: 'guests.tags' });
  const currency = shell.outlets.find((o) => o.id === d.outlet)?.currency ?? '';
  const sender = shell.business.name !== '' ? shell.business.name : (shell.outlets.find((o) => o.id === d.outlet)?.name ?? '');
  const area = useRef<HTMLTextAreaElement | null>(null);

  // The estimate follows the draft (a quarter second after the last change).
  const key = JSON.stringify([d.outlet, d.channel, d.audience, d.body, d.subject]);
  useEffect(() => {
    const ctl = new AbortController();
    const h = setTimeout(() => {
      void op<Estimate>('campaigns.audience', { outlet: d.outlet, channel: d.channel, audience: d.audience, body: d.body, subject: d.subject }, { quiet: true, signal: ctl.signal })
        .then(setEst)
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(h);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const persist = async (): Promise<string> => {
    const r = await op<{ campaign: Campaign }>('campaigns.save', { ...(campaign !== null ? { campaign: campaign.id } : {}), outlet: d.outlet, name: d.name.trim() !== '' ? d.name : t('re.camp.untitled'), channel: d.channel, audience: d.audience, subject: d.subject, body: d.body }, { quiet: true });
    changed('campaigns');
    return r.campaign.id;
  };
  const run = async (what: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy('');
    }
  };
  const save = (): Promise<void> =>
    run('save', async () => {
      const id = await persist();
      toast.success(t('ui.saved'));
      if (campaign === null) onOpen(id);
    });
  const askAgent = (): Promise<void> =>
    run('ask', async () => {
      const id = await persist();
      await op('campaigns.ask', { campaign: id }, { quiet: true });
      changed('campaigns', 'asks');
      toast.success(t('re.asked'));
      if (campaign === null) onOpen(id);
    });
  const send = (at: string): Promise<void> =>
    run('send', async () => {
      const id = await persist();
      await op('campaigns.send', { campaign: id, ...(at !== '' ? { at } : {}) }, { quiet: true });
      changed('campaigns', 'messages');
      toast.success(at !== '' ? t('re.camp.scheduled') : t('re.camp.sent_toast'));
      setSending(false);
      onClose();
    });
  const remove = async (): Promise<void> => {
    if (campaign === null) return onClose();
    if (!(await confirmAsk(t('re.camp.delete_ask', { name: campaign.name })))) return;
    await run('delete', async () => {
      if (campaign.status === 'scheduled') await op('campaigns.cancel', { campaign: campaign.id }, { quiet: true });
      else await op('campaigns.delete', { campaign: campaign.id, confirm: true }, { quiet: true });
      changed('campaigns');
      onClose();
    });
  };

  const insert = (v: string): void => {
    const el = area.current;
    const at = el !== null ? el.selectionStart : d.body.length;
    const next = d.body.slice(0, at) + v + d.body.slice(at);
    setD({ ...d, body: next });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + v.length, at + v.length);
    });
  };

  const blockers: string[] = [];
  if (est !== null) {
    if (d.body.trim() === '') blockers.push(t('re.camp.b.message'));
    else if (est.problems.length > 0) blockers.push(...est.problems.map((p) => p.message));
    if (!est.ready) blockers.push(t('re.camp.b.provider', { channel: channelLabel(d.channel) }));
    if (est.recipients === 0 && d.body.trim() !== '') blockers.push(t('re.camp.b.nobody'));
    if (est.over_budget) blockers.push(est.cost_minor === null ? t('re.camp.b.price') : t('re.camp.b.budget'));
  }
  const canSend = edit && est !== null && blockers.length === 0;
  const a = d.audience;
  const tagList = tags.data?.tags ?? [];
  const isProposed = campaign?.status === 'proposed';

  return (
    <>
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-1 gap-5 px-4 pb-6 pt-4 md:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-4">
            {campaign !== null && campaign.ask !== null && <AgentAskStatus ask={campaign.ask} reads={['campaigns']} collection="campaigns" />}
            {isProposed && (
              <Notice tone="agent" action={<a className="ro-link shrink-0 text-[12px]" href={href('/inbox/proposals/' + campaign.proposal)}>{t('re.camp.open_proposal')}</a>}>
                {t('re.camp.proposed')}
              </Notice>
            )}
            <Field label={t('re.camp.name')}>
              <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} disabled={!edit} aria-label={t('re.camp.name')} />
            </Field>
            {shell.outlets.length > 1 && (
              <Field label={t('re.camp.outlet')}>
                <Picker value={d.outlet} onChange={(v) => v !== '' && setD({ ...d, outlet: v })} items={shell.outlets.map((o) => ({ value: o.id, label: o.name }))} label={t('re.camp.outlet')} disabled={!edit} />
              </Field>
            )}
            <Field label={t('re.camp.channel')}>
              <Segmented value={d.channel} onChange={(v) => edit && setD({ ...d, channel: v })} label={t('re.camp.channel')} options={(['sms', 'whatsapp', 'email'] as Channel[]).map((ch) => ({ value: ch, label: channelLabel(ch), icon: CHANNEL_ICON[ch] }))} />
            </Field>
            <Field label={t('re.camp.audience')}>
              <ChoiceTiles value={a.preset} onChange={(v) => edit && setD({ ...d, audience: { ...a, preset: v } })} label={t('re.camp.audience')} options={PRESETS.map((p) => ({ value: p.value, label: t('re.aud.' + p.value), icon: p.icon }))} />
            </Field>
            <Disclosure summary={audienceSummary(a)}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {tagList.length > 0 && (
                  <Field label={t('re.camp.tags')} className="sm:col-span-2">
                    <div className="flex flex-wrap gap-1.5">
                      {tagList.map((x) => {
                        const on = (a.tags ?? []).includes(x.tag);
                        return (
                          <button
                            key={x.tag}
                            type="button"
                            aria-pressed={on}
                            disabled={!edit}
                            onClick={() => setD({ ...d, audience: { ...a, tags: on ? (a.tags ?? []).filter((y) => y !== x.tag) : (a.tags ?? []).concat([x.tag]) } })}
                            className={cn('ro-focus ro-tap inline-flex h-7 items-center rounded-[var(--ro-radius-sm)] border px-2 text-[12px] font-medium transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}
                          >
                            {x.tag}
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                )}
                <NumberField label={t('re.camp.visits_min')} value={a.visits_min} onChange={(v) => setD({ ...d, audience: { ...a, visits_min: v } })} disabled={!edit} />
                <NumberField label={t('re.camp.visits_max')} value={a.visits_max} onChange={(v) => setD({ ...d, audience: { ...a, visits_max: v } })} disabled={!edit} />
                <NumberField label={t('re.camp.within')} unit={t('re.days')} value={a.last_visit_within} onChange={(v) => setD({ ...d, audience: { ...a, last_visit_within: v } })} disabled={!edit} />
                <NumberField label={t('re.camp.over')} unit={t('re.days')} value={a.last_visit_over} onChange={(v) => setD({ ...d, audience: { ...a, last_visit_over: v } })} disabled={!edit} />
                <Field label={t('re.camp.spend_min')}>
                  <MoneyInput value={a.spend_min_minor ?? null} onChange={(v) => setD({ ...d, audience: { ...a, spend_min_minor: v ?? undefined } })} currency={currency} label={t('re.camp.spend_min')} />
                </Field>
                <div className="flex items-end pb-1.5">
                  <Checkbox checked={a.outlet_only === true} onChange={(v) => setD({ ...d, audience: { ...a, outlet_only: v || undefined } })} label={t('re.camp.outlet_only')} disabled={!edit} />
                </div>
              </div>
            </Disclosure>
            {d.channel === 'email' && (
              <Field label={t('re.camp.subject')}>
                <Input value={d.subject} onChange={(e) => setD({ ...d, subject: e.target.value })} disabled={!edit} aria-label={t('re.camp.subject')} />
              </Field>
            )}
            <Field label={t('re.camp.message')}>
              <Textarea ref={area} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} disabled={!edit} minRows={4} aria-label={t('re.camp.message')} />
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {['{first_name}', '{outlet}'].map((v) => (
                  <button key={v} type="button" disabled={!edit} onClick={() => insert(v)} className="ro-focus ro-mono inline-flex h-6 items-center rounded-[3px] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-1.5 text-[11px] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]">
                    {v}
                  </button>
                ))}
                {est !== null && d.channel === 'sms' && <span className="ro-mono ms-auto text-[11px] text-[var(--ro-muted)]">{t('re.camp.parts', { n: est.segments })}</span>}
              </div>
            </Field>
          </div>
          <aside className="flex min-w-0 flex-col gap-3 md:sticky md:top-0 md:self-start">
            <PhoneFrame channel={d.channel} text={d.body.trim() === '' ? '' : (est?.preview ?? d.body)} subject={est?.subject ?? d.subject} sender={sender} />
            {est === null ? (
              <Loading className="min-h-[120px]" />
            ) : (
              <div className="ro-panel flex flex-col gap-2 px-3.5 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="ro-label">{t('re.camp.recipients')}</span>
                  <span className="ro-mono ro-num text-[26px] font-light leading-8">{number(est.recipients)}</span>
                </div>
                <Line label={t('re.camp.no_consent')} value={number(est.blocked_no_consent)} hint={t('re.camp.no_consent_hint')} />
                {est.no_address > 0 && <Line label={t(d.channel === 'email' ? 're.camp.no_email' : 're.camp.no_phone')} value={number(est.no_address)} />}
                {est.recent > 0 && <Line label={t('re.camp.recent')} value={number(est.recent)} hint={t('re.camp.recent_hint')} />}
                <div className="my-1 border-t border-[var(--ro-hair)]" />
                <Line label={t('re.camp.per_message')} value={est.per_message_minor === null ? t('re.camp.not_set') : formatMoney(est.per_message_minor, est.currency)} />
                <Line label={t('re.camp.cost')} value={est.cost_minor === null ? t('re.camp.not_set') : formatMoney(est.cost_minor, est.currency)} strong />
                <Line label={t('re.camp.budget_left')} value={est.budget.left_minor === null ? t('re.camp.no_cap') : formatMoney(est.budget.left_minor, est.budget.currency)} tone={est.over_budget ? 'bad' : undefined} />
              </div>
            )}
            {blockers.length > 0 && est !== null && (
              <Notice tone="warn">
                <ul className="flex flex-col gap-1">
                  {blockers.map((b, i) => (
                    <li key={i} className="ro-wrap">
                      {b}
                    </li>
                  ))}
                </ul>
              </Notice>
            )}
            {error !== null && <Notice tone="bad">{error}</Notice>}
          </aside>
        </div>
      </div>
      {edit && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ro-line)] bg-[var(--ro-page)] px-4 py-3">
          {campaign !== null && (
            <Button variant="danger" icon={campaign.status === 'scheduled' ? Ban : Trash2} busy={busy === 'delete'} onClick={() => void remove()} className="me-auto">
              {campaign.status === 'scheduled' ? t('re.camp.cancel') : t('ui.remove')}
            </Button>
          )}
          {(campaign === null || campaign.ask === null || !campaign.ask.open) && (
            <Button variant="ghost" icon={Sparkle} busy={busy === 'ask'} onClick={() => void askAgent()}>
              {t('re.camp.draft_agent')}
            </Button>
          )}
          <Button icon={Save} busy={busy === 'save'} onClick={() => void save()}>
            {t('re.save_draft')}
          </Button>
          <Button variant="primary" icon={Send} disabled={!canSend} onClick={() => setSending(true)}>
            {est !== null && est.recipients > 0 ? t('re.camp.send_n', { n: est.recipients }) : t('re.camp.send')}
          </Button>
        </footer>
      )}
      {sending && est !== null && <SendDialog est={est} channel={d.channel} busy={busy === 'send'} error={error} onClose={() => setSending(false)} onSend={(at) => void send(at)} />}
    </>
  );
}

function audienceSummary(a: Audience): string {
  const parts: string[] = [];
  if ((a.tags ?? []).length > 0) parts.push((a.tags ?? []).join(', '));
  if (a.visits_min !== undefined) parts.push(t('re.camp.s.visits_min', { n: a.visits_min }));
  if (a.last_visit_within !== undefined) parts.push(t('re.camp.s.within', { n: a.last_visit_within }));
  if (a.last_visit_over !== undefined) parts.push(t('re.camp.s.over', { n: a.last_visit_over }));
  if (a.outlet_only === true) parts.push(t('re.camp.outlet_only'));
  return parts.join(' · ');
}

function NumberField({ label, value, onChange, unit, disabled }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; unit?: string | undefined; disabled?: boolean | undefined }): React.JSX.Element {
  return (
    <Field label={label} unit={unit}>
      <Input
        value={value === undefined ? '' : String(value)}
        disabled={disabled}
        inputMode="numeric"
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9]/g, '');
          onChange(v === '' ? undefined : Number(v));
        }}
        aria-label={label}
        className="ro-mono w-[120px]"
      />
    </Field>
  );
}

function Line({ label, value, hint, strong, tone }: { label: string; value: string; hint?: string | undefined; strong?: boolean | undefined; tone?: 'bad' | undefined }): React.JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-2 text-[13px]" title={hint}>
      <span className="text-[var(--ro-ink-2)]">{label}</span>
      <span className={cn('ro-mono ro-num', strong === true && 'font-semibold', tone === 'bad' && 'text-[var(--ro-bad)]')}>{value}</span>
    </div>
  );
}

function SendDialog({ est, channel, busy, error, onClose, onSend }: { est: Estimate; channel: Channel; busy: boolean; error: string | null; onClose: () => void; onSend: (at: string) => void }): React.JSX.Element {
  const [later, setLater] = useState('');
  const at = useMemo(() => (later !== '' ? new Date(later).toISOString() : ''), [later]);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('re.camp.send_ask', { n: est.recipients, channel: channelLabel(channel) })}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Send} busy={busy} onClick={() => onSend(at)}>
            {later !== '' ? t('re.camp.schedule') : t('re.camp.send_now')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="ro-panel px-3 py-2">
            <div className="ro-label">{t('re.camp.recipients')}</div>
            <div className="ro-mono ro-num mt-1 text-[20px]">{number(est.recipients)}</div>
          </div>
          <div className="ro-panel px-3 py-2">
            <div className="ro-label">{t('re.camp.cost')}</div>
            <div className="ro-mono ro-num mt-1 text-[20px]">{est.cost_minor === null ? t('re.camp.not_set') : <Money minor={est.cost_minor} currency={est.currency} />}</div>
          </div>
        </div>
        <Disclosure label={t('re.camp.send_later')}>
          <Field label={t('re.camp.when')}>
            <Input type="datetime-local" value={later} onChange={(e) => setLater(e.target.value)} aria-label={t('re.camp.when')} className="w-[240px]" />
          </Field>
          {at !== '' && <div className="mt-1 text-[12px] text-[var(--ro-muted)]">{fmtDateTime(at)}</div>}
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function SentView({ c }: { c: Campaign }): React.JSX.Element {
  const shell = useShell();
  const sender = shell.business.name;
  return (
    <div className="ro-scroll min-h-0 flex-1 overflow-y-auto">
      <div className="grid grid-cols-1 gap-5 px-4 pb-8 pt-4 md:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile label={t('re.msg.sent')} value={number(c.sent.sent)} />
            <Tile label={t('re.msg.queued')} value={number(c.sent.queued)} />
            <Tile label={t('re.msg.failed')} value={number(c.sent.failed)} tone={c.sent.failed > 0 ? 'bad' : undefined} />
            <Tile label={t('re.camp.cost')} value={formatMoney(c.sent.cost_minor, c.currency)} />
          </div>
          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <div>
              <div className="ro-label">{t('re.camp.audience')}</div>
              <div className="mt-1">{t('re.aud.' + c.audience.preset)}</div>
            </div>
            <div>
              <div className="ro-label">{t('re.camp.col.when')}</div>
              <div className="mt-1">{fmtDateTime(c.sent_at !== '' ? c.sent_at : c.schedule_at)}</div>
            </div>
            <div>
              <div className="ro-label">{t('re.camp.sent_by')}</div>
              <div className="mt-1">{c.sent_by !== '' ? c.sent_by : '-'}</div>
            </div>
            <div>
              <div className="ro-label">{t('re.camp.channel')}</div>
              <div className="mt-1">{channelLabel(c.channel)}</div>
            </div>
          </div>
        </div>
        <PhoneFrame channel={c.channel} text={c.live?.preview ?? c.body} subject={c.live?.subject ?? c.subject} sender={sender} />
      </div>
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: 'bad' | undefined }): React.JSX.Element {
  return (
    <div className="ro-panel px-3 py-2">
      <div className="ro-label">{label}</div>
      <div className={cn('ro-mono ro-num mt-1 text-[18px]', tone === 'bad' && 'text-[var(--ro-bad)]')}>{value}</div>
    </div>
  );
}
