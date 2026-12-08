/**
 * Stock on a paired kitchen screen (no device kind of its own): a "Stock"
 * button for the station's top bar, beside Safety, shown once a person who
 * may log waste switched in with their PIN (kitchen edit or stock edit; the
 * stock operations need a person), opening a full screen panel sized for
 * touch with three jobs: log waste, count (the open counts, line by line;
 * posting stays with stock editors) and today's prep list (Done per batch).
 */
import { useState } from 'react';
import { ArrowLeft, ClipboardList, ListChecks, Package, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, IconButton, LoadError, Loading, Segmented, Tag } from '../ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useStaff, useWho } from '../../lib/auth.tsx';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { WasteForm } from '../../pages/stock/Waste.tsx';
import { PrepRow } from '../../pages/stock/Prep.tsx';
import { CountRow } from '../../pages/stock/Counts.tsx';
import type { CountFull, CountSummary, PrepAnswer } from './types.ts';

type Job = 'waste' | 'count' | 'prep';

function Prep({ outlet }: { outlet: string }): React.JSX.Element {
  const live = useOp<PrepAnswer>('prep.today', { outlet }, ['prep_lists', 'stock_levels', 'stock_items', 'recipes'], { keep: true, minGap: 2000 });
  const [busy, setBusy] = useState(false);
  const d = live.data;
  if (d === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  if (d.lines.length === 0) return <Empty icon={ListChecks} title={t('stock.prep.none')} />;
  const make = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('prep.make', { outlet });
      changed('prep_lists');
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      {!d.saved && (
        <div className="flex justify-end">
          <Button variant="primary" icon={ListChecks} busy={busy} onClick={() => void make()} className="h-12 px-5 text-[15px]">
            {t('stock.prep.make')}
          </Button>
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {d.lines.map((l) => (
          <PrepRow key={l.stock_item} list={d.id} line={l} hands={d.saved} />
        ))}
      </ul>
    </div>
  );
}

function CountSheet({ id }: { id: string }): React.JSX.Element {
  const live = useOp<CountFull>('counts.get', { count: id }, ['counts'], { minGap: 4000 });
  const c = live.data;
  if (c === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  const counted = c.lines.filter((l) => l.counted !== null).length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="ro-num text-[15px]">{t('stock.cnt.counted_of', { n: counted, of: c.lines.length })}</span>
        <div className="h-1.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-[var(--ro-sunk)]">
          <div className="h-full rounded-full bg-[var(--ro-ink)] transition-[width] duration-200" style={{ width: (c.lines.length > 0 ? (counted / c.lines.length) * 100 : 0) + '%' }} />
        </div>
      </div>
      <ul className="flex flex-col gap-2">
        {c.lines.map((l) => (
          <CountRow key={l.stock_item} count={id} line={l} open={c.status === 'open'} hidden={c.hidden} />
        ))}
      </ul>
    </div>
  );
}

function Counts({ outlet, open, onOpen }: { outlet: string; open: string; onOpen: (id: string, name: string) => void }): React.JSX.Element {
  const live = useOp<{ counts: CountSummary[] }>('counts.list', { outlet, status: 'open' }, ['counts'], { keep: true });
  if (open !== '') return <CountSheet id={open} />;
  const list = live.data?.counts ?? null;
  if (list === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  if (list.length === 0) return <Empty icon={ClipboardList} title={t('stock.cnt.none_open')} />;
  return (
    <ul className="flex flex-col gap-2">
      {list.map((c) => (
        <li key={c.id}>
          <button type="button" onClick={() => onOpen(c.id, c.name)} className="ro-focus ro-panel flex min-h-14 w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-start transition-colors hover:bg-[var(--ro-hover)]">
            <ClipboardList size={18} aria-hidden className="shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="ro-wrap block text-[15px] font-medium">{c.name}</span>
              <span className="block text-[12px] text-[var(--ro-muted)]">{[c.started_by, ago(c.created)].filter((x) => x !== '').join(' · ')}</span>
            </span>
            {c.blind && <Tag tone="faint">{t('stock.cnt.blind')}</Tag>}
            <span className="ro-num text-[13px] text-[var(--ro-ink-2)]">{t('stock.cnt.counted_of', { n: c.counted, of: c.items })}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function StockPanel({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const [job, setJob] = useState<Job>('waste');
  const [count, setCount] = useState<{ id: string; name: string } | null>(null);
  const title = job === 'count' && count !== null ? count.name : t('stock.title');
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('stock.title')} className="ro-device ro-fade fixed inset-0 z-[65] flex flex-col bg-[var(--ro-page)] text-[var(--ro-ink)]" style={{ fontFamily: 'var(--ro-font)' }}>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--ro-line)] px-3">
        {job === 'count' && count !== null ? <IconButton icon={ArrowLeft} label={t('ui.back')} size={44} onClick={() => setCount(null)} /> : <Package size={18} aria-hidden className="ms-2" />}
        <h2 className="ro-wrap min-w-0 flex-1 text-[16px] font-semibold">{title}</h2>
        <IconButton icon={X} label={t('ui.close')} size={44} onClick={onClose} />
      </header>
      <div className="shrink-0 border-b border-[var(--ro-line)] px-3 py-2">
        <Segmented<Job>
          value={job}
          onChange={(v) => (setJob(v), setCount(null))}
          label={t('stock.title')}
          options={[
            { value: 'waste', label: t('stock.nav.waste') },
            { value: 'count', label: t('stock.cnt.title') },
            { value: 'prep', label: t('stock.nav.prep') },
          ]}
        />
      </div>
      <main className="ro-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3 md:px-5">
        <div className="mx-auto w-full max-w-[860px]">
          {job === 'waste' && <WasteForm outlet={outlet} />}
          {job === 'count' && <Counts outlet={outlet} open={count?.id ?? ''} onOpen={(id, name) => setCount({ id, name })} />}
          {job === 'prep' && <Prep outlet={outlet} />}
        </div>
      </main>
    </div>,
    document.body,
  );
}

/** The kitchen top bar's Stock button (only while someone who may log waste is switched in). */
export function StockButton({ className }: { className?: string | undefined }): React.JSX.Element | null {
  const staff = useStaff();
  const who = useWho();
  const [open, setOpen] = useState(false);
  if (staff === null || !(can(who, 'kitchen', 'edit') || can(who, 'stock', 'edit'))) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('stock.title')} className={cn('ro-focus ro-tap inline-flex h-11 cursor-pointer items-center gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 text-[14px] font-medium transition-colors hover:bg-[var(--ro-hover)]', className)}>
        <Package size={16} aria-hidden />
        <span className="max-sm:hidden">{t('stock.title')}</span>
      </button>
      {open && <StockPanel onClose={() => setOpen(false)} />}
    </>
  );
}
