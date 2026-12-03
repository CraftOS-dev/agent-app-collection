/**
 * Labels: print a use-by label from a stock item or a recipe in three taps
 * (what, which shelf life, Print), with the use-by worked out by the server
 * in the outlet's time zone and shown big before printing. Below, the
 * labels printed lately (reprint), and the shelf lives (how long each thing
 * keeps in each storage).
 */
import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Printer, Tag as TagIcon, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { t, tn } from '../../lib/i18n.ts';
import { allergenWords } from '../../lib/allergens.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { Button, DataTable, Dialog, Disclosure, Empty, Field, IconButton, Input, LoadError, Loading, Notice, PageBody, PageHeader, Panel, Picker, Segmented, confirmAsk } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { localWhen } from '../../components/safety/bits.tsx';
import type { Label, Life, Preview, Target } from '../../components/safety/types.ts';

const READ = ['labels', 'shelf_lives', 'stock_items', 'recipes'];

export function lifeText(l: Pick<Life, 'hours' | 'basis'>): string {
  return l.basis === 'days' ? tn('safety.lab.days', Math.round(l.hours / 24)) : tn('safety.lab.hours', l.hours);
}

function PrintDialog({ targets, onClose }: { targets: Target[]; onClose: () => void }): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const withLife = targets.filter((x) => x.lives.length > 0);
  const [key, setKey] = useState(withLife.length === 1 ? (withLife[0]?.key ?? '') : '');
  const target = targets.find((x) => x.key === key);
  const [life, setLife] = useState('');
  const [hours, setHours] = useState('');
  const [basis, setBasis] = useState<'hours' | 'days'>('hours');
  const [qty, setQty] = useState('');
  const [copies, setCopies] = useState(1);
  const [made, setMade] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setLife(target !== undefined && target.lives.length > 0 ? (target.lives[0]?.id ?? '') : '');
  }, [key]);
  const custom = hours.trim() !== '' && Number(hours) > 0;
  const params = useMemo(() => {
    if (target === undefined) return null;
    const p: Record<string, unknown> = { outlet, [target.kind]: target.id };
    if (custom) {
      p['hours'] = basis === 'days' ? Number(hours) * 24 : Number(hours);
      p['basis'] = basis;
    } else if (life !== '') p['shelf_life'] = life;
    else return null;
    if (made !== '') p['made_at'] = new Date(made).toISOString();
    return p;
  }, [target, life, hours, basis, custom, made, outlet]);
  const pv = useOp<Preview>('labels.preview', params ?? {}, READ, { skip: params === null, keep: true });
  const print = async (): Promise<void> => {
    if (params === null) return;
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ batch: string }>('labels.print', Object.assign({}, params, { qty: qty.trim() || undefined, copies }), { quiet: true });
      changed('labels');
      onClose();
      navigate('/print/safety/labels', { batch: r.batch });
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const p = params !== null ? pv.data : null;
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('safety.lab.print')}
      width={540}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Printer} busy={busy} disabled={params === null || p === null} onClick={() => void print()}>
            {copies > 1 ? t('safety.lab.print_n', { n: copies }) : t('safety.lab.print')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('safety.lab.what')}>
          <Picker value={key} onChange={(v) => setKey(v)} label={t('safety.lab.what')} placeholder={t('safety.lab.pick')} items={[...withLife, ...targets.filter((x) => x.lives.length === 0)].map((x) => ({ value: x.key, label: x.name, sub: x.lives.length > 0 ? x.lives.map((l) => [l.storage, lifeText(l)].filter((s) => s !== '').join(' ')).join(', ') : t('safety.lab.no_life') }))} className="h-12 text-[15px]" />
        </Field>
        {target !== undefined && target.lives.length > 0 && !custom && (
          <div role="radiogroup" aria-label={t('safety.lab.life')} className="flex flex-wrap gap-1.5">
            {target.lives.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={life === l.id} onClick={() => setLife(l.id)} className={cn('ro-focus min-h-11 rounded-full border px-4 text-[14px] transition-colors', life === l.id ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
                {[l.storage, lifeText(l)].filter((s) => s !== '').join(' · ')}
              </button>
            ))}
          </div>
        )}
        {target !== undefined && target.lives.length === 0 && !custom && <Notice tone="warn">{t('safety.lab.need_life')}</Notice>}
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('safety.lab.qty')} optional className="min-w-0 flex-1">
            <Input value={qty} onChange={(e) => setQty(e.target.value)} maxLength={40} placeholder={t('safety.lab.qty_ph')} aria-label={t('safety.lab.qty')} />
          </Field>
          <Field label={t('safety.lab.copies')}>
            <div className="flex items-center gap-1">
              <IconButton icon={Minus} label={t('safety.lab.fewer')} size={40} disabled={copies <= 1} onClick={() => setCopies(copies - 1)} />
              <span className="ro-mono ro-num w-8 text-center text-[17px]">{copies}</span>
              <IconButton icon={Plus} label={t('safety.lab.more')} size={40} disabled={copies >= 50} onClick={() => setCopies(copies + 1)} />
            </div>
          </Field>
        </div>
        <Disclosure>
          <div className="flex flex-col gap-3">
            <Field label={t('safety.lab.made_at')} help={t('safety.lab.made_help')}>
              <Input type="datetime-local" value={made} onChange={(e) => setMade(e.target.value)} aria-label={t('safety.lab.made_at')} className="ro-mono w-60" />
            </Field>
            <div className="flex flex-wrap items-end gap-3">
              <Field label={t('safety.lab.own_life')}>
                <Input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} aria-label={t('safety.lab.own_life')} className="ro-mono w-24" />
              </Field>
              <Segmented value={basis} onChange={setBasis} label={t('safety.lab.basis')} options={[{ value: 'hours', label: t('safety.lab.basis.hours') }, { value: 'days', label: t('safety.lab.basis.days') }]} />
            </div>
          </div>
        </Disclosure>
        {p !== null && (
          <div className="rounded-[var(--ro-radius)] border border-[var(--ro-ink)] px-4 py-3">
            <div className="ro-label">{t('safety.lab.use_by')}</div>
            <div className="ro-mono mt-1 text-[24px] font-semibold leading-tight">{localWhen(p.use_by_local)}</div>
            <div className="mt-1 text-[12px] text-[var(--ro-muted)]">{[t('safety.lab.made', { when: localWhen(p.made_local) }), p.storage].filter((x) => x !== '').join(' · ')}</div>
            {p.allergens.length > 0 && <div className="ro-wrap mt-1.5 text-[13px] font-semibold">{t('safety.lab.contains', { list: allergenWords(p.allergen_codes, p.allergens).join(', ') })}</div>}
            {p.over_rule_days !== null && (
              <div className="mt-2 flex items-start gap-1.5 text-[12px] text-[var(--ro-warn)]">
                <TriangleAlert size={13} aria-hidden className="mt-0.5 shrink-0" />
                {t('safety.lab.over_rule', { n: p.over_rule_days })}
              </div>
            )}
          </div>
        )}
        {pv.error !== null && params !== null && <Notice tone="bad">{pv.error}</Notice>}
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function LifeDialog({ targets, start, onClose }: { targets: Target[]; start: Target | null; onClose: () => void }): React.JSX.Element {
  const [key, setKey] = useState(start?.key ?? '');
  const target = targets.find((x) => x.key === key) ?? null;
  const [storage, setStorage] = useState('');
  const [amount, setAmount] = useState('');
  const [basis, setBasis] = useState<'hours' | 'days'>('days');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(amount.replace(',', '.'));
  const ok = target !== null && amount.trim() !== '' && Number.isFinite(n) && n > 0 && (basis === 'hours' || Number.isInteger(n));
  const save = async (): Promise<void> => {
    if (target === null) return;
    setBusy(true);
    setError(null);
    try {
      await op('labels.shelf-life-save', { [target.kind]: target.id, storage: storage.trim(), ...(basis === 'days' ? { days: n } : { hours: n, basis: 'hours' }) }, { quiet: true });
      changed('shelf_lives');
      setAmount('');
      setStorage('');
      toast.success(t('safety.lab.life_saved'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (l: Life): Promise<void> => {
    if (!(await confirmAsk(t('safety.lab.remove_q'), t('safety.lab.remove')))) return;
    try {
      await op('labels.shelf-life-remove', { shelf_life: l.id });
      changed('shelf_lives');
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={target?.name ?? t('safety.lab.new_life')}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.close')}</Button>
          <Button variant="primary" busy={busy} disabled={!ok} onClick={() => void save()}>
            {t('safety.lab.add_life')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {start === null && (
          <Field label={t('safety.lab.what')}>
            <Picker value={key} onChange={(v) => setKey(v)} label={t('safety.lab.what')} placeholder={t('safety.lab.pick')} items={targets.map((x) => ({ value: x.key, label: x.name, sub: x.kind === 'recipe' ? t('safety.lab.recipe') : t('safety.lab.stock') }))} />
          </Field>
        )}
        {target !== null && target.lives.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {target.lives.map((l) => (
              <li key={l.id} className="flex min-h-11 items-center gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-1.5">
                <span className="min-w-0 flex-1 text-[13px]">{[l.storage !== '' ? l.storage : t('safety.lab.any_storage'), lifeText(l)].join(' · ')}</span>
                <IconButton icon={Trash2} label={t('safety.lab.remove')} tone="danger" onClick={() => void remove(l)} />
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Field label={t('safety.lab.storage')} optional>
            <Input value={storage} onChange={(e) => setStorage(e.target.value)} maxLength={60} placeholder={t('safety.lab.storage_ph')} aria-label={t('safety.lab.storage')} />
          </Field>
          <Field label={t('safety.lab.keeps')} help={t('safety.lab.days_help')}>
            <div className="flex items-center gap-2">
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={t('safety.lab.keeps')} className="ro-mono w-20" />
              <Segmented value={basis} onChange={setBasis} label={t('safety.lab.basis')} options={[{ value: 'days', label: t('safety.lab.basis.days') }, { value: 'hours', label: t('safety.lab.basis.hours') }]} />
            </div>
          </Field>
        </div>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export function LabelsPage(): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const doer = can(who, 'safety', 'edit');
  const full = can(who, 'safety', 'full');
  const tg = useOp<{ targets: Target[]; rule: { max_days: number } | null }>('labels.shelf-lives', { outlet }, READ, { keep: true, name: 'safety.targets' });
  const recent = useOp<{ labels: Label[] }>('labels.list', { outlet, limit: 30 }, READ, { keep: true });
  const [printing, setPrinting] = useState(false);
  const [life, setLife] = useState<Target | null | 'new'>(null);
  const targets = tg.data?.targets ?? [];
  const lived = targets.filter((x) => x.lives.length > 0);
  const cols: Column<Target>[] = [
    { key: 'name', label: t('safety.lab.item'), width: 'minmax(180px,2fr)', render: (x) => x.name, phone: 'title', sort: (x) => x.name },
    { key: 'kind', label: t('safety.lab.kind'), width: '120px', render: (x) => (x.kind === 'recipe' ? t('safety.lab.recipe') : t('safety.lab.stock')), hideBelow: 'lg' },
    { key: 'lives', label: t('safety.lab.lives'), width: 'minmax(200px,3fr)', render: (x) => x.lives.map((l) => [l.storage, lifeText(l)].filter((s) => s !== '').join(' ')).join(', ') },
  ];
  return (
    <>
      <PageHeader title={t('safety.nav.labels')}>
        {full && (
          <Button icon={Plus} onClick={() => setLife('new')}>
            {t('safety.lab.new_life')}
          </Button>
        )}
        {doer && targets.length > 0 && (
          <Button variant="primary" icon={Printer} onClick={() => setPrinting(true)}>
            {t('safety.lab.print')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        {tg.data === null ? (
          tg.error !== null ? (
            <LoadError message={tg.error} onRetry={tg.reload} />
          ) : (
            <Loading />
          )
        ) : targets.length === 0 ? (
          <Empty icon={TagIcon} title={t('safety.lab.no_targets')} action={can(who, 'stock', 'view') ? <Button onClick={() => navigate('/stock/items')}>{t('safety.lab.to_stock')}</Button> : undefined} />
        ) : (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Panel index="01" label={t('safety.lab.recent')} flush>
              {(recent.data?.labels ?? []).length === 0 ? (
                <Empty icon={TagIcon} title={t('safety.lab.none')} className="py-8" />
              ) : (
                <ul>
                  {(recent.data?.labels ?? []).map((l) => (
                    <li key={l.id} className="flex min-h-14 items-center gap-3 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                      <span className="min-w-0 flex-1">
                        <span className="ro-wrap block text-[14px] font-semibold">{l.name}</span>
                        <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{[t('safety.lab.made', { when: localWhen(l.made_local) }), l.staff, l.copies > 1 ? tn('safety.lab.copies_n', l.copies) : ''].filter((x) => x !== '').join(' · ')}</span>
                      </span>
                      <span className={cn('ro-mono shrink-0 text-end text-[13px]', l.expired ? 'text-[var(--ro-bad)]' : '')}>
                        <span className="block text-[10.5px] uppercase tracking-[0.08em] text-[var(--ro-muted)]">{l.expired ? t('safety.lab.past') : t('safety.lab.use_by')}</span>
                        {localWhen(l.use_by_local)}
                      </span>
                      {doer && <IconButton icon={Printer} label={t('safety.lab.reprint')} onClick={() => navigate('/print/safety/labels', { ids: JSON.stringify([l.id]) })} />}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel index="02" label={t('safety.lab.lives')} aside={tg.data.rule !== null ? <span className="text-[12px] text-[var(--ro-muted)]">{t('safety.lab.rule', { n: tg.data.rule.max_days })}</span> : undefined} flush>
              <DataTable columns={cols} rows={lived} rowKey={(x) => x.key} onRowClick={full ? (x) => setLife(x) : undefined} label={t('safety.lab.lives')} empty={<Empty icon={TagIcon} title={t('safety.lab.no_lives')} action={full ? <Button icon={Plus} onClick={() => setLife('new')}>{t('safety.lab.new_life')}</Button> : undefined} className="py-8" />} />
            </Panel>
          </div>
        )}
      </PageBody>
      {printing && <PrintDialog targets={targets} onClose={() => setPrinting(false)} />}
      {life !== null && <LifeDialog targets={targets} start={life === 'new' ? null : life} onClose={() => setLife(null)} />}
    </>
  );
}

