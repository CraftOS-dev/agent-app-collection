/**
 * The allergen matrix: every menu item against the outlet country's allergen
 * list, from the recipes (rolled up from the ingredients) and from the menu
 * item itself, with allergens that only come with an option and what a dish
 * may contain through cross contact. "Free from" answers the guest's
 * question in one tap. A manager signs each row off; a later recipe or menu
 * change shows as "changed since checked". Print it on A4 for the pass.
 */
import { useMemo, useState } from 'react';
import { CircleCheck, Download, Printer, Search, ShieldAlert, TriangleAlert, Wheat } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { download, errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { fmtDateTime } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { allergenList } from '../../lib/allergens.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { Button, Empty, LoadError, Loading, Notice, PageBody, PageHeader, Panel, SearchInput, Select, Sheet, SheetHeader, Tag } from '../../components/ui.tsx';
import type { Matrix, MatrixRow } from '../../components/safety/types.ts';

const READ = ['menu_items', 'recipes', 'stock_items', 'allergen_checks', 'modifier_options'];

export function Cell({ row, code }: { row: MatrixRow; code: string }): React.JSX.Element | null {
  const src = row.codes[code];
  if (src !== undefined) return <span title={t(`safety.alg.src.${src}`)} aria-label={t(`safety.alg.src.${src}`)} className="inline-block size-3 rounded-full bg-[var(--ro-bad)]" />;
  if (row.may.includes(code)) return <span title={t('safety.alg.may')} aria-label={t('safety.alg.may')} className="inline-block size-3 rounded-full border-2 border-[var(--ro-bad)]" />;
  const opt = row.options[code];
  if (opt !== undefined) return <span title={t('safety.alg.in_option', { list: opt.join(', ') })} aria-label={t('safety.alg.option')} className="inline-block size-2.5 rounded-full bg-[var(--ro-muted)]" />;
  return null;
}

export function Legend(): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--ro-muted)]">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-full bg-[var(--ro-bad)]" />
        {t('safety.alg.contains')}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-full border-2 border-[var(--ro-bad)]" />
        {t('safety.alg.may')}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block size-2.5 rounded-full bg-[var(--ro-muted)]" />
        {t('safety.alg.option')}
      </span>
    </div>
  );
}

function RowSheet({ m, row, onClose }: { m: Matrix; row: MatrixRow; onClose: () => void }): React.JSX.Element {
  const who = useWho();
  const full = can(who, 'safety', 'full');
  const menuEdit = can(who, 'menu', 'edit');
  const [may, setMay] = useState<string[]>(row.may);
  const [busy, setBusy] = useState('');
  const names: Record<string, string> = {};
  for (const a of m.allergens) names[a.code] = a.name;
  const manual = Object.keys(row.codes).filter((c) => row.codes[c] === 'manual' || row.codes[c] === 'both');
  const fromRecipe = Object.keys(row.codes).filter((c) => row.codes[c] === 'recipe' || row.codes[c] === 'both');
  const toggleManual = async (code: string): Promise<void> => {
    setBusy(code);
    const next = manual.includes(code) ? manual.filter((c) => c !== code) : [...manual, code];
    try {
      await op('items.update', { item: row.item, allergens: next }, { quiet: true });
      changed('menu_items');
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy('');
    }
  };
  const signOff = async (): Promise<void> => {
    setBusy('check');
    try {
      await op('allergens.check', { outlet: m.outlet, item: row.item, may_contain: may });
      changed('allergen_checks');
      toast.success(t('safety.alg.checked_toast'));
      onClose();
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const chip = (code: string, on: boolean, tone: 'bad' | 'ring' | 'none', click?: () => void): React.JSX.Element => (
    <button
      key={code}
      type="button"
      disabled={click === undefined || busy !== ''}
      aria-pressed={on}
      onClick={click}
      className={cn(
        'ro-focus min-h-9 rounded-full border px-3 text-[13px] transition-colors disabled:cursor-default',
        on && tone === 'bad' && 'border-[var(--ro-bad)] bg-[var(--ro-bad)] text-[var(--ro-page)]',
        on && tone === 'ring' && 'border-[var(--ro-bad)] bg-[var(--ro-bad-soft)] text-[var(--ro-bad)]',
        !on && 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)]',
        click !== undefined && 'hover:border-[var(--ro-line-2)]',
      )}
    >
      {names[code] ?? code}
    </button>
  );
  return (
    <Sheet open onClose={onClose} width={560} label={row.name}>
      <SheetHeader title={row.name} onClose={onClose} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-5">
          {row.checked !== null && (
            <Notice tone={row.checked.changed ? 'warn' : 'good'}>{row.checked.changed ? t('safety.alg.changed_line', { name: row.checked.by, when: fmtDateTime(row.checked.at) }) : t('safety.alg.checked_line', { name: row.checked.by, when: fmtDateTime(row.checked.at) })}</Notice>
          )}
          <section className="flex flex-col gap-2">
            <h3 className="ro-label">{t('safety.alg.from_recipe')}</h3>
            {!row.recipe ? (
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--ro-warn)]">
                <TriangleAlert size={14} aria-hidden />
                {t('safety.alg.no_recipe')}
                {can(who, 'stock', 'view') && (
                  <Button size="sm" onClick={() => navigate('/stock/recipes')}>
                    {t('safety.alg.to_recipes')}
                  </Button>
                )}
              </div>
            ) : fromRecipe.length === 0 ? (
              <div className="text-[13px] text-[var(--ro-muted)]">{t('safety.alg.none_found')}</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">{fromRecipe.map((c) => chip(c, true, 'bad'))}</div>
            )}
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="ro-label">{t('safety.alg.from_menu')}</h3>
            <div className="flex flex-wrap gap-1.5">{m.allergens.map((a) => chip(a.code, manual.includes(a.code), 'bad', menuEdit ? () => void toggleManual(a.code) : undefined))}</div>
          </section>
          {Object.keys(row.options).length > 0 && (
            <section className="flex flex-col gap-1.5">
              <h3 className="ro-label">{t('safety.alg.options')}</h3>
              <ul className="flex flex-col gap-1">
                {Object.keys(row.options).map((c) => (
                  <li key={c} className="ro-wrap text-[13px]">
                    <span className="font-medium">{names[c] ?? c}</span>
                    <span className="text-[var(--ro-muted)]">{` · ${(row.options[c] ?? []).join(', ')}`}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="flex flex-col gap-2">
            <h3 className="ro-label">{t('safety.alg.may')}</h3>
            <div className="flex flex-wrap gap-1.5">{m.allergens.filter((a) => row.codes[a.code] === undefined).map((a) => chip(a.code, may.includes(a.code), 'ring', full ? () => setMay(may.includes(a.code) ? may.filter((x) => x !== a.code) : [...may, a.code]) : undefined))}</div>
          </section>
          {row.other.length > 0 && (
            <section className="flex flex-col gap-1.5">
              <h3 className="ro-label">{t('safety.alg.other')}</h3>
              <div className="flex flex-wrap gap-1.5">
                {row.other.map((c) => (
                  <Tag key={c} tone="neutral">
                    {c}
                  </Tag>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      {full && (
        <footer className="flex shrink-0 justify-end gap-2 border-t border-[var(--ro-line)] px-4 py-3">
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={CircleCheck} busy={busy === 'check'} onClick={() => void signOff()}>
            {t('safety.alg.sign_off')}
          </Button>
        </footer>
      )}
    </Sheet>
  );
}

export function AllergensPage(): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const live = useOp<Matrix>('allergens.matrix', { outlet }, READ, { keep: true, name: 'safety.matrix' });
  const [q, setQ] = useState('');
  const [free, setFree] = useState('');
  const [open, setOpen] = useState<MatrixRow | null>(null);
  const m = useMemo(() => (live.data !== null ? { ...live.data, allergens: allergenList(live.data.allergens) } : null), [live.data]);
  const rows = useMemo(() => {
    if (m === null) return [];
    const s = q.trim().toLowerCase();
    return m.rows.filter((r) => (s === '' || r.name.toLowerCase().includes(s) || r.category_name.toLowerCase().includes(s)) && (free === '' || (r.codes[free] === undefined && !r.may.includes(free) && r.options[free] === undefined)));
  }, [m, q, free]);
  const current = open !== null && m !== null ? (m.rows.find((r) => r.item === open.item) ?? open) : null;
  let lastCat = '';
  return (
    <>
      <PageHeader title={t('safety.nav.allergens')}>
        {m !== null && m.rows.length > 0 && (
          <>
            <Button icon={Download} onClick={() => void download('allergens.export', { outlet }, 'save', 'allergens.csv')}>
              {t('safety.alg.export')}
            </Button>
            <Button variant="primary" icon={Printer} onClick={() => navigate('/print/safety/allergens')}>
              {t('safety.alg.print')}
            </Button>
          </>
        )}
      </PageHeader>
      <PageBody>
        {m === null ? (
          live.error !== null ? (
            <LoadError message={live.error} onRetry={live.reload} />
          ) : (
            <Loading />
          )
        ) : m.rows.length === 0 ? (
          <Empty icon={Wheat} title={t('safety.alg.no_items')} />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput value={q} onChange={setQ} label={t('safety.alg.search')} placeholder={t('safety.alg.search')} className="w-full sm:w-64" />
              <Select value={free} onChange={(e) => setFree(e.target.value)} aria-label={t('safety.alg.free_from')} className="w-auto min-w-[180px]">
                <option value="">{t('safety.alg.free_any')}</option>
                {m.allergens.map((a) => (
                  <option key={a.code} value={a.code}>
                    {t('safety.alg.free_of', { name: a.name })}
                  </option>
                ))}
              </Select>
              <span className="ms-auto text-[12px] text-[var(--ro-muted)]">{[tn('safety.alg.items', rows.length), tn('safety.alg.checked_n', m.counts.checked), m.counts.changed > 0 ? tn('safety.alg.changed_n', m.counts.changed) : ''].filter((x) => x !== '').join(' · ')}</span>
            </div>
            <Legend />
            <Panel flush className="overflow-hidden">
              <div className="ro-scroll hidden overflow-x-auto sm:block">
                <table className="w-max min-w-full border-collapse text-[13px]">
                  <thead>
                    <tr>
                      <th className="sticky start-0 z-[1] min-w-[200px] max-w-[260px] border-b border-[var(--ro-line)] bg-[var(--ro-panel)] px-3.5 py-2 text-start align-bottom">
                        <span className="ro-label">{t('safety.alg.item')}</span>
                      </th>
                      {m.allergens.map((a) => (
                        <th key={a.code} className="w-9 border-b border-s border-[var(--ro-hair)] border-b-[var(--ro-line)] px-1 py-2 align-bottom">
                          <span className="ro-label mx-auto block max-h-[190px] overflow-hidden text-ellipsis whitespace-nowrap [writing-mode:vertical-rl] rotate-180" title={a.name}>
                            {a.name}
                          </span>
                        </th>
                      ))}
                      <th className="border-b border-s border-[var(--ro-hair)] border-b-[var(--ro-line)] px-3 py-2 text-start align-bottom">
                        <span className="ro-label">{t('safety.alg.check')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const head = r.category_name !== lastCat;
                      lastCat = r.category_name;
                      return [
                        head ? (
                          <tr key={'c' + r.category}>
                            <td colSpan={m.allergens.length + 2} className="sticky start-0 bg-[var(--ro-sunk)] px-3.5 py-1">
                              <span className="ro-label">{r.category_name}</span>
                            </td>
                          </tr>
                        ) : null,
                        <tr key={r.item} onClick={() => setOpen(r)} className="cursor-pointer transition-colors hover:bg-[var(--ro-hover)]">
                          <td className="sticky start-0 z-[1] max-w-[260px] border-t border-[var(--ro-hair)] bg-[var(--ro-panel)] px-3.5 py-2">
                            <span className="ro-wrap block font-medium">{r.name}</span>
                            {!r.recipe && <span className="block text-[11px] text-[var(--ro-warn)]">{t('safety.alg.no_recipe_short')}</span>}
                          </td>
                          {m.allergens.map((a) => (
                            <td key={a.code} className="border-s border-t border-[var(--ro-hair)] text-center">
                              <Cell row={r} code={a.code} />
                            </td>
                          ))}
                          <td className="whitespace-nowrap border-s border-t border-[var(--ro-hair)] px-3 py-2">
                            {r.checked === null ? null : r.checked.changed ? (
                              <span className="inline-flex items-center gap-1 text-[12px] text-[var(--ro-warn)]">
                                <ShieldAlert size={13} aria-hidden />
                                {t('safety.alg.changed')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[12px] text-[var(--ro-good)]">
                                <CircleCheck size={13} aria-hidden />
                                {t('safety.alg.checked')}
                              </span>
                            )}
                          </td>
                        </tr>,
                      ];
                    })}
                  </tbody>
                </table>
              </div>
              <ul className="sm:hidden">
                {rows.map((r) => {
                  const names = m.allergens.filter((a) => r.codes[a.code] !== undefined).map((a) => a.name);
                  const mays = m.allergens.filter((a) => r.may.includes(a.code)).map((a) => a.name);
                  return (
                    <li key={r.item}>
                      <button type="button" onClick={() => setOpen(r)} className="ro-focus flex w-full flex-col gap-1.5 border-t border-[var(--ro-hair)] px-3.5 py-3 text-start first:border-t-0 hover:bg-[var(--ro-hover)]">
                        <span className="flex w-full items-center gap-2">
                          <span className="ro-wrap min-w-0 flex-1 text-[14px] font-semibold">{r.name}</span>
                          {r.checked !== null && (r.checked.changed ? <ShieldAlert size={14} aria-label={t('safety.alg.changed')} className="shrink-0 text-[var(--ro-warn)]" /> : <CircleCheck size={14} aria-label={t('safety.alg.checked')} className="shrink-0 text-[var(--ro-good)]" />)}
                        </span>
                        {names.length > 0 ? (
                          <span className="flex flex-wrap gap-1">
                            {names.map((n) => (
                              <span key={n} className="rounded-full bg-[var(--ro-bad)] px-2 py-0.5 text-[12px] text-[var(--ro-page)]">
                                {n}
                              </span>
                            ))}
                            {mays.map((n) => (
                              <span key={n} className="rounded-full border border-[var(--ro-bad)] px-2 py-0.5 text-[12px] text-[var(--ro-bad)]">
                                {n}
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span className="text-[12px] text-[var(--ro-muted)]">{t('safety.alg.none_listed')}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {rows.length === 0 && <Empty icon={Search} title={t('safety.alg.no_match')} className="py-8" />}
            </Panel>
          </div>
        )}
      </PageBody>
      {current !== null && m !== null && <RowSheet key={current.item} m={m} row={current} onClose={() => setOpen(null)} />}
    </>
  );
}
