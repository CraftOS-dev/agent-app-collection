/**
 * The issue editor (also templates and the welcome email). A top bar (back,
 * the subject as the title, save state, undo/redo, preview, test, the agent,
 * Review & send), the block tiles and this email's design on the left, the
 * email edited in place in the middle, the selected block's settings (or the
 * issue's) on the right. Every change saves itself 800 ms later; an edit the
 * agent makes meanwhile is never overwritten silently.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Sparkle, CalendarClock, Check, ChevronDown, CircleAlert, Copy, Eye, FileX, MoreHorizontal, PanelLeft, PanelRight, Redo2, Send, Trash2, Undo2, X } from 'lucide-react';
import { cn, toast } from '../../kit/index.ts';
import { Canvas, flipCapture, openInsertMenu } from '../components/editor/Canvas.tsx';
import { EditorCtx } from '../components/editor/context.tsx';
import type { EditorApi, EditorKind } from '../components/editor/context.tsx';
import { Inspector, isEmail } from '../components/editor/Inspector.tsx';
import { cloneBlock, DESIGN_KEYS, designOf, EMPTY_DOC, isEmptyEmail, makeBlock, useHistory } from '../components/editor/model.ts';
import type { Doc, Overrides } from '../components/editor/model.ts';
import { AgentMenu, BriefDialog, DraftDialog, IdeasPopover, JobChip, latestJob, PreviewDialog, ReviewSheet, TestSend } from '../components/editor/panels.tsx';
import { Rail } from '../components/editor/Rail.tsx';
import type { RailTab } from '../components/editor/Rail.tsx';
import { Button, Chip, Dialog, Empty, IconButton, MenuItem, MenuSep, Notice, Popover, Skeleton, Toggle, useConfirm } from '../components/ui.tsx';
import { api, errData, errMessage, errStatus } from '../lib/api.ts';
import type { IssueFields } from '../lib/api.ts';
import { useApp } from '../lib/context.tsx';
import { readable } from '../lib/text.ts';
import { until } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import type { LiveEvent } from '../lib/live.ts';
import { href, navigate } from '../lib/router.ts';
import type { Asset, Block, BlockType, Design, Issue, Job, Settings, Template } from '../lib/types.ts';

const LOCKED = ['sending', 'paused', 'sent', 'stopped'];

function docOfIssue(i: Issue): Doc {
  return {
    ...EMPTY_DOC,
    subject: i.subject,
    preheader: i.preheader,
    blocks: i.blocks,
    design: (i.design ?? {}) as Overrides,
    audience: i.audience ?? { mode: 'all' },
    from_name: i.from_name,
    reply_to: i.reply_to,
    from_email: i.from_email,
    web: i.web,
    notes: i.notes,
  };
}

function docOfTemplate(t: Template): Doc {
  return { ...EMPTY_DOC, subject: t.subject, preheader: t.preheader, blocks: t.blocks ?? [], design: (t.design ?? {}) as Overrides, name: t.name, about: t.about };
}

/** Whether the person is typing in the editor right now (the server's cleaned copy waits). */
function typingNow(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (a === null) return false;
  return a.isContentEditable || a.tagName === 'INPUT' || a.tagName === 'TEXTAREA';
}

// 'idle': opened, nothing changed yet (no 'Saved' to show).
type SaveState = 'idle' | 'saved' | 'saving' | 'error' | 'conflict';

interface Meta {
  kind: EditorKind;
  status: string;
  scheduled_at: string;
  updated: string;
}

/** A fresh editor for each issue or template (the previous one saves on the way out). */
export function EditorPage({ kind, id }: { kind: 'issue' | 'template'; id: string }): React.JSX.Element {
  return <EditorView key={`${kind}:${id}`} kind={kind} id={id} />;
}

function EditorView({ kind: routeKind, id }: { kind: 'issue' | 'template'; id: string }): React.JSX.Element {
  const app = useApp();
  const h = useHistory<Doc>(EMPTY_DOC);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [assets, setAssets] = useState<Map<string, string>>(new Map());
  const [ai, setAi] = useState(false);
  const [fields, setFields] = useState<string[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [audienceCount, setAudienceCount] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [conflict, setConflict] = useState<Issue | null>(null);
  const [railTab, setRailTab] = useState<RailTab>('blocks');
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [narrow, setNarrow] = useState(() => window.innerWidth < 640);

  /* -------------------------------------------------------------- refs */
  const st = useRef({ base: '', savedV: 0, queued: false, loadedFor: '' });
  const inflight = useRef<Promise<void> | null>(null);
  const docRef = useRef(h.present);
  docRef.current = h.present;
  const vRef = useRef(h.version);
  vRef.current = h.version;
  const conflictRef = useRef(conflict);
  conflictRef.current = conflict;
  const serverDesignKeys = useRef<Set<string>>(new Set());
  const savedAudience = useRef<unknown>(null);
  const kind: EditorKind = meta?.kind ?? (routeKind === 'template' ? 'template' : 'issue');
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const dirty = h.version !== st.current.savedV;

  useEffect(() => {
    const on = (): void => setNarrow(window.innerWidth < 640);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  /* ----------------------------------------------------- loading, live */
  const replaceDoc = h.replace;
  const patchDoc = h.patch;
  const adopt = useCallback(
    (r: { issue?: Issue; template?: Template; audience_count?: number; jobs?: Job[] }, asStep: boolean) => {
      if (r.issue !== undefined) {
        const i = r.issue;
        if (LOCKED.includes(i.status) && i.kind !== 'welcome') {
          navigate('report', { id: i.id });
          return;
        }
        replaceDoc(docOfIssue(i), asStep);
        savedAudience.current = i.audience;
        st.current.base = i.updated;
        serverDesignKeys.current = new Set(Object.keys(i.design ?? {}));
        setMeta({ kind: i.kind === 'welcome' ? 'welcome' : 'issue', status: i.status, scheduled_at: i.scheduled_at, updated: i.updated });
      } else if (r.template !== undefined) {
        replaceDoc(docOfTemplate(r.template), asStep);
        st.current.base = r.template.updated;
        serverDesignKeys.current = new Set(Object.keys(r.template.design ?? {}));
        setMeta({ kind: 'template', status: 'draft', scheduled_at: '', updated: r.template.updated });
      }
      st.current.savedV = vRef.current;
      if (r.audience_count !== undefined) setAudienceCount(r.audience_count);
      if (r.jobs !== undefined) setJobs(r.jobs);
      setSaveState((v) => (v === 'idle' ? 'idle' : 'saved'));
    },
    [replaceDoc],
  );

  const fetchOne = useCallback((): Promise<{ issue?: Issue; template?: Template; audience_count?: number; jobs?: Job[] }> => (routeKind === 'template' ? api.template(id) : api.issue(id)), [routeKind, id]);

  const otherTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onOther = useCallback(
    (_ev: LiveEvent) => {
      if (otherTimer.current !== null) clearTimeout(otherTimer.current);
      otherTimer.current = setTimeout(() => {
        void fetchOne()
          .then((r) => {
            if (r.jobs !== undefined) setJobs(r.jobs);
            if (r.audience_count !== undefined) setAudienceCount(r.audience_count);
            const i = r.issue;
            if (i !== undefined) {
              setMeta((m) => (m === null ? m : { ...m, status: i.status, scheduled_at: i.scheduled_at }));
              if (LOCKED.includes(i.status) && i.kind !== 'welcome') {
                navigate('report', { id: i.id });
                return;
              }
            }
            const updated = r.issue?.updated ?? r.template?.updated ?? '';
            if (updated === '' || updated === st.current.base) return;
            // Changed elsewhere: take it when nothing of ours is unsaved; else the next save meets the conflict.
            if (vRef.current === st.current.savedV && inflight.current === null && conflictRef.current === null) adopt(r, true);
          })
          .catch(() => undefined);
      }, 250);
    },
    [fetchOne, adopt],
  );

  const live = useLive(fetchOne, [fetchOne], { ignoreOwn: true, onOther });
  useEffect(() => {
    if (live.data === null) {
      if (live.error !== null && st.current.loadedFor !== id) setLoadError(live.error);
      return;
    }
    if (st.current.loadedFor === id) return;
    if ((live.data.issue?.id ?? live.data.template?.id) !== id) return;
    st.current.loadedFor = id;
    setLoadError('');
    setSelected(null);
    adopt(live.data, false);
  }, [live.data, live.error, id, adopt]);

  useEffect(() => {
    api
      .settings()
      .then((r) => setSettings(r.settings))
      .catch(() => undefined);
    api
      .assets()
      .then((r) => setAssets((m) => new Map([...r.assets.map((a) => [a.id, a.url] as [string, string]), ...m])))
      .catch(() => undefined);
    api
      .aiStatus()
      .then((r) => setAi(r.available))
      .catch(() => setAi(false));
    api
      .subscribers({ limit: 1 })
      .then((r) => setFields(r.fields))
      .catch(() => undefined);
  }, []);

  // Images older than the newest 120: read their addresses from the preview.
  const doc = h.present;
  useEffect(() => {
    if (meta === null || kind === 'template') return;
    const want = new Set<string>();
    for (const b of doc.blocks) {
      if (b.type === 'image' && b.asset !== '') want.add(b.asset);
      if (b.type === 'columns') for (const s of [b.left, b.right]) if (s.asset !== '') want.add(s.asset);
    }
    const logo = designOf(settings?.brand, doc.design).logo;
    if (logo !== '') want.add(logo);
    const missing = [...want].filter((x) => !assets.has(x));
    if (missing.length === 0) return;
    const t = setTimeout(() => {
      api
        .preview(id)
        .then((r) => {
          const found = new Map<string, string>();
          for (const m of r.html.matchAll(/\/nl\/i\/([a-z0-9]+)\/([^"'\s)<>]+)/gi)) if (m[1] !== undefined) found.set(m[1], `/nl/i/${m[1]}/${m[2] ?? ''}`);
          if (found.size > 0) setAssets((prev) => new Map([...prev, ...found]));
        })
        .catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [doc.blocks, doc.design, settings, assets, meta, kind, id]);

  /* ------------------------------------------------------------ saving */
  const payload = useCallback((d: Doc): IssueFields | Record<string, unknown> => {
    if (kindRef.current === 'template') {
      const design: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(d.design)) if (v !== undefined) design[k] = v;
      // A key taken back to the brand: templates cannot clear a key, so it takes the brand's value.
      const brand = settings?.brand;
      for (const k of serverDesignKeys.current) if (!(k in design) && brand !== undefined) design[k] = brand[k as keyof Design];
      return { name: d.name, about: d.about, subject: d.subject, preheader: d.preheader, blocks: d.blocks, design };
    }
    const design: Record<string, string | number | null> = {};
    for (const k of DESIGN_KEYS) design[k] = d.design[k] ?? null;
    const out: IssueFields = { subject: d.subject, preheader: d.preheader, blocks: d.blocks, design, audience: d.audience, from_name: d.from_name, web: d.web, notes: d.notes };
    if (isEmail(d.reply_to)) out.reply_to = d.reply_to.trim();
    if (isEmail(d.from_email)) out.from_email = d.from_email.trim();
    return out;
  }, [settings]);

  const runSave = useCallback(
    async (force: boolean): Promise<void> => {
      const sentV = vRef.current;
      const d = docRef.current;
      const audienceBefore = JSON.stringify(d.audience);
      setSaveState('saving');
      try {
        let serverBlocks: Block[];
        if (kindRef.current === 'template') {
          const r = await api.updateTemplate(id, payload(d) as Parameters<typeof api.updateTemplate>[1]);
          st.current.base = r.template.updated;
          serverDesignKeys.current = new Set(Object.keys(r.template.design ?? {}));
          serverBlocks = r.template.blocks ?? d.blocks;
        } else {
          const r = await api.updateIssue(id, { ...(payload(d) as IssueFields), base_updated: force ? undefined : st.current.base });
          st.current.base = r.issue.updated;
          serverDesignKeys.current = new Set(Object.keys(r.issue.design ?? {}));
          serverBlocks = r.issue.blocks;
          setMeta((m) => (m === null ? m : { ...m, status: r.issue.status, scheduled_at: r.issue.scheduled_at, updated: r.issue.updated }));
        }
        st.current.savedV = sentV;
        setSaveState(vRef.current === sentV ? 'saved' : 'saving');
        // The server's cleaned blocks replace ours only when nothing changed since and nobody is typing.
        if (vRef.current === sentV && !typingNow() && JSON.stringify(serverBlocks) !== JSON.stringify(d.blocks)) patchDoc((x) => (x === d ? { ...x, blocks: serverBlocks } : x));
        if (kindRef.current === 'issue' && audienceBefore !== JSON.stringify(savedAudience.current)) {
          savedAudience.current = d.audience;
          api
            .issue(id)
            .then((r) => setAudienceCount(r.audience_count))
            .catch(() => undefined);
        }
      } catch (err) {
        const data = errData<{ conflict?: boolean; issue?: Issue }>(err);
        if (errStatus(err) === 409 && data?.conflict === true && data.issue !== undefined) {
          setConflict(data.issue);
          setSaveState('conflict');
        } else if (errStatus(err) === 409) {
          // No longer editable (it started sending): show its report.
          setSaveState('error');
          void fetchOne()
            .then((r) => r.issue !== undefined && LOCKED.includes(r.issue.status) && navigate('report', { id }))
            .catch(() => undefined);
        } else {
          setSaveState('error');
          if (errStatus(err) !== 0) toast.error(errMessage(err));
        }
      }
    },
    [id, payload, patchDoc, fetchOne],
  );

  const flush = useCallback(
    (force = false): Promise<void> => {
      if (inflight.current !== null) {
        st.current.queued = true;
        return inflight.current;
      }
      if (!force && vRef.current === st.current.savedV) return Promise.resolve();
      if (!force && conflictRef.current !== null) return Promise.resolve();
      const p = runSave(force).finally(() => {
        inflight.current = null;
        if (st.current.queued) {
          st.current.queued = false;
          if (vRef.current !== st.current.savedV && conflictRef.current === null) void flush();
        }
      });
      inflight.current = p;
      return p;
    },
    [runSave],
  );

  const ensureSaved = useCallback(async (): Promise<boolean> => {
    for (let n = 0; n < 6; n++) {
      if (inflight.current !== null) {
        await inflight.current;
        continue;
      }
      if (vRef.current !== st.current.savedV && conflictRef.current === null) {
        await flush();
        if (vRef.current !== st.current.savedV && inflight.current === null) break;
        continue;
      }
      break;
    }
    return vRef.current === st.current.savedV;
  }, [flush]);

  // Autosave 800 ms after the last change.
  useEffect(() => {
    if (meta === null || h.version === st.current.savedV || conflict !== null) return;
    setSaveState((s) => (s === 'error' ? s : 'saving'));
    const t = setTimeout(() => void flush(), 800);
    return () => clearTimeout(t);
  }, [h.version, meta, conflict, flush]);

  // Leaving with unsaved changes: save on the way out.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    const before = (e: BeforeUnloadEvent): void => {
      if (vRef.current !== st.current.savedV) {
        void flushRef.current();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', before);
    return () => {
      window.removeEventListener('beforeunload', before);
      if (vRef.current !== st.current.savedV && conflictRef.current === null) void flushRef.current();
    };
  }, []);

  /* ----------------------------------------------------------- editing */
  const pendingFocus = useRef<string | null>(null);
  const change = h.change;
  const setBlock = useCallback((bid: string, fn: (b: Block) => Block, key?: string) => change((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === bid ? fn(b) : b)) }), key), [change]);
  const insert = useCallback(
    (b: Block | BlockType, at: number, replace?: string): string => {
      const block = typeof b === 'string' ? makeBlock(b) : b;
      flipCapture.current?.();
      change((d) => {
        const list = [...d.blocks];
        let pos = Math.max(0, Math.min(at, list.length));
        if (replace !== undefined) {
          const ri = list.findIndex((x) => x.id === replace);
          if (ri >= 0) {
            list.splice(ri, 1);
            if (ri < pos) pos -= 1;
          }
        }
        list.splice(pos, 0, block);
        return { ...d, blocks: list };
      });
      setSelected(block.id);
      pendingFocus.current = block.id;
      return block.id;
    },
    [change],
  );
  const remove = useCallback(
    (bid: string) => {
      flipCapture.current?.();
      change((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== bid) }));
      setSelected((s) => (s === bid ? null : s));
    },
    [change],
  );
  const move = useCallback(
    (bid: string, to: number) => {
      flipCapture.current?.();
      change((d) => {
        const from = d.blocks.findIndex((b) => b.id === bid);
        if (from < 0) return d;
        const list = [...d.blocks];
        const [b] = list.splice(from, 1);
        if (b === undefined) return d;
        list.splice(Math.max(0, Math.min(to, list.length)), 0, b);
        return { ...d, blocks: list };
      });
    },
    [change],
  );
  const duplicate = useCallback(
    (bid: string) => {
      const i = docRef.current.blocks.findIndex((b) => b.id === bid);
      const b = docRef.current.blocks[i];
      if (b === undefined) return;
      insert(cloneBlock(b), i + 1);
      pendingFocus.current = null;
    },
    [insert],
  );
  useEffect(() => {
    const fid = pendingFocus.current;
    if (fid === null) return;
    pendingFocus.current = null;
    const row = document.querySelector<HTMLElement>(`[data-block-id="${fid}"]`);
    if (row === null) return;
    row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const ed = row.querySelector<HTMLElement>('[data-editable]');
    if (ed !== null) {
      ed.focus();
      const r = document.createRange();
      r.selectNodeContents(ed);
      r.collapse(false);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(r);
    }
  });

  const design = useMemo(() => designOf(settings?.brand, doc.design), [settings, doc.design]);

  const ctx: EditorApi = {
    kind,
    id,
    doc,
    design,
    brand: settings?.brand ?? null,
    settings,
    ai,
    fields,
    narrow,
    change,
    setBlock,
    insert,
    remove,
    move,
    duplicate,
    breakStep: h.breakStep,
    selected,
    select: setSelected,
    assetUrl: (aid) => assets.get(aid) ?? '',
    addAsset: (a: Asset) => setAssets((m) => new Map(m).set(a.id, a.url)),
    openSettings: () => setRightOpen(true),
    openInsert: openInsertMenu,
    openDesign: () => {
      setRailTab('design');
      setLeftOpen(true);
    },
  };

  /* ---------------------------------------------------------- keyboard */
  const { undo, redo } = h;
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null;
      const inDialog = t?.closest('[role="dialog"]') !== null && t?.closest('[role="dialog"]') !== undefined;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
        if (inDialog) return;
        e.preventDefault();
        if (e.key === 'y' || e.key === 'Y' || e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        void flush();
        return;
      }
      const editing = t !== null && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
      const overlay = document.querySelector('[data-nl-popover],[role="dialog"]') !== null;
      if (e.key === 'Escape' && !overlay && selected !== null) {
        if (editing) t?.blur();
        setSelected(null);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !editing && !overlay && selected !== null) {
        e.preventDefault();
        remove(selected);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [undo, redo, flush, selected, remove]);

  /* ------------------------------------------------------- the top bar */
  const subjectRef = useRef<HTMLElement | null>(null);
  const [preview, setPreview] = useState(false);
  const [review, setReview] = useState(false);
  const testBtn = useRef<HTMLButtonElement | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [testDialog, setTestDialog] = useState(false);
  const agentBtn = useRef<HTMLButtonElement | null>(null);
  const [agentOpen, setAgentOpen] = useState(false);
  const [titleFocus, setTitleFocus] = useState(false);
  const [brief, setBrief] = useState(false);
  const ideasAnchor = useRef<HTMLElement | null>(null);
  const [ideas, setIdeas] = useState(false);
  const [draft, setDraft] = useState(false);
  const moreBtn = useRef<HTMLButtonElement | null>(null);
  const [more, setMore] = useState(false);
  const [confirmEl, confirm] = useConfirm();
  const [busy, setBusy] = useState('');

  const ask = async (k: 'draft' | 'review', text: string): Promise<void> => {
    await ensureSaved();
    try {
      const r = await api.ask(k, id, text);
      setJobs((js) => [r.job, ...js.filter((j) => j.id !== r.job.id)]);
      if (r.already_asked) toast.success(k === 'draft' ? 'Your agent already has this; the brief was updated' : 'Your agent was already asked');
      else if (r.job.status === 'not_sent') toast.error(r.job.note);
      else if (app.status !== null && app.status.agent_seen === '') toast.info('Saved for your agent: it has not connected yet');
      else toast.success(k === 'draft' ? 'Your agent was asked to write it' : 'Your agent was asked to review it');
    } catch {
      /* the toast says why */
    }
  };
  const retryJob = (j: Job): void => {
    api
      .retryJob(j.id)
      .then((r) => setJobs((js) => [r.job, ...js.filter((x) => x.id !== j.id && x.id !== r.job.id)]))
      .catch(() => undefined);
  };
  const onBase = useCallback((updated: string) => {
    if (updated !== '') st.current.base = updated;
    void fetchOne()
      .then((r) => {
        if (r.issue !== undefined) {
          const i = r.issue;
          setMeta((m) => (m === null ? m : { ...m, status: i.status, scheduled_at: i.scheduled_at, updated: i.updated }));
          if (inflight.current === null) st.current.base = i.updated;
        }
      })
      .catch(() => undefined);
  }, [fetchOne]);

  const job = latestJob(jobs);
  const backHref = kind === 'template' ? href('issues', { tab: 'templates' }) : kind === 'welcome' ? href('growth') : href('issues', { tab: meta?.status === 'scheduled' ? 'scheduled' : 'drafts' });
  const backLabel = kind === 'template' ? 'Templates' : kind === 'welcome' ? 'Growth' : 'Issues';
  const titleValue = kind === 'template' ? doc.name : doc.subject;
  const setTitle = (v: string): void => change((d) => (kind === 'template' ? { ...d, name: v } : { ...d, subject: v }), kind === 'template' ? 'name' : 'subject');

  if (loadError !== '' && meta === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Empty icon={FileX} title="Could not open this" action={<a href={backHref} className="text-[13px] font-medium underline">Back to {backLabel}</a>}>
          {loadError}
        </Empty>
      </div>
    );
  }

  const welcomeOn = settings?.welcome_on ?? false;
  const canAgent = kind !== 'template';
  const showDraft = ai && kind !== 'template' && isEmptyEmail(doc.blocks);

  return (
    <EditorCtx.Provider value={ctx}>
      <div className="flex h-full min-h-0 flex-col" data-nl-editing={dirty ? '' : undefined}>
        {/* top bar */}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--nl-hair)] bg-[var(--nl-page)] px-3 max-sm:gap-1 max-sm:px-2">
          <a href={backHref} className="nl-focus flex h-8 shrink-0 items-center gap-1 rounded-[var(--nl-radius-sm)] pl-1.5 pr-2 text-[13px] font-medium text-[var(--nl-ink-2)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]" title={`Back to ${backLabel}`}>
            <ArrowLeft size={16} aria-hidden />
            <span className="max-md:hidden">{backLabel}</span>
          </a>
          <span className="h-5 w-px shrink-0 bg-[var(--nl-hair)] max-md:hidden" />
          {meta === null ? (
            <div className="nl-skeleton h-5 w-56" />
          ) : (
            <input
              aria-label={kind === 'template' ? 'Template name' : 'Subject'}
              // Personal tags read as words here; the codes show only while editing (the inbox line shows them as chips).
              value={kind === 'template' || titleFocus ? titleValue : readable(titleValue)}
              onFocus={() => setTitleFocus(true)}
              onBlur={() => setTitleFocus(false)}
              placeholder={kind === 'template' ? 'Untitled template' : 'Untitled issue'}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              className="nl-focus h-8 min-w-0 flex-1 truncate rounded-[var(--nl-radius-sm)] bg-transparent px-1.5 text-[15px] font-semibold outline-none transition-colors placeholder:text-[var(--nl-faint)] hover:bg-[var(--nl-hover)] focus:bg-[var(--nl-page)] focus:shadow-[0_0_0_1px_var(--nl-line),0_0_0_4px_var(--nl-accent-soft)] max-w-[420px] max-sm:text-[14px]"
            />
          )}
          <SaveBadge state={saveState} onRetry={() => void flush()} />
          {meta?.status === 'scheduled' && kind === 'issue' && (
            <span className="max-lg:hidden">
              <Chip tone="neutral" icon={CalendarClock} title={meta.scheduled_at}>
                {/* Within the last minute the review panel counts down; this says it once. */}
                {Date.parse(meta.scheduled_at) - Date.now() < 60000 ? 'Sending soon' : `Sends ${until(meta.scheduled_at)}`}
              </Chip>
            </span>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <span className="xl:hidden max-md:hidden">
              <IconButton icon={PanelLeft} label="Blocks and design" size={32} onClick={() => setLeftOpen(true)} />
            </span>
            <IconButton icon={Undo2} label="Undo (Ctrl+Z)" size={32} disabled={!h.canUndo} onClick={h.undo} />
            <IconButton icon={Redo2} label="Redo (Ctrl+Shift+Z)" size={32} disabled={!h.canRedo} onClick={h.redo} />
            <span className="mx-1 h-5 w-px bg-[var(--nl-hair)] max-md:hidden" />
            {kind !== 'template' && (
              <span className="flex items-center gap-1 max-md:hidden">
                <Button variant="ghost" icon={Eye} aria-label="Preview" title="Preview" onClick={() => setPreview(true)}>
                  <span className="max-xl:hidden">Preview</span>
                </Button>
                <Button ref={testBtn} variant="ghost" icon={Send} aria-label="Send test" title="Send a test" onClick={() => setTestOpen((v) => !v)}>
                  <span className="max-xl:hidden">Send test</span>
                </Button>
                {canAgent && (
                  <Button ref={agentBtn} variant="ghost" icon={Sparkle} iconRight={ChevronDown} aria-label="Ask your agent" title="Ask your agent" onClick={() => setAgentOpen((v) => !v)}>
                    <span className="max-xl:hidden">Ask your agent</span>
                  </Button>
                )}
              </span>
            )}
            {canAgent && job !== null && (
              <span className="max-sm:hidden">
                <JobChip job={job} onRetry={retryJob} />
              </span>
            )}
            <span className="lg:hidden max-md:hidden">
              <IconButton icon={PanelRight} label={selected !== null ? 'Block settings' : 'Settings'} size={32} onClick={() => setRightOpen(true)} />
            </span>
            <span className={cn(kind === 'template' ? '' : 'md:hidden')}>
              <IconButton ref={moreBtn} icon={MoreHorizontal} label="More" size={32} onClick={() => setMore((v) => !v)} />
            </span>
            {kind === 'issue' && (
              <Button variant="primary" icon={Send} className="ml-1" disabled={meta === null} onClick={() => setReview(true)}>
                <span className="max-sm:hidden">Review &amp; send</span>
                <span className="sm:hidden">Send</span>
              </Button>
            )}
            {kind === 'welcome' && (
              <label className="ml-1 flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-[var(--nl-radius-sm)] border border-[var(--nl-line)] px-2.5 text-[12.5px] font-medium">
                <span className="max-sm:hidden">Welcome email on</span>
                <span className="sm:hidden">On</span>
                <Toggle
                  label="Welcome email on"
                  checked={welcomeOn}
                  onChange={(v) => {
                    setSettings((s) => (s === null ? s : { ...s, welcome_on: v }));
                    api
                      .saveSettings({ welcome_on: v })
                      .then((r) => {
                        setSettings(r.settings);
                        toast.success(v ? 'New subscribers get the welcome email' : 'The welcome email is off');
                      })
                      .catch(() => setSettings((s) => (s === null ? s : { ...s, welcome_on: !v })));
                  }}
                />
              </label>
            )}
            {kind === 'template' && (
              <Button
                variant="primary"
                className="ml-1"
                busy={busy === 'use'}
                onClick={() => {
                  setBusy('use');
                  void ensureSaved()
                    .then(() => api.createIssue({ template: id }))
                    .then((r) => navigate('issue', { id: r.issue.id }))
                    .catch(() => undefined)
                    .finally(() => setBusy(''));
                }}
              >
                Use template
              </Button>
            )}
          </div>
        </header>

        {conflict !== null && (
          <Notice
            tone="amber"
            icon={CircleAlert}
            className="rounded-none px-4"
            action={
              <div className="flex shrink-0 gap-1.5">
                <Button
                  size="sm"
                  onClick={() => {
                    const c = conflict;
                    setConflict(null);
                    adopt({ issue: c }, true);
                  }}
                >
                  Use their version
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setConflict(null);
                    conflictRef.current = null;
                    void flush(true);
                  }}
                >
                  Keep mine
                </Button>
              </div>
            }
          >
            Your agent changed this issue while you were editing
          </Notice>
        )}

        {/* body */}
        <div className="relative flex min-h-0 flex-1">
          <aside className="w-[248px] shrink-0 border-r border-[var(--nl-hair)] bg-[var(--nl-side)] max-xl:hidden">{meta !== null && <Rail tab={railTab} onTab={setRailTab} />}</aside>
          {meta === null ? (
            <div className="flex-1 bg-[var(--nl-canvas)] p-8">
              <div className="mx-auto flex max-w-[600px] flex-col gap-4">
                <div className="nl-panel p-4">
                  <Skeleton rows={3} />
                </div>
                <div className="rounded-[var(--nl-radius)] bg-[var(--nl-page)] p-8">
                  <Skeleton rows={8} />
                </div>
              </div>
            </div>
          ) : (
            <Canvas
              subjectRef={subjectRef}
              onIdeas={
                ai && kind !== 'template' && !isEmptyEmail(doc.blocks)
                  ? (el) => {
                      ideasAnchor.current = el;
                      setIdeas(true);
                    }
                  : undefined
              }
              onDraft={showDraft ? () => setDraft(true) : undefined}
            />
          )}
          <aside className="nl-scroll w-[300px] shrink-0 overflow-y-auto border-l border-[var(--nl-hair)] bg-[var(--nl-page)] max-lg:hidden">{meta !== null && <Inspector audienceCount={audienceCount} />}</aside>

          {/* drawers below the wide layout */}
          {leftOpen && (
            <div className="fixed inset-0 z-[55] xl:hidden" style={{ background: 'var(--nl-overlay)' }} onPointerDown={(e) => e.target === e.currentTarget && setLeftOpen(false)}>
              <div className="nl-drawer flex h-full w-[280px] max-w-[88vw] flex-col bg-[var(--nl-side)] shadow-[var(--nl-shadow-lg)]">
                <div className="flex h-12 shrink-0 items-center justify-end px-2">
                  <IconButton icon={X} label="Close" onClick={() => setLeftOpen(false)} />
                </div>
                <div className="min-h-0 flex-1" onClick={(e) => (e.target as HTMLElement).closest('[draggable="true"]') !== null && setLeftOpen(false)}>
                  {meta !== null && <Rail tab={railTab} onTab={setRailTab} />}
                </div>
              </div>
            </div>
          )}
          {rightOpen && (
            <div className="fixed inset-0 z-[55] lg:hidden" style={{ background: 'var(--nl-overlay)' }} onPointerDown={(e) => e.target === e.currentTarget && setRightOpen(false)}>
              <div className="nl-slide absolute bottom-0 right-0 top-0 flex w-[320px] max-w-[92vw] flex-col bg-[var(--nl-page)] shadow-[var(--nl-shadow-lg)]">
                <div className="nl-scroll min-h-0 flex-1 overflow-y-auto">{meta !== null && <Inspector audienceCount={audienceCount} onClose={() => setRightOpen(false)} />}</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* menus and dialogs */}
      <Popover anchor={testBtn} open={testOpen} onClose={() => setTestOpen(false)} align="end" width={340} className="p-3">
        <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">Send a test</div>
        <TestSend autoFocus issueId={id} settings={settings} ensureSaved={ensureSaved} onTested={onBase} />
      </Popover>
      <Dialog open={testDialog} onClose={() => setTestDialog(false)} title="Send a test" width={420}>
        <TestSend autoFocus issueId={id} settings={settings} ensureSaved={ensureSaved} onTested={onBase} />
      </Dialog>
      <AgentMenu anchor={agentBtn} open={agentOpen} onClose={() => setAgentOpen(false)} onWrite={() => setBrief(true)} onReview={() => void ask('review', '')} connected={app.status === null || app.status.agent_seen !== ''} />
      <BriefDialog
        open={brief}
        onClose={() => setBrief(false)}
        onAsk={async (text) => {
          await ask('draft', text);
          setBrief(false);
        }}
      />
      <Popover anchor={moreBtn} open={more} onClose={() => setMore(false)} align="end" width={220}>
        <div className="md:hidden">
          <MenuItem icon={PanelLeft} onClick={() => { setMore(false); setLeftOpen(true); }}>Blocks and design</MenuItem>
          <MenuItem icon={PanelRight} onClick={() => { setMore(false); setRightOpen(true); }}>{kind === 'template' ? 'Template settings' : 'Settings'}</MenuItem>
          <MenuSep />
        </div>
        {kind !== 'template' ? (
          <>
            <MenuItem icon={Eye} onClick={() => { setMore(false); setPreview(true); }}>Preview</MenuItem>
            <MenuItem icon={Send} onClick={() => { setMore(false); setTestDialog(true); }}>Send test</MenuItem>
            {canAgent && (
              <>
                <MenuSep />
                <MenuItem icon={Sparkle} onClick={() => { setMore(false); setBrief(true); }}>Ask your agent to write it</MenuItem>
                <MenuItem icon={Check} onClick={() => { setMore(false); void ask('review', ''); }}>Ask your agent to review it</MenuItem>
              </>
            )}
            {canAgent && job !== null && (
              <div className="px-2 py-1.5 sm:hidden">
                <JobChip job={job} onRetry={retryJob} />
              </div>
            )}
          </>
        ) : (
          <>
            <MenuItem
              icon={Copy}
              onClick={() => {
                setMore(false);
                void ensureSaved()
                  .then(() => api.duplicateTemplate(id))
                  .then((r) => navigate('template', { id: r.template.id }))
                  .catch(() => undefined);
              }}
            >
              Duplicate
            </MenuItem>
            <MenuSep />
            <MenuItem
              icon={Trash2}
              danger
              onClick={() => {
                setMore(false);
                void confirm(`"${doc.name || 'This template'}" is deleted for good. Issues made from it keep their content.`, 'Delete this template?').then((ok) => {
                  if (!ok) return;
                  st.current.savedV = vRef.current;
                  api
                    .deleteTemplate(id)
                    .then(() => {
                      toast.success('Template deleted');
                      navigate('issues', { tab: 'templates' });
                    })
                    .catch(() => undefined);
                });
              }}
            >
              Delete
            </MenuItem>
          </>
        )}
      </Popover>
      <PreviewDialog open={preview} onClose={() => setPreview(false)} issueId={id} ensureSaved={ensureSaved} width={design.width} />
      {kind === 'issue' && (
        <ReviewSheet
          open={review}
          onClose={() => setReview(false)}
          issueId={id}
          settings={settings}
          status={meta?.status ?? 'draft'}
          scheduledAt={meta?.scheduled_at ?? ''}
          ensureSaved={ensureSaved}
          onBase={onBase}
          onSelectBlock={(bid) => {
            setReview(false);
            setSelected(bid);
            requestAnimationFrame(() => document.querySelector(`[data-block-id="${bid}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
          }}
          onChangeAudience={() => {
            setReview(false);
            setSelected(null);
            if (window.innerWidth < 1024) setRightOpen(true);
          }}
          onFocusSubject={() => {
            setReview(false);
            requestAnimationFrame(() => subjectRef.current?.focus());
          }}
        />
      )}
      {ai && kind !== 'template' && (
        <IdeasPopover
          anchor={ideasAnchor}
          open={ideas}
          onClose={() => setIdeas(false)}
          issueId={id}
          ensureSaved={ensureSaved}
          onSubject={(s) => {
            change((d) => ({ ...d, subject: s }));
            setIdeas(false);
          }}
          onPreheader={(s) => {
            change((d) => ({ ...d, preheader: s }));
            setIdeas(false);
          }}
        />
      )}
      {ai && (
        <DraftDialog
          open={draft}
          onClose={() => setDraft(false)}
          onDraft={(r) => {
            flipCapture.current?.();
            h.breakStep();
            change((d) => ({ ...d, subject: r.subject || d.subject, preheader: r.preheader || d.preheader, blocks: r.blocks }));
            h.breakStep();
            toast.success('Draft written. Undo takes it back.');
          }}
        />
      )}
      {confirmEl}
    </EditorCtx.Provider>
  );
}

function SaveBadge({ state, onRetry }: { state: SaveState; onRetry: () => void }): React.JSX.Element {
  if (state === 'error' || state === 'conflict')
    return (
      <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium text-[var(--nl-red)]">
        <CircleAlert size={13} aria-hidden />
        <span className="max-sm:hidden">Not saved</span>
        {state === 'error' && (
          <>
            <span aria-hidden>·</span>
            <button type="button" onClick={onRetry} className="nl-focus rounded underline underline-offset-2">
              Retry
            </button>
          </>
        )}
      </span>
    );
  if (state === 'idle') return <span aria-live="polite" />;
  return (
    <span className="flex shrink-0 items-center gap-1 text-[12px] text-[var(--nl-muted)]" aria-live="polite">
      {state === 'saving' ? (
        <>
          <span aria-hidden className="nl-pulse size-1.5 rounded-full bg-[var(--nl-faint)]" />
          <span className="max-sm:hidden">Saving…</span>
        </>
      ) : (
        <>
          <Check size={13} aria-hidden />
          <span className="max-sm:hidden">Saved</span>
        </>
      )}
    </span>
  );
}
