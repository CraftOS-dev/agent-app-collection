/**
 * Settings, Outlets, Fiscal: what the outlet's rule pack asks (required,
 * the kind of device or service, the pack and its sources), the provider
 * that meets it (a choice by country), connecting it with the provider's
 * credentials (sealed on the server, never shown again), its status, the
 * last signature and outages, a sandbox test, and, where the pack requires
 * one and nothing is connected, the record that a certified till is used
 * alongside. Advanced settings, the signing journal and the details for
 * the tax office's notification sit under More options. One primary
 * action: Connect (or Save).
 */
import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, FlaskConical, Landmark, PlugZap, RotateCcw, Unplug } from 'lucide-react';
import { Button, DataTable, Disclosure, Empty, Fact, Field, Input, LoadError, Loading, Notice, Panel, Segmented, Select, StatusDot, Tag, Toggle, confirmPin, toast } from '../ui.tsx';
import type { Column } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { allowed, useWho } from '../../lib/auth.tsx';
import { ago, fmtDateTime } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { ExternalDialog, kindName } from './FiscalBlocked.tsx';
import type { FiscalStatus, JournalRow } from './types.ts';

const READS = ['fiscal_outlets', 'fiscal_tx', 'outlets', 'rule_packs', 'outlet_packs'];
const MY_STATES: [string, string][] = [
  ['01', 'Johor'],
  ['02', 'Kedah'],
  ['03', 'Kelantan'],
  ['04', 'Melaka'],
  ['05', 'Negeri Sembilan'],
  ['06', 'Pahang'],
  ['07', 'Pulau Pinang'],
  ['08', 'Perak'],
  ['09', 'Perlis'],
  ['10', 'Selangor'],
  ['11', 'Terengganu'],
  ['12', 'Sabah'],
  ['13', 'Sarawak'],
  ['14', 'Wilayah Persekutuan Kuala Lumpur'],
  ['15', 'Wilayah Persekutuan Labuan'],
  ['16', 'Wilayah Persekutuan Putrajaya'],
];

type Form = Record<string, string>;

function envWord(env: string): string {
  return env === '' ? '' : t('fiscal.env.' + env);
}

function utcOf(unix: string | undefined): string {
  const n = Number(unix ?? '');
  return unix === undefined || unix === '' || !Number.isFinite(n) ? '' : new Date(n * 1000).toISOString().replace('.000Z', 'Z');
}

function myForm(s: FiscalStatus): Form {
  const c = s.provider === 'myinvois' ? s.config : {};
  const v = (k: string, d = ''): string => (c[k] === undefined || c[k] === '' ? d : String(c[k]));
  return {
    env: s.provider === 'myinvois' && s.env !== '' ? s.env : 'sandbox',
    client_id: '',
    client_secret: '',
    tin: v('tin'),
    brn: v('brn'),
    name: v('name'),
    msic: v('msic', '56101'),
    activity: v('activity', 'Restaurants'),
    phone: v('phone'),
    email: v('email'),
    address1: v('address1'),
    address2: v('address2'),
    city: v('city'),
    postcode: v('postcode'),
    state: v('state'),
    sst: v('sst'),
    cutoff_day: v('cutoff_day', '3'),
    delivery: v('delivery', 'include'),
    tax_type: v('tax_type', '02'),
    intermediary: v('intermediary', 'false'),
  };
}

function TextField({ form, set, k, label, secret, optional, inputMode }: { form: Form; set: (k: string, v: string) => void; k: string; label: string; secret?: boolean | undefined; optional?: boolean | undefined; inputMode?: 'numeric' | 'tel' | 'email' | undefined }): React.JSX.Element {
  return (
    <Field label={label} optional={optional}>
      <Input type={secret === true ? 'password' : 'text'} autoComplete={secret === true ? 'new-password' : 'off'} inputMode={inputMode} value={form[k] ?? ''} onChange={(e) => set(k, e.target.value)} aria-label={label} />
    </Field>
  );
}

/** The fiskaly connect form: API key and secret; an existing TSS and client under More options. */
function FiskalyForm({ s, onDone }: { s: FiscalStatus; onDone: () => void }): React.JSX.Element {
  const [form, setForm] = useState<Form>({ api_key: '', api_secret: '', tss_id: '', tse_client_id: '' });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string): void => setForm((f) => ({ ...f, [k]: v }));
  const again = s.provider === 'fiskaly' && s.has_credentials;
  const ok = (again || (form['api_key'] !== '' && form['api_secret'] !== '')) && (form['tss_id'] === '') === (form['tse_client_id'] === '');
  const connect = async (): Promise<void> => {
    setBusy(true);
    try {
      const r = await op<FiscalStatus>('fiscal.connect', { outlet: s.outlet.id, provider: 'fiskaly', ...Object.fromEntries(Object.entries(form).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, v.trim()])) }, { pin: { title: t('fiscal.connect_pin', { name: 'fiskaly' }) } });
      changed('fiscal_outlets', 'fiscal_tx');
      if (r.connected === true) toast.success(t('fiscal.connected_toast'));
      else toast.error(r.error?.message ?? t('fiscal.failed'));
      onDone();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField form={form} set={set} k="api_key" label={t('fiscal.f.api_key')} secret optional={again} />
        <TextField form={form} set={set} k="api_secret" label={t('fiscal.f.api_secret')} secret optional={again} />
      </div>
      <Disclosure label={t('ui.more_options')}>
        <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
          <TextField form={form} set={set} k="tss_id" label={t('fiscal.f.tss_id')} optional />
          <TextField form={form} set={set} k="tse_client_id" label={t('fiscal.f.tse_client_id')} optional />
        </div>
      </Disclosure>
      <div className="flex justify-end">
        <Button variant="primary" icon={PlugZap} busy={busy} disabled={!ok} onClick={() => void connect()}>
          {again ? t('fiscal.connect_again') : t('fiscal.connect')}
        </Button>
      </div>
    </div>
  );
}

/** The MyInvois form: environment, API client, the taxpayer; rules under More options. Connect, or Save once connected. */
function MyInvoisForm({ s, onDone }: { s: FiscalStatus; onDone: () => void }): React.JSX.Element {
  const [form, setForm] = useState<Form>(() => myForm(s));
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string): void => setForm((f) => ({ ...f, [k]: v }));
  const connected = s.provider === 'myinvois' && s.status === 'connected';
  const again = s.provider === 'myinvois' && s.has_credentials;
  const need = ['tin', 'brn', 'name', 'msic', 'activity', 'phone', 'address1', 'city', 'postcode', 'state'];
  const ok = need.every((k) => (form[k] ?? '').trim() !== '') && (again || ((form['client_id'] ?? '') !== '' && (form['client_secret'] ?? '') !== ''));
  const params = (): Record<string, unknown> => {
    const out: Record<string, unknown> = { outlet: s.outlet.id };
    for (const [k, v] of Object.entries(form)) {
      if (k === 'env' && connected) continue;
      if ((k === 'client_id' || k === 'client_secret') && (connected || v === '')) continue;
      if (k === 'intermediary') out[k] = v === 'true';
      else if (k === 'cutoff_day') out[k] = Number(v);
      else out[k] = v.trim();
    }
    return out;
  };
  const go = async (): Promise<void> => {
    setBusy(true);
    try {
      if (connected) {
        await op('fiscal.settings', params(), { pin: { title: t('fiscal.settings_pin') } });
        toast.success(t('ui.saved'));
      } else {
        const r = await op<FiscalStatus>('fiscal.connect', { ...params(), provider: 'myinvois' }, { pin: { title: t('fiscal.connect_pin', { name: 'MyInvois' }) } });
        if (r.connected === true) toast.success(t('fiscal.connected_toast'));
        else toast.error(r.error?.message ?? t('fiscal.failed'));
      }
      changed('fiscal_outlets');
      onDone();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      {!connected && (
        <>
          <Segmented
            value={form['env'] === 'production' ? 'production' : 'sandbox'}
            onChange={(v) => set('env', v)}
            label={t('fiscal.f.env')}
            options={[
              { value: 'sandbox', label: t('fiscal.env.sandbox') },
              { value: 'production', label: t('fiscal.env.production') },
            ]}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField form={form} set={set} k="client_id" label={t('fiscal.f.client_id')} secret optional={again} />
            <TextField form={form} set={set} k="client_secret" label={t('fiscal.f.client_secret')} secret optional={again} />
          </div>
        </>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField form={form} set={set} k="name" label={t('fiscal.f.name')} />
        <TextField form={form} set={set} k="tin" label={t('fiscal.f.tin')} />
        <TextField form={form} set={set} k="brn" label={t('fiscal.f.brn')} />
        <TextField form={form} set={set} k="phone" label={t('fiscal.f.phone')} inputMode="tel" />
        <TextField form={form} set={set} k="address1" label={t('fiscal.f.address')} />
        <TextField form={form} set={set} k="city" label={t('fiscal.f.city')} />
        <TextField form={form} set={set} k="postcode" label={t('fiscal.f.postcode')} inputMode="numeric" />
        <Field label={t('fiscal.f.state')}>
          <Select value={form['state'] ?? ''} onChange={(e) => set('state', e.target.value)} aria-label={t('fiscal.f.state')}>
            <option value="">{t('fiscal.f.choose')}</option>
            {MY_STATES.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Disclosure label={t('ui.more_options')}>
        <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
          <TextField form={form} set={set} k="sst" label={t('fiscal.f.sst')} optional />
          <TextField form={form} set={set} k="email" label={t('fiscal.f.email')} optional inputMode="email" />
          <TextField form={form} set={set} k="address2" label={t('fiscal.f.address2')} optional />
          <TextField form={form} set={set} k="msic" label={t('fiscal.f.msic')} inputMode="numeric" />
          <TextField form={form} set={set} k="activity" label={t('fiscal.f.activity')} />
          <Field label={t('fiscal.f.cutoff_day')}>
            <Select value={form['cutoff_day'] ?? '3'} onChange={(e) => set('cutoff_day', e.target.value)} aria-label={t('fiscal.f.cutoff_day')}>
              {[1, 2, 3, 4, 5, 6].map((d) => (
                <option key={d} value={String(d)}>
                  {d}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('fiscal.f.delivery')}>
            <Select value={form['delivery'] ?? 'include'} onChange={(e) => set('delivery', e.target.value)} aria-label={t('fiscal.f.delivery')}>
              <option value="include">{t('fiscal.f.delivery_include')}</option>
              <option value="exclude">{t('fiscal.f.delivery_exclude')}</option>
            </Select>
          </Field>
          <Field label={t('fiscal.f.tax_type')}>
            <Select value={form['tax_type'] ?? '02'} onChange={(e) => set('tax_type', e.target.value)} aria-label={t('fiscal.f.tax_type')}>
              {['02', '01', '06', 'E'].map((c) => (
                <option key={c} value={c}>
                  {t('fiscal.tax_type.' + c)}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex cursor-pointer items-center gap-2 pb-1 text-[13px] sm:col-span-2">
            <Toggle checked={form['intermediary'] === 'true'} onChange={(v) => set('intermediary', v ? 'true' : 'false')} label={t('fiscal.f.intermediary')} />
            {t('fiscal.f.intermediary')}
          </label>
        </div>
      </Disclosure>
      <div className="flex justify-end">
        <Button variant="primary" icon={connected ? CheckCircle2 : PlugZap} busy={busy} disabled={!ok} onClick={() => void go()}>
          {connected ? t('ui.save') : again ? t('fiscal.connect_again') : t('fiscal.connect')}
        </Button>
      </div>
    </div>
  );
}

function Journal({ outlet }: { outlet: string }): React.JSX.Element {
  const j = useOp<{ transactions: JournalRow[] }>('fiscal.journal', { outlet, limit: 30 }, ['fiscal_tx'], { minGap: 2000 });
  if (j.data === null) return j.error !== null ? <LoadError message={j.error} onRetry={j.reload} /> : <Loading className="min-h-24" />;
  const cols: Column<JournalRow>[] = [
    { key: 'kind', label: t('fiscal.j.kind'), width: 'minmax(110px,1fr)', phone: 'title', render: (x) => t('fiscal.j.kind_' + x.kind) + (x.receipt_no !== '' ? ' · ' + x.receipt_no : '') },
    { key: 'no', label: t('fiscal.j.number'), mono: true, align: 'right', render: (x) => x.number },
    { key: 'counter', label: t('fiscal.j.counter'), mono: true, align: 'right', render: (x) => x.counter },
    { key: 'end', label: t('fiscal.j.end'), mono: true, render: (x) => utcOf(x.time_end) },
    { key: 'state', label: t('fiscal.j.state'), phone: 'end', render: (x) => <Tag tone={x.state === 'finished' ? (x.late ? 'warn' : 'good') : x.state === 'failed' ? 'bad' : 'faint'} title={x.error}>{t('fiscal.j.state_' + x.state)}</Tag> },
  ];
  return j.data.transactions.length === 0 ? <Empty icon={Landmark} title={t('fiscal.j.none')} /> : <DataTable label={t('fiscal.journal')} rows={j.data.transactions} columns={cols} rowKey={(x) => x.id} />;
}

export function OutletFiscal({ outlet }: { outlet: string }): React.JSX.Element {
  const who = useWho();
  const full = allowed(who, 'admin:full');
  const s = useOp<FiscalStatus>('fiscal.status', { outlet }, READS, { minGap: 1500 });
  const [choice, setChoice] = useState<string>('');
  const [external, setExternal] = useState(false);
  const [busy, setBusy] = useState('');
  const data = s.data;
  useEffect(() => {
    if (data !== null && choice === '') setChoice(data.provider !== 'none' ? data.provider : (data.choices[0]?.code ?? ''));
  }, [data, choice]);
  if (data === null) return s.error !== null ? <LoadError message={s.error} onRetry={s.reload} /> : <Loading />;
  const connected = data.status === 'connected' && data.provider !== 'none';
  const act = async (name: 'fiscal.test' | 'fiscal.retry' | 'fiscal.disconnect' | 'fiscal.external', key: string, extra: Record<string, unknown> = {}): Promise<void> => {
    setBusy(key);
    try {
      if (name === 'fiscal.disconnect' || name === 'fiscal.external') {
        const pin = await confirmPin(name === 'fiscal.disconnect' ? t('fiscal.disconnect_confirm') : t('fiscal.external.take_back_confirm'), name === 'fiscal.disconnect' ? t('fiscal.disconnect') : t('fiscal.external.take_back'), 'danger');
        if (pin === null) return;
        await op(name, { outlet, pin, ...extra });
      } else {
        const r = await op<{ ok?: boolean; error?: string; done?: number; tried?: number }>(name, { outlet });
        if (name === 'fiscal.test') r.ok === true ? toast.success(t('fiscal.test_ok')) : toast.error(r.error ?? t('fiscal.failed'));
        else toast.success(t('fiscal.retried', { done: r.done ?? 0, tried: r.tried ?? 0 }));
      }
      changed('fiscal_outlets', 'fiscal_tx');
      s.reload();
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const cfg = data.config;
  const sig = data.last_signature;
  return (
    <div className="flex flex-col gap-3">
      <Panel index="01" label={t('fiscal.p.duty')} bodyClass="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact label={t('fiscal.required')}>{data.required ? <Tag tone="warn">{t('fiscal.yes')}</Tag> : <Tag tone="faint">{t('fiscal.no')}</Tag>}</Fact>
          <Fact label={t('fiscal.kind')}>{kindName(data.kind)}</Fact>
          <Fact label={t('fiscal.pack')} mono>
            {data.pack !== '' ? <a href={`#/packs/${data.pack}`} className="ro-focus ro-link">{data.pack}</a> : '·'}
          </Fact>
          <Fact label={t('fiscal.state')}>
            {data.blocked ? <StatusDot tone="bad" label={t('fiscal.blocked_word')} /> : connected ? <StatusDot tone="good" label={t('fiscal.connected')} /> : data.external ? <StatusDot tone="warn" label={t('fiscal.external.word')} /> : <StatusDot tone="faint" label={t('fiscal.not_connected')} />}
          </Fact>
        </div>
        {data.reason !== '' && <p className="ro-wrap text-[13px] leading-[1.5]">{data.reason}</p>}
        {data.country_hint !== null && <Notice tone="neutral">{t('fiscal.country_hint', { kind: kindName(data.country_hint.kind) })}</Notice>}
        {data.sources.length > 0 && (
          <Disclosure label={t('fiscal.sources')}>
            <ul className="flex flex-col gap-1 pt-1">
              {data.sources.map((x) => (
                <li key={x.url} className="min-w-0">
                  <a href={x.url} target="_blank" rel="noreferrer" className="ro-focus ro-link inline-flex max-w-full items-center gap-1 text-[12px]">
                    <ExternalLink size={12} aria-hidden className="shrink-0" />
                    <span className="truncate">{x.title}</span>
                    <span className="ro-mono shrink-0 text-[11px] text-[var(--ro-muted)]">{x.retrieved}</span>
                  </a>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </Panel>

      {data.choices.length > 0 && (
        <Panel
          index="02"
          label={t('fiscal.p.provider')}
          aside={connected ? <Tag tone="neutral">{envWord(data.env)}</Tag> : undefined}
          bodyClass="flex flex-col gap-4"
        >
          {connected ? (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <StatusDot tone={data.outage_since !== '' ? 'bad' : 'good'} label={data.outage_since !== '' ? t('fiscal.outage_since', { at: fmtDateTime(data.outage_since) }) : t('fiscal.connected_as', { name: data.choices.find((c) => c.code === data.provider)?.name ?? data.provider })} />
                {data.failed > 0 && <Tag tone="bad">{t('fiscal.failed_n', { n: data.failed })}</Tag>}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.provider === 'fiskaly' ? (
                  <>
                    <Fact label={t('fiscal.tss_serial')} mono>
                      <span className="ro-wrap text-[11.5px]">{String(cfg['tss_serial'] ?? '')}</span>
                    </Fact>
                    <Fact label={t('fiscal.client_serial')} mono>
                      {String(cfg['client_serial'] ?? '')}
                    </Fact>
                    <Fact label={t('fiscal.last_signature')} mono>
                      {sig.tx_number !== undefined ? t('fiscal.last_sig_value', { n: sig.tx_number ?? '', c: sig.signature_counter ?? '', at: ago(sig.at ?? '') }) : '·'}
                    </Fact>
                  </>
                ) : (
                  <>
                    <Fact label={t('fiscal.f.name')}>{String(cfg['name'] ?? '')}</Fact>
                    <Fact label={t('fiscal.f.tin')} mono>
                      {String(cfg['tin'] ?? '')}
                    </Fact>
                    <Fact label={t('fiscal.last_ok')}>{data.last_ok_at !== '' ? ago(data.last_ok_at) : '·'}</Fact>
                  </>
                )}
              </div>
              {full && (
                <div className="flex flex-wrap gap-2">
                  <Button icon={FlaskConical} busy={busy === 'test'} onClick={() => void act('fiscal.test', 'test')}>
                    {t('fiscal.test')}
                  </Button>
                  {data.failed > 0 && (
                    <Button icon={RotateCcw} busy={busy === 'retry'} onClick={() => void act('fiscal.retry', 'retry')}>
                      {t('fiscal.retry')}
                    </Button>
                  )}
                </div>
              )}
              <Disclosure label={t('ui.more_options')}>
                <div className="flex flex-col gap-4 pt-2">
                  {data.provider === 'myinvois' && full && <MyInvoisForm key={data.connected_at} s={data} onDone={s.reload} />}
                  {data.provider === 'fiskaly' && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Fact label={t('fiscal.bsi')} mono>
                        {String(cfg['bsi_certification_id'] ?? '') || '·'}
                      </Fact>
                      <Fact label={t('fiscal.in_service')}>{fmtDateTime(data.connected_at)}</Fact>
                      <Fact label={t('fiscal.tss_id')} mono>
                        <span className="ro-wrap text-[11.5px]">{String(cfg['tss_id'] ?? '')}</span>
                      </Fact>
                      <Fact label={t('fiscal.tse_client_id')} mono>
                        <span className="ro-wrap text-[11.5px]">{String(cfg['client_id'] ?? '')}</span>
                      </Fact>
                    </div>
                  )}
                  {data.outages.length > 0 && (
                    <div className="flex flex-col">
                      <span className="ro-label mb-1">{t('fiscal.outages')}</span>
                      {data.outages.map((o, i) => (
                        <div key={i} className="flex min-h-9 flex-wrap items-center gap-2 border-b border-[var(--ro-hair)] text-[12.5px] last:border-0">
                          <span className="ro-mono">{fmtDateTime(o.from)}</span>
                          <span className="ro-mono text-[var(--ro-muted)]">{o.to !== '' ? fmtDateTime(o.to) : t('fiscal.ongoing')}</span>
                          <Tag tone={o.to === '' ? 'bad' : 'faint'}>{t('fiscal.outage_count', { n: o.count })}</Tag>
                          <span className="ro-wrap min-w-0 flex-1 text-[var(--ro-muted)]">{o.reason}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {data.provider === 'fiskaly' && <Journal outlet={outlet} />}
                  {full && (
                    <div>
                      <Button variant="ghost" icon={Unplug} busy={busy === 'disconnect'} onClick={() => void act('fiscal.disconnect', 'disconnect')}>
                        {t('fiscal.disconnect')}
                      </Button>
                    </div>
                  )}
                </div>
              </Disclosure>
            </>
          ) : full ? (
            <>
              {data.status === 'failed' && data.last_error !== '' && <Notice tone="bad">{t('fiscal.failed_step', { step: t('fiscal.step.' + (data.last_step || 'other')), error: data.last_error })}</Notice>}
              {data.choices.length > 1 && (
                <Segmented value={choice} onChange={setChoice} label={t('fiscal.p.provider')} options={data.choices.map((c) => ({ value: c.code, label: c.name }))} />
              )}
              {data.choices.length === 1 && <span className="text-[14px] font-medium">{data.choices[0]?.name}</span>}
              {choice === 'fiskaly' && <FiskalyForm s={data} onDone={s.reload} />}
              {choice === 'myinvois' && <MyInvoisForm s={data} onDone={s.reload} />}
            </>
          ) : (
            <StatusDot tone="faint" label={t('fiscal.not_connected')} />
          )}
        </Panel>
      )}

      {((data.required && !connected) || data.external) && (
        <Panel index={data.choices.length > 0 ? '03' : '02'} label={t('fiscal.p.external')} bodyClass="flex flex-col gap-3">
          {data.external ? (
            <div className="flex flex-wrap items-center gap-3">
              <StatusDot tone="warn" label={t('fiscal.external.recorded', { who: data.external_by, at: fmtDateTime(data.external_at) })} />
              {data.external_note !== '' && <span className="ro-wrap min-w-0 text-[13px] text-[var(--ro-ink-2)]">{data.external_note}</span>}
              {full && (
                <Button size="sm" variant="ghost" busy={busy === 'external'} onClick={() => void act('fiscal.external', 'external', { on: false })}>
                  {t('fiscal.external.take_back')}
                </Button>
              )}
            </div>
          ) : full ? (
            <div>
              <Button icon={Landmark} onClick={() => setExternal(true)}>
                {t('fiscal.blocked.external')}
              </Button>
            </div>
          ) : (
            <StatusDot tone="faint" label={t('fiscal.not_connected')} />
          )}
        </Panel>
      )}
      {data.choices.length === 0 && !data.required && !data.external && (
        <Empty icon={Landmark} title={t('fiscal.nothing_needed')} />
      )}
      {external && (
        <ExternalDialog
          outlet={outlet}
          onClose={() => setExternal(false)}
          onDone={() => {
            setExternal(false);
            s.reload();
          }}
        />
      )}
    </div>
  );
}
