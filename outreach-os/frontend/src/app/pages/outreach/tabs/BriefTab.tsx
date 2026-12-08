/**
 * Brief (OUTREACH_PAGE.md tab 4): what your AI agent works from when it
 * researches and writes, every field saved as it is left (brief.update), and
 * beside it the shape of a first email for a sample person, built from the
 * fields (never a model call).
 *
 * On top (AUTOPILOT.md A2, A4): the sample email every first email follows,
 * written by your AI agent with the plan, editable, with Rewrite; and the
 * files the emails carry.
 */
import { useEffect, useState } from 'react';
import { Ban, Sparkle } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { AskAgent } from '../../../components/agent.tsx';
import { Field, Input, Segmented, Select, Skeleton, Textarea } from '../../../components/ui.tsx';
import { op } from '../../../lib/api.ts';
import { act, reshape, useOp } from '../../../lib/live.ts';
import type { Brief, Outreach, PeopleList, PersonDetail, PersonRow, Tone } from '../../../lib/types.ts';
import { AttachmentsBlock } from './Attachments.tsx';
import { ListInput, PAGE_READS } from './shared.tsx';

const VIEW = 'brief.get';
const LANGUAGES = ['auto', 'English', 'Japanese', 'German', 'French', 'Spanish', 'Portuguese', 'Italian', 'Dutch', 'Chinese', 'Korean'];

type Fields = Partial<Pick<Brief, 'goal' | 'website' | 'offer' | 'proof_points' | 'call_to_action' | 'tone' | 'language' | 'length' | 'must_mention' | 'never_say' | 'sample_subject' | 'sample_email' | 'sender_name' | 'signature'>>;

/** brief.update takes each field as its own param (a list as a JSON list). */
function save(o: Outreach, fields: Fields): Promise<unknown> {
  const params: Record<string, string> = { outreach: o.id };
  for (const [k, v] of Object.entries(fields)) params[k] = Array.isArray(v) ? JSON.stringify(v) : String(v);
  return act([reshape(VIEW, (d) => ({ brief: { ...(d as { brief: Brief }).brief, ...fields } }))], () => op('brief.update', params), PAGE_READS);
}

/** A text field saved when it is left (or Enter on one line). */
function TextField({ value, onSave, label, placeholder, multiline = false, rows = 3 }: { value: string; onSave: (v: string) => void; label: string; placeholder?: string | undefined; multiline?: boolean | undefined; rows?: number | undefined }): React.JSX.Element {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  const commit = (): void => {
    if (t !== value) onSave(t);
  };
  return multiline ? (
    <Textarea value={t} minRows={rows} maxRows={16} aria-label={label} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onBlur={commit} />
  ) : (
    <Input value={t} aria-label={label} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
  );
}

/** The sample email: subject and body, who wrote it, Rewrite; the attachments under it. */
function SampleEmail({ o, b, set }: { o: Outreach; b: Brief; set: (f: Fields) => void }): React.JSX.Element {
  const empty = b.sample_email === '' && b.sample_subject === '';
  return (
    <section aria-label="Sample email" data-oo-sample-email="" className="oo-panel flex min-w-0 flex-col gap-3 p-4">
      <header className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2">
        <h2 className="text-[13px] font-semibold">Sample email</h2>
        {b.sample_by === 'agent' && (
          <span data-oo-sample-by="agent" className="oo-mono inline-flex h-[22px] items-center gap-1 rounded-[4px] border border-[var(--oo-line)] px-1.5 text-[11px] uppercase tracking-[0.04em] text-[var(--oo-ink-2)]">
            <Sparkle size={11} aria-hidden />
            Drafted by your AI agent
          </span>
        )}
        {b.sample_by === 'you' && (
          <span data-oo-sample-by="you" className="oo-mono inline-flex h-[22px] items-center rounded-[4px] border border-[var(--oo-line)] px-1.5 text-[11px] uppercase tracking-[0.04em] text-[var(--oo-muted)]">
            Edited by you
          </span>
        )}
        <AskAgent label={empty ? 'Write the sample email' : 'Rewrite'} variant={empty ? 'primary' : 'default'} state={o.agent.plan_outreach} onAsk={() => op('plans.request', { outreach: o.id, scope: 'sample_email' })} reads={PAGE_READS} className="ml-auto" />
      </header>
      <TextField value={b.sample_subject} label="Sample email subject" placeholder="Subject" onSave={(v) => set({ sample_subject: v })} />
      <TextField value={b.sample_email} label="Sample email text" multiline rows={8} placeholder={'Hi {first_name},\n\n{hook}'} onSave={(v) => set({ sample_email: v })} />
      <div className="border-t border-[var(--oo-hair)] pt-3">
        <AttachmentsBlock o={o} />
      </div>
    </section>
  );
}

type Lead = { first: string; last: string; name: string; company: string; role: string; hook: string };

const PLACEHOLDER = /\{(first_name|last_name|name|company|role|hook)\}/g;

/** The sample text with each placeholder filled from the lead (highlighted), or kept visible when the lead has no value. */
function Filled({ text, lead }: { text: string; lead: Lead }): React.JSX.Element {
  const value: Record<string, string> = { first_name: lead.first, last_name: lead.last, name: lead.name, company: lead.company, role: lead.role, hook: lead.hook };
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(PLACEHOLDER)) {
    const i = m.index ?? 0;
    if (i > at) parts.push(text.slice(at, i));
    const v = value[m[1] ?? ''] ?? '';
    parts.push(
      v !== '' ? (
        <mark key={i} data-oo-filled={m[1]} className="rounded-[2px] bg-[var(--oo-a-soft)] text-[var(--oo-ink)] [box-decoration-break:clone]">
          {v}
        </mark>
      ) : (
        <span key={i} data-oo-unfilled={m[1]} className="oo-mono text-[12px] text-[var(--oo-muted)]">
          {m[0]}
        </span>
      ),
    );
    at = i + m[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

function leadOf(row: PersonRow | null, hook: string): Lead {
  const name = row !== null && row.name !== '' ? row.name : row !== null ? row.email : 'Aiko Tanaka';
  const words = name.split(/\s+/).filter((w) => w !== '');
  return { first: words[0] ?? name, last: words.slice(1).join(' '), name, company: row?.company ?? 'Kestrel Freight', role: row?.role ?? '', hook };
}

/** The preview for a lead with research: their hook fills {hook}. */
function PreviewFor({ b, row }: { b: Brief; row: PersonRow }): React.JSX.Element {
  const one = useOp<PersonDetail>('people.get', { person: row.id }, ['people'], { name: 'brief.sample.person' });
  return <Preview b={b} lead={leadOf(row, one.data?.research.hook ?? '')} />;
}

/** The sample email as a real lead gets it, in the brief's rows: subject, the email, sign-off. */
function Preview({ b, lead }: { b: Brief; lead: Lead }): React.JSX.Element {
  const sender = b.sender_name !== '' ? b.sender_name : b.global.sender_name;
  const signature = b.signature !== '' ? b.signature : b.global.signature;
  const Block = ({ k, children, faint = false }: { k: string; children: React.ReactNode; faint?: boolean }): React.JSX.Element => (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3">
      <span className="oo-label pt-0.5">{k}</span>
      <div className={cn('oo-wrap min-w-0 text-[13px] leading-[19px]', faint ? 'text-[var(--oo-muted)]' : 'text-[var(--oo-ink)]')}>{children}</div>
    </div>
  );
  const bar = (w: string): React.JSX.Element => <span className="mt-1.5 block h-2 rounded-full bg-[var(--oo-active)]" style={{ width: w }} />;
  return (
    <section aria-label="First email preview" data-oo-brief-preview="" className="oo-panel flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {[`${b.length === 'short' ? 'Short' : 'Medium'}, under ${b.words.first} words`, ...(b.tone !== '' ? [b.tone.charAt(0).toUpperCase() + b.tone.slice(1)] : []), b.language === 'auto' ? 'Their language' : b.language].map((x) => (
          <span key={x} className="inline-flex h-[22px] items-center rounded-[4px] border border-[var(--oo-line)] px-1.5 text-[12px] text-[var(--oo-ink-2)]">
            {x}
          </span>
        ))}
      </div>
      <Block k="Subject">{b.sample_subject !== '' ? <Filled text={b.sample_subject} lead={lead} /> : bar('60%')}</Block>
      <Block k="Greeting">{`Hi ${lead.first},`}</Block>
      <Block k="Hook" faint>
        <span className="inline-flex items-center gap-1.5">
          <Sparkle size={12} aria-hidden />
          {bar('180px')}
        </span>
      </Block>
      <Block k="Offer">{b.offer !== '' ? b.offer : bar('80%')}</Block>
      {b.proof_points.length > 0 && <Block k="Proof">{b.proof_points[0]}</Block>}
      {b.must_mention.length > 0 && (
        <Block k="Mention">
          <span className="flex flex-wrap gap-1">
            {b.must_mention.map((m) => (
              <span key={m} className="rounded-[4px] bg-[var(--oo-a-soft)] px-1.5 text-[12px] text-[var(--oo-a)]">
                {m}
              </span>
            ))}
          </span>
        </Block>
      )}
      <Block k="Ask">{b.call_to_action !== '' ? b.call_to_action : bar('50%')}</Block>
      <Block k="Email">
        <span className="whitespace-pre-line">{b.sample_email !== '' ? <Filled text={b.sample_email} lead={lead} /> : bar('80%')}</span>
      </Block>
      <Block k="Sign-off">
        <span className="whitespace-pre-line">{signature !== '' ? signature : sender !== '' ? sender : bar('40%')}</span>
      </Block>
      {b.never_say.length > 0 && (
        <Block k="Never" faint>
          <span className="flex flex-wrap gap-1">
            {b.never_say.map((m) => (
              <span key={m} className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--oo-line)] px-1.5 text-[12px]">
                <Ban size={11} aria-label="Never" className="shrink-0 text-[var(--oo-muted)]" />
                {m}
              </span>
            ))}
          </span>
        </Block>
      )}
    </section>
  );
}

export function BriefTab({ o }: { o: Outreach }): React.JSX.Element {
  const live = useOp<{ brief: Brief }>('brief.get', { outreach: o.id }, ['outreaches'], { name: VIEW, keep: true });
  const one = useOp<PeopleList>('people.list', { outreach: o.id, limit: 1 }, ['people'], { name: 'brief.sample' });
  const b = live.data?.brief ?? null;
  if (b === null) return <Skeleton className="h-96 w-full" />;
  const row = one.data?.people[0] ?? null;
  const set = (fields: Fields): void => void save(o, fields);
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--oo-gap)] @5xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <section aria-label="Brief" data-oo-brief="" className="oo-panel flex min-w-0 flex-col gap-4 p-4 @5xl:col-span-2">
        <Field label="Goal">
          <TextField value={b.goal} label="Goal" multiline rows={3} onSave={(v) => v.trim() !== '' && set({ goal: v })} />
        </Field>
        <Field label="Offer">
          <TextField value={b.offer} label="Offer" multiline rows={2} placeholder="Route planning that cuts empty miles" onSave={(v) => set({ offer: v })} />
        </Field>
        <Field label="Proof points">
          <ListInput value={b.proof_points} label="Proof points" placeholder="Kestrel Freight cut empty miles by 18%" onChange={(v) => set({ proof_points: v })} />
        </Field>
        <Field label="Call to action">
          <TextField value={b.call_to_action} label="Call to action" placeholder="A 20 minute call next week" onSave={(v) => set({ call_to_action: v })} />
        </Field>
        <div className="flex min-w-0 flex-wrap gap-4">
          <Field label="Tone" className="shrink-0">
            <Segmented
              size="sm"
              label="Tone"
              value={b.tone as Tone}
              onChange={(v) => set({ tone: v })}
              options={[
                { value: 'warm', label: 'Warm' },
                { value: 'direct', label: 'Direct' },
                { value: 'formal', label: 'Formal' },
                { value: 'casual', label: 'Casual' },
              ]}
            />
          </Field>
          <Field label="Language" className="min-w-[160px] flex-1">
            <Select value={b.language} aria-label="Language" onChange={(e) => set({ language: e.target.value })}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l === 'auto' ? 'Their language' : l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Length" className="shrink-0">
            <Segmented
              size="sm"
              label="Length"
              value={b.length}
              onChange={(v) => set({ length: v })}
              options={[
                { value: 'short', label: 'Short' },
                { value: 'medium', label: 'Medium' },
              ]}
            />
          </Field>
        </div>
        <Field label="Must mention">
          <ListInput value={b.must_mention} label="Must mention" placeholder="the Osaka route" onChange={(v) => set({ must_mention: v })} />
        </Field>
        <Field label="Never say">
          <ListInput value={b.never_say} label="Never say" placeholder="revolutionary" onChange={(v) => set({ never_say: v })} />
        </Field>
        <div className="grid min-w-0 grid-cols-1 gap-4 @2xl:grid-cols-2">
          <Field label="Sender name">
            <TextField value={b.sender_name} label="Sender name" placeholder={b.global.sender_name !== '' ? b.global.sender_name : 'Your name'} onSave={(v) => set({ sender_name: v })} />
          </Field>
          <Field label="Website">
            <TextField value={b.website} label="Website" placeholder="https://" onSave={(v) => set({ website: v })} />
          </Field>
        </div>
        <Field label="Signature">
          <TextField value={b.signature} label="Signature" multiline rows={2} placeholder={b.global.signature !== '' ? b.global.signature : 'Your name, your company'} onSave={(v) => set({ signature: v })} />
        </Field>
      </section>
      <SampleEmail o={o} b={b} set={set} />
      <div className="@5xl:sticky @5xl:top-[72px]">{row !== null ? <PreviewFor b={b} row={row} /> : <Preview b={b} lead={leadOf(null, '')} />}</div>
    </div>
  );
}
