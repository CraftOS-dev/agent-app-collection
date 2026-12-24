/**
 * "New issue": start blank or from a template. Picking one creates the draft
 * and opens it in the editor.
 */
import { useEffect, useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import { cn, toast } from '../../kit/index.ts';
import { api, errMessage } from '../lib/api.ts';
import { navigate } from '../lib/router.ts';
import type { Template } from '../lib/types.ts';
import { EmailThumb } from './EmailThumb.tsx';
import { Dialog, Skeleton } from './ui.tsx';

/** A tiny drawing of a template's blocks (headings as bars, text as lines). */
export function Outline({ outline, className }: { outline: Template['outline']; className?: string }): React.JSX.Element {
  return (
    <div aria-hidden className={cn('flex h-[116px] flex-col gap-1.5 overflow-hidden rounded-[var(--nl-radius-sm)] bg-[var(--nl-canvas)] px-5 py-4', className)}>
      <div className="flex flex-1 flex-col gap-1.5 rounded-[3px] bg-[var(--nl-page)] px-3 py-2.5 shadow-[var(--nl-shadow)]">
        {(outline ?? []).slice(0, 7).map((b, i) => {
          if (b.type === 'heading') return <span key={i} className="h-2 w-3/5 shrink-0 rounded-sm bg-[var(--nl-ink)] opacity-70" />;
          if (b.type === 'image') return <span key={i} className="h-5 w-full shrink-0 rounded-sm bg-[var(--nl-sunken)]" />;
          if (b.type === 'button') return <span key={i} className="h-2.5 w-1/4 shrink-0 rounded-sm bg-[var(--nl-accent)] opacity-80" />;
          if (b.type === 'divider') return <span key={i} className="h-px w-full shrink-0 bg-[var(--nl-line)]" />;
          if (b.type === 'columns')
            return (
              <span key={i} className="flex shrink-0 gap-1.5">
                <span className="h-4 flex-1 rounded-sm bg-[var(--nl-sunken)]" />
                <span className="h-4 flex-1 rounded-sm bg-[var(--nl-sunken)]" />
              </span>
            );
          return <span key={i} className="h-1 w-full shrink-0 rounded-sm bg-[var(--nl-line)]" />;
        })}
      </div>
    </div>
  );
}

export function NewIssue({ open, onClose }: { open: boolean; onClose: () => void }): React.JSX.Element | null {
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setTemplates(null);
    api
      .templates()
      .then((r) => setTemplates(r.templates))
      .catch(() => setTemplates([]));
  }, [open]);
  const start = async (template?: string): Promise<void> => {
    setBusy(template ?? 'blank');
    try {
      const r = await api.createIssue(template !== undefined ? { template } : {});
      onClose();
      navigate('issue', { id: r.issue.id });
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} title="New issue" width={760}>
      <div className="grid grid-cols-3 gap-3 max-md:grid-cols-2 max-sm:grid-cols-1">
        <button type="button" disabled={busy !== null} onClick={() => void start()} className="nl-focus group flex flex-col gap-2 rounded-[var(--nl-radius)] border border-[var(--nl-line)] p-2 text-left transition hover:border-[var(--nl-ink-2)] hover:shadow-[var(--nl-shadow)] disabled:opacity-60">
          <div className="flex h-[116px] items-center justify-center rounded-[var(--nl-radius-sm)] bg-[var(--nl-canvas)] text-[var(--nl-muted)] group-hover:text-[var(--nl-ink)]">
            <Plus size={26} strokeWidth={1.6} aria-hidden />
          </div>
          <div className="px-1 pb-1">
            <div className="text-[13.5px] font-semibold">{busy === 'blank' ? 'Opening…' : 'Blank'}</div>
          </div>
        </button>
        {templates === null
          ? Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="rounded-[var(--nl-radius)] border border-[var(--nl-hair)] p-2">
                <div className="nl-skeleton h-[116px]" />
                <Skeleton rows={2} className="mt-3 px-1" />
              </div>
            ))
          : templates.map((t) => (
              <button key={t.id} type="button" title={t.about} disabled={busy !== null} onClick={() => void start(t.id)} className="nl-focus group flex flex-col gap-2 rounded-[var(--nl-radius)] border border-[var(--nl-line)] p-2 text-left transition hover:border-[var(--nl-ink-2)] hover:shadow-[var(--nl-shadow)] disabled:opacity-60">
                <EmailThumb t={t} height={116} />
                <div className="min-w-0 px-1 pb-1">
                  <div className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                    <FileText size={13} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
                    <span className="truncate">{busy === t.id ? 'Opening…' : t.name}</span>
                  </div>
                </div>
              </button>
            ))}
      </div>
    </Dialog>
  );
}
