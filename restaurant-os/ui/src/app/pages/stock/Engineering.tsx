/**
 * Menu engineering (Kasavana and Smith) per menu category: a scatter of
 * popularity (share of the category's units) against contribution margin,
 * the 70%-of-1/n line and the average margin dashed, the quadrants named
 * (Stars, Plowhorses, Puzzles, Dogs). A dot or a row opens the dish: its
 * figures, your AI agent's review, and "Ask for a review".
 */
import { useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, ChartScatter, Sparkle } from 'lucide-react';
import { Button, DataTable, Empty, LoadError, Loading, Money, PageBody, PageHeader, Panel, Segmented, Select, Sheet, SheetHeader } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { Legend } from '../../components/reports/charts.tsx';
import { AgentAskStatus, askToast } from '../../components/agent.tsx';
import type { AskAnswer } from '../../components/agent.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { addDays, today } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { AgentMark, CLASS_COLOR, ClassTag, pct, qty } from '../../components/stock/bits.tsx';
import { Scatter } from '../../components/stock/charts.tsx';
import type { EngAnswer, EngClass, EngItem } from '../../components/stock/types.ts';

type Span = '7' | '30' | '90';

export function EngineeringPage({ query }: PageProps): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const who = useWho();
  const edit = can(who, 'stock', 'edit') || can(who, 'menu', 'edit');
  const spanQ = query.get('days') ?? '30';
  const span: Span = spanQ === '7' || spanQ === '90' ? spanQ : '30';
  const to = today();
  const from = addDays(to, -(Number(span) - 1));
  const live = useOp<EngAnswer>('engineering.report', { outlet, from, to }, ['sales', 'recipes', 'stock_items', 'menu_items', 'supplier_items'], { keep: true, minGap: 5000 });
  const d = live.data;
  const catQ = query.get('category') ?? '';
  const cat = d?.categories.find((c) => c.category === catQ) ?? d?.categories[0];
  const pick = query.get('item') ?? '';
  const cur = d?.currency ?? '';
  const money = (v: number): string => formatMoney(Math.round(v), cur);
  const dots = useMemo(() => (cat?.items ?? []).filter((x) => x.cm_minor !== null).map((x) => ({ key: x.item, name: x.name, x: x.mix_bp / 10000, y: x.cm_minor ?? 0, cls: x.class, size: 5 + Math.sqrt(x.qty) })), [cat]);
  const cols: Column<EngItem>[] = [
    {
      key: 'name',
      label: t('stock.rec.dish'),
      width: 'minmax(160px,2fr)',
      phone: 'title',
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="ro-wrap min-w-0">{r.name}</span>
          {r.ask !== null && r.ask.ended_at !== '' && r.ask.result !== '' && <AgentMark title={t('stock.eng.reviewed')} />}
        </span>
      ),
    },
    { key: 'qty', label: t('stock.eng.sold'), width: '80px', align: 'right', mono: true, sort: (r) => r.qty, render: (r) => qty(r.qty) },
    { key: 'mix', label: t('stock.eng.mix'), width: '120px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => pct(r.mix_bp) },
    { key: 'price', label: t('stock.rec.price'), width: '100px', align: 'right', mono: true, hideBelow: 'xl', render: (r) => (r.price_minor !== null ? <Money minor={r.price_minor} currency={cur} /> : '') },
    { key: 'cost', label: t('stock.panel.cost'), width: '100px', align: 'right', mono: true, hideBelow: 'lg', render: (r) => (r.cost_minor !== null ? <Money minor={r.cost_minor} currency={cur} /> : '') },
    { key: 'cm', label: t('stock.eng.cm'), width: '100px', align: 'right', mono: true, sort: (r) => r.cm_minor ?? -1e12, render: (r) => (r.cm_minor !== null ? <Money minor={r.cm_minor} currency={cur} /> : '') },
    { key: 'class', label: t('stock.eng.class'), width: '200px', phone: 'end', render: (r) => <ClassTag cls={r.class} /> },
  ];
  const chosen = cat?.items.find((x) => x.item === pick) ?? null;
  return (
    <>
      <PageHeader title={t('stock.nav.engineering')} />
      <PageBody>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {d !== null && d.categories.length > 0 && (
            <Select value={cat?.category ?? ''} onChange={(e) => setQuery({ category: e.target.value, item: null })} aria-label={t('stock.f.category')} className="w-auto">
              {d.categories.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
          <Segmented value={span} onChange={(v) => setQuery({ days: v === '30' ? null : v })} label={t('stock.eng.period')} options={(['7', '30', '90'] as Span[]).map((s) => ({ value: s, label: t('stock.eng.days', { n: s }) }))} />
        </div>
        {d === null ? (
          live.error !== null ? (
            <LoadError message={live.error} onRetry={live.reload} />
          ) : (
            <Loading />
          )
        ) : cat === undefined ? (
          <Empty icon={ChartScatter} title={t('stock.eng.empty')} action={<Button onClick={() => navigate('/menu')}>{t('stock.eng.to_menu')}</Button>} />
        ) : (
          <div className="flex flex-col gap-3">
            <Panel
              index="01"
              label={t('stock.eng.matrix')}
              aside={<Legend items={(['star', 'plowhorse', 'puzzle', 'dog'] as EngClass[]).map((k) => ({ label: tn('stock.eng.legend_n', cat.counts[k], { name: t('stock.eng.' + k) }), color: CLASS_COLOR[k] }))} />}
            >
              {dots.length === 0 ? (
                <Empty icon={BookOpen} title={t('stock.eng.no_costs')} action={<Button onClick={() => navigate('/stock/recipes')}>{t('stock.nav.recipes')}</Button>} className="py-8" />
              ) : (
                <Scatter dots={dots} xLine={cat.threshold_bp / 10000} yLine={cat.avg_cm_minor} formatX={(v) => pct(Math.round(v * 10000), 0)} formatY={money} label={t('stock.eng.matrix')} onPick={(k) => setQuery({ item: k })} selected={pick} />
              )}
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[var(--ro-muted)]">
                <span>
                  {t('stock.eng.threshold')} <span className="ro-num text-[var(--ro-ink)]">{t('stock.eng.threshold_val', { pct: pct(cat.threshold_bp) })}</span>
                </span>
                <span>
                  {t('stock.eng.avg_cm')} <span className="ro-mono ro-num text-[var(--ro-ink)]">{cat.avg_cm_minor !== null ? money(cat.avg_cm_minor) : ''}</span>
                </span>
                <span>
                  {t('stock.eng.units')} <span className="ro-num text-[var(--ro-ink)]">{t('stock.eng.units_val', { n: qty(cat.units) })}</span>
                </span>
              </div>
            </Panel>
            <Panel index="02" label={t('stock.eng.items')} flush>
              <DataTable columns={cols} rows={cat.items} rowKey={(r) => r.item} onRowClick={(r) => setQuery({ item: r.item })} label={t('stock.eng.items')} empty={<Empty icon={BookOpen} title={t('stock.eng.empty')} className="py-8" />} />
            </Panel>
          </div>
        )}
      </PageBody>
      {chosen !== null && <DishSheet item={chosen} cur={cur} outlet={outlet} edit={edit} onClose={() => setQuery({ item: null })} />}
    </>
  );
}

function DishSheet({ item, cur, outlet, edit, onClose }: { item: EngItem; cur: string; outlet: string; edit: boolean; onClose: () => void }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const ask = async (): Promise<void> => {
    setBusy(true);
    try {
      const r = await op<{ already: boolean; agent_ask?: AskAnswer }>('engineering.ask', { item: item.item, outlet });
      changed('menu_items');
      askToast(r, t('stock.eng.asked'), t('stock.eng.already'));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const review = item.ask !== null && item.ask.ended_at !== '' ? item.ask.result : '';
  return (
    <Sheet open onClose={onClose} label={item.name} width={480}>
      <SheetHeader title={item.name} onClose={onClose} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-4">
          <ClassTag cls={item.class} />
          <div className="ro-panel grid grid-cols-2 gap-x-5 gap-y-3 px-3.5 py-3">
            <Fig label={t('stock.eng.sold')} value={qty(item.qty)} />
            <Fig label={t('stock.eng.mix')} value={pct(item.mix_bp)} />
            <Fig label={t('stock.rec.price')} value={item.price_minor !== null ? <Money minor={item.price_minor} currency={cur} /> : ''} />
            <Fig label={t('stock.panel.cost')} value={item.cost_minor !== null ? <Money minor={item.cost_minor} currency={cur} /> : ''} />
            <Fig label={t('stock.eng.cm')} value={item.cm_minor !== null ? <Money minor={item.cm_minor} currency={cur} /> : ''} />
            <Fig label={t('stock.eng.total_cm')} value={item.total_cm_minor !== null ? <Money minor={item.total_cm_minor} currency={cur} /> : ''} />
          </div>
          {review !== '' && (
            <section className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2.5">
              <div className="mb-1.5 flex items-center gap-2">
                <AgentMark />
                <span className="ro-label">{t('stock.eng.review')}</span>
              </div>
              <p className="ro-wrap text-[13px] leading-5">{review}</p>
            </section>
          )}
          <AgentAskStatus ask={item.ask} reads={['menu_items']} collection="menu_items" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" iconRight={ArrowUpRight} onClick={() => navigate('/menu/items/' + item.item)}>
              {t('stock.eng.open_menu')}
            </Button>
            <Button size="sm" variant="ghost" iconRight={ArrowUpRight} onClick={() => navigate('/stock/recipes', { item: item.item })}>
              {t('stock.eng.open_recipe')}
            </Button>
          </div>
        </div>
      </div>
      {edit && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ro-line)] px-4 py-3">
          <Button onClick={onClose}>{t('ui.close')}</Button>
          <Button variant="primary" icon={Sparkle} busy={busy} disabled={item.ask !== null && item.ask.open} onClick={() => void ask()}>
            {t('stock.eng.ask')}
          </Button>
        </footer>
      )}
    </Sheet>
  );
}

function Fig({ label, value }: { label: string; value: React.ReactNode }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <div className="ro-label truncate">{label}</div>
      <div className="ro-mono ro-num mt-1 truncate text-[15px]">{value}</div>
    </div>
  );
}
