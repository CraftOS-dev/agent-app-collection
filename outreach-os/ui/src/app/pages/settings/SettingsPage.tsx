/**
 * Settings (BUILD_SPEC 4.6): one page, short sections with a mono label
 * each, no descriptions or helper lines (the owner's rule: the layout explains). Every control saves at once (settings.update) and
 * shows the new value before the server answers.
 *
 *   Sending: review before sending, follow-ups and the wait (with the plan
 *            drawn as a timeline that moves as they change), the daily
 *            limit, the send window (a 24-hour bar per day, drag its ends),
 *            the time zone, stop the company on reply.
 *   Sender: the Gmail address (read only), the sender name, the signature.
 *   Do not contact: emails and domains, Add and Remove.
 *   Your AI agent: its four tasks, two of them with a switch.
 *   Demo: only while demo is on, with Turn off.
 */
import { useEffect, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import type { PageProps } from '../../components/shell/Frame.tsx';
import { useShell } from '../../components/shell/counts.ts';
import { Button, FIELD, IconButton, Input, LoadError, PageBody, PageHeader, Picker, Row, Segmented, Skeleton, Textarea, Toggle } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { browserZone } from '../../lib/format.ts';
import { act, drop, insert, reshape, tempId, useOp } from '../../lib/live.ts';
import type { DncItem, Settings } from '../../lib/types.ts';
import { FollowPlan, SendWindow } from './visuals.tsx';

const VIEW = 'settings.get';
function save(fields: Partial<Settings>): void {
  void act([reshape(VIEW, (d) => ({ ...(d as Settings), ...fields }))], () => op('settings.update', fields as Record<string, unknown>), ['settings']);
}

function Block({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="oo-in flex min-w-0 flex-col gap-2">
      <h2 className="oo-label px-1">{label}</h2>
      <div className="oo-panel flex min-w-0 flex-col divide-y divide-[var(--oo-hair)] px-4">{children}</div>
    </section>
  );
}

/** A whole number saved when it changes and the field is left (or Enter). */
function NumberField({ value, min, max, onSave, label, suffix }: { value: number; min: number; max: number; onSave: (v: number) => void; label: string; suffix?: string | undefined }): React.JSX.Element {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const n = Number(text);
  const bad = text.trim() === '' || !Number.isInteger(n) || n < min || n > max;
  const commit = (): void => {
    if (bad) {
      setText(String(value));
      return;
    }
    if (n !== value) onSave(n);
  };
  return (
    <span className="flex items-center gap-2">
      <Input value={text} inputMode="numeric" aria-label={label} aria-invalid={bad} onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} className="oo-mono oo-num w-20 text-right" />
      {suffix !== undefined && <span className="text-[12px] text-[var(--oo-muted)]">{suffix}</span>}
    </span>
  );
}

function TimeField({ value, onSave, label }: { value: string; onSave: (v: string) => void; label: string }): React.JSX.Element {
  return <input type="time" value={value} aria-label={label} onChange={(e) => e.target.value !== '' && onSave(e.target.value)} className={cn(FIELD, 'oo-mono oo-num h-8 w-[128px] px-2 text-[13px]')} />;
}

function TextField({ value, onSave, label, placeholder }: { value: string; onSave: (v: string) => void; label: string; placeholder?: string | undefined }): React.JSX.Element {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = (): void => {
    if (text.trim() !== value) onSave(text.trim());
  };
  return <Input value={text} aria-label={label} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} className="w-[min(280px,52vw)]" />;
}

function Dnc(): React.JSX.Element {
  const live = useOp<{ entries: DncItem[] }>('dnc.list', {}, ['dnc'], { name: 'dnc.list', keep: true });
  const [text, setText] = useState('');
  const add = (): void => {
    const v = text.trim().toLowerCase();
    if (v === '') return;
    setText('');
    void act([insert('entries', { id: tempId(), value: v, kind: v.includes('@') ? 'email' : 'domain', reason: '', created: '' })], () => op('dnc.add', { value: v }), ['dnc']).then((out) => {
      if (out === null) setText(v);
    });
  };
  const items = live.data?.entries ?? [];
  return (
    <>
      <div className="flex items-center gap-2 py-3">
        <Input value={text} aria-label="Email or domain" placeholder="Email or domain" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} className="max-w-[360px]" />
        <Button icon={Plus} onClick={add} disabled={text.trim() === ''}>
          Add
        </Button>
      </div>
      {live.data === null ? (
        <div className="py-3">
          <Skeleton className="w-40" />
        </div>
      ) : (
        items.length > 0 && (
          <ul className="flex flex-col py-1">
            {items.map((d) => (
              <li key={d.id} className="group flex min-h-9 items-center gap-3 rounded-[var(--oo-radius-sm)] text-[13px]">
                <span className="min-w-0 flex-1 truncate" title={d.value}>
                  {d.value}
                </span>
                {d.reason !== '' && <span className="hidden min-w-0 max-w-[45%] truncate text-[12px] text-[var(--oo-muted)] @xl:inline" title={d.reason}>{d.reason}</span>}
                <IconButton icon={X} label={`Remove ${d.value}`} size={26} tone="danger" onClick={() => void act([drop(d.id)], () => op('dnc.remove', { value: d.value }), ['dnc'])} />
              </li>
            ))}
          </ul>
        )
      )}
    </>
  );
}

export function SettingsPage(_: PageProps): React.JSX.Element {
  const live = useOp<Settings>('settings.get', {}, ['settings'], { name: VIEW, keep: true });
  const s = live.data;
  // The mail state as Home shows it (app.status: in demo the demo address).
  const shell = useShell();
  const mail = shell.status?.mail ?? s?.mail ?? { connected: false, address: '', checked_at: '', error: '' };
  const zoneItems = useMemo(() => {
    const here = browserZone();
    return (s?.zones ?? []).map((z) => ({ value: z, label: z.replace(/_/g, ' '), sub: z === here ? 'This device' : undefined }));
  }, [s]);
  return (
    <>
      <PageHeader title="Settings" />
      <PageBody className="max-w-[760px]">
        {live.error !== null && s === null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : s === null ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <div className="flex min-w-0 flex-col gap-6">
            {s.demo && (
              <Block label="Demo">
                <Row label="">
                  <Button onClick={() => save({ demo: false })}>Turn off</Button>
                </Row>
              </Block>
            )}
            <Block label="Sending">
              <Row label="Review emails before sending">
                <Toggle checked={s.review_before_send} label="Review emails before sending" onChange={(v) => save({ review_before_send: v })} />
              </Row>
              <Row label="Follow-ups">
                <Segmented
                  label="Follow-ups"
                  value={String(s.followups) as '0' | '1' | '2' | '3'}
                  onChange={(v) => save({ followups: Number(v) })}
                  options={[
                    { value: '0', label: 'None' },
                    { value: '1', label: '1' },
                    { value: '2', label: '2' },
                    { value: '3', label: '3' },
                  ]}
                />
              </Row>
              <Row label="Wait between emails">
                <NumberField value={s.wait_days} min={1} max={14} label="Wait between emails, business days" suffix="business days" onSave={(v) => save({ wait_days: v })} />
              </Row>
              <div className="py-3">
                <FollowPlan followups={s.followups} wait={s.wait_days} />
              </div>
              <Row label="Daily limit">
                <NumberField value={s.daily_limit} min={1} max={200} label="Daily limit, emails per day" suffix="emails a day" onSave={(v) => save({ daily_limit: v })} />
              </Row>
              <div className="flex flex-col gap-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <span className="text-[13px]">Send window</span>
                  <span className="flex items-center gap-2">
                    <TimeField value={s.send_start} label="Send from" onSave={(v) => save({ send_start: v })} />
                    <span className="text-[12px] text-[var(--oo-muted)]">to</span>
                    <TimeField value={s.send_end} label="Send until" onSave={(v) => save({ send_end: v })} />
                  </span>
                </div>
                <SendWindow start={s.send_start} end={s.send_end} days={s.send_days} onHours={(a, b) => save({ send_start: a, send_end: b })} onDays={(v) => save({ send_days: v })} />
              </div>
              <Row label="Time zone">
                <Picker value={s.timezone} items={zoneItems} label="Time zone" placeholder="Choose a zone" onChange={(v) => v !== '' && save({ timezone: v })} className="w-[min(260px,52vw)]" />
              </Row>
              <Row label="Stop the company when someone replies">
                <Toggle checked={s.stop_company_on_reply} label="Stop the company when someone replies" onChange={(v) => save({ stop_company_on_reply: v })} />
              </Row>
            </Block>
            <Block label="Sender">
              <Row label="Gmail">
                <span className={cn('oo-wrap text-[13px]', mail.connected ? 'text-[var(--oo-ink-2)]' : 'font-medium text-[var(--oo-bad)]')}>{mail.connected ? mail.address : 'Connect Gmail in CraftBot'}</span>
              </Row>
              <Row label="Sender name">
                <TextField value={s.sender_name} label="Sender name" placeholder="Your name" onSave={(v) => save({ sender_name: v })} />
              </Row>
              <div className="flex flex-col gap-2 py-3">
                <span className="text-[13px]">Signature</span>
                <SignatureField value={s.signature} />
              </div>
            </Block>
            <Block label="Do not contact">
              <Dnc />
            </Block>
            <Block label="Your AI agent">
              <Row label="Research people and write their emails">
                <span className="flex items-center gap-2">
                  <Toggle checked={s.agent.prepare_auto} label="Prepare people automatically after Start" onChange={(v) => save({ agent: { ...s.agent, prepare_auto: v } })} />
                </span>
              </Row>
              <Row label="Read and label replies, draft answers">
                <span className="flex items-center gap-2">
                  <Toggle checked={s.agent.replies_auto} label="Read and label replies automatically" onChange={(v) => save({ agent: { ...s.agent, replies_auto: v } })} />
                </span>
              </Row>
              <Row label="Find people">
                {null}
              </Row>
              <Row label="Rewrite emails">
                {null}
              </Row>
            </Block>
          </div>
        )}
      </PageBody>
    </>
  );
}

function SignatureField({ value }: { value: string }): React.JSX.Element {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <Textarea value={text} minRows={3} aria-label="Signature" placeholder="Your name, your company" onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && save({ signature: text })} />;
}
