/**
 * One person: names and email edited in place, status with its one action,
 * tags, custom fields, notes, how they agreed, three figures, the timeline
 * and the issues they were sent. Every edit saves as it is made.
 */
import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { BadgeCheck, Ban, Check, CircleDot, Eye, Flag, Hand, MailOpen, MailX, MousePointerClick, PencilLine, Trash2, Upload, UserCheck, UserMinus, UserPlus } from 'lucide-react';
import { cn, toast } from '../../../kit/index.ts';
import { api } from '../../lib/api.ts';
import { useApp } from '../../lib/context.tsx';
import { ago, day, num, SOURCE_WORD } from '../../lib/format.ts';
import { useLive } from '../../lib/live.ts';
import { href } from '../../lib/router.ts';
import { subjectOf } from '../../lib/text.ts';
import type { Subscriber } from '../../lib/types.ts';
import { Button, Dialog, EditableText, Field, Input, Section, Sheet, Skeleton, Textarea, useConfirm } from '../ui.tsx';
import { Avatar, FieldsEditor, StatusChip, TagField } from './shared.tsx';

const KIND_ICON: Record<string, LucideIcon> = {
  joined: UserPlus,
  confirmed: BadgeCheck,
  unsubscribed: UserMinus,
  resubscribed: UserCheck,
  bounced: MailX,
  complained: Flag,
  opened: MailOpen,
  clicked: MousePointerClick,
  welcomed: Hand,
  imported: Upload,
  edited: PencilLine,
};

const KIND_TONE: Record<string, string> = {
  joined: 'text-[var(--nl-green)] bg-[var(--nl-green-soft)]',
  resubscribed: 'text-[var(--nl-green)] bg-[var(--nl-green-soft)]',
  confirmed: 'text-[var(--nl-green)] bg-[var(--nl-green-soft)]',
  unsubscribed: 'text-[var(--nl-ink-2)] bg-[var(--nl-sunken)]',
  bounced: 'text-[var(--nl-red)] bg-[var(--nl-red-soft)]',
  complained: 'text-[var(--nl-red)] bg-[var(--nl-red-soft)]',
  clicked: 'text-[var(--nl-blue)] bg-[var(--nl-blue-soft)]',
};

const SEND_WORD: Record<string, string> = {
  queued: 'Waiting to send',
  sending: 'Sending',
  sent: 'Delivered',
  failed: 'Failed',
  bounced: 'Bounced',
  skipped: 'Skipped',
  recorded: 'Recorded only',
};

function linkText(url: string): string {
  try {
    const u = new URL(url);
    return (u.host + u.pathname).replace(/\/$/, '');
  } catch {
    return url;
  }
}

export function ProfileSheet({ id, onClose, tags, fieldNames }: { id: string; onClose: () => void; tags: { name: string; count: number }[]; fieldNames: string[] }): React.JSX.Element {
  const appStatus = useApp().status;
  const counting = appStatus?.public_ok ?? true;
  const clicksCounted = counting && appStatus?.public_temporary !== true;
  const live = useLive(() => api.subscriber(id), [id], { minGap: 1200 });
  const data = live.data;
  const s = data?.subscriber ?? null;
  const [saved, setSaved] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [returning, setReturning] = useState(false);
  const [confirmEl, confirm] = useConfirm();
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (savedTimer.current !== null) clearTimeout(savedTimer.current);
  }, []);

  const save = (p: Parameters<typeof api.updateSubscriber>[1]): Promise<Subscriber | null> =>
    api
      .updateSubscriber(id, p)
      .then((r) => {
        if (data !== null) live.setData({ ...data, subscriber: r.subscriber });
        setSaved(Date.now());
        if (savedTimer.current !== null) clearTimeout(savedTimer.current);
        savedTimer.current = setTimeout(() => setSaved(0), 1800);
        return r.subscriber;
      })
      .catch(() => {
        live.reload();
        return null;
      });

  const remove = async (): Promise<void> => {
    if (s === null) return;
    const ok = await confirm(`${s.email} and their history (opens, clicks, the emails they were sent) are removed for good. To stop emailing them, unsubscribe them instead.`, `Delete ${s.name || s.email}?`);
    if (!ok) return;
    api
      .deleteSubscribers({ ids: [s.id] })
      .then(() => {
        toast.success(`Deleted ${s.email}`);
        onClose();
      })
      .catch(() => undefined);
  };

  const suppressed = s !== null && (s.status === 'unsubscribed' || s.status === 'bounced' || s.status === 'complained');

  return (
    <Sheet
      open
      onClose={onClose}
      width={480}
      label="Subscriber"
      title={s === null ? 'Subscriber' : s.name || s.email}
      actions={
        <span className={cn('mr-1 mt-1.5 flex items-center gap-1 text-[12px] text-[var(--nl-muted)] transition-opacity duration-300', saved > 0 ? 'opacity-100' : 'opacity-0')} aria-live="polite">
          <Check size={12} aria-hidden />
          Saved
        </span>
      }
    >
      {s === null ? (
        <div className="flex flex-col gap-5">
          <Skeleton rows={3} />
          <Skeleton rows={5} />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <Avatar name={s.name} email={s.email} size={40} />
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                <EditableText label="First name" value={s.first_name} placeholder="First name" className="font-medium" onSave={(v) => void save({ first_name: v.trim() })} />
                <EditableText label="Last name" value={s.last_name} placeholder="Last name" className="font-medium" onSave={(v) => void save({ last_name: v.trim() })} />
              </div>
            </div>
            <EditableText
              label="Email"
              value={s.email}
              onSave={(v) => {
                if (v.trim() === '') return;
                void save({ new_email: v.trim() });
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={s.status} />
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--nl-muted)]">
                {s.status === 'unsubscribed' && s.unsubscribed !== '' ? `${day(s.unsubscribed)}${s.unsubscribe_reason ? ` · ${s.unsubscribe_reason}` : ''}` : s.status === 'bounced' && s.bounced !== '' ? `${day(s.bounced)}${s.bounce_reason ? ` · ${s.bounce_reason}` : ''}` : s.status === 'complained' ? s.unsubscribe_reason : s.status === 'pending' ? `Signed up ${ago(s.joined)}` : `Since ${day(s.joined || s.confirmed)}`}
              </span>
              {suppressed ? (
                <Button size="sm" icon={UserCheck} onClick={() => setReturning(true)}>
                  Subscribe again
                </Button>
              ) : (
                <Button size="sm" icon={UserMinus} onClick={() => setLeaving(true)}>
                  Unsubscribe
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Figure value={s.emails_sent} noun={['email sent', 'emails sent']} />
            {counting ? (
              <>
                <Figure value={s.opens} noun={['open', 'opens']} />
                {clicksCounted || s.clicks > 0 ? (
                  <Figure value={s.clicks} noun={['click', 'clicks']} />
                ) : (
                  <div className="nl-panel flex flex-col justify-center px-3 py-2.5" title="Counted with your own web address (Settings, Web address)">
                    <span className="text-[13px] font-medium text-[var(--nl-ink-2)]">Clicks not counted</span>
                  </div>
                )}
              </>
            ) : (
              <div className="nl-panel col-span-2 flex flex-col justify-center px-3 py-2.5" title="Counted once this app has a web address (Settings, Web address)">
                <span className="text-[13px] font-medium text-[var(--nl-ink-2)]">Opens and clicks not counted</span>
              </div>
            )}
          </div>

          <Section title="Tags">
            <TagField value={s.tags} onChange={(v) => void save({ tags: v })} suggestions={tags} label="Tags" placeholder="Add a tag" />
          </Section>

          <Section title="Custom fields">
            <FieldsEditor value={s.fields} onCommit={(v) => void save({ fields: v })} names={fieldNames} />
          </Section>

          <Section title="Notes">
            <EditableText label="Notes" multiline minRows={2} value={s.notes} onSave={(v) => void save({ notes: v })} />
          </Section>

          <Section title="Details">
            <dl className="flex flex-col text-[13px]">
              <Fact label="Joined" value={`${day(s.joined)} · ${SOURCE_WORD[s.source] ?? s.source}`} />
              {s.consent !== '' && <Fact label="Agreed" value={s.consent} />}
              {s.confirmed !== '' && s.status !== 'pending' && s.source === 'form' && Date.parse(s.confirmed) - Date.parse(s.joined) > 60000 && <Fact label="Confirmed" value={day(s.confirmed)} />}
              {s.last_sent !== '' && <Fact label="Last email" value={ago(s.last_sent)} />}
              {s.unsubscribed !== '' && s.status !== 'subscribed' && <Fact label="Left" value={`${day(s.unsubscribed)}${s.unsubscribe_reason ? ` · ${s.unsubscribe_reason}` : ''}`} />}
              {s.bounced !== '' && <Fact label="Bounced" value={`${day(s.bounced)}${s.bounce_reason ? ` · ${s.bounce_reason}` : ''}`} />}
            </dl>
          </Section>

          <Section title="Timeline">
            {data === null || data.timeline.length === 0 ? (
              <div className="text-[13px] text-[var(--nl-muted)]">Nothing yet</div>
            ) : (
              <ol className="relative flex flex-col">
                <span aria-hidden className="absolute bottom-3 left-[13px] top-3 w-px bg-[var(--nl-hair)]" />
                {data.timeline.map((t, i) => {
                  const Icon = KIND_ICON[t.kind] ?? CircleDot;
                  return (
                    <li key={i} className="relative flex gap-3 py-1.5">
                      <span className={cn('relative z-[1] flex size-[27px] shrink-0 items-center justify-center rounded-full ring-2 ring-[var(--nl-main)]', KIND_TONE[t.kind] ?? 'bg-[var(--nl-sunken)] text-[var(--nl-muted)]')}>
                        <Icon size={13} strokeWidth={2} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 text-[13px]">
                            <span className="font-medium">{t.label}</span>
                            {t.issue !== '' && (
                              <>
                                {' · '}
                                <a href={href('report', { id: t.issue })} className="text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)] hover:underline">
                                  {subjectOf(t.issue_subject)}
                                </a>
                              </>
                            )}
                          </span>
                          <time className="shrink-0 text-[12px] text-[var(--nl-muted)]" title={new Date(t.at).toLocaleString()}>
                            {ago(t.at)}
                          </time>
                        </div>
                        {t.url !== '' && (
                          <a href={t.url} target="_blank" rel="noreferrer" className="block truncate text-[12px] text-[var(--nl-muted)] hover:text-[var(--nl-ink)] hover:underline">
                            {linkText(t.url)}
                          </a>
                        )}
                        {t.detail !== '' && t.detail !== t.label && <div className="truncate text-[12px] text-[var(--nl-muted)]">{t.detail}</div>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Section>

          {data !== null && data.issues.length > 0 && (
            <Section title={`Issues received · ${num(data.issues.length)}`}>
              <ul className="-mx-2 flex flex-col">
                {data.issues.map((r, i) => (
                  <li key={`${r.issue}-${i}`}>
                    <a href={href('report', { id: r.issue })} className="nl-row flex items-center gap-3 rounded-[var(--nl-radius-sm)] px-2 py-1.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px]">{subjectOf(r.subject)}</span>
                        <span className={cn('block truncate text-[12px]', r.status === 'failed' || r.status === 'bounced' ? 'text-[var(--nl-red)]' : 'text-[var(--nl-muted)]')}>
                          {SEND_WORD[r.status] ?? r.status}
                          {r.sent_at !== '' ? ` · ${day(r.sent_at)}` : ''}
                          {r.error !== '' ? ` · ${r.error}` : ''}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <Mark on={r.opened} icon={Eye} label={r.opened ? 'Opened' : 'Not opened'} />
                        <Mark on={r.clicked} icon={MousePointerClick} label={r.clicked ? 'Clicked' : 'No clicks'} />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <div className="border-t border-[var(--nl-hair)] pt-4">
            <Button variant="danger" icon={Trash2} onClick={() => void remove()}>
              Delete subscriber
            </Button>
          </div>
        </div>
      )}
      {s !== null && <LeaveDialog open={leaving} who={s.name || s.email} onClose={() => setLeaving(false)} onDone={(reason) => save({ status: 'unsubscribed', ...(reason !== '' ? { reason } : {}) }).then((r) => r !== null && toast.success(`Unsubscribed ${s.email}`))} />}
      {s !== null && <ReturnDialog open={returning} who={s.name || s.email} onClose={() => setReturning(false)} onDone={(consent) => save({ status: 'subscribed', consent }).then((r) => r !== null && toast.success(`Subscribed ${s.email} again`))} />}
      {confirmEl}
    </Sheet>
  );
}

function Figure({ value, noun }: { value: number; noun: [string, string] }): React.JSX.Element {
  return (
    <div className="nl-panel flex flex-col px-3 py-2.5">
      <span className="nl-num text-[20px] font-semibold leading-7">{num(value)}</span>
      <span className="truncate text-[12px] text-[var(--nl-muted)]">{value === 1 ? noun[0] : noun[1]}</span>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="flex gap-3 border-b border-[var(--nl-hair)] py-1.5 last:border-b-0">
      <dt className="w-[86px] shrink-0 text-[var(--nl-muted)]">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{value}</dd>
    </div>
  );
}

function Mark({ on, icon: Icon, label }: { on: boolean; icon: LucideIcon; label: string }): React.JSX.Element {
  return (
    <span title={label} aria-label={label} className={cn('flex size-6 items-center justify-center rounded-full', on ? 'bg-[var(--nl-green-soft)] text-[var(--nl-green)]' : 'text-[var(--nl-faint)]')}>
      <Icon size={13} strokeWidth={2} aria-hidden />
    </span>
  );
}

function LeaveDialog({ open, who, onClose, onDone }: { open: boolean; who: string; onClose: () => void; onDone: (reason: string) => Promise<unknown> }): React.JSX.Element | null {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  const go = (): void => {
    setBusy(true);
    void onDone(reason.trim()).finally(() => {
      setBusy(false);
      onClose();
    });
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Unsubscribe ${who}?`}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={Ban} busy={busy} onClick={go}>
            Unsubscribe
          </Button>
        </>
      }
    >
      <Field label="Reason">
        <Input autoFocus value={reason} placeholder="Optional" onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
      </Field>
    </Dialog>
  );
}

function ReturnDialog({ open, who, onClose, onDone }: { open: boolean; who: string; onClose: () => void; onDone: (consent: string) => Promise<unknown> }): React.JSX.Element | null {
  const [consent, setConsent] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setConsent('');
  }, [open]);
  const ok = consent.trim() !== '';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Subscribe ${who} again`}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            icon={UserCheck}
            disabled={!ok}
            busy={busy}
            onClick={() => {
              setBusy(true);
              void onDone(consent.trim()).finally(() => {
                setBusy(false);
                onClose();
              });
            }}
          >
            Subscribe again
          </Button>
        </>
      }
    >
      <Field label="How did they ask to come back?">
        <Textarea autoFocus minRows={2} value={consent} placeholder="e.g. Emailed me on 3 March asking to be added again" onChange={(e) => setConsent(e.target.value)} />
      </Field>
    </Dialog>
  );
}
