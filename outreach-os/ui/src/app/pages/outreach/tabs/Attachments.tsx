/**
 * Attachments (AUTOPILOT.md A4): files sent with the outreach's emails. A
 * drop zone (or Add files), and each file with its name, size, which emails
 * carry it (First email, Every email, Answers) and remove. The chips show
 * them on Review cards.
 */
import { useRef, useState } from 'react';
import { FileText, Paperclip, Upload, X } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { IconButton, Segmented, toast } from '../../../components/ui.tsx';
import { op, opForm, toOpError } from '../../../lib/api.ts';
import { act, changed, reshape, useOp } from '../../../lib/live.ts';
import type { Attachment, AttachmentsList, Outreach } from '../../../lib/types.ts';

const VIEW = 'attachments.list';
const READS = ['attachments', 'outreaches'];

function useList(outreach: string): AttachmentsList | null {
  return useOp<AttachmentsList>('attachments.list', { outreach }, READS, { name: VIEW, keep: true }).data;
}

export function useAttachments(outreach: string): Attachment[] {
  return useList(outreach)?.attachments ?? [];
}

/** The files an email carries: the first email, a follow-up, or an answer. */
export function carried(list: Attachment[], kind: 'step' | 'answer', step: number): Attachment[] {
  return list.filter((a) => (kind === 'answer' ? a.attach_to === 'answers' : a.attach_to === 'all' || (a.attach_to === 'first' && step === 0)));
}

/** Attachment chips (Review cards, the email preview). */
export function AttachmentChips({ list }: { list: Attachment[] }): React.JSX.Element | null {
  if (list.length === 0) return null;
  return (
    <span data-oo-attachment-chips="" className="flex min-w-0 flex-wrap gap-1.5">
      {list.map((a) => (
        <span key={a.id} className="inline-flex h-[24px] min-w-0 max-w-full items-center gap-1.5 rounded-[4px] border border-[var(--oo-line)] bg-[var(--oo-raised)] px-1.5 text-[12px] text-[var(--oo-ink)]">
          <Paperclip size={12} aria-hidden className="shrink-0 text-[var(--oo-muted)]" />
          <span className="truncate">{a.name}</span>
          <span className="oo-mono oo-num shrink-0 text-[var(--oo-muted)]">{a.size_text}</span>
        </span>
      ))}
    </span>
  );
}

function Row({ a }: { a: Attachment }): React.JSX.Element {
  const set = (attach_to: Attachment['attach_to']): void =>
    void act([reshape(VIEW, (d) => ({ ...(d as AttachmentsList), attachments: (d as AttachmentsList).attachments.map((x) => (x.id === a.id ? { ...x, attach_to } : x)) }))], () => op('attachments.update', { attachment: a.id, attach_to }), READS);
  const remove = (): void => void act([reshape(VIEW, (d) => ({ ...(d as AttachmentsList), attachments: (d as AttachmentsList).attachments.filter((x) => x.id !== a.id) }))], () => op('attachments.remove', { attachment: a.id }), READS);
  return (
    <li data-oo-attachment={a.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[var(--oo-hair)] py-2 last:border-b-0">
      <FileText size={15} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--oo-muted)]" />
      <span className="oo-wrap min-w-0 flex-1 text-[13px] text-[var(--oo-ink)]">{a.name}</span>
      <span className="oo-mono oo-num shrink-0 text-[12px] text-[var(--oo-muted)]">{a.size_text}</span>
      <Segmented
        size="sm"
        label={`Emails that carry ${a.name}`}
        value={a.attach_to}
        onChange={set}
        options={[
          { value: 'first', label: 'First email' },
          { value: 'all', label: 'Every email' },
          { value: 'answers', label: 'Answers' },
        ]}
      />
      <IconButton icon={X} label={`Remove ${a.name}`} size={28} onClick={remove} />
    </li>
  );
}

export function AttachmentsBlock({ o }: { o: Outreach }): React.JSX.Element {
  const data = useList(o.id);
  const list = data?.attachments ?? [];
  const accept = (data?.limits.types ?? []).map((t) => '.' + t).join(',');
  const input = useRef<HTMLInputElement | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const add = (files: File[]): void => {
    if (files.length === 0) return;
    setBusy(true);
    void (async () => {
      for (const f of files) {
        try {
          await opForm('attachments.add', { outreach: o.id }, { file: f }, { quiet: true });
        } catch (e) {
          toast.error(toOpError(e).message);
        }
      }
    })()
      .then(() => changed(...READS))
      .finally(() => setBusy(false));
  };
  return (
    <section aria-label="Attachments" data-oo-attachments="" className="flex min-w-0 flex-col gap-2">
      <span className="text-[12px] font-medium text-[var(--oo-ink-2)]">Attachments</span>
      {list.length > 0 && (
        <ul className="flex min-w-0 flex-col rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] bg-[var(--oo-raised)] px-3">
          {list.map((a) => (
            <Row key={a.id} a={a} />
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add([...e.dataTransfer.files]);
        }}
        disabled={busy}
        className={cn('oo-focus flex min-h-14 w-full items-center justify-center gap-2 rounded-[var(--oo-radius-sm)] border border-dashed px-3 py-3 text-[13px] transition-colors duration-150', over ? 'border-[var(--oo-ink-2)] bg-[var(--oo-active)]' : 'border-[var(--oo-line-2)] text-[var(--oo-ink-2)] hover:bg-[var(--oo-hover)]')}
      >
        <Upload size={14} aria-hidden />
        {busy ? 'Adding' : 'Drop files or choose'}
      </button>
      <input ref={input} type="file" multiple accept={accept} className="hidden" onChange={(e) => (add([...(e.target.files ?? [])]), (e.target.value = ''))} />
    </section>
  );
}
