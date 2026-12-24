/**
 * Purchase orders: the list by status, and one order in a sheet. A draft's
 * lines change in place (packs, each with its reason) and the primary
 * action follows the order's life: Approve a draft, Send an approved order
 * (a person who sent it themselves marks it sent with how it went and a
 * note, or your AI agent sends it by the supplier's channel; when the agent
 * has not called in the last day the person's way comes first), Receive a
 * sent order on the phone checklist. Print sits in the menu; deliveries and
 * their credit requests below the lines.
 */
import { useEffect, useMemo, useState } from 'react';
import { Ban, Check, ChevronDown, MoreHorizontal, PackageCheck, Plus, Printer, Send, ShoppingCart, Sparkle, Trash2, Truck } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, ChoiceTiles, DataTable, Dialog, Empty, Field, IconButton, LoadError, Loading, Menu, MenuItem, MenuSep, Money, Notice, PageBody, PageHeader, Panel, Segmented, Select, Sheet, SheetHeader, Tag, Textarea, confirmAsk } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { AgentAskStatus } from '../../components/agent.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { ago, fmtDay } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { AgentMark, DecimalInput, IngredientInput, PoStatus } from '../../components/stock/bits.tsx';
import type { GuideRow, PoFull, PoLine, PoSummary } from '../../components/stock/types.ts';

type Filter = 'open' | 'draft' | 'sent' | 'received' | 'all';
const READS = ['purchase_orders', 'receipts_in', 'suppliers', 'supplier_items'];

export function OrdersPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'stock', 'edit');
  const fq = query.get('status') ?? 'open';
  const filter: Filter = (['open', 'draft', 'sent', 'received', 'all'] as string[]).includes(fq) ? (fq as Filter) : 'open';
  const status = filter === 'all' ? '' : filter;
  const list = useOp<{ orders: PoSummary[]; currency: string }>('orders.list', { outlet, status }, READS, { keep: true });
  const open = query.get('order') ?? '';
  const cols: Column<PoSummary>[] = [
    { key: 'number', label: t('stock.po.number'), width: '80px', mono: true, phone: 'sub', render: (r) => '#' + r.number },
    {
      key: 'supplier',
      label: t('stock.sup.supplier'),
      width: 'minmax(160px,2fr)',
      phone: 'title',
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-wrap min-w-0">{r.supplier_name}</span>
          {r.made_kind === 'agent' && <AgentMark />}
        </span>
      ),
    },
    { key: 'lines', label: t('stock.po.lines'), width: '80px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => String(r.lines) },
    { key: 'expected', label: t('stock.po.expected'), width: '120px', hideBelow: 'lg', render: (r) => (r.expected !== '' ? fmtDay(r.expected) : '') },
    { key: 'total', label: t('stock.po.total'), width: '120px', align: 'right', mono: true, phone: 'end', render: (r) => <Money minor={r.total_minor} currency={r.currency} /> },
    { key: 'status', label: t('stock.po.status'), width: '110px', render: (r) => <PoStatus status={r.status} /> },
  ];
  return (
    <>
      <PageHeader title={t('stock.nav.orders')}>
        {edit && (
          <Button variant="primary" icon={ShoppingCart} onClick={() => navigate('/stock/suppliers')}>
            {t('stock.po.new')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <Segmented
          value={filter}
          onChange={(v) => setQuery({ status: v === 'open' ? null : v })}
          label={t('stock.po.status')}
          className="mb-3"
          options={(['open', 'draft', 'sent', 'received', 'all'] as Filter[]).map((f) => ({ value: f, label: t('stock.po.f.' + f) }))}
        />
        {list.data === null ? (
          list.error !== null ? (
            <LoadError message={list.error} onRetry={list.reload} />
          ) : (
            <Loading />
          )
        ) : (
          <div className="ro-panel">
            <DataTable columns={cols} rows={list.data.orders} rowKey={(r) => r.id} onRowClick={(r) => setQuery({ order: r.id })} label={t('stock.nav.orders')} empty={<Empty icon={ShoppingCart} title={t('stock.po.none')} className="py-10" />} />
          </div>
        )}
      </PageBody>
      {open !== '' && <OrderSheet key={open} id={open} outlet={outlet} edit={edit} onClose={() => setQuery({ order: null })} />}
    </>
  );
}

function OrderSheet({ id, outlet, edit, onClose }: { id: string; outlet: string; edit: boolean; onClose: () => void }): React.JSX.Element {
  const live = useOp<PoFull>('orders.get', { order: id }, READS, {});
  const po = live.data;
  const guide = useOp<{ guide: GuideRow[] }>('suppliers.get', { supplier: po?.supplier ?? '', outlet }, ['supplier_items'], { skip: po === null || po.status !== 'draft' });
  const [lines, setLines] = useState<PoLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (po !== null && po.status === 'draft') setLines(po.lines);
  }, [po]);
  const dirty = po !== null && lines !== null && JSON.stringify(lines.map((l) => [l.key, l.qty_packs])) !== JSON.stringify(po.lines.map((l) => [l.key, l.qty_packs]));
  const total = useMemo(() => (lines ?? po?.lines ?? []).reduce((a, l) => a + Math.round(l.qty_packs * l.price_minor), 0), [lines, po]);
  if (po === null)
    return (
      <Sheet open onClose={onClose} label={t('stock.po.order')} width={680}>
        <SheetHeader title={t('stock.po.order')} onClose={onClose} />
        {live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}
      </Sheet>
    );
  const run = async (name: 'orders.approve' | 'orders.cancel', params: Record<string, unknown> = {}): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      if (dirty) await op('orders.update', { order: id, lines: (lines ?? []).map((l) => ({ supplier_item: l.supplier_item || undefined, item: l.supplier_item === '' ? l.stock_item : undefined, qty_packs: l.qty_packs, price_minor: l.price_minor, reason: l.reason, key: l.key })) });
      await op(name, { order: id, ...params });
      changed('purchase_orders');
      toast.success(t('stock.po.done.' + name.split('.')[1]));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('orders.update', { order: id, lines: (lines ?? []).map((l) => ({ supplier_item: l.supplier_item || undefined, item: l.supplier_item === '' ? l.stock_item : undefined, qty_packs: l.qty_packs, price_minor: l.price_minor, reason: l.reason, key: l.key })) });
      changed('purchase_orders');
      toast.success(t('stock.po.saved'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const draft = po.status === 'draft';
  const shown = draft ? (lines ?? po.lines) : po.lines;
  const primary =
    !edit ? null : draft ? (
      <Button variant="primary" icon={Check} busy={busy} disabled={shown.length === 0} onClick={() => void run('orders.approve')}>
        {t('stock.po.approve')}
      </Button>
    ) : po.status === 'approved' ? (
      <Button variant="primary" icon={Send} busy={busy} onClick={() => setSending(true)}>
        {t('stock.po.send')}
      </Button>
    ) : po.status === 'sent' || po.status === 'partial' ? (
      <Button variant="primary" icon={PackageCheck} onClick={() => navigate('/stock/orders/' + id + '/receive')}>
        {t('stock.po.receive')}
      </Button>
    ) : null;
  return (
    <Sheet open onClose={onClose} label={t('stock.po.title', { number: po.number })} width={720}>
      <SheetHeader
        title={
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="ro-wrap">{t('stock.po.title', { number: po.number }) + ' · ' + po.supplier_name}</span>
            <PoStatus status={po.status} />
            {po.made_kind === 'agent' && <AgentMark />}
          </span>
        }
        onClose={onClose}
        actions={
          <Menu icon={MoreHorizontal} label={t('ui.more')} width={230}>
            {(close) => (
              <>
                <MenuItem icon={Printer} onClick={() => (close(), navigate('/print/stock/order/' + id))}>
                  {t('stock.po.print')}
                </MenuItem>
                {edit && ['draft', 'approved', 'sent'].includes(po.status) && (
                  <>
                    <MenuSep />
                    <MenuItem
                      icon={Ban}
                      danger
                      onClick={() => {
                        close();
                        void confirmAsk(t('stock.po.cancel_q', { number: po.number }), t('stock.po.cancel')).then((ok) => (ok ? run('orders.cancel') : undefined));
                      }}
                    >
                      {t('stock.po.cancel')}
                    </MenuItem>
                  </>
                )}
              </>
            )}
          </Menu>
        }
      />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-4">
          <div className="ro-panel grid grid-cols-2 gap-x-5 gap-y-3 px-3.5 py-3 sm:grid-cols-4">
            <Fig label={t('stock.po.total')} value={<Money minor={total} currency={po.currency} />} />
            <Fig label={t('stock.po.expected')} value={po.expected !== '' ? fmtDay(po.expected) : ''} />
            <Fig label={t('stock.sup.channel')} value={po.supplier_info !== null ? t('stock.ch.' + po.supplier_info.order_channel) : ''} />
            <Fig label={po.sent_at !== '' ? t('stock.po.sent') : t('stock.po.made_by')} value={po.sent_at !== '' ? [ago(po.sent_at), po.sent_via !== '' ? t('stock.ch.' + po.sent_via) : '', po.sent_by].filter((x) => x !== '').join(' · ') : po.made_kind === 'agent' ? t('stock.agent') : po.made_by} />
          </div>
          {po.ceiling_minor !== null && total > po.ceiling_minor && draft && <Notice tone="warn">{t('stock.po.over_ceiling')}</Notice>}
          <AgentAskStatus ask={po.ask} reads={READS} collection="purchase_orders" />
          <Panel label={t('stock.po.lines')} flush>
            <ul>
              {shown.map((l, i) => (
                <li key={l.key} className="border-t border-[var(--ro-hair)] first:border-t-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2">
                    <button type="button" aria-expanded={why === l.key} disabled={l.reason === ''} onClick={() => setWhy(why === l.key ? null : l.key)} className="ro-focus flex min-w-0 flex-1 items-center gap-1.5 text-start text-[13px] disabled:cursor-default">
                      <span className="ro-wrap min-w-0">{l.name}</span>
                      {l.reason !== '' && <ChevronDown size={13} aria-hidden className={cn('shrink-0 text-[var(--ro-muted)] transition-transform duration-150', why === l.key && 'rotate-180')} />}
                    </button>
                    <span className="text-[12px] text-[var(--ro-muted)]">{l.pack}</span>
                    {draft && edit ? (
                      <DecimalInput value={l.qty_packs} onChange={(v) => setLines((lines ?? po.lines).map((x, j) => (j === i ? { ...x, qty_packs: v ?? 0 } : x)))} label={t('stock.po.packs_of', { name: l.name })} className="w-20" />
                    ) : (
                      <span className="ro-num text-[13px]">{l.received_packs > 0 && !draft ? t('stock.po.received_of', { n: l.received_packs, of: l.qty_packs }) : tn('stock.po.packs_n', l.qty_packs)}</span>
                    )}
                    <Money minor={Math.round(l.qty_packs * l.price_minor)} currency={po.currency} className="w-24 text-end text-[13px]" />
                    {draft && edit && <IconButton icon={Trash2} size={28} label={t('stock.rec.remove', { name: l.name })} onClick={() => setLines((lines ?? po.lines).filter((x) => x.key !== l.key))} />}
                  </div>
                  {why === l.key && <p className="ro-wrap px-3.5 pb-2.5 text-[12px] leading-5 text-[var(--ro-ink-2)]">{l.reason}</p>}
                </li>
              ))}
            </ul>
            {draft && edit && (
              <div className="flex items-center gap-2 border-t border-[var(--ro-hair)] px-3.5 py-2">
                <Plus size={14} aria-hidden className="text-[var(--ro-muted)]" />
                <div className="min-w-0 flex-1">
                  <IngredientInput
                    items={(guide.data?.guide ?? []).filter((g) => !(lines ?? []).some((l) => l.supplier_item === g.id)).map((g) => ({ id: g.id, name: g.item_name, sub: g.pack, kind: 'stock' as const }))}
                    label={t('stock.po.add_line')}
                    placeholder={t('stock.po.add_line')}
                    onPick={(p) => {
                      const g = (guide.data?.guide ?? []).find((x) => x.id === p.id);
                      if (g !== undefined) setLines([...(lines ?? po.lines), { key: 'n' + Date.now(), supplier_item: g.id, stock_item: g.item, name: g.item_name, sku: g.sku, pack: g.pack, pack_to_count: g.pack_to_count, unit: g.unit, qty_packs: 1, price_minor: g.price_minor, reason: '', received_packs: 0 }]);
                    }}
                    onName={() => undefined}
                  />
                </div>
              </div>
            )}
          </Panel>
          {po.receipts.length > 0 && (
            <Panel label={t('stock.po.deliveries')} flush>
              <ul>
                {po.receipts.map((r) => (
                  <li key={r.id} className="border-t border-[var(--ro-hair)] px-3.5 py-2.5 first:border-t-0">
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                      <span className="min-w-0 flex-1">{ago(r.at) + ' · ' + r.staff}</span>
                      {r.credit_status !== 'none' && <Tag tone={r.credit_status === 'requested' ? 'warn' : r.credit_status === 'received' ? 'good' : 'bad'}>{t('stock.credit.' + r.credit_status)}</Tag>}
                      {edit && r.credit_status === 'requested' && <CreditMenu receipt={r.id} />}
                    </div>
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {r.lines.map((x) => (
                        <li key={x.key} className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--ro-ink-2)]">
                          <span className="ro-wrap min-w-0 flex-1">{x.name}</span>
                          <span className="ro-num">{t('stock.po.received_of', { n: x.received, of: x.ordered })}</span>
                          {x.issue !== '' && <Tag tone={x.issue === 'substituted' ? 'rh' : 'warn'}>{t('stock.issue.' + x.issue)}</Tag>}
                        </li>
                      ))}
                    </ul>
                    {r.credit_request !== null && r.credit_request.total_minor > 0 && (
                      <div className="mt-1.5 flex items-center gap-2 text-[12px]">
                        <span className="text-[var(--ro-muted)]">{t('stock.credit.request')}</span>
                        <Money minor={r.credit_request.total_minor} currency={po.currency} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {error !== null && <Notice tone="bad">{error}</Notice>}
        </div>
      </div>
      {edit && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ro-line)] px-4 py-3">
          {draft && dirty ? (
            <Button busy={busy} onClick={() => void save()}>
              {t('ui.save')}
            </Button>
          ) : (
            <Button onClick={onClose}>{t('ui.close')}</Button>
          )}
          {primary}
        </footer>
      )}
      {sending && <SendDialog po={po} onClose={() => setSending(false)} />}
    </Sheet>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const VIAS = ['email', 'whatsapp', 'portal', 'phone'] as const;

/**
 * Send an approved order: "I sent it myself" (how it went, a note) marks it
 * sent; "Send with your AI agent" asks the agent to send it by the
 * supplier's channel. The person's way leads when the agent has not called
 * in the last day.
 */
function SendDialog({ po, onClose }: { po: PoFull; onClose: () => void }): React.JSX.Element {
  const { agent } = useShell();
  const seen = Date.parse(agent.last_seen);
  const recent = !Number.isNaN(seen) && Date.now() - seen < DAY_MS;
  const asked = po.ask?.open === true;
  const [how, setHow] = useState<'self' | 'agent'>(recent && !asked ? 'agent' : 'self');
  const [via, setVia] = useState<string>(po.supplier_info?.order_channel ?? 'email');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const self = { value: 'self' as const, label: t('stock.po.how.self'), icon: Truck };
  const withAgent = { value: 'agent' as const, label: t('stock.po.how.agent'), icon: Sparkle, disabled: asked, note: asked ? t('stock.po.how.asked') : !recent ? t('stock.po.how.away') : undefined };
  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const text = note.trim() !== '' ? note.trim() : undefined;
      if (how === 'self') {
        await op('orders.mark-sent', { order: po.id, via, note: text }, { quiet: true });
        toast.success(t('stock.po.done.mark-sent'));
      } else {
        const r = await op<{ already?: boolean }>('orders.send', { order: po.id, note: text }, { quiet: true });
        toast.success(r.already === true ? t('stock.po.already_sending') : t('stock.po.sending'));
      }
      changed('purchase_orders');
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const noteLabel = how === 'self' ? t('stock.po.how.note') : t('stock.po.how.agent_note');
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('stock.po.send_title', { number: po.number })}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={how === 'self' ? Check : Sparkle} busy={busy} onClick={() => void submit()}>
            {how === 'self' ? t('stock.po.how.mark') : t('stock.po.how.send')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ChoiceTiles value={how} onChange={setHow} columns={2} label={t('stock.po.send_title', { number: po.number })} options={recent ? [withAgent, self] : [self, withAgent]} />
        {how === 'self' && (
          <Field label={t('stock.po.how.via')}>
            <Select value={via} onChange={(e) => setVia(e.target.value)} aria-label={t('stock.po.how.via')}>
              {VIAS.map((v) => (
                <option key={v} value={v}>
                  {t('stock.ch.' + v)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={noteLabel} optional>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} aria-label={noteLabel} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function CreditMenu({ receipt }: { receipt: string }): React.JSX.Element {
  const set = async (status: 'received' | 'refused'): Promise<void> => {
    try {
      await op('receiving.credit', { receipt, status });
      changed('receipts_in');
    } catch (err) {
      toast.error(errMessage(err));
    }
  };
  return (
    <Menu icon={MoreHorizontal} label={t('stock.credit.request')} width={200}>
      {(close) => (
        <>
          <MenuItem onClick={() => (close(), void set('received'))}>{t('stock.credit.mark_received')}</MenuItem>
          <MenuItem onClick={() => (close(), void set('refused'))}>{t('stock.credit.mark_refused')}</MenuItem>
        </>
      )}
    </Menu>
  );
}

function Fig({ label, value }: { label: string; value: React.ReactNode }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <div className="ro-label truncate">{label}</div>
      <div className="ro-num mt-1 truncate text-[14px]">{value}</div>
    </div>
  );
}

