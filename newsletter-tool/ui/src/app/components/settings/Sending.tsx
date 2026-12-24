/**
 * Settings > Sending: the channel the app sends through (a card with its
 * state, today's use, test / change / disconnect), and choosing one: preset
 * cards in four groups, then only the fields that preset needs, then "Save
 * and send a test": the test goes first and a setup that fails is not saved,
 * so the channel in use keeps working. A saved password is never shown.
 */
import { useEffect, useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, Sparkle, Check, ChevronRight, CircleAlert, ExternalLink, KeyRound, Mail, Send, Server, Unplug } from 'lucide-react';
import { cn, toast } from '../../../kit/index.ts';
import { api, errData, errMessage } from '../../lib/api.ts';
import { useApp } from '../../lib/context.tsx';
import { ago, count, num } from '../../lib/format.ts';
import { useLive } from '../../lib/live.ts';
import type { Channel, Preset } from '../../lib/types.ts';
import { Bar, Button, Chip, Field, Help, Input, Notice, Panel, Segmented, Skeleton, useConfirm } from '../ui.tsx';

const GROUPS: { id: Preset['group']; title: string }[] = [
  { id: 'mailbox', title: 'Your email account' },
  { id: 'service', title: 'Email service' },
  { id: 'custom', title: 'Other SMTP server' },
  { id: 'agent', title: 'Your AI agent' },
];

function iconOf(p: { group?: string; kind?: string }): LucideIcon {
  if (p.kind === 'agent' || p.kind === 'craftbot') return Sparkle;
  if (p.group === 'service' || p.kind === 'api') return KeyRound;
  if (p.group === 'custom') return Server;
  return Mail;
}

function cap(s: string): string {
  return s === '' ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

function helpLinkText(p: Preset): string {
  const pl = p.password_label.toLowerCase();
  const shown = /[A-Z]{2}/.test(p.password_label) ? p.password_label : pl;
  if (pl.includes('app')) return `Get ${/^[aeiou]/.test(pl) ? 'an' : 'a'} ${shown}`;
  if (pl.includes('key') || pl.includes('token')) return `Get ${/^[aeiou]/.test(pl) ? 'an' : 'a'} ${shown}`;
  if (pl.includes('smtp')) return 'Get SMTP details';
  return 'How to set it up';
}

const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

type Outcome = { ok: true; text: string; wait?: boolean } | { ok: false; text: string; detail?: string } | null;

const failed = (e: unknown): Outcome => ({ ok: false, text: errMessage(e), detail: errData<{ detail?: string }>(e)?.detail ?? '' });

/** A result line: green when done, grey while the agent has it, red with the server's reply behind a "?". */
function OutcomeNote({ o, className }: { o: NonNullable<Outcome>; className?: string | undefined }): React.JSX.Element {
  return (
    <Notice tone={o.ok ? (o.wait === true ? 'neutral' : 'green') : 'red'} icon={o.ok ? (o.wait === true ? Sparkle : Check) : CircleAlert} {...(className !== undefined ? { className } : {})}>
      <span>
        {o.text}
        {!o.ok && o.detail !== undefined && o.detail !== '' && (
          <span className="ml-1 inline-flex align-middle">
            <Help>{o.detail}</Help>
          </span>
        )}
      </span>
    </Notice>
  );
}

export function SendingTab({ senderEmail }: { senderEmail: string }): React.JSX.Element {
  const ch = useLive(() => api.channel(), [], { minGap: 1500 });
  const pr = useLive(() => api.presets(), [], { minGap: 5000 });
  const { reloadStatus } = useApp();
  const [choosing, setChoosing] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [testing, setTesting] = useState(false);
  const [confirmEl, confirm] = useConfirm();
  const channel = ch.data;
  const presets = pr.data?.presets ?? null;

  const test = (): void => {
    setTesting(true);
    setOutcome(null);
    api
      .testChannel(undefined, true)
      .then((r) => {
        setOutcome(r.agent === true ? { ok: true, wait: true, text: `Asked your agent to send a test to ${r.to ?? senderEmail}` } : { ok: true, text: `A test email went to ${r.to ?? senderEmail}` });
        ch.reload();
        reloadStatus();
      })
      .catch((e: unknown) => {
        setOutcome(failed(e));
        ch.reload();
        reloadStatus();
      })
      .finally(() => setTesting(false));
  };

  const disconnect = async (): Promise<void> => {
    const ok = await confirm('Issues cannot be sent until you set up sending again. The saved password is removed.', 'Disconnect sending?', 'Disconnect');
    if (!ok) return;
    api
      .disconnect()
      .then(() => {
        toast.success('Sending disconnected');
        setOutcome(null);
        ch.reload();
        reloadStatus();
      })
      .catch(() => undefined);
  };

  if (channel === null || presets === null) {
    return (
      <div className="nl-panel p-4">
        <Skeleton rows={5} />
      </div>
    );
  }

  if (!channel.set_up || choosing) {
    return (
      <Chooser
        presets={presets}
        channel={channel}
        senderEmail={senderEmail}
        onCancel={channel.set_up ? () => setChoosing(false) : undefined}
        onSaved={() => {
          ch.reload();
          reloadStatus();
        }}
        onDone={(o) => {
          setChoosing(false);
          setOutcome(o);
          ch.reload();
          reloadStatus();
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ChannelCard channel={channel} testing={testing} outcome={outcome} onTest={test} onChange={() => setChoosing(true)} onDisconnect={() => void disconnect()} />
      {confirmEl}
    </div>
  );
}

function ChannelCard({ channel, testing, outcome, onTest, onChange, onDisconnect }: { channel: Channel; testing: boolean; outcome: Outcome; onTest: () => void; onChange: () => void; onDisconnect: () => void }): React.JSX.Element {
  const Icon = iconOf({ kind: channel.kind ?? '', group: channel.preset === 'custom' ? 'custom' : channel.kind === 'api' ? 'service' : 'mailbox' });
  const used = channel.sent_last_24h ?? 0;
  const limit = channel.daily_limit ?? 0;
  const err = channel.last_error ?? '';
  const smtp = channel.kind === 'smtp';
  return (
    <Panel title="Sending through">
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--nl-radius)] bg-[var(--nl-page)] text-[var(--nl-ink-2)] ring-1 ring-inset ring-[var(--nl-hair)]">
            <Icon size={18} strokeWidth={1.8} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-semibold">{channel.name}</span>
              {err !== '' ? (
                <Chip tone="red" icon={CircleAlert}>
                  Not working
                </Chip>
              ) : channel.verified === true ? (
                <Chip tone="green" icon={Check}>
                  Working
                </Chip>
              ) : channel.waiting_for_agent === true ? (
                <Chip tone="neutral" icon={Sparkle}>
                  Waiting for your agent
                </Chip>
              ) : (
                <Chip tone="amber">Send a test first</Chip>
              )}
            </div>
            <div className="mt-0.5 truncate text-[13px] text-[var(--nl-ink-2)]">{channel.from_email !== '' && channel.from_email !== undefined ? `From ${channel.from_email}` : 'From the address your agent uses'}</div>
            {smtp && (
              <div className="mt-0.5 truncate text-[12px] text-[var(--nl-muted)]">
                {channel.host}:{channel.port} · {channel.security === 'ssl' ? 'SSL' : 'STARTTLS'}
                {channel.username !== '' && channel.username !== undefined ? ` · ${channel.username}` : ''}
              </div>
            )}
          </div>
        </div>

        {err !== '' && (
          <Notice tone="red" icon={CircleAlert}>
            {err}
            {channel.last_error_at !== '' && channel.last_error_at !== undefined && <span className="opacity-70"> · {ago(channel.last_error_at)}</span>}
          </Notice>
        )}

        {limit > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
              <span className="text-[var(--nl-ink-2)]">Sent in the last 24 hours</span>
              <span className="nl-num">
                {num(used)} of {count(limit, 'email')}
              </span>
            </div>
            <Bar value={used} total={limit} tone={used >= limit ? 'accent' : 'ink'} />
          </div>
        )}

        {outcome !== null && <OutcomeNote o={outcome} />}

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--nl-hair)] pt-3">
          <Button variant={channel.verified === true && err === '' ? 'default' : 'primary'} icon={Send} busy={testing} onClick={onTest}>
            Send test
          </Button>
          <Button onClick={onChange}>Change</Button>
          <Button variant="ghost" icon={Unplug} className="ml-auto text-[var(--nl-red)] hover:text-[var(--nl-red)]" onClick={onDisconnect}>
            Disconnect
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function Chooser({ presets, channel, senderEmail, onCancel, onSaved, onDone }: { presets: Preset[]; channel: Channel; senderEmail: string; onCancel: (() => void) | undefined; onSaved: () => void; onDone: (o: Outcome) => void }): React.JSX.Element {
  const [pick, setPick] = useState<string>(channel.set_up ? (channel.preset ?? '') : '');
  const preset = presets.find((p) => p.id === pick) ?? null;
  return (
    <div className="flex flex-col gap-4">
      {onCancel !== undefined && (
        <button type="button" onClick={onCancel} className="nl-focus flex w-fit items-center gap-1.5 text-[13px] font-medium text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)]">
          <ArrowLeft size={14} aria-hidden />
          Keep {channel.name}
        </button>
      )}
      {GROUPS.map((g) => {
        const items = presets.filter((p) => p.group === g.id);
        if (items.length === 0) return null;
        return (
          <section key={g.id} className="flex flex-col gap-2">
            <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">{g.title}</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2">
              {items.map((p) => {
                const Icon = iconOf(p);
                const on = p.id === pick;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPick(on ? '' : p.id)}
                    className={cn(
                      'nl-focus flex h-12 items-center gap-2.5 rounded-[var(--nl-radius)] border px-3 text-left transition-all duration-150',
                      on ? 'border-[var(--nl-ink)] bg-[var(--nl-page)] shadow-[var(--nl-shadow)]' : 'border-[var(--nl-hair)] bg-[var(--nl-panel)] hover:border-[var(--nl-line)] hover:bg-[var(--nl-page)]',
                    )}
                  >
                    <Icon size={16} strokeWidth={1.8} aria-hidden className={on ? 'text-[var(--nl-ink)]' : 'text-[var(--nl-muted)]'} />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{p.name}</span>
                    {channel.set_up && channel.preset === p.id && !on && <span title="In use" aria-label="In use" className="size-1.5 shrink-0 rounded-full bg-[var(--nl-green)]" />}
                    {on && <Check size={14} aria-hidden />}
                  </button>
                );
              })}
            </div>
            {preset !== null && preset.group === g.id && <SetupForm key={preset.id} preset={preset} channel={channel} senderEmail={senderEmail} onSaved={onSaved} onDone={onDone} />}
          </section>
        );
      })}
    </div>
  );
}

function SetupForm({ preset, channel, senderEmail, onSaved, onDone }: { preset: Preset; channel: Channel; senderEmail: string; onSaved: () => void; onDone: (o: Outcome) => void }): React.JSX.Element {
  const same = channel.set_up && channel.preset === preset.id;
  // Switching back to a setup used before starts from what it had (its password stays saved).
  const prior = same ? null : (channel.saved?.[preset.id] ?? null);
  const mailbox = preset.kind === 'smtp' && preset.username_label === 'address';
  const custom = preset.id === 'custom';
  const needsHost = custom || ['ses', 'mailgun', 'zoho'].includes(preset.id);
  const serviceSmtp = preset.kind === 'smtp' && !mailbox && !custom;
  const [username, setUsername] = useState(same ? (channel.username ?? '') : (prior?.username ?? ''));
  const [password, setPassword] = useState('');
  const [from, setFrom] = useState(same ? (channel.from_email ?? '') : prior !== null && prior.from_email !== '' ? prior.from_email : preset.kind === 'agent' || preset.kind === 'craftbot' ? senderEmail : '');
  const [host, setHost] = useState(same ? (channel.host ?? preset.host) : prior !== null && prior.host !== '' ? prior.host : preset.host);
  const [port, setPort] = useState(String(same ? (channel.port ?? preset.port) : prior !== null && prior.port > 0 ? prior.port : preset.port || 587));
  const [security, setSecurity] = useState<'ssl' | 'starttls'>((same ? channel.security : prior !== null && prior.security !== '' ? prior.security : preset.security) === 'ssl' ? 'ssl' : 'starttls');
  const [advanced, setAdvanced] = useState(false);
  const [daily, setDaily] = useState(same && channel.daily_limit !== undefined && channel.daily_limit !== preset.daily_limit ? String(channel.daily_limit) : '');
  const [perMinute, setPerMinute] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Outcome>(null);
  const keptPassword = same ? channel.password_set === true : prior?.password_set === true;

  const missing = useMemo(() => {
    if (preset.kind === 'agent' || preset.kind === 'craftbot') return from !== '' && !isEmail(from) ? 'The From address is not an email address' : '';
    if (mailbox && !isEmail(username)) return 'Enter your email address';
    if (preset.kind === 'api' && password.trim() === '' && !keptPassword) return `Enter the ${preset.password_label}`;
    if (preset.kind === 'smtp' && !mailbox && preset.fixed_username === '' && username.trim() === '') return `Enter the ${preset.username_label}`;
    if (preset.kind === 'smtp' && password.trim() === '' && !keptPassword) return `Enter the ${preset.password_label}`;
    if (needsHost && host.trim() === '') return 'Enter the server';
    if (custom && !(Number(port) > 0)) return 'Enter the port';
    if (!mailbox && !isEmail(from)) return 'Enter the From address';
    return '';
  }, [preset, from, username, password, host, port, mailbox, needsHost, custom, keptPassword]);

  useEffect(() => setResult(null), [username, password, from, host, port, security]);

  const save = (): void => {
    setBusy(true);
    setResult(null);
    const p: Parameters<typeof api.setupChannel>[0] = { preset: preset.id };
    if (preset.kind === 'smtp') {
      if (preset.fixed_username === '') p.username = username.trim();
      if (password.trim() !== '') p.password = password;
      if (!mailbox) p.from_email = from.trim();
      if (needsHost) p.host = host.trim();
      if (custom) {
        p.port = Number(port);
        p.security = security;
      }
    } else if (preset.kind === 'api') {
      if (password.trim() !== '') p.api_key = password.trim();
      p.from_email = from.trim();
    } else if (from.trim() !== '') p.from_email = from.trim();
    if (Number(daily) > 0) p.daily_limit = Number(daily);
    if (perMinute !== '' && Number(perMinute) >= 0) p.per_minute = Number(perMinute);
    // The test goes first; a setup that fails is not saved (the channel in use stays as it was).
    api
      .setupChannel({ ...p, test: true }, true)
      .then((r) => {
        onSaved();
        if (r.asked === true) {
          onDone({ ok: true, wait: true, text: `Asked your agent to send a test to ${r.to ?? from}` });
          return;
        }
        toast.success(`Sending through ${preset.name}`);
        onDone({ ok: true, text: `A test email went to ${r.test?.to ?? (from || username)}` });
      })
      .catch((e: unknown) => setResult(failed(e)))
      .finally(() => setBusy(false));
  };

  const pwLabel = cap(preset.password_label || 'password');
  const userLabel = cap(preset.username_label || 'username');

  return (
    <div className="nl-in nl-panel mt-1 flex flex-col gap-3.5 p-4">
      <div className="flex items-center gap-2">
        <span className="text-[14px] font-semibold">{preset.name}</span>
        {preset.note !== '' && <Help>{preset.note}</Help>}
        {preset.help_url !== '' && (
          <a href={`https://${preset.help_url}`} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)] hover:underline">
            {helpLinkText(preset)}
            <ExternalLink size={12} aria-hidden />
          </a>
        )}
      </div>
      <form
        className="grid grid-cols-2 gap-3 max-sm:grid-cols-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (missing === '' && !busy) save();
        }}
        autoComplete="off"
      >
        {mailbox && (
          <Field label="Email address">
            <Input type="email" autoFocus value={username} placeholder="you@gmail.com" onChange={(e) => setUsername(e.target.value)} />
          </Field>
        )}
        {needsHost && (
          <Field label="Server" className={custom ? '' : 'col-span-2 max-sm:col-span-1'}>
            <Input value={host} placeholder="smtp.example.com" onChange={(e) => setHost(e.target.value)} />
          </Field>
        )}
        {custom && (
          <div className="grid grid-cols-[90px_minmax(0,1fr)] gap-3">
            <Field label="Port">
              <Input
                inputMode="numeric"
                value={port}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '');
                  setPort(v);
                  if (v === '465') setSecurity('ssl');
                  if (v === '587') setSecurity('starttls');
                }}
              />
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Security</span>
              <div className="flex">
              <Segmented
                label="Security"
                value={security}
                onChange={(v) => {
                  setSecurity(v);
                  setPort(v === 'ssl' ? '465' : '587');
                }}
                options={[
                  { value: 'ssl', label: 'SSL 465' },
                  { value: 'starttls', label: 'STARTTLS 587' },
                ]}
              />
              </div>
            </div>
          </div>
        )}
        {preset.kind === 'smtp' && !mailbox && preset.fixed_username === '' && (
          <Field label={userLabel}>
            <Input value={username} autoFocus={!needsHost} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
          </Field>
        )}
        {(preset.kind === 'smtp' || preset.kind === 'api') && (
          <Field label={pwLabel}>
            <Input type="password" value={password} autoFocus={preset.kind === 'api'} placeholder={keptPassword ? 'Saved' : ''} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
        )}
        {(preset.kind !== 'smtp' || !mailbox) && (
          <Field label={preset.kind === 'agent' || preset.kind === 'craftbot' ? 'From address' : serviceSmtp || preset.kind === 'api' ? 'From address (on your verified domain)' : 'From address'}>
            <Input type="email" value={from} placeholder="you@yourdomain.com" onChange={(e) => setFrom(e.target.value)} />
          </Field>
        )}
        <div className="col-span-2 max-sm:col-span-1">
          <button type="button" onClick={() => setAdvanced((v) => !v)} className="nl-focus flex items-center gap-1 text-[12.5px] font-medium text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)]" aria-expanded={advanced}>
            <ChevronRight size={14} aria-hidden className={cn('transition-transform', advanced && 'rotate-90')} />
            Advanced
          </button>
          {advanced && (
            <div className="nl-in mt-2 grid grid-cols-2 gap-3 max-sm:grid-cols-1">
              <Field label="Most emails a day">
                <Input inputMode="numeric" value={daily} placeholder={`${num(preset.daily_limit)} emails`} onChange={(e) => setDaily(e.target.value.replace(/\D/g, ''))} />
              </Field>
              <Field label="Most emails a minute">
                <Input inputMode="numeric" value={perMinute} placeholder={preset.pace_seconds > 0 ? `${num(Math.round(60 / preset.pace_seconds))} emails` : 'No limit'} onChange={(e) => setPerMinute(e.target.value.replace(/\D/g, ''))} />
              </Field>
            </div>
          )}
        </div>
        {result !== null && <OutcomeNote o={result} className="col-span-2 max-sm:col-span-1" />}
        <div className="col-span-2 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--nl-hair)] pt-3 max-sm:col-span-1">
          {missing !== '' && <span className="text-[12.5px] text-[var(--nl-muted)]">{missing}</span>}
          <Button type="submit" variant="primary" icon={Send} disabled={missing !== ''} busy={busy}>
            Save and send a test
          </Button>
        </div>
      </form>
    </div>
  );
}
