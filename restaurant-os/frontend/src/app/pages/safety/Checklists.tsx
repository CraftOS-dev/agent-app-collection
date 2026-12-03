/**
 * Checklists: the templates the kitchen works through (opening, closing,
 * cleaning, custom), each with its schedule and items. New ones start from
 * a starter (with this outlet's fridges filled in) or blank. Drafts from
 * your AI agent wait here for a manager to make them live.
 */
import { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowDown, ArrowUp, ChevronRight, ClipboardList, Ellipsis, FilePlus2, ListChecks, Plus, Sparkle, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { fmtDay, weekday } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { Button, Checkbox, Dialog, Disclosure, Empty, Field, IconButton, Input, LoadError, Loading, Menu, MenuItem, Notice, PageBody, PageHeader, Panel, Segmented, Select, Sheet, SheetHeader, Tag, Textarea, confirmAsk } from '../../components/ui.tsx';
import { LIST_ICON, READS, StateChip, runLook } from '../../components/safety/bits.tsx';
import type { PageProps } from '../../lib/contract.ts';
import type { Checklist, ChecklistKind, Item, ItemKind, PointsAnswer, Starter } from '../../components/safety/types.ts';

const KINDS: ChecklistKind[] = ['opening', 'closing', 'cleaning', 'custom'];
const ITEM_KINDS: ItemKind[] = ['check', 'temp', 'number', 'photo', 'note'];

function dayName(d: number, style: 'short' | 'narrow' = 'short'): string {
  const x = new Date(Date.UTC(2026, 10, 15 + d));
  return weekday(x.toISOString().slice(0, 10), style);
}

export function scheduleText(days: number[], due: string): string {
  const when = days.length === 0 || days.length === 7 ? t('safety.cl.every_day') : days.map((d) => dayName(d)).join(', ');
  return due !== '' ? `${when} · ${t('safety.today.due_at', { time: due })}` : when;
}

interface Draft {
  id: string;
  name: string;
  kind: ChecklistKind;
  due: string;
  days: number[];
  items: (Item & { key: string })[];
  note: string;
  status: 'draft' | 'active' | 'archived' | 'new';
  agent_made: boolean;
}

let keySeq = 1;
const withKey = (i: Partial<Item>): Item & { key: string } => ({ id: i.id ?? '', text: i.text ?? '', kind: i.kind ?? 'check', required: i.required ?? (i.kind !== 'note' && i.kind !== 'photo'), min: i.min ?? null, max: i.max ?? null, unit: i.unit ?? '', point: i.point ?? '', key: `k${keySeq++}` });

function fromChecklist(c: Checklist): Draft {
  return { id: c.id, name: c.name, kind: c.kind, due: c.due, days: c.days, items: c.items.map(withKey), note: c.note, status: c.status, agent_made: c.agent_made };
}

function fromStarter(s: Starter | null): Draft {
  if (s === null) return { id: '', name: '', kind: 'custom', due: '12:00', days: [], items: [withKey({ text: '', kind: 'check' })], note: '', status: 'new', agent_made: false };
  return { id: '', name: s.name, kind: s.kind, due: s.due, days: s.days, items: s.items.map((i) => withKey(i)), note: '', status: 'new', agent_made: false };
}

function numOrNull(s: string): number | null {
  const x = s.trim().replace(',', '.');
  if (x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

function ItemEditor({ it, idx, count, points, onChange, onMove, onRemove }: { it: Item & { key: string }; idx: number; count: number; points: PointsAnswer['points']; onChange: (p: Partial<Item>) => void; onMove: (d: -1 | 1) => void; onRemove: () => void }): React.JSX.Element {
  const own = it.kind === 'temp' && (it.point ?? '') === '';
  return (
    <li className="flex flex-col gap-2 border-t border-[var(--ro-hair)] py-3 first:border-t-0">
      <div className="flex items-start gap-2">
        <span className="ro-mono mt-2 w-5 shrink-0 text-end text-[12px] text-[var(--ro-faint)]">{idx + 1}</span>
        <Input value={it.text} onChange={(e) => onChange({ text: e.target.value })} maxLength={200} placeholder={t('safety.cl.item_ph')} aria-label={t('safety.cl.item_text')} className="min-w-0 flex-1" />
        <div className="flex shrink-0 items-center">
          <IconButton icon={ArrowUp} label={t('safety.cl.up')} disabled={idx === 0} onClick={() => onMove(-1)} />
          <IconButton icon={ArrowDown} label={t('safety.cl.down')} disabled={idx === count - 1} onClick={() => onMove(1)} />
          <IconButton icon={Trash2} label={t('safety.cl.remove')} tone="danger" onClick={onRemove} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 ps-7">
        <Select value={it.kind} onChange={(e) => onChange({ kind: e.target.value as ItemKind, required: e.target.value !== 'note' && e.target.value !== 'photo' })} aria-label={t('safety.cl.item_kind')} className="w-auto min-w-[140px]">
          {ITEM_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`safety.item.${k}`)}
            </option>
          ))}
        </Select>
        {it.kind === 'temp' && (
          <Select value={it.point ?? ''} onChange={(e) => onChange({ point: e.target.value })} aria-label={t('safety.cl.point')} className="w-auto min-w-[160px] max-w-full">
            {points.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            <option value="">{t('safety.cl.own_limits')}</option>
          </Select>
        )}
        {(own || it.kind === 'number') && (
          <>
            <Input inputMode="decimal" value={it.min === null || it.min === undefined ? '' : String(it.min)} onChange={(e) => onChange({ min: numOrNull(e.target.value) })} placeholder={t('safety.cl.min')} aria-label={t('safety.cl.min')} className="ro-mono w-20" />
            <Input inputMode="decimal" value={it.max === null || it.max === undefined ? '' : String(it.max)} onChange={(e) => onChange({ max: numOrNull(e.target.value) })} placeholder={t('safety.cl.max')} aria-label={t('safety.cl.max')} className="ro-mono w-20" />
            {it.kind === 'number' ? (
              <Input value={it.unit ?? ''} onChange={(e) => onChange({ unit: e.target.value })} placeholder={t('safety.cl.unit')} aria-label={t('safety.cl.unit')} className="w-20" maxLength={12} />
            ) : (
              <Select value={it.unit === 'f' ? 'f' : 'c'} onChange={(e) => onChange({ unit: e.target.value })} aria-label={t('safety.cl.unit')} className="w-20">
                <option value="c">°C</option>
                <option value="f">°F</option>
              </Select>
            )}
          </>
        )}
        {(it.kind === 'photo' || it.kind === 'note') && <Checkbox checked={it.required} onChange={(v) => onChange({ required: v })} label={t('safety.cl.required')} />}
      </div>
    </li>
  );
}

function ChecklistSheet({ start, onClose }: { start: Draft; onClose: () => void }): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const full = can(who, 'safety', 'full');
  const pts = useOp<PointsAnswer>('temps.points', { outlet }, READS.temps, { keep: true, name: 'safety.points' });
  const hist = useOp<Checklist>('checklists.get', { checklist: start.id }, READS.lists, { skip: start.id === '' });
  const [d, setD] = useState<Draft>(start);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const points = pts.data?.points ?? [];
  const set = (p: Partial<Draft>): void => setD((x) => ({ ...x, ...p }));
  const setItem = (i: number, p: Partial<Item>): void => setD((x) => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...p, point: p.kind !== undefined && p.kind === 'temp' && (it.point ?? '') === '' ? (points[0]?.id ?? '') : (p.point ?? it.point) } : it)) }));
  const move = (i: number, dir: -1 | 1): void =>
    setD((x) => {
      const items = x.items.slice();
      const [it] = items.splice(i, 1);
      if (it !== undefined) items.splice(i + dir, 0, it);
      return { ...x, items };
    });
  const ready = d.name.trim() !== '' && d.items.length > 0 && d.items.every((i) => i.text.trim() !== '' && (i.kind !== 'temp' || (i.point ?? '') !== '' || i.min !== null || i.max !== null));
  const payload = () => ({
    checklist: d.id !== '' ? d.id : undefined,
    outlet: d.id === '' ? outlet : undefined,
    name: d.name.trim(),
    kind: d.kind,
    due: d.due,
    days: d.days.length === 7 ? [] : d.days,
    note: d.note,
    items: d.items.map((i) => {
      const o: Record<string, unknown> = { text: i.text.trim(), kind: i.kind, required: i.required };
      if (i.id !== '') o['id'] = i.id;
      if (i.kind === 'temp' && (i.point ?? '') !== '') o['point'] = i.point;
      if ((i.kind === 'temp' && (i.point ?? '') === '') || i.kind === 'number') Object.assign(o, { min: i.min, max: i.max, unit: i.kind === 'temp' ? (i.unit === 'f' ? 'f' : 'c') : i.unit });
      return o;
    }),
  });
  const save = async (status: 'draft' | 'active'): Promise<void> => {
    setBusy(status);
    setError(null);
    try {
      const saved = await op<Checklist>('checklists.save', Object.assign(payload(), { status }), { quiet: true });
      if (status === 'active' && saved.status === 'draft') await op('checklists.activate', { checklist: saved.id }, { quiet: true });
      changed(...READS.lists);
      toast.success(status === 'active' && d.status !== 'active' ? t('safety.cl.live_toast') : t('safety.cl.saved'));
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy('');
    }
  };
  const archive = async (): Promise<void> => {
    if (!(await confirmAsk(t('safety.cl.archive_q', { name: d.name }), t('safety.cl.archive')))) return;
    try {
      await op('checklists.archive', { checklist: d.id });
      changed(...READS.lists);
      onClose();
    } catch {
      /* the toast says why */
    }
  };
  const allDays = d.days.length === 0 || d.days.length === 7;
  const toggleDay = (n: number): void => {
    const cur = allDays ? [0, 1, 2, 3, 4, 5, 6] : d.days;
    const next = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n].sort();
    set({ days: next.length === 7 ? [] : next });
  };
  const live = d.status === 'active';
  return (
    <Sheet open onClose={onClose} width={640} label={d.name || t('safety.cl.new')}>
      <SheetHeader
        title={d.status === 'new' ? t('safety.cl.new') : d.name}
        onClose={onClose}
        actions={
          full && d.id !== '' ? (
            <Menu icon={Ellipsis} label={t('ui.more')}>
              {(close) => (
                <MenuItem
                  icon={Archive}
                  danger
                  onClick={() => {
                    close();
                    void archive();
                  }}
                >
                  {t('safety.cl.archive')}
                </MenuItem>
              )}
            </Menu>
          ) : undefined
        }
      />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-4">
          {d.agent_made && d.status === 'draft' && (
            <Notice tone="agent" action={<Sparkle size={14} aria-hidden />}>
              {t('safety.cl.agent_draft')}
            </Notice>
          )}
          <Field label={t('safety.cl.name')}>
            <Input value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} disabled={!full} aria-label={t('safety.cl.name')} />
          </Field>
          <Field label={t('safety.cl.kind')}>
            <Segmented value={d.kind} onChange={(v) => set({ kind: v })} label={t('safety.cl.kind')} options={KINDS.map((k) => ({ value: k, label: t(`safety.cl.kind.${k}`) }))} />
          </Field>
          <div className="flex flex-wrap items-end gap-4">
            <Field label={t('safety.cl.due')} help={t('safety.cl.due_help')}>
              <Input type="time" value={d.due} onChange={(e) => set({ due: e.target.value })} aria-label={t('safety.cl.due')} className="ro-mono w-32" />
            </Field>
            <Field label={t('safety.cl.days')} className="min-w-0 flex-1">
              <div role="group" aria-label={t('safety.cl.days')} className="flex flex-wrap gap-1">
                {[1, 2, 3, 4, 5, 6, 0].map((n) => {
                  const on = allDays || d.days.includes(n);
                  return (
                    <button key={n} type="button" aria-pressed={on} onClick={() => toggleDay(n)} className={cn('ro-focus h-9 min-w-11 rounded-[var(--ro-radius)] border px-2 text-[13px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                      {dayName(n)}
                    </button>
                  );
                })}
              </div>
            </Field>
          </div>
          <Panel label={tn('safety.cl.items_n', d.items.length)} aside={<Button size="sm" icon={Plus} onClick={() => set({ items: [...d.items, withKey({ text: '', kind: 'check' })] })}>{t('safety.cl.add_item')}</Button>}>
            {d.items.length === 0 ? (
              <Empty icon={ListChecks} title={t('safety.cl.no_items')} className="py-6" />
            ) : (
              <ul>
                {d.items.map((it, i) => (
                  <ItemEditor key={it.key} it={it} idx={i} count={d.items.length} points={points} onChange={(p) => setItem(i, p)} onMove={(dir) => move(i, dir)} onRemove={() => set({ items: d.items.filter((_, j) => j !== i) })} />
                ))}
              </ul>
            )}
          </Panel>
          <Disclosure>
            <Field label={t('safety.cl.note')} optional>
              <Textarea value={d.note} onChange={(e) => set({ note: e.target.value })} maxLength={1000} aria-label={t('safety.cl.note')} />
            </Field>
          </Disclosure>
          {hist.data !== null && (hist.data.runs ?? []).length > 0 && (
            <Panel label={t('safety.cl.recent')} flush>
              <ul>
                {(hist.data.runs ?? []).map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => navigate(`/safety/run/${r.id}`)} className="ro-focus flex min-h-11 w-full items-center gap-3 border-t border-[var(--ro-hair)] px-3.5 py-2 text-start text-[13px] transition-colors first:border-t-0 hover:bg-[var(--ro-hover)]">
                      <span className="min-w-0 flex-1">{fmtDay(r.day, { weekday: true })}</span>
                      <span className="truncate text-[12px] text-[var(--ro-muted)]">{r.staff}</span>
                      <StateChip look={runLook(r.status === 'done' ? 'done' : r.status === 'missed' ? 'missed' : 'open')} />
                      <ChevronRight size={14} aria-hidden className="shrink-0 text-[var(--ro-faint)] rtl:-scale-x-100" />
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {error !== null && <Notice tone="bad">{error}</Notice>}
        </div>
      </div>
      {full && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ro-line)] px-4 py-3">
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          {!live && (
            <Button busy={busy === 'draft'} disabled={!ready || busy !== ''} onClick={() => void save('draft')}>
              {t('safety.cl.save_draft')}
            </Button>
          )}
          <Button variant="primary" busy={busy === 'active'} disabled={!ready || busy !== ''} onClick={() => void save('active')}>
            {live ? t('ui.save') : t('safety.cl.make_live')}
          </Button>
        </footer>
      )}
    </Sheet>
  );
}

function NewDialog({ onPick, onClose }: { onPick: (d: Draft) => void; onClose: () => void }): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const st = useOp<{ starters: Starter[] }>('checklists.starters', { outlet }, READS.lists);
  return (
    <Dialog open onClose={onClose} title={t('safety.cl.new')} width={560}>
      {st.data === null ? (
        st.error !== null ? <LoadError message={st.error} onRetry={st.reload} /> : <Loading />
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {st.data.starters.map((s) => {
            const Icon = LIST_ICON[s.kind];
            return (
              <button key={s.key} type="button" onClick={() => onPick(fromStarter(s))} className="ro-focus flex min-h-[72px] items-center gap-3 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2.5 text-start transition-colors hover:bg-[var(--ro-hover)]">
                <Icon size={20} strokeWidth={1.7} aria-hidden className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="ro-wrap block text-[14px] font-semibold">{s.name}</span>
                  <span className="block text-[12px] text-[var(--ro-muted)]">{[scheduleText(s.days, s.due), tn('safety.cl.items_n', s.items.length)].join(' · ')}</span>
                </span>
              </button>
            );
          })}
          <button type="button" onClick={() => onPick(fromStarter(null))} className="ro-focus flex min-h-[72px] items-center gap-3 rounded-[var(--ro-radius)] border border-dashed border-[var(--ro-line-2)] px-3 py-2.5 text-start transition-colors hover:bg-[var(--ro-hover)]">
            <FilePlus2 size={20} strokeWidth={1.7} aria-hidden className="shrink-0" />
            <span className="text-[14px] font-semibold">{t('safety.cl.blank')}</span>
          </button>
        </div>
      )}
    </Dialog>
  );
}

export function ChecklistsPage({ query }: PageProps): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const full = can(who, 'safety', 'full');
  const live = useOp<{ checklists: Checklist[] }>('checklists.list', { outlet }, READS.lists, { keep: true });
  const [fresh, setFresh] = useState(false);
  const [open, setOpen] = useState<Draft | null>(null);
  const asked = query.get('checklist') ?? '';
  const list = live.data?.checklists ?? null;
  useEffect(() => {
    if (asked === '' || list === null) return;
    const c = list.find((x) => x.id === asked);
    if (c !== undefined) setOpen(fromChecklist(c));
  }, [asked, list]);
  const groups = useMemo(() => {
    const all = list ?? [];
    return [all.filter((c) => c.status === 'draft'), all.filter((c) => c.status === 'active')];
  }, [list]);
  const close = (): void => {
    setOpen(null);
    if (asked !== '') setQuery({ checklist: null });
  };
  return (
    <>
      <PageHeader title={t('safety.nav.checklists')}>
        {full && (
          <Button variant="primary" icon={Plus} onClick={() => setFresh(true)}>
            {t('safety.cl.new')}
          </Button>
        )}
      </PageHeader>
      <PageBody className="max-w-[1100px]">
        {list === null ? (
          live.error !== null ? (
            <LoadError message={live.error} onRetry={live.reload} />
          ) : (
            <Loading />
          )
        ) : list.length === 0 ? (
          <Empty icon={ClipboardList} title={t('safety.cl.none')} action={full ? <Button icon={Plus} onClick={() => setFresh(true)}>{t('safety.cl.new')}</Button> : undefined} />
        ) : (
          <div className="flex flex-col gap-3">
            {[0, 1].map((g) =>
              (groups[g] ?? []).length === 0 ? null : (
                <Panel key={g} index={g === 1 && (groups[0] ?? []).length > 0 ? '02' : '01'} label={g === 0 ? t('safety.cl.drafts') : t('safety.cl.live')} flush>
                  <ul>
                    {(groups[g] ?? []).map((c) => {
                      const Icon = LIST_ICON[c.kind];
                      return (
                        <li key={c.id}>
                          <button type="button" onClick={() => setOpen(fromChecklist(c))} className="ro-focus ro-row flex min-h-14 w-full items-center gap-3 border-t border-[var(--ro-hair)] px-3.5 py-2.5 text-start transition-colors first:border-t-0 hover:bg-[var(--ro-hover)]">
                            <Icon size={18} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span className="ro-wrap text-[14px] font-semibold">{c.name}</span>
                                {c.agent_made && c.status === 'draft' && (
                                  <Tag tone="agent">
                                    <Sparkle size={10} aria-hidden className="me-1" />
                                    {t('safety.agent')}
                                  </Tag>
                                )}
                              </span>
                              <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{[scheduleText(c.days, c.due), tn('safety.cl.items_n', c.items_count ?? c.items.length)].join(' · ')}</span>
                            </span>
                            {(c.missed_30 ?? 0) > 0 && <span className="shrink-0 text-[12px] text-[var(--ro-bad)]">{tn('safety.cl.missed_30', c.missed_30 ?? 0)}</span>}
                            <ChevronRight size={16} aria-hidden className="shrink-0 text-[var(--ro-faint)] rtl:-scale-x-100" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </Panel>
              ),
            )}
          </div>
        )}
      </PageBody>
      {fresh && (
        <NewDialog
          onClose={() => setFresh(false)}
          onPick={(d) => {
            setFresh(false);
            setOpen(d);
          }}
        />
      )}
      {open !== null && <ChecklistSheet key={open.id + open.name} start={open} onClose={close} />}
    </>
  );
}

