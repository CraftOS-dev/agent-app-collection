/**
 * New outreach (BUILD_SPEC 4.3): three steps on one linear screen.
 *
 *   1. About: one text area (the goal; the name comes from its first line),
 *      a website behind "Add a link".
 *   2. People: paste them (one per line, or rows from a spreadsheet), or
 *      Import CSV (the file's rows go into the same box), or let your AI
 *      agent find them (who, and how many). A live preview (people.preview)
 *      shows who will be added and every skipped row with its reason.
 *   3. Start: the plan as a timeline (today research and drafts, the first
 *      email, each follow-up, the stop on a reply), the Review toggle (the
 *      global setting) and Start outreach; Save as draft is the quiet second
 *      choice. No helper lines: the rings, the preview and the plan explain.
 *
 * The steps hang on one line of hairline rings (REDESIGN R4): the step you
 * are on is filled, a finished one carries a check. Preview rows arrive once
 * with their letter avatars.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, Link2, Play, Sparkle, Upload, UserPlus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import type { PageProps } from '../../components/shell/Frame.tsx';
import { Avatar, Button, ChipPicker, Input, LinkButton, PageBody, PageHeader, Segmented, Textarea, Toggle } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { num, plural } from '../../lib/format.ts';
import { act, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import type { AddAnswer, Outreach, PreviewAnswer, Settings } from '../../lib/types.ts';

type StepState = 'done' | 'now' | 'next';

function Step({ n, title, state, last = false, children }: { n: number; title: string; state: StepState; last?: boolean | undefined; children: React.ReactNode }): React.JSX.Element {
  return (
    <section data-oo-step={state} className="oo-in relative grid min-w-0 grid-cols-[28px_minmax(0,1fr)] gap-x-3.5">
      {!last && <span aria-hidden className={cn('absolute bottom-0 left-[13.5px] top-7 w-px', state === 'done' ? 'bg-[var(--oo-ink)]' : 'bg-[var(--oo-line-2)]')} />}
      <span
        aria-hidden
        className={cn(
          'oo-mono oo-num relative flex size-7 items-center justify-center rounded-full border text-[12px] transition-colors duration-200',
          state === 'now' ? 'border-[var(--oo-ink)] bg-[var(--oo-ink)] text-[var(--oo-on-ink)]' : state === 'done' ? 'border-[var(--oo-ink)] bg-[var(--oo-page)] text-[var(--oo-ink)]' : 'border-[var(--oo-line-2)] bg-[var(--oo-page)] text-[var(--oo-muted)]',
        )}
      >
        {state === 'done' ? <Check size={14} strokeWidth={2} /> : n}
      </span>
      <div className="flex min-w-0 flex-col gap-3 pb-9">
        <h2 className={cn('pt-1 text-[14px] font-semibold leading-5', state === 'next' && 'text-[var(--oo-ink-2)]')}>{title}</h2>
        {children}
      </div>
    </section>
  );
}

/** The plan as a timeline: what happens today, the first email, each follow-up, and the stop on a reply. */
function Plan({ find, review, followups, wait }: { find: boolean; review: boolean; followups: number; wait: number }): React.JSX.Element {
  const nth = ['Second', 'Third', 'Fourth', 'Fifth'];
  const marks: { text: string; kind: 'now' | 'mail' | 'stop' }[] = [
    { text: find ? 'Today: your AI agent finds people, researches them and drafts' : 'Today: research and drafts', kind: 'now' },
    { text: review ? 'First email when you approve' : 'First email in your send window', kind: 'mail' },
  ];
  for (let i = 0; i < followups; i++) marks.push({ text: i === 0 ? `Follow-up after ${plural(wait, 'business day')}` : `${nth[i - 1] ?? 'Next'} follow-up after ${num(wait)} more`, kind: 'mail' });
  marks.push({ text: 'Stops when anyone replies', kind: 'stop' });
  return (
    <div aria-label="The plan" data-oo-plan="" className="relative min-w-0">
      {/* Wide: one line left to right; narrow: top to bottom. */}
      <span aria-hidden className="oo-draw-x absolute left-[5px] right-[5px] top-[5px] hidden h-px bg-[var(--oo-ink)] opacity-50 @xl:block" />
      <span aria-hidden className="absolute bottom-[8px] left-[5px] top-[8px] w-px bg-[var(--oo-line-2)] @xl:hidden" />
      <ol className="relative flex flex-col gap-3 @xl:grid @xl:gap-2" style={{ gridTemplateColumns: `repeat(${marks.length}, minmax(0, 1fr))` }}>
        {marks.map((m, i) => (
          <li key={i} className="flex min-w-0 items-start gap-3 @xl:flex-col @xl:gap-2">
            <span
              aria-hidden
              className={cn(
                'relative mt-[2px] size-[11px] shrink-0 border @xl:mt-0',
                m.kind === 'stop' ? 'rounded-[2px] border-[var(--oo-ink)] bg-[var(--oo-page)]' : m.kind === 'now' ? 'rounded-full border-[var(--oo-ink)] bg-[var(--oo-ink)]' : 'rounded-full border-[var(--oo-ink)] bg-[var(--oo-page)]',
              )}
            />
            <span className="oo-wrap min-w-0 text-[12px] leading-4 text-[var(--oo-ink-2)]">{m.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function usePreview(text: string): { data: PreviewAnswer | null; busy: boolean } {
  const [data, setData] = useState<PreviewAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = text.trim();
    if (t === '') {
      setData(null);
      return;
    }
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      setBusy(true);
      op<PreviewAnswer>('people.preview', { text: t }, { quiet: true, signal: c.signal })
        .then((d) => setData(d))
        .catch(() => undefined)
        .finally(() => setBusy(false));
    }, 350);
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [text]);
  return { data, busy };
}

function Preview({ data }: { data: PreviewAnswer }): React.JSX.Element {
  return (
    <div className="oo-panel min-w-0 overflow-hidden">
      <div className="flex items-center gap-3 border-b border-[var(--oo-line)] px-3 py-2 text-[12px]">
        <span className="font-medium text-[var(--oo-ink)]">{plural(data.people.length, 'person', 'people')} to add</span>
        {data.skipped.length > 0 && <span className="text-[var(--oo-warn)]">{num(data.skipped.length)} skipped</span>}
      </div>
      <ul className="oo-scroll max-h-[264px] overflow-y-auto">
        {data.people.map((p, i) => (
          <li key={p.email !== '' ? p.email : 'row' + i} className="oo-row-in grid grid-cols-[22px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2.5 border-b border-[var(--oo-hair)] px-3 py-1.5 text-[13px] last:border-b-0">
            <Avatar name={p.name || p.email} size={22} />
            <span className="min-w-0 truncate">
              <span className="font-medium">{p.name || p.email}</span>
              {p.company !== '' && <span className="text-[var(--oo-muted)]">{`, ${p.company}`}</span>}
            </span>
            <span className="min-w-0 truncate text-[12px] text-[var(--oo-ink-2)]">{p.email}</span>
          </li>
        ))}
        {data.skipped.map((s, i) => (
          <li key={'s' + i} className="grid grid-cols-[22px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2.5 border-b border-[var(--oo-hair)] bg-[var(--oo-sunk)] px-3 py-1.5 text-[13px] last:border-b-0">
            <span aria-hidden className="mx-auto size-1.5 rounded-full bg-[var(--oo-warn)]" />
            <span className="min-w-0 truncate text-[var(--oo-ink-2)]">{s.email !== '' ? s.email : `Line ${s.row}`}</span>
            <span className="oo-wrap min-w-0 text-[12px] text-[var(--oo-warn)]">{s.reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NewOutreachPage(_: PageProps): React.JSX.Element {
  const settings = useOp<Settings>('settings.get', {}, ['settings'], { name: 'settings.get', keep: true });
  const s = settings.data;
  const [goal, setGoal] = useState('');
  const [website, setWebsite] = useState('');
  const [link, setLink] = useState(false);
  const [mode, setMode] = useState<'paste' | 'find'>('paste');
  const [text, setText] = useState('');
  const [who, setWho] = useState('');
  const [count, setCount] = useState<'5' | '10' | '25'>('10');
  // The lead target the autopilot works towards (5 to 1000).
  const [target, setTarget] = useState('50');
  // A number clamps to 5 to 1000 (0 is 5); only an empty field keeps the default 50.
  const leads = target === '' ? 50 : Math.min(1000, Math.max(5, Number(target)));
  const [busy, setBusy] = useState<'start' | 'draft' | null>(null);
  const [review, setReview] = useState<boolean | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const preview = usePreview(mode === 'paste' ? text : '');
  const reviewOn = review ?? s?.review_before_send ?? true;

  const people = mode === 'paste' ? (preview.data?.people.length ?? 0) : Number(count);
  const ready = goal.trim() !== '' && (mode === 'paste' ? people > 0 : who.trim() !== '');
  const followups = s?.followups ?? 2;
  const wait = s?.wait_days ?? 4;
  const about = goal.trim() !== '';
  const stateOf = (n: number): StepState => {
    const at = !about ? 1 : !ready ? 2 : 3;
    return n < at ? 'done' : n === at ? 'now' : 'next';
  };

  const create = async (start: boolean): Promise<void> => {
    setBusy(start ? 'start' : 'draft');
    const made = await act([], async () => {
      const r = await op<{ outreach: Outreach }>('outreach.create', { goal: goal.trim(), website: website.trim() || undefined, audience: mode === 'find' ? who.trim() : undefined, lead_target: leads });
      const id = r.outreach.id;
      if (mode === 'paste' && text.trim() !== '') await op<AddAnswer>('people.add', { outreach: id, text: text.trim() });
      // Finding people starts the outreach itself; a pasted list starts here.
      if (mode === 'find' && start) await op('people.find', { outreach: id, audience: who.trim(), count: Number(count) });
      else if (start) await op('outreach.start', { outreach: id });
      return id;
    }, ['outreaches', 'people']);
    setBusy(null);
    if (made !== null) navigate('/outreach/' + made);
  };

  return (
    <>
      <PageHeader title="New outreach" back="#/" />
      <PageBody className="max-w-[760px]">
        <div className="flex flex-col pt-2">
          <Step n={1} title="What are you reaching out about?" state={stateOf(1)}>
            <Textarea value={goal} minRows={4} maxRows={14} autoFocus aria-label="What are you reaching out about?" placeholder="Who you are, the offer or the ask, any link" onChange={(e) => setGoal(e.target.value)} />
            {link ? (
              <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" aria-label="Website for your AI agent to read" autoFocus />
            ) : (
              <span>
                <LinkButton onClick={() => setLink(true)}>
                  <Link2 size={13} aria-hidden />
                  Add a link
                </LinkButton>
              </span>
            )}
          </Step>
          <Step n={2} title="Who should get it?" state={stateOf(2)}>
            <Segmented
              label="How to add people"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'paste', label: 'Add people', icon: UserPlus },
                { value: 'find', label: 'Find people', icon: Sparkle, title: 'Let your AI agent find people' },
              ]}
            />
            {mode === 'paste' ? (
              <>
                <Textarea value={text} minRows={6} maxRows={16} aria-label="People" placeholder={'aiko@acme.co.jp\nKenji Sato <kenji@tokai.jp>\nMaya Lin, maya@ledgerly.com, Ledgerly, CTO'} onChange={(e) => setText(e.target.value)} className="oo-mono text-[12px]" />
                <div className="flex flex-wrap items-center gap-2">
                  <Button icon={Upload} onClick={() => file.current?.click()}>
                    Import CSV
                  </Button>
                  {preview.busy && <span className="text-[12px] text-[var(--oo-muted)]">Checking</span>}
                  <input
                    ref={file}
                    type="file"
                    accept=".csv,text/csv,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f === undefined) return;
                      void f.text().then((t) => setText((cur) => (cur.trim() === '' ? t : cur.replace(/\s+$/, '') + '\n' + t)));
                    }}
                  />
                </div>
                {preview.data !== null && <Preview data={preview.data} />}
              </>
            ) : (
              <>
                <Textarea value={who} minRows={3} aria-label="Who should it find?" placeholder="Who should it find?" onChange={(e) => setWho(e.target.value)} />
                <div className="flex items-center gap-3">
                  <span className="text-[12px] text-[var(--oo-ink-2)]">How many</span>
                  <ChipPicker label="How many" options={[{ value: '5', label: '5' }, { value: '10', label: '10' }, { value: '25', label: '25' }]} value={count} onChange={setCount} />
                </div>
              </>
            )}
          </Step>
          <Step n={3} title="Start" state={stateOf(3)} last>
            <Plan find={mode === 'find'} review={reviewOn} followups={followups} wait={wait} />
            <label className="flex w-fit items-center gap-2.5 text-[13px]">
              <Input value={target} inputMode="numeric" aria-label="How many leads" data-oo-lead-target="" onChange={(e) => setTarget(e.target.value.replace(/[^\d]/g, '').slice(0, 4))} onBlur={() => setTarget(String(leads))} className="oo-mono oo-num w-20 text-right" />
              How many leads
            </label>
            <label className="flex w-fit items-center gap-2.5 text-[13px]">
              <Toggle
                checked={reviewOn}
                label="Review emails before sending"
                onChange={(v) => {
                  setReview(v);
                  void act([], () => op('settings.update', { review_before_send: v }), ['settings']);
                }}
              />
              Review emails before sending
            </label>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button variant="primary" size="lg" icon={Play} disabled={!ready || busy !== null} busy={busy === 'start'} onClick={() => void create(true)}>
                Start outreach
              </Button>
              <Button variant="ghost" disabled={goal.trim() === '' || busy !== null} busy={busy === 'draft'} onClick={() => void create(false)}>
                Save as draft
              </Button>
            </div>
          </Step>
        </div>
      </PageBody>
    </>
  );
}
