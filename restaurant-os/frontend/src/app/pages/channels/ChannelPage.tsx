/**
 * One channel: its state now (pause, open again, the delay), its settings
 * (prep time, auto accept, auto fire, order limit, price level, commission,
 * tender; hours and menus under More options), the connection (webhook
 * address, the secret's last characters, credentials), what was sent to the
 * platform (menu, 86, statuses) with any errors, and the to-dos a tablet
 * channel leaves for a person.
 */
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, KeyRound, MoreHorizontal, Pause, Play, Power, RefreshCw, Send, Sunset, Timer, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AgentAskStatus } from '../../components/agent.tsx';
import { Button, Dialog, Disclosure, Empty, Field, IconButton, Input, LoadError, Loading, MenuItem, MenuSep, Money, MoneyInput, Notice, PageBody, PageHeader, Panel, PercentInput, Popover, Row, Segmented, Select, StatusDot, Tag, Toggle, confirmAsk } from '../../components/ui.tsx';
import type { Channel, ChannelList, Hours, PriceLevel } from '../../components/channels/types.ts';
import { CHANNEL_READS } from '../../components/channels/types.ts';
import { ChannelStateDot, providerName } from '../../components/channels/util.tsx';
import { Connected, CopyRow } from './ConnectDialog.tsx';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { ago, fmtDateTime, weekday } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, changed, patch, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const SUNDAY = '2026-11-15';

function dayName(dow: number): string {
  const d = new Date(SUNDAY + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + dow);
  return weekday(d.toISOString().slice(0, 10), 'short');
}

function NowPanel({ c, edit }: { c: Channel; edit: boolean }): React.JSX.Element {
  const cur = useOutlet().outlet.currency;
  const run = (fn: () => Promise<unknown>, fields: Partial<Channel>): void => void act([patch(c.id, fields)], fn, CHANNEL_READS);
  const delays = ['0', '5', '10', '20'];
  if (!delays.includes(String(c.delay_min))) delays.push(String(c.delay_min));
  const paused = c.status !== 'open';
  return (
    <Panel index="01" label={t('ch.detail.now')} aside={<ChannelStateDot c={c} />}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="flex flex-col gap-0.5">
            <span className="ro-label">{t('ch.detail.today')}</span>
            <span className="ro-mono text-[20px] font-semibold">{c.today.orders}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="ro-label">{t('ch.detail.sales')}</span>
            <Money minor={c.today.total_minor} currency={cur} className="text-[20px] font-semibold" />
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="ro-label">{t('ch.detail.quote')}</span>
            <span className="ro-mono text-[20px] font-semibold">{t('ch.min', { n: c.quote_min })}</span>
          </div>
        </div>
        {edit && (
          <div className="flex flex-wrap gap-2">
            {paused ? (
              <Button icon={Play} onClick={() => run(() => op('channels.resume', { channel: c.id }), { status: 'open' })}>
                {t('ch.strip.resume')}
              </Button>
            ) : (
              <>
                <Button icon={Pause} onClick={() => run(() => op('channels.pause', { channel: c.id, for: '20' }), { status: 'paused' })}>
                  {t('ch.strip.pause_20')}
                </Button>
                <Button icon={Timer} onClick={() => run(() => op('channels.pause', { channel: c.id, for: '40' }), { status: 'paused' })}>
                  {t('ch.strip.pause_40')}
                </Button>
                <Button icon={Sunset} onClick={() => run(() => op('channels.pause', { channel: c.id, for: 'day' }), { status: 'paused' })}>
                  {t('ch.strip.pause_day')}
                </Button>
                <Button icon={Power} variant="danger" onClick={() => run(() => op('channels.close', { channel: c.id }), { status: 'closed' })}>
                  {t('ch.strip.close')}
                </Button>
              </>
            )}
            <span className="ms-auto flex items-center gap-2">
              <span className="text-[13px] text-[var(--ro-ink-2)]">{t('ch.strip.delay')}</span>
              <Segmented<string>
                size="sm"
                value={String(c.delay_min)}
                onChange={(v) => run(() => op('channels.delay', { channel: c.id, minutes: Number(v) }), { delay_min: Number(v) })}
                label={t('ch.strip.delay')}
                options={delays.map((n) => ({ value: n, label: n === '0' ? t('ch.detail.no_delay') : t('ch.detail.plus_min', { n }) }))}
              />
            </span>
          </div>
        )}
      </div>
    </Panel>
  );
}

function SettingsPanel({ c, list, edit }: { c: Channel; list: ChannelList | null; edit: boolean }): React.JSX.Element {
  const cur = useOutlet().outlet.currency;
  const [form, setForm] = useState(() => ({ name: c.name, prep: String(c.prep_min), throttle: c.throttle.per_15_min > 0 ? String(c.throttle.per_15_min) : '', auto_accept: c.auto_accept, auto_fire: c.auto_fire, price_level: c.price_level, commission: c.commission_bp as number | null, fee: c.order_fee_minor as number | null, tender: c.tender, hoursOwn: c.hours_own, hours: (c.hours ?? list?.outlet.hours ?? []) as Hours[], menus: c.menus, text_guest: c.options.text_guest === true }));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!dirty) setForm({ name: c.name, prep: String(c.prep_min), throttle: c.throttle.per_15_min > 0 ? String(c.throttle.per_15_min) : '', auto_accept: c.auto_accept, auto_fire: c.auto_fire, price_level: c.price_level, commission: c.commission_bp, fee: c.order_fee_minor, tender: c.tender, hoursOwn: c.hours_own, hours: (c.hours ?? list?.outlet.hours ?? []) as Hours[], menus: c.menus, text_guest: c.options.text_guest === true });
  }, [c, list, dirty]);
  const set = (p: Partial<typeof form>): void => {
    setForm({ ...form, ...p });
    setDirty(true);
  };
  const save = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      const params: Record<string, unknown> = { channel: c.id, expected_version: c.version, name: form.name, prep_min: Number(form.prep) || 20, throttle: Number(form.throttle) || 0, auto_accept: form.auto_accept, auto_fire: form.auto_fire, hours: form.hoursOwn ? form.hours : 'outlet', menus: form.menus };
      if (c.kind !== 'qr') params['price_level'] = form.price_level;
      if (c.kind === 'delivery' || c.provider !== 'own') {
        params['commission_bp'] = form.commission ?? 0;
        params['order_fee_minor'] = form.fee ?? 0;
        if (c.provider !== 'own') params['tender'] = form.tender;
      }
      if (c.provider === 'own' && c.kind === 'online') params['options'] = { text_guest: form.text_guest };
      await op('channels.update', params, { quiet: true });
      setDirty(false);
      changed(...CHANNEL_READS);
      toast.success(t('ch.saved'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const platform = c.provider !== 'own';
  return (
    <Panel index="02" label={t('ch.detail.settings')}>
      <fieldset disabled={!edit} className="flex min-w-0 flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('ch.f.name')}>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} aria-label={t('ch.f.name')} />
          </Field>
          <Field label={t('ch.f.prep')} unit={t('ch.unit.min')}>
            <Input value={form.prep} inputMode="numeric" onChange={(e) => set({ prep: e.target.value.replace(/[^0-9]/g, '') })} aria-label={t('ch.f.prep')} />
          </Field>
        </div>
        <Row label={c.kind === 'qr' ? t('ch.qr.send_now') : t('ch.f.auto_fire')}>
          <Toggle checked={form.auto_fire} onChange={(v) => set({ auto_fire: v })} label={t('ch.f.auto_fire')} />
        </Row>
        {c.kind !== 'qr' && (
          <Row label={t('ch.f.auto_accept')}>
            <Toggle checked={form.auto_accept} onChange={(v) => set({ auto_accept: v })} label={t('ch.f.auto_accept')} />
          </Row>
        )}
        {platform && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('ch.f.commission')}>
              <PercentInput value={form.commission} onChange={(v) => set({ commission: v })} label={t('ch.f.commission')} />
            </Field>
            <Field label={t('ch.f.fee')}>
              <MoneyInput value={form.fee} onChange={(v) => set({ fee: v })} currency={cur} label={t('ch.f.fee')} />
            </Field>
            <Field label={t('ch.f.tender')} help={t('ch.f.tender_help')}>
              <Select value={form.tender === 'paid_' + c.id ? '' : form.tender} onChange={(e) => set({ tender: e.target.value })} aria-label={t('ch.f.tender')}>
                {c.provider !== 'own' ? <option value="">{t('ch.f.own_tender', { name: form.name.trim() !== '' ? form.name.trim() : c.name })}</option> : <option value="">{t('ch.f.no_tender')}</option>}
                {(list?.tenders ?? [])
                  .filter((x) => x.kind !== 'platform')
                  .map((x) => (
                    <option key={x.code} value={x.code}>
                      {x.name}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
        )}
        <Disclosure>
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('ch.f.throttle')} help={t('ch.f.throttle_help')}>
                <Input value={form.throttle} inputMode="numeric" placeholder={t('ch.f.no_limit')} onChange={(e) => set({ throttle: e.target.value.replace(/[^0-9]/g, '') })} aria-label={t('ch.f.throttle')} />
              </Field>
              {c.kind !== 'qr' && (
                <Field label={t('ch.f.price_level')} help={t('ch.f.price_level_help')}>
                  <Select value={form.price_level} onChange={(e) => set({ price_level: e.target.value as PriceLevel })} aria-label={t('ch.f.price_level')}>
                    {(['default', 'takeaway', 'delivery', 'online'] as const).map((l) => (
                      <option key={l} value={l}>
                        {t('ch.level.' + l)}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
            {(list?.menus ?? []).length > 0 && (
              <Field label={t('ch.f.menus')}>
                <div className="flex flex-wrap gap-2">
                  {(list?.menus ?? []).map((m) => {
                    const on = form.menus.includes(m.id);
                    return (
                      <Button key={m.id} size="sm" variant={on ? 'primary' : 'default'} icon={on ? Check : undefined} onClick={() => set({ menus: on ? form.menus.filter((x) => x !== m.id) : [...form.menus, m.id] })}>
                        {m.name}
                      </Button>
                    );
                  })}
                </div>
              </Field>
            )}
            <Row label={t('ch.f.own_hours')}>
              <Toggle checked={form.hoursOwn} onChange={(v) => set({ hoursOwn: v })} label={t('ch.f.own_hours')} />
            </Row>
            {form.hoursOwn && (
              <div className="flex flex-col gap-1.5">
                {DAYS.map((dow) => {
                  const h = form.hours.find((x) => x.dow === dow);
                  return (
                    <div key={dow} className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="w-12 text-[13px]">{dayName(dow)}</span>
                      <Toggle checked={h !== undefined} onChange={(v) => set({ hours: v ? [...form.hours, { dow, open: '11:00', close: '22:00' }] : form.hours.filter((x) => x.dow !== dow) })} label={dayName(dow)} />
                      {h !== undefined && (
                        <>
                          <Input type="time" value={h.open} onChange={(e) => set({ hours: form.hours.map((x) => (x.dow === dow ? { ...x, open: e.target.value } : x)) })} aria-label={t('ch.f.opens')} className="w-[110px]" />
                          <Input type="time" value={h.close} onChange={(e) => set({ hours: form.hours.map((x) => (x.dow === dow ? { ...x, close: e.target.value } : x)) })} aria-label={t('ch.f.closes')} className="w-[110px]" />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {c.provider === 'own' && c.kind === 'online' && (
              <Row label={t('ch.f.text_guest')}>
                <Toggle checked={form.text_guest} onChange={(v) => set({ text_guest: v })} label={t('ch.f.text_guest')} />
              </Row>
            )}
          </div>
        </Disclosure>
        {error !== '' && (
          <p role="alert" className="ro-wrap text-[12px] text-[var(--ro-bad)]">
            {error}
          </p>
        )}
        {edit && (
          <div className="flex justify-end">
            <Button busy={busy} disabled={!dirty} onClick={() => void save()}>
              {t('ch.save')}
            </Button>
          </div>
        )}
      </fieldset>
    </Panel>
  );
}

function CredentialsDialog({ c, onClose }: { c: Channel; onClose: () => void }): React.JSX.Element {
  const fields = (c.fields ?? []).filter((f) => f.where === 'credentials');
  const [vals, setVals] = useState<Record<string, string>>({});
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('ch.detail.replace_creds')}
      footer={
        <>
          <Button onClick={onClose}>{t('ch.cancel')}</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={Object.values(vals).every((v) => v === '') && secret === ''}
            onClick={() => {
              setBusy(true);
              setError('');
              const creds: Record<string, string> = {};
              for (const [k, v] of Object.entries(vals)) if (v !== '') creds[k] = v;
              void op('channels.credentials', { channel: c.id, credentials: Object.keys(creds).length > 0 ? creds : undefined, secret: secret !== '' ? secret : undefined }, { quiet: true })
                .then(() => {
                  changed(...CHANNEL_READS);
                  onClose();
                })
                .catch((err: unknown) => setError(errMessage(err)))
                .finally(() => setBusy(false));
            }}
          >
            {t('ch.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {fields.map((f) => (
          <Field key={f.key} label={f.label} optional>
            <Input type={f.secret === true ? 'password' : 'text'} autoComplete="off" value={vals[f.key] ?? ''} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} aria-label={f.label} />
          </Field>
        ))}
        {c.secret_kind === 'theirs' && (
          <Field label={t('ch.connect.their_secret')} optional>
            <Input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} aria-label={t('ch.connect.their_secret')} />
          </Field>
        )}
        {error !== '' && (
          <p role="alert" className="ro-wrap text-[12px] text-[var(--ro-bad)]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function hasConnection(c: Channel): boolean {
  return c.hook || c.public_path !== '' || Object.keys(c.external).length > 0;
}

function ConnectionPanel({ c }: { c: Channel }): React.JSX.Element | null {
  if (!hasConnection(c)) return null;
  return (
    <Panel index="03" label={t('ch.detail.connection')}>
      <div className="flex flex-col gap-3">
        {c.public_path !== '' && <Connected ch={c} />}
        {c.hook && (
          <Field label={t('ch.connect.hook_url')}>
            <CopyRow value={c.hook_url !== '' ? c.hook_url : window.location.origin + c.hook_path} />
          </Field>
        )}
        {c.hook && c.hook_url === '' && (
          <Notice tone="warn" action={<Button size="sm" onClick={() => navigate('/settings/business')}>{t('ch.connect.set_address')}</Button>}>
            {t('ch.connect.local_only')}
          </Notice>
        )}
        {c.provider === 'grabfood' && (
          <Field label={t('ch.connect.client_id')}>
            <CopyRow value={c.id} />
          </Field>
        )}
        {c.provider === 'urbanpiper' && (
          <Field label={t('ch.connect.header')}>
            <CopyRow value="X-RO-Secret" />
          </Field>
        )}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
          {(c.fields ?? [])
            .filter((f) => f.where === 'external' && (c.external[f.key] ?? '') !== '')
            .map((f) => (
              <div key={f.key} className="contents">
                <dt className="text-[var(--ro-muted)]">{f.label}</dt>
                <dd className="ro-mono ro-wrap min-w-0">{f.options !== undefined ? t('ch.opt.' + (c.external[f.key] ?? '')) : c.external[f.key]}</dd>
              </div>
            ))}
          {c.has_secret && (
            <>
              <dt className="text-[var(--ro-muted)]">{c.provider === 'grabfood' ? t('ch.connect.client_secret') : t('ch.connect.secret')}</dt>
              <dd className="ro-mono">{'•••• ' + c.secret_hint}</dd>
            </>
          )}
          {(c.fields ?? []).some((f) => f.where === 'credentials') && (
            <>
              <dt className="text-[var(--ro-muted)]">{t('ch.detail.credentials')}</dt>
              <dd>{c.has_credentials ? <StatusDot tone="good" label={t('ch.detail.creds_set')} /> : <StatusDot tone="bad" label={t('ch.detail.creds_missing')} />}</dd>
            </>
          )}
        </dl>
      </div>
    </Panel>
  );
}

function SyncPanel({ c, edit, index }: { c: Channel; edit: boolean; index: string }): React.JSX.Element | null {
  if (c.provider === 'own') return null;
  const s = c.sync;
  return (
    <Panel
      index={index}
      label={t('ch.detail.sync')}
      aside={
        edit && (s.queued > 0 || s.errors.length > 0) ? (
          <Button size="sm" icon={RefreshCw} onClick={() => void op('channels.sync-now', { channel: c.id }).then(() => changed(...CHANNEL_READS))}>
            {t('ch.detail.sync_now')}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          <span className="font-medium">{t('ch.detail.menu')}</span>
          {s.menu_status === 'published' && <StatusDot tone="good" label={t('ch.detail.menu_published', { when: ago(s.menu_at), n: s.menu_items })} />}
          {s.menu_status === 'failed' && <StatusDot tone="bad" label={t('ch.detail.menu_failed')} />}
          {s.menu_status === 'never' && <StatusDot tone="faint" label={t('ch.sync.never')} />}
          {s.menu_status === 'agent' && <AgentAskStatus ask={c.agent} reads={CHANNEL_READS} collection="channels" canRetry={edit} />}
          {s.eighty_six_at !== '' && <span className="text-[12px] text-[var(--ro-muted)]">{t('ch.detail.86_at', { when: ago(s.eighty_six_at) })}</span>}
        </div>
        {s.menu_note !== '' && <p className="ro-wrap text-[12px] text-[var(--ro-ink-2)]">{s.menu_note}</p>}
        {s.errors.length > 0 && (
          <ul className="flex flex-col gap-1.5 rounded-[var(--ro-radius-sm)] bg-[var(--ro-bad-soft)] px-3 py-2">
            {s.errors.map((e) => (
              <li key={e.id} className="ro-wrap flex items-start gap-1.5 text-[12px] text-[var(--ro-bad)]">
                <AlertTriangle size={13} aria-hidden className="mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <span className="font-medium">{e.label}</span>
                  {' . ' + e.error + ' . ' + t('ch.detail.tries', { n: e.attempts })}
                </span>
              </li>
            ))}
          </ul>
        )}
        {s.manual.length > 0 && (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)] rounded-[var(--ro-radius)] border border-[var(--ro-warn)]">
            {s.manual.map((m) => (
              <li key={m.id} className="flex min-w-0 items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-[13px]">{m.label}</span>
                <span className="text-[12px] text-[var(--ro-muted)]">{ago(m.at)}</span>
                {edit && (
                  <Button size="sm" icon={Check} onClick={() => void op('channels.push-done', { push: m.id }).then(() => changed(...CHANNEL_READS))}>
                    {t('ch.detail.done_by_hand')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {(c.log ?? []).length > 0 && (
          <Disclosure label={t('ch.detail.log')}>
            <ul className="flex flex-col gap-1">
              {(c.log ?? []).map((l) => (
                <li key={l.id} className="flex min-w-0 items-baseline gap-2 text-[12px]">
                  <span className="ro-mono w-28 shrink-0 text-[var(--ro-muted)]">{fmtDateTime(l.at)}</span>
                  <span className={cn('min-w-0 flex-1 truncate', l.state === 'failed' || l.state === 'gave_up' ? 'text-[var(--ro-bad)]' : '')}>{l.label}</span>
                  <Tag tone={l.state === 'sent' ? 'good' : l.state === 'failed' || l.state === 'gave_up' ? 'bad' : l.state === 'manual' ? 'warn' : 'faint'}>{t('ch.push.' + l.state)}</Tag>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </div>
    </Panel>
  );
}

export function ChannelPage({ params }: { params: Record<string, string> }): React.JSX.Element {
  const id = params['id'] ?? '';
  const who = useWho();
  const { id: outlet } = useOutlet();
  const edit = can(who, 'channels', 'edit');
  const full = can(who, 'channels', 'full');
  const live = useOp<Channel>('channels.get', { channel: id }, CHANNEL_READS, { minGap: 1500, keep: true });
  const list = useOp<ChannelList>('channels.list', { outlet }, CHANNEL_READS, { minGap: 1500, keep: true, name: 'channels.list' });
  const more = useRef<HTMLButtonElement | null>(null);
  const [menu, setMenu] = useState(false);
  const [creds, setCreds] = useState(false);
  const [secret, setSecret] = useState<Channel | null>(null);
  const c = live.data;
  if (c === null) {
    return (
      <>
        <PageHeader title={t('ch.title')} back="#/channels" />
        <PageBody>{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</PageBody>
      </>
    );
  }
  if (c.archived) {
    return (
      <>
        <PageHeader title={c.name} back="#/channels" />
        <PageBody>
          <Empty icon={Trash2} title={t('ch.detail.removed')} />
        </PageBody>
      </>
    );
  }
  const canPublish = edit && c.provider !== 'own';
  return (
    <>
      <PageHeader title={c.name} back="#/channels">
        {canPublish && (
          <Button variant="primary" icon={Send} disabled={c.agent !== null && c.agent.open} onClick={() => void op<{ asked: boolean }>('channels.publish', { channel: c.id }).then((r) => {
            changed(...CHANNEL_READS);
            toast.success(r.asked ? t('ch.detail.publish_asked') : t('ch.detail.publish_sent'));
          })}>
            {t('ch.detail.publish')}
          </Button>
        )}
        {full && (
          <>
            <IconButton ref={more} icon={MoreHorizontal} label={t('ch.more')} onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} />
            <Popover anchor={more} open={menu} onClose={() => setMenu(false)} width={240} align="end">
              {(c.fields ?? []).some((f) => f.where === 'credentials') || c.secret_kind === 'theirs' ? (
                <MenuItem
                  icon={KeyRound}
                  onClick={() => {
                    setMenu(false);
                    setCreds(true);
                  }}
                >
                  {t('ch.detail.replace_creds')}
                </MenuItem>
              ) : null}
              {c.secret_kind === 'ours' && (
                <MenuItem
                  icon={RefreshCw}
                  onClick={() => {
                    setMenu(false);
                    void confirmAsk(t('ch.detail.rotate_ask'), t('ch.detail.rotate'), 'primary').then((ok) => {
                      if (ok) void op<Channel>('channels.rotate-secret', { channel: c.id }).then((r) => {
                        changed(...CHANNEL_READS);
                        setSecret(r);
                      });
                    });
                  }}
                >
                  {t('ch.detail.rotate')}
                </MenuItem>
              )}
              <MenuSep />
              <MenuItem
                icon={Trash2}
                danger
                onClick={() => {
                  setMenu(false);
                  void confirmAsk(t('ch.detail.remove_ask', { name: c.name })).then((ok) => {
                    if (ok) void op('channels.remove', { channel: c.id }).then(() => {
                      changed(...CHANNEL_READS);
                      navigate('/channels');
                    });
                  });
                }}
              >
                {t('ch.detail.remove')}
              </MenuItem>
            </Popover>
          </>
        )}
      </PageHeader>
      <PageBody>
        {(c.provider === 'own' ? t('ch.kind.' + c.kind) : providerName(c.provider)) !== c.name && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-[var(--ro-ink-2)]">
            <Tag>{c.provider === 'own' ? t('ch.kind.' + c.kind) : providerName(c.provider)}</Tag>
          </div>
        )}
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <NowPanel c={c} edit={edit} />
            <SettingsPanel c={c} list={list.data} edit={edit} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <ConnectionPanel c={c} />
            <SyncPanel c={c} edit={edit} index={hasConnection(c) ? '04' : '03'} />
          </div>
        </div>
      </PageBody>
      {creds && <CredentialsDialog c={c} onClose={() => setCreds(false)} />}
      {secret !== null && (
        <Dialog open onClose={() => setSecret(null)} title={t('ch.detail.new_secret')} width={560} footer={<Button variant="primary" onClick={() => setSecret(null)}>{t('ch.done')}</Button>}>
          <Connected ch={secret} />
        </Dialog>
      )}
    </>
  );
}
