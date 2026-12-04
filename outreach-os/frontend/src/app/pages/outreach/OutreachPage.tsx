/**
 * Outreach (BUILD_SPEC 4.2): `/outreach/:id` is one outreach, `/outreach`
 * is everybody across outreaches.
 *
 *   - The header: the name (edited in place), the status dot, the one
 *     action its state allows (Start, Pause, Resume) and a menu (Rename,
 *     Archive, Delete).
 *   - The same track as Home, scoped and shorter (its people on it), and
 *     the step row (only the steps where something happens).
 *   - What it is about: the goal (click to edit) and the website, one line.
 *   - Your AI agent's prepare ask, live: Sent, Working on it, Done, Stopped
 *     (its error, Ask again) or Not started yet (after a minute, Ask again).
 *   - The people (People.tsx), a row opens the person sheet.
 */
import { useState } from 'react';
import { Archive, FileSpreadsheet, FileText, Pause, Pencil, Play, Plus, Send, Trash2 } from 'lucide-react';
import { InlineText } from '../../components/bits.tsx';
import { PersonSheet } from '../../components/PersonSheet.tsx';
import { useShell } from '../../components/shell/counts.ts';
import { RepliesView } from '../replies/RepliesPage.tsx';
import { AutopilotChip, OutreachOverview } from './Overview.tsx';
import { BriefTab } from './tabs/BriefTab.tsx';
import { EmailsTab } from './tabs/EmailsTab.tsx';
import { GroupsTab } from './tabs/GroupsTab.tsx';
import { OverviewTab } from './tabs/OverviewTab.tsx';
import { PlanTab } from './tabs/PlanTab.tsx';
import { ResultsTab } from './tabs/ResultsTab.tsx';
import { SettingsTab } from './tabs/SettingsTab.tsx';
import type { PageProps } from '../../components/shell/Frame.tsx';
import { OutreachTrack } from '../../components/track/OutreachTrack.tsx';
import { TrackPanel } from '../../components/track/TrackPanel.tsx';
import { useTrackAsks } from '../../components/track/asks.tsx';
import type { TrackAsks } from '../../components/track/asks.tsx';
import { ResearchButton, targetOf } from '../../components/track/research.tsx';
import { StepRow } from '../../components/StepRow.tsx';
import { Button, LoadError, Menu, MenuItem, MenuSep, PageBody, PageHeader, Skeleton, StatusDot, Tabs, confirmAsk } from '../../components/ui.tsx';
import { exportPipeline } from '../../components/ExportMenu.tsx';
import { op } from '../../lib/api.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import { plural } from '../../lib/format.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { OUTREACH_STATUS, pickQuery } from '../../lib/stages.ts';
import type { AgentPending, GroupsList, HomeView, Outreach, OutreachDetail, OutreachList, OutreachRow } from '../../lib/types.ts';
import { People } from './People.tsx';

const READS = ['outreaches', 'people'];

type TabKey = 'overview' | 'people' | 'groups' | 'brief' | 'emails' | 'replies' | 'plan' | 'results' | 'settings';
const TABS: { value: TabKey; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'people', label: 'People' },
  { value: 'groups', label: 'Target groups' },
  { value: 'brief', label: 'Brief' },
  { value: 'emails', label: 'Emails' },
  { value: 'replies', label: 'Replies' },
  { value: 'plan', label: 'Plan and analysis' },
  { value: 'results', label: 'Results' },
  { value: 'settings', label: 'Settings' },
];
const NONE: AgentPending[] = [];
const NONE_O: Outreach[] = [];
const NONE_R: OutreachRow[] = [];

function Actions({ o, onRename, queued, asks }: { o: Outreach; onRename: () => void; queued: number; asks: TrackAsks }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const run = (status: Outreach['status'], name: 'outreach.start' | 'outreach.pause' | 'outreach.resume'): void => {
    setBusy(true);
    void act([patch(o.id, { status })], () => op(name, { outreach: o.id }), READS).finally(() => setBusy(false));
  };
  // People waiting in Added with nothing working on them: Research is the primary action (a draft starts).
  const target = targetOf(o, queued, asks);
  return (
    <>
      {target !== null && <ResearchButton target={target} label={`Research ${plural(target.n, 'person', 'people')}`} size="md" />}
      {o.status === 'draft' && target === null && (
        <Button variant="primary" icon={Play} busy={busy} onClick={() => run('running', 'outreach.start')}>
          Start
        </Button>
      )}
      {o.status === 'running' && (
        <Button icon={Pause} busy={busy} className="max-sm:hidden" onClick={() => run('paused', 'outreach.pause')}>
          Pause
        </Button>
      )}
      {o.status === 'paused' && (
        <Button variant="primary" icon={Play} busy={busy} className="max-sm:hidden" onClick={() => run('running', 'outreach.resume')}>
          Resume
        </Button>
      )}
      <Menu label="More">
        {(close) => (
          <>
            {(o.status === 'running' || o.status === 'paused') && (
              <div className="sm:hidden">
                <MenuItem
                  icon={o.status === 'running' ? Pause : Play}
                  onClick={() => {
                    close();
                    if (o.status === 'running') run('paused', 'outreach.pause');
                    else run('running', 'outreach.resume');
                  }}
                >
                  {o.status === 'running' ? 'Pause' : 'Resume'}
                </MenuItem>
              </div>
            )}
            <MenuItem
              icon={Pencil}
              onClick={() => {
                close();
                onRename();
              }}
            >
              Rename
            </MenuItem>
            <MenuItem
              icon={FileSpreadsheet}
              onClick={() => {
                close();
                void exportPipeline('xlsx', { outreach: o.id });
              }}
            >
              Export as Excel (.xlsx)
            </MenuItem>
            <MenuItem
              icon={FileText}
              onClick={() => {
                close();
                void exportPipeline('csv', { outreach: o.id });
              }}
            >
              Export as CSV
            </MenuItem>
            {o.status !== 'archived' && (
              <MenuItem
                icon={Archive}
                onClick={() => {
                  close();
                  void act([patch(o.id, { status: 'archived' })], () => op('outreach.archive', { outreach: o.id }), READS);
                }}
              >
                Archive
              </MenuItem>
            )}
            <MenuSep />
            <MenuItem
              icon={Trash2}
              danger
              onClick={() => {
                close();
                void confirmAsk(`Delete ${o.name}?`, 'Delete', 'danger').then((ok) => {
                  if (!ok) return;
                  void act([], () => op('outreach.delete', { outreach: o.id }), READS).then((out) => out !== null && navigate('/'));
                });
              }}
            >
              Delete
            </MenuItem>
          </>
        )}
      </Menu>
    </>
  );
}

/** The goal without its first line when that line is the outreach's name (the name came from it). */
function aboutLine(o: Outreach): string {
  const lines = o.goal.split('\n');
  const first = (lines[0] ?? '').trim();
  const rest = lines.slice(1).join(' ').replace(/\s+/g, ' ').trim();
  return first === o.name.trim() && rest !== '' ? rest : o.goal.replace(/\s+/g, ' ').trim();
}

function One({ id, query }: { id: string; query: URLSearchParams }): React.JSX.Element {
  const live = useOp<OutreachDetail>('outreach.get', { outreach: id }, ['*'], { name: 'outreach.get', keep: true });
  const settings = useOp<{ agent: { prepare_auto: boolean } }>('settings.get', {}, ['settings'], { name: 'settings.get', keep: true });
  const [renaming, setRenaming] = useState(false);
  const d = live.data !== null && live.data.outreach.id === id ? live.data : null;
  const o = d?.outreach ?? null;
  const asks = useTrackAsks(d?.agent.pending ?? NONE, o !== null ? [o] : NONE_O);
  const shell = useShell();
  const groups = useOp<GroupsList>('groups.list', { outreach: id }, ['groups', 'people'], { name: 'groups.list', keep: true });
  const tab = (TABS.some((t) => t.value === query.get('tab')) ? query.get('tab') : 'overview') as TabKey;
  const person = query.get('person') ?? '';
  const save = (fields: Partial<Outreach>): Promise<unknown> => (o === null ? Promise.resolve() : act([patch(o.id, fields)], () => op('outreach.update', { outreach: o.id, ...fields }), READS));
  const st = o !== null ? (OUTREACH_STATUS[o.status] ?? { label: o.status, tone: 'faint' as const }) : null;
  const cols = d !== null ? d.columns : [];
  return (
    <>
      <PageHeader
        back="#/outreach"
        backOnPhone
        title={
          o === null ? (
            <Skeleton className="h-5 w-48" />
          ) : (
            <span className="flex min-w-0 items-center gap-2.5">
              <InlineText value={o.name} label="Outreach name" onSave={(v) => (v !== '' ? save({ name: v }) : undefined)} editing={renaming} onEditing={setRenaming} className="max-w-[420px]" textClass="truncate" />
              {st !== null && (
                <>
                  <StatusDot tone={st.tone} label={st.label} className="shrink-0 font-normal max-sm:hidden" />
                  <StatusDot tone={st.tone} title={st.label} className="shrink-0 sm:hidden" />
                  <AutopilotChip ap={o.autopilot} className="max-md:hidden" />
                </>
              )}
            </span>
          )
        }
      >
        {o !== null && <Actions o={o} onRename={() => setRenaming(true)} queued={d?.steps.added.queued ?? 0} asks={asks} />}
      </PageHeader>
      <PageBody>
        {live.error !== null && d === null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : d === null || o === null ? (
          <Skeleton className="h-[180px] w-full" />
        ) : (
          <>
            <AutopilotChip ap={o.autopilot} className="self-start md:hidden" />
            <section aria-label="Pipeline" className="oo-in pt-1">
              <TrackPanel compact data={d} scope={o} rows={NONE_R} asks={asks} inert={null} onPerson={(pid) => setQuery({ person: pid })} onPick={(key) => setQuery({ tab: 'people', ...pickQuery(key), stage: pickQuery(key).stage ?? null })} />
            </section>
            <Tabs<TabKey> label="Outreach" value={tab} onChange={(v) => setQuery({ tab: v === 'overview' ? null : v, col: null, stage: null, group: null, bucket: null, reply: null })} tabs={TABS.map((t) => ({ value: t.value, label: t.label, count: t.value === 'replies' ? d.steps.replied.needs_you : t.value === 'people' ? d.totals.people : undefined }))} className="sticky top-14 z-10 bg-[var(--oo-page)]" />
            <div key={tab} className="oo-fade min-w-0" data-oo-tab={tab}>
              {tab === 'overview' && <OverviewTab d={d} asks={asks} failed={shell.status?.counts.failed ?? 0} />}
              {tab === 'people' && <People outreach={o} columns={d.columns} query={query} all={false} groups={groups.data?.groups ?? []} />}
              {tab === 'groups' && <GroupsTab o={o} />}
              {tab === 'brief' && <BriefTab o={o} />}
              {tab === 'emails' && <EmailsTab o={o} />}
              {tab === 'replies' && <RepliesView query={query} outreach={o.id} />}
              {tab === 'plan' && <PlanTab o={o} />}
              {tab === 'results' && <ResultsTab o={o} target={targetOf(o, d.steps.added.queued, asks)} review={d.steps.review.people} />}
              {tab === 'settings' && <SettingsTab o={o} />}
            </div>
            {tab !== 'people' && person !== '' && <PersonSheet person={person} onClose={() => setQuery({ person: null })} />}
          </>
        )}
      </PageBody>
    </>
  );
}

function All({ query }: { query: URLSearchParams }): React.JSX.Element {
  const live = useOp<HomeView>('app.home', {}, ['*'], { name: 'app.home', keep: true });
  const list = useOp<OutreachList>('outreach.list', {}, ['*'], { name: 'outreach.list', keep: true });
  const d = live.data;
  // The page opens on the outreaches; the leads list keeps its filters in the URL (a station or outcome opens it).
  const view: 'outreaches' | 'leads' = query.get('view') === 'leads' || query.get('col') !== null || query.get('q') !== null ? 'leads' : 'outreaches';
  const asks = useTrackAsks(d?.agent.pending ?? NONE, d?.outreaches ?? NONE_R);
  return (
    <>
      <PageHeader title="Outreach">
        <Button variant="primary" icon={Plus} onClick={() => navigate('/new')}>
          New outreach
        </Button>
      </PageHeader>
      <PageBody>
        {live.error !== null && d === null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : d === null ? (
          <Skeleton className="h-[180px] w-full" />
        ) : d.first_run ? (
          <div data-oo-first-run="" className="flex min-w-0 flex-col gap-5">
            <section aria-label="How it works" className="oo-in min-w-0">
              <OutreachTrack demo compact height={200} stations={[]} outcomes={[]} people={[]} />
            </section>
            <div className="oo-in">
              <Button variant="primary" size="lg" icon={Send} onClick={() => navigate('/new')}>
                Start your first outreach
              </Button>
            </div>
          </div>
        ) : (
          <>
            <Tabs<'outreaches' | 'leads'>
              label="Outreach view"
              value={view}
              onChange={(v) => setQuery({ view: v === 'outreaches' ? null : v, col: null, stage: null })}
              tabs={[
                { value: 'outreaches', label: 'Outreaches', count: d.outreaches.filter((o) => o.status !== 'archived').length },
                { value: 'leads', label: 'All leads', count: d.totals.people },
              ]}
            />
            <div key={view} className="oo-fade min-w-0" data-oo-view={view}>
              {view === 'outreaches' ? (
                list.data !== null ? <OutreachOverview list={list.data} asks={asks} /> : <Skeleton className="h-[180px] w-full" />
              ) : (
                <div className="flex min-w-0 flex-col gap-[var(--oo-gap)]">
                  <section aria-label="Pipeline" className="oo-in pt-1">
                    <TrackPanel compact data={d} scope={null} rows={d.outreaches} asks={asks} inert={null} onPerson={(pid) => setQuery({ person: pid })} onPick={(key) => setQuery({ ...pickQuery(key), stage: pickQuery(key).stage ?? null })} />
                  </section>
                  <People outreach={null} columns={d.columns} query={query} all />
                </div>
              )}
            </div>
          </>
        )}
      </PageBody>
    </>
  );
}

export function OutreachPage({ params, query }: PageProps): React.JSX.Element {
  const id = params['id'];
  return id !== undefined ? <One id={id} query={query} /> : <All query={query} />;
}
