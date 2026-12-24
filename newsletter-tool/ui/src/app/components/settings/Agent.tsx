/**
 * Settings > Agent: whether AI writing help works, when the agent last came
 * by, checking replies (now, or after each send), asking it to import a
 * list, and the work you asked it for with Retry / Cancel.
 */
import { useState } from 'react';
import { Check, CircleAlert, Inbox, ListPlus, RotateCcw, Sparkle, WandSparkles, X } from 'lucide-react';
import { cn, toast } from '../../../kit/index.ts';
import { api } from '../../lib/api.ts';
import { useApp } from '../../lib/context.tsx';
import { ago } from '../../lib/format.ts';
import { useLive } from '../../lib/live.ts';
import { href } from '../../lib/router.ts';
import type { Job, Settings } from '../../lib/types.ts';
import { Button, Chip, Dialog, Empty, Field, Panel, Row, Skeleton, Textarea, Toggle } from '../ui.tsx';
import type { ChipTone } from '../ui.tsx';

function jobState(j: Job): { word: string; tone: ChipTone } {
  if (j.status === 'asked') return j.stale ? { word: 'Not picked up in a day', tone: 'amber' } : { word: 'Waiting for your agent', tone: 'neutral' };
  if (j.status === 'working') return { word: 'Working on it', tone: 'accent' };
  if (j.status === 'done') return { word: 'Done', tone: 'green' };
  if (j.status === 'failed') return { word: 'Could not do it', tone: 'red' };
  if (j.status === 'not_sent') return { word: 'Could not reach your agent', tone: 'red' };
  return { word: 'Cancelled', tone: 'neutral' };
}

export function AgentTab({ settings, onSaved }: { settings: Settings; onSaved: () => void }): React.JSX.Element {
  const { status } = useApp();
  const jobs = useLive(() => api.jobs('all'), [], { minGap: 1500 });
  const [importing, setImporting] = useState(false);
  const [brief, setBrief] = useState('');
  const [asking, setAsking] = useState<'' | 'replies' | 'import'>('');

  const ask = (kind: 'replies' | 'import', text: string): void => {
    // One open check at a time (the server does not catch a repeat for work without an issue).
    if (kind === 'replies' && (jobs.data?.jobs ?? []).some((j) => j.kind === 'replies' && (j.status === 'asked' || j.status === 'working') && !j.stale)) {
      toast.info('Your agent was already asked to check replies');
      return;
    }
    setAsking(kind);
    api
      .ask(kind, '', text)
      .then((r) => {
        if (status !== null && status.agent_seen === '' && !r.already_asked) toast.info('Saved for your agent: it has not connected yet');
        else toast.success(r.already_asked ? 'Your agent was already asked' : kind === 'replies' ? 'Asked your agent to check replies' : 'Asked your agent to import the list');
        setImporting(false);
        setBrief('');
        jobs.reload();
      })
      .catch(() => undefined)
      .finally(() => setAsking(''));
  };

  const list = jobs.data?.jobs ?? null;

  return (
    <div className="flex max-w-[760px] flex-col gap-4">
      <Panel title="Your agent">
        <div className="flex flex-col">
          <Row label="Agent" help="Your agent works in this app through CraftBot or the a2app command line. What you ask for waits here until it comes by.">
            {status === null ? (
              <span className="nl-skeleton h-4 w-16" />
            ) : status.agent_recent ? (
              <Chip tone="green" icon={Sparkle}>
                Connected
              </Chip>
            ) : status.agent_seen !== '' ? (
              <span className="text-[13px] text-[var(--nl-ink-2)]">Last seen {ago(status.agent_seen)}</span>
            ) : (
              <Chip tone="neutral">Not connected</Chip>
            )}
          </Row>
          <Row label="Writing help" help="Subject ideas, rewrites and drafts in the editor use your agent's AI model.">
            {status === null ? (
              <span className="nl-skeleton h-4 w-16" />
            ) : status.ai ? (
              <Chip tone="green" icon={WandSparkles}>
                On
              </Chip>
            ) : (
              <Chip tone="neutral">Off</Chip>
            )}
          </Row>
          <Row label="Check replies after each send" help="After an issue goes out, your agent reads the sending mailbox for unsubscribe requests, bounces and spam reports, and marks those people.">
            <Toggle checked={settings.auto_check_replies} label="Check replies after each send" onChange={(v) => void api.saveSettings({ auto_check_replies: v }).then(onSaved)} />
          </Row>
          <div className="mt-2 flex flex-wrap gap-2 border-t border-[var(--nl-hair)] pt-3">
            <Button icon={Inbox} busy={asking === 'replies'} onClick={() => ask('replies', '')}>
              Check replies now
            </Button>
            <Button icon={ListPlus} onClick={() => setImporting(true)}>
              Import a list with my agent
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="Work you asked for" pad={false}>
        {list === null ? (
          <div className="px-4 pb-4 pt-2">
            <Skeleton rows={3} />
          </div>
        ) : list.length === 0 ? (
          <Empty icon={Sparkle} title="Nothing asked yet" className="py-8" />
        ) : (
          <ul className="flex flex-col px-2 pb-2">
            {list.map((j) => {
              const s = jobState(j);
              const canRetry = j.stale || j.status === 'failed' || j.status === 'not_sent';
              const canCancel = j.status === 'asked' || j.status === 'working';
              return (
                <li key={j.id} className="flex items-start gap-3 rounded-[var(--nl-radius-sm)] px-2 py-2.5">
                  <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[var(--nl-radius-sm)]', j.status === 'failed' || j.status === 'not_sent' ? 'bg-[var(--nl-red-soft)] text-[var(--nl-red)]' : j.status === 'done' ? 'bg-[var(--nl-green-soft)] text-[var(--nl-green)]' : 'bg-[var(--nl-accent-soft)] text-[var(--nl-accent-text)]')}>
                    {j.status === 'done' ? <Check size={15} aria-hidden /> : j.status === 'failed' || j.status === 'not_sent' ? <CircleAlert size={15} aria-hidden /> : <Sparkle size={15} aria-hidden />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {j.issue !== '' ? (
                        <a href={href('issue', { id: j.issue })} className="text-[13px] font-medium hover:underline">
                          {j.label}
                        </a>
                      ) : (
                        <span className="text-[13px] font-medium">{j.label}</span>
                      )}
                      <Chip tone={s.tone} pulse={j.status === 'working'}>
                        {s.word}
                      </Chip>
                      <span className="text-[12px] text-[var(--nl-muted)]">{ago(j.finished_at || j.started_at || j.asked_at)}</span>
                    </div>
                    {j.brief !== '' && <div className="mt-0.5 line-clamp-2 text-[12.5px] text-[var(--nl-muted)]">{j.brief}</div>}
                    {j.note !== '' && <div className="mt-1 whitespace-pre-wrap rounded-[var(--nl-radius-sm)] bg-[var(--nl-sunken)] px-2.5 py-1.5 text-[12.5px] text-[var(--nl-ink-2)]">{j.note}</div>}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {canRetry && (
                      <Button
                        size="sm"
                        icon={RotateCcw}
                        onClick={() =>
                          void api
                            .retryJob(j.id)
                            .then(() => {
                              toast.success('Asked your agent again');
                              jobs.reload();
                            })
                            .catch(() => undefined)
                        }
                      >
                        Retry
                      </Button>
                    )}
                    {canCancel && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={X}
                        onClick={() =>
                          void api
                            .cancelJob(j.id)
                            .then(() => jobs.reload())
                            .catch(() => undefined)
                        }
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Dialog
        open={importing}
        onClose={() => setImporting(false)}
        title="Import a list with your agent"
        width={500}
        footer={
          <>
            <Button onClick={() => setImporting(false)}>Cancel</Button>
            <Button variant="primary" icon={ListPlus} disabled={brief.trim() === ''} busy={asking === 'import'} onClick={() => ask('import', brief.trim())}>
              Ask my agent
            </Button>
          </>
        }
      >
        <Field label="Where is the list, and who is on it?">
          <Textarea autoFocus minRows={4} value={brief} onChange={(e) => setBrief(e.target.value)} />
        </Field>
      </Dialog>
    </div>
  );
}
