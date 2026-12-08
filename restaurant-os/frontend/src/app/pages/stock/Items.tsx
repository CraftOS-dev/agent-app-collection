/**
 * Stock items: the list with on hand here and at every outlet, cost per
 * count unit, value, and the items under their reorder point flagged; an
 * item opens in its sheet. Two more tabs: transfers between outlets (send,
 * receive, cancel) and the ledger of moves. Import from CSV (checked first,
 * undo kept) sits beside the primary action.
 */
import { useMemo, useState } from 'react';
import { ArrowLeftRight, History, Package, Plus, Trash2, Upload } from 'lucide-react';
import { Button, DataTable, Dialog, Empty, Field, IconButton, LoadError, Loading, Money, Notice, PageBody, PageHeader, SearchInput, Select, Tabs, Tag, Textarea, Toggle } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import { ago, fmtDateTime } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import type { PageProps } from '../../lib/contract.ts';
import { setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { AgentMark, DecimalInput, IngredientInput, qty, qtyUnit, unitName } from '../../components/stock/bits.tsx';
import type { ItemsAnswer, Move, StockRow, Transfer } from '../../components/stock/types.ts';
import { ItemSheet } from './ItemSheet.tsx';

type Tab = 'items' | 'transfers' | 'moves';

export function ItemsPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const shell = useShell();
  const edit = can(who, 'stock', 'edit');
  const tabQ = query.get('tab') ?? 'items';
  const tab: Tab = tabQ === 'transfers' || tabQ === 'moves' ? tabQ : 'items';
  const itemId = query.get('item') ?? '';
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [below, setBelow] = useState(false);
  const [importing, setImporting] = useState(false);
  const [sending, setSending] = useState(false);
  const list = useOp<ItemsAnswer>('stock.items', { outlet }, ['stock_items', 'stock_levels', 'supplier_items'], { keep: true, minGap: 1500 });
  const d = list.data;
  const multi = shell.outlets.length > 1;
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (d?.items ?? []).filter((i) => (n === '' || (i.name + ' ' + i.category).toLowerCase().includes(n)) && (category === '' || i.category === category) && (!below || i.below));
  }, [d, q, category, below]);

  const cols: Column<StockRow>[] = [
    {
      key: 'name',
      label: t('stock.f.name'),
      width: 'minmax(180px,2fr)',
      phone: 'title',
      sort: (r) => r.name.toLowerCase(),
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-wrap min-w-0">{r.name}</span>
          {r.agent_made && <AgentMark />}
          {r.kind === 'prep' && <Tag tone="faint">{t('stock.kind.prep')}</Tag>}
          {r.below && <Tag tone="warn">{t('stock.items.low')}</Tag>}
        </span>
      ),
    },
    { key: 'category', label: t('stock.f.category'), width: 'minmax(100px,1fr)', hideBelow: 'xl', sort: (r) => r.category, render: (r) => r.category },
    { key: 'here', label: multi ? t('stock.items.here') : t('stock.items.on_hand'), width: '120px', align: 'right', mono: true, phone: 'end', sort: (r) => r.here, render: (r) => qtyUnit(r.here, r.count_unit) },
    ...(multi
      ? shell.outlets
          .filter((o) => o.id !== outlet)
          .slice(0, 3)
          .map((o) => ({ key: 'o_' + o.id, label: o.name, width: '110px', align: 'right' as const, mono: true, hideBelow: 'xl' as const, render: (r: StockRow) => qtyUnit(r.on_hand[o.id] ?? 0, r.count_unit) }))
      : []),
    { key: 'par', label: t('stock.items.par'), width: '150px', align: 'right', hideBelow: 'xl', render: (r) => (r.par !== null || r.reorder_at !== null ? t('stock.items.reorder_val', { at: qtyUnit(r.reorder_at, r.count_unit), par: qtyUnit(r.par, r.count_unit) }) : '') },
    { key: 'cost', label: t('stock.items.cost'), width: '120px', align: 'right', mono: true, sort: (r) => r.cost_e4, render: (r) => (r.cost_e4 > 0 ? <Money minor={r.cost_minor} currency={d?.currency ?? ''} /> : <span className="text-[var(--ro-warn)]">{t('stock.items.no_cost')}</span>) },
    { key: 'value', label: t('stock.items.value'), width: '110px', align: 'right', mono: true, hideBelow: 'lg', sort: (r) => r.value_minor, render: (r) => <Money minor={r.value_minor} currency={d?.currency ?? ''} /> },
  ];

  return (
    <>
      <PageHeader title={t('stock.nav.items')}>
        {tab === 'items' && edit && (
          <Button icon={Upload} onClick={() => setImporting(true)}>
            {t('stock.items.import')}
          </Button>
        )}
        {tab === 'items' && edit && (
          <Button variant="primary" icon={Plus} onClick={() => setQuery({ item: 'new' })}>
            {t('stock.items.add')}
          </Button>
        )}
        {tab === 'transfers' && edit && multi && (
          <Button variant="primary" icon={ArrowLeftRight} onClick={() => setSending(true)}>
            {t('stock.xfer.send')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <Tabs
          value={tab}
          onChange={(v) => setQuery({ tab: v === 'items' ? null : v, item: null })}
          label={t('stock.nav.items')}
          className="mb-3"
          tabs={[
            { value: 'items', label: t('stock.items.tab'), icon: Package, count: d?.items.filter((i) => i.below).length ?? 0, countText: tn('stock.items.low_n', d?.items.filter((i) => i.below).length ?? 0) },
            ...(multi ? [{ value: 'transfers' as const, label: t('stock.xfer.tab'), icon: ArrowLeftRight }] : []),
            { value: 'moves', label: t('stock.moves.tab'), icon: History },
          ]}
        />
        {tab === 'items' &&
          (d === null ? (
            list.error !== null ? (
              <LoadError message={list.error} onRetry={list.reload} />
            ) : (
              <Loading />
            )
          ) : d.items.length === 0 ? (
            <Empty icon={Package} title={t('stock.ov.empty')} action={edit ? <Button variant="primary" icon={Plus} onClick={() => setQuery({ item: 'new' })}>{t('stock.items.add')}</Button> : undefined} />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <SearchInput value={q} onChange={setQ} label={t('stock.items.search')} placeholder={t('stock.items.search')} className="w-full sm:w-64" />
                {d.categories.length > 0 && (
                  <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t('stock.f.category')} className="w-auto">
                    <option value="">{t('stock.items.all_categories')}</option>
                    {d.categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                )}
                <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                  <Toggle checked={below} onChange={setBelow} label={t('stock.items.only_low')} />
                  {t('stock.items.only_low')}
                </label>
              </div>
              <div className="ro-panel">
                <DataTable columns={cols} rows={rows} rowKey={(r) => r.id} onRowClick={(r) => setQuery({ item: r.id })} label={t('stock.nav.items')} initialSort={{ key: 'name', dir: 'asc' }} empty={<Empty icon={Package} title={t('stock.items.none_match')} className="py-8" />} />
              </div>
            </>
          ))}
        {tab === 'transfers' && <Transfers outlet={outlet} edit={edit} />}
        {tab === 'moves' && <Moves outlet={outlet} />}
      </PageBody>
      {itemId !== '' && <ItemSheet key={itemId} id={itemId} outlet={outlet} edit={edit} categories={d?.categories ?? []} storages={d?.storages ?? []} onClose={() => setQuery({ item: null })} onOpen={(id) => setQuery({ item: id })} />}
      {importing && <ImportDialog outlet={outlet} onClose={() => setImporting(false)} />}
      {sending && d !== null && <SendDialog outlet={outlet} items={d.items} onClose={() => setSending(false)} />}
    </>
  );
}

/* ---------------------------------------------------------------- moves */

const KINDS = ['receive', 'sale', 'waste', 'count', 'transfer_in', 'transfer_out', 'adjust', 'prep_make', 'prep_use', 'return'];

function Moves({ outlet }: { outlet: string }): React.JSX.Element {
  const [kind, setKind] = useState('');
  const list = useOp<{ moves: Move[] }>('stock.moves', { outlet, kind, limit: 300 }, ['stock_moves'], { keep: true, minGap: 2000 });
  const shell = useShell();
  const cur = shell.outlets.find((o) => o.id === outlet)?.currency ?? '';
  const cols: Column<Move>[] = [
    { key: 'at', label: t('stock.moves.when'), width: '140px', phone: 'sub', render: (r) => <span title={fmtDateTime(r.at)}>{ago(r.at)}</span> },
    { key: 'name', label: t('stock.f.name'), width: 'minmax(160px,2fr)', phone: 'title', render: (r) => r.name },
    { key: 'kind', label: t('stock.moves.kind'), width: '130px', render: (r) => (r.reverses !== '' ? t('stock.moves.reversal') : t('stock.move.' + r.kind)) },
    { key: 'qty', label: t('stock.moves.qty'), width: '120px', align: 'right', mono: true, phone: 'end', render: (r) => (r.qty > 0 ? '+' : '') + qtyUnit(r.qty, r.count_unit) },
    { key: 'value', label: t('stock.items.value'), width: '110px', align: 'right', mono: true, render: (r) => <Money minor={r.cost_minor} currency={cur} /> },
    { key: 'who', label: t('stock.moves.who'), width: 'minmax(100px,1fr)', hideBelow: 'xl', render: (r) => r.staff },
    { key: 'reason', label: t('stock.moves.reason'), width: 'minmax(120px,1fr)', hideBelow: 'xl', render: (r) => r.reason },
  ];
  return (
    <>
      <div className="mb-3">
        <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t('stock.moves.kind')} className="w-auto">
          <option value="">{t('stock.moves.all')}</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t('stock.move.' + k)}
            </option>
          ))}
        </Select>
      </div>
      {list.data === null ? (
        list.error !== null ? (
          <LoadError message={list.error} onRetry={list.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <div className="ro-panel">
          <DataTable columns={cols} rows={list.data.moves} rowKey={(r) => r.id} label={t('stock.moves.tab')} empty={<Empty icon={History} title={t('stock.moves.none')} className="py-8" />} />
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------ transfers */

function Transfers({ outlet, edit }: { outlet: string; edit: boolean }): React.JSX.Element {
  const list = useOp<{ transfers: Transfer[] }>('transfers.list', { outlet }, ['transfers'], { keep: true });
  const shell = useShell();
  const cur = shell.outlets.find((o) => o.id === outlet)?.currency ?? '';
  const [busy, setBusy] = useState('');
  const run = async (name: 'transfers.receive' | 'transfers.cancel', id: string): Promise<void> => {
    setBusy(id);
    try {
      await op(name, { transfer: id });
      changed('transfers', 'stock_levels');
      toast.success(name === 'transfers.receive' ? t('stock.xfer.received') : t('stock.xfer.cancelled'));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy('');
    }
  };
  if (list.data === null) return list.error !== null ? <LoadError message={list.error} onRetry={list.reload} /> : <Loading />;
  if (list.data.transfers.length === 0) return <Empty icon={ArrowLeftRight} title={t('stock.xfer.none')} />;
  return (
    <div className="ro-panel">
      <ul>
        {list.data.transfers.map((x) => {
          const incoming = x.to_outlet === outlet;
          return (
            <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2.5 first:border-t-0">
              <span className="ro-mono text-[12px] text-[var(--ro-muted)]">#{x.number}</span>
              <span className="min-w-0 flex-1">
                <span className="ro-wrap block text-[13px]">{incoming ? t('stock.xfer.from', { name: x.from_name }) : t('stock.xfer.to', { name: x.to_name })}</span>
                <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{x.lines.map((l) => l.name + ' ' + qtyUnit(l.qty, l.unit)).join(', ')}</span>
              </span>
              <Money minor={x.value_minor} currency={cur} className="text-[13px]" />
              <Tag tone={x.status === 'sent' ? 'warn' : x.status === 'received' ? 'good' : 'faint'}>{t('stock.xfer.s.' + x.status)}</Tag>
              {edit && x.status === 'sent' && incoming && (
                <Button size="sm" busy={busy === x.id} onClick={() => void run('transfers.receive', x.id)}>
                  {t('stock.xfer.receive')}
                </Button>
              )}
              {edit && x.status === 'sent' && !incoming && (
                <Button size="sm" variant="ghost" busy={busy === x.id} onClick={() => void run('transfers.cancel', x.id)}>
                  {t('ui.cancel')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SendDialog({ outlet, items, onClose }: { outlet: string; items: StockRow[]; onClose: () => void }): React.JSX.Element {
  const shell = useShell();
  const others = shell.outlets.filter((o) => o.id !== outlet);
  const [to, setTo] = useState(others[0]?.id ?? '');
  const [lines, setLines] = useState<{ item: string; qty: number | null; unit: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(items.map((i) => [i.id, i]));
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('transfers.send', { outlet, to, lines: lines.filter((l) => (l.qty ?? 0) > 0).map((l) => ({ item: l.item, qty: l.qty, unit: l.unit })) });
      changed('transfers', 'stock_levels');
      toast.success(t('stock.xfer.sent'));
      onClose();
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
      title={t('stock.xfer.send')}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={ArrowLeftRight} busy={busy} disabled={to === '' || !lines.some((l) => (l.qty ?? 0) > 0)} onClick={() => void go()}>
            {t('stock.xfer.send')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('stock.xfer.to_outlet')}>
          <Select value={to} onChange={(e) => setTo(e.target.value)} aria-label={t('stock.xfer.to_outlet')}>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
        {lines.map((l, i) => {
          const it = byId.get(l.item);
          return (
            <div key={l.item} className="flex items-center gap-2">
              <span className="ro-wrap min-w-0 flex-1 text-[13px]">{it?.name}</span>
              <DecimalInput value={l.qty} onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: v } : x)))} label={t('stock.rec.qty_of', { name: it?.name ?? '' })} className="w-24" />
              <span className="w-14 text-[12px] text-[var(--ro-muted)]">{unitName(l.unit)}</span>
              <IconButton icon={Trash2} size={28} label={t('stock.rec.remove', { name: it?.name ?? '' })} onClick={() => setLines(lines.filter((_, j) => j !== i))} />
            </div>
          );
        })}
        <IngredientInput items={items.filter((i) => !lines.some((l) => l.item === i.id)).map((i) => ({ id: i.id, name: i.name, sub: qtyUnit(i.here, i.count_unit), kind: 'stock' as const }))} label={t('stock.xfer.add_item')} placeholder={t('stock.xfer.add_item')} onPick={(p) => setLines([...lines, { item: p.id, qty: null, unit: byId.get(p.id)?.count_unit ?? '' }])} onName={() => undefined} />
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- import */

function ImportDialog({ outlet, onClose }: { outlet: string; onClose: () => void }): React.JSX.Element {
  const [csv, setCsv] = useState('');
  const [check, setCheck] = useState<{ rows: number; ok: number; problems: { line: number; error: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (dry: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ rows: number; ok: number; problems: { line: number; error: string }[]; batch: string; kept: boolean }>('stock-edit.import', { csv, dry_run: dry, outlet });
      if (dry || !r.kept) setCheck(r);
      else {
        changed('stock_items', 'supplier_items');
        toast.success(tn('stock.imp.done', r.ok), {
          label: t('stock.imp.undo'),
          run: () => {
            void op('stock-edit.import-undo', { batch: r.batch }).then(() => changed('stock_items'));
          },
        });
        onClose();
      }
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
      title={t('stock.items.import')}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          {check === null || check.problems.length > 0 ? (
            <Button variant="primary" busy={busy} disabled={csv.trim() === ''} onClick={() => void run(true)}>
              {t('stock.imp.check')}
            </Button>
          ) : (
            <Button variant="primary" icon={Upload} busy={busy} onClick={() => void run(false)}>
              {tn('stock.imp.go', check.ok)}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('stock.imp.file')} help={t('stock.help.import')}>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label={t('stock.imp.file')}
            className="text-[13px]"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f !== undefined) void f.text().then((x) => (setCsv(x), setCheck(null)));
            }}
          />
        </Field>
        <Field label={t('stock.imp.text')}>
          <Textarea value={csv} onChange={(e) => (setCsv(e.target.value), setCheck(null))} aria-label={t('stock.imp.text')} minRows={6} maxRows={14} className="ro-mono text-[12px]" placeholder="name,count_unit,cost,category,par,reorder_at" />
        </Field>
        {check !== null && check.problems.length === 0 && <Notice tone="good">{tn('stock.imp.ok', check.ok)}</Notice>}
        {check !== null && check.problems.length > 0 && (
          <Notice tone="bad">
            <ul className="flex flex-col gap-0.5">
              {check.problems.slice(0, 12).map((p) => (
                <li key={p.line}>{t('stock.imp.line', { line: p.line, error: p.error })}</li>
              ))}
            </ul>
          </Notice>
        )}
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}
