/**
 * Suppliers and their order guides. The list shows how each takes orders,
 * the lead time, the items on its list, open orders and what to order now.
 * A supplier opens in a sheet with its order guide at this outlet (on hand,
 * par, what to order and why) and "Draft order"; your AI agent can be asked
 * to draft it instead.
 */
import { useMemo, useState } from 'react';
import { Archive, Mail, MessageCircle, MoreHorizontal, Pencil, Phone, Plus, ShoppingCart, Sparkle, Star, Truck } from 'lucide-react';
import { Button, DataTable, Dialog, Disclosure, Field, Input, LoadError, Loading, Menu, MenuItem, Money, MoneyInput, Notice, PageBody, PageHeader, Panel, Select, Sheet, SheetHeader, Tag, Textarea, confirmAsk, majorParam, Empty } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { AgentAskStatus, askToast } from '../../components/agent.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { AgentMark, ChangeChip, DecimalInput, qtyUnit } from '../../components/stock/bits.tsx';
import type { GuideRow, PoSummary, Supplier } from '../../components/stock/types.ts';
import type { AgentAsk, AskAnswer } from '../../components/agent.tsx';
import { PoStatus } from '../../components/stock/bits.tsx';

const CH_ICON = { email: Mail, whatsapp: MessageCircle, portal: Truck, phone: Phone };

export function SuppliersPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'stock', 'edit');
  const list = useOp<{ currency: string; suppliers: Supplier[] }>('suppliers.list', { outlet }, ['suppliers', 'supplier_items', 'purchase_orders', 'stock_levels'], { keep: true });
  const [adding, setAdding] = useState(false);
  const open = query.get('supplier') ?? '';
  const cols: Column<Supplier>[] = [
    {
      key: 'name',
      label: t('stock.sup.supplier'),
      width: 'minmax(180px,2fr)',
      phone: 'title',
      sort: (r) => r.name.toLowerCase(),
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-wrap min-w-0">{r.name}</span>
          {r.agent_made && <AgentMark />}
        </span>
      ),
    },
    {
      key: 'channel',
      label: t('stock.sup.channel'),
      width: '130px',
      render: (r) => {
        const Icon = CH_ICON[r.order_channel];
        return (
          <span className="inline-flex items-center gap-1.5">
            <Icon size={13} aria-hidden className="text-[var(--ro-muted)]" />
            {t('stock.ch.' + r.order_channel)}
          </span>
        );
      },
    },
    { key: 'lead', label: t('stock.sup.lead'), width: '90px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => (r.lead_days > 0 ? tn('stock.sup.n_days', r.lead_days) : '') },
    { key: 'items', label: t('stock.sup.items'), width: '80px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => String(r.items ?? 0) },
    { key: 'open', label: t('stock.sup.open_orders'), width: '120px', align: 'right', mono: true, hideBelow: 'xl', render: (r) => String(r.open_orders ?? 0) },
    { key: 'to_order', label: t('stock.sup.to_order'), width: '100px', align: 'right', mono: true, phone: 'end', sort: (r) => r.to_order ?? 0, render: (r) => ((r.to_order ?? 0) > 0 ? <Tag tone="warn">{String(r.to_order)}</Tag> : '0') },
  ];
  return (
    <>
      <PageHeader title={t('stock.nav.suppliers')}>
        {edit && (
          <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
            {t('stock.sup.new')}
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
            <DataTable columns={cols} rows={list.data.suppliers} rowKey={(r) => r.id} onRowClick={(r) => setQuery({ supplier: r.id })} label={t('stock.nav.suppliers')} initialSort={{ key: 'name', dir: 'asc' }} empty={<Empty icon={Truck} title={t('stock.sup.none')} action={edit ? <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>{t('stock.sup.new')}</Button> : undefined} />} />
          </div>
        )}
      </PageBody>
      {open !== '' && <SupplierSheet key={open} id={open} outlet={outlet} edit={edit} onClose={() => setQuery({ supplier: null })} />}
      {adding && <SupplierDialog onClose={() => setAdding(false)} onDone={(id) => (setAdding(false), setQuery({ supplier: id }))} />}
    </>
  );
}

interface SupplierFull extends Supplier {
  currency: string;
  guide: GuideRow[];
  orders: PoSummary[];
  ask: AgentAsk | null;
}

function SupplierSheet({ id, outlet, edit, onClose }: { id: string; outlet: string; edit: boolean; onClose: () => void }): React.JSX.Element {
  const live = useOp<SupplierFull>('suppliers.get', { supplier: id, outlet }, ['suppliers', 'supplier_items', 'purchase_orders', 'stock_levels', 'stock_items'], {});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const s = live.data;
  if (s === null)
    return (
      <Sheet open onClose={onClose} label={t('stock.sup.supplier')} width={680}>
        <SheetHeader title={t('stock.sup.supplier')} onClose={onClose} />
        {live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}
      </Sheet>
    );
  const toOrder = s.guide.filter((g) => g.suggest_packs > 0);
  const draft = async (): Promise<void> => {
    setBusy(true);
    try {
      const po = await op<{ id: string }>('orders.draft', { supplier: id, outlet });
      changed('purchase_orders');
      navigate('/stock/orders', { order: po.id });
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const ask = async (): Promise<void> => {
    try {
      const r = await op<{ already: boolean; agent_ask?: AskAnswer }>('suppliers.ask-order', { supplier: id, outlet });
      changed('suppliers');
      askToast(r, t('stock.sup.asked'), t('stock.sup.already_asked'));
    } catch (err) {
      toast.error(errMessage(err));
    }
  };
  const archive = async (): Promise<void> => {
    if (!(await confirmAsk(t('stock.sup.archive_q', { name: s.name }), t('stock.sup.archive')))) return;
    try {
      await op('suppliers.archive', { supplier: id });
      changed('suppliers');
      onClose();
    } catch (err) {
      toast.error(errMessage(err));
    }
  };
  const Icon = CH_ICON[s.order_channel];
  const cols: Column<GuideRow>[] = [
    {
      key: 'item',
      label: t('stock.f.name'),
      width: 'minmax(150px,2fr)',
      phone: 'title',
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          {r.preferred && <Star size={12} aria-label={t('stock.items.preferred')} className="shrink-0 fill-current text-[var(--ro-ink-2)]" />}
          <span className="ro-wrap min-w-0">{r.item_name}</span>
        </span>
      ),
    },
    { key: 'pack', label: t('stock.sup.pack'), width: 'minmax(100px,1fr)', render: (r) => r.pack || qtyUnit(r.pack_to_count, r.unit) },
    {
      key: 'price',
      label: t('stock.sup.price'),
      width: '180px',
      align: 'right',
      mono: true,
      render: (r) => (
        <span className="inline-flex items-center gap-1.5">
          <Money minor={r.price_minor} currency={s.currency} />
          {r.last_price_minor > 0 && r.last_price_minor !== r.price_minor && <ChangeChip bp={Math.round(((r.price_minor - r.last_price_minor) / r.last_price_minor) * 10000)} />}
        </span>
      ),
    },
    { key: 'on_hand', label: t('stock.items.on_hand'), width: '100px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => qtyUnit(r.on_hand, r.unit) },
    { key: 'suggest', label: t('stock.sup.suggest'), width: '90px', align: 'right', mono: true, phone: 'end', render: (r) => (r.suggest_packs > 0 ? <span title={r.why}>{tn('stock.po.packs_n', r.suggest_packs)}</span> : '') },
  ];
  return (
    <Sheet open onClose={onClose} label={s.name} width={720}>
      <SheetHeader
        title={s.name}
        onClose={onClose}
        actions={
          edit ? (
            <Menu icon={MoreHorizontal} label={t('ui.more')} width={220}>
              {(close) => (
                <>
                  <MenuItem icon={Pencil} onClick={() => (close(), setEditing(true))}>
                    {t('stock.sup.edit')}
                  </MenuItem>
                  <MenuItem icon={Sparkle} onClick={() => (close(), void ask())}>
                    {t('stock.sup.ask_agent')}
                  </MenuItem>
                  <MenuItem icon={Archive} onClick={() => (close(), void archive())}>
                    {t('stock.sup.archive')}
                  </MenuItem>
                </>
              )}
            </Menu>
          ) : undefined
        }
      />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-4">
          <div className="ro-panel grid grid-cols-2 gap-x-5 gap-y-3 px-3.5 py-3 sm:grid-cols-4">
            <Fig label={t('stock.sup.channel')} value={<span className="inline-flex items-center gap-1.5"><Icon size={13} aria-hidden />{t('stock.ch.' + s.order_channel)}</span>} />
            <Fig label={t('stock.sup.lead')} value={s.lead_days > 0 ? tn('stock.sup.n_days', s.lead_days) : ''} />
            <Fig label={t('stock.sup.min_order')} value={s.min_order_minor > 0 ? <Money minor={s.min_order_minor} currency={s.currency} /> : ''} />
            <Fig label={t('stock.sup.to_order')} value={tn('stock.sup.items_n', toOrder.length)} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            {s.contact !== '' && <span>{s.contact}</span>}
            {s.email !== '' && <a className="ro-link" href={'mailto:' + s.email}>{s.email}</a>}
            {s.phone !== '' && <span className="ro-mono">{s.phone}</span>}
            {s.whatsapp !== '' && <span className="ro-mono">{s.whatsapp}</span>}
          </div>
          <AgentAskStatus ask={s.ask} reads={['suppliers', 'purchase_orders']} collection="suppliers" />
          <Panel label={t('stock.sup.guide')} flush>
            <DataTable columns={cols} rows={s.guide} rowKey={(r) => r.id} onRowClick={(r) => navigate('/stock/items', { item: r.item })} label={t('stock.sup.guide')} empty={<Empty icon={Truck} title={t('stock.sup.guide_empty')} className="py-8" />} />
          </Panel>
          {s.orders.length > 0 && (
            <Panel label={t('stock.nav.orders')} flush>
              <ul>
                {s.orders.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => navigate('/stock/orders', { order: o.id })} className="ro-focus flex min-h-10 w-full items-center gap-3 border-t border-[var(--ro-hair)] px-3.5 py-2 text-start text-[13px] transition-colors first:border-t-0 hover:bg-[var(--ro-hover)]">
                      <span className="ro-mono text-[12px] text-[var(--ro-muted)]">#{o.number}</span>
                      <span className="min-w-0 flex-1">{tn('stock.po.n_lines', o.lines)}</span>
                      <Money minor={o.total_minor} currency={o.currency} />
                      <PoStatus status={o.status} />
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
      {edit && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ro-line)] px-4 py-3">
          <Button onClick={onClose}>{t('ui.close')}</Button>
          <Button variant="primary" icon={ShoppingCart} busy={busy} disabled={toOrder.length === 0} onClick={() => void draft()}>
            {t('stock.ov.draft_order')}
          </Button>
        </footer>
      )}
      {editing && <SupplierDialog supplier={s} onClose={() => setEditing(false)} onDone={() => setEditing(false)} />}
    </Sheet>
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

/** Add or change a supplier: name and how orders go out on the surface; the rest under More options. */
export function SupplierDialog({ supplier, onClose, onDone }: { supplier?: (Supplier & { currency?: string | undefined }) | undefined; onClose: () => void; onDone: (id: string) => void }): React.JSX.Element {
  const s = supplier;
  const [name, setName] = useState(s?.name ?? '');
  const [channel, setChannel] = useState<string>(s?.order_channel ?? 'email');
  const [email, setEmail] = useState(s?.email ?? '');
  const [whatsapp, setWhatsapp] = useState(s?.whatsapp ?? '');
  const [phone, setPhone] = useState(s?.phone ?? '');
  const [contact, setContact] = useState(s?.contact ?? '');
  const [lead, setLead] = useState<number | null>(s !== undefined && s.lead_days > 0 ? s.lead_days : null);
  const [minOrder, setMinOrder] = useState<number | null>(s !== undefined && s.min_order_minor > 0 ? s.min_order_minor : null);
  const [terms, setTerms] = useState(s?.terms ?? '');
  const [notes, setNotes] = useState(s?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const settings = useOp<{ currency: string }>('stock.settings', {}, [], {});
  const cur = s?.currency ?? settings.data?.currency ?? '';
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const p: Record<string, unknown> = { name: name.trim(), order_channel: channel, email: email.trim(), whatsapp: whatsapp.trim(), phone: phone.trim(), contact: contact.trim(), terms: terms.trim(), notes: notes.trim() };
      if (lead !== null) p['lead_days'] = Math.round(lead);
      const mo = majorParam(minOrder, cur);
      if (mo !== undefined) p['min_order'] = mo;
      const r = s !== undefined ? await op<Supplier>('suppliers.update', { ...p, supplier: s.id }) : await op<Supplier>('suppliers.add', p);
      changed('suppliers');
      onDone(r.id);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const chans = useMemo(() => ['email', 'whatsapp', 'portal', 'phone'], []);
  return (
    <Dialog
      open
      onClose={onClose}
      title={s !== undefined ? t('stock.sup.edit') : t('stock.sup.new')}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={name.trim() === ''} onClick={() => void go()}>
            {s !== undefined ? t('ui.save') : t('stock.sup.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('stock.f.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('stock.f.name')} autoFocus maxLength={120} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('stock.sup.channel')}>
            <Select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label={t('stock.sup.channel')}>
              {chans.map((c) => (
                <option key={c} value={c}>
                  {t('stock.ch.' + c)}
                </option>
              ))}
            </Select>
          </Field>
          {channel === 'whatsapp' ? (
            <Field label={t('stock.sup.whatsapp')}>
              <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} aria-label={t('stock.sup.whatsapp')} inputMode="tel" maxLength={40} />
            </Field>
          ) : channel === 'phone' ? (
            <Field label={t('stock.sup.phone')}>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t('stock.sup.phone')} inputMode="tel" maxLength={40} />
            </Field>
          ) : (
            <Field label={t('stock.sup.email')}>
              <Input value={email} onChange={(e) => setEmail(e.target.value)} aria-label={t('stock.sup.email')} inputMode="email" maxLength={160} />
            </Field>
          )}
        </div>
        <Disclosure>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('stock.sup.contact')}>
              <Input value={contact} onChange={(e) => setContact(e.target.value)} aria-label={t('stock.sup.contact')} maxLength={120} />
            </Field>
            <Field label={t('stock.sup.email')}>
              <Input value={email} onChange={(e) => setEmail(e.target.value)} aria-label={t('stock.sup.email')} inputMode="email" maxLength={160} />
            </Field>
            <Field label={t('stock.sup.whatsapp')}>
              <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} aria-label={t('stock.sup.whatsapp')} inputMode="tel" maxLength={40} />
            </Field>
            <Field label={t('stock.sup.phone')}>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t('stock.sup.phone')} inputMode="tel" maxLength={40} />
            </Field>
            <Field label={t('stock.sup.lead')} unit={t('stock.sup.days')}>
              <DecimalInput value={lead} onChange={setLead} label={t('stock.sup.lead')} />
            </Field>
            <Field label={t('stock.sup.min_order')}>
              <MoneyInput value={minOrder} onChange={setMinOrder} currency={cur || 'USD'} label={t('stock.sup.min_order')} />
            </Field>
            <Field label={t('stock.sup.terms')} className="sm:col-span-2">
              <Input value={terms} onChange={(e) => setTerms(e.target.value)} aria-label={t('stock.sup.terms')} maxLength={200} />
            </Field>
            <Field label={t('stock.f.notes')} className="sm:col-span-2">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} aria-label={t('stock.f.notes')} maxLength={1000} minRows={2} />
            </Field>
          </div>
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}
