/**
 * An inline warning for Settings, Outlets, Payments: when the owner turns on
 * an automatic service charge, the outlet's rule packs are asked
 * (outlet-packs.check, lib_packs.forbidden) whether it may be charged there
 * (an automatic tip where tips must be voluntary, a fee the menu does not
 * show, a service charge the law bars). A refused option shows the reason
 * and the pack it comes from; the register will not charge it.
 */
import { ShieldAlert } from 'lucide-react';
import { Notice } from '../ui.tsx';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';

interface Check {
  forbidden: boolean;
  option: string;
  reason: string;
  code: string;
}

const READS = ['rule_packs', 'outlet_packs', 'outlet_rules', 'outlets'];

function useCheck(outlet: string, option: string, skip: boolean): Check | null {
  const live = useOp<Check>('outlet-packs.check', { outlet, option }, READS, { keep: true, skip, call: { quiet: true } });
  return skip ? null : live.data;
}

/** The service charge the owner is switching on: one warning per refused rule (none when allowed or off). */
export function ServiceChargeRules({ outlet, applies }: { outlet: string; applies: 'never' | 'always' | 'party' }): React.JSX.Element | null {
  const off = applies === 'never' || outlet === '';
  const tip = useCheck(outlet, 'auto_tip', off);
  const fee = useCheck(outlet, 'undisclosed_fee', off);
  const sc = useCheck(outlet, 'service_charge', off);
  const refused = [tip, fee, sc].filter((c): c is Check => c !== null && c.forbidden);
  if (off || refused.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {refused.map((c) => (
        <Notice key={c.option} tone="bad">
          <span className="inline-flex items-start gap-2">
            <ShieldAlert size={14} aria-hidden className="mt-0.5 shrink-0" />
            <span>{t('packs.refused_option', { reason: c.reason })}</span>
          </span>
        </Notice>
      ))}
    </div>
  );
}
