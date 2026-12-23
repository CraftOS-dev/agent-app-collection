/**
 * A guest's loyalty at the register: points, tier, the rewards they can take
 * now and their open offers, each redeemed onto the open check in one tap
 * (a check discount with reason loyalty; no manager approval). Exported for
 * the register's pay screen (the register wires it; phase2-contract 3).
 *
 *   <LoyaltyPanel guest={guestId} check={checkId} version={check.version} onRedeemed={(check) => ...} />
 *
 * Without a check it only shows the balance.
 */
import { useState } from 'react';
import { Gift, Star } from 'lucide-react';
import { Button, Loading, Notice, Tag } from '../ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { fmtDay, number } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import type { Balance } from './types.ts';

export function LoyaltyPanel<C = unknown>({ guest, check, version, onRedeemed }: { guest: string; check?: string | undefined; version?: number | undefined; onRedeemed?: ((check: C) => void) | undefined }): React.JSX.Element | null {
  const b = useOp<Balance>('loyalty.balance', { guest }, ['loyalty_moves', 'loyalty_programs', 'guests'], { minGap: 1000 });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const d = b.data;
  if (d === null) return b.error !== null ? null : <Loading className="min-h-[80px]" />;
  if (d.program === null && d.offers.length === 0) return null;
  const redeem = async (kind: 'reward' | 'offer', code: string): Promise<void> => {
    if (check === undefined) return;
    setBusy(code);
    setError(null);
    try {
      const r = await op<{ check: C }>('loyalty.redeem', { guest, check, [kind]: code, ...(version !== undefined ? { expected_version: version } : {}) }, { quiet: true });
      changed('checks', 'loyalty_moves', 'guests');
      onRedeemed?.(r.check);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy('');
    }
  };
  const value = (w: { kind: string; value_minor?: number | undefined; item_name?: string | undefined }): string => (w.kind === 'amount' ? formatMoney(w.value_minor ?? 0, d.currency) : (w.item_name ?? ''));
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2.5" aria-label={t('gu.p.loyalty')}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="ro-label">{t('gu.points')}</span>
        <span className="ro-mono ro-num text-[20px] font-light">{number(d.points)}</span>
        {d.tier !== '' && <Tag>{d.tier}</Tag>}
        {d.next_tier !== null && <span className="text-[12px] text-[var(--ro-muted)]">{t('gu.to_next', { n: d.next_tier.points_needed, tier: d.next_tier.name })}</span>}
      </div>
      {(d.rewards.length > 0 || d.offers.length > 0) && (
        <ul className="flex flex-col gap-1.5">
          {d.offers.map((o) => (
            <li key={o.code} className="ro-row flex min-h-11 min-w-0 items-center gap-2">
              <Gift size={14} aria-hidden className="shrink-0 text-[var(--ro-rh)]" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="ro-wrap text-[13px] font-medium">{o.name}</span>
                <span className="text-[11px] text-[var(--ro-muted)]">{t('gu.offer_until', { day: fmtDay(o.expires) })}</span>
              </span>
              {check !== undefined && (
                <Button size="sm" busy={busy === o.code} onClick={() => void redeem('offer', o.code)}>
                  {t('gu.redeem')}
                </Button>
              )}
            </li>
          ))}
          {d.rewards.map((w) => (
            <li key={w.code} className="ro-row flex min-h-11 min-w-0 items-center gap-2">
              <Star size={14} aria-hidden className={w.can === true ? 'shrink-0 text-[var(--ro-ink)]' : 'shrink-0 text-[var(--ro-line-2)]'} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="ro-wrap text-[13px] font-medium">{w.name}</span>
                <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{t('gu.reward_cost', { n: w.points, value: value(w) })}</span>
              </span>
              {check !== undefined && (
                <Button size="sm" busy={busy === w.code} disabled={w.can !== true} onClick={() => void redeem('reward', w.code)}>
                  {t('gu.redeem')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error !== null && <Notice tone="bad">{error}</Notice>}
    </section>
  );
}
