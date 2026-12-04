/**
 * Target groups (OUTREACH_PAGE.md tab 3): the outreach's audience as several
 * groups, a card each: its criteria as chips, its angle and target, its
 * figures (people, contacted, replied, interested, a reply rate bar), and
 * Find people for this group (your AI agent, live state with Ask again),
 * Edit, Pause or Resume, Duplicate, Delete (only when empty). Your AI
 * agent's proposed groups are dashed with Accept and Dismiss. People
 * without a group sit in Ungrouped.
 */
import { useState } from 'react';
import { Ban, Copy, Pause, Pencil, Play, Plus, Sparkle, Trash2, Users, X } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { AskAgent } from '../../../components/agent.tsx';
import { Button, ChipPicker, Field, IconButton, Input, Menu, MenuItem, MenuSep, Skeleton, Textarea, confirmAsk } from '../../../components/ui.tsx';
import { op } from '../../../lib/api.ts';
import { num, pct } from '../../../lib/format.ts';
import { act, reshape, useOp } from '../../../lib/live.ts';
import type { Group, GroupCriteria, GroupFigures, GroupsList, Outreach, Seniority, Signal } from '../../../lib/types.ts';
import { Exclusions } from './Exclusions.tsx';
import { ListInput, PAGE_READS, SENIORITY, SIGNALS, groupColor } from './shared.tsx';

const VIEW = 'groups.list';

const LISTS = ['roles', 'departments', 'industries', 'locations', 'languages', 'include_keywords', 'exclude_keywords', 'exclude_companies'] as const;
type ListKey = (typeof LISTS)[number];

/** The editor's form: every list present, the size as text, the lawful basis as rows. */
interface Form {
  name: string;
  angle: string;
  target: number;
  lists: Record<ListKey, string[]>;
  seniority: Seniority[];
  signals: Signal[];
  size_min: string;
  size_max: string;
  lawful: { market: string; note: string }[];
}

function formOf(g: Pick<Group, 'name' | 'criteria' | 'angle' | 'target'>): Form {
  const c = g.criteria;
  const lists = {} as Record<ListKey, string[]>;
  for (const k of LISTS) lists[k] = c[k] ?? [];
  return { name: g.name, angle: g.angle, target: g.target, lists, seniority: c.seniority ?? [], signals: c.signals ?? [], size_min: c.company_size?.min !== undefined ? String(c.company_size.min) : '', size_max: c.company_size?.max !== undefined ? String(c.company_size.max) : '', lawful: c.lawful_basis ?? [] };
}

/** The criteria to save: empty keys left out (the server drops them too). */
function criteriaOf(f: Form): GroupCriteria {
  const c: GroupCriteria = {};
  for (const k of LISTS) if (f.lists[k].length > 0) c[k] = f.lists[k];
  if (f.seniority.length > 0) c.seniority = f.seniority;
  if (f.signals.length > 0) c.signals = f.signals;
  const min = f.size_min === '' ? undefined : Number(f.size_min);
  const max = f.size_max === '' ? undefined : Number(f.size_max);
  if (min !== undefined || max !== undefined) c.company_size = { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
  const lawful = f.lawful.map((x) => ({ market: x.market.trim(), note: x.note.trim() })).filter((x) => x.market !== '');
  if (lawful.length > 0) c.lawful_basis = lawful;
  return c;
}

/** The criteria as chips: each non-empty field, its label and values. */
function CriteriaChips({ c }: { c: GroupCriteria }): React.JSX.Element | null {
  const label = (v: string, list: { value: string; label: string }[]): string => list.find((x) => x.value === v)?.label ?? v;
  const size = c.company_size;
  const parts: [string, string[], 'in' | 'out'][] = [
    ['Roles', c.roles ?? [], 'in'],
    ['Seniority', (c.seniority ?? []).map((x) => label(x, SENIORITY)), 'in'],
    ['Departments', c.departments ?? [], 'in'],
    ['Industries', c.industries ?? [], 'in'],
    ['Size', size !== undefined ? [`${num(size.min ?? 1)} to ${size.max !== undefined ? num(size.max) : 'any'}`] : [], 'in'],
    ['Locations', c.locations ?? [], 'in'],
    ['Languages', c.languages ?? [], 'in'],
    ['Keywords', c.include_keywords ?? [], 'in'],
    ['Signals', (c.signals ?? []).map((x) => label(x, SIGNALS)), 'in'],
    ['Lawful basis', (c.lawful_basis ?? []).map((x) => x.market), 'in'],
    ['Not', c.exclude_keywords ?? [], 'out'],
    ['Exclude', c.exclude_companies ?? [], 'out'],
  ];
  const shown = parts.filter((p) => p[1].length > 0);
  if (shown.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {shown.flatMap(([k, vs, mode]) =>
        vs.map((v) => (
          <span key={k + v} title={k === 'Lawful basis' ? c.lawful_basis?.find((x) => x.market === v)?.note : undefined} className="inline-flex h-[22px] min-w-0 max-w-full items-center gap-1 rounded-[4px] border border-[var(--oo-line)] px-1.5 text-[12px] text-[var(--oo-ink)]">
            {mode === 'out' && <Ban size={11} aria-label="Excluded" className="shrink-0 text-[var(--oo-muted)]" />}
            <span className="shrink-0 text-[var(--oo-muted)]">{k}</span>
            <span className="truncate">{v}</span>
          </span>
        )),
      )}
    </div>
  );
}

/** The lawful basis per market: a market and its note a row, Add a market. */
function LawfulRows({ rows, onChange }: { rows: { market: string; note: string }[]; onChange: (v: { market: string; note: string }[]) => void }): React.JSX.Element {
  const set = (i: number, patch: Partial<{ market: string; note: string }>): void => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {rows.map((r, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1.5">
          <Input value={r.market} aria-label="Market" placeholder="UK" onChange={(e) => set(i, { market: e.target.value })} className="w-24 shrink-0" />
          <Input value={r.note} aria-label={`Lawful basis in ${r.market || 'this market'}`} placeholder="Legitimate interest" onChange={(e) => set(i, { note: e.target.value })} className="min-w-0 flex-1" />
          <IconButton icon={X} label="Remove this market" size={28} onClick={() => onChange(rows.filter((_, k) => k !== i))} />
        </span>
      ))}
      <Button size="sm" variant="ghost" icon={Plus} onClick={() => onChange([...rows, { market: '', note: '' }])} className="self-start">
        Add a market
      </Button>
    </div>
  );
}

function Figures({ f, target }: { f: GroupFigures; target: number }): React.JSX.Element {
  const cells: [string, number][] = [
    ['People', f.people],
    ['Contacted', f.contacted],
    ['Replied', f.replied],
    ['Interested', f.interested],
  ];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="grid grid-cols-4 gap-2">
        {cells.map(([k, v]) => (
          <span key={k} className="min-w-0">
            <span className="block truncate text-[12px] leading-4 text-[var(--oo-muted)]">{k}</span>
            <span className="oo-mono oo-num block text-[15px] leading-5">
              {num(v)}
              {k === 'People' && target > 0 && <span className="text-[12px] text-[var(--oo-muted)]">{` / ${num(target)}`}</span>}
            </span>
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2" title={`Reply rate ${pct(f.reply_rate)}`}>
        <span className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--oo-sunk)]">
          <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--oo-ink)] transition-[width] duration-500" style={{ width: `${Math.min(100, f.reply_rate)}%` }} />
        </span>
        <span className="oo-mono oo-num w-12 shrink-0 text-right text-[12px] text-[var(--oo-ink-2)]">{f.contacted > 0 ? pct(f.reply_rate) : ''}</span>
      </div>
    </div>
  );
}

/** The criteria, angle and target, edited in place. */
function Editor({ g, onDone, onSave }: { g: Pick<Group, 'name' | 'criteria' | 'angle' | 'target'>; onDone: () => void; onSave: (v: Pick<Group, 'name' | 'criteria' | 'angle' | 'target'>) => Promise<unknown> }): React.JSX.Element {
  const [f, setF] = useState<Form>(() => formOf(g));
  const [busy, setBusy] = useState(false);
  const list = (key: ListKey, label: string, placeholder: string): React.JSX.Element => (
    <Field label={label}>
      <ListInput value={f.lists[key]} onChange={(x) => setF({ ...f, lists: { ...f.lists, [key]: x } })} label={label} placeholder={placeholder} />
    </Field>
  );
  const digits = (v: string): string => v.replace(/\D/g, '').slice(0, 8);
  return (
    <div data-oo-group-editor="" className="flex min-w-0 flex-col gap-3">
      <Field label="Name">
        <Input value={f.name} aria-label="Group name" onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <div className="grid min-w-0 grid-cols-1 gap-3 @2xl:grid-cols-2">
        {list('roles', 'Roles', 'Head of Operations')}
        <Field label="Seniority">
          <ChipPicker multiple label="Seniority" options={SENIORITY} value={f.seniority} onChange={(x) => setF({ ...f, seniority: x })} />
        </Field>
        {list('departments', 'Departments', 'Operations')}
        {list('industries', 'Industries', 'Logistics')}
        <Field label="Company size">
          <span className="flex items-center gap-2">
            <Input value={f.size_min} inputMode="numeric" aria-label="Fewest employees" placeholder="1" onChange={(e) => setF({ ...f, size_min: digits(e.target.value) })} className="oo-mono w-24" />
            <span className="text-[12px] text-[var(--oo-muted)]">to</span>
            <Input value={f.size_max} inputMode="numeric" aria-label="Most employees" placeholder="any" onChange={(e) => setF({ ...f, size_max: digits(e.target.value) })} className="oo-mono w-24" />
          </span>
        </Field>
        {list('locations', 'Locations', 'Japan, Osaka')}
        {list('languages', 'Languages', 'Japanese')}
        <Field label="Signals">
          <ChipPicker multiple label="Signals" options={SIGNALS} value={f.signals} onChange={(x) => setF({ ...f, signals: x })} />
        </Field>
        {list('include_keywords', 'Keywords', 'fleet')}
        {list('exclude_keywords', 'Not these keywords', 'agency')}
        {list('exclude_companies', 'Exclude companies', 'example.com')}
        <Field label="Lawful basis">
          <LawfulRows rows={f.lawful} onChange={(x) => setF({ ...f, lawful: x })} />
        </Field>
      </div>
      <Field label="Angle">
        <Textarea value={f.angle} minRows={2} aria-label="Angle" placeholder="Fewer empty miles on long routes" onChange={(e) => setF({ ...f, angle: e.target.value })} />
      </Field>
      <Field label="Target">
        <Input value={f.target > 0 ? String(f.target) : ''} inputMode="numeric" aria-label="Target people" placeholder="40" onChange={(e) => setF({ ...f, target: Number(digits(e.target.value)) || 0 })} className="oo-mono w-24" />
      </Field>
      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          busy={busy}
          disabled={f.name.trim() === ''}
          onClick={() => {
            setBusy(true);
            void onSave({ name: f.name.trim(), criteria: criteriaOf(f), angle: f.angle.trim(), target: f.target }).then((r) => {
              setBusy(false);
              if (r !== null) onDone();
            });
          }}
        >
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function GroupCard({ g, o, findState }: { g: Group; o: Outreach; findState: Group['agent'][string] }): React.JSX.Element {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const suggested = g.status === 'suggested';
  const run = (name: 'groups.pause' | 'groups.resume' | 'groups.duplicate' | 'groups.delete' | 'groups.accept' | 'groups.dismiss', edit?: (x: GroupsList) => GroupsList): Promise<unknown> =>
    act(edit !== undefined ? [reshape(VIEW, (d) => edit(d as GroupsList))] : [], () => op(name, { group: g.id }), PAGE_READS);
  const find = (): Promise<unknown> => op('people.find', { outreach: o.id, group: g.id, count: g.target > 0 ? Math.min(25, Math.max(1, g.target - g.figures.people)) : 10 });
  const swap = (status: Group['status']) => (x: GroupsList) => ({ ...x, groups: x.groups.map((y) => (y.id === g.id ? { ...y, status } : y)) });
  return (
    <article data-oo-group={g.status} className={cn('oo-in flex min-w-0 flex-col gap-3 rounded-[var(--oo-radius)] border p-4', suggested ? 'border-dashed border-[var(--oo-line-2)] bg-transparent' : 'border-[var(--oo-line)] bg-[var(--oo-raised)]', g.status === 'paused' && 'opacity-80')}>
      <header className="flex min-w-0 items-center gap-2">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: groupColor(g.color) }} />
        <h3 className="oo-wrap min-w-0 flex-1 text-[14px] font-semibold leading-5">{g.name}</h3>
        {g.status === 'paused' && <span className="text-[12px] text-[var(--oo-warn)]">Paused</span>}
        {suggested && (
          <span className="inline-flex items-center gap-1 text-[12px] text-[var(--oo-ink-2)]">
            <Sparkle size={12} aria-hidden />
            Suggested
          </span>
        )}
        {!suggested && (
          <Menu label={`More for ${g.name}`}>
            {(close) => (
              <>
                <MenuItem icon={Pencil} onClick={() => (close(), setEditing(true))}>
                  Edit
                </MenuItem>
                {g.status === 'paused' ? (
                  <MenuItem icon={Play} onClick={() => (close(), void run('groups.resume', swap('active')))}>
                    Resume
                  </MenuItem>
                ) : (
                  <MenuItem icon={Pause} onClick={() => (close(), void run('groups.pause', swap('paused')))}>
                    Pause
                  </MenuItem>
                )}
                <MenuItem icon={Copy} onClick={() => (close(), void run('groups.duplicate'))}>
                  Duplicate
                </MenuItem>
                <MenuSep />
                <MenuItem
                  icon={Trash2}
                  danger
                  disabled={g.figures.people > 0}
                  onClick={() => {
                    close();
                    void confirmAsk(`Delete ${g.name}?`, 'Delete', 'danger').then((ok) => ok && run('groups.delete', (x) => ({ ...x, groups: x.groups.filter((y) => y.id !== g.id) })));
                  }}
                >
                  Delete
                </MenuItem>
              </>
            )}
          </Menu>
        )}
      </header>
      {editing ? (
        <Editor g={g} onDone={() => setEditing(false)} onSave={(v) => act([reshape(VIEW, (d) => ({ ...(d as GroupsList), groups: (d as GroupsList).groups.map((y) => (y.id === g.id ? { ...y, ...v } : y)) }))], () => op('groups.update', { group: g.id, name: v.name, criteria: JSON.stringify(v.criteria), angle: v.angle, target: v.target }), PAGE_READS)} />
      ) : (
        <>
          <CriteriaChips c={g.criteria} />
          {g.angle !== '' && <p className="oo-wrap text-[13px] leading-[18px] text-[var(--oo-ink-2)]">{g.angle}</p>}
          {!suggested && <Figures f={g.figures} target={g.target} />}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {suggested ? (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  busy={busy}
                  onClick={() => {
                    setBusy(true);
                    void run('groups.accept', swap('active')).finally(() => setBusy(false));
                  }}
                >
                  Accept
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void run('groups.dismiss', (x) => ({ ...x, groups: x.groups.filter((y) => y.id !== g.id) }))}>
                  Dismiss
                </Button>
              </>
            ) : (
              g.status === 'active' &&
              o.status !== 'archived' && (
                <AskAgent label="Find people" state={findState} onAsk={find} reads={PAGE_READS} />
              )
            )}
          </div>
        </>
      )}
    </article>
  );
}

export function GroupsTab({ o }: { o: Outreach }): React.JSX.Element {
  const live = useOp<GroupsList>('groups.list', { outreach: o.id }, ['groups', 'people'], { name: VIEW, keep: true });
  const [adding, setAdding] = useState(false);
  const d = live.data;
  if (d === null)
    return (
      <div className="grid grid-cols-1 gap-[var(--oo-gap)] @3xl:grid-cols-2">
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  const active = d.groups.filter((g) => g.status !== 'suggested');
  const suggested = d.groups.filter((g) => g.status === 'suggested');
  const findState = (g: Group): Group['agent'][string] => g.agent['find_people'];
  return (
    <div className="flex min-w-0 flex-col gap-[var(--oo-gap)]">
      <Exclusions o={o} />
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-[13px] font-semibold">{`${num(active.length)} ${active.length === 1 ? 'group' : 'groups'}`}</h2>
        <Button size="sm" variant="primary" icon={Plus} onClick={() => setAdding(true)} disabled={adding}>
          New group
        </Button>
      </div>
      <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--oo-gap)] @3xl:grid-cols-2 @6xl:grid-cols-3">
        {adding && (
          <article className="oo-in rounded-[var(--oo-radius)] border border-[var(--oo-ink-2)] bg-[var(--oo-raised)] p-4">
            <Editor
              g={{ name: '', criteria: {}, angle: '', target: 0 }}
              onDone={() => setAdding(false)}
              onSave={(v) => act([], () => op('groups.create', { outreach: o.id, name: v.name, criteria: JSON.stringify(v.criteria), angle: v.angle, target: v.target }), PAGE_READS)}
            />
          </article>
        )}
        {active.map((g) => (
          <GroupCard key={g.id} g={g} o={o} findState={findState(g)} />
        ))}
        {suggested.map((g) => (
          <GroupCard key={g.id} g={g} o={o} findState={undefined} />
        ))}
        {d.ungrouped.people > 0 && (
          <article data-oo-group="ungrouped" className="oo-in flex min-w-0 flex-col gap-3 rounded-[var(--oo-radius)] border border-[var(--oo-line)] bg-[var(--oo-panel)] p-4">
            <header className="flex items-center gap-2">
              <Users size={14} aria-hidden className="text-[var(--oo-muted)]" />
              <h3 className="text-[14px] font-semibold leading-5">Ungrouped</h3>
            </header>
            <Figures f={d.ungrouped} target={0} />
          </article>
        )}
      </div>
    </div>
  );
}
