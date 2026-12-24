/**
 * Catering and events: requests taken on the phone, by your AI agent or
 * from the outlet's public request form; a quote (drafted by your AI agent
 * or a person) and the reply a person sends; won or lost.
 */
import { useEffect, useState } from 'react';
import { ChefHat, Copy, Plus, Sparkle, X } from 'lucide-react';
import { AgentAskStatus } from '../../components/agent.tsx';
import { Button, DataTable, DecimalInput, Dialog, Disclosure, Empty, Fact, Field, IconButton, Input, LoadError, Loading, Money, MoneyInput, Notice, Panel, Segmented, Sheet, SheetHeader, Tag, Textarea, majorParam, toast } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import type { Lead } from '../../components/reach/types.ts';
import { copyText, errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { fmtDay, number } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { setQuery } from '../../lib/router.ts';

const READS = ['catering_leads', 'asks'];
const STATUSES: Lead['status'][] = ['new', 'quoted', 'won', 'lost'];

function tone(s: Lead['status']): 'warn' | 'rh' | 'good' | 'faint' {
  return s === 'new' ? 'warn' : s === 'quoted' ? 'rh' : s === 'won' ? 'good' : 'faint';
}

export function CateringTab({ adding, query }: { adding: number; query: URLSearchParams }): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const edit = can(who, 'reach', 'edit');
  const list = useOp<{ leads: Lead[] }>('catering.list', {}, READS, { name: 'catering.list', minGap: 1500 });
  const o = useOp<{ public_slug: string }>('outlets.get', { outlet }, ['outlets'], { name: 'outlets.get.slug' });
  const [newOpen, setNewOpen] = useState(false);
  useEffect(() => {
    if (adding > 0) setNewOpen(true);
  }, [adding]);
  const open = query.get('lead') ?? '';
  const d = list.data;
  if (d === null) return list.error !== null ? <LoadError message={list.error} onRetry={list.reload} /> : <Loading />;
  const cols: Column<Lead>[] = [
    { key: 'name', label: t('re.cat.col.who'), width: 'minmax(160px,2fr)', phone: 'title', render: (l) => <span className="ro-wrap min-w-0 font-medium">{l.name}</span> },
    { key: 'day', label: t('re.cat.col.day'), width: '110px', render: (l) => (l.day !== '' ? fmtDay(l.day, { weekday: true }) : '') },
    { key: 'guests', label: t('re.cat.col.guests'), width: '80px', align: 'right', mono: true, render: (l) => (l.guests > 0 ? number(l.guests) : '') },
    { key: 'budget', label: t('re.cat.col.budget'), width: '120px', align: 'right', mono: true, hideBelow: 'lg', render: (l) => (l.budget_minor > 0 ? <Money minor={l.budget_minor} currency={l.currency} /> : '') },
    { key: 'status', label: t('re.cat.col.status'), width: '100px', phone: 'end', render: (l) => <Tag tone={tone(l.status)}>{t('re.cat.st.' + l.status)}</Tag> },
    { key: 'source', label: t('re.cat.col.source'), width: '100px', hideBelow: 'lg', render: (l) => t('re.cat.src.' + (l.source || 'phone')) },
  ];
  const slug = o.data?.public_slug ?? '';
  const formUrl = slug !== '' ? window.location.href.split('#')[0] + '#/p/catering/' + slug : '';
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {d.leads.length === 0 ? (
        <Empty icon={ChefHat} title={t('re.cat.empty')} />
      ) : (
        <div className="ro-panel">
          <DataTable columns={cols} rows={d.leads} rowKey={(l) => l.id} onRowClick={(l) => setQuery({ lead: l.id })} label={t('re.tab.catering')} />
        </div>
      )}
      {formUrl !== '' && (
        <Disclosure label={t('re.cat.form')}>
          <div className="flex min-w-0 items-center gap-2">
            <Input value={formUrl} readOnly aria-label={t('re.cat.form')} className="ro-mono min-w-0 flex-1 text-[12px]" />
            <IconButton icon={Copy} label={t('ui.copy')} onClick={() => void copyText(formUrl).then((ok) => ok && toast.success(t('ui.copied')))} />
          </div>
        </Disclosure>
      )}
      {newOpen && <NewLeadDialog onClose={() => setNewOpen(false)} />}
      {open !== '' && <LeadSheet key={open} id={open} edit={edit} onClose={() => setQuery({ lead: null })} />}
    </div>
  );
}

function NewLeadDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { outlet } = useOutlet();
  const [f, setF] = useState({ name: '', phone: '', email: '', day: '', guests: '', note: '' });
  const [budget, setBudget] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ lead: Lead }>('catering.add', { name: f.name, phone: f.phone, email: f.email, day: f.day, guests: f.guests !== '' ? Number(f.guests) : undefined, budget: majorParam(budget, outlet.currency), note: f.note }, { quiet: true });
      changed('catering_leads');
      onClose();
      setQuery({ lead: r.lead.id });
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
      title={t('re.cat.new')}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={f.name.trim() === '' || (f.phone.trim() === '' && f.email.trim() === '')} onClick={() => void save()}>
            {t('re.cat.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('re.cat.who')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus aria-label={t('re.cat.who')} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('gu.phone')}>
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" aria-label={t('gu.phone')} />
          </Field>
          <Field label={t('gu.email')}>
            <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} inputMode="email" aria-label={t('gu.email')} />
          </Field>
          <Field label={t('re.cat.col.day')}>
            <Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} aria-label={t('re.cat.col.day')} />
          </Field>
          <Field label={t('re.cat.col.guests')}>
            <Input value={f.guests} onChange={(e) => setF({ ...f, guests: e.target.value.replace(/[^0-9]/g, '') })} inputMode="numeric" aria-label={t('re.cat.col.guests')} className="ro-mono" />
          </Field>
        </div>
        <Field label={t('re.cat.col.budget')} optional>
          <MoneyInput value={budget} onChange={setBudget} currency={outlet.currency} label={t('re.cat.col.budget')} className="sm:max-w-[220px]" />
        </Field>
        <Field label={t('re.cat.note')}>
          <Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} aria-label={t('re.cat.note')} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

type Line = { name: string; qty: number; unit_minor: number; item?: string | undefined };

function LeadSheet({ id, edit, onClose }: { id: string; edit: boolean; onClose: () => void }): React.JSX.Element {
  const l = useOp<Lead>('catering.get', { lead: id }, READS);
  const d = l.data;
  const [lines, setLines] = useState<Line[]>([]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    if (d === null) return;
    setLines(d.quote.lines ?? []);
    setReply(d.quote.reply ?? '');
  }, [d]);
  if (d === null)
    return (
      <Sheet open onClose={onClose} width={600} label={t('re.tab.catering')}>
        <SheetHeader title={t('re.tab.catering')} onClose={onClose} />
        {l.error !== null ? <LoadError message={l.error} onRetry={l.reload} /> : <Loading />}
      </Sheet>
    );
  const total = lines.reduce((a, x) => a + Math.round(x.qty * x.unit_minor), 0);
  const dirty = JSON.stringify(lines) !== JSON.stringify(d.quote.lines ?? []) || reply !== (d.quote.reply ?? '');
  const run = async (what: string, name: 'catering.update' | 'catering.ask', params: Record<string, unknown>): Promise<void> => {
    setBusy(what);
    try {
      await op(name, { lead: d.id, ...params });
      changed('catering_leads', 'asks');
      toast.success(name === 'catering.ask' ? t('re.asked') : t('ui.saved'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  return (
    <Sheet open onClose={onClose} width={640} label={d.name}>
      <SheetHeader title={d.name} onClose={onClose} actions={<Tag tone={tone(d.status)}>{t('re.cat.st.' + d.status)}</Tag>} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-4">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Fact label={t('re.cat.col.day')}>{d.day !== '' ? fmtDay(d.day, { weekday: true }) : '-'}</Fact>
            <Fact label={t('re.cat.col.guests')} mono>
              {d.guests > 0 ? d.guests : '-'}
            </Fact>
            <Fact label={t('re.cat.col.budget')} mono>
              {d.budget_minor > 0 ? formatMoney(d.budget_minor, d.currency) : '-'}
            </Fact>
            <Fact label={t('gu.phone')} mono>
              {d.phone !== '' ? <a className="ro-link" href={'tel:' + d.phone}>{d.phone}</a> : '-'}
            </Fact>
            <Fact label={t('gu.email')}>{d.email !== '' ? <a className="ro-link ro-wrap" href={'mailto:' + d.email}>{d.email}</a> : '-'}</Fact>
            <Fact label={t('re.cat.col.source')}>{t('re.cat.src.' + (d.source || 'phone'))}</Fact>
          </div>
          {d.note !== '' && <p className="ro-wrap whitespace-pre-line rounded-[var(--ro-radius)] bg-[var(--ro-sunk)] px-3 py-2 text-[13px]">{d.note}</p>}
          {d.ask !== null && <AgentAskStatus ask={d.ask} reads={['catering_leads']} collection="catering_leads" />}
          <Panel
            index="01"
            label={t('re.cat.quote')}
            aside={edit ? <IconButton icon={Plus} label={t('re.cat.add_line')} onClick={() => setLines(lines.concat([{ name: '', qty: 1, unit_minor: 0 }]))} /> : undefined}
          >
            {lines.length === 0 ? (
              <div className="py-3 text-center text-[13px] text-[var(--ro-muted)]">{t('re.cat.no_quote')}</div>
            ) : (
              <ul className="flex flex-col gap-2">
                {lines.map((x, i) => (
                  <li key={i} className="grid min-w-0 grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-2 border-b border-[var(--ro-hair)] pb-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_64px_minmax(96px,140px)_auto] sm:border-b-0 sm:pb-0">
                    <Input value={x.name} onChange={(e) => setLines(lines.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} disabled={!edit} aria-label={t('re.cat.item')} className="col-span-3 sm:col-span-1" />
                    <DecimalInput value={x.qty} onChange={(v) => setLines(lines.map((y, j) => (j === i ? { ...y, qty: v ?? 0 } : y)))} disabled={!edit} decimals={2} label={t('re.cat.qty')} />
                    <MoneyInput value={x.unit_minor} onChange={(v) => setLines(lines.map((y, j) => (j === i ? { ...y, unit_minor: v ?? 0 } : y)))} currency={d.currency} label={t('re.cat.unit')} />
                    {edit ? <IconButton icon={X} label={t('ui.remove')} onClick={() => setLines(lines.filter((_, j) => j !== i))} /> : <span />}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex items-baseline justify-end gap-3 border-t border-[var(--ro-hair)] pt-2">
              <span className="ro-label">{t('re.cat.total')}</span>
              <Money minor={total} currency={d.currency} className="text-[15px] font-semibold" />
            </div>
          </Panel>
          <Field label={t('re.cat.reply')}>
            <Textarea value={reply} onChange={(e) => setReply(e.target.value)} disabled={!edit} minRows={4} aria-label={t('re.cat.reply')} />
          </Field>
          {edit && (
            <div className="flex flex-wrap items-center gap-2">
              <Segmented value={d.status} onChange={(v) => void run('status', 'catering.update', { status: v })} size="sm" label={t('re.cat.col.status')} options={STATUSES.map((s) => ({ value: s, label: t('re.cat.st.' + s) }))} />
              <span className="flex-1" />
              {(d.ask === null || !d.ask.open) && (
                <Button variant="ghost" icon={Sparkle} busy={busy === 'ask'} onClick={() => void run('ask', 'catering.ask', {})}>
                  {t('re.cat.ask_agent')}
                </Button>
              )}
              {reply !== '' && (
                <Button icon={Copy} onClick={() => void copyText(reply).then((ok) => ok && toast.success(t('ui.copied')))}>
                  {t('re.cat.copy_reply')}
                </Button>
              )}
              <Button variant="primary" busy={busy === 'save'} disabled={!dirty} onClick={() => void run('save', 'catering.update', { quote: { lines, total_minor: total, reply } })}>
                {t('re.cat.save_quote')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
