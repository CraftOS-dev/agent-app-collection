/**
 * Counts. The list of counts and "Start count" (all areas or some, blind
 * under More options). One count opens phone first: the sheet in shelf
 * order by storage area, a big field per item with its unit switch, a
 * second unit when a case and some loose ones are counted, decimals for a
 * part (half a bottle). Each line saves as it is typed. Unless the count is
 * blind, what the books expect sits beside it in grey and the difference
 * shows once counted. "Post count" sets the stock to what was counted.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ClipboardList, Plus, Trash2, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, DataTable, Dialog, Disclosure, Empty, Field, IconButton, Input, LoadError, Loading, Notice, PageBody, PageHeader, Row, Tabs, Tag, Toggle, confirmAsk } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { ago } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { DecimalInput, qtyUnit, unitName } from '../../components/stock/bits.tsx';
import type { CountFull, CountLine, CountSummary, ItemsAnswer } from '../../components/stock/types.ts';

const READS = ['counts', 'stock_levels'];

export function CountsPage(): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'stock', 'edit');
  const list = useOp<{ counts: CountSummary[] }>('counts.list', { outlet }, READS, { keep: true });
  const [starting, setStarting] = useState(false);
  const cols: Column<CountSummary>[] = [
    {
      key: 'name',
      label: t('stock.cnt.name'),
      width: 'minmax(160px,2fr)',
      phone: 'title',
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-wrap min-w-0">{r.name}</span>
          {r.blind && <Tag tone="faint">{t('stock.cnt.blind')}</Tag>}
        </span>
      ),
    },
    { key: 'when', label: t('stock.inv.when'), width: '130px', phone: 'sub', render: (r) => ago(r.done_at !== '' ? r.done_at : r.created) },
    { key: 'progress', label: t('stock.cnt.counted'), width: '130px', align: 'right', render: (r) => t('stock.cnt.items_of', { n: r.counted, of: r.items }) },
    { key: 'by', label: t('stock.moves.who'), width: 'minmax(100px,1fr)', hideBelow: 'lg', render: (r) => r.posted_by || r.started_by },
    { key: 'status', label: t('stock.po.status'), width: '100px', phone: 'end', render: (r) => <Tag tone={r.status === 'open' ? 'warn' : r.status === 'done' ? 'good' : 'faint'}>{t('stock.cnt.' + r.status)}</Tag> },
  ];
  return (
    <>
      <PageHeader title={t('stock.nav.counts')}>
        {edit && (
          <Button variant="primary" icon={ClipboardList} onClick={() => setStarting(true)}>
            {t('stock.cnt.start')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        {list.data === null ? (
          list.error !== null ? (
            <LoadError message={list.error} onRetry={list.reload} />
          ) : (
            <Loading />
          )
        ) : (
          <div className="ro-panel">
            <DataTable columns={cols} rows={list.data.counts} rowKey={(r) => r.id} onRowClick={(r) => navigate('/stock/counts/' + r.id)} label={t('stock.nav.counts')} empty={<Empty icon={ClipboardList} title={t('stock.cnt.none')} className="py-10" />} />
          </div>
        )}
      </PageBody>
      {starting && <StartDialog outlet={outlet} onClose={() => setStarting(false)} />}
    </>
  );
}

function StartDialog({ outlet, onClose }: { outlet: string; onClose: () => void }): React.JSX.Element {
  const items = useOp<ItemsAnswer>('stock.items', { outlet }, ['stock_items'], {});
  const [name, setName] = useState('');
  const [areas, setAreas] = useState<string[]>([]);
  const [blind, setBlind] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stores = items.data?.storages ?? [];
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ id: string }>('counts.start', { outlet, name: name.trim(), areas, blind });
      changed('counts');
      navigate('/stock/counts/' + r.id);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('stock.cnt.start')}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={ClipboardList} busy={busy} onClick={() => void go()}>
            {t('stock.cnt.start_go')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('stock.cnt.name')} optional>
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('stock.cnt.name')} placeholder={t('stock.cnt.full')} maxLength={120} />
        </Field>
        {stores.length > 0 && (
          <Field label={t('stock.cnt.areas')}>
            <div role="group" aria-label={t('stock.cnt.areas')} className="flex flex-wrap gap-1.5">
              {stores.map((s) => {
                const on = areas.includes(s);
                return (
                  <button key={s} type="button" aria-pressed={on} onClick={() => setAreas(on ? areas.filter((x) => x !== s) : [...areas, s])} className={cn('ro-focus ro-tap h-8 rounded-full border px-3 text-[13px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                    {s}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
        <Disclosure>
          <div className="ro-panel px-3">
            <Row label={t('stock.cnt.blind')} help={t('stock.help.blind')}>
              <Toggle checked={blind} onChange={setBlind} label={t('stock.cnt.blind')} />
            </Row>
          </div>
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export function CountPage({ params, query }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const who = useWho();
  const post = can(who, 'stock', 'edit');
  const live = useOp<CountFull>('counts.get', { count: id }, ['counts'], { minGap: 4000 });
  const c = live.data;
  const [area, setArea] = useState<string>(query.get('area') ?? '');
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const areas = useMemo(() => Array.from(new Set((c?.lines ?? []).map((l) => l.storage))), [c]);
  if (c === null) return <PageBody>{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</PageBody>;
  const open = c.status === 'open';
  const lines = c.lines.filter((l) => (area === '' || l.storage === area) && (!left || l.counted === null));
  const counted = c.lines.filter((l) => l.counted !== null).length;
  const doPost = async (): Promise<void> => {
    if (!(await confirmAsk(t('stock.cnt.post_q', { n: counted }), t('stock.cnt.post'), 'primary'))) return;
    setBusy(true);
    try {
      const r = await op<{ adjustments: number }>('counts.post', { count: id });
      changed('counts', 'stock_levels', 'stock_moves');
      toast.success(tn('stock.cnt.posted', r.adjustments));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async (): Promise<void> => {
    if (!(await confirmAsk(t('stock.cnt.cancel_q'), t('stock.cnt.cancel')))) return;
    try {
      await op('counts.cancel', { count: id });
      changed('counts');
      navigate('/stock/counts');
    } catch (err) {
      toast.error(errMessage(err));
    }
  };
  return (
    <>
      <PageHeader
        title={
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="ro-wrap">{c.name}</span>
            {c.blind && <Tag tone="faint">{t('stock.cnt.blind')}</Tag>}
            {!open && <Tag tone={c.status === 'done' ? 'good' : 'faint'}>{t('stock.cnt.' + c.status)}</Tag>}
          </span>
        }
        back="#/stock/counts"
      >
        {open && post && (
          <Button icon={X} variant="ghost" onClick={() => void cancel()}>
            {t('stock.cnt.cancel')}
          </Button>
        )}
        {open && post && (
          <Button variant="primary" icon={CheckCircle2} busy={busy} disabled={counted === 0} onClick={() => void doPost()}>
            {t('stock.cnt.post')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <div className="mx-auto flex max-w-[720px] flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="ro-num text-[15px]">{t('stock.cnt.counted_of', { n: counted, of: c.lines.length })}</span>
            <div className="h-1.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-[var(--ro-sunk)]">
              <div className="h-full rounded-full bg-[var(--ro-ink)] transition-[width] duration-200" style={{ width: (c.lines.length > 0 ? (counted / c.lines.length) * 100 : 0) + '%' }} />
            </div>
            {open && (
              <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                <Toggle checked={left} onChange={setLeft} label={t('stock.cnt.only_left')} />
                {t('stock.cnt.only_left')}
              </label>
            )}
          </div>
          {areas.length > 1 && <Tabs value={area} onChange={setArea} label={t('stock.cnt.areas')} tabs={[{ value: '', label: t('stock.cnt.all_areas') }, ...areas.map((a) => ({ value: a, label: a === '' ? t('stock.cnt.no_area') : a, count: c.lines.filter((l) => l.storage === a && l.counted === null).length, countText: tn('stock.cnt.left_n', c.lines.filter((l) => l.storage === a && l.counted === null).length) }))]} />}
          {lines.length === 0 ? (
            <Empty icon={CheckCircle2} title={t('stock.cnt.all_counted')} />
          ) : (
            <ul className="flex flex-col gap-2">
              {lines.map((l) => (
                <CountRow key={l.stock_item} count={id} line={l} open={open} hidden={c.hidden} />
              ))}
            </ul>
          )}
          {!open && c.status === 'done' && <div className="text-[12px] text-[var(--ro-muted)]">{t('stock.cnt.posted_by', { name: c.posted_by, when: ago(c.done_at) })}</div>}
        </div>
      </PageBody>
    </>
  );
}

interface Part {
  unit: string;
  qty: number | null;
}

/** One item on the count sheet: a big field per unit, saved a moment after typing stops. */
export function CountRow({ count, line, open, hidden }: { count: string; line: CountLine; open: boolean; hidden: boolean }): React.JSX.Element {
  const [parts, setParts] = useState<Part[]>(() => (line.parts.length > 0 ? line.parts.map((p) => ({ unit: p.unit, qty: p.qty })) : [{ unit: line.count_unit, qty: null }]));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const clean = parts.filter((p) => p.qty !== null);
      setState('saving');
      op('counts.enter', { count, lines: [{ stock_item: line.stock_item, parts: clean.map((p) => ({ unit: p.unit, qty: p.qty })) }] })
        .then(() => {
          setState('saved');
          changed('counts');
        })
        .catch((err: unknown) => {
          setState('error');
          toast.error(errMessage(err));
        });
    }, 600);
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(parts)]);
  const diff = line.counted !== null && line.book !== undefined ? line.counted - line.book : null;
  const units = line.units.length > 0 ? line.units : [line.count_unit];
  return (
    <li className={cn('ro-panel px-3.5 py-3', line.counted !== null && 'border-[var(--ro-line-2)]')}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="ro-wrap w-full min-w-0 text-[15px] font-medium sm:w-auto sm:flex-1">{line.name}</span>
        {!hidden && line.book !== undefined && <span className="ro-num text-[12px] text-[var(--ro-muted)]">{t('stock.cnt.book', { qty: qtyUnit(line.book, line.count_unit) })}</span>}
        {line.counted !== null && <span className="ro-num text-[13px]">{t('stock.cnt.counted_qty', { qty: qtyUnit(line.counted, line.count_unit) })}</span>}
        {!hidden && diff !== null && Math.abs(diff) > 1e-9 && <span className={cn('ro-num text-[12px]', diff < 0 ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-good)]')}>{t(diff > 0 ? 'stock.cnt.over' : 'stock.cnt.short', { qty: qtyUnit(Math.abs(diff), line.count_unit) })}</span>}
      </div>
      <div className="mt-2.5 flex flex-col gap-2">
        {parts.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <DecimalInput value={p.qty} onChange={(v) => setParts(parts.map((x, j) => (j === i ? { ...x, qty: v } : x)))} label={t('stock.cnt.qty_of', { name: line.name, unit: unitName(p.unit) })} big className="w-28" />
            <div role="radiogroup" aria-label={t('stock.rec.unit_of', { name: line.name })} className="flex flex-wrap gap-1">
              {units.slice(0, 5).map((u) => (
                <button key={u} type="button" role="radio" aria-checked={p.unit === u} disabled={!open} onClick={() => setParts(parts.map((x, j) => (j === i ? { ...x, unit: u } : x)))} className={cn('ro-focus h-12 min-w-12 rounded-[var(--ro-radius)] border px-3 text-[14px] transition-colors', p.unit === u ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                  {unitName(u)}
                </button>
              ))}
            </div>
            {parts.length > 1 && open && <IconButton icon={Trash2} size={36} label={t('stock.cnt.remove_unit')} onClick={() => setParts(parts.filter((_, j) => j !== i))} />}
          </div>
        ))}
        {open && units.length > 1 && parts.length < units.length && (
          <Button size="sm" variant="ghost" icon={Plus} className="self-start" onClick={() => setParts([...parts, { unit: units.find((u) => !parts.some((p) => p.unit === u)) ?? line.count_unit, qty: null }])}>
            {t('stock.cnt.add_unit')}
          </Button>
        )}
        {state === 'error' && <span className="text-[12px] text-[var(--ro-bad)]">{t('stock.cnt.not_saved')}</span>}
      </div>
    </li>
  );
}
