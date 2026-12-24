/**
 * Subscribers: everyone on the list, filtered by status, tag, saved segment
 * and search (all in the address, so links work), with bulk tag / untag /
 * unsubscribe / delete / export, Add, Import, and a profile drawer per
 * person. Phones get stacked cards instead of the table.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, ChevronDown, Download, Filter, MoreHorizontal, Pencil, Plus, Search, Tag, Tags, Trash2, Upload, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { cn, toast } from '../../kit/index.ts';
import { MenuButton } from '../components/Sidebar.tsx';
import { AddDialog } from '../components/subscribers/AddDialog.tsx';
import { ImportDialog } from '../components/subscribers/ImportDialog.tsx';
import { ProfileSheet } from '../components/subscribers/Profile.tsx';
import { SegmentDialog } from '../components/subscribers/SegmentDialog.tsx';
import { Avatar, downloadText, lastActivity, StatusChip, TagField, useNarrow } from '../components/subscribers/shared.tsx';
import { TagManager } from '../components/subscribers/TagManager.tsx';
import { Button, Checkbox, Chip, Empty, IconButton, MenuItem, MenuLabel, MenuSep, PageHeader, Popover, Select, Tabs, useConfirm } from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import { useApp } from '../lib/context.tsx';
import type { SubscriberFilter } from '../lib/api.ts';
import { count, day, num, SOURCE_WORD, STATUS_WORD } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { setQuery, useRoute } from '../lib/router.ts';
import type { Segment, SubscriberList, SubscriberRow } from '../lib/types.ts';

const PAGE = 100;

const SORTS: { value: string; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'name', label: 'Name' },
  { value: 'email', label: 'Email' },
  { value: 'active', label: 'Most active' },
];

/** The list with up to `want` rows (the server answers at most 1,000 a call). */
async function fetchRows(f: SubscriberFilter, want: number): Promise<SubscriberList> {
  const first = await api.subscribers({ ...f, limit: Math.min(want, 1000), offset: 0 });
  const rows = [...first.subscribers];
  while (rows.length < want && rows.length < first.total) {
    const more = await api.subscribers({ ...f, limit: Math.min(1000, want - rows.length), offset: rows.length });
    if (more.subscribers.length === 0) break;
    rows.push(...more.subscribers);
  }
  return { ...first, subscribers: rows };
}

function opt(v: string): string | undefined {
  return v === '' ? undefined : v;
}

export function SubscribersPage(): React.JSX.Element {
  const { query } = useRoute();
  const status = query.get('status') ?? '';
  const tag = query.get('tag') ?? '';
  const segment = query.get('segment') ?? '';
  const q = query.get('q') ?? '';
  const sort = query.get('sort') ?? 'newest';
  const person = query.get('person') ?? '';
  const adding = query.get('add') === '1';
  const importing = query.get('import') === '1';
  const narrow = useNarrow();

  const current = useCallback((): Record<string, string | undefined> => Object.fromEntries(new URLSearchParams(window.location.hash.split('?')[1] ?? '').entries()), []);
  const set = useCallback((patch: Record<string, string | undefined>) => setQuery('subscribers', { ...current(), ...patch }), [current]);

  const [want, setWant] = useState(PAGE);
  const filter: SubscriberFilter = useMemo(() => ({ status: opt(status), tag: opt(tag), segment: opt(segment), search: opt(q), sort }), [status, tag, segment, q, sort]);
  const filterKey = JSON.stringify(filter);
  useEffect(() => setWant(PAGE), [filterKey]);
  const list = useLive(() => fetchRows(filter, want), [filterKey, want], { minGap: 1500 });
  const segs = useLive(() => api.segments(), [], { minGap: 2000 });
  const data = list.data;
  const tagList = data?.tags ?? [];
  const fieldNames = data?.fields ?? [];
  const segmentRec = segs.data?.segments.find((s) => s.id === segment) ?? null;

  /* selection */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  useEffect(() => {
    setSelected(new Set());
    setAllMatching(false);
  }, [filterKey]);
  const rows = data?.subscribers ?? [];
  const visibleIds = rows.map((r) => r.id);
  const nSelected = allMatching ? (data?.total ?? 0) : selected.size;
  const allVisible = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const someVisible = visibleIds.some((id) => selected.has(id));
  const toggle = (id: string): void => {
    setAllMatching(false);
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const clearSelection = (): void => {
    setSelected(new Set());
    setAllMatching(false);
  };
  const who = (): Record<string, unknown> => (allMatching ? { status: status || 'all', tag: opt(tag), segment: opt(segment), search: opt(q) } : { ids: [...selected] });

  /* dialogs */
  const [segDialog, setSegDialog] = useState<{ seg: Segment | null } | null>(null);
  const [managing, setManaging] = useState(false);
  const [confirmEl, confirm] = useConfirm();

  const exportNow = (params: SubscriberFilter & { ids?: string }): void => {
    api
      .exportCsv(params)
      .then((r) => {
        downloadText(r.file_name, r.csv);
        toast.success(`Exported ${count(r.count, 'person', 'people')}`);
      })
      .catch(() => undefined);
  };

  const bulkTag = (action: 'tag' | 'untag', tags: string[]): void => {
    api
      .bulk({ action, tags, ...(who() as SubscriberFilter & { ids?: string[] }) })
      .then((r) => {
        toast.success(action === 'tag' ? `Tagged ${count(r.changed, 'person', 'people')}` : `Removed the tag from ${count(r.changed, 'person', 'people')}`);
        clearSelection();
        list.reload();
      })
      .catch(() => undefined);
  };

  const bulkUnsubscribe = async (): Promise<void> => {
    const ok = await confirm('They get no more issues. Their history stays.', `Unsubscribe ${count(nSelected, 'person', 'people')}?`, 'Unsubscribe');
    if (!ok) return;
    api
      .bulk({ action: 'unsubscribe', ...(who() as SubscriberFilter & { ids?: string[] }) })
      .then((r) => {
        toast.success(`Unsubscribed ${count(r.changed, 'person', 'people')}`);
        clearSelection();
        list.reload();
      })
      .catch(() => undefined);
  };

  const bulkDelete = async (): Promise<void> => {
    const ok = await confirm('They are removed for good with their history: opens, clicks and the emails they were sent. To stop emailing them, unsubscribe them instead.', `Delete ${count(nSelected, 'person', 'people')}?`);
    if (!ok) return;
    api
      .deleteSubscribers(who() as SubscriberFilter & { ids?: string[] })
      .then((r) => {
        toast.success(`Deleted ${count(r.deleted, 'person', 'people')}`);
        clearSelection();
        list.reload();
      })
      .catch(() => undefined);
  };

  const rowUnsubscribe = (r: SubscriberRow): void => {
    api
      .updateSubscriber(r.id, { status: 'unsubscribed' })
      .then(() => {
        toast.success(`Unsubscribed ${r.email}`);
        list.reload();
      })
      .catch(() => undefined);
  };

  const rowDelete = async (r: SubscriberRow): Promise<void> => {
    const ok = await confirm(`${r.email} and their history (opens, clicks, the emails they were sent) are removed for good. To stop emailing them, unsubscribe them instead.`, `Delete ${r.name || r.email}?`);
    if (!ok) return;
    api
      .deleteSubscribers({ ids: [r.id] })
      .then(() => {
        toast.success(`Deleted ${r.email}`);
        list.reload();
      })
      .catch(() => undefined);
  };

  /* row menu */
  const menuAnchor = useRef<HTMLElement | null>(null);
  const [menuFor, setMenuFor] = useState<SubscriberRow | null>(null);
  const openMenu = (r: SubscriberRow, el: HTMLElement): void => {
    menuAnchor.current = el;
    setMenuFor(r);
  };

  const filtered = status !== '' || tag !== '' || segment !== '' || q !== '';
  const counts = data?.counts ?? {};
  const statusTabs = [
    { value: '', label: 'All', n: counts['all'] ?? 0 },
    { value: 'subscribed', label: 'Subscribed', n: counts['subscribed'] ?? 0 },
    ...(['pending', 'unsubscribed', 'bounced', 'complained'] as const).filter((s) => (counts[s] ?? 0) > 0 || status === s).map((s) => ({ value: s as string, label: STATUS_WORD[s] ?? s, n: counts[s] ?? 0 })),
  ];

  const loadingFirst = data === null;
  const empty = data !== null && (counts['all'] ?? 0) === 0;

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        back={<MenuButton />}
        title={
          <span className="flex items-baseline gap-2">
            Subscribers
            {data !== null && (counts['all'] ?? 0) > 0 && <span className="nl-num text-[15px] font-normal text-[var(--nl-muted)] max-sm:hidden">{num(counts['subscribed'] ?? 0)} subscribed</span>}
          </span>
        }
        actions={
          <>
            <Button icon={Upload} aria-label="Import" onClick={() => set({ import: '1' })}>
              <span className="max-sm:hidden">Import</span>
            </Button>
            <Button icon={Download} aria-label="Export" disabled={empty || data?.total === 0} onClick={() => exportNow({ ...(filtered ? { ...filter, status: status || 'all' } : {}) })}>
              <span className="max-sm:hidden">Export</span>
            </Button>
            <Button variant="primary" icon={UserPlus} aria-label="Add subscriber" onClick={() => set({ add: '1' })}>
              <span className="max-sm:hidden">Add subscriber</span>
              <span className="sm:hidden">Add</span>
            </Button>
          </>
        }
      >
        {!empty && (
          <Tabs
            value={status}
            onChange={(v) => set({ status: opt(v) })}
            className="nl-tabs-scroll"
            options={statusTabs.map((t) => ({
              value: t.value,
              label: (
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  {t.label}
                  {data !== null && <span className="nl-num text-[12px] font-normal text-[var(--nl-muted)]">{num(t.n)}</span>}
                </span>
              ),
            }))}
          />
        )}
      </PageHeader>

      <div className="flex flex-1 flex-col gap-3 px-6 pb-8 max-md:px-4">
        {!empty && (
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={(v) => set({ q: opt(v) })} />
            <TagFilter value={tag} tags={tagList} onChange={(v) => set({ tag: opt(v) })} onManage={() => setManaging(true)} />
            <SegmentFilter
              value={segment}
              segments={segs.data?.segments ?? null}
              onChange={(v) => set({ segment: opt(v) })}
              onNew={() => setSegDialog({ seg: null })}
              onEdit={(s) => setSegDialog({ seg: s })}
            />
            {segmentRec !== null && (
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setSegDialog({ seg: segmentRec })}>
                Edit segment
              </Button>
            )}
            <div className="ml-auto flex items-center gap-2 max-sm:ml-0">
              <ArrowDownUp size={14} aria-hidden className="text-[var(--nl-muted)]" />
              <Select aria-label="Sort" value={sort} onChange={(e) => set({ sort: e.target.value === 'newest' ? undefined : e.target.value })} className="w-[132px]">
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        )}

        {loadingFirst ? (
          <div className="nl-panel flex flex-col gap-0 overflow-hidden" aria-busy="true">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 border-b border-[var(--nl-hair)] px-4 py-3 last:border-b-0">
                <span className="nl-skeleton size-4" />
                <span className="nl-skeleton size-7 rounded-full" />
                <span className="flex flex-1 flex-col gap-1.5">
                  <span className="nl-skeleton h-3" style={{ width: `${30 + ((i * 13) % 25)}%` }} />
                  <span className="nl-skeleton h-2.5" style={{ width: `${20 + ((i * 7) % 15)}%` }} />
                </span>
                <span className="nl-skeleton h-4 w-20 max-md:hidden" />
                <span className="nl-skeleton h-4 w-24 max-md:hidden" />
              </div>
            ))}
          </div>
        ) : empty ? (
          <div className="nl-panel">
            <Empty
              icon={Users}
              title="No subscribers yet"
              className="py-16"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button icon={Upload} onClick={() => set({ import: '1' })}>
                    Import a list
                  </Button>
                  <Button variant="primary" icon={UserPlus} onClick={() => set({ add: '1' })}>
                    Add subscriber
                  </Button>
                </div>
              }
            />
          </div>
        ) : data.total === 0 ? (
          <div className="nl-panel">
            <Empty
              icon={Filter}
              title="Nobody matches"
              className="py-14"
              action={
                <Button icon={X} onClick={() => setQuery('subscribers', sort !== 'newest' ? { sort } : {})}>
                  Clear filters
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {allVisible && !allMatching && data.total > rows.length && (
              <div className="nl-in flex flex-wrap items-center justify-center gap-x-2 rounded-[var(--nl-radius-sm)] bg-[var(--nl-sunken)] px-3 py-1.5 text-[12.5px]">
                <span>All {count(rows.length, 'person', 'people')} shown are selected.</span>
                <button type="button" className="font-semibold underline" onClick={() => setAllMatching(true)}>
                  Select all {num(data.total)} matching
                </button>
              </div>
            )}
            <div className={cn('transition-opacity', list.loading && 'opacity-60')}>
              {narrow ? (
                <Cards rows={rows} selected={selected} allMatching={allMatching} onToggle={toggle} onOpen={(id) => set({ person: id })} onMenu={openMenu} />
              ) : (
                <Table
                  rows={rows}
                  selected={selected}
                  allMatching={allMatching}
                  allVisible={allVisible}
                  someVisible={someVisible}
                  onToggleAll={(v) => {
                    setAllMatching(false);
                    setSelected(v ? new Set(visibleIds) : new Set());
                  }}
                  onToggle={toggle}
                  onOpen={(id) => set({ person: id })}
                  onMenu={openMenu}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 py-1 text-[12.5px] text-[var(--nl-muted)]">
              <span className="nl-num">
                Showing {num(rows.length)} of {count(data.total, 'person', 'people')}
              </span>
              {rows.length < data.total && (
                <Button size="sm" busy={list.loading && want > rows.length} onClick={() => setWant((w) => w + PAGE)}>
                  Show {num(Math.min(PAGE, data.total - rows.length))} more
                </Button>
              )}
            </div>
          </>
        )}

        {nSelected > 0 && (
          <BulkBar
            n={nSelected}
            allMatching={allMatching}
            total={data?.total ?? 0}
            tags={tagList}
            onSelectAll={() => setAllMatching(true)}
            onClear={clearSelection}
            onTag={(t) => bulkTag('tag', t)}
            onUntag={(t) => bulkTag('untag', t)}
            onUnsubscribe={() => void bulkUnsubscribe()}
            onDelete={() => void bulkDelete()}
            onExport={() => exportNow(allMatching ? { ...filter, status: status || 'all' } : { ids: [...selected].join(',') })}
          />
        )}
      </div>

      <Popover anchor={menuAnchor} open={menuFor !== null} onClose={() => setMenuFor(null)} align="end" width={190}>
        {menuFor !== null && (
          <>
            <MenuItem
              icon={Users}
              onClick={() => {
                set({ person: menuFor.id });
                setMenuFor(null);
              }}
            >
              Open
            </MenuItem>
            {(menuFor.status === 'subscribed' || menuFor.status === 'pending') && (
              <MenuItem
                icon={UserMinus}
                onClick={() => {
                  rowUnsubscribe(menuFor);
                  setMenuFor(null);
                }}
              >
                Unsubscribe
              </MenuItem>
            )}
            <MenuSep />
            <MenuItem
              icon={Trash2}
              danger
              onClick={() => {
                const r = menuFor;
                setMenuFor(null);
                void rowDelete(r);
              }}
            >
              Delete
            </MenuItem>
          </>
        )}
      </Popover>

      <AddDialog open={adding} onClose={() => set({ add: undefined })} tags={tagList} fieldNames={fieldNames} onOpenPerson={(id) => set({ add: undefined, person: id })} />
      <ImportDialog
        open={importing}
        onClose={() => {
          set({ import: undefined });
          list.reload();
        }}
        tags={tagList}
      />
      {person !== '' && <ProfileSheet id={person} onClose={() => set({ person: undefined })} tags={tagList} fieldNames={fieldNames} />}
      <SegmentDialog
        open={segDialog !== null}
        segment={segDialog?.seg ?? null}
        ops={segs.data?.fields ?? {}}
        tags={tagList.map((t) => t.name)}
        fieldNames={fieldNames}
        onClose={() => setSegDialog(null)}
        onSaved={(s) => {
          setSegDialog(null);
          segs.reload();
          set({ segment: s.id });
        }}
        onDeleted={(id) => {
          setSegDialog(null);
          segs.reload();
          if (segment === id) set({ segment: undefined });
        }}
      />
      <TagManager
        open={managing}
        onClose={() => setManaging(false)}
        tags={tagList}
        onRenamed={(from, to) => {
          list.reload();
          if (tag === from) set({ tag: to });
        }}
        onRemoved={(t) => {
          list.reload();
          if (tag === t) set({ tag: undefined });
        }}
      />
      {confirmEl}
    </div>
  );
}

/* ---------------------------------------------------------------- toolbar */

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }): React.JSX.Element {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  useEffect(() => {
    if (!typing.current) return;
    const t = setTimeout(() => {
      typing.current = false;
      if (text.trim() !== value) onChange(text.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    <label className="nl-field flex h-8 w-[260px] items-center gap-2 px-2.5 max-sm:w-full">
      <Search size={14} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
      <input
        aria-label="Search subscribers"
        value={text}
        placeholder="Search name or email"
        onChange={(e) => {
          typing.current = true;
          setText(e.target.value);
        }}
        className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[var(--nl-faint)]"
      />
      {text !== '' && (
        <button
          type="button"
          aria-label="Clear the search"
          onClick={() => {
            typing.current = false;
            setText('');
            onChange('');
          }}
          className="flex size-5 items-center justify-center rounded text-[var(--nl-muted)] hover:text-[var(--nl-ink)]"
        >
          <X size={13} aria-hidden />
        </button>
      )}
    </label>
  );
}

function FilterButton({ active, label, icon: Icon, onClick, onClear, btnRef }: { active: boolean; label: string; icon: typeof Tag; onClick: () => void; onClear: () => void; btnRef: React.RefObject<HTMLDivElement | null> }): React.JSX.Element {
  return (
    <div ref={btnRef} className={cn('inline-flex h-8 max-w-[240px] items-center rounded-[var(--nl-radius-sm)] border text-[13px] font-medium transition-colors', active ? 'border-[var(--nl-ink-2)] bg-[var(--nl-sunken)]' : 'border-[var(--nl-line)] hover:bg-[var(--nl-hover)]')}>
      <button type="button" onClick={onClick} className="nl-focus inline-flex h-full min-w-0 items-center gap-1.5 pl-2.5 pr-2">
        <Icon size={14} strokeWidth={1.9} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
        <span className="truncate">{label}</span>
        {!active && <ChevronDown size={13} aria-hidden className="shrink-0 opacity-70" />}
      </button>
      {active && (
        <button type="button" aria-label={`Clear ${label}`} onClick={onClear} className="nl-focus mr-1 flex size-6 shrink-0 items-center justify-center rounded text-[var(--nl-muted)] hover:bg-[var(--nl-active)] hover:text-[var(--nl-ink)]">
          <X size={13} aria-hidden />
        </button>
      )}
    </div>
  );
}

function TagFilter({ value, tags, onChange, onManage }: { value: string; tags: { name: string; count: number }[]; onChange: (v: string) => void; onManage: () => void }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <FilterButton btnRef={ref} active={value !== ''} label={value !== '' ? `Tag: ${value}` : 'Tag'} icon={Tag} onClick={() => setOpen((v) => !v)} onClear={() => onChange('')} />
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={250}>
        {tags.length === 0 ? (
          <div className="px-2 py-2 text-[13px] text-[var(--nl-muted)]">No tags yet</div>
        ) : (
          <>
            <MenuLabel>Tags</MenuLabel>
            {tags.map((t) => (
              <MenuItem
                key={t.name}
                selected={t.name === value}
                hint={num(t.count)}
                onClick={() => {
                  onChange(t.name === value ? '' : t.name);
                  setOpen(false);
                }}
              >
                {t.name}
              </MenuItem>
            ))}
          </>
        )}
        <MenuSep />
        <MenuItem
          icon={Tags}
          onClick={() => {
            setOpen(false);
            onManage();
          }}
        >
          Manage tags
        </MenuItem>
      </Popover>
    </>
  );
}

function SegmentFilter({ value, segments, onChange, onNew, onEdit }: { value: string; segments: Segment[] | null; onChange: (v: string) => void; onNew: () => void; onEdit: (s: Segment) => void }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const cur = segments?.find((s) => s.id === value);
  return (
    <>
      <FilterButton btnRef={ref} active={value !== ''} label={value !== '' ? (cur?.name ?? 'Segment') : 'Segment'} icon={Filter} onClick={() => setOpen((v) => !v)} onClear={() => onChange('')} />
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={280}>
        {segments !== null && segments.length > 0 && (
          <>
            <MenuLabel>Saved segments</MenuLabel>
            {segments.map((s) => (
              <div key={s.id} className="group flex items-center">
                <MenuItem
                  selected={s.id === value}
                  hint={s.count !== undefined ? count(s.count, 'person', 'people') : undefined}
                  onClick={() => {
                    onChange(s.id === value ? '' : s.id);
                    setOpen(false);
                  }}
                >
                  {s.name}
                </MenuItem>
                <IconButton
                  icon={Pencil}
                  size={26}
                  label={`Edit ${s.name}`}
                  className="ml-0.5 opacity-60 group-hover:opacity-100"
                  onClick={() => {
                    setOpen(false);
                    onEdit(s);
                  }}
                />
              </div>
            ))}
            <MenuSep />
          </>
        )}
        <MenuItem
          icon={Plus}
          onClick={() => {
            setOpen(false);
            onNew();
          }}
        >
          New segment…
        </MenuItem>
      </Popover>
    </>
  );
}

/* ------------------------------------------------------------------ table */

function TagChips({ tags, max = 3 }: { tags: string[]; max?: number }): React.JSX.Element | null {
  if (tags.length === 0) return null;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {tags.slice(0, max).map((t) => (
        <Chip key={t} className="max-w-[120px]">
          {t}
        </Chip>
      ))}
      {tags.length > max && <span className="text-[11.5px] font-medium text-[var(--nl-muted)]">+{tags.length - max}</span>}
    </span>
  );
}

function Table({
  rows,
  selected,
  allMatching,
  allVisible,
  someVisible,
  onToggleAll,
  onToggle,
  onOpen,
  onMenu,
}: {
  rows: SubscriberRow[];
  selected: Set<string>;
  allMatching: boolean;
  allVisible: boolean;
  someVisible: boolean;
  onToggleAll: (v: boolean) => void;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onMenu: (r: SubscriberRow, el: HTMLElement) => void;
}): React.JSX.Element {
  const counting = useApp().status?.public_ok ?? true;
  return (
    <div className="nl-panel overflow-hidden">
      <table className="w-full table-fixed text-[13px]">
        <colgroup>
          <col className="w-10" />
          <col />
          <col className="w-[150px]" />
          <col className="w-[210px] max-lg:w-[150px]" />
          <col className="w-[92px] max-lg:hidden" />
          <col className="w-[130px] max-xl:hidden" />
          <col className="w-[150px]" />
          <col className="w-10" />
        </colgroup>
        <thead>
          <tr className="border-b border-[var(--nl-hair)] text-left text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">
            <th className="py-2.5 pl-4">
              <Checkbox checked={allVisible || allMatching} indeterminate={!allVisible && !allMatching && someVisible} onChange={onToggleAll} label="Select everyone shown" />
            </th>
            <th className="px-2 py-2.5 font-semibold">Person</th>
            <th className="px-2 py-2.5 font-semibold">Status</th>
            <th className="px-2 py-2.5 font-semibold">Tags</th>
            <th className="px-2 py-2.5 font-semibold max-lg:hidden">Joined</th>
            <th className="px-2 py-2.5 font-semibold max-xl:hidden">Source</th>
            <th className="px-2 py-2.5 font-semibold">Last activity</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const on = allMatching || selected.has(r.id);
            return (
              <tr key={r.id} onClick={() => onOpen(r.id)} className={cn('nl-row cursor-pointer border-b border-[var(--nl-hair)] last:border-b-0', on && 'bg-[var(--nl-hover)]')}>
                <td className="py-2 pl-4" onClick={(e) => e.stopPropagation()}>
                  <Checkbox checked={on} onChange={() => onToggle(r.id)} label={`Select ${r.email}`} />
                </td>
                <td className="px-2 py-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={r.name} email={r.email} />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{r.name || r.email}</div>
                      {r.name !== '' && <div className="truncate text-[12px] text-[var(--nl-muted)]">{r.email}</div>}
                    </div>
                  </div>
                </td>
                <td className="px-2 py-2">
                  <StatusChip status={r.status} />
                </td>
                <td className="px-2 py-2">
                  <TagChips tags={r.tags} max={2} />
                </td>
                <td className="nl-num whitespace-nowrap px-2 py-2 text-[var(--nl-ink-2)] max-lg:hidden">{day(r.joined)}</td>
                <td className="truncate px-2 py-2 text-[var(--nl-ink-2)] max-xl:hidden">{SOURCE_WORD[r.source] ?? r.source}</td>
                <td className="truncate px-2 py-2 text-[var(--nl-ink-2)]">{lastActivity(r, counting)}</td>
                <td className="py-2 pr-2" onClick={(e) => e.stopPropagation()}>
                  <IconButton icon={MoreHorizontal} label={`More for ${r.email}`} onClick={(e) => onMenu(r, e.currentTarget)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Cards({ rows, selected, allMatching, onToggle, onOpen, onMenu }: { rows: SubscriberRow[]; selected: Set<string>; allMatching: boolean; onToggle: (id: string) => void; onOpen: (id: string) => void; onMenu: (r: SubscriberRow, el: HTMLElement) => void }): React.JSX.Element {
  const counting = useApp().status?.public_ok ?? true;
  return (
    <ul className="nl-panel flex flex-col overflow-hidden">
      {rows.map((r) => {
        const on = allMatching || selected.has(r.id);
        return (
          <li key={r.id} onClick={() => onOpen(r.id)} className={cn('nl-row flex cursor-pointer items-start gap-3 border-b border-[var(--nl-hair)] px-3 py-3 last:border-b-0', on && 'bg-[var(--nl-hover)]')}>
            <span className="pt-0.5" onClick={(e) => e.stopPropagation()}>
              <Checkbox checked={on} onChange={() => onToggle(r.id)} label={`Select ${r.email}`} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{r.name || r.email}</span>
                <StatusChip status={r.status} />
              </div>
              {r.name !== '' && <span className="truncate text-[12px] text-[var(--nl-muted)]">{r.email}</span>}
              <TagChips tags={r.tags} />
              <span className="text-[12px] text-[var(--nl-muted)]">
                {lastActivity(r, counting)} · joined {day(r.joined)}
              </span>
            </div>
            <span onClick={(e) => e.stopPropagation()}>
              <IconButton icon={MoreHorizontal} label={`More for ${r.email}`} onClick={(e) => onMenu(r, e.currentTarget)} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* --------------------------------------------------------------- bulk bar */

function BulkBar({
  n,
  allMatching,
  total,
  tags,
  onSelectAll,
  onClear,
  onTag,
  onUntag,
  onUnsubscribe,
  onDelete,
  onExport,
}: {
  n: number;
  allMatching: boolean;
  total: number;
  tags: { name: string; count: number }[];
  onSelectAll: () => void;
  onClear: () => void;
  onTag: (t: string[]) => void;
  onUntag: (t: string[]) => void;
  onUnsubscribe: () => void;
  onDelete: () => void;
  onExport: () => void;
}): React.JSX.Element {
  const tagRef = useRef<HTMLButtonElement | null>(null);
  const untagRef = useRef<HTMLButtonElement | null>(null);
  const [pop, setPop] = useState<'tag' | 'untag' | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => setPicked([]), [pop]);
  return (
    <div className="sticky bottom-4 z-20 mt-auto flex justify-center">
      <div role="toolbar" aria-label="Selected subscribers" className="nl-in flex max-w-full flex-wrap items-center gap-1 rounded-[var(--nl-radius)] border border-[var(--nl-line)] bg-[var(--nl-page)] p-1.5 pl-3 shadow-[var(--nl-shadow-lg)]">
        <span className="nl-num mr-1 whitespace-nowrap text-[13px] font-semibold">{num(n)} selected</span>
        {!allMatching && total > n && (
          <button type="button" onClick={onSelectAll} className="mr-1 whitespace-nowrap text-[12.5px] font-medium text-[var(--nl-ink-2)] underline-offset-2 hover:text-[var(--nl-ink)] hover:underline">
            Select all {num(total)} matching
          </button>
        )}
        <span aria-hidden className="mx-1 h-5 w-px bg-[var(--nl-hair)] max-sm:hidden" />
        <Button size="sm" variant="ghost" icon={Tag} ref={tagRef} aria-label="Add tag" title="Add tag" onClick={() => setPop(pop === 'tag' ? null : 'tag')}>
          <span className="max-sm:hidden">Add tag</span>
        </Button>
        <Button size="sm" variant="ghost" icon={X} ref={untagRef} aria-label="Remove tag" title="Remove tag" onClick={() => setPop(pop === 'untag' ? null : 'untag')}>
          <span className="max-sm:hidden">Remove tag</span>
        </Button>
        <Button size="sm" variant="ghost" icon={UserMinus} aria-label="Unsubscribe" title="Unsubscribe" onClick={onUnsubscribe}>
          <span className="max-sm:hidden">Unsubscribe</span>
        </Button>
        <Button size="sm" variant="ghost" icon={Download} aria-label="Export" title="Export" onClick={onExport}>
          <span className="max-sm:hidden">Export</span>
        </Button>
        <Button size="sm" variant="ghost" icon={Trash2} aria-label="Delete" title="Delete" className="text-[var(--nl-red)] hover:bg-[var(--nl-red-soft)] hover:text-[var(--nl-red)]" onClick={onDelete}>
          <span className="max-sm:hidden">Delete</span>
        </Button>
        <IconButton icon={X} label="Clear the selection" onClick={onClear} />
      </div>
      <Popover anchor={pop === 'tag' ? tagRef : untagRef} open={pop !== null} onClose={() => setPop(null)} width={300} className="p-3">
        <div className="flex flex-col gap-2.5">
          <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">{pop === 'tag' ? `Add tags to ${count(n, 'person', 'people')}` : `Remove tags from ${count(n, 'person', 'people')}`}</span>
          <TagField value={picked} onChange={setPicked} suggestions={tags} label="Tags" placeholder="Type or pick a tag" autoFocus />
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => setPop(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={picked.length === 0}
              onClick={() => {
                if (pop === 'tag') onTag(picked);
                else onUntag(picked);
                setPop(null);
              }}
            >
              {pop === 'tag' ? 'Add tag' : 'Remove tag'}
            </Button>
          </div>
        </div>
      </Popover>
    </div>
  );
}
