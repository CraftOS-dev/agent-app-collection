/**
 * The customer display: a paired screen facing the guest that follows one
 * register of its outlet. It shows the order as it is rung, the total due
 * at the pay screen, and the change and a thank you when it closes. It
 * reads register.display and refreshes over the realtime topic (never
 * state shared through the same browser).
 */
import { Monitor, UtensilsCrossed } from 'lucide-react';
import { Button, Empty, LoadError, Loading, Money } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { useOp } from '../../lib/live.ts';
import { t } from '../../lib/i18n.ts';
import type { DisplayView } from './types.ts';

export function CustomerDisplay(): React.JSX.Element {
  const v = useOp<DisplayView>('register.display', {}, ['register_screens', 'checks', 'check_lines', 'payments'], { minGap: 250 });
  if (v.data === null) return v.error !== null ? <LoadError message={v.error} onRetry={v.reload} /> : <Loading className="h-full" />;
  const d = v.data;
  const cur = d.outlet.currency;
  if (!d.linked)
    return (
      <div className="mx-auto flex h-full max-w-xl flex-col justify-center gap-3 p-6">
        <h1 className="text-[15px] font-semibold">{t('register.display_follow')}</h1>
        {(d.registers ?? []).length === 0 ? (
          <Empty icon={Monitor} title={t('register.display_no_registers')} />
        ) : (
          (d.registers ?? []).map((reg) => (
            <Button key={reg.id} size="lg" icon={Monitor} onClick={() => void op('register.follow', { register: reg.id }).then(() => v.reload())} className="justify-start">
              {reg.name}
            </Button>
          ))
        )}
      </div>
    );
  const c = d.check;
  if (c === null || d.phase === 'idle')
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <UtensilsCrossed size={40} strokeWidth={1.4} aria-hidden className="text-[var(--ro-muted)]" />
        <div className="ro-wrap text-[40px] font-light leading-tight">{d.business !== '' ? d.business : d.outlet.name}</div>
        <div className="text-[18px] text-[var(--ro-ink-2)]">{t('register.display_welcome')}</div>
      </div>
    );
  if (d.phase === 'done' || c.status === 'paid')
    return (
      <div className="flex h-full flex-col items-center justify-center gap-6 p-8 text-center">
        <div className="text-[44px] font-light">{t('register.display_thanks')}</div>
        {(d.data?.change_minor ?? 0) > 0 && (
          <div>
            <div className="ro-label">{t('register.change_due')}</div>
            <Money minor={d.data?.change_minor ?? 0} currency={cur} className="text-[64px] font-light" />
          </div>
        )}
      </div>
    );
  return (
    <div className="grid h-full min-h-0 grid-rows-[1fr_auto] md:grid-cols-[1fr_minmax(320px,40%)] md:grid-rows-1">
      <div className="ro-scroll min-h-0 overflow-y-auto p-6">
        <div className="ro-label mb-3">{d.business !== '' ? d.business : d.outlet.name}</div>
        <ul className="flex flex-col gap-2">
          {c.lines.map((l) => (
            <li key={l.id} className="flex items-start gap-3 text-[20px]">
              <span className="ro-mono ro-num w-10 shrink-0 text-[var(--ro-ink-2)]">{l.qty}</span>
              <span className="min-w-0 flex-1">
                <span className="ro-wrap block leading-7">{l.name}</span>
                {l.mods.length > 0 && <span className="ro-wrap block text-[15px] text-[var(--ro-ink-2)]">{l.mods.join(', ')}</span>}
              </span>
              <Money minor={l.net} currency={cur} />
            </li>
          ))}
        </ul>
      </div>
      <aside className="flex flex-col justify-end gap-2 border-t border-[var(--ro-line)] bg-[var(--ro-panel)] p-6 md:border-s md:border-t-0">
        <div className="flex justify-between text-[18px] text-[var(--ro-ink-2)]">
          <span>{t('register.subtotal')}</span>
          <Money minor={c.totals.subtotal_minor} currency={cur} />
        </div>
        {c.totals.discounts_minor > 0 && (
          <div className="flex justify-between text-[18px] text-[var(--ro-ink-2)]">
            <span>{t('register.discounts')}</span>
            <Money minor={-c.totals.discounts_minor} currency={cur} />
          </div>
        )}
        {c.totals.service_minor > 0 && (
          <div className="flex justify-between text-[18px] text-[var(--ro-ink-2)]">
            <span>{c.totals.service_label || t('register.service')}</span>
            <Money minor={c.totals.service_minor} currency={cur} />
          </div>
        )}
        {c.totals.tax_added_minor > 0 && (
          <div className="flex justify-between text-[18px] text-[var(--ro-ink-2)]">
            <span>{t('register.tax')}</span>
            <Money minor={c.totals.tax_added_minor} currency={cur} />
          </div>
        )}
        {c.money.paid > 0 && (
          <div className="flex justify-between text-[18px] text-[var(--ro-ink-2)]">
            <span>{t('register.paid')}</span>
            <Money minor={-c.money.paid} currency={cur} />
          </div>
        )}
        <div className="mt-2 border-t border-[var(--ro-line)] pt-3">
          <div className="ro-label">{d.phase === 'pay' ? t('register.total_due') : t('register.total')}</div>
          <Money minor={c.money.paid > 0 ? c.money.balance : c.totals.total_minor} currency={cur} className="text-[64px] font-light leading-none" />
        </div>
      </aside>
    </div>
  );
}
