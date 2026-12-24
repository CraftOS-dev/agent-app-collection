/**
 * Food safety on a paired kitchen screen (no device kind of its own): a
 * "Safety" button for the kitchen's top bar, shown once a cook switched in
 * with their PIN, with a badge for what is due or late, opening a full
 * screen panel with Today and the checklist run. The kitchen module mounts
 * <SafetyButton /> in its top bar; nothing else is needed.
 */
import { useState } from 'react';
import { ArrowLeft, ShieldCheck, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn } from '../../../kit/index.ts';
import { can, useStaff, useWho } from '../../lib/auth.tsx';
import { t, tn } from '../../lib/i18n.ts';
import { IconButton } from '../ui.tsx';
import { useSafetyToday } from './bits.tsx';
import { RunView } from './RunView.tsx';
import { TodayView } from './TodayView.tsx';

export function SafetyPanel({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [run, setRun] = useState('');
  const [title, setTitle] = useState('');
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('safety.title')} className="ro-device ro-fade fixed inset-0 z-[65] flex flex-col bg-[var(--ro-page)] text-[var(--ro-ink)]" style={{ fontFamily: 'var(--ro-font)' }}>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--ro-line)] px-3">
        {run !== '' ? <IconButton icon={ArrowLeft} label={t('ui.back')} size={44} onClick={() => setRun('')} /> : <ShieldCheck size={18} aria-hidden className="ms-2" />}
        <h2 className="ro-wrap min-w-0 flex-1 text-[16px] font-semibold">{run !== '' && title !== '' ? title : t('safety.title')}</h2>
        <IconButton icon={X} label={t('ui.close')} size={44} onClick={onClose} />
      </header>
      <main className="ro-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3 md:px-5">
        <div className="mx-auto w-full max-w-[1100px]">{run !== '' ? <RunView key={run} runId={run} onRun={(r) => setTitle(r.name)} /> : <TodayView onOpenRun={(id) => setRun(id)} />}</div>
      </main>
    </div>,
    document.body,
  );
}

function Badge(): React.JSX.Element | null {
  const live = useSafetyToday({ minGap: 5000 });
  const c = live.data?.counts;
  if (c === undefined) return null;
  const n = c.late + c.temps_late + c.due + c.temps_due;
  if (n === 0) return null;
  const bad = c.late + c.temps_late > 0;
  return <span title={tn('safety.device.badge', n)} className={cn('ro-mono ro-num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10.5px] font-semibold', bad ? 'bg-[var(--ro-bad)] text-[var(--ro-page)]' : 'bg-[var(--ro-warn)] text-[var(--ro-page)]')}>{n > 99 ? '99+' : n}</span>;
}

/** The kitchen top bar's Safety button (only while someone who may do safety checks is switched in). */
export function SafetyButton({ className }: { className?: string | undefined }): React.JSX.Element | null {
  const staff = useStaff();
  const who = useWho();
  const [open, setOpen] = useState(false);
  if (staff === null || !can(who, 'safety', 'view')) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('safety.device.button')} className={cn('ro-focus ro-tap inline-flex h-11 items-center gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 text-[14px] font-medium transition-colors hover:bg-[var(--ro-hover)]', className)}>
        <ShieldCheck size={16} aria-hidden />
        <span className="max-sm:hidden">{t('safety.device.button')}</span>
        <Badge />
      </button>
      {open && <SafetyPanel onClose={() => setOpen(false)} />}
    </>
  );
}
