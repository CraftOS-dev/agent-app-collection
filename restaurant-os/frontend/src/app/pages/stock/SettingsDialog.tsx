/**
 * Stock settings (people with full stock rights): what a refund puts back.
 * Unopened goods (a can, a bottle sold as it is) start ticked "Back to
 * stock" in the register's refund dialog; the refund reasons listed here
 * tick every line of a refund given for that reason. The person refunding
 * can still change each line. Changes save at once.
 */
import { cn } from '../../../kit/index.ts';
import { Dialog, Field, LoadError, Loading, Row, Toggle } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { act, useOp } from '../../lib/live.ts';
import type { StockSettings } from '../../components/stock/types.ts';

export function StockSettingsDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const live = useOp<StockSettings>('stock.settings', {}, ['stock_settings'], { keep: true });
  const s = live.data;
  const save = (p: Record<string, unknown>): void => void act([], () => op('stock-edit.settings', p), ['stock_settings']);
  return (
    <Dialog open onClose={onClose} title={t('stock.set.title')} width={480}>
      {s === null ? (
        live.error !== null ? (
          <LoadError message={live.error} onRetry={live.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <div className="flex flex-col gap-3">
          <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('stock.set.refunds')}</div>
          <Row label={t('stock.set.unopened_back')} help={t('stock.set.unopened_help')}>
            <Toggle checked={s.refund_unopened_back} onChange={(v) => save({ refund_unopened_back: v })} label={t('stock.set.unopened_back')} />
          </Row>
          {s.refund_reasons.length > 0 && (
            <Field label={t('stock.set.return_reasons')}>
              <div role="group" aria-label={t('stock.set.return_reasons')} className="flex flex-wrap gap-1.5">
                {s.refund_reasons.map((r) => {
                  const on = s.refund_return.includes(r.code);
                  return (
                    <button key={r.code} type="button" aria-pressed={on} onClick={() => save({ refund_return: on ? s.refund_return.filter((x) => x !== r.code) : [...s.refund_return, r.code] })} className={cn('ro-focus ro-tap h-8 cursor-pointer rounded-full border px-3 text-[13px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
        </div>
      )}
    </Dialog>
  );
}
