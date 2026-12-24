/**
 * The people of an outreach (or of every outreach): tabs for the flow's
 * columns plus Closed, each with its count; a search box; on one outreach a
 * one-line add on top ("Paste emails or a list, press Enter"), Import CSV
 * and Find people (your AI agent). A row opens the person sheet. The list
 * grows as it scrolls (never "Show more").
 */
import { useEffect, useRef, useState } from 'react';
import { FileUp, Filter, FolderInput, Octagon, Search, Sparkle, Upload, UserMinus, UserPlus, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AskStatus } from '../../components/agent.tsx';
import { PersonSheet } from '../../components/PersonSheet.tsx';
import { FitCell, checkFit, failedText } from '../../components/fit.tsx';
import { ExportMenu } from '../../components/ExportMenu.tsx';
import { PersonTrack } from '../../components/track/MiniTrack.tsx';
import { Avatar, Button, ChipPicker, DataTable, Empty, Menu, MenuItem, MenuSep, Popover, SearchInput, Select, Tabs, Tag, Textarea, confirmAsk, toast } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { op, opForm } from '../../lib/api.ts';
import { ago, num, plural } from '../../lib/format.ts';
import { act, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { OUTCOME_LABEL, STAGE_COLUMN, STAGE_LABEL, nextText } from '../../lib/stages.ts';
import type { AddAnswer, BulkAnswer, ColumnKey, FlowColumn, Group, Outreach, OutcomeKey, PeopleList, PersonRow } from '../../lib/types.ts';
import { groupColor } from './tabs/shared.tsx';

const READS = ['people', 'emails', 'replies', 'outreaches'];
const PAGE = 50;
const MAX_WINDOW = 200;

function Result({ answer }: { answer: AddAnswer | null }): React.JSX.Element | null {
  if (answer === null) return null;
  const why = new Map<string, number>();
  for (const s of answer.skipped) why.set(s.reason, (why.get(s.reason) ?? 0) + 1);
  return (
    <div role="status" className="oo-fade oo-wrap text-[12px] leading-4 text-[var(--oo-ink-2)]">
      <span className="font-medium text-[var(--oo-ink)]">{plural(answer.added, 'person', 'people')} added</span>
      {answer.skipped.length > 0 && <span className="text-[var(--oo-muted)]">{`, ${answer.skipped.length} skipped (${[...why].map(([r, n]) => (n > 1 ? `${r}: ${n}` : r)).join('; ')})`}</span>}
    </div>
  );
}

function AddLine({ outreach, onAdded }: { outreach: string; onAdded: (a: AddAnswer) => void }): React.JSX.Element {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async (): Promise<void> => {
    const t = text.trim();
    if (t === '' || busy) return;
    setBusy(true);
    const out = await act([], () => op<AddAnswer>('people.add', { outreach, text: t }), READS);
    setBusy(false);
    if (out !== null) {
      setText('');
      onAdded(out);
    }
  };
  return (
    <div className="relative w-full min-w-0 @3xl:w-auto @3xl:flex-1">
      <UserPlus size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-[9px] text-[var(--oo-muted)]" />
      <Textarea
        value={text}
        minRows={1}
        maxRows={8}
        disabled={busy}
        aria-label="Add people"
        placeholder="Paste emails or a list, press Enter"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void add();
          }
        }}
        className="min-h-8 pl-8"
      />
    </div>
  );
}

function FindPeople({ outreach }: { outreach: Outreach }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState(outreach.audience);
  const [count, setCount] = useState<'5' | '10' | '25'>('10');
  const [busy, setBusy] = useState(false);
  const go = async (): Promise<void> => {
    setBusy(true);
    const out = await act([], () => op('people.find', { outreach: outreach.id, audience: who.trim(), count: Number(count) }), READS);
    setBusy(false);
    if (out !== null) setOpen(false);
  };
  return (
    <>
      <Button ref={ref} icon={Sparkle} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        Find people
      </Button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} align="end" width={360} label="Find people" className="p-3">
        <div className="flex flex-col gap-3">
          <Textarea value={who} minRows={3} autoFocus aria-label="Who should it find?" placeholder="Who should it find?" onChange={(e) => setWho(e.target.value)} />
          <div className="flex items-center justify-between gap-2">
            <ChipPicker label="How many" options={[{ value: '5', label: '5' }, { value: '10', label: '10' }, { value: '25', label: '25' }]} value={count} onChange={setCount} />
            <Button variant="primary" busy={busy} disabled={who.trim() === ''} onClick={() => void go()}>
              Find
            </Button>
          </div>
        </div>
      </Popover>
    </>
  );
}

function ImportCsv({ outreach, onAdded, busyOuter = false }: { outreach: string; onAdded: (a: AddAnswer) => void; busyOuter?: boolean | undefined }): React.JSX.Element {
  const ref = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button icon={Upload} busy={busy || busyOuter} onClick={() => ref.current?.click()}>
        Import CSV
      </Button>
      <input
        ref={ref}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f === undefined) return;
          setBusy(true);
          void act([], () => opForm<AddAnswer>('people.import', { outreach }, { file: f }), READS).then((out) => {
            setBusy(false);
            if (out !== null) onAdded(out);
          });
        }}
      />
    </>
  );
}

/** A person's place on the track: their column, or the one they closed from. */
function Progress({ r, keys }: { r: PersonRow; keys: ColumnKey[] }): React.JSX.Element {
  const col = STAGE_COLUMN[r.stage];
  const closed = col === 'closed';
  const at = (closed ? r.closed_from : col) as ColumnKey;
  const working = Object.values(r.agent).some((a) => a !== undefined && a.pending);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <PersonTrack keys={keys} column={keys.includes(at) ? at : null} closed={closed} bounced={r.stage === 'bounced'} working={working} waiting={r.stage === 'scheduled'} label={STAGE_LABEL[r.stage]} className="shrink-0" />
      <span className={cn('min-w-0 whitespace-nowrap text-[12px]', r.stage === 'bounced' || r.stage === 'opted_out' ? 'text-[var(--oo-bad)]' : closed ? 'text-[var(--oo-muted)]' : 'text-[var(--oo-ink-2)]')}>{STAGE_LABEL[r.stage]}</span>
    </span>
  );
}

/**
 * An outreach with nobody yet: one large dashed area to paste emails into
 * or drop a CSV on (the add line, Import CSV and Find people in one place),
 * never an empty table.
 */
function DropArea({ outreach, onAdded }: { outreach: Outreach; onAdded: (a: AddAnswer) => void }): React.JSX.Element {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const drop = (f: File): void => {
    setBusy(true);
    void act([], () => opForm<AddAnswer>('people.import', { outreach: outreach.id }, { file: f }), READS).then((out) => {
      setBusy(false);
      if (out !== null) onAdded(out);
    });
  };
  return (
    <section
      aria-label="Add people"
      data-oo-drop=""
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        const f = e.dataTransfer.files[0];
        if (f === undefined) return;
        e.preventDefault();
        setOver(false);
        drop(f);
      }}
      className={cn('oo-in flex min-w-0 flex-col items-center gap-4 rounded-[var(--oo-radius)] border-[1.5px] border-dashed px-4 py-10 text-center transition-colors duration-150 sm:px-10', over ? 'border-[var(--oo-ink)] bg-[var(--oo-hover)]' : 'border-[var(--oo-line-2)]')}
    >
      <span aria-hidden className="flex size-12 items-center justify-center rounded-full border border-[var(--oo-line-2)] text-[var(--oo-ink-2)]">
        <FileUp size={20} strokeWidth={1.6} />
      </span>
      <h2 className="text-[15px] font-semibold leading-5">Paste emails or drop a CSV</h2>
      <div className="flex w-full min-w-0 max-w-[560px] flex-col gap-2 text-left">
        <AddLine outreach={outreach.id} onAdded={onAdded} />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <ImportCsv outreach={outreach.id} onAdded={onAdded} busyOuter={busy} />
        <FindPeople outreach={outreach} />
      </div>
      <AskStatus state={outreach.agent?.find_people} onAgain={() => op('agent.retry', { trigger: 'find_people', record: outreach.id })} reads={READS} />
    </section>
  );
}

/** Check fit for everyone in the outreach never screened. */
function CheckAll({ outreach, n }: { outreach: string; n: number }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      icon={Filter}
      busy={busy}
      onClick={() => {
        setBusy(true);
        void act([], () => op<{ asked: number }>('people.check-fit', { outreach }).then((r) => toast.success(`Asked your AI agent to check ${plural(r.asked, 'person', 'people')}.`)), READS).finally(() => setBusy(false));
      }}
    >
      {`Check fit ${num(n)}`}
    </Button>
  );
}

export function People({ outreach, columns, query, all, groups = [], sheet = true }: { outreach: Outreach | null; columns: FlowColumn[]; query: URLSearchParams; all: boolean; groups?: Group[] | undefined; sheet?: boolean | undefined }): React.JSX.Element {
  const col = query.get('col') ?? 'all';
  const group = query.get('group') ?? '';
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const stage = query.get('stage') ?? '';
  const q = query.get('q') ?? '';
  const open = query.get('person') ?? '';
  const [limit, setLimit] = useState(PAGE);
  const [added, setAdded] = useState<AddAnswer | null>(null);
  const filters: Record<string, unknown> = {};
  if (outreach !== null) filters['outreach'] = outreach.id;
  if (col !== 'all') filters['column'] = col;
  if (stage !== '') filters['stage'] = stage;
  if (q !== '') filters['q'] = q;
  if (group !== '') filters['group'] = group;
  // Scroll pagination: the live window grows to 200 rows, then further pages come by cursor.
  const list = useOp<PeopleList>('people.list', { ...filters, limit }, READS, { name: 'people.list', keep: true });
  const filterKey = JSON.stringify(filters);
  const [extra, setExtra] = useState<{ rows: PersonRow[]; cursor: string }>({ rows: [], cursor: '' });
  const fetching = useRef(false);
  useEffect(() => {
    setLimit(PAGE);
    setExtra({ rows: [], cursor: '' });
  }, [filterKey]);
  const first = list.data;
  const rows = [...(first?.people ?? []), ...extra.rows];
  const hasMore = first !== null && (extra.rows.length > 0 ? extra.cursor !== '' : first.next_cursor !== '');
  const more = (): void => {
    if (first === null || fetching.current) return;
    if (extra.rows.length === 0 && limit < MAX_WINDOW) {
      if (first.people.length >= limit) setLimit((n) => Math.min(MAX_WINDOW, n + PAGE));
      return;
    }
    const cursor = extra.rows.length > 0 ? extra.cursor : first.next_cursor;
    if (cursor === '') return;
    fetching.current = true;
    void op<PeopleList>('people.list', { ...filters, limit: 100, cursor }, { quiet: true })
      .then((r) => setExtra((x) => ({ rows: [...x.rows, ...r.people], cursor: r.next_cursor })))
      .catch(() => undefined)
      .finally(() => {
        fetching.current = false;
      });
  };
  // Tab counts come with the list (the outreach and the search, any tab).
  const counts = list.data?.counts ?? {};
  const closed = counts['closed'] ?? 0;
  const scheduled = counts['scheduled'] ?? 0;
  const total = columns.reduce((s, c) => s + (counts[c.key] ?? 0), 0) + scheduled + closed;
  // Scheduled (approved, first email waiting for its slot) sits between Review and Sent, only while anyone is in it.
  const tabs = [
    { value: 'all', label: 'All', count: total },
    ...columns.flatMap((c) => {
      const t = { value: c.key as string, label: c.label, count: counts[c.key] ?? 0 };
      // Added and Qualify are short stops before research: their tabs show only while anyone is there.
      if ((c.key === 'qualify' || c.key === 'added') && t.count === 0 && col !== c.key) return [];
      return c.key === 'sent' && (scheduled > 0 || col === 'scheduled') ? [{ value: 'scheduled', label: 'Scheduled', count: scheduled }, t] : [t];
    }),
    { value: 'closed', label: 'Closed', count: closed },
    ...((counts['not_a_fit'] ?? 0) > 0 || col === 'not_a_fit' ? [{ value: 'not_a_fit', label: 'Not a fit', count: counts['not_a_fit'] ?? 0 }] : []),
  ];
  const pickTab = (v: string): void => {
    setQuery({ col: v === 'all' ? null : v, stage: null });
  };
  const keys = columns.map((c) => c.key);
  const groupOf = (id: string | undefined): Group | undefined => (id === undefined || id === '' ? undefined : groups.find((g) => g.id === id));
  const groupCol: Column<PersonRow>[] =
    outreach !== null && groups.length > 0
      ? [
          {
            key: 'group',
            label: 'Group',
            width: 'minmax(124px,1fr)',
            phone: 'hide',
            sort: (r) => groupOf(r.group)?.name ?? '~',
            render: (r) => {
              const g = groupOf(r.group);
              return g === undefined ? (
                <span className="text-[var(--oo-muted)]">Ungrouped</span>
              ) : (
                <span className="flex min-w-0 items-center gap-1.5" title={g.name}>
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: groupColor(g.color) }} />
                  <span className="truncate">{g.name}</span>
                </span>
              );
            },
          },
        ]
      : [];
  const fitCol: Column<PersonRow>[] = [
    {
      key: 'fit',
      label: 'Fit',
      width: '104px',
      sort: (r) => (r.qualify === null || r.qualify === undefined ? 1000 : r.qualify.verdict === 'drop' ? 500 - (r.qualify.score ?? 0) : 100 - (r.qualify.score ?? 0)),
      render: (r) => <FitCell r={r} />,
    },
  ];
  const bulk = (action: 'stop' | 'research' | 'remove', ids: string[], clear: () => void): void => {
    const run = (): void => {
      void act([], () => op<BulkAnswer>('people.bulk', { people: JSON.stringify(ids), action }), READS).then((r) => {
        if (r === null) return;
        clear();
        const verb = action === 'stop' ? 'Stopped' : action === 'research' ? 'Sent to research' : 'Removed';
        // Each skip comes with its reason in plain words; the first one is shown.
        if (r.skipped.length > 0) toast.info(`${verb} ${num(r.done)}; ${plural(r.skipped.length, 'person was', 'people were')} skipped: ${r.skipped[0]?.reason ?? ''}`);
        else toast.success(`${verb} ${plural(r.done, 'person', 'people')}.`);
      });
    };
    if (action === 'remove') void confirmAsk(`Remove ${plural(ids.length, 'person', 'people')}?`, 'Remove', 'danger').then((ok) => ok && run());
    else run();
  };
  const cols: Column<PersonRow>[] = [
    {
      key: 'name',
      label: 'Name',
      width: groups.length > 0 ? 'minmax(148px,1.4fr)' : 'minmax(170px,1.4fr)',
      phone: 'title',
      sort: (r) => r.name,
      render: (r) => (
        <span className="flex min-w-0 items-center gap-2">
          <Avatar name={r.name || r.email} size={22} />
          <span className="min-w-0 truncate font-medium">{r.name || r.email}</span>
        </span>
      ),
    },
    { key: 'company', label: 'Company', width: groups.length > 0 ? 'minmax(96px,1fr)' : 'minmax(110px,1fr)', sort: (r) => r.company, render: (r) => r.company },
    ...groupCol,
    ...fitCol,
    { key: 'role', label: 'Role', width: groups.length > 0 ? 'minmax(64px,0.8fr)' : 'minmax(80px,0.8fr)', phone: 'hide', render: (r) => r.role },
    { key: 'email', label: 'Email', width: groups.length > 0 ? 'minmax(100px,1fr)' : 'minmax(140px,1fr)', phone: 'hide', render: (r) => <span className="text-[var(--oo-ink-2)]">{r.email}</span> },
    ...(all ? [{ key: 'outreach', label: 'Outreach', width: 'minmax(120px,1fr)', phone: 'hide' as const, render: (r: PersonRow) => <span className="text-[var(--oo-ink-2)]">{r.outreach_name}</span> }] : []),
    { key: 'stage', label: 'Progress', width: '216px', phone: 'end', render: (r) => <Progress r={r} keys={keys} /> },
    {
      key: 'next',
      label: 'Next',
      width: groups.length > 0 ? 'minmax(148px,1.5fr)' : 'minmax(170px,1.5fr)',
      sort: (r) => r.next?.at || 'z',
      // Not a fit: the checks that failed (or the reason given when you dropped them).
      render: (r) =>
        r.next !== null ? (
          <span>{nextText(r.next)}</span>
        ) : r.stage === 'not_a_fit' && r.qualify !== null && r.qualify !== undefined && failedText(r.qualify) !== '' ? (
          <span className="text-[var(--oo-bad)]">{failedText(r.qualify)}</span>
        ) : (
          <span className="text-[var(--oo-muted)]">{r.closed_reason}</span>
        ),
    },
    { key: 'last', label: 'Last activity', width: groups.length > 0 ? '96px' : '104px', mono: true, sort: (r) => r.last_at, render: (r) => <span className="text-[var(--oo-ink-2)]">{ago(r.last_at)}</span> },
  ];
  const isEmpty = total === 0;
  // Nobody in this outreach yet (not a search that found nobody): the drop area instead of tabs and an empty table.
  if (outreach !== null && outreach.status !== 'archived' && list.data !== null && isEmpty && q === '')
    return (
      <>
        <DropArea outreach={outreach} onAdded={setAdded} />
        <Result answer={added} />
      </>
    );
  if (outreach === null && list.data !== null && isEmpty && q === '')
    return (
      <section aria-label="People" className="oo-panel oo-in">
        <Empty icon={Users} title="People you add to an outreach show here" />
      </section>
    );
  return (
    <section aria-label="People" className="oo-panel oo-in flex min-w-0 flex-col">
      <div className="px-4 pt-1">
        <Tabs label="People by step" value={col} onChange={pickTab} tabs={tabs} />
      </div>
      <div className="flex flex-col gap-2 border-b border-[var(--oo-line)] px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          {outreach !== null && outreach.status !== 'archived' && (
            <>
              <AddLine outreach={outreach.id} onAdded={setAdded} />
              <ImportCsv outreach={outreach.id} onAdded={setAdded} />
              <ExportMenu outreach={outreach.id} stage={col !== 'all' ? col : undefined} />
              <FindPeople outreach={outreach} />
              {(counts['not_checked'] ?? 0) > 0 && <CheckAll outreach={outreach.id} n={counts['not_checked'] ?? 0} />}
            </>
          )}
          {outreach === null && <ExportMenu stage={col !== 'all' ? col : undefined} />}
          {outreach !== null && groups.length > 0 && (
            <Select value={group} aria-label="Group" onChange={(e) => setQuery({ group: e.target.value === '' ? null : e.target.value })} className="w-full @3xl:w-44">
              <option value="">All groups</option>
              {groups
                .filter((g) => g.status !== 'suggested')
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              <option value="ungrouped">Ungrouped</option>
            </Select>
          )}
          <SearchInput value={q} onChange={(v) => setQuery({ q: v === '' ? null : v })} placeholder="Search" label="Search people" className={cn(outreach !== null ? 'w-full @3xl:w-56' : 'w-full @3xl:w-72')} />
        </div>
        {outreach !== null && <AskStatus state={outreach.agent?.find_people} onAgain={() => op('agent.retry', { trigger: 'find_people', record: outreach.id })} reads={READS} />}
        <Result answer={added} />
        {stage !== '' && (
          <span className="flex items-center gap-2 text-[12px] text-[var(--oo-muted)]">
            <Tag>{OUTCOME_LABEL[stage as OutcomeKey] ?? stage}</Tag>
            <button type="button" onClick={() => setQuery({ stage: null })} className="oo-focus oo-link rounded-[3px] text-[12px] text-[var(--oo-ink-2)] hover:text-[var(--oo-ink)]">
              Show all closed
            </button>
          </span>
        )}
      </div>
      <DataTable<PersonRow>
        label="People"
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        onRowClick={(r) => setQuery({ person: r.id })}
        selectable={outreach !== null}
        selected={picked}
        onSelect={setPicked}
        selectionBar={(ids, clear) => (
          <span className="flex flex-wrap items-center gap-2">
            {groups.length > 0 && (
              <Menu label="Move to group" trigger="button" icon={FolderInput}>
                {(close) => (
                  <>
                    {groups
                      .filter((g) => g.status !== 'suggested')
                      .map((g) => (
                        <MenuItem key={g.id} onClick={() => (close(), void act([], () => op('people.set-group', { people: JSON.stringify(ids), group: g.id }), READS).then(() => clear()))}>
                          {g.name}
                        </MenuItem>
                      ))}
                    <MenuSep />
                    <MenuItem onClick={() => (close(), void act([], () => op('people.set-group', { people: JSON.stringify(ids), group: 'ungrouped' }), READS).then(() => clear()))}>Ungrouped</MenuItem>
                  </>
                )}
              </Menu>
            )}
            {rows.some((r) => ids.includes(r.id) && (r.qualify === null || r.qualify === undefined) && r.stage !== 'qualifying') && (
              <Button size="sm" icon={Filter} onClick={() => void checkFit(rows.filter((r) => ids.includes(r.id) && (r.qualify === null || r.qualify === undefined) && r.stage !== 'qualifying').map((r) => r.id)).then(() => clear())}>
                Check fit
              </Button>
            )}
            <Button size="sm" icon={Search} onClick={() => bulk('research', ids, clear)}>
              Research
            </Button>
            <Button size="sm" icon={Octagon} onClick={() => bulk('stop', ids, clear)}>
              Stop
            </Button>
            <Button size="sm" variant="danger" icon={UserMinus} onClick={() => bulk('remove', ids, clear)}>
              Remove
            </Button>
          </span>
        )}
        stickyTop={56}
        hasMore={hasMore}
        loadingMore={fetching.current || (first !== null && first.people.length < limit && first.next_cursor !== '')}
        onMore={more}
        empty={
          list.data === null ? (
            <div className="h-24" />
          ) : isEmpty ? (
            <Empty icon={Users} title={outreach !== null ? 'Add the people above' : 'No people yet'} />
          ) : (
            <Empty icon={Search} title="Nobody here" />
          )
        }
      />
      {rows.length > 0 && <div className="sr-only" aria-live="polite">{`${num(rows.length)} shown`}</div>}
      {sheet && open !== '' && <PersonSheet person={open} onClose={() => setQuery({ person: null })} />}
    </section>
  );
}
