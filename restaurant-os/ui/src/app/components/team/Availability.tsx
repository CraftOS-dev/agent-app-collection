/**
 * Weekly availability, Monday to Sunday: any time, off, or one window of
 * hours each day. Used by managers (a person's sheet) and by staff on /me.
 */
import { Input, Segmented } from '../ui.tsx';
import { weekday } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import type { Weekly } from './types.ts';

type Mode = 'any' | 'off' | 'hours';

const MONDAY = '2026-11-16';

function dayOf(i: number): string {
  const d = new Date(Date.parse(MONDAY + 'T12:00:00Z') + i * 86400000);
  return d.toISOString().slice(0, 10);
}

export function modeOf(w: Weekly | null, k: string): Mode {
  const list = w?.[k];
  if (list === undefined || list === null) return 'any';
  if (list.length === 0) return 'off';
  const first = list[0];
  if (list.length === 1 && first !== undefined && first.from === '00:00' && first.to === '24:00') return 'any';
  return 'hours';
}

/** A full week where every day is set (the editor's working copy). */
export function fullWeek(w: Weekly | null): Weekly {
  const out: Weekly = {};
  for (let i = 1; i <= 7; i++) {
    const k = String(i);
    const list = w?.[k];
    out[k] = list === undefined || list === null ? [{ from: '00:00', to: '24:00' }] : list.map((x) => ({ ...x }));
  }
  return out;
}

export function AvailabilityEditor({ value, onChange, disabled }: { value: Weekly; onChange: (w: Weekly) => void; disabled?: boolean | undefined }): React.JSX.Element {
  const set = (k: string, list: Weekly[string]): void => onChange({ ...value, [k]: list });
  return (
    <div className="flex flex-col divide-y divide-[var(--ro-hair)]" data-availability="">
      {[1, 2, 3, 4, 5, 6, 7].map((i) => {
        const k = String(i);
        const mode = modeOf(value, k);
        const win = value[k]?.[0];
        return (
          <div key={k} className="flex min-w-0 flex-wrap items-center gap-2 py-2">
            <span className="ro-label w-10 shrink-0">{weekday(dayOf(i - 1))}</span>
            <Segmented<Mode>
              size="sm"
              value={mode}
              label={weekday(dayOf(i - 1), 'long')}
              onChange={(m) => !disabled && set(k, m === 'any' ? [{ from: '00:00', to: '24:00' }] : m === 'off' ? [] : [{ from: '09:00', to: '17:00' }])}
              options={[
                { value: 'any', label: t('tm.av.any') },
                { value: 'off', label: t('tm.av.off') },
                { value: 'hours', label: t('tm.av.hours') },
              ]}
            />
            {mode === 'hours' && win !== undefined && (
              <span className="flex items-center gap-1.5">
                <Input type="time" value={win.from} disabled={disabled} aria-label={t('tm.av.from')} onChange={(e) => set(k, [{ from: e.target.value, to: win.to }])} className="w-[104px]" />
                <span className="text-[12px] text-[var(--ro-muted)]">{t('format.to')}</span>
                <Input type="time" value={win.to === '24:00' ? '23:59' : win.to} disabled={disabled} aria-label={t('tm.av.to')} onChange={(e) => set(k, [{ from: win.from, to: e.target.value === '23:59' ? '24:00' : e.target.value }])} className="w-[104px]" />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
