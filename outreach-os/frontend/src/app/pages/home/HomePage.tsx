/**
 * Home (REDESIGN R2, R3), one read (app.home).
 *
 * First run (no outreach yet): the greeting, the large track hero looping
 * sample people round the whole process ("How it works"), Start your first
 * outreach and Preview with sample data; below them, under "Sample", the
 * data Home's blocks drawn from the built-in sample, each tagged "Sample"
 * (their buttons open the preview). No zeros, no descriptions under titles:
 * the pictures carry the meaning.
 *
 * With outreaches: the greeting, the mail state and New outreach; the key
 * numbers as a column beside the track hero with the real people on it;
 * Today on a time axis beside Waiting for you; the outreaches as cards; the
 * last 14 days beside the activity. A block with nothing to show is left out.
 *
 * Preview (?preview=1): the same Home from a built-in sample (lib/sample.ts),
 * under a thin banner; nothing is read from or written to the app.
 */
import { useEffect, useMemo, useState } from 'react';
import { Eye, Plus, Send } from 'lucide-react';
import { PersonSheet } from '../../components/PersonSheet.tsx';
import { OutreachTrack } from '../../components/track/OutreachTrack.tsx';
import { TrackPanel } from '../../components/track/TrackPanel.tsx';
import { useTrackAsks } from '../../components/track/asks.tsx';
import { useShell } from '../../components/shell/counts.ts';
import { Button, LoadError, PageBody, PageHeader, Skeleton, Tag } from '../../components/ui.tsx';
import { ago } from '../../lib/format.ts';
import { useOp } from '../../lib/live.ts';
import { navigate, useRoute } from '../../lib/router.ts';
import { SAMPLE_FAILED, sampleHome } from '../../lib/sample.ts';
import { pickQuery } from '../../lib/stages.ts';
import type { HomeView, MailState } from '../../lib/types.ts';
import { ExportMenu } from '../../components/ExportMenu.tsx';
import { LeadFlowPanel } from '../../components/flow/LeadFlow.tsx';
import type { FlowNode } from '../../components/flow/LeadFlow.tsx';
import { flowQuery, sourceKey } from '../../components/flow/query.ts';
import { Cards, HomeFigures, PreviewBanner, previewNote, Recent, SampleTag, TodayAxis, todayHasMarks, Waiting } from './parts.tsx';
import { Panel } from '../../components/ui.tsx';

/** "Gmail connected, checked 2 min ago" or a red "Connect Gmail in CraftBot". */
export function MailLine({ mail, demo }: { mail: MailState | null; demo: boolean }): React.JSX.Element | null {
  if (mail === null) return null;
  const checked = mail.checked_at !== '' ? `, checked ${ago(mail.checked_at)}` : '';
  return (
    <span className="flex min-w-0 items-center gap-2">
      {!mail.connected ? (
        <span className="truncate text-[12px] font-medium text-[var(--oo-bad)]">Connect Gmail in CraftBot</span>
      ) : (
        <span className="hidden min-w-0 truncate text-[12px] text-[var(--oo-muted)] sm:inline" title={mail.address}>
          {`Gmail connected${checked}`}
        </span>
      )}
      {demo && <Tag tone="warn">Demo</Tag>}
    </span>
  );
}

/** Morning, afternoon or evening by the device's clock; it changes while the page stays open. */
export function usePartOfDay(): string {
  const at = (): string => {
    const h = new Date().getHours();
    return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
  };
  const [part, setPart] = useState(at);
  useEffect(() => {
    const t = setInterval(() => setPart(at()), 60000);
    return () => clearInterval(t);
  }, []);
  return part;
}

/** What Home shows once an outreach runs, from the built-in sample: its blocks without the track or the feed. */
function SampleHome(): React.JSX.Element {
  const data = useMemo(() => sampleHome(), []);
  const open = (): void => navigate('/', { preview: '1' });
  return (
    <section aria-label="Sample" data-oo-sample="" className="flex min-w-0 flex-col gap-[var(--oo-gap)] border-t border-[var(--oo-line)] pt-6">
      <h2 className="oo-label">Sample</h2>
      <div className="grid min-w-0 grid-cols-1 items-stretch gap-[var(--oo-gap)] @5xl:grid-cols-[minmax(196px,232px)_minmax(0,1fr)]">
        <Panel divided label="Key numbers" aside={<SampleTag />}>
          <HomeFigures data={data} />
        </Panel>
        <div className="flex min-w-0 flex-col gap-[var(--oo-gap)]">
          <TodayAxis t={data.today} sample />
          <Waiting data={data} failed={SAMPLE_FAILED} inert={open} sample />
        </div>
      </div>
      <Cards rows={data.outreaches} inert={open} sample />
      <Recent data={data} inert={open} sample feed={false} />
    </section>
  );
}

function FirstRun(): React.JSX.Element {
  return (
    <div data-oo-first-run="" className="mx-auto flex w-full min-w-0 max-w-[1240px] flex-col gap-6 pb-10 pt-2">
      <section aria-label="How it works" className="oo-in min-w-0 pt-2">
        <OutreachTrack demo big stations={[]} outcomes={[]} people={[]} />
      </section>
      <div className="oo-in flex flex-wrap items-center gap-3">
        <Button variant="primary" size="lg" icon={Send} onClick={() => navigate('/new')}>
          Start your first outreach
        </Button>
        <Button variant="ghost" size="lg" icon={Eye} onClick={() => navigate('/', { preview: '1' })}>
          Preview with sample data
        </Button>
      </div>
      <SampleHome />
    </div>
  );
}

/** A lead flow node opens its people: an outreach source its People tab, a step or an outcome the people list there. */
function openFlowNode(n: FlowNode, mode: 'source' | 'outreach'): void {
  if (n.kind === 'source' && mode === 'outreach') return navigate(`/outreach/${sourceKey(n)}`, { tab: 'people' });
  navigate('/outreach', { view: 'leads', ...flowQuery(n) });
}

function DataHome({ data, failed, preview }: { data: HomeView; failed: number; preview: boolean }): React.JSX.Element {
  const [person, setPerson] = useState('');
  const asks = useTrackAsks(data.agent.pending, data.outreaches);
  const nobody = data.totals.people === 0;
  const showToday = todayHasMarks(data.today) && !nobody;
  return (
    <div className="flex min-w-0 flex-col gap-[var(--oo-gap)]">
      {preview && <PreviewBanner onExit={() => navigate('/')} />}
      <section aria-label="Your outreach" className="oo-in grid min-w-0 grid-cols-1 items-center gap-x-8 gap-y-4 py-6 @5xl:grid-cols-[minmax(168px,196px)_minmax(0,1fr)]">
        {!nobody && (
          <div className="order-2 min-w-0 @5xl:order-1">
            <HomeFigures data={data} />
          </div>
        )}
        <div className={nobody ? 'order-1 min-w-0 @5xl:col-span-2' : 'order-1 min-w-0 @5xl:order-2'}>
          <TrackPanel data={data} scope={null} rows={data.outreaches} asks={asks} inert={preview ? previewNote : null} onPerson={setPerson} onPick={(key) => navigate('/outreach', pickQuery(key))} />
        </div>
      </section>
      {!nobody && (
        <LeadFlowPanel
          modes={[
            { value: 'source', label: 'Source', data: data.flow },
            { value: 'outreach', label: 'Outreach', data: data.flow_outreach },
          ]}
          onNode={(n, mode) => (preview ? previewNote() : openFlowNode(n, mode))}
        />
      )}
      {/* Two columns that each stack their own cards (rows with their own splits left holes beside
          short cards). Below @5xl the columns dissolve (display: contents) and order gives one column:
          Today, Waiting for you, the outreaches, the last 14 days, the activity. */}
      <div className="flex min-w-0 flex-col gap-[var(--oo-gap)] @5xl:grid @5xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] @5xl:items-start">
        <div className="contents @5xl:@container @5xl:flex @5xl:min-w-0 @5xl:flex-col @5xl:gap-[var(--oo-gap)]">
          {showToday && <TodayAxis t={data.today} className="order-1" />}
          {data.outreaches.length > 0 && <Cards rows={data.outreaches} inert={preview ? previewNote : null} className="order-3" />}
          <Recent data={data} inert={preview ? previewNote : null} feed={false} className="order-4" />
        </div>
        <div className="contents @5xl:flex @5xl:min-w-0 @5xl:flex-col @5xl:gap-[var(--oo-gap)]">
          <Waiting data={data} failed={failed} inert={preview ? previewNote : null} asks={preview ? null : asks} className="order-2" />
          <Recent data={data} inert={preview ? previewNote : null} chart={false} className="order-5" />
        </div>
      </div>
      {person !== '' && <PersonSheet person={person} onClose={() => setPerson('')} />}
    </div>
  );
}

export function HomePage(): React.JSX.Element {
  const route = useRoute();
  const preview = route.query.get('preview') === '1';
  const live = useOp<HomeView>('app.home', {}, ['*'], { name: 'app.home', keep: true });
  const shell = useShell();
  const part = usePartOfDay();
  const sample = useMemo(() => (preview ? sampleHome() : null), [preview]);
  const data = sample ?? live.data;
  const first = !preview && data !== null && data.first_run;
  return (
    <>
      <PageHeader title={`Good ${part}`}>
        <span className="flex min-w-0 items-center gap-3">
          <MailLine mail={data?.mail ?? null} demo={!preview && data?.settings.demo === true} />
          {data !== null && !first && !preview && data.totals.people > 0 && <ExportMenu iconOnPhone />}
          {data !== null && !first && (
            <Button variant="primary" icon={Plus} onClick={() => navigate('/new')}>
              New outreach
            </Button>
          )}
        </span>
      </PageHeader>
      <PageBody>
        {live.error !== null && data === null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : data === null ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-5 w-2/3 max-w-[640px]" />
            <Skeleton className="h-[300px] w-full" />
          </div>
        ) : first ? (
          <FirstRun />
        ) : (
          <DataHome data={data} failed={preview ? SAMPLE_FAILED : (shell.status?.counts.failed ?? 0)} preview={preview} />
        )}
      </PageBody>
    </>
  );
}
