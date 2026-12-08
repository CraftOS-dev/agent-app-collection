/**
 * The 86 board: what is off now and one tap to 86 anything else. The tap
 * brings it back at the end of the trading day; the menu beside it picks 1
 * hour, 4 hours, a time, or until someone puts it back. It works the same
 * in the back office (the Menu place's 86 tab) and on a paired device (a
 * register, handheld or kitchen screen can open it: every op it calls is a
 * device op), and it reads the board live.
 */
import { useMemo, useState } from 'react';
import { Ban, Clock3, MoreHorizontal, RotateCcw, Search } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Empty, Field, Input, LoadError, Loading, Menu, MenuItem, SearchInput, Sheet, SheetHeader, Tag } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { ago, time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';

export interface SixRow {
  id: string;
  item: string;
  option: string;
  name: string;
  until: string;
  back_kind: 'end_of_day' | 'in_1h' | 'in_4h' | 'at' | 'manual';
  reason: string;
  by_kind: string;
  by_name: string;
  since: string;
  ended_at: string;
  ended_kind: string;
  ended_by: string;
}

interface Board {
  active: SixRow[];
  back_today: SixRow[];
  items?: { id: string; name: string; category: string; category_name: string; category_sort: number; sort: number }[] | undefined;
  options?: { id: string; name: string; group: string; group_name: string }[] | undefined;
}

type Back = 'end_of_day' | 'in_1h' | 'in_4h' | 'at' | 'manual';

const READS = ['eighty_six', 'menu_items', 'modifier_options', 'menu_categories'];

/** "Back 04:00", or "Until put back". */
export function backWords(r: { until: string; back_kind: string }): string {
  if (r.until === '' || r.back_kind === 'manual') return t('menu.86.until_back');
  return t('menu.86.back_at', { time: time(r.until) });
}

export function EightySixBoard({ outlet, canEdit = true, className }: { outlet?: string | undefined; canEdit?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const board = useOp<Board>('eighty-six.list', { outlet, with_items: true }, READS, { keep: true, minGap: 2000 });
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [atFor, setAtFor] = useState<{ item?: string | undefined; option?: string | undefined; name: string } | null>(null);
  const [at, setAt] = useState('');

  const off = useMemo(() => new Set((board.data?.active ?? []).map((r) => r.item || r.option)), [board.data]);
  const term = q.trim().toLowerCase();
  const items = useMemo(() => (board.data?.items ?? []).filter((x) => !off.has(x.id) && (term === '' || x.name.toLowerCase().includes(term) || x.category_name.toLowerCase().includes(term))).sort((a, b) => a.category_sort - b.category_sort || a.sort - b.sort || a.name.localeCompare(b.name)), [board.data, off, term]);
  const options = useMemo(() => (term === '' ? [] : (board.data?.options ?? []).filter((x) => !off.has(x.id) && (x.name.toLowerCase().includes(term) || x.group_name.toLowerCase().includes(term)))), [board.data, off, term]);

  const set = async (target: { item?: string | undefined; option?: string | undefined }, back: Back, atText?: string): Promise<void> => {
    const key = target.item ?? target.option ?? '';
    setBusy(key);
    try {
      await op('eighty-six.set', { outlet, ...target, back, ...(atText !== undefined ? { at: atText } : {}) });
      changed(...READS);
    } catch {
      /* the toast says why */
    } finally {
      setBusy(null);
    }
  };
  const clear = async (r: SixRow): Promise<void> => {
    setBusy(r.id);
    try {
      await op('eighty-six.clear', { outlet, ...(r.item !== '' ? { item: r.item } : { option: r.option }) });
      changed(...READS);
    } catch {
      /* the toast says why */
    } finally {
      setBusy(null);
    }
  };

  if (board.error !== null && board.data === null) return <LoadError message={board.error} onRetry={board.reload} />;
  if (board.data === null) return <Loading />;
  const data = board.data;

  const row = (target: { item?: string | undefined; option?: string | undefined }, name: string, sub: string, key: string): React.JSX.Element => (
    <li key={key} className="ro-row flex min-h-11 items-center gap-2 border-t border-[var(--ro-hair)] px-3 py-1.5 first:border-t-0">
      <span className="min-w-0 flex-1">
        <span className="ro-wrap block text-[13px] text-[var(--ro-ink)]">{name}</span>
        {sub !== '' && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{sub}</span>}
      </span>
      {canEdit && (
        <>
          <Button size="sm" icon={Ban} busy={busy === key} onClick={() => void set(target, 'end_of_day')} aria-label={t('menu.86.do_eod', { name })} title={t('menu.86.do_eod', { name })}>
            {t('menu.86.mark_btn')}
          </Button>
          <Menu icon={MoreHorizontal} label={t('menu.86.more', { name })} width={200}>
            {(close) => (
              <>
                <MenuItem icon={Clock3} onClick={() => (close(), void set(target, 'in_1h'))}>{t('menu.86.for_1h')}</MenuItem>
                <MenuItem icon={Clock3} onClick={() => (close(), void set(target, 'in_4h'))}>{t('menu.86.for_4h')}</MenuItem>
                <MenuItem icon={Clock3} onClick={() => (close(), setAt(''), setAtFor({ ...target, name }))}>{t('menu.86.until_time')}</MenuItem>
                <MenuItem icon={Ban} onClick={() => (close(), void set(target, 'manual'))}>{t('menu.86.until_back')}</MenuItem>
              </>
            )}
          </Menu>
        </>
      )}
    </li>
  );

  return (
    <div className={cn('flex min-w-0 flex-col gap-4', className)}>
      <section className="ro-panel min-w-0" aria-label={t('menu.86.now')}>
        <header className="flex min-h-11 items-center gap-2 px-3.5 pt-1">
          
          <span className="ro-label flex-1">{t('menu.86.now')}</span>
          {data.active.length > 0 && <Tag tone="bad">{tn('menu.86.n_items', data.active.length)}</Tag>}
        </header>
        {data.active.length === 0 ? (
          <Empty icon={Ban} title={t('menu.86.none')} className="py-6" />
        ) : (
          <ul className="pb-1">
            {data.active.map((r) => (
              <li key={r.id} className="ro-row flex min-h-11 items-center gap-3 border-t border-[var(--ro-hair)] px-3.5 py-1.5 first:border-t-0">
                <Ban size={14} aria-label={t('menu.tile.off')} className="shrink-0 text-[var(--ro-bad)]" />
                <span className="min-w-0 flex-1">
                  <span className="ro-wrap block text-[13px] font-medium">{r.name}</span>
                  <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{[backWords(r), r.reason, r.by_kind === 'agent' ? t('menu.agent') : r.by_name].filter((x) => x !== '').join(' · ')}</span>
                </span>
                {canEdit && (
                  <Button size="sm" icon={RotateCcw} busy={busy === r.id} onClick={() => void clear(r)}>
                    {t('menu.86.back_on')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit && (
        <section className="ro-panel min-w-0" aria-label={t('menu.86.take_off')}>
          <header className="flex min-h-11 flex-wrap items-center gap-2 px-3.5 pt-2">
            
            <span className="ro-label flex-1">{t('menu.86.take_off')}</span>
            <SearchInput value={q} onChange={setQ} placeholder={t('menu.86.find')} label={t('menu.86.find')} className="w-full sm:w-64" />
          </header>
          {items.length === 0 && options.length === 0 ? (
            <Empty icon={Search} title={term === '' ? t('menu.86.nothing') : t('menu.no_match')} className="py-6" />
          ) : (
            <ul className="ro-scroll max-h-[min(60vh,560px)] overflow-y-auto pb-1">
              {items.map((x) => row({ item: x.id }, x.name, x.category_name, x.id))}
              {options.map((x) => row({ option: x.id }, x.name, x.group_name, x.id))}
            </ul>
          )}
        </section>
      )}

      {data.back_today.length > 0 && (
        <section className="ro-panel min-w-0" aria-label={t('menu.86.back_today')}>
          <header className="flex min-h-11 items-center px-3.5 pt-1">
            
            <span className="ro-label">{t('menu.86.back_today')}</span>
          </header>
          <ul className="pb-1">
            {data.back_today.map((r) => (
              <li key={r.id} className="flex min-h-10 items-center gap-3 border-t border-[var(--ro-hair)] px-3.5 py-1.5 first:border-t-0">
                <span className="ro-wrap min-w-0 flex-1 text-[13px]">{r.name}</span>
                <span className="ro-mono shrink-0 text-[12px] text-[var(--ro-muted)]">{ago(r.ended_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog
        open={atFor !== null}
        onClose={() => setAtFor(null)}
        title={atFor !== null ? t('menu.86.until_time_of', { name: atFor.name }) : ''}
        width={380}
        footer={
          <>
            <Button onClick={() => setAtFor(null)}>{t('ui.cancel')}</Button>
            <Button
              variant="primary"
              icon={Ban}
              disabled={!/^\d{2}:\d{2}$/.test(at)}
              onClick={() => {
                const target = atFor;
                setAtFor(null);
                if (target !== null) void set({ item: target.item, option: target.option }, 'at', at);
              }}
            >
              {t('menu.86.mark_btn')}
            </Button>
          </>
        }
      >
        <Field label={t('menu.86.back_time')}>
          <Input type="time" value={at} onChange={(e) => setAt(e.target.value)} aria-label={t('menu.86.back_time')} autoFocus className="ro-mono w-40" />
        </Field>
      </Dialog>
    </div>
  );
}

/**
 * The 86 board as a quick panel (a sheet at the end edge): the register,
 * handheld and kitchen views open it from their top bar, so cooks and
 * servers 86 from their device without leaving their screen.
 */
export function EightySixPanel({ open, onClose, outlet, canEdit = true }: { open: boolean; onClose: () => void; outlet?: string | undefined; canEdit?: boolean | undefined }): React.JSX.Element | null {
  if (!open) return null;
  return (
    <Sheet open onClose={onClose} label={t('menu.86.panel')} width={520}>
      <SheetHeader title={t('menu.86.panel')} onClose={onClose} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto p-4">
        <EightySixBoard outlet={outlet} canEdit={canEdit} />
      </div>
    </Sheet>
  );
}
