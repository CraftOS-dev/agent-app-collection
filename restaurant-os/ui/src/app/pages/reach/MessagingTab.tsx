/**
 * Messaging: how messages leave (email through the server's mail settings,
 * SMS through Twilio, WhatsApp through Meta), each with a test send; the
 * send windows per outlet inside the law of its country; the monthly budget
 * and the gap between offers; prices per message; the country rules; the
 * latest messages. Secret keys are written here and never shown again.
 */
import { useEffect, useState } from 'react';
import { KeyRound, Mail, MessageCircle, MessageSquare, Send } from 'lucide-react';
import { Button, Disclosure, Field, Input, LoadError, Loading, MoneyInput, Notice, Panel, Row, Segmented, StatusDot, Tag, Toggle, toast } from '../../components/ui.tsx';
import { SaveBar } from '../settings/common.tsx';
import { CHANNEL_ICON, channelLabel } from '../../components/guests/parts.tsx';
import type { Channel } from '../../components/guests/types.ts';
import type { MessagingSettings } from '../../components/reach/types.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';

const READS = ['messaging_settings', 'settings', 'messages'];

interface Form {
  email: { on: boolean; from_name: string; from_address: string; host: string; port: string; username: string; password: string; tls: boolean };
  sms: { provider: 'none' | 'twilio'; account: string; from: string };
  whatsapp: { provider: 'none' | 'meta'; phone_number_id: string; business_id: string; mk: string; mkLang: string; ut: string; utLang: string };
  windows: Record<string, { from: string; to: string }>;
  costs: Record<string, { sms: number | null; whatsapp_marketing: number | null; whatsapp_utility: number | null }>;
  gap_days: string;
}

function formOf(s: MessagingSettings): Form {
  const p = s.providers;
  return {
    email: { on: p.email.on, from_name: p.email.from_name, from_address: p.email.from_address, host: p.email.smtp.host, port: String(p.email.smtp.port || 587), username: p.email.smtp.username, password: '', tls: p.email.smtp.tls },
    sms: { provider: p.sms.provider, account: p.sms.account, from: p.sms.from },
    whatsapp: { provider: p.whatsapp.provider, phone_number_id: p.whatsapp.phone_number_id, business_id: p.whatsapp.business_id, mk: p.whatsapp.templates.marketing.name, mkLang: p.whatsapp.templates.marketing.language, ut: p.whatsapp.templates.utility.name, utLang: p.whatsapp.templates.utility.language },
    windows: Object.fromEntries(s.outlets.map((o) => [o.id, { ...o.window }])),
    costs: Object.fromEntries(s.outlets.map((o) => [o.id, { ...o.costs }])),
    gap_days: String(s.options.gap_days),
  };
}

export function MessagingTab(): React.JSX.Element {
  const who = useWho();
  const full = can(who, 'reach', 'full');
  const admin = can(who, 'admin', 'full');
  const s = useOp<MessagingSettings>('messages.settings', {}, READS, { name: 'messages.settings' });
  const recent = useOp<{ messages: { id: string; channel: Channel; to: string; purpose: string; status: string; error: string; body: string; created: string }[] }>('messages.list', { limit: 12 }, ['messages'], { name: 'messages.recent', minGap: 2000 });
  const [f, setF] = useState<Form | null>(null);
  const [cap, setCap] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (s.data !== null) {
      setF(formOf(s.data));
      setCap(s.data.budget.cap_minor);
    }
  }, [s.data]);
  const d = s.data;
  if (d === null || f === null) return s.error !== null ? <LoadError message={s.error} onRetry={s.reload} /> : <Loading />;
  const base = formOf(d);
  const dirty = JSON.stringify({ ...f, email: { ...f.email, password: '' } }) !== JSON.stringify(base) || f.email.password !== '' || cap !== d.budget.cap_minor;
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('messages.settings-save', {
        email: { on: f.email.on, from_name: f.email.from_name, from_address: f.email.from_address, smtp: { host: f.email.host, port: Number(f.email.port || 587), username: f.email.username, password: f.email.password, tls: f.email.tls } },
        sms: f.sms,
        whatsapp: { provider: f.whatsapp.provider, phone_number_id: f.whatsapp.phone_number_id, business_id: f.whatsapp.business_id, templates: { marketing: { name: f.whatsapp.mk, language: f.whatsapp.mkLang }, utility: { name: f.whatsapp.ut, language: f.whatsapp.utLang } } },
        windows: f.windows,
        costs: f.costs,
        options: { gap_days: Number(f.gap_days || 0) },
      });
      if (admin && cap !== d.budget.cap_minor) await op('settings.guards', { campaign_budget_minor_month: cap });
      changed('messaging_settings', 'settings');
      toast.success(t('ui.saved'));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const p = d.providers;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <ProviderPanel index="01" icon={Mail} title={t('re.msg.email')} ready={p.email.ready}>
          <Row label={t('re.msg.email_on')} className="py-0">
            <Toggle checked={f.email.on} disabled={!full} onChange={(v) => setF({ ...f, email: { ...f.email, on: v } })} label={t('re.msg.email_on')} />
          </Row>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <Field label={t('re.msg.from_name')}>
              <Input value={f.email.from_name} onChange={(e) => setF({ ...f, email: { ...f.email, from_name: e.target.value } })} disabled={!full} aria-label={t('re.msg.from_name')} />
            </Field>
            <Field label={t('re.msg.from_address')}>
              <Input value={f.email.from_address} onChange={(e) => setF({ ...f, email: { ...f.email, from_address: e.target.value } })} disabled={!full} inputMode="email" aria-label={t('re.msg.from_address')} />
            </Field>
          </div>
          <Disclosure label={t('re.msg.smtp')} summary={p.email.smtp.on ? p.email.smtp.host : t('re.msg.not_set')}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <Field label={t('re.msg.host')}>
                <Input value={f.email.host} onChange={(e) => setF({ ...f, email: { ...f.email, host: e.target.value } })} disabled={!full} aria-label={t('re.msg.host')} className="ro-mono" />
              </Field>
              <Field label={t('re.msg.port')}>
                <Input value={f.email.port} onChange={(e) => setF({ ...f, email: { ...f.email, port: e.target.value.replace(/[^0-9]/g, '') } })} disabled={!full} inputMode="numeric" aria-label={t('re.msg.port')} className="ro-mono w-[96px]" />
              </Field>
              <Field label={t('re.msg.username')}>
                <Input value={f.email.username} onChange={(e) => setF({ ...f, email: { ...f.email, username: e.target.value } })} disabled={!full} aria-label={t('re.msg.username')} autoComplete="off" />
              </Field>
              <Field label={t('re.msg.password')}>
                <Input type="password" value={f.email.password} onChange={(e) => setF({ ...f, email: { ...f.email, password: e.target.value } })} disabled={!full} aria-label={t('re.msg.password')} autoComplete="new-password" />
              </Field>
              <Row label={t('re.msg.tls')} className="py-0">
                <Toggle checked={f.email.tls} disabled={!full} onChange={(v) => setF({ ...f, email: { ...f.email, tls: v } })} label={t('re.msg.tls')} />
              </Row>
            </div>
          </Disclosure>
          {full && <TestSend channel="email" ready={p.email.ready} />}
        </ProviderPanel>
        <ProviderPanel index="02" icon={MessageSquare} title={t('re.msg.sms')} ready={p.sms.ready}>
          <Segmented value={f.sms.provider} onChange={(v) => full && setF({ ...f, sms: { ...f.sms, provider: v } })} size="sm" label={t('re.msg.provider')} options={[{ value: 'none', label: t('re.msg.none') }, { value: 'twilio', label: 'Twilio' }]} />
          {f.sms.provider === 'twilio' && (
            <>
              <Field label={t('re.msg.account_sid')}>
                <Input value={f.sms.account} onChange={(e) => setF({ ...f, sms: { ...f.sms, account: e.target.value } })} disabled={!full} aria-label={t('re.msg.account_sid')} className="ro-mono" />
              </Field>
              <Field label={t('re.msg.from_number')} help={t('re.msg.from_number_hint')}>
                <Input value={f.sms.from} onChange={(e) => setF({ ...f, sms: { ...f.sms, from: e.target.value } })} disabled={!full} aria-label={t('re.msg.from_number')} className="ro-mono" />
              </Field>
              {full && <KeyField channel="sms" label={t('re.msg.auth_token')} set={p.sms.key_set} />}
            </>
          )}
          {full && <TestSend channel="sms" ready={p.sms.ready} />}
        </ProviderPanel>
        <ProviderPanel index="03" icon={MessageCircle} title={t('re.msg.whatsapp')} ready={p.whatsapp.ready}>
          <Segmented value={f.whatsapp.provider} onChange={(v) => full && setF({ ...f, whatsapp: { ...f.whatsapp, provider: v } })} size="sm" label={t('re.msg.provider')} options={[{ value: 'none', label: t('re.msg.none') }, { value: 'meta', label: 'Meta' }]} />
          {f.whatsapp.provider === 'meta' && (
            <>
              <Field label={t('re.msg.phone_id')}>
                <Input value={f.whatsapp.phone_number_id} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, phone_number_id: e.target.value } })} disabled={!full} aria-label={t('re.msg.phone_id')} className="ro-mono" />
              </Field>
              <div className="grid grid-cols-[minmax(0,1fr)_72px] gap-2">
                <Field label={t('re.msg.tpl_marketing')} help={t('re.msg.tpl_hint')}>
                  <Input value={f.whatsapp.mk} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, mk: e.target.value } })} disabled={!full} aria-label={t('re.msg.tpl_marketing')} className="ro-mono" />
                </Field>
                <Field label={t('re.msg.lang')}>
                  <Input value={f.whatsapp.mkLang} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, mkLang: e.target.value } })} disabled={!full} aria-label={t('re.msg.lang')} className="ro-mono" />
                </Field>
                <Field label={t('re.msg.tpl_utility')}>
                  <Input value={f.whatsapp.ut} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, ut: e.target.value } })} disabled={!full} aria-label={t('re.msg.tpl_utility')} className="ro-mono" />
                </Field>
                <Field label={t('re.msg.lang')}>
                  <Input value={f.whatsapp.utLang} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, utLang: e.target.value } })} disabled={!full} aria-label={t('re.msg.lang')} className="ro-mono" />
                </Field>
              </div>
              <Disclosure>
                <Field label={t('re.msg.business_id')}>
                  <Input value={f.whatsapp.business_id} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, business_id: e.target.value } })} disabled={!full} aria-label={t('re.msg.business_id')} className="ro-mono" />
                </Field>
              </Disclosure>
              {full && <KeyField channel="whatsapp" label={t('re.msg.access_token')} set={p.whatsapp.key_set} />}
            </>
          )}
          {full && <TestSend channel="whatsapp" ready={p.whatsapp.ready} />}
        </ProviderPanel>
      </div>
      <Panel index="04" label={t('re.msg.windows')} flush>
        <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
          {d.outlets.map((o) => {
            const w = f.windows[o.id] ?? o.window;
            return (
              <li key={o.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5">
                <span className="min-w-[120px] flex-1 text-[13px] font-medium">{o.name}</span>
                <span className="flex items-center gap-1.5">
                  <Input type="time" value={w.from} onChange={(e) => setF({ ...f, windows: { ...f.windows, [o.id]: { ...w, from: e.target.value } } })} disabled={!full} aria-label={t('re.msg.from')} className="ro-mono w-[132px]" />
                  <span className="text-[12px] text-[var(--ro-muted)]">{t('re.to')}</span>
                  <Input type="time" value={w.to} onChange={(e) => setF({ ...f, windows: { ...f.windows, [o.id]: { ...w, to: e.target.value } } })} disabled={!full} aria-label={t('re.msg.to')} className="ro-mono w-[132px]" />
                </span>
                {o.legal_window !== null && (
                  <Tag tone="rh" title={o.rules.basis}>
                    {t('re.msg.legal', { channels: o.legal_window.channels.map((c) => channelLabel(c)).join(', '), from: o.legal_window.from, to: o.legal_window.to })}
                  </Tag>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>
      <Panel index="05" label={t('re.msg.budget')} bodyClass="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label={t('re.msg.cap')} help={t('re.msg.cap_hint')}>
          <MoneyInput value={cap} onChange={(v) => admin && setCap(v)} currency={d.budget.currency} label={t('re.msg.cap')} />
        </Field>
        <div>
          <div className="ro-label">{t('re.msg.spent')}</div>
          <div className="ro-mono ro-num mt-2 text-[15px]">{formatMoney(d.budget.spent_minor, d.budget.currency)}</div>
        </div>
        <Field label={t('re.msg.gap')} unit={t('re.days')} help={t('re.msg.gap_hint')}>
          <Input value={f.gap_days} onChange={(e) => setF({ ...f, gap_days: e.target.value.replace(/[^0-9]/g, '') })} disabled={!full} inputMode="numeric" aria-label={t('re.msg.gap')} className="ro-mono w-[96px]" />
        </Field>
      </Panel>
      <Disclosure label={t('re.msg.prices')}>
        <div className="flex flex-col gap-3">
          {d.outlets.map((o) => {
            const c = f.costs[o.id] ?? o.costs;
            const put = (k: keyof typeof c, v: number | null): void => setF({ ...f, costs: { ...f.costs, [o.id]: { ...c, [k]: v } } });
            return (
              <div key={o.id} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(100px,1fr)_repeat(3,minmax(0,1fr))] sm:items-end">
                <span className="text-[13px] font-medium sm:pb-2">{o.name}</span>
                <Field label={t('re.msg.price_sms')} help={o.default_costs.sms !== null ? t('re.msg.default', { v: formatMoney(o.default_costs.sms, o.currency) }) : undefined}>
                  <MoneyInput value={c.sms} onChange={(v) => put('sms', v)} currency={o.currency} label={t('re.msg.price_sms')} />
                </Field>
                <Field label={t('re.msg.price_wa_mk')} help={o.default_costs.whatsapp_marketing !== null ? t('re.msg.default', { v: formatMoney(o.default_costs.whatsapp_marketing, o.currency) }) : undefined}>
                  <MoneyInput value={c.whatsapp_marketing} onChange={(v) => put('whatsapp_marketing', v)} currency={o.currency} label={t('re.msg.price_wa_mk')} />
                </Field>
                <Field label={t('re.msg.price_wa_ut')} help={o.default_costs.whatsapp_utility !== null ? t('re.msg.default', { v: formatMoney(o.default_costs.whatsapp_utility, o.currency) }) : undefined}>
                  <MoneyInput value={c.whatsapp_utility} onChange={(v) => put('whatsapp_utility', v)} currency={o.currency} label={t('re.msg.price_wa_ut')} />
                </Field>
              </div>
            );
          })}
        </div>
      </Disclosure>
      <Disclosure label={t('re.msg.rules')}>
        <div className="flex flex-col gap-3">
          {d.outlets.map((o) => (
            <div key={o.id} className="rounded-[var(--ro-radius)] border border-[var(--ro-line)] p-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{o.name}</span>
                <Tag>{o.country}</Tag>
                <Tag tone={o.rules.verified ? 'good' : 'faint'}>{o.rules.verified ? t('re.msg.verified') : t('re.msg.unverified')}</Tag>
              </div>
              <dl className="mt-2 grid grid-cols-[minmax(110px,auto)_1fr] gap-x-3 gap-y-1 text-[12px]">
                <dt className="text-[var(--ro-muted)]">{t('re.msg.r.prefix')}</dt>
                <dd className="ro-mono">{o.rules.sms_prefix !== '' ? o.rules.sms_prefix : t('ui.none')}</dd>
                <dt className="text-[var(--ro-muted)]">{t('re.msg.r.optout')}</dt>
                <dd className="ro-wrap">{o.rules.opt_out_words.join(', ')}</dd>
                <dt className="text-[var(--ro-muted)]">{t('re.msg.r.line')}</dt>
                <dd className="ro-wrap">{o.rules.opt_out_hint}</dd>
                {o.rules.no_links.length > 0 && (
                  <>
                    <dt className="text-[var(--ro-muted)]">{t('re.msg.r.nolinks')}</dt>
                    <dd>{o.rules.no_links.map((x) => t('re.purpose.' + x)).join(', ')}</dd>
                  </>
                )}
                {o.rules.basis !== '' && (
                  <>
                    <dt className="text-[var(--ro-muted)]">{t('re.msg.r.law')}</dt>
                    <dd className="ro-wrap">{o.rules.basis}</dd>
                  </>
                )}
              </dl>
              {o.rules.sources.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                  {o.rules.sources.map((src) => (
                    <a key={src.url} className="ro-link" href={src.url} target="_blank" rel="noreferrer">
                      {src.title}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </Disclosure>
      <Panel index="06" label={t('re.msg.recent')} flush>
        {(recent.data?.messages ?? []).length === 0 ? (
          <div className="px-3.5 py-4 text-center text-[13px] text-[var(--ro-muted)]">{t('re.msg.none_yet')}</div>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {(recent.data?.messages ?? []).map((m) => {
              const Icon = CHANNEL_ICON[m.channel];
              return (
                <li key={m.id} className="flex min-w-0 items-start gap-2 px-3.5 py-2 text-[12px]">
                  <Icon size={14} aria-label={channelLabel(m.channel)} className="mt-0.5 shrink-0 text-[var(--ro-muted)]" />
                  <span className="ro-mono w-[130px] shrink-0 truncate">{m.to}</span>
                  <span className="ro-wrap min-w-0 flex-1 text-[var(--ro-ink-2)]">{m.error !== '' ? m.error : m.body}</span>
                  <Tag tone={m.status === 'sent' ? 'good' : m.status === 'queued' ? 'neutral' : 'bad'}>{t('re.msg.' + m.status)}</Tag>
                  <span className="hidden w-[64px] shrink-0 text-end text-[var(--ro-muted)] sm:inline">{ago(m.created)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <SaveBar dirty={full && dirty} busy={busy} onSave={() => void save()} onDiscard={() => (setF(base), setCap(d.budget.cap_minor))} />
    </div>
  );
}

function ProviderPanel({ index, icon: Icon, title, ready, children }: { index: string; icon: typeof Mail; title: string; ready: boolean; children: React.ReactNode }): React.JSX.Element {
  return (
    <Panel
      index={index}
      label={
        <span className="inline-flex items-center gap-1.5">
          <Icon size={12} aria-hidden />
          {title}
        </span>
      }
      aside={<StatusDot tone={ready ? 'good' : 'faint'} label={ready ? t('re.msg.ready') : t('re.msg.off')} />}
      bodyClass="flex flex-col gap-3"
    >
      {children}
    </Panel>
  );
}

function KeyField({ channel, label, set }: { channel: 'sms' | 'whatsapp'; label: string; set: boolean }): React.JSX.Element {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('messages.set-key', { channel, key });
      setKey('');
      changed('messaging_settings');
      toast.success(t('re.msg.key_saved'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Field label={label}>
      <div className="flex min-w-0 items-center gap-2">
        <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="new-password" aria-label={label} className="min-w-0 flex-1" placeholder={set ? t('re.msg.key_set') : ''} />
        <Button icon={KeyRound} busy={busy} disabled={key.trim() === ''} onClick={() => void save()}>
          {t('ui.save')}
        </Button>
      </div>
    </Field>
  );
}

function TestSend({ channel, ready }: { channel: Channel; ready: boolean }): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ status: string; error: string } | null>(null);
  const send = async (): Promise<void> => {
    setBusy(true);
    setResult(null);
    try {
      const r = await op<{ message: { status: string; error: string } }>('messages.test', { channel, to, outlet }, { quiet: true });
      setResult(r.message);
      changed('messages');
    } catch (err) {
      setResult({ status: 'failed', error: errMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-1.5 border-t border-[var(--ro-hair)] pt-3">
      <div className="flex min-w-0 items-center gap-2">
        <Input value={to} onChange={(e) => setTo(e.target.value)} inputMode={channel === 'email' ? 'email' : 'tel'} aria-label={t('re.msg.test_to')} placeholder={channel === 'email' ? t('re.msg.test_email') : t('re.msg.test_phone')} className="min-w-0 flex-1" />
        <Button icon={Send} busy={busy} disabled={to.trim() === '' || !ready} onClick={() => void send()}>
          {t('re.msg.test')}
        </Button>
      </div>
      {result !== null && <Notice tone={result.status === 'sent' ? 'good' : 'bad'}>{result.status === 'sent' ? t('re.msg.test_sent') : result.error}</Notice>}
    </div>
  );
}
