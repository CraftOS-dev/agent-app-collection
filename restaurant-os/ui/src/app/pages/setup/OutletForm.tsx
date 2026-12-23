/**
 * The money and tax setup of an outlet, shared by Setup (from the country's
 * defaults) and Settings, Outlets: tax mode and the tax rates table, tenders,
 * tips, service charge, cash rounding. Every value is editable; a rate the
 * country data does not know (verified false) stays empty for the owner to
 * fill, never guessed.
 */
import { Plus, Trash2 } from 'lucide-react';
import { Button, Checkbox, Field, IconButton, Input, MoneyInput, PercentInput, Segmented, Select, Toggle } from '../../components/ui.tsx';
import { percentBp } from '../../lib/format.ts';
import { decimalInputText, parseDecimal } from '../../lib/money.ts';
import { has, t } from '../../lib/i18n.ts';
import type { TaxMode } from '../../lib/types.ts';

export type TaxRateMode = 'all' | 'dine_in' | 'takeaway' | 'delivery';

export interface TaxRow {
  /** Present once saved (tax.list). */
  id?: string | undefined;
  /** The tax class code ('food', 'alcohol', the country's own). */
  class: string;
  name: string;
  label: string;
  /** Basis points (600 = 6.00%); null when the country data does not know it. */
  rate_bp: number | null;
  mode: TaxRateMode;
  stack_order: number;
  compound?: boolean | undefined;
  effective_from?: string | null | undefined;
  effective_to?: string | null | undefined;
}

export type TenderKind = 'cash' | 'card' | 'wallet' | 'qr' | 'voucher' | 'account' | 'other' | 'platform';

export interface Tender {
  code: string;
  name: string;
  kind: TenderKind;
  active: boolean;
}

export interface ServiceCharge {
  rate_bp: number | null;
  applies: 'never' | 'always' | 'party';
  party_min?: number | undefined;
  taxable: boolean;
  label: string;
}

export interface Tips {
  enabled: boolean;
  presets_pct: number[];
  basis: 'pre_tax' | 'post_tax';
}

export interface Rounding {
  cash_step_minor: number;
  mode: string;
}

/** The money side of an outlet as setup.complete and outlets.update take it. */
export interface MoneySetup {
  tax_mode: TaxMode;
  taxes: TaxRow[];
  tenders: Tender[];
  service_charge: ServiceCharge;
  tips: Tips;
  rounding: Rounding;
}

const TAX_CLASSES = ['food', 'drink', 'alcohol', 'service', 'exempt'];
const TENDER_KINDS: TenderKind[] = ['cash', 'card', 'wallet', 'qr', 'voucher', 'account', 'other'];

/** Every tax row has its rate (an empty one blocks saving: never guessed). */
export function taxesComplete(rows: TaxRow[]): boolean {
  return rows.every((r) => r.rate_bp !== null && r.name.trim() !== '');
}

/** One line for the summary: "SST 6% · added on top". */
export function taxSummary(m: MoneySetup): string {
  // One entry per tax and rate ("Service tax 6%"), however many classes it covers.
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const r of m.taxes) {
    if (r.rate_bp === null) continue;
    const text = `${r.name} ${percentBp(r.rate_bp)}`;
    if (!seen.has(text)) {
      seen.add(text);
      parts.push(text);
    }
  }
  const head = parts.length === 0 ? t('tax.none') : parts.slice(0, 2).join(', ') + (parts.length > 2 ? ` +${parts.length - 2}` : '');
  return `${head} · ${m.tax_mode === 'inclusive' ? t('tax.mode.inclusive') : t('tax.mode.exclusive')}`;
}

/** A tax class to pick (tax.classes, or the common ones before sign-in). */
export interface TaxClassOption {
  code: string;
  name: string;
}

export function TaxTable({ rows, onChange, classes }: { rows: TaxRow[]; onChange: (rows: TaxRow[]) => void; classes?: TaxClassOption[] | undefined }): React.JSX.Element {
  const list: TaxClassOption[] = classes !== undefined && classes.length > 0 ? classes : TAX_CLASSES.map((c) => ({ code: c, name: has(`tax.class.${c}`) ? t(`tax.class.${c}`) : c }));
  const options = list;
  const set = (i: number, patch: Partial<TaxRow>): void => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const missing = rows.some((r) => r.rate_bp === null);
  return (
    <div className="flex flex-col gap-2">
      {rows.length > 0 && (
        <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_96px_minmax(0,1fr)_32px] gap-2 px-0.5 sm:grid">
          <span className="ro-label">{t('tax.name')}</span>
          <span className="ro-label">{t('tax.class')}</span>
          <span className="ro-label ps-2.5">{t('tax.rate')}</span>
          <span className="ro-label">{t('tax.applies')}</span>
          <span />
        </div>
      )}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_32px] gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-hair)] p-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_96px_minmax(0,1fr)_32px] sm:border-0 sm:p-0">
          <Input value={r.name} onChange={(e) => set(i, { name: e.target.value, label: r.label === r.name ? e.target.value : r.label })} aria-label={t('tax.name')} aria-invalid={r.name.trim() === ''} className="col-span-2 col-start-1 row-start-1 sm:col-span-1 sm:col-start-auto sm:row-start-auto" />
          <Select value={r.class} onChange={(e) => set(i, { class: e.target.value })} aria-label={t('tax.class')} className="col-start-1 row-start-2 sm:col-span-1 sm:col-start-auto sm:row-start-auto">
            {(options.some((c) => c.code === r.class) ? options : [...options, { code: r.class, name: has(`tax.class.${r.class}`) ? t(`tax.class.${r.class}`) : r.class }]).map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
          <PercentInput value={r.rate_bp} onChange={(v) => set(i, { rate_bp: v })} decimals={3} label={t('tax.rate')} invalid={r.rate_bp === null} className="col-span-2 col-start-2 row-start-2 sm:col-span-1 sm:col-start-auto sm:row-start-auto" />
          <Select value={r.mode} onChange={(e) => set(i, { mode: e.target.value as TaxRateMode })} aria-label={t('tax.applies')} className="col-span-3 col-start-1 row-start-3 sm:col-span-1 sm:col-start-auto sm:row-start-auto">
            {(['all', 'dine_in', 'takeaway', 'delivery'] as TaxRateMode[]).map((m) => (
              <option key={m} value={m}>
                {t(`tax.applies.${m}`)}
              </option>
            ))}
          </Select>
          <IconButton icon={Trash2} label={t('tax.remove')} tone="danger" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="col-start-3 row-start-1 sm:col-start-auto sm:row-start-auto" />
        </div>
      ))}
      {missing && (
        <p className="text-[12px] text-[var(--ro-bad)]" role="alert">
          {t('tax.fill_rates')}
        </p>
      )}
      <div>
        <Button size="sm" icon={Plus} onClick={() => onChange([...rows, { class: list[0]?.code ?? 'food', name: '', label: '', rate_bp: null, mode: 'all', stack_order: rows.length + 1 }])}>
          {t('tax.add')}
        </Button>
      </div>
    </div>
  );
}

export function TenderList({ tenders, onChange }: { tenders: Tender[]; onChange: (t: Tender[]) => void }): React.JSX.Element {
  const set = (i: number, patch: Partial<Tender>): void => onChange(tenders.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="flex flex-col gap-1.5">
      {tenders.map((x, i) =>
        x.kind === 'platform' ? (
          // A delivery channel's own tender: made and named by the channel, never taken at the till.
          <div key={i} className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,120px)_32px] items-center gap-2">
            <span className="w-4" aria-hidden />
            <span className="ro-wrap min-w-0 px-1 text-[13px]">{x.name}</span>
            <span className="text-[12px] text-[var(--ro-muted)]">{t('tender.kind.platform')}</span>
            <span aria-hidden />
          </div>
        ) : (
        <div key={i} className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,120px)_32px] items-center gap-2">
          <Checkbox checked={x.active} onChange={(v) => set(i, { active: v })} label={x.name !== '' ? x.name : t('tender.name')} hideLabel />
          <Input value={x.name} onChange={(e) => set(i, { name: e.target.value })} aria-label={t('tender.name')} />
          <Select value={x.kind} onChange={(e) => set(i, { kind: e.target.value as TenderKind })} aria-label={t('tender.kind')}>
            {TENDER_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`tender.kind.${k}`)}
              </option>
            ))}
          </Select>
          <IconButton icon={Trash2} label={t('tender.remove')} tone="danger" onClick={() => onChange(tenders.filter((_, j) => j !== i))} />
        </div>
        ),
      )}
      <div className="pt-1">
        <Button size="sm" icon={Plus} onClick={() => onChange([...tenders, { code: `custom_${tenders.length + 1}`, name: '', kind: 'other', active: true }])}>
          {t('tender.add')}
        </Button>
      </div>
    </div>
  );
}

/** The presets as typed text ("10, 12.5, 15") to and from numbers. */
function presetsText(p: number[]): string {
  return p.map((x) => decimalInputText(x, 2)).join('; ');
}
/** "10; 12,5; 15" or "10 12.5 15" or "10,15,20": either decimal mark in any locale ("12,5" stays one preset). */
function parsePresets(s: string): number[] {
  return s
    .split(/[;\s]+/)
    .flatMap((x) => (/^\d+,\d{1,2}$/.test(x) ? [x] : x.split(',')))
    .map((x) => parseDecimal(x, 2))
    .filter((x): x is number => x !== null && x > 0 && x < 100)
    .slice(0, 5);
}

export function TipsFields({ tips, onChange }: { tips: Tips; onChange: (t: Tips) => void }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px]">{t('tips.enabled')}</span>
        <Toggle checked={tips.enabled} onChange={(v) => onChange({ ...tips, enabled: v })} label={t('tips.enabled')} />
      </div>
      {tips.enabled && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('tips.presets')} unit="%">
            <Input defaultValue={presetsText(tips.presets_pct)} onBlur={(e) => onChange({ ...tips, presets_pct: parsePresets(e.target.value) })} inputMode="decimal" className="ro-mono" aria-label={t('tips.presets')} />
          </Field>
          <Field label={t('tips.basis')}>
            <Segmented value={tips.basis} onChange={(v) => onChange({ ...tips, basis: v })} label={t('tips.basis')} options={[{ value: 'pre_tax', label: t('tips.pre_tax') }, { value: 'post_tax', label: t('tips.post_tax') }]} />
          </Field>
        </div>
      )}
    </div>
  );
}

export function ServiceChargeFields({ sc, onChange }: { sc: ServiceCharge; onChange: (s: ServiceCharge) => void }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <Field label={t('sc.applies')}>
        <Segmented value={sc.applies} onChange={(v) => onChange({ ...sc, applies: v })} label={t('sc.applies')} options={[{ value: 'never', label: t('sc.never') }, { value: 'always', label: t('sc.always') }, { value: 'party', label: t('sc.party') }]} />
      </Field>
      {sc.applies !== 'never' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={t('sc.rate')}>
            <PercentInput value={sc.rate_bp} onChange={(v) => onChange({ ...sc, rate_bp: v })} label={t('sc.rate')} invalid={sc.rate_bp === null} />
          </Field>
          <Field label={t('sc.label')}>
            <Input value={sc.label} onChange={(e) => onChange({ ...sc, label: e.target.value })} aria-label={t('sc.label')} />
          </Field>
          {sc.applies === 'party' && (
            <Field label={t('sc.party_min')} unit={t('sc.guests')}>
              <Input value={String(sc.party_min ?? 6)} onChange={(e) => onChange({ ...sc, party_min: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) })} inputMode="numeric" className="ro-mono" aria-label={t('sc.party_min')} />
            </Field>
          )}
          <div className="flex items-end pb-1.5 sm:col-span-3">
            <Checkbox checked={sc.taxable} onChange={(v) => onChange({ ...sc, taxable: v })} label={t('sc.taxable')} />
          </div>
        </div>
      )}
    </div>
  );
}

export function RoundingField({ rounding, currency, onChange }: { rounding: Rounding; currency: string; onChange: (r: Rounding) => void }): React.JSX.Element {
  return (
    <Field label={t('rounding.cash_step')} help={t('rounding.help')}>
      <MoneyInput value={rounding.cash_step_minor === 0 ? null : rounding.cash_step_minor} onChange={(v) => onChange({ ...rounding, cash_step_minor: v ?? 0 })} currency={currency} label={t('rounding.cash_step')} placeholder={t('rounding.none')} className="sm:max-w-[200px]" />
    </Field>
  );
}

export function TaxModeField({ value, onChange }: { value: TaxMode; onChange: (v: TaxMode) => void }): React.JSX.Element {
  return (
    <Field label={t('tax.mode')} help={t('tax.mode_help')}>
      <Segmented value={value} onChange={onChange} label={t('tax.mode')} options={[{ value: 'exclusive', label: t('tax.mode.exclusive') }, { value: 'inclusive', label: t('tax.mode.inclusive') }]} />
    </Field>
  );
}
