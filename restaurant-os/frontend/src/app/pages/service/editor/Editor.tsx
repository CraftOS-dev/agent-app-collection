/**
 * The floor editor (/service/edit): a full-window canvas of one area, the
 * shapes to drag in, the selected layer's properties and the Layers list.
 *
 * Every table, bar seat, wall, label, zone and door is a real layer: select,
 * move, resize, turn, restack, lock, hide, rename, duplicate, delete, nudge
 * with the arrow keys, undo and redo (the bar, or Ctrl Z and Ctrl Shift Z).
 * Edits save as you go: changes wait half a second, then go to floor.save
 * as one batch with the version this screen holds, one batch at a time; a
 * batch refused because someone else changed the area loads it again.
 * Areas are added, renamed, put in order and deleted (when they hold no
 * tables) from the area strip.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, CircleCheck, Layers as LayersIcon, Magnet, Maximize, Minus, MoreHorizontal, Pencil, Plus, Redo2, Trash2, Undo2, ArrowLeft, ArrowRight } from 'lucide-react';
import { LayerArt } from '../../../components/floor/LayerArt.tsx';
import type { Area, AreaLayers, Layer } from '../../../components/floor/types.ts';
import { isSeating } from '../../../components/floor/types.ts';
import { useMedia } from '../../../components/floor/useFloor.ts';
import { Button, Dialog, Field, IconButton, Input, LoadError, Loading, Menu, MenuItem, MenuSep, Sheet, SheetHeader, Spinner, Tabs, confirmAsk, toast } from '../../../components/ui.tsx';
import { errCode, errMessage, op } from '../../../lib/api.ts';
import type { OpError } from '../../../lib/api.ts';
import { useOutlet } from '../../../lib/auth.tsx';
import type { PageProps } from '../../../lib/contract.ts';
import { t, tn } from '../../../lib/i18n.ts';
import { useOnChange } from '../../../lib/live.ts';
import { navigate } from '../../../lib/router.ts';
import { Canvas } from './Canvas.tsx';
import type { CanvasApi, View } from './Canvas.tsx';
import { Inspector } from './Inspector.tsx';
import { Layers } from './Layers.tsx';
import { GRID, align, apply, distribute, editsFor, fromPalette, merge, nextLabel, restack, stack } from './model.ts';
import type { Align, Change, Items, PaletteEntry, Step } from './model.ts';
import { Palette } from './Palette.tsx';

interface Doc {
  area: string;
  version: number;
  items: Items;
}

type SaveState = 'saved' | 'saving' | 'error';

const SAVE_DELAY = 450;

export function EditorPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const wide = useMedia('(min-width: 1024px)');
  const touch = useMedia('(pointer: coarse)');
  const doc = useRef<Doc | null>(null);
  const [, force] = useReducer((x: number) => x + 1, 0);
  const saved = useRef<Items>({});
  const dirty = useRef(new Set<string>());
  const undoList = useRef<Step[]>([]);
  const redoList = useRef<Step[]>([]);
  const timer = useRef<number | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const other = useRef(new Set<string>());
  const canvas = useRef<CanvasApi | null>(null);
  const [areas, setAreas] = useState<Area[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [view, setView] = useState<View>({ z: 0.5, x: 40, y: 40 });
  const [snapOn, setSnapOn] = useState(true);
  const [status, setStatus] = useState<SaveState>('saved');
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<boolean | null>(null);
  const [panel, setPanel] = useState(false);
  const [areaDialog, setAreaDialog] = useState<{ mode: 'add' | 'rename'; name: string; error: string | null } | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const addCount = useRef(0);

  /* ----------------------------------------------------------- loading */

  const load = useCallback(
    async (want: string): Promise<void> => {
      try {
        const r = await op<AreaLayers>('floor.items', { outlet, ...(want !== '' ? { area: want } : {}) }, { quiet: true });
        const items: Items = {};
        for (const l of r.items) items[l.id] = l;
        doc.current = { area: r.area, version: r.version, items };
        saved.current = { ...items };
        dirty.current.clear();
        undoList.current = [];
        redoList.current = [];
        setAreas(r.areas);
        setSel([]);
        setStatus('saved');
        setLabelError(null);
        setLoadErr(null);
        force();
        setFitKey((k) => k + 1);
        const tl = await op<{ label: string; area: string }[]>('tables.list', { outlet }, { quiet: true });
        other.current = new Set(tl.filter((x) => x.area !== r.area).map((x) => x.label.toLowerCase()));
      } catch (e) {
        setLoadErr(errMessage(e));
      }
    },
    [outlet],
  );

  useEffect(() => {
    void load(query.get('area') ?? '');
    void op<{ dirty_after_paid: boolean }>('floor.prefs', { outlet }, { quiet: true })
      .then((p) => setPrefs(p.dirty_after_paid))
      .catch(() => setPrefs(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet]);

  useEffect(() => {
    if (fitKey === 0) return;
    const id = window.requestAnimationFrame(() => canvas.current?.fit());
    return () => window.cancelAnimationFrame(id);
  }, [fitKey]);

  /* ------------------------------------------------------------ saving */

  const flush = useCallback(async (): Promise<void> => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (inflight.current !== null) {
      await inflight.current;
      if (dirty.current.size === 0) return;
    }
    const d = doc.current;
    if (d === null) return;
    const { edits, sent } = editsFor([...dirty.current], d.items, saved.current);
    dirty.current.clear();
    if (edits.length === 0) {
      setStatus('saved');
      return;
    }
    setStatus('saving');
    const area = d.area;
    const run = (async (): Promise<void> => {
      try {
        const r = await op<{ version: number }>('floor.save', { area, expected_version: d.version, edits }, { quiet: true });
        if (doc.current === null || doc.current.area !== area) return;
        for (const [id, l] of Object.entries(sent)) {
          if (l !== null) saved.current[id] = l;
          else delete saved.current[id];
        }
        doc.current.version = r.version;
        setStatus(dirty.current.size > 0 ? 'saving' : 'saved');
      } catch (e) {
        const code = errCode(e);
        const st = (e as OpError).status ?? 0;
        if (code === 'stale_version') {
          toast.info(t('editor.changed_elsewhere'));
          inflight.current = null;
          await load(area);
          return;
        }
        for (const id of Object.keys(sent)) dirty.current.add(id);
        if (st === 0 || st >= 500 || code === 'busy') {
          setStatus('error');
          return;
        }
        // Refused (a label taken at the outlet, a table with an open check): put the layers back as saved.
        toast.error(errMessage(e));
        const cur = doc.current;
        if (cur !== null && cur.area === area) {
          const items = { ...cur.items };
          for (const id of Object.keys(sent)) {
            const s = saved.current[id];
            if (s !== undefined) items[id] = s;
            else delete items[id];
          }
          cur.items = items;
        }
        for (const id of Object.keys(sent)) dirty.current.delete(id);
        undoList.current = [];
        redoList.current = [];
        setSel((s) => s.filter((id) => doc.current?.items[id] !== undefined));
        setStatus('saved');
        force();
      }
    })();
    inflight.current = run;
    await run;
    if (inflight.current === run) inflight.current = null;
    if (dirty.current.size > 0 && doc.current !== null) {
      timer.current = window.setTimeout(() => void flush(), 0);
    }
  }, [load]);

  const schedule = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    setStatus('saving');
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY);
  }, [flush]);

  // Leaving the editor saves what is waiting; closing the tab with unsaved edits asks first.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent): void => {
      if (dirty.current.size > 0 || inflight.current !== null) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      if (dirty.current.size > 0) void flush();
    };
  }, [flush]);

  // Someone else changed this area (another screen): load it again when nothing of ours waits.
  const recheck = useRef<number | null>(null);
  useOnChange(['areas', 'floor_items'], () => {
    if (recheck.current !== null) window.clearTimeout(recheck.current);
    recheck.current = window.setTimeout(() => {
      const d = doc.current;
      if (d === null || dirty.current.size > 0 || inflight.current !== null) return;
      void op<AreaLayers>('floor.items', { outlet, area: d.area }, { quiet: true })
        .then((r) => {
          setAreas(r.areas);
          const cur = doc.current;
          if (cur === null || cur.area !== r.area || r.version === cur.version || dirty.current.size > 0 || inflight.current !== null) return;
          const items: Items = {};
          for (const l of r.items) items[l.id] = l;
          cur.items = items;
          cur.version = r.version;
          saved.current = { ...items };
          undoList.current = [];
          redoList.current = [];
          setSel((s) => s.filter((id) => items[id] !== undefined));
          force();
        })
        .catch(() => undefined);
    }, 400);
  });

  /* ----------------------------------------------------------- editing */

  const commit = useCallback(
    (changes: Change[], key?: string) => {
      const d = doc.current;
      if (d === null || changes.length === 0) return;
      d.items = apply(d.items, changes, 'after');
      const step: Step = { changes, key, at: Date.now() };
      const merged = merge(undoList.current[undoList.current.length - 1], step);
      if (merged !== null) undoList.current[undoList.current.length - 1] = merged;
      else undoList.current.push(step);
      if (undoList.current.length > 300) undoList.current.shift();
      redoList.current = [];
      for (const c of changes) dirty.current.add(c.id);
      force();
      schedule();
    },
    [schedule],
  );

  /** Changes from new versions of layers (null after: deleted). */
  const change = useCallback(
    (after: Layer[], key?: string) => {
      const d = doc.current;
      if (d === null) return;
      commit(
        after.map((l) => ({ id: l.id, before: d.items[l.id] ?? null, after: l })),
        key,
      );
    },
    [commit],
  );

  const travel = useCallback(
    (dir: 'undo' | 'redo') => {
      const d = doc.current;
      const from = dir === 'undo' ? undoList.current : redoList.current;
      const to = dir === 'undo' ? redoList.current : undoList.current;
      const step = from.pop();
      if (d === null || step === undefined) return;
      d.items = apply(d.items, step.changes, dir === 'undo' ? 'before' : 'after');
      to.push({ ...step, key: undefined });
      for (const c of step.changes) dirty.current.add(c.id);
      const touched = step.changes.map((c) => c.id).filter((id) => d.items[id] !== undefined);
      setSel(touched);
      setLabelError(null);
      force();
      schedule();
    },
    [schedule],
  );

  const d = doc.current;
  const items = useMemo(() => (d !== null ? Object.values(d.items) : []), [d, d?.items]);
  const area = areas.find((a) => a.id === d?.area);
  const selected = useMemo(() => sel.map((id) => d?.items[id]).filter((l): l is Layer => l !== undefined), [sel, d, d?.items]);
  const layersList = useMemo(() => (d !== null ? stack(d.items) : []), [d, d?.items]);

  const taken = useCallback((exceptIds: string[]): Set<string> => {
    const out = new Set(other.current);
    for (const l of Object.values(doc.current?.items ?? {})) if (isSeating(l) && !exceptIds.includes(l.id)) out.add(l.label.toLowerCase());
    return out;
  }, []);

  const maxZ = (): number => Math.max(0, ...Object.values(doc.current?.items ?? {}).map((l) => l.z));
  const minZ = (): number => Math.min(0, ...Object.values(doc.current?.items ?? {}).map((l) => l.z));

  const addFrom = useCallback(
    (p: PaletteEntry, cx: number, cy: number) => {
      const dd = doc.current;
      if (dd === null) return;
      const labels = [...taken([])];
      const z = p.kind === 'zone' ? minZ() - 1 : maxZ() + 1;
      const l = fromPalette(p, dd.area, cx, cy, z, labels, { label: t('editor.new_label'), zone: t('editor.new_zone') }, snapOn ? GRID : 1);
      change([l]);
      setSel([l.id]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [change, snapOn, taken],
  );

  const duplicate = useCallback(() => {
    const dd = doc.current;
    if (dd === null || selected.length === 0) return;
    const labels = [...taken([])];
    let z = maxZ();
    const made: Layer[] = selected.map((l) => {
      const label = isSeating(l) ? nextLabel(l.kind, labels) : l.label;
      if (isSeating(l)) labels.push(label);
      return { ...l, id: fromPalette({ key: '', kind: l.kind, shape: l.shape, w: l.w, h: l.h, seats: l.seats }, dd.area, 0, 0, 0, [], { label: '', zone: '' }, 1).id, label, x: l.x + 20, y: l.y + 20, z: ++z, locked: false, hidden: false };
    });
    change(made);
    setSel(made.map((l) => l.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, change, taken]);

  const remove = useCallback(() => {
    const dd = doc.current;
    if (dd === null || selected.length === 0) return;
    commit(selected.map((l) => ({ id: l.id, before: l, after: null })));
    setSel([]);
  }, [selected, commit]);

  const nudge = useCallback(
    (dx: number, dy: number) => {
      const moving = selected.filter((l) => !l.locked && !l.hidden);
      if (moving.length === 0) return;
      change(
        moving.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy })),
        'nudge:' + moving.map((l) => l.id).join(','),
      );
    },
    [selected, change],
  );

  const setField = (l: Layer, patch: Partial<Layer>, key?: string): void => {
    if (patch.label !== undefined && isSeating(l)) {
      const v = patch.label.trim();
      if (v === '') {
        setLabelError(t('editor.label_needed'));
        return;
      }
      if (taken([l.id]).has(v.toLowerCase())) {
        setLabelError(t('editor.label_taken', { label: v }));
        return;
      }
    }
    setLabelError(null);
    change([{ ...l, ...patch }], key);
  };

  const onAlign = (how: Align): void => change(align(selected.filter((l) => !l.locked), how));
  const onDistribute = (dir: 'h' | 'v'): void => change(distribute(selected.filter((l) => !l.locked), dir));
  const onFlag = (field: 'hidden' | 'locked', value: boolean): void => change(selected.map((l) => ({ ...l, [field]: value })));
  const onStack = (to: 'front' | 'back'): void => {
    let z = to === 'front' ? maxZ() : minZ();
    const ordered = [...selected].sort((a, b) => (to === 'front' ? a.z - b.z : b.z - a.z));
    change(ordered.map((l) => ({ ...l, z: to === 'front' ? ++z : --z })));
  };

  /* -------------------------------------------------------- keyboard */

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const tg = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]') !== null) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') {
        e.preventDefault();
        travel(e.shiftKey ? 'redo' : 'undo');
      } else if (mod && k === 'y') {
        e.preventDefault();
        travel('redo');
      } else if (mod && k === 'd') {
        e.preventDefault();
        duplicate();
      } else if (mod && k === 'a') {
        e.preventDefault();
        setSel(Object.values(doc.current?.items ?? {}).filter((l) => !l.locked && !l.hidden).map((l) => l.id));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (sel.length > 0) {
          e.preventDefault();
          remove();
        }
      } else if (e.key === 'Escape') setSel([]);
      else if (e.key.startsWith('Arrow') && sel.length > 0) {
        e.preventDefault();
        const step = (snapOn ? GRID : 1) * (e.shiftKey ? (snapOn ? 5 : 10) : 1);
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        nudge(dx, dy);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [travel, duplicate, remove, nudge, sel, snapOn]);

  /* -------------------------------------------------- palette drag */

  const ghost = useRef<HTMLDivElement | null>(null);
  const [ghostOf, setGhostOf] = useState<PaletteEntry | null>(null);
  const startAdd = (p: PaletteEntry, e: React.PointerEvent<HTMLButtonElement>): void => {
    const tile = e.currentTarget;
    const origin = tile.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    tile.setPointerCapture(e.pointerId);
    const z = view.z;
    const place = (x: number, y: number): void => {
      const gh = ghost.current;
      if (gh === null) return;
      gh.style.transform = `translate3d(${x - (p.w * z) / 2}px, ${y - (p.h * z) / 2}px, 0) scale(1.04)`;
      gh.style.opacity = canvas.current?.over(x, y) === true ? '1' : '0.55';
    };
    const move = (ev: PointerEvent): void => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 4) {
        moved = true;
        setGhostOf(p);
        window.requestAnimationFrame(() => place(ev.clientX, ev.clientY));
      }
      if (moved) place(ev.clientX, ev.clientY);
    };
    const up = (ev: PointerEvent): void => {
      tile.removeEventListener('pointermove', move);
      tile.removeEventListener('pointerup', up);
      tile.removeEventListener('pointercancel', up);
      if (!moved) {
        const m = canvas.current?.middle() ?? { x: 400, y: 300 };
        const off = (addCount.current++ % 6) * 20;
        addFrom(p, m.x + off, m.y + off);
        return;
      }
      if (ev.type === 'pointerup' && canvas.current?.over(ev.clientX, ev.clientY) === true) {
        const w = canvas.current.toWorld(ev.clientX, ev.clientY);
        setGhostOf(null);
        addFrom(p, w.x, w.y);
        return;
      }
      // Not over the floor: it settles back onto its tile.
      const gh = ghost.current;
      if (gh === null) return setGhostOf(null);
      const a = gh.animate([{ transform: gh.style.transform, opacity: gh.style.opacity }, { transform: `translate3d(${origin.left + origin.width / 2 - (p.w * z) / 2}px, ${origin.top + origin.height / 2 - (p.h * z) / 2}px, 0) scale(0.4)`, opacity: 0 }], { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });
      a.onfinish = () => setGhostOf(null);
    };
    tile.addEventListener('pointermove', move);
    tile.addEventListener('pointerup', up);
    tile.addEventListener('pointercancel', up);
  };

  /* ------------------------------------------------------------ areas */

  const switchArea = async (id: string): Promise<void> => {
    if (id === doc.current?.area) return;
    await flush();
    await load(id);
  };

  const saveAreaDialog = async (): Promise<void> => {
    if (areaDialog === null) return;
    const name = areaDialog.name.trim();
    if (name === '') return setAreaDialog({ ...areaDialog, error: t('editor.area_name') });
    try {
      if (areaDialog.mode === 'add') {
        const a = await op<Area>('areas.add', { outlet, name }, { quiet: true });
        setAreaDialog(null);
        await flush();
        await load(a.id);
      } else if (area !== undefined) {
        const a = await op<Area>('areas.update', { area: area.id, name }, { quiet: true });
        setAreas((list) => list.map((x) => (x.id === a.id ? a : x)));
        setAreaDialog(null);
      }
    } catch (e) {
      setAreaDialog({ ...areaDialog, error: errMessage(e) });
    }
  };

  const moveArea = async (by: -1 | 1): Promise<void> => {
    if (area === undefined) return;
    const ids = areas.map((a) => a.id);
    const i = ids.indexOf(area.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j] as string, ids[i] as string];
    const r = await op<Area[]>('areas.reorder', { outlet, areas: ids }).catch(() => null);
    if (r !== null) setAreas(r);
  };

  const deleteArea = async (): Promise<void> => {
    if (area === undefined) return;
    if (!(await confirmAsk(t('editor.delete_area_ask', { name: area.name }), t('editor.delete')))) return;
    await flush();
    const r = await op<Area[]>('areas.delete', { area: area.id }).catch(() => null);
    if (r !== null) await load('');
  };

  const onArea = async (patch: { name?: string; width?: number; height?: number }): Promise<void> => {
    if (area === undefined) return;
    const a = await op<Area>('areas.update', { area: area.id, ...patch }).catch(() => null);
    if (a !== null) setAreas((list) => list.map((x) => (x.id === a.id ? a : x)));
  };

  const onPrefs = async (v: boolean): Promise<void> => {
    setPrefs(v);
    const r = await op<{ dirty_after_paid: boolean }>('floor.prefs-save', { outlet, dirty_after_paid: v }).catch(() => null);
    setPrefs(r !== null ? r.dirty_after_paid : !v);
  };

  /* ----------------------------------------------------------- render */

  if (loadErr !== null && d === null)
    return (
      <div className="flex h-full items-center justify-center">
        <LoadError message={loadErr} onRetry={() => void load('')} />
      </div>
    );
  if (d === null || area === undefined)
    return (
      <div className="flex h-full items-center justify-center">
        <Loading />
      </div>
    );

  const inspector = (
    <Inspector
      layers={selected}
      area={area}
      touch={touch}
      labelError={labelError}
      dirtyAfterPaid={prefs}
      onChange={setField}
      onAlign={onAlign}
      onDistribute={onDistribute}
      onDuplicate={duplicate}
      onDelete={remove}
      onFlag={onFlag}
      onStack={onStack}
      onArea={(p) => void onArea(p)}
      onPrefs={(v) => void onPrefs(v)}
    />
  );
  const layers = (
    <Layers
      list={layersList}
      selection={sel}
      touch={touch}
      onSelect={(id, additive) => setSel((s) => (additive ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]))}
      onToggle={(l, f) => change([{ ...l, [f]: !l[f] }])}
      onRename={(l, label) => setField(l, { label })}
      onRestack={(order) => change(restack(order))}
    />
  );
  const iconSize = touch ? 44 : 32;
  const tools = (
    <>
      <SaveBadge status={status} onRetry={() => void flush()} />
      <IconButton icon={Undo2} label={t('editor.undo')} size={iconSize} disabled={undoList.current.length === 0} onClick={() => travel('undo')} />
      <IconButton icon={Redo2} label={t('editor.redo')} size={iconSize} disabled={redoList.current.length === 0} onClick={() => travel('redo')} />
      <IconButton icon={Magnet} label={t('editor.snap')} size={iconSize} active={snapOn} aria-pressed={snapOn} onClick={() => setSnapOn((v) => !v)} />
      {!wide && <IconButton icon={LayersIcon} label={t('editor.panel')} size={iconSize} active={panel} onClick={() => setPanel(true)} />}
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-col max-md:pb-14">
      <div className="flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-1 border-b border-[var(--ro-line)] bg-[var(--ro-page)] px-2 py-1.5 md:flex-nowrap md:px-3">
        <a href="#/service" onClick={(e) => (e.preventDefault(), void flush().then(() => navigate('/service')))} aria-label={t('editor.back')} title={t('editor.back')} className="ro-focus ro-tap-sq flex size-8 shrink-0 items-center justify-center rounded-[var(--ro-radius-sm)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
          <ChevronLeft size={18} aria-hidden className="rtl:-scale-x-100" />
        </a>
        <h1 className="me-2 min-w-0 truncate text-[15px] font-semibold max-md:flex-1">{t('service.edit_title')}</h1>
        <div className="order-last flex min-w-0 basis-full items-center gap-1 md:order-none md:flex-1 md:basis-auto">
          <div className="min-w-0 flex-1 md:flex-initial">
            <Tabs value={area.id} onChange={(id) => void switchArea(id)} label={t('service.areas')} tabs={areas.map((a) => ({ value: a.id, label: a.name }))} />
          </div>
          <IconButton icon={Plus} label={t('editor.add_area')} size={iconSize} onClick={() => setAreaDialog({ mode: 'add', name: '', error: null })} />
          <Menu icon={MoreHorizontal} label={t('editor.area_menu', { name: area.name })} align="start">
            {(close) => (
              <>
                <MenuItem icon={Pencil} onClick={() => (close(), setAreaDialog({ mode: 'rename', name: area.name, error: null }))}>
                  {t('editor.rename_area')}
                </MenuItem>
                <MenuItem icon={ArrowLeft} disabled={areas[0]?.id === area.id} onClick={() => (close(), void moveArea(-1))}>
                  {t('editor.move_left')}
                </MenuItem>
                <MenuItem icon={ArrowRight} disabled={areas[areas.length - 1]?.id === area.id} onClick={() => (close(), void moveArea(1))}>
                  {t('editor.move_right')}
                </MenuItem>
                <MenuSep />
                <MenuItem icon={Trash2} danger disabled={areas.length < 2 || items.some(isSeating)} onClick={() => (close(), void deleteArea())}>
                  {t('editor.delete_area')}
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
        <span className="ms-auto" />
        <div className="hidden items-center gap-1.5 md:flex">{tools}</div>
        <Button variant="primary" icon={Check} className="ms-1" onClick={() => void flush().then(() => navigate('/service'))}>
          {t('editor.done')}
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        {wide && (
          <aside className="ro-scroll w-[184px] shrink-0 overflow-y-auto border-e border-[var(--ro-line)] bg-[var(--ro-panel)]">
            <div className="ro-label px-3 pt-3">{t('editor.palette')}</div>
            <Palette onStart={startAdd} horizontal={false} touch={touch} />
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <div className="absolute end-3 top-3 z-10 flex items-center gap-0.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-0.5 shadow-[var(--ro-shadow)] md:hidden">{tools}</div>
            <Canvas room={area} items={items} selection={sel} view={view} setView={setView} snapOn={snapOn} touch={touch} onSelect={(ids) => (setSel(ids), setLabelError(null))} onCommit={(after) => change(after)} apiRef={canvas} />
            <div className="absolute bottom-3 end-3 z-10 flex items-center gap-0.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-0.5 shadow-[var(--ro-shadow)]">
              <IconButton icon={Minus} label={t('service.zoom_out')} size={touch ? 44 : 30} onClick={() => canvas.current?.zoomBy(1 / 1.25)} />
              <span className="ro-mono ro-num min-w-11 text-center text-[12px] text-[var(--ro-ink-2)]">{Math.round(view.z * 100)}%</span>
              <IconButton icon={Plus} label={t('service.zoom_in')} size={touch ? 44 : 30} onClick={() => canvas.current?.zoomBy(1.25)} />
              <IconButton icon={Maximize} label={t('service.fit')} size={touch ? 44 : 30} onClick={() => canvas.current?.fit()} />
            </div>
          </div>
          {!wide && (
            <div className="shrink-0 border-t border-[var(--ro-line)] bg-[var(--ro-panel)]">
              <Palette onStart={startAdd} horizontal touch={touch} />
            </div>
          )}
        </div>
        {wide && (
          <aside className="flex w-[292px] shrink-0 flex-col border-s border-[var(--ro-line)] bg-[var(--ro-panel)]">
            <div className="ro-scroll h-[52%] shrink-0 overflow-y-auto border-b border-[var(--ro-line)] p-4">{inspector}</div>
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center gap-2 px-4 pb-1 pt-3">
                <span className="ro-label flex-1">{t('editor.layers')}</span>
                <span className="ro-num text-[12px] text-[var(--ro-muted)]">{tn('editor.layers_n', layersList.length)}</span>
              </div>
              <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">{layers}</div>
            </div>
          </aside>
        )}
      </div>
      {!wide && (
        <Sheet open={panel} onClose={() => setPanel(false)} label={t('editor.panel')} width={380}>
          <SheetHeader title={selected.length === 0 ? t('editor.room') : selected.length === 1 ? t('editor.properties') : t('editor.selected_n', { n: selected.length })} onClose={() => setPanel(false)} />
          <div className="ro-scroll flex-1 overflow-y-auto">
            <div className="border-b border-[var(--ro-line)] p-4">{inspector}</div>
            <div className="ro-label px-4 pb-1 pt-3">{t('editor.layers')}</div>
            <div className="px-2 pb-6">{layers}</div>
          </div>
        </Sheet>
      )}
      {ghostOf !== null && (
        <div ref={ghost} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[90]" style={{ width: ghostOf.w * view.z, height: ghostOf.h * view.z, filter: 'drop-shadow(0 12px 18px rgb(15 20 25 / 0.28))', transform: 'translate3d(-9999px, -9999px, 0)' }}>
          <div className="relative h-full w-full">
            <LayerArt layer={{ id: 'ghost', area: '', kind: ghostOf.kind, label: ghostOf.kind === 'label' ? t('editor.new_label') : ghostOf.kind === 'zone' ? t('editor.new_zone') : '', shape: ghostOf.shape, seats: ghostOf.seats, seats_min: 0, x: 0, y: 0, w: ghostOf.w, h: ghostOf.h, rotation: 0, z: 0, locked: false, hidden: false, combinable: false, availability: '' }} s={view.z} />
          </div>
        </div>
      )}
      {areaDialog !== null && (
        <Dialog
          open
          onClose={() => setAreaDialog(null)}
          title={areaDialog.mode === 'add' ? t('editor.add_area') : t('editor.rename_area')}
          width={400}
          footer={
            <>
              <Button onClick={() => setAreaDialog(null)}>{t('ui.cancel')}</Button>
              <Button variant="primary" onClick={() => void saveAreaDialog()}>
                {areaDialog.mode === 'add' ? t('editor.add_area') : t('ui.save')}
              </Button>
            </>
          }
        >
          <Field label={t('editor.area_name')} error={areaDialog.error}>
            <Input autoFocus value={areaDialog.name} maxLength={60} aria-label={t('editor.area_name')} onChange={(e) => setAreaDialog({ ...areaDialog, name: e.target.value, error: null })} onKeyDown={(e) => e.key === 'Enter' && void saveAreaDialog()} className="h-8 px-2.5" />
          </Field>
        </Dialog>
      )}
    </div>
  );
}

function SaveBadge({ status, onRetry }: { status: SaveState; onRetry: () => void }): React.JSX.Element {
  if (status === 'error')
    return (
      <button type="button" onClick={onRetry} className="ro-focus inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--ro-radius-sm)] px-2 text-[12px] font-medium text-[var(--ro-bad)] hover:bg-[var(--ro-bad-soft)]">
        <AlertTriangle size={14} aria-hidden />
        <span className="hidden sm:inline">{t('editor.not_saved')}</span>
        <span className="ro-link">{t('editor.retry')}</span>
      </button>
    );
  return (
    <span role="status" aria-live="polite" className="inline-flex h-8 shrink-0 items-center gap-1.5 px-2 text-[12px] text-[var(--ro-muted)]">
      {status === 'saving' ? <Spinner size={13} /> : <CircleCheck size={14} aria-hidden />}
      <span className="hidden sm:inline">{status === 'saving' ? t('editor.saving') : t('editor.saved')}</span>
    </span>
  );
}

