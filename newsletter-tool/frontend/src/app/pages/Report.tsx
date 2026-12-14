/**
 * An issue's report. While it sends: live progress (the page keeps the
 * sending going every 2 seconds while it is open) with Pause, Resume and
 * Stop. Then: who it went to, delivered, did not arrive, unsubscribed, and
 * opens and clicks when they are counted, against your own average; opens
 * and clicks hour by hour, clicks per link, and every recipient.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CalendarCheck, Copy, Eye, FileX, History, RotateCcw, Users } from 'lucide-react';
import { cn, toast } from '../../kit/index.ts';
import { HBars, HourChart } from '../components/charts.tsx';
import { PreviewDialog } from '../components/editor/panels.tsx';
import { Figures, ProgressPanel, Recipients } from '../components/report/parts.tsx';
import { MenuButton } from '../components/Sidebar.tsx';
import { Button, Chip, Empty, Notice, PageHeader, Panel, Skeleton, useConfirm } from '../components/ui.tsx';
import type { ChipTone } from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import { count, when } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { href, navigate } from '../lib/router.ts';
import { subjectOf } from '../lib/text.ts';
import type { IssueSummary } from '../lib/types.ts';

function statusChip(i: IssueSummary): { word: string; tone: ChipTone; pulse?: boolean } {
  if (i.legacy) return { word: 'Recorded only', tone: 'neutral' };
  if (i.status === 'sending') return { word: 'Sending', tone: 'accent', pulse: true };
  if (i.status === 'scheduled') return { word: 'Starting', tone: 'accent', pulse: true };
  if (i.status === 'paused') return { word: 'Paused', tone: 'amber' };
  if (i.status === 'sent') return { word: 'Sent', tone: 'green' };
  if (i.status === 'stopped') return { word: 'Stopped', tone: 'neutral' };
  return { word: i.status, tone: 'neutral' };
}

const SAVED = (): Promise<boolean> => Promise.resolve(true);

/** A link as people recognise it: the path when every link goes to one site, else site and path; long ones keep both ends. */
function shortUrl(u: string, oneSite: boolean): string {
  try {
    const x = new URL(u);
    const path = x.pathname === '/' ? '' : x.pathname;
    const host = x.hostname.replace(/^www\./, '');
    const s = oneSite && path !== '' ? `${path.slice(1)}${x.search}` : `${host}${path}${x.search}`;
    return s.length > 48 ? `${s.slice(0, 20)}…${s.slice(-26)}` : s;
  } catch {
    return u.replace(/^mailto:/, '');
  }
}

function hostOf(u: string): string {
  try {
    return new URL(u).hostname;
  } catch {
    return u;
  }
}

export function ReportPage({ id }: { id: string }): React.JSX.Element {
  return <ReportView key={id} id={id} />;
}

function ReportView({ id }: { id: string }): React.JSX.Element {
  const rep = useLive(() => api.report(id), [id], { minGap: 1500 });
  const data = rep.data;
  const issue = data?.issue;
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState(false);
  const [link, setLink] = useState('');
  const recipientsRef = useRef<HTMLDivElement | null>(null);
  const [confirmEl, confirm] = useConfirm();
  const reload = rep.reload;

  // A draft (or a send that is not due yet) belongs in the editor.
  useEffect(() => {
    if (issue === undefined) return;
    const due = issue.status === 'scheduled' && issue.scheduled_at !== '' && new Date(issue.scheduled_at).getTime() <= Date.now() + 15000;
    if (issue.status === 'draft' || (issue.status === 'scheduled' && !due)) navigate('issue', { id });
  }, [issue, id]);

  // Keep the sending going while someone watches (a few seconds' worth each call).
  const active = issue !== undefined && (issue.status === 'sending' || (issue.status === 'scheduled' && issue.scheduled_at !== '' && new Date(issue.scheduled_at).getTime() <= Date.now() + 15000));
  const pumping = useRef(false);
  useEffect(() => {
    if (!active) return;
    let stop = false;
    let t: ReturnType<typeof setTimeout> | null = null;
    const tick = async (): Promise<void> => {
      if (stop || pumping.current) return;
      pumping.current = true;
      try {
        await api.pump();
      } catch {
        /* the next tick tries again */
      } finally {
        pumping.current = false;
      }
      if (stop) return;
      reload();
      t = setTimeout(() => void tick(), 2000);
    };
    void tick();
    return () => {
      stop = true;
      if (t !== null) clearTimeout(t);
    };
  }, [active, reload]);

  const act = useCallback(
    (name: string, fn: () => Promise<unknown>, done?: string) => {
      setBusy(name);
      fn()
        .then(() => {
          if (done !== undefined) toast.success(done);
          reload();
        })
        .catch(() => undefined)
        .finally(() => setBusy(''));
    },
    [reload],
  );

  const copy = (): void =>
    act('copy', () =>
      api.duplicateIssue(id).then((r) => {
        navigate('issue', { id: r.issue.id });
      }),
    );

  if (rep.error !== null && data === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Empty icon={FileX} title="Could not open this report" action={<a href={href('issues', { tab: 'sent' })} className="text-[13px] font-medium underline">Back to Issues</a>}>
          {rep.error}
        </Empty>
      </div>
    );
  }

  const chip = issue !== undefined ? statusChip(issue) : null;
  const hours = data?.hours ?? [];
  const hasHours = hours.some((h) => h.opened > 0 || h.clicked > 0);
  const links = data?.links ?? [];
  const oneSite = links.length > 0 && links.every((l) => hostOf(l.url) === hostOf(links[0]?.url ?? ''));
  const sendingNow = issue !== undefined && (issue.status === 'sending' || issue.status === 'paused' || issue.status === 'scheduled');
  const queued = issue?.progress?.queued ?? 0;

  return (
    <div className="flex flex-col">
      <PageHeader
        back={
          <>
            <MenuButton />
            <a href={href('issues', { tab: 'sent' })} className="nl-focus flex size-8 shrink-0 items-center justify-center rounded-[var(--nl-radius-sm)] text-[var(--nl-ink-2)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)] max-md:hidden" title="Back to Issues" aria-label="Back to Issues">
              <ArrowLeft size={17} aria-hidden />
            </a>
          </>
        }
        title={
          issue === undefined ? (
            <span className="nl-skeleton inline-block h-6 w-72 align-middle" />
          ) : (
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="truncate" title={issue.subject}>
                {subjectOf(issue.subject)}
              </span>
              {chip !== null && (
                <Chip tone={chip.tone} pulse={chip.pulse === true}>
                  {chip.word}
                </Chip>
              )}
            </span>
          )
        }
        actions={
          issue !== undefined && (
            <>
              {issue.status === 'sent' && issue.failed > 0 && !issue.legacy && (
                <Button
                  icon={RotateCcw}
                  busy={busy === 'retry'}
                  onClick={() =>
                    void confirm(`${count(issue.failed, 'email')} did not arrive. They are sent again to the same people; bounced addresses are left out.`, `Retry ${count(issue.failed, 'failed email')}?`, 'Retry', false).then((ok) => ok && act('retry', () => api.retryFailed(id), 'Sending them again'))
                  }
                >
                  <span className="max-sm:hidden">Retry {count(issue.failed, 'failed email')}</span>
                  <span className="sm:hidden">Retry</span>
                </Button>
              )}
              <Button icon={Eye} onClick={() => setPreview(true)} aria-label="View email" title="View email">
                <span className="max-sm:hidden">View email</span>
              </Button>
              {!issue.legacy && (
                <Button icon={Copy} busy={busy === 'copy'} onClick={copy} aria-label="Copy as new issue" title="Copy as new issue">
                  <span className="max-sm:hidden">Copy as new issue</span>
                </Button>
              )}
            </>
          )
        }
      >
        {issue !== undefined && !issue.legacy && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-[var(--nl-muted)]">
            {(issue.sent_at || issue.started_at) !== '' && (
              <span className="flex items-center gap-1.5">
                <CalendarCheck size={13} aria-hidden />
                {issue.status === 'sent' || issue.status === 'stopped' ? `${issue.status === 'stopped' ? 'Stopped' : 'Sent'} ${when(issue.sent_at || issue.started_at)}` : `Started ${when(issue.started_at)}`}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Users size={13} aria-hidden />
              {issue.audience_text}
            </span>
          </div>
        )}
      </PageHeader>

      <div className="flex flex-col gap-4 px-6 pb-10 max-md:px-4">
        {data === null || issue === undefined ? (
          <>
            <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
              {Array.from({ length: 4 }, (_, k) => (
                <div key={k} className="nl-panel px-4 py-4">
                  <Skeleton rows={3} />
                </div>
              ))}
            </div>
            <div className="nl-panel h-[260px] p-4">
              <Skeleton rows={6} />
            </div>
          </>
        ) : issue.legacy ? (
          <>
            <Notice
              tone="neutral"
              icon={History}
              action={
                <Button size="sm" icon={Copy} busy={busy === 'copy'} onClick={copy}>
                  Copy as new issue
                </Button>
              }
            >
              Sent with version 1, which recorded the list and emailed nobody.
            </Notice>
            <Recipients report={data} />
          </>
        ) : (
          <>
            {sendingNow && (
              <ProgressPanel
                issue={issue}
                busy={busy}
                onPause={() => act('pause', () => api.pause(id))}
                onResume={() => act('resume', () => api.resume(id))}
                onStop={() =>
                  void confirm(queued > 0 ? `${count(queued, 'email')} not sent yet are skipped. ${queued === 1 ? 'That person does' : 'Those people do'} not get this issue.` : 'The send ends here.', 'Stop sending?', 'Stop').then((ok) => ok && act('stop', () => api.stop(id), 'Stopped'))
                }
              />
            )}
            <Figures report={data} />
            {(hasHours || links.length > 0) && (
              <div className={cn('grid gap-4', hasHours && links.length > 0 ? 'grid-cols-[minmax(0,3fr)_minmax(0,2fr)] max-lg:grid-cols-1' : 'grid-cols-1')}>
                {hasHours && (
                  <Panel
                    title="First 48 hours"
                    action={
                      <span className="flex items-center gap-3 text-[11.5px] text-[var(--nl-muted)]">
                        <span className="flex items-center gap-1.5">
                          <span aria-hidden className="size-2 rounded-[2px] bg-[var(--nl-ink)] opacity-25" />
                          Opens
                        </span>
                        {data.tracking.clicks && (
                          <span className="flex items-center gap-1.5">
                            <span aria-hidden className="size-2 rounded-[2px] bg-[var(--nl-accent)]" />
                            Clicks
                          </span>
                        )}
                      </span>
                    }
                  >
                    <HourChart hours={hours} height={190} />
                  </Panel>
                )}
                {links.length > 0 && (
                  <Panel title="Clicks per link" action={oneSite ? <span className="truncate text-[11.5px] text-[var(--nl-muted)]">{hostOf(links[0]?.url ?? '').replace(/^www\./, '')}</span> : undefined}>
                    <HBars
                      items={links.slice(0, 10).map((l) => ({ label: shortUrl(l.url, oneSite), value: l.people, title: `${l.url} · ${count(l.total, 'click')}` }))}
                      noun={['person', 'people']}
                      picked={links.findIndex((l) => l.url === link)}
                      onPick={(k) => {
                        const l = links[k];
                        if (l === undefined) return;
                        setLink(l.url === link ? '' : l.url);
                        recipientsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                    />
                  </Panel>
                )}
              </div>
            )}
            <div ref={recipientsRef} className="scroll-mt-4">
              <Recipients report={data} link={link} linkLabel={link !== '' ? shortUrl(link, false) : ''} onClearLink={() => setLink('')} />
            </div>
          </>
        )}
      </div>
      <PreviewDialog open={preview} onClose={() => setPreview(false)} issueId={id} ensureSaved={SAVED} width={600} />
      {confirmEl}
    </div>
  );
}
