/**
 * Tips: the outlet's pools (method, roles, sources) and the runs that share
 * a period's tips with the arithmetic on every share. "Run tips" (the
 * primary) previews the split live, then keeps it as a draft for a manager
 * to approve and export. Tips are calculated and exported here, never paid.
 */
import { useEffect, useState } from 'react';
import { Check, Coins, Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { TEAM_READS } from '../../components/team/types.ts';
import type { Pool, Preview, Run, Share } from '../../components/team/types.ts';
import { hrs, money } from '../../components/team/util.tsx';
import { Button, Checkbox, DayPicker, Dialog, Disclosure, Empty, Field, IconButton, Input, LoadError, Loading, MoneyInput, Panel, PercentInput, Segmented, Select, Sheet, SheetHeader, Tag, majorParam } from '../../components/ui.tsx';
import { op, saveText } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { addDays, fmtRange, today } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, useOp } from '../../lib/live.ts';

interface RoleRow {
  id: string;
  code: string;
  name: string;
}

/** A part of a whole as a percent ("30%"), for the tip split written out. */
function pctOf(part: number | undefined, whole: number | undefined): string {
  const w = whole ?? 0;
  if (w <= 0) return '0%';
  const v = ((part ?? 0) * 100) / w;
  return (Math.round(v * 10) / 10).toString() + '%';
}

/** A pool role and its part in words, by the pool's method: "Server · 30% of tips", "Cook · 2 points", "Server · split by hours". */
function roleShare(r: { name: string; pct?: number | null | undefined; points?: number | null | undefined }, method: string): string {
  if (method === 'percent' && r.pct !== null && r.pct !== undefined) return t('tm.tips.role_pct', { name: r.name, pct: r.pct });
  if (method === 'points' && r.points !== null && r.points !== undefined) return tn('tm.tips.role_points', r.points, { name: r.name });
  return t('tm.tips.role_hours', { name: r.name });
}

/** The arithmetic of one share, written out in words. */
function ShareMath({ s, method, currency }: { s: Share; method: string; currency: string }): React.JSX.Element {
  const c = s.calc;
  const m = (v: number | undefined): string => money(v ?? 0, currency);
  if (method === 'percent')
    return (
      <span className="ro-num text-[12px] text-[var(--ro-muted)]" data-math="">
        {t('tm.tips.math_pct', { pct: pctOf(c.pct, c.pct_total), total: m(c.total_minor), role: m(c.role_minor) })}
        {c.role_minutes !== undefined && c.role_minutes !== c.minutes && ' · ' + t('tm.tips.math_role_hours', { mine: hrs(c.minutes), all: hrs(c.role_minutes), share: m(s.share_minor) })}
      </span>
    );
  if (method === 'points')
    return (
      <span className="ro-num text-[12px] text-[var(--ro-muted)]" data-math="">
        {t('tm.tips.math_points', { points: c.points ?? 0, mine: hrs(c.minutes), all: hrs(c.weight_total), total: m(c.total_minor), share: m(s.share_minor) })}
      </span>
    );
  return (
    <span className="ro-num text-[12px] text-[var(--ro-muted)]" data-math="">
      {t('tm.tips.math_hours', { mine: hrs(c.minutes), all: hrs(c.weight_total), total: m(c.total_minor), share: m(s.share_minor) })}
    </span>
  );
}

function Arithmetic({ p, currency }: { p: Pick<Preview, 'total_minor' | 'sources' | 'shares' | 'math' | 'method'>; currency: string }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="inline-flex items-baseline gap-1.5">
          <span className="ro-mono ro-num text-[18px] font-semibold" data-total="">
            {money(p.total_minor, currency)}
          </span>
          <span className="ro-label">{t('tm.tips.total')}</span>
        </span>
        {p.sources.map((s) => (
          <span key={s.key} className="inline-flex items-baseline gap-1.5">
            <span className="ro-mono ro-num text-[13px]">{money(s.minor, currency)}</span>
            <span className="ro-label">{t('tm.tips.src.' + s.key)}</span>
          </span>
        ))}
      </div>
      {p.math.roles.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {p.math.roles.map((r) => (
            <Tag key={r.role} tone={r.present ? 'neutral' : 'faint'} title={r.present ? undefined : t('tm.tips.absent_hint')}>
              {roleShare(r, p.method)}
              {!r.present && ' · ' + t('tm.tips.absent')}
            </Tag>
          ))}
        </div>
      )}
      {p.shares.length === 0 ? (
        <Empty icon={Coins} title={t('tm.tips.nobody')} />
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--ro-hair)]" data-shares="">
          {p.shares.map((s) => (
            <li key={s.staff} className="flex min-w-0 items-start gap-3 py-2" data-share={s.staff}>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="ro-wrap text-[13px] font-medium">{s.name}</span>
                <span className="text-[12px] text-[var(--ro-muted)]">
                  {s.role_name} · {t('tm.worked_h', { h: hrs(s.minutes) })}
                </span>
                <span className="ro-wrap">
                  <ShareMath s={s} method={p.method} currency={currency} />
                </span>
              </span>
              <span className="ro-mono ro-num shrink-0 text-end text-[14px] font-semibold">{money(s.share_minor, currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PoolDialog({ pool, open, outlet, roles, onClose }: { pool: Pool | null; open: boolean; outlet: string; roles: RoleRow[]; onClose: () => void }): React.JSX.Element {
  const [name, setName] = useState('');
  const [method, setMethod] = useState<Pool['method']>('percent');
  const [rows, setRows] = useState<{ role: string; pct: number | null; points: string }[]>([]);
  const [src, setSrc] = useState({ card_tips: true, cash_tips: true, declared_cash: true, service_bp: 0 });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName(pool?.name ?? '');
    setMethod(pool?.method ?? 'percent');
    setRows((pool?.roles ?? []).map((r) => ({ role: r.role, pct: r.pct !== undefined ? Math.round(r.pct * 100) : null, points: r.points !== undefined ? String(r.points) : '10' })));
    setSrc({ card_tips: pool?.sources.card_tips ?? true, cash_tips: pool?.sources.cash_tips ?? true, declared_cash: pool?.sources.declared_cash ?? true, service_bp: pool?.sources.service_bp ?? 0 });
  }, [open, pool]);
  const free = roles.filter((r) => !rows.some((x) => x.role === r.id));
  const save = async (): Promise<void> => {
    setBusy(true);
    const payload = rows.map((r) => (method === 'percent' ? { role: r.role, pct: (r.pct ?? 0) / 100 } : method === 'points' ? { role: r.role, points: Number(r.points) } : { role: r.role }));
    const res = await act([], () => op('tips.pool-save', { outlet, pool: pool?.id, name, method, roles: payload, sources: src }), TEAM_READS);
    setBusy(false);
    if (res !== null) onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={pool !== null ? t('tm.tips.edit_pool') : t('tm.tips.add_pool')}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" onClick={() => void save()} busy={busy} disabled={name.trim() === '' || rows.length === 0}>
            {pool !== null ? t('ui.save') : t('tm.tips.add_pool')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('tm.tips.name')}>
          <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('tm.tips.method')} help={t('tm.tips.method_help')}>
          <Segmented<Pool['method']> value={method} onChange={setMethod} label={t('tm.tips.method')} options={[{ value: 'percent', label: t('tm.tips.m.percent') }, { value: 'points', label: t('tm.tips.m.points') }, { value: 'hours', label: t('tm.tips.m.hours') }]} />
        </Field>
        <Field label={t('tm.tips.roles')}>
          <ul className="flex flex-col gap-2">
            {rows.map((r, i) => (
              <li key={r.role} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13px]">{roles.find((x) => x.id === r.role)?.name ?? ''}</span>
                {method === 'percent' && <PercentInput value={r.pct} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, pct: v } : x)))} label={t('tm.tips.pct')} className="w-[96px]" />}
                {method === 'points' && <Input type="number" min={1} max={100} value={r.points} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, points: e.target.value } : x)))} aria-label={t('tm.tips.points')} className="w-[84px]" />}
                <IconButton icon={Trash2} label={t('tm.remove')} onClick={() => setRows(rows.filter((_, j) => j !== i))} />
              </li>
            ))}
          </ul>
          {free.length > 0 && (
            <Select value="" onChange={(e) => e.target.value !== '' && setRows([...rows, { role: e.target.value, pct: null, points: '10' }])} aria-label={t('tm.tips.add_role')} className="mt-1">
              <option value="">{t('tm.tips.add_role')}</option>
              {free.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Disclosure>
          <div className="flex flex-col gap-2">
            <Checkbox checked={src.card_tips} onChange={(v) => setSrc({ ...src, card_tips: v })} label={t('tm.tips.src.card_tips')} />
            <Checkbox checked={src.cash_tips} onChange={(v) => setSrc({ ...src, cash_tips: v })} label={t('tm.tips.src.cash_tips')} />
            <Checkbox checked={src.declared_cash} onChange={(v) => setSrc({ ...src, declared_cash: v })} label={t('tm.tips.src.declared_cash')} />
            <Field label={t('tm.tips.src.service_share')} help={t('tm.tips.service_help')}>
              <PercentInput value={src.service_bp} onChange={(v) => setSrc({ ...src, service_bp: v ?? 0 })} label={t('tm.tips.src.service_share')} className="w-[120px]" />
            </Field>
          </div>
        </Disclosure>
      </div>
    </Dialog>
  );
}

function RunDialog({ open, pools, currency, onClose, onKept }: { open: boolean; pools: Pool[]; currency: string; onClose: () => void; onKept: (r: Run) => void }): React.JSX.Element {
  const active = pools.filter((p) => p.active);
  const [pool, setPool] = useState('');
  const [from, setFrom] = useState(addDays(today(), -1));
  const [to, setTo] = useState(addDays(today(), -1));
  const [amount, setAmount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open && pool === '' && active[0] !== undefined) setPool(active[0].id);
  }, [open, pool, active]);
  const preview = useOp<Preview>('tips.preview', { pool, from, to, amount: amount !== null ? majorParam(amount, currency) : undefined }, TEAM_READS, { skip: !open || pool === '', keep: true, name: 'team.tips.preview' });
  const keep = async (): Promise<void> => {
    setBusy(true);
    const r = await act([], () => op<Run>('tips.run', { pool, from, to, amount: amount !== null ? majorParam(amount, currency) : undefined }), TEAM_READS);
    setBusy(false);
    if (r !== null) onKept(r);
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('tm.tips.run')}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" onClick={() => void keep()} busy={busy} disabled={pool === '' || preview.data === null || preview.data.total_minor === 0}>
            {t('tm.tips.keep')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={t('tm.tips.pool')}>
            <Select value={pool} onChange={(e) => setPool(e.target.value)} aria-label={t('tm.tips.pool')}>
              {active.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('tm.tips.from')}>
            <DayPicker
              value={from}
              onChange={(v) => {
                setFrom(v);
                if (to < v) setTo(v);
              }}
              label={t('tm.tips.from')}
            />
          </Field>
          <Field label={t('tm.tips.to')}>
            <DayPicker value={to} onChange={setTo} min={from} label={t('tm.tips.to')} />
          </Field>
        </div>
        <Field label={t('tm.tips.amount')} help={t('tm.tips.amount_help')} optional>
          <MoneyInput value={amount} onChange={setAmount} currency={currency} label={t('tm.tips.amount')} />
        </Field>
        <div className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] p-3">{preview.data !== null ? <Arithmetic p={preview.data} currency={currency} /> : <Loading />}</div>
      </div>
    </Dialog>
  );
}

function RunSheet({ run, edit, onClose }: { run: Run | null; edit: boolean; onClose: () => void }): React.JSX.Element {
  const [busy, setBusy] = useState('');
  const go = async (what: 'approve' | 'export' | 'discard'): Promise<void> => {
    if (run === null) return;
    setBusy(what);
    if (what === 'export') {
      const r = await act([], () => op<{ csv: string; file_name: string }>('tips.export', { run: run.id }), TEAM_READS);
      if (r !== null) saveText(r.csv, r.file_name);
    } else {
      const r = await act([], () => op(what === 'approve' ? 'tips.approve' : 'tips.discard', what === 'discard' ? { run: run.id, confirm: true } : { run: run.id }), TEAM_READS);
      if (r !== null && what === 'discard') onClose();
    }
    setBusy('');
  };
  return (
    <Sheet open={run !== null} onClose={onClose} label={run?.pool_name ?? ''} width={600}>
      {run !== null && (
        <>
          <SheetHeader
            title={
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="ro-wrap">{run.pool_name}</span>
                <span className="ro-mono ro-num text-[13px] font-normal text-[var(--ro-muted)]">{fmtRange(run.from, run.to)}</span>
                <Tag tone={run.status === 'draft' ? 'neutral' : 'good'}>{t('tm.tips.status.' + run.status)}</Tag>
              </span>
            }
            onClose={onClose}
            actions={
              edit ? (
                run.status === 'draft' ? (
                  <>
                    <IconButton icon={Trash2} label={t('tm.tips.discard')} onClick={() => void go('discard')} />
                    <Button variant="primary" icon={Check} onClick={() => void go('approve')} busy={busy === 'approve'} data-approve-run="">
                      {t('tm.approve')}
                    </Button>
                  </>
                ) : (
                  <Button icon={Download} onClick={() => void go('export')} busy={busy === 'export'}>
                    {t('tm.tips.export')}
                  </Button>
                )
              ) : undefined
            }
          />
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <Arithmetic p={run} currency={run.currency} />
          </div>
        </>
      )}
    </Sheet>
  );
}

export function TipsTab({ outlet, query }: { outlet: string; query: URLSearchParams }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'team', 'edit');
  const { outlet: ref } = useOutlet();
  const pools = useOp<Pool[]>('tips.pools', { outlet }, TEAM_READS, { keep: true, name: 'team.pools' });
  const runs = useOp<Run[]>('tips.runs', { outlet }, TEAM_READS, { keep: true, name: 'team.runs' });
  const roles = useOp<RoleRow[]>('roles.list', {}, ['roles'], { name: 'team.roles' });
  const [poolEdit, setPoolEdit] = useState<{ pool: Pool | null } | null>(query.get('pool') !== null ? null : null);
  const [running, setRunning] = useState(false);
  const [openRun, setOpenRun] = useState<string | null>(null);
  const run = (runs.data ?? []).find((r) => r.id === openRun) ?? null;
  const currency = ref.currency;
  const hasPool = (pools.data ?? []).some((p) => p.active);
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-3 px-4 pb-24 pt-3 md:px-6 md:pb-10">
      {edit && (
        <div className="flex justify-end">
          <Button variant="primary" icon={Coins} onClick={() => setRunning(true)} disabled={!hasPool} data-run-tips="">
            {t('tm.tips.run')}
          </Button>
        </div>
      )}
      <Panel
        index="01"
        label={t('tm.tips.pools')}
        aside={
          edit ? (
            <Button size="sm" icon={Plus} onClick={() => setPoolEdit({ pool: null })}>
              {t('tm.tips.add_pool')}
            </Button>
          ) : undefined
        }
      >
        {pools.data === null ? (
          pools.error !== null ? <LoadError message={pools.error} onRetry={pools.reload} /> : <Loading />
        ) : pools.data.length === 0 ? (
          <Empty icon={Coins} title={t('tm.tips.no_pools')} />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {pools.data.map((p) => (
              <li key={p.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5" data-pool={p.id}>
                <span className="min-w-[140px] flex-1">
                  <span className="ro-wrap block text-[13px] font-medium">{p.name}</span>
                  <span className="block text-[12px] text-[var(--ro-muted)]">{t('tm.tips.m.' + p.method)}</span>
                </span>
                <span className="flex flex-wrap gap-1">
                  {p.roles.map((r) => (
                    <Tag key={r.role}>{roleShare(r, p.method)}</Tag>
                  ))}
                </span>
                {!p.active && <Tag tone="faint">{t('tm.tips.off')}</Tag>}
                {edit && <IconButton icon={Pencil} label={t('tm.tips.edit_pool')} onClick={() => setPoolEdit({ pool: p })} />}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel index="02" label={t('tm.tips.runs')} flush>
        {runs.data === null ? (
          <Loading />
        ) : runs.data.length === 0 ? (
          <Empty icon={Coins} title={t('tm.tips.no_runs')} />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)] px-3.5">
            {runs.data.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setOpenRun(r.id)} className="ro-focus flex w-full min-w-0 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--ro-radius-sm)] px-1 py-2.5 text-start transition-colors hover:bg-[var(--ro-hover)]" data-run={r.id}>
                  <span className="min-w-0 flex-1">
                    <span className="ro-wrap block text-[13px] font-medium">{r.pool_name}</span>
                    <span className="ro-mono ro-num block text-[12px] text-[var(--ro-muted)]">{fmtRange(r.from, r.to)}</span>
                  </span>
                  <span className="inline-flex items-baseline gap-1.5">
                    <span className="ro-mono ro-num text-[14px] font-semibold">{money(r.total_minor, r.currency)}</span>
                    <span className="text-[12px] text-[var(--ro-muted)]">{t('tm.tips.in_tips')}</span>
                  </span>
                  <Tag tone={r.status === 'draft' ? 'neutral' : 'good'}>{t('tm.tips.status.' + r.status)}</Tag>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <PoolDialog pool={poolEdit?.pool ?? null} open={poolEdit !== null} outlet={outlet} roles={roles.data ?? []} onClose={() => setPoolEdit(null)} />
      {running && (
        <RunDialog
          open={running}
          pools={pools.data ?? []}
          currency={currency}
          onClose={() => setRunning(false)}
          onKept={(r) => {
            setRunning(false);
            setOpenRun(r.id);
          }}
        />
      )}
      <RunSheet run={run} edit={edit} onClose={() => setOpenRun(null)} />
    </div>
  );
}
