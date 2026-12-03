/**
 * Settings, Outlets, Rules: the outlet's rule packs (country, state, city)
 * with their status and vectors, the bans in force and to come, the
 * confirmations a pack asks for, the dated changes, the rates in force and,
 * under More options, the sources and the history with Undo. One primary
 * action: Apply (with the PIN), which shows what it will change first.
 */
import { useState } from 'react';
import { BookOpen, Scale } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, DayPicker, Dialog, Disclosure, Empty, Field, LoadError, Loading, Notice, Panel, Select, StatusDot, Tag, Toggle } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { fmtDateTime } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { BanRow, PACK_READS, PlanList, SourceList, StatusTag, TaxRows, VectorTally, day, labourWords, modeWord, optionWord, rate } from './parts.tsx';
import type { LevelView, OutletRulesView, PendingChange, Plan, PackRow } from './types.ts';

const AFTER = ['rule_packs', 'outlet_packs', 'outlet_rules', 'tax_rates', 'outlets', 'labour_settings', 'tax_classes'];

function LevelRow({ v, rules, onCity }: { v: LevelView; rules: OutletRulesView; onCity: (code: string) => void }): React.JSX.Element {
  const chooseCity = v.level === 'city' && rules.can.settings && rules.cities.length > 0;
  const open = v.id !== '';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2.5 first:border-t-0 sm:grid-cols-[92px_minmax(0,1fr)_auto_auto_auto]">
      <span className="ro-label max-sm:col-span-2">{t(`packs.level.${v.level}`)}</span>
      <div className="min-w-0">
        {v.status === 'none' && !chooseCity ? (
          <span className="text-[13px] text-[var(--ro-muted)]">{t(`packs.none.${v.level}`)}</span>
        ) : chooseCity && (v.status === 'none' || v.code === '') ? (
          <Select value="" onChange={(e) => e.target.value !== '' && onCity(e.target.value)} aria-label={t('packs.choose_city')} className="max-w-[260px]">
            <option value="">{t('packs.choose_city')}</option>
            {rules.cities.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        ) : (
          <a href={open ? `#/packs/${v.id}` : undefined} className={cn('ro-focus group flex min-w-0 items-baseline gap-2 rounded', open && 'hover:text-[var(--ro-ink)]')}>
            <span className="ro-wrap min-w-0 text-[14px] font-medium group-hover:underline">{v.name}</span>
          </a>
        )}
      </div>
      <span className="text-[12px] text-[var(--ro-ink-2)] max-sm:hidden">{v.version !== '' ? t('packs.version_n', { v: v.version }) : ''}</span>
      <span className="flex items-center gap-2">
        {v.status !== 'none' && <StatusTag status={v.status} />}
        {v.status !== 'none' && <VectorTally v={v.vectors} />}
      </span>
      <span className="flex items-center justify-end gap-1.5 text-[12px] max-sm:col-span-2 max-sm:justify-start">
        {v.status === 'none' ? null : v.applied !== null ? (
          <StatusDot tone={v.applied.version === v.version ? 'good' : 'warn'} label={v.applied.version === v.version ? t('packs.applied_on', { d: day(v.applied.applied_at.slice(0, 10)) }) : t('packs.applied_old', { v: v.applied.version })} />
        ) : (
          <StatusDot tone="faint" label={t('packs.not_applied')} />
        )}
        {chooseCity && v.code !== '' && (
          <Button size="sm" variant="ghost" onClick={() => onCity('')}>
            {t('packs.city_none')}
          </Button>
        )}
      </span>
    </div>
  );
}

/** "From the Malaysia pack" for a pack code when the outlet follows more than one pack ('' otherwise, or when the pack is not one of its levels). */
function packWords(rules: OutletRulesView, code: string): string {
  if (rules.stack.length < 2 || code === '') return '';
  const name = rules.levels.find((l) => l.code === code)?.name ?? '';
  return name !== '' ? t('packs.from_pack', { name }) : '';
}

function pendingText(p: PendingChange): React.ReactNode {
  if (p.kind === 'tax')
    return (
      <>
        {p.label} <span className="text-[var(--ro-ink-2)]">· {p.class_code} · {modeWord(p.mode)}</span> <span className="ro-mono ro-num">{rate(p.rate_bp)}</span>
      </>
    );
  if (p.kind === 'fee') return <>{t('packs.pending_ban', { what: optionWord(p.option ?? '') })}</>;
  return <>{labourWords(p.key ?? '', p.value)}</>;
}

function ApplyDialog({ rules, onClose }: { rules: OutletRulesView; onClose: () => void }): React.JSX.Element {
  const deepest = rules.stack[rules.stack.length - 1];
  const [from, setFrom] = useState(rules.today);
  const [busy, setBusy] = useState(false);
  const preview = useOp<{ pack: PackRow; plan: Plan }>('outlet-packs.preview', { outlet: rules.outlet.id, pack: deepest?.id ?? '', from }, ['rule_packs', 'tax_rates', 'outlets'], { name: 'packs.preview', keep: true });
  const plan = preview.data?.plan ?? null;
  const apply = async (): Promise<void> => {
    setBusy(true);
    try {
      const r = await op<{ applied: boolean }>('outlet-packs.apply', { outlet: rules.outlet.id, pack: deepest?.id ?? '', from }, { pin: { title: t('packs.apply_pin', { name: preview.data?.pack.name ?? '' }) } });
      changed(...AFTER);
      toast.success(r.applied ? t('packs.applied') : t('packs.up_to_date'));
      onClose();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('packs.apply_title')}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={plan === null || plan.nothing} onClick={() => void apply()}>
            {t('packs.apply')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {preview.data !== null && (
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-[14px] font-medium">{preview.data.pack.name}</span>
            <span className="text-[12px] text-[var(--ro-muted)]">{t('packs.version_n', { v: preview.data.pack.version })}</span>
          </div>
        )}
        {plan === null ? preview.error !== null ? <Notice tone="bad">{preview.error}</Notice> : <Loading /> : <PlanList plan={plan} currency={rules.outlet.currency} />}
        <Disclosure className="border-t border-[var(--ro-hair)] pt-2">
          <Field label={t('packs.from')}>
            <DayPicker value={from} onChange={(d) => d !== '' && setFrom(d)} min={rules.today} label={t('packs.from')} />
          </Field>
        </Disclosure>
      </div>
    </Dialog>
  );
}

/** The Rules section of an outlet (Settings, Outlets). */
export function OutletRules({ outlet }: { outlet: string }): React.JSX.Element {
  const live = useOp<OutletRulesView>('outlet-packs.get', { outlet }, PACK_READS, { name: 'packs.rules' });
  const [applying, setApplying] = useState(false);
  const [busy, setBusy] = useState('');
  if (live.data === null) return <Panel index="07" label={t('packs.rules')}>{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</Panel>;
  const r = live.data;
  const settings = async (params: Record<string, unknown>, title: string): Promise<void> => {
    setBusy('settings');
    try {
      await op('outlet-packs.settings', { outlet, ...params }, { pin: { title } });
      changed(...AFTER);
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const undo = async (id: string): Promise<void> => {
    setBusy('undo');
    try {
      const res = await op<{ skipped: string[] }>('outlet-packs.undo', { apply: id }, { pin: { title: t('packs.undo_pin') } });
      changed(...AFTER);
      toast.success(res.skipped.length > 0 ? t('packs.undone_some', { n: res.skipped.length }) : t('packs.undone'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const hasStack = r.stack.length > 0;
  const latest = r.history.find((h) => h.status === 'applied');
  const bans = r.forbidden.filter((f) => f.state !== 'pending');
  const fee = r.needs.indexOf('fee_disclosed') >= 0;
  return (
    <div className="flex flex-col gap-3">
      {r.service.blocked !== null && (
        <Notice tone="bad">
          <span className="font-medium">{t('packs.svc_refused')}</span> {r.service.blocked.reason}
        </Notice>
      )}
      <Panel
        index="07"
        label={t('packs.rules')}
        flush
        aside={
          <>
            <Button size="sm" variant="ghost" icon={BookOpen} onClick={() => navigate('/packs')}>
              {t('packs.all')}
            </Button>
            {hasStack && r.can.apply && !r.up_to_date ? (
              <Button size="sm" variant="primary" icon={Scale} onClick={() => setApplying(true)}>
                {t('packs.apply')}
              </Button>
            ) : hasStack && r.up_to_date ? (
              <StatusDot tone="good" label={t('packs.up_to_date')} />
            ) : null}
          </>
        }
      >
        {!hasStack && r.levels.every((l) => l.status === 'none') ? (
          <Empty icon={Scale} title={t('packs.no_pack', { country: r.outlet.country_name })} action={<Button onClick={() => navigate('/packs')}>{t('packs.all')}</Button>} />
        ) : (
          <div>
            {r.levels.map((v) => (
              <LevelRow key={v.level} v={v} rules={r} onCity={(code) => void settings({ city: code }, code === '' ? t('packs.city_clear_pin') : t('packs.city_pin'))} />
            ))}
          </div>
        )}
      </Panel>

      {(bans.length > 0 || fee || (r.domains.tax?.rows.length ?? 0) > 0) && (
        <Panel index="08" label={t('packs.in_force')} bodyClass="flex flex-col gap-4">
          {bans.length > 0 && (
            <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
              {bans.map((b, i) => (
                <BanRow key={i} state={b.state} option={b.option} reason={b.reason} scope={b.scope} from={b.from} pack={packWords(r, b.code)} srcTitle={b.src[0]?.title} srcUrl={b.src[0]?.url} />
              ))}
            </ul>
          )}
          {fee && (
            <div className="flex items-center justify-between gap-3 border-t border-[var(--ro-hair)] pt-3">
              <span className="text-[13px]">{t('packs.fee_disclosed')}</span>
              <Toggle checked={r.confirmations.fee_disclosed !== undefined} disabled={!r.can.settings || busy !== ''} onChange={(v) => void settings({ fee_disclosed: v }, v ? t('packs.fee_pin_on') : t('packs.fee_pin_off'))} label={t('packs.fee_disclosed')} />
            </div>
          )}
          {(r.domains.tax?.rows.length ?? 0) > 0 && (
            <div>
              {(bans.length > 0 || fee) && <div className="ro-label mb-1 border-b border-[var(--ro-hair)] pb-1.5">{t('packs.rates_in_force')}</div>}
              <TaxRows rows={r.domains.tax?.rows ?? []} fromPack={(code) => packWords(r, code)} />
            </div>
          )}
        </Panel>
      )}

      {r.pending.length > 0 && (
        <Panel index="09" label={t('packs.dated')} flush>
          <ul className="flex flex-col">
            {r.pending.map((p, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0 sm:grid-cols-[120px_minmax(0,1fr)_auto]">
                <span className="ro-mono text-[12px] font-medium">{day(p.day)}</span>
                <span className="ro-wrap min-w-0 text-[13px] max-sm:order-3 max-sm:col-span-2">{pendingText(p)}</span>
                <span className="flex items-center justify-end gap-1.5">
                  {packWords(r, p.code) !== '' && <span className="text-[11px] text-[var(--ro-muted)]">{packWords(r, p.code)}</span>}
                  {p.kind === 'tax' && <Tag tone={p.applied ? 'good' : 'neutral'}>{p.applied ? t('packs.on_outlet') : t('packs.after_apply')}</Tag>}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {(r.sources.length > 0 || r.history.length > 0) && (
        <Disclosure className="px-1">
          <div className="flex flex-col gap-3">
            {r.history.length > 0 && (
              <Panel index="10" label={t('packs.history')} flush>
                <ul className="flex flex-col">
                  {r.history.map((h) => (
                    <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                      <span className="text-[12px]">{[r.levels.find((l) => l.code === h.code)?.name ?? '', t('packs.version_n', { v: h.version })].filter((x) => x !== '').join(', ')}</span>
                      <span className="text-[12px] text-[var(--ro-ink-2)]">{fmtDateTime(h.applied_at)}</span>
                      <span className="ro-wrap min-w-0 flex-1 text-[12px] text-[var(--ro-ink-2)]">{h.applied_by}</span>
                      <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{t('packs.counts', { add: h.counts.tax_added, end: h.counts.tax_ended + h.counts.tax_removed, set: h.counts.fields + h.counts.tenders + h.counts.legends + h.counts.labour })}</span>
                      {h.status === 'undone' ? (
                        <Tag tone="faint">{t('packs.undone_tag')}</Tag>
                      ) : latest !== undefined && latest.id === h.id && r.can.apply ? (
                        <Button size="sm" busy={busy === 'undo'} onClick={() => void undo(h.id)}>
                          {t('packs.undo')}
                        </Button>
                      ) : (
                        <Tag tone="good">{t('packs.applied_tag')}</Tag>
                      )}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {r.sources.length > 0 && (
              <Panel index="11" label={t('packs.sources')}>
                <SourceList sources={r.sources} />
              </Panel>
            )}
          </div>
        </Disclosure>
      )}

      {applying && <ApplyDialog rules={r} onClose={() => setApplying(false)} />}
    </div>
  );
}
