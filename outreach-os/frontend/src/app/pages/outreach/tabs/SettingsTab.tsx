/**
 * Settings of one outreach (OUTREACH_PAGE.md tab 9): every row starts at the
 * global value (tagged Global); a change overrides it for this outreach
 * only, and Reset goes back to the global value.
 */
import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button, Input, Row, Segmented, Skeleton, Toggle } from '../../../components/ui.tsx';
import { op } from '../../../lib/api.ts';
import { num } from '../../../lib/format.ts';
import { act, patch, reshape, useOp } from '../../../lib/live.ts';
import type { DayCode, Outreach, OutreachSettingKey, OutreachSettings, OutreachSettingValues } from '../../../lib/types.ts';
import { FollowPlan, SendWindow } from '../../settings/visuals.tsx';
import { PAGE_READS } from './shared.tsx';

const VIEW = 'outreach.settings';

/** What settings-update takes: each setting its own param (send_start with send_end, send_days a JSON list). */
type Change = Partial<Pick<OutreachSettingValues, 'review_before_send' | 'followups' | 'wait_days' | 'daily_share' | 'send_start' | 'send_end' | 'send_days' | 'stop_company_on_reply' | 'prepare_auto' | 'review_every_sends'>>;

/** The row a changed value belongs to. */
function rowKey(k: keyof Change): OutreachSettingKey {
  return k === 'send_start' || k === 'send_end' ? 'send_window' : k;
}

function setValues(o: Outreach, values: Change): Promise<unknown> {
  const params: Record<string, string | number | boolean> = { outreach: o.id };
  for (const [k, v] of Object.entries(values)) if (v !== undefined && v !== null) params[k] = Array.isArray(v) ? JSON.stringify(v) : v;
  const keys = (Object.keys(values) as (keyof Change)[]).map(rowKey);
  return act(
    [
      reshape(VIEW, (d) => {
        const x = d as OutreachSettings;
        return { ...x, effective: { ...x.effective, ...values }, rows: x.rows.map((r) => (keys.includes(r.key) ? { ...r, overridden: true } : r)) };
      }),
    ],
    () => op('outreach.settings-update', params),
    PAGE_READS,
  );
}

function reset(o: Outreach, keys: OutreachSettingKey[]): Promise<unknown> {
  return act(
    [reshape(VIEW, (d) => {
      const x = d as OutreachSettings;
      return { ...x, rows: x.rows.map((r) => (keys.includes(r.key) ? { ...r, overridden: false, value: r.global } : r)) };
    })],
    async () => {
      for (const k of keys) await op('outreach.settings-reset', { outreach: o.id, key: k });
    },
    PAGE_READS,
  );
}

function NumberField({ value, min, max, label, suffix, onSave }: { value: number; min: number; max: number; label: string; suffix: string; onSave: (v: number) => void }): React.JSX.Element {
  const [t, setT] = useState(String(value));
  useEffect(() => setT(String(value)), [value]);
  const n = Number(t);
  const commit = (): void => {
    if (t.trim() === '' || !Number.isInteger(n) || n < min || n > max) return setT(String(value));
    if (n !== value) onSave(n);
  };
  return (
    <span className="flex items-center gap-2">
      <Input value={t} inputMode="numeric" aria-label={label} onChange={(e) => setT(e.target.value.replace(/[^\d]/g, ''))} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} className="oo-mono oo-num w-20 text-right" />
      <span className="text-[12px] text-[var(--oo-muted)]">{suffix}</span>
    </span>
  );
}

/** The lead target lives on the outreach's autopilot, not in the settings rows. */
function setTarget(o: Outreach, lead_target: number): Promise<unknown> {
  return act([patch(o.id, { autopilot: { ...o.autopilot, lead_target } })], () => op('outreach.update', { outreach: o.id, lead_target }), PAGE_READS);
}

export function SettingsTab({ o }: { o: Outreach }): React.JSX.Element {
  const live = useOp<OutreachSettings>('outreach.settings-get', { outreach: o.id }, ['outreaches', 'settings'], { name: VIEW, keep: true });
  const s = live.data;
  if (s === null) return <Skeleton className="h-80 w-full" />;
  const e = s.effective;
  const own = (k: OutreachSettingKey): boolean => s.rows.find((r) => r.key === k)?.overridden === true;
  /** The row's state: Global, or Reset for this outreach. */
  const tail = (keys: OutreachSettingKey[]): React.JSX.Element =>
    keys.some(own) ? (
      <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => void reset(o, keys.filter(own))}>
        Reset
      </Button>
    ) : (
      <span className="oo-mono w-[64px] text-right text-[12px] text-[var(--oo-muted)]">Global</span>
    );
  const set = (v: Change): void => void setValues(o, v);
  const share = e.daily_share ?? e.daily_limit;
  return (
    <section aria-label="Settings for this outreach" data-oo-outreach-settings="" className="oo-panel flex min-w-0 max-w-[820px] flex-col divide-y divide-[var(--oo-hair)] px-4">
      <Row label="Lead target">
        <NumberField value={o.autopilot.lead_target} min={5} max={1000} label="Lead target" suffix="kept leads" onSave={(v) => void setTarget(o, v)} />
        <span className="w-[64px]" aria-hidden />
      </Row>
      <Row label="Review results every N emails">
        <NumberField value={e.review_every_sends} min={0} max={500} label="Review results every N emails" suffix="emails" onSave={(v) => set({ review_every_sends: v })} />
        {tail(['review_every_sends'])}
      </Row>
      <Row label="Review emails before sending">
        <Toggle checked={e.review_before_send} label="Review emails before sending" onChange={(v) => set({ review_before_send: v })} />
        {tail(['review_before_send'])}
      </Row>
      <Row label="Follow-ups">
        <Segmented
          size="sm"
          label="Follow-ups"
          value={String(e.followups) as '0' | '1' | '2' | '3'}
          onChange={(v) => set({ followups: Number(v) })}
          options={[
            { value: '0', label: 'None' },
            { value: '1', label: '1' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
          ]}
        />
        {tail(['followups'])}
      </Row>
      <Row label="Wait between emails">
        <NumberField value={e.wait_days} min={1} max={14} label="Wait between emails, business days" suffix="business days" onSave={(v) => set({ wait_days: v })} />
        {tail(['wait_days'])}
      </Row>
      <div className="py-3">
        <FollowPlan followups={e.followups} wait={e.wait_days} />
      </div>
      <Row label="Emails a day">
        <NumberField value={share} min={1} max={Math.max(1, e.daily_limit)} label="Emails a day for this outreach" suffix={`of ${num(e.daily_limit)} a day`} onSave={(v) => set({ daily_share: v })} />
        {tail(['daily_share'])}
      </Row>
      <div className="flex flex-col gap-3 py-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px]">Send window</span>
          {tail(['send_window', 'send_days'])}
        </div>
        <SendWindow start={e.send_start} end={e.send_end} days={e.send_days} onHours={(a, b) => set({ send_start: a, send_end: b })} onDays={(v: DayCode[]) => set({ send_days: v })} />
      </div>
      <Row label="Stop the company when someone replies">
        <Toggle checked={e.stop_company_on_reply} label="Stop the company when someone replies" onChange={(v) => set({ stop_company_on_reply: v })} />
        {tail(['stop_company_on_reply'])}
      </Row>
      <Row label="Prepare people automatically">
        <Toggle checked={e.prepare_auto} label="Prepare people automatically" onChange={(v) => set({ prepare_auto: v })} />
        {tail(['prepare_auto'])}
      </Row>
    </section>
  );
}
