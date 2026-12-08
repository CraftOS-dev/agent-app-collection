/**
 * Doing a checklist: one big row per item, answered with a tap (Yes, No,
 * Not needed), a reading on the keypad, a photo from the camera or a note.
 * Every answer is saved at once with who and when. A No or a reading out of
 * range asks what was done about it. "Sign and finish" is the one primary
 * action: it locks the run, after which only notes are added. A missed run
 * takes notes too (why it was missed).
 */
import { useEffect, useRef, useState } from 'react';
import { Ban, Camera, Check, Lock, MessageSquarePlus, OctagonAlert, PenLine, TriangleAlert, X } from 'lucide-react';
import { cn, getPbClient } from '../../../kit/index.ts';
import { errMessage, fetchRetry, op, opForm } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { ago, fmtDay, fmtDateTime } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { shrinkPhoto } from '../menu/photo.ts';
import { Button, Dialog, LoadError, Notice, Panel, Skeleton, Textarea } from '../ui.tsx';
import { LIST_ICON, READS, StateChip, actionText, fmtTemp, runLook } from './bits.tsx';
import { ActionPicker, ReadingDialog, presetsFor } from './TempEntry.tsx';
import type { Annotation, Answer, Item, Run } from './types.ts';

/** A run photo (a protected file) as an object URL. */
function useRunPhoto(run: string, name: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (name === '') return;
    let live = true;
    let made = '';
    const u = new URL(getPbClient().pb.buildURL('/api/ops/runs/photo'));
    u.searchParams.set('run', run);
    u.searchParams.set('name', name);
    void fetchRetry(u.toString())
      .then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : undefined))
      .then((x) => {
        made = x ?? '';
        if (live) setUrl(x);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (made !== '') URL.revokeObjectURL(made);
    };
  }, [run, name]);
  return url;
}

function Photo({ run, name }: { run: string; name: string }): React.JSX.Element {
  const url = useRunPhoto(run, name);
  return url === undefined ? <span className="ro-skel block size-14 rounded-[var(--ro-radius-sm)]" /> : <img src={url} alt="" className="size-14 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] object-cover" />;
}

function answerWords(it: Item, a: Answer): string {
  if (it.kind === 'check') return a.value === 'yes' ? t('safety.run.yes') : a.value === 'no' ? t('safety.run.no') : t('safety.run.na');
  if (it.kind === 'temp') return fmtTemp(Number(a.value), a.unit ?? it.unit ?? 'c');
  if (it.kind === 'number') return `${String(a.value)}${a.unit ? ' ' + a.unit : ''}`;
  if (it.kind === 'photo') return a.value === '' ? t('safety.run.skipped') : t('safety.run.photo_taken');
  return String(a.value ?? '');
}

const SEG = 'ro-focus ro-press flex h-12 min-w-[56px] items-center justify-center gap-1.5 rounded-[var(--ro-radius)] border px-3 text-[14px] font-medium transition-colors';

function ItemRow({ run, it, a, editable, onAnswer, onAsk }: { run: Run; it: Item; a: Answer | undefined; editable: boolean; onAnswer: (it: Item, p: Record<string, unknown>, file?: File) => Promise<void>; onAsk: (it: Item, kind: 'reading' | 'no' | 'note') => void }): React.JSX.Element {
  const file = useRef<HTMLInputElement | null>(null);
  const bad = a !== undefined && !a.ok;
  const on = (v: string): boolean => a !== undefined && a.value === v;
  return (
    <li className={cn('ro-row flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--ro-hair)] px-3.5 py-3 first:border-t-0', bad && 'bg-[var(--ro-bad-soft)]')}>
      <div className="min-w-[min(100%,220px)] flex-1">
        <div className="ro-wrap text-[15px] font-medium leading-5">
          {it.text}
          {!it.required && <span className="ms-1.5 text-[12px] font-normal text-[var(--ro-muted)]">{t('ui.optional')}</span>}
        </div>
        {a !== undefined && (
          <div className="ro-wrap mt-0.5 text-[12px] text-[var(--ro-muted)]">
            {[answerWords(it, a), a.by, ago(a.at)].filter((x) => x !== '').join(' · ')}
            {bad && a.action !== '' && (
              <span className="mt-0.5 flex items-start gap-1 text-[var(--ro-bad)]">
                <TriangleAlert size={12} aria-hidden className="mt-0.5 shrink-0" />
                <span className="ro-wrap">{actionText(a.action_code, a.action)}</span>
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {it.kind === 'check' && (
          <>
            <button type="button" disabled={!editable} onClick={() => void onAnswer(it, { value: 'yes' })} aria-pressed={on('yes')} className={cn(SEG, on('yes') ? 'border-[var(--ro-good)] bg-[var(--ro-good)] text-[var(--ro-page)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]', 'disabled:cursor-default disabled:opacity-60')}>
              <Check size={16} aria-hidden />
              {t('safety.run.yes')}
            </button>
            <button type="button" disabled={!editable} onClick={() => onAsk(it, 'no')} aria-pressed={on('no')} className={cn(SEG, on('no') ? 'border-[var(--ro-bad)] bg-[var(--ro-bad)] text-[var(--ro-page)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]', 'disabled:cursor-default disabled:opacity-60')}>
              <X size={16} aria-hidden />
              {t('safety.run.no')}
            </button>
            <button type="button" disabled={!editable} onClick={() => void onAnswer(it, { value: 'na' })} aria-pressed={on('na')} title={t('safety.run.na_long')} className={cn(SEG, on('na') ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]', 'disabled:cursor-default disabled:opacity-60')}>
              <Ban size={15} aria-hidden />
              {t('safety.run.na')}
            </button>
          </>
        )}
        {(it.kind === 'temp' || it.kind === 'number') && (
          <button type="button" disabled={!editable} onClick={() => onAsk(it, 'reading')} className={cn(SEG, 'ro-mono min-w-[112px] text-[17px]', a === undefined ? 'border-[var(--ro-ink)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]' : bad ? 'border-[var(--ro-bad)] bg-[var(--ro-raised)] text-[var(--ro-bad)] hover:bg-[var(--ro-hover)]' : 'border-[var(--ro-good)] bg-[var(--ro-raised)] text-[var(--ro-good)] hover:bg-[var(--ro-hover)]', 'disabled:cursor-default disabled:opacity-80')}>
            {a !== undefined ? answerWords(it, a) : <span className="font-sans text-[14px] font-medium">{t('safety.run.enter')}</span>}
          </button>
        )}
        {it.kind === 'photo' && (
          <>
            {a !== undefined && typeof a.value === 'string' && a.value !== '' && <Photo run={run.id} name={a.value} />}
            {editable && (
              <>
                <input
                  ref={file}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  aria-label={t('safety.run.photo')}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f !== undefined) void onAnswer(it, {}, f);
                  }}
                />
                <button type="button" onClick={() => file.current?.click()} className={cn(SEG, 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
                  <Camera size={16} aria-hidden />
                  {a !== undefined && a.value !== '' ? t('safety.run.retake') : t('safety.run.photo')}
                </button>
                {!it.required && a === undefined && (
                  <button type="button" onClick={() => void onAnswer(it, { skip: true })} className={cn(SEG, 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                    {t('safety.run.skip')}
                  </button>
                )}
              </>
            )}
          </>
        )}
        {it.kind === 'note' && editable && (
          <button type="button" onClick={() => onAsk(it, 'note')} className={cn(SEG, 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
            <PenLine size={16} aria-hidden />
            {a !== undefined ? t('safety.run.edit_note') : t('safety.run.write')}
          </button>
        )}
      </div>
    </li>
  );
}

function NoDialog({ it, onSave, onClose }: { it: Item; onSave: (code: string, text: string) => Promise<void>; onClose: () => void }): React.JSX.Element {
  const [code, setCode] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = code !== '' && (code !== 'other' || text.trim() !== '');
  return (
    <Dialog
      open
      onClose={onClose}
      title={it.text}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!ok}
            onClick={() => {
              setBusy(true);
              setError(null);
              onSave(code, text.trim())
                .then(onClose)
                .catch((err: unknown) => setError(errMessage(err)))
                .finally(() => setBusy(false));
            }}
          >
            {t('safety.run.save_no')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ActionPicker presets={presetsFor('check')} code={code} text={text} onCode={setCode} onText={setText} />
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function TextDialog({ title, initial, ok, onSave, onClose }: { title: string; initial: string; ok: string; onSave: (text: string) => Promise<void>; onClose: () => void }): React.JSX.Element {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      width={480}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={text.trim() === ''}
            onClick={() => {
              setBusy(true);
              setError(null);
              onSave(text.trim())
                .then(onClose)
                .catch((err: unknown) => setError(errMessage(err)))
                .finally(() => setBusy(false));
            }}
          >
            {ok}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} minRows={3} maxLength={1000} aria-label={title} className="text-[15px]" />
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export function Annotations({ list }: { list: Annotation[] }): React.JSX.Element | null {
  if (list.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {list.map((n, i) => (
        <li key={i} className="rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2">
          <div className="ro-wrap text-[13px]">{n.text}</div>
          <div className="mt-0.5 text-[12px] text-[var(--ro-muted)]">{[n.by, fmtDateTime(n.at)].join(' · ')}</div>
        </li>
      ))}
    </ul>
  );
}

/** The run screen body; `onTitle` lets the host page show the run's name in its header. */
export function RunView({ runId, onRun }: { runId: string; onRun?: ((run: Run) => void) | undefined }): React.JSX.Element {
  const who = useWho();
  const doer = can(who, 'safety', 'edit');
  const live = useOp<Run>('runs.get', { run: runId }, READS.runs);
  const [local, setLocal] = useState<Run | null>(null);
  const [ask, setAsk] = useState<{ it: Item; kind: 'reading' | 'no' | 'note' } | null>(null);
  const [note, setNote] = useState(false);
  const [busy, setBusy] = useState('');
  const [signing, setSigning] = useState(false);
  useEffect(() => setLocal(null), [live.data]);
  const run = local ?? live.data;
  const name = run?.name ?? '';
  useEffect(() => {
    if (name !== '' && run !== null) onRun?.(run);
    // The host needs the name once it is known (and when it changes).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  if (run === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Skeleton className="h-72 w-full" />;
  const editable = doer && run.editable === true;
  const left = run.items.filter((i) => i.required && run.answers[i.id] === undefined).length;
  const answer = async (it: Item, p: Record<string, unknown>, file?: File): Promise<void> => {
    setBusy(it.id);
    try {
      const params = Object.assign({ run: run.id, item: it.id }, p);
      const next = file !== undefined ? await opForm<Run>('runs.answer', params, { photo: await shrinkPhoto(file, 1400) }, { quiet: true }) : await op<Run>('runs.answer', params, { quiet: true });
      setLocal(next);
      changed('checklist_runs', 'temp_logs');
    } finally {
      setBusy('');
    }
  };
  const tap = (it: Item, p: Record<string, unknown>, file?: File): Promise<void> => answer(it, p, file).catch((err: unknown) => void toast.error(errMessage(err)));
  const sign = async (): Promise<void> => {
    setSigning(true);
    try {
      const next = await op<Run>('runs.sign', { run: run.id });
      setLocal(next);
      changed('checklist_runs');
      toast.success(t('safety.run.signed_toast'));
    } catch {
      /* the toast says why */
    } finally {
      setSigning(false);
    }
  };
  const annotate = async (text: string): Promise<void> => {
    const next = await op<Run>('runs.annotate', { run: run.id, text }, { quiet: true });
    setLocal(next);
    changed('checklist_runs');
  };
  const pt = (it: Item) => (it.point !== undefined && it.point !== '' ? run.points?.[it.point] : undefined);
  const Icon = LIST_ICON[run.kind];
  const pct = run.total > 0 ? Math.round((run.answered / run.total) * 100) : 0;
  return (
    <div className="flex flex-col gap-3 pb-24">
      <div className="ro-panel flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--ro-radius)] border border-[var(--ro-line)] text-[var(--ro-ink-2)]">
          <Icon size={18} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[12px] text-[var(--ro-muted)]">{[fmtDay(run.day, { weekday: true, year: 'never' }), run.due !== '' ? t('safety.today.due_at', { time: run.due }) : ''].filter((x) => x !== '').join(' · ')}</div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 min-w-[80px] flex-1 overflow-hidden rounded-full bg-[var(--ro-sunk)]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('safety.run.progress')}>
              <div className={cn('h-full rounded-full transition-[width] duration-200', run.problems > 0 ? 'bg-[var(--ro-warn)]' : 'bg-[var(--ro-good)]')} style={{ width: `${pct}%` }} />
            </div>
            <span className="ro-num shrink-0 text-[12px] text-[var(--ro-ink-2)]">{t('safety.run.done_of', { n: run.answered, of: run.total })}</span>
          </div>
        </div>
        <StateChip look={runLook(run.state)} big />
      </div>
      {run.status === 'done' && (
        <Notice tone="good" action={<Lock size={14} aria-hidden />}>
          {t('safety.run.signed_line', { name: run.staff, when: fmtDateTime(run.done_at) })}
          {run.late ? ` · ${t('safety.state.late')}` : ''}
        </Notice>
      )}
      {run.status === 'missed' && (
        <Notice tone="bad" action={<OctagonAlert size={14} aria-hidden />}>
          {t('safety.run.missed_line')}
        </Notice>
      )}
      {run.status === 'open' && !editable && doer && <Notice tone="warn">{t('safety.run.day_over')}</Notice>}
      <Panel flush>
        <ul>
          {run.items.map((it) => (
            <ItemRow key={it.id} run={run} it={it} a={run.answers[it.id]} editable={editable && busy !== it.id} onAnswer={tap} onAsk={(i, kind) => setAsk({ it: i, kind })} />
          ))}
        </ul>
      </Panel>
      {(run.annotations.length > 0 || (run.status !== 'open' && doer)) && (
        <Panel label={t('safety.run.notes')} aside={doer && run.status !== 'open' ? <Button size="sm" icon={MessageSquarePlus} onClick={() => setNote(true)}>{t('safety.run.add_note')}</Button> : undefined}>
          {run.annotations.length === 0 ? <div className="text-[13px] text-[var(--ro-muted)]">{t('safety.run.no_notes')}</div> : <Annotations list={run.annotations} />}
        </Panel>
      )}
      {editable && (
        <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-end gap-3 border-t border-[var(--ro-line)] bg-[var(--ro-page)] px-1 py-3">
          {left > 0 && <span className="text-[13px] text-[var(--ro-muted)]">{tn('safety.run.left', left)}</span>}
          <Button variant="primary" icon={Lock} busy={signing} disabled={left > 0} onClick={() => void sign()} className="h-12 px-6 text-[15px]">
            {t('safety.run.sign')}
          </Button>
        </div>
      )}
      {ask !== null && ask.kind === 'reading' && (
        <ReadingDialog
          band={pt(ask.it) ?? { name: ask.it.text, kind: 'other', min: ask.it.min ?? null, max: ask.it.max ?? null, unit: ask.it.unit ?? '' }}
          title={ask.it.text}
          plain={ask.it.kind === 'number'}
          save={(v, code, action) => answer(ask.it, { value: v, action_code: code !== '' ? code : undefined, action: action !== '' ? action : undefined })}
          onClose={() => setAsk(null)}
        />
      )}
      {ask !== null && ask.kind === 'no' && <NoDialog it={ask.it} onSave={(code, text) => answer(ask.it, { value: 'no', action_code: code, action: code === 'other' ? text : undefined })} onClose={() => setAsk(null)} />}
      {ask !== null && ask.kind === 'note' && <TextDialog title={ask.it.text} ok={t('ui.save')} initial={String(run.answers[ask.it.id]?.value ?? '')} onSave={(text) => answer(ask.it, { value: text })} onClose={() => setAsk(null)} />}
      {note && <TextDialog title={t('safety.run.add_note')} ok={t('safety.run.add_note')} initial="" onSave={annotate} onClose={() => setNote(false)} />}
    </div>
  );
}
