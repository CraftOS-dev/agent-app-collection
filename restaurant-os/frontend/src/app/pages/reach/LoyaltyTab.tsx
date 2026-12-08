/**
 * Loyalty: one program for the business. How guests earn (per visit or per
 * amount spent), tiers by points earned, rewards with their points price
 * (money off or an item) and a birthday reward. Rewards are redeemed at the
 * register; nothing here is ever tied to a public review.
 */
import { useEffect, useState } from 'react';
import { Gift, Plus, X } from 'lucide-react';
import { Button, DecimalInput, Empty, Field, IconButton, Input, LoadError, Loading, MoneyInput, Panel, Picker, Segmented, StatTile, Toggle, toast } from '../../components/ui.tsx';
import { SaveBar } from '../settings/common.tsx';
import type { Program, Reward } from '../../components/guests/types.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { number } from '../../lib/format.ts';
import { formatMoney } from '../../lib/money.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';

const READS = ['loyalty_programs', 'loyalty_moves', 'guests'];

interface Answer {
  program: Program | null;
  currency: string;
  members: number;
  points_out: number;
  redeemed_month: number;
}

type Birthday = NonNullable<Program['birthday_reward']>;

export function LoyaltyTab(): React.JSX.Element {
  const who = useWho();
  const full = can(who, 'reach', 'full');
  const r = useOp<Answer>('loyalty.program', {}, READS, { name: 'loyalty.program' });
  const [busy, setBusy] = useState(false);
  const d = r.data;
  if (d === null) return r.error !== null ? <LoadError message={r.error} onRetry={r.reload} /> : <Loading />;
  if (d.program === null) {
    const start = async (): Promise<void> => {
      setBusy(true);
      try {
        await op('loyalty.program-save', {
          name: t('re.loy.default_name'),
          active: true,
          earn: 'visit',
          earn_rate: 1,
          tiers: [
            { name: t('re.loy.tier1'), min_points: 0 },
            { name: t('re.loy.tier2'), min_points: 4 },
            { name: t('re.loy.tier3'), min_points: 10 },
          ],
          rewards: [{ name: t('re.loy.reward1', { amount: formatMoney(1000, d.currency) }), points: 10, kind: 'amount', value_minor: 1000 }],
        });
        changed('loyalty_programs');
      } catch {
        /* the toast says why */
      } finally {
        setBusy(false);
      }
    };
    return (
      <Empty
        icon={Gift}
        title={t('re.loy.none')}
        action={
          full ? (
            <Button variant="primary" icon={Plus} busy={busy} onClick={() => void start()}>
              {t('re.loy.start')}
            </Button>
          ) : undefined
        }
      />
    );
  }
  return <ProgramEditor answer={d} program={d.program} full={full} />;
}

function ProgramEditor({ answer, program, full }: { answer: Answer; program: Program; full: boolean }): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const cur = answer.currency;
  const [p, setP] = useState<Program>(program);
  const [busy, setBusy] = useState(false);
  useEffect(() => setP(program), [program]);
  const grid = useOp<{ items: { id: string; name: string }[] }>('menu.grid', { outlet }, ['menu_items'], { name: 'menu.grid.loyalty' });
  const items = (grid.data?.items ?? []).map((i) => ({ value: i.id, label: i.name }));
  const dirty = JSON.stringify(p) !== JSON.stringify(program);
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('loyalty.program-save', {
        name: p.name,
        active: p.active,
        earn: p.earn,
        earn_rate: p.earn_rate,
        tiers: p.tiers,
        rewards: p.rewards.map((w) => (w.kind === 'item' ? { code: w.code, name: w.name, points: w.points, kind: 'item', item: w.item } : { code: w.code, name: w.name, points: w.points, kind: 'amount', value_minor: w.value_minor })),
        birthday_reward: p.birthday_reward === null ? {} : p.birthday_reward.kind === 'item' ? { name: p.birthday_reward.name, kind: 'item', item: p.birthday_reward.item } : { name: p.birthday_reward.name, kind: 'amount', value_minor: p.birthday_reward.value_minor },
      });
      changed('loyalty_programs');
      toast.success(t('ui.saved'));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const setReward = (i: number, w: Partial<Reward>): void => setP({ ...p, rewards: p.rewards.map((x, j) => (j === i ? { ...x, ...w } : x)) });
  const setTier = (i: number, x: Partial<Program['tiers'][number]>): void => setP({ ...p, tiers: p.tiers.map((y, j) => (j === i ? { ...y, ...x } : y)) });
  const bd: Birthday | null = p.birthday_reward;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        <StatTile label={t('re.loy.members')} value={number(answer.members)} />
        <StatTile label={t('re.loy.points_out')} value={number(answer.points_out)} />
        <StatTile label={t('re.loy.redeemed')} value={number(answer.redeemed_month)} />
      </div>
      <Panel index="01" label={t('re.loy.program')} aside={<Toggle checked={p.active} disabled={!full} onChange={(v) => setP({ ...p, active: v })} label={t('re.loy.active')} />} bodyClass="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('re.loy.name')}>
          <Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} disabled={!full} aria-label={t('re.loy.name')} />
        </Field>
        <Field label={t('re.loy.earn')}>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={p.earn} onChange={(v) => full && setP({ ...p, earn: v })} size="sm" label={t('re.loy.earn')} options={[{ value: 'visit', label: t('re.loy.per_visit') }, { value: 'spend', label: t('re.loy.per_spend') }]} />
            <DecimalInput value={p.earn_rate} onChange={(v) => setP({ ...p, earn_rate: v ?? 0 })} disabled={!full} decimals={2} label={t('re.loy.rate')} className="w-[72px]" />
            <span className="text-[12px] text-[var(--ro-muted)]">{p.earn === 'visit' ? t('re.loy.points_visit') : t('re.loy.points_spend', { cur })}</span>
          </div>
        </Field>
      </Panel>
      <Panel index="02" label={t('re.loy.tiers')} aside={full ? <IconButton icon={Plus} label={t('re.loy.add_tier')} onClick={() => setP({ ...p, tiers: p.tiers.concat([{ name: '', min_points: (p.tiers[p.tiers.length - 1]?.min_points ?? 0) + 5 }]) })} /> : undefined}>
        <ul className="flex flex-col gap-2">
          {p.tiers.map((x, i) => (
            <li key={i} className="flex min-w-0 items-center gap-2">
              <Input value={x.name} onChange={(e) => setTier(i, { name: e.target.value })} disabled={!full} aria-label={t('re.loy.tier_name')} className="min-w-0 flex-1" />
              <Input value={String(x.min_points)} onChange={(e) => setTier(i, { min_points: Number(e.target.value.replace(/[^0-9]/g, '') || 0) })} disabled={!full} inputMode="numeric" aria-label={t('re.loy.from_points')} className="ro-mono w-[80px]" />
              <span className="w-[44px] text-[12px] text-[var(--ro-muted)]">{t('re.loy.pts')}</span>
              {full && <IconButton icon={X} label={t('ui.remove')} onClick={() => setP({ ...p, tiers: p.tiers.filter((_, j) => j !== i) })} />}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel index="03" label={t('re.loy.rewards')} aside={full ? <IconButton icon={Plus} label={t('re.loy.add_reward')} onClick={() => setP({ ...p, rewards: p.rewards.concat([{ code: '', name: '', points: 10, kind: 'amount', value_minor: 0 }]) })} /> : undefined}>
        <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
          {p.rewards.map((w, i) => (
            <li key={i} className="grid min-w-0 grid-cols-1 items-end gap-2 py-2 first:pt-0 sm:grid-cols-[minmax(0,1.4fr)_88px_auto_minmax(0,1fr)_auto]">
              <Field label={t('re.loy.reward_name')}>
                <Input value={w.name} onChange={(e) => setReward(i, { name: e.target.value })} disabled={!full} aria-label={t('re.loy.reward_name')} />
              </Field>
              <Field label={t('re.loy.points_cost')}>
                <Input value={String(w.points)} onChange={(e) => setReward(i, { points: Number(e.target.value.replace(/[^0-9]/g, '') || 0) })} disabled={!full} inputMode="numeric" aria-label={t('re.loy.points_cost')} className="ro-mono" />
              </Field>
              <Segmented value={w.kind} onChange={(v) => full && setReward(i, { kind: v })} size="sm" label={t('re.loy.kind')} options={[{ value: 'amount', label: t('re.loy.money_off') }, { value: 'item', label: t('re.loy.an_item') }]} />
              {w.kind === 'amount' ? (
                <MoneyInput value={w.value_minor ?? null} onChange={(v) => setReward(i, { value_minor: v ?? 0 })} currency={cur} label={t('re.loy.value')} />
              ) : (
                <Picker value={w.item ?? ''} onChange={(v) => setReward(i, { item: v })} items={items} label={t('re.loy.item')} disabled={!full} />
              )}
              {full && <IconButton icon={X} label={t('ui.remove')} onClick={() => setP({ ...p, rewards: p.rewards.filter((_, j) => j !== i) })} />}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel index="04" label={t('re.loy.birthday')} aside={<Toggle checked={bd !== null} disabled={!full} onChange={(v) => setP({ ...p, birthday_reward: v ? { name: t('re.loy.birthday_default'), kind: 'amount', value_minor: 0 } : null })} label={t('re.loy.birthday')} />}>
        {bd !== null && (
          <div className="grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1fr)]">
            <Field label={t('re.loy.reward_name')}>
              <Input value={bd.name} onChange={(e) => setP({ ...p, birthday_reward: { ...bd, name: e.target.value } })} disabled={!full} aria-label={t('re.loy.reward_name')} />
            </Field>
            <Segmented value={bd.kind} onChange={(v) => full && setP({ ...p, birthday_reward: { ...bd, kind: v } })} size="sm" label={t('re.loy.kind')} options={[{ value: 'amount', label: t('re.loy.money_off') }, { value: 'item', label: t('re.loy.an_item') }]} />
            {bd.kind === 'amount' ? <MoneyInput value={bd.value_minor ?? null} onChange={(v) => setP({ ...p, birthday_reward: { ...bd, value_minor: v ?? 0 } })} currency={cur} label={t('re.loy.value')} /> : <Picker value={bd.item ?? ''} onChange={(v) => setP({ ...p, birthday_reward: { ...bd, item: v } })} items={items} label={t('re.loy.item')} disabled={!full} />}
          </div>
        )}
      </Panel>
      <SaveBar dirty={dirty} busy={busy} onSave={() => void save()} onDiscard={() => setP(program)} />
    </div>
  );
}
