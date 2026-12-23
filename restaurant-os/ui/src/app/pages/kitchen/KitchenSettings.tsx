/**
 * Kitchen settings of the outlet, saved as you change them (the ticket
 * colour minutes live with the outlet in Settings, Outlets, Kitchen; this
 * page links there):
 *   orders     ready when every station bumped, or when the expo says so;
 *              bumping marks the food served (counters without an expo)
 *   board      how long a ready number stays; which order types it shows
 *   screens    a chime for new tickets
 *   chits      which stations also print (the station's own setting)
 */
import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { Button, Checkbox, Field, Input, LoadError, Loading, Panel, Row, Segmented, Toggle } from '../../components/ui.tsx';
import { modeLook } from '../../components/kitchen/look.tsx';
import type { KitchenSettings as KS, Mode, SettingsRead } from '../../components/kitchen/types.ts';
import { op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';

export function KitchenSettings({ outlet }: { outlet: string }): React.JSX.Element {
  const who = useWho();
  const full = can(who, 'kitchen', 'full');
  const menuEdit = can(who, 'menu', 'edit');
  const admin = can(who, 'admin', 'view');
  const live = useOp<SettingsRead>('kitchen.settings', { outlet }, ['kitchen_settings', 'stations', 'outlets'], { keep: true });
  const [s, setS] = useState<(KS & { board_modes: Mode[] }) | null>(null);
  const [dwell, setDwell] = useState('');
  const [printing, setPrinting] = useState<Record<string, boolean>>({});
  const data = live.data;
  useEffect(() => {
    if (data === null) return;
    setS(data.settings);
    setDwell(String(data.settings.board_dwell_min));
  }, [data]);
  if (data === null || s === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  const dwellN = Number(dwell);
  const dwellBad = !Number.isInteger(dwellN) || dwellN < 1 || dwellN > 60;

  /** One change, saved at once (put back when the server refuses it). */
  const set = (patch: Partial<KS & { board_modes: Mode[] }>): void => {
    const before = s;
    setS({ ...s, ...patch });
    void op('kitchen.settings-save', { outlet, ...patch })
      .then(() => changed('kitchen_settings'))
      .catch(() => setS(before));
  };
  const print = async (station: string, on: boolean): Promise<void> => {
    setPrinting((p) => ({ ...p, [station]: on }));
    try {
      await op('stations.update', { station, print: on });
      changed('stations');
    } catch {
      setPrinting((p) => {
        const n = { ...p };
        delete n[station];
        return n;
      });
    }
  };

  return (
    <div className="flex max-w-[860px] flex-col gap-4">
      <Panel index="01" label={t('kitchen.set.orders')} bodyClass="flex flex-col gap-4">
        <Field label={t('kitchen.set.ready_by')}>
          <fieldset disabled={!full} className="m-0 min-w-0 border-0 p-0">
            <Segmented
              value={s.ready_by}
              onChange={(v) => set({ ready_by: v })}
              label={t('kitchen.set.ready_by')}
              options={[
                { value: 'stations', label: t('kitchen.set.ready_stations') },
                { value: 'expo', label: t('kitchen.set.ready_expo') },
              ]}
            />
          </fieldset>
        </Field>
        <Row label={t('kitchen.set.serve_on_bump')} help={t('kitchen.set.serve_on_bump_help')}>
          <Toggle checked={s.serve_on_bump} onChange={(v) => set({ serve_on_bump: v })} label={t('kitchen.set.serve_on_bump')} disabled={!full} />
        </Row>
      </Panel>
      <Panel index="02" label={t('kitchen.order_board')} bodyClass="flex flex-col gap-4">
        <Field label={t('kitchen.set.dwell')} unit={t('kitchen.set.min')} error={dwellBad ? t('kitchen.set.dwell_bad') : null}>
          <Input
            value={dwell}
            onChange={(e) => setDwell(e.target.value.replace(/\D/g, '').slice(0, 2))}
            onBlur={() => {
              if (!dwellBad && dwellN !== s.board_dwell_min) set({ board_dwell_min: dwellN });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            inputMode="numeric"
            className="ro-mono w-[96px]"
            aria-label={t('kitchen.set.dwell')}
            disabled={!full}
          />
        </Field>
        <Field label={t('kitchen.set.board_modes')}>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {data.modes.map((m) => (
              <Checkbox
                key={m}
                checked={s.board_modes.includes(m)}
                onChange={(v) => set({ board_modes: v ? data.modes.filter((x) => x === m || s.board_modes.includes(x)) : s.board_modes.filter((x) => x !== m) })}
                label={modeLook(m).label}
                disabled={!full}
              />
            ))}
          </div>
        </Field>
      </Panel>
      <Panel index="03" label={t('kitchen.set.screens')} bodyClass="flex flex-col gap-3">
        <Row label={t('kitchen.set.chime')}>
          <Toggle checked={s.chime} onChange={(v) => set({ chime: v })} label={t('kitchen.set.chime')} disabled={!full} />
        </Row>
        <Row label={t('kitchen.set.dish_allergens')} help={t('kitchen.set.dish_allergens_help')}>
          <Toggle checked={s.show_dish_allergens} onChange={(v) => set({ show_dish_allergens: v })} label={t('kitchen.set.dish_allergens')} disabled={!full} />
        </Row>
        <Row label={t('kitchen.set.colours')} help={t('kitchen.set.colours_help')}>
          <span className="flex items-center gap-3">
            <span className="ro-num text-[13px]">
              <span className="text-[var(--ro-warn)]">{t('kitchen.set.amber_after', { n: data.thresholds.amber_min })}</span>
              {' · '}
              <span className="text-[var(--ro-bad)]">{t('kitchen.set.red_after', { n: data.thresholds.red_min })}</span>
            </span>
            {admin && <Button onClick={() => navigate(`/settings/outlets/${outlet}`, { tab: 'kitchen' })}>{t('kitchen.set.change')}</Button>}
          </span>
        </Row>
      </Panel>
      <Panel index="04" label={t('kitchen.set.chits')} flush>
        {data.stations.map((st) => (
          <div key={st.id} className="ro-row flex items-center gap-3 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
            <Printer size={15} strokeWidth={1.9} aria-hidden className="text-[var(--ro-ink-2)]" />
            <span className="ro-wrap min-w-0 flex-1 text-[14px] font-medium">{st.name}</span>
            <Toggle checked={printing[st.id] ?? st.print} onChange={(v) => void print(st.id, v)} label={t('kitchen.set.print_station', { name: st.name })} disabled={!menuEdit} />
          </div>
        ))}
      </Panel>
    </div>
  );
}
