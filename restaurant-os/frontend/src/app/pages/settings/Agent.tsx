/**
 * Settings, Your AI agent: whether it is connected; what it may change on its
 * own per kind of change (propose, the default, or automatic within the
 * guards); the automatic work switches (every one off until the owner turns
 * it on); the guards; what it may see; and what it never does.
 */
import { useState } from 'react';
import { X } from 'lucide-react';
import { AgentMark, DecimalInput, Fact, Field, Input, LoadError, Loading, MoneyInput, Panel, Row, Segmented, StatusDot, Toggle } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { can, useModules, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import type { Autonomy, Settings } from './common.tsx';
import { SaveBar, useDraft } from './common.tsx';

/** Proposal kinds (BUILD_SPEC 3.1) and the module that brings each. */
const KINDS: { kind: string; module: string }[] = [
  { kind: 'menu', module: 'menu' },
  { kind: 'stock', module: 'stock' },
  { kind: 'purchasing', module: 'stock' },
  { kind: 'team', module: 'team' },
  { kind: 'guests', module: 'guests' },
  { kind: 'reach', module: 'reach' },
  { kind: 'channels', module: 'channels' },
  { kind: 'bookings', module: 'bookings' },
  { kind: 'packs', module: 'packs' },
];

/** A trigger (agent.triggers): its job, in plain words, and its automatic switch when it has one. */
export interface AgentJob {
  job: string;
  module: string;
  title: string;
  automatic: { key: string; label: string; tip?: string | undefined; on: boolean } | null;
}

const NEVER = ['payments', 'refunds', 'cash', 'days', 'people', 'switches', 'own'];

function GuardsPanel({ settings, index }: { settings: Settings; index: string }): React.JSX.Element | null {
  const who = useWho();
  const shipped = useModules();
  const { id: outletId, outlet } = useOutlet();
  const full = can(who, 'admin', 'full');
  const { draft, set, dirty, reset } = useDraft(settings.guards);
  const [busy, setBusy] = useState(false);
  const menu = shipped.has('menu');
  const stock = shipped.has('stock');
  const reach = shipped.has('reach');
  if (!menu && !stock && !reach) return null;
  if (draft === null) return null;
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('settings.guards', draft);
      changed('settings');
      reset();
      toast.success(t('ui.saved'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Panel index={index} label={t('agent.guards')} bodyClass="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {menu && (
          <>
            <Field label={t('agent.guard.price')} unit="%">
              <DecimalInput value={draft.max_price_change_pct ?? null} disabled={!full} onChange={(v) => set({ ...draft, max_price_change_pct: v })} decimals={2} className="w-[96px]" label={t('agent.guard.price')} />
            </Field>
            <Field label={t('agent.guard.margin')} unit="%">
              <DecimalInput value={draft.min_margin_pct ?? null} disabled={!full} onChange={(v) => set({ ...draft, min_margin_pct: v })} decimals={2} className="w-[96px]" label={t('agent.guard.margin')} />
            </Field>
          </>
        )}
        {stock && (
          <Field label={t('agent.guard.po')}>
            <MoneyInput value={draft.po_ceiling_minor?.[outletId] ?? null} onChange={(v) => { if (!full) return; const map = { ...(draft.po_ceiling_minor ?? {}) }; if (v === null) delete map[outletId]; else map[outletId] = v; set({ ...draft, po_ceiling_minor: map }); }} currency={outlet.currency} label={t('agent.guard.po')} className="sm:max-w-[220px]" />
          </Field>
        )}
        {reach && (
          <>
            <Field label={t('agent.guard.recovery')}>
              <MoneyInput value={draft.recovery_offer_cap_minor ?? null} onChange={(v) => full && set({ ...draft, recovery_offer_cap_minor: v })} currency={outlet.currency} label={t('agent.guard.recovery')} className="sm:max-w-[220px]" />
            </Field>
            <Field label={t('agent.guard.campaign')}>
              <MoneyInput value={draft.campaign_budget_minor_month ?? null} onChange={(v) => full && set({ ...draft, campaign_budget_minor_month: v })} currency={outlet.currency} label={t('agent.guard.campaign')} className="sm:max-w-[220px]" />
            </Field>
          </>
        )}
      </Panel>
      <SaveBar dirty={dirty} busy={busy} onSave={() => void save()} onDiscard={reset} />
    </>
  );
}

export function AgentSection(): React.JSX.Element {
  const who = useWho();
  const shell = useShell();
  const shipped = useModules();
  const full = can(who, 'admin', 'full');
  const live = useOp<Settings>('settings.get', {}, ['settings'], { name: 'settings.get' });
  const jobs = useOp<{ jobs: AgentJob[] }>('agent.triggers', {}, ['settings'], { name: 'settings.triggers' });
  const s = live.data;
  if (s === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  const kinds = KINDS.filter((k) => shipped.has(k.module));
  const switches = (jobs.data?.jobs ?? []).filter((j) => j.automatic !== null);
  const setAutonomy = (kind: string, mode: Autonomy): void => {
    void op('settings.autonomy', { kind, mode })
      .then(() => changed('settings'))
      .catch(() => undefined);
  };
  const setSwitch = (key: string, on: boolean): void => {
    void op('settings.automatic', { key, on })
      .then(() => changed('settings'))
      .catch(() => undefined);
  };
  const seesPay = (on: boolean): void => {
    void op('settings.update', { agent_sees_pay: on })
      .then(() => changed('settings'))
      .catch(() => undefined);
  };
  let n = 1;
  const idx = (): string => String(n++).padStart(2, '0');
  return (
    <div className="flex flex-col gap-3">
      <Panel index={idx()} label={t('agent.name')}>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <span className="flex items-center gap-3">
            <AgentMark size={36} working={shell.agent.open_asks > 0 ? true : undefined} />
            <StatusDot tone={shell.agent.connected ? 'neutral' : 'faint'} label={shell.agent.connected ? t('agent.connected') : t('agent.not_connected')} />
          </span>
          <Fact label={t('agent.last_seen')}>{shell.agent.last_seen !== '' ? ago(shell.agent.last_seen) : t('devices.never')}</Fact>
          <Fact label={t('agent.open_asks')} mono>
            {shell.agent.open_asks}
          </Fact>
        </div>
      </Panel>
      {kinds.length > 0 && (
        <Panel index={idx()} label={t('agent.autonomy')} bodyClass="flex flex-col divide-y divide-[var(--ro-hair)]">
          {kinds.map((k) => (
            <Row key={k.kind} label={t(`kind.p.${k.kind}`)} help={t(`agent.kind_help.${k.kind}`)}>
              <Segmented size="sm" value={s.autonomy[k.kind] ?? 'propose'} onChange={(v) => full && setAutonomy(k.kind, v)} label={t(`kind.p.${k.kind}`)} options={[{ value: 'propose', label: t('agent.propose') }, { value: 'auto', label: t('agent.auto') }]} />
            </Row>
          ))}
        </Panel>
      )}
      {switches.length > 0 && (
        <Panel index={idx()} label={t('agent.automatic')} bodyClass="flex flex-col divide-y divide-[var(--ro-hair)]">
          {switches.map((j) => {
            const a = j.automatic;
            if (a === null) return null;
            const on = s.automation[a.key] ?? a.on;
            return (
              <Row key={j.job} label={a.label} help={a.tip !== undefined && a.tip !== '' ? a.tip : j.title}>
                <Toggle checked={on} disabled={!full} onChange={(v) => setSwitch(a.key, v)} label={a.label} />
              </Row>
            );
          })}
        </Panel>
      )}
      {(shipped.has('menu') || shipped.has('stock') || shipped.has('reach')) && <GuardsPanel settings={s} index={idx()} />}
      <Panel index={idx()} label={t('agent.sight')} bodyClass="flex flex-col">
        <Row label={t('agent.sees_pay')} help={t('agent.sees_pay_help')}>
          <Toggle checked={s.agent_sees_pay} disabled={!full} onChange={seesPay} label={t('agent.sees_pay')} />
        </Row>
      </Panel>
      <Panel index={idx()} label={t('agent.never')}>
        <ul className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {NEVER.map((k) => (
            <li key={k} className="flex items-start gap-2 text-[13px] text-[var(--ro-ink-2)]">
              <X size={13} aria-hidden className="mt-[3px] shrink-0 text-[var(--ro-muted)]" />
              <span className="ro-wrap">{t(`agent.never.${k}`)}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
