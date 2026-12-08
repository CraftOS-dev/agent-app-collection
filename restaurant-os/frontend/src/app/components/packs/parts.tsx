/**
 * Small pieces the rule pack screens share: status tags, vector counts, the
 * words for options, modes and labour rules, tax rows, bans, sources and the
 * list of what an apply would change.
 */
import { Ban, CircleCheck, Clock3, ExternalLink, TriangleAlert } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Money, Tag } from '../ui.tsx';
import type { Tone } from '../ui.tsx';
import { fmtDay, percentBp } from '../../lib/format.ts';
import { formatMoney } from '../../lib/money.ts';
import { t } from '../../lib/i18n.ts';
import type { Plan, PackStatus, Source, Src, TaxRow, VectorCount } from './types.ts';

export const PACK_READS = ['rule_packs', 'outlet_packs', 'outlet_rules', 'tax_rates', 'outlets', 'labour_settings', 'asks'];

export function statusTone(s: PackStatus | 'none' | string): Tone {
  if (s === 'active') return 'good';
  if (s === 'draft') return 'warn';
  return 'faint';
}

export function StatusTag({ status }: { status: PackStatus | 'none' | string }): React.JSX.Element {
  return <Tag tone={statusTone(status)}>{t(`packs.status.${status}`)}</Tag>;
}

/** "12 of 12 tests pass" in mono: green when every test passes, amber while some wait, red when one fails. */
export function VectorTally({ v, className }: { v: VectorCount | null | undefined; className?: string | undefined }): React.JSX.Element {
  if (v === null || v === undefined || v.total === 0) return <span className={cn('ro-mono text-[12px] text-[var(--ro-muted)]', className)}>{t('packs.no_vectors')}</span>;
  const tone = v.failed > 0 ? 'text-[var(--ro-bad)]' : v.waiting > 0 ? 'text-[var(--ro-warn)]' : 'text-[var(--ro-good)]';
  return (
    <span className={cn('ro-mono ro-num text-[12px]', tone, className)} title={t('packs.vectors_title', { passed: v.passed, total: v.total })}>
      {t('packs.vectors_title', { passed: v.passed, total: v.total })}
    </span>
  );
}

export function rate(bp: number | null | undefined): string {
  if (bp === null || bp === undefined) return t('packs.unknown_value');
  return percentBp(bp);
}

export function day(d: string | null | undefined): string {
  return d ? fmtDay(d, { year: 'always' }) : '';
}

export function srcList(s: Src | undefined): number[] {
  if (s === undefined || s === null) return [];
  return Array.isArray(s) ? s : [s];
}

/** Source numbers after a statement ("1, 3"), each a link to the source. */
export function SrcRefs({ src, sources }: { src: Src | undefined; sources: Source[] }): React.JSX.Element | null {
  const list = srcList(src).filter((i) => sources[i] !== undefined);
  if (list.length === 0) return null;
  return (
    <span className="ro-mono ms-1.5 whitespace-nowrap text-[11px] text-[var(--ro-muted)]">
      {list.map((i, k) => (
        <a key={i} href={sources[i]?.url || undefined} target="_blank" rel="noreferrer" title={sources[i]?.title} className={cn('ro-focus rounded px-0.5 hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]', !sources[i]?.url && 'pointer-events-none')}>
          {k === 0 ? '' : ' '}[{i + 1}]
        </a>
      ))}
    </span>
  );
}

/** A numbered list of sources with their retrieval dates. */
export function SourceList({ sources }: { sources: { title: string; url?: string | undefined; retrieved: string }[] }): React.JSX.Element {
  return (
    <ol className="flex flex-col divide-y divide-[var(--ro-hair)]">
      {sources.map((s, i) => (
        <li key={i} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-baseline gap-2 py-1.5 text-[13px]">
          <span className="ro-mono text-[11px] text-[var(--ro-faint)]">{`[${i + 1}]`}</span>
          {s.url ? (
            <a href={s.url} target="_blank" rel="noreferrer" className="ro-focus ro-wrap min-w-0 rounded hover:underline">
              {s.title}
              <ExternalLink size={11} aria-hidden className="ms-1 inline -translate-y-px text-[var(--ro-muted)]" />
            </a>
          ) : (
            <span className="ro-wrap min-w-0">{s.title}</span>
          )}
          <span className="whitespace-nowrap text-[11px] text-[var(--ro-muted)]">{s.retrieved !== '' ? t('packs.retrieved_on', { d: s.retrieved }) : ''}</span>
        </li>
      ))}
    </ol>
  );
}

/** Minutes as hours ("46 h", "7 h 30 m"). */
function hours(m: unknown): string {
  const v = Number(m);
  if (!Number.isFinite(v)) return String(m);
  const h = Math.floor(v / 60);
  const r = v % 60;
  return r === 0 ? t('packs.h', { n: h }) : t('packs.hm', { h, m: r });
}

/** A labour rule value in words. */
export function labourWords(key: string, value: unknown): string {
  if (value === null || value === undefined) return t('packs.unknown_value');
  switch (key) {
    case 'normal_day_min':
      return t('packs.lab.normal_day', { h: hours(value) });
    case 'max_day_min':
      return t('packs.lab.max_day', { h: hours(value) });
    case 'max_span_min':
      return t('packs.lab.max_span', { h: hours(value) });
    case 'max_week_min':
      return t('packs.lab.max_week', { h: hours(value) });
    case 'min_rest_min':
      return t('packs.lab.min_rest', { h: hours(value) });
    case 'notice_days':
      return t('packs.lab.notice', { n: Number(value) });
    case 'notice_pay':
      return value === true ? t('packs.lab.notice_pay') : t('packs.lab.no_notice_pay');
    case 'ot':
      return (value as { when: string; threshold_min: number; multiplier: number }[]).map((x) => t(x.when === 'daily_over' ? 'packs.lab.ot_day' : 'packs.lab.ot_week', { x: x.multiplier, h: hours(x.threshold_min) })).join('; ');
    case 'breaks':
      return (value as { after_min: number; break_min: number; premium_hours: number | null }[]).map((b) => t(b.premium_hours ? 'packs.lab.break_premium' : 'packs.lab.break', { m: b.break_min, h: hours(b.after_min), p: b.premium_hours ?? 0 })).join('; ');
    case 'holiday': {
      const h = value as { multiplier: number; ot_multiplier: number | null };
      return t('packs.lab.holiday', { x: h.multiplier, y: h.ot_multiplier ?? h.multiplier });
    }
    default:
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
}

export function modeWord(mode: string | undefined): string {
  return t(`packs.mode.${mode || 'all'}`);
}

/** Tax rows as a compact list: label, class, mode, rate and dates; `fromPack` words the pack a row came from ("From the Malaysia pack", '' to leave it out). */
export function TaxRows({ rows, sources, fromPack }: { rows: TaxRow[]; sources?: Source[] | undefined; fromPack?: ((code: string) => string) | undefined }): React.JSX.Element {
  if (rows.length === 0) return <p className="text-[13px] text-[var(--ro-muted)]">{t('packs.no_rates')}</p>;
  return (
    <div className="flex flex-col divide-y divide-[var(--ro-hair)]">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 py-1.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_88px_auto]">
          <span className="ro-wrap min-w-0 text-[13px] font-medium">
            {r.label || r.name}
            {sources !== undefined && <SrcRefs src={r.src} sources={sources} />}
          </span>
          <span className="ro-mono ro-num text-end text-[13px] sm:order-3">{rate(r.rate_bp)}</span>
          <span className="ro-wrap min-w-0 text-[12px] text-[var(--ro-ink-2)] sm:order-2">
            {r.class_name || r.class} · {modeWord(r.mode)}
            {r.compound === true && <span className="text-[var(--ro-muted)]"> · {t('packs.compound')}</span>}
          </span>
          <span className="ro-mono col-span-2 text-[11px] text-[var(--ro-muted)] sm:order-4 sm:col-span-1 sm:text-end">
            {r.effective_from && r.effective_to ? t('packs.between', { a: day(r.effective_from), b: day(r.effective_to) }) : r.effective_from ? t('packs.since', { d: day(r.effective_from) }) : r.effective_to ? t('packs.until', { d: day(r.effective_to) }) : ''}
            {fromPack !== undefined && r.code && fromPack(r.code) !== '' ? <span className="ms-2 font-sans">{fromPack(r.code)}</span> : null}
          </span>
        </div>
      ))}
    </div>
  );
}

export function optionWord(option: string): string {
  return t(`packs.opt.${option}`);
}

export function scopeWords(scope: string[] | null | undefined): string {
  if (!scope || scope.length === 0) return '';
  return scope.map((s) => t(`packs.scope.${s}`)).join(', ');
}

const BAN_ICON = { forbidden: Ban, partial: TriangleAlert, allowed: CircleCheck, pending: Clock3 } as const;
const BAN_TONE: Record<string, string> = { forbidden: 'text-[var(--ro-bad)]', partial: 'text-[var(--ro-warn)]', allowed: 'text-[var(--ro-good)]', pending: 'text-[var(--ro-ink-2)]' };

/** One ban: the option, its state, the reason, where and from when; `pack` is the pack it came from in words ("From the Malaysia pack"). */
export function BanRow({ state, option, reason, scope, from, pack, srcTitle, srcUrl }: { state: 'forbidden' | 'partial' | 'allowed' | 'pending'; option: string; reason: string; scope?: string[] | null | undefined; from?: string | undefined; pack?: string | undefined; srcTitle?: string | undefined; srcUrl?: string | undefined }): React.JSX.Element {
  const Icon = BAN_ICON[state];
  return (
    <li className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-2 py-2">
      <Icon size={15} aria-hidden className={cn('mt-0.5', BAN_TONE[state])} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[13px] font-medium">{optionWord(option)}</span>
          <Tag tone={state === 'forbidden' ? 'bad' : state === 'partial' ? 'warn' : state === 'allowed' ? 'good' : 'neutral'}>{t(`packs.ban.${state}`)}</Tag>
          {state === 'pending' && from ? <span className="ro-mono text-[11px] text-[var(--ro-ink-2)]">{t('packs.from_day', { d: day(from) })}</span> : null}
          {scope && scope.length > 0 ? <span className="text-[12px] text-[var(--ro-ink-2)]">{scopeWords(scope)}</span> : null}
          {pack ? <span className="text-[11px] text-[var(--ro-muted)]">{pack}</span> : null}
        </div>
        <p className="ro-wrap mt-0.5 text-[12px] leading-[17px] text-[var(--ro-ink-2)]">
          {reason}
          {srcTitle ? (
            srcUrl ? (
              <a href={srcUrl} target="_blank" rel="noreferrer" title={srcTitle} className="ro-focus ms-1.5 inline-flex items-center gap-0.5 rounded text-[var(--ro-muted)] hover:text-[var(--ro-ink)]">
                <ExternalLink size={11} aria-hidden />
                <span className="sr-only">{srcTitle}</span>
              </a>
            ) : null
          ) : null}
        </p>
      </div>
    </li>
  );
}

function fieldWords(field: string, v: unknown, currency: string): string {
  if (field === 'tax_mode') return t(`packs.taxmode.${String(v)}`);
  if (field === 'service_charge.taxable') return v === true ? t('packs.svc_taxed') : t('packs.svc_untaxed');
  if (field === 'rounding') {
    const r = v as { cash_step_minor: number; mode: string };
    return r.cash_step_minor > 0 ? t('packs.rounding_to', { step: formatMoney(r.cash_step_minor, currency) }) : t('packs.rounding_none');
  }
  return String(v);
}

/** What applying would change (or changed): one line per change. */
export function PlanList({ plan, currency }: { plan: Plan; currency: string }): React.JSX.Element {
  const lines: { key: string; tag: string; tone: Tone; text: React.ReactNode }[] = [];
  plan.tax.add.forEach((a, i) =>
    lines.push({
      key: 'a' + i,
      tag: t('packs.plan.add'),
      tone: 'good',
      text: (
        <>
          {a.label} <span className="text-[var(--ro-ink-2)]">· {a.class} · {modeWord(a.mode)}</span> <span className="ro-mono ro-num">{rate(a.rate_bp)}</span> <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{a.effective_to ? t('packs.between', { a: day(a.effective_from), b: day(a.effective_to) }) : t('packs.since', { d: day(a.effective_from) })}</span>
        </>
      ),
    }),
  );
  plan.tax.end.forEach((e, i) =>
    lines.push({
      key: 'e' + i,
      tag: t('packs.plan.end'),
      tone: 'neutral',
      text: (
        <>
          {e.label} <span className="text-[var(--ro-ink-2)]">· {e.class_code}</span> <span className="ro-mono ro-num">{rate(e.rate_bp)}</span> <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{t('packs.until', { d: day(e.new_to) })}</span>
        </>
      ),
    }),
  );
  plan.tax.remove.forEach((e, i) =>
    lines.push({
      key: 'r' + i,
      tag: t('packs.plan.replace'),
      tone: 'neutral',
      text: (
        <>
          {e.label} <span className="text-[var(--ro-ink-2)]">· {e.class_code}</span> <span className="ro-mono ro-num">{rate(e.rate_bp)}</span>
        </>
      ),
    }),
  );
  plan.fields.forEach((f, i) =>
    lines.push({
      key: 'f' + i,
      tag: t('packs.plan.set'),
      tone: 'rh',
      text: (
        <>
          {t(`packs.field.${f.field}`)}: <span className="text-[var(--ro-ink-2)]">{fieldWords(f.field, f.before, currency)}</span> → {fieldWords(f.field, f.after, currency)}
        </>
      ),
    }),
  );
  plan.tenders.forEach((x, i) => lines.push({ key: 'tn' + i, tag: t('packs.plan.add'), tone: 'good', text: <>{t('packs.plan.tender', { name: x.name })}</> }));
  plan.legends.forEach((x, i) => lines.push({ key: 'lg' + i, tag: t('packs.plan.add'), tone: 'good', text: <>{t('packs.plan.legend', { text: x })}</> }));
  if (plan.labour !== null)
    lines.push({
      key: 'lab',
      tag: t('packs.plan.set'),
      tone: 'rh',
      text: (
        <>
          {t('packs.plan.labour', { place: plan.labour.after.region || plan.labour.after.country })}
          {Object.keys(plan.labour.after.rules).length > 0 && <span className="text-[var(--ro-ink-2)]"> · {Object.keys(plan.labour.after.rules).map((k) => labourWords(k, plan.labour?.after.rules[k])).join('; ')}</span>}
        </>
      ),
    });
  if (lines.length === 0) return <p className="text-[13px] text-[var(--ro-muted)]">{plan.tax.same ? t('packs.plan.same') : t('packs.plan.nothing')}</p>;
  return (
    <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
      {lines.map((l) => (
        <li key={l.key} className="flex min-w-0 items-baseline gap-2 py-1.5 text-[13px]">
          <Tag tone={l.tone} className="w-[64px] justify-center">
            {l.tag}
          </Tag>
          <span className="ro-wrap min-w-0 flex-1">{l.text}</span>
        </li>
      ))}
      {plan.notes.map((n, i) => (
        <li key={'n' + i} className="py-1.5 text-[12px] text-[var(--ro-warn)]">
          {n}
        </li>
      ))}
    </ul>
  );
}

/** A minimum wage as money per hour, week or month. */
export function WageText({ amount, currency, per }: { amount: number; currency: string; per: string }): React.JSX.Element {
  return (
    <span className="inline-flex items-baseline gap-1">
      <Money minor={amount} currency={currency} />
      <span className="text-[12px] text-[var(--ro-ink-2)]">{t(`packs.per.${per}`)}</span>
    </span>
  );
}
