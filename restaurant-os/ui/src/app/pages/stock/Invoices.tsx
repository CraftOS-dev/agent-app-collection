/**
 * Supplier invoices. The list by status; "Upload invoice" takes a photo or
 * a PDF (a phone opens its camera) and asks your AI agent to read it. One
 * invoice opens on the match screen: the file beside the lines your AI
 * agent read, each tied to a supplier item, the price alerts against the
 * last price with what they do to dish margins, and "Post invoice", which
 * updates prices and stock cost.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Camera, FileText, MoreHorizontal, Upload } from 'lucide-react';
import { getPbClient } from '../../../kit/index.ts';
import { Button, DataTable, Dialog, Empty, Field, FileDrop, LoadError, Loading, Menu, MenuItem, Money, Notice, PageBody, PageHeader, Panel, Picker, Segmented, Textarea } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { AgentAskStatus } from '../../components/agent.tsx';
import { errMessage, fetchRetry, op, opForm } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { ago, fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { formatMoney } from '../../lib/money.ts';
import { AgentMark, ChangeChip, InvoiceStatus, pct, qty } from '../../components/stock/bits.tsx';
import type { InvoiceFull, InvoiceSummary, PoSummary, Supplier } from '../../components/stock/types.ts';

const READS = ['invoices', 'supplier_items', 'stock_items', 'price_history'];
type Filter = 'open' | 'posted' | 'all';

export function InvoicesPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'stock', 'edit');
  const fq = query.get('status') ?? 'open';
  const filter: Filter = fq === 'posted' || fq === 'all' ? fq : 'open';
  const list = useOp<{ invoices: InvoiceSummary[] }>('invoices.list', { outlet, status: filter === 'all' ? '' : filter }, READS, { keep: true });
  const [uploading, setUploading] = useState(false);
  const cols: Column<InvoiceSummary>[] = [
    { key: 'created', label: t('stock.inv.when'), width: '120px', phone: 'sub', render: (r) => (r.day !== '' ? fmtDay(r.day) : ago(r.created)) },
    { key: 'supplier', label: t('stock.sup.supplier'), width: 'minmax(150px,2fr)', phone: 'title', render: (r) => r.supplier_name || r.filename },
    { key: 'number', label: t('stock.inv.number'), width: '120px', mono: true, hideBelow: 'lg', render: (r) => r.number },
    { key: 'alerts', label: t('stock.inv.alerts'), width: '90px', align: 'right', render: (r) => (r.alerts > 0 ? <span className="inline-flex items-center gap-1 text-[var(--ro-warn)]"><AlertTriangle size={13} aria-hidden />{r.alerts}</span> : '') },
    { key: 'total', label: t('stock.po.total'), width: '120px', align: 'right', mono: true, phone: 'end', render: (r) => (r.total_minor > 0 ? <Money minor={r.total_minor} currency={r.currency} /> : '') },
    { key: 'status', label: t('stock.po.status'), width: '110px', render: (r) => <InvoiceStatus status={r.status} /> },
  ];
  return (
    <>
      <PageHeader title={t('stock.nav.invoices')}>
        {edit && (
          <Button variant="primary" icon={Upload} onClick={() => setUploading(true)}>
            {t('stock.inv.upload')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <Segmented value={filter} onChange={(v) => setQuery({ status: v === 'open' ? null : v })} label={t('stock.po.status')} className="mb-3" options={(['open', 'posted', 'all'] as Filter[]).map((f) => ({ value: f, label: t('stock.inv.f.' + f) }))} />
        {list.data === null ? (
          list.error !== null ? (
            <LoadError message={list.error} onRetry={list.reload} />
          ) : (
            <Loading />
          )
        ) : (
          <div className="ro-panel">
            <DataTable columns={cols} rows={list.data.invoices} rowKey={(r) => r.id} onRowClick={(r) => navigate('/stock/invoices/' + r.id)} label={t('stock.nav.invoices')} empty={<Empty icon={FileText} title={t('stock.inv.none')} className="py-10" />} />
          </div>
        )}
      </PageBody>
      {uploading && <UploadDialog outlet={outlet} onClose={() => setUploading(false)} />}
    </>
  );
}

function UploadDialog({ outlet, onClose }: { outlet: string; onClose: () => void }): React.JSX.Element {
  const sups = useOp<{ suppliers: Supplier[] }>('suppliers.list', { outlet }, ['suppliers'], {});
  const orders = useOp<{ orders: PoSummary[] }>('orders.list', { outlet, status: 'open' }, ['purchase_orders'], {});
  const [file, setFile] = useState<File | null>(null);
  const [supplier, setSupplier] = useState('');
  const [order, setOrder] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async (): Promise<void> => {
    if (file === null) return;
    setBusy(true);
    setError(null);
    try {
      const p: Record<string, unknown> = { outlet };
      if (supplier !== '') p['supplier'] = supplier;
      if (order !== '') p['order'] = order;
      if (note.trim() !== '') p['note'] = note.trim();
      const r = await opForm<{ id: string }>('invoices.upload', p, { file });
      changed('invoices');
      toast.success(t('stock.inv.uploaded'));
      navigate('/stock/invoices/' + r.id);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const orderItems = (orders.data?.orders ?? []).filter((o) => o.status !== 'draft' && (supplier === '' || o.supplier === supplier)).map((o) => ({ value: o.id, label: '#' + o.number + ' · ' + o.supplier_name }));
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('stock.inv.upload')}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Upload} busy={busy} disabled={file === null} onClick={() => void go()}>
            {t('stock.inv.upload_go')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <FileDrop onFiles={(f) => setFile(f[0] ?? null)} accept="image/*,application/pdf" label={file === null ? t('stock.inv.choose') : t('stock.inv.choose_other')}>
          {file !== null ? <span className="ro-wrap text-[13px]">{file.name}</span> : <Camera size={20} aria-hidden className="text-[var(--ro-muted)]" />}
        </FileDrop>
        <Field label={t('stock.sup.supplier')} optional>
          <Picker value={supplier} onChange={(v) => setSupplier(v)} items={(sups.data?.suppliers ?? []).map((s) => ({ value: s.id, label: s.name }))} label={t('stock.sup.supplier')} placeholder={t('stock.sup.pick')} clearable />
        </Field>
        <Field label={t('stock.inv.order')} optional>
          <Picker value={order} onChange={(v) => setOrder(v)} items={orderItems} label={t('stock.inv.order')} placeholder={t('stock.inv.pick_order')} clearable />
        </Field>
        <Field label={t('stock.inv.note')} optional>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('stock.inv.note')} maxLength={1000} minRows={2} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

/** The invoice file as an object URL (fetched with the session). */
function useInvoiceFile(id: string, has: boolean): { url: string | null; type: string } {
  const [state, setState] = useState<{ url: string | null; type: string }>({ url: null, type: '' });
  useEffect(() => {
    if (!has) return;
    let live = true;
    let made = '';
    const url = new URL(getPbClient().pb.buildURL('/api/ops/invoices/file'));
    url.searchParams.set('invoice', id);
    void fetchRetry(url.toString())
      .then(async (res) => {
        if (!res.ok) return;
        const b = await res.blob();
        made = URL.createObjectURL(b);
        if (live) setState({ url: made, type: b.type });
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (made !== '') URL.revokeObjectURL(made);
    };
  }, [id, has]);
  return state;
}

export function InvoicePage({ params }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const who = useWho();
  const edit = can(who, 'stock', 'edit');
  const live = useOp<InvoiceFull>('invoices.get', { invoice: id }, READS, {});
  const inv = live.data;
  const sups = useOp<{ suppliers: Supplier[] }>('suppliers.list', {}, ['suppliers'], { skip: inv === null || inv.supplier !== '' });
  const file = useInvoiceFile(id, inv?.has_file === true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disputing, setDisputing] = useState(false);
  const guideItems = useMemo(() => (inv?.guide ?? []).map((g) => ({ value: g.id, label: g.item_name, sub: g.pack || qty(g.pack_to_count) + ' ' + g.unit })), [inv]);
  if (inv === null) return <PageBody>{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</PageBody>;
  const posted = inv.status === 'posted';
  const alerts = new Map(inv.price_alerts.map((a) => [a.key, a]));
  const unmatched = inv.lines.filter((l) => l.supplier_item === '').length;
  const match = async (key: string, link: string): Promise<void> => {
    try {
      await op('invoices.match', { invoice: id, lines: [link === '' ? { key, clear: true } : { key, supplier_item: link }] });
      changed('invoices');
    } catch (err) {
      toast.error(errMessage(err));
    }
  };
  const setSupplier = async (v: string): Promise<void> => {
    try {
      await op('invoices.match', { invoice: id, supplier: v });
      changed('invoices');
    } catch (err) {
      toast.error(errMessage(err));
    }
  };
  const post = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('invoices.post', { invoice: id });
      changed('invoices', 'supplier_items', 'stock_items', 'price_history');
      toast.success(t('stock.inv.posted_ok'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeader
        title={
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="ro-wrap">{[inv.supplier_name || t('stock.inv.title'), inv.number].filter((x) => x !== '').join(' · ')}</span>
            <InvoiceStatus status={inv.status} />
          </span>
        }
        back="#/stock/invoices"
      >
        {edit && !posted && (
          <Menu icon={MoreHorizontal} label={t('ui.more')} width={200}>
            {(close) => (
              <MenuItem icon={AlertTriangle} onClick={() => (close(), setDisputing(true))}>
                {t('stock.inv.dispute')}
              </MenuItem>
            )}
          </Menu>
        )}
        {edit && !posted && (
          <Button variant="primary" busy={busy} disabled={inv.lines.length === 0 || unmatched > 0 || inv.status === 'disputed'} onClick={() => void post()}>
            {t('stock.inv.post')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Panel index="01" label={t('stock.inv.file')} className="xl:sticky xl:top-3 xl:self-start">
            {!inv.has_file ? (
              <Empty icon={FileText} title={t('stock.inv.no_file')} className="py-8" />
            ) : file.url === null ? (
              <Loading />
            ) : file.type === 'application/pdf' ? (
              <iframe title={inv.filename} src={file.url} className="h-[560px] w-full rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-white" />
            ) : (
              <img src={file.url} alt={inv.filename} className="max-h-[640px] w-full rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] object-contain" />
            )}
          </Panel>
          <div className="flex min-w-0 flex-col gap-3">
            {inv.status === 'waiting' && <AgentAskStatus ask={inv.ask} reads={READS} collection="invoices" />}
            {inv.status === 'failed' && <Notice tone="bad">{inv.note}</Notice>}
            {inv.supplier === '' && edit && (
              <Field label={t('stock.sup.supplier')}>
                <Picker value="" onChange={(v) => void setSupplier(v)} items={(sups.data?.suppliers ?? []).map((s) => ({ value: s.id, label: s.name }))} label={t('stock.sup.supplier')} placeholder={t('stock.sup.pick')} />
              </Field>
            )}
            <Panel index="02" label={t('stock.inv.lines')} flush aside={inv.ask !== null && inv.ask.ended_at !== '' ? <AgentMark title={t('stock.inv.read_by_agent')} /> : undefined}>
              {inv.lines.length === 0 ? (
                <Empty icon={FileText} title={inv.status === 'waiting' ? t('stock.inv.reading') : t('stock.inv.no_lines')} className="py-8" />
              ) : (
                <ul>
                  {inv.lines.map((l) => {
                    const a = alerts.get(l.key);
                    return (
                      <li key={l.key} className="flex flex-col gap-1.5 border-t border-[var(--ro-hair)] px-3.5 py-2.5 first:border-t-0">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                          <span className="ro-wrap min-w-0 flex-1 text-[13px]">{l.name}</span>
                          <span className="ro-num text-[12px] text-[var(--ro-muted)]">{t('stock.inv.line_qty', { n: qty(l.qty), pack: l.pack || '' })}</span>
                          <span className="ro-num text-[13px]">{t('stock.inv.each', { price: formatMoney(l.price_minor, inv.currency) })}</span>
                          {a !== undefined && <ChangeChip bp={a.change_bp} />}
                        </div>
                        {posted ? null : (
                          <Picker value={l.supplier_item} onChange={(v) => void match(l.key, v)} items={guideItems} label={t('stock.inv.match_for', { name: l.name })} placeholder={t('stock.inv.match')} invalid={l.supplier_item === ''} disabled={!edit} clearable />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
            {inv.price_alerts.length > 0 && (
              <Panel index="03" label={t('stock.inv.alerts')} flush>
                <ul>
                  {inv.price_alerts.map((a) => (
                    <li key={a.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                      <span className="ro-wrap min-w-0 flex-1 text-[13px]">{a.name}</span>
                      <span className="ro-num text-[12px] text-[var(--ro-muted)]">{t('stock.inv.price_was', { price: formatMoney(a.old_minor, inv.currency) })}</span>
                      <span className="ro-num text-[13px]">{t('stock.inv.price_now', { price: formatMoney(a.new_minor, inv.currency) })}</span>
                      <ChangeChip bp={a.change_bp} />
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {inv.effects.length > 0 && (
              <Panel index="04" label={t('stock.inv.margins')} flush>
                <ul>
                  {inv.effects.map((e) => (
                    <li key={e.item}>
                      <button type="button" onClick={() => navigate('/stock/recipes', { item: e.item })} className="ro-focus flex min-h-10 w-full flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2 text-start transition-colors first:border-t-0 hover:bg-[var(--ro-hover)]">
                        <span className="ro-wrap min-w-0 flex-1 text-[13px]">{e.name}</span>
                        <span className="ro-num text-[12px] text-[var(--ro-muted)]">{t('stock.inv.margin_was', { pct: pct(e.margin_before_bp) })}</span>
                        <span className="ro-num text-[13px] text-[var(--ro-bad)]">{t('stock.inv.margin_now', { pct: pct(e.margin_after_bp) })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {error !== null && <Notice tone="bad">{error}</Notice>}
          </div>
        </div>
      </PageBody>
      {disputing && <DisputeDialog id={id} onClose={() => setDisputing(false)} />}
    </>
  );
}

function DisputeDialog({ id, onClose }: { id: string; onClose: () => void }): React.JSX.Element {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('invoices.dispute', { invoice: id, note: note.trim() });
      changed('invoices');
      onClose();
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('stock.inv.dispute')}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={note.trim() === ''} onClick={() => void go()}>
            {t('stock.inv.dispute')}
          </Button>
        </>
      }
    >
      <Field label={t('stock.inv.what_wrong')}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('stock.inv.what_wrong')} maxLength={1000} minRows={3} autoFocus />
      </Field>
    </Dialog>
  );
}
