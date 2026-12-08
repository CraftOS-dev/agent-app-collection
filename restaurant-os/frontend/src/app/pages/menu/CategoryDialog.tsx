/**
 * Add or change a category: its name and icon; under "More options" the
 * station and course its items go to at this outlet, and switching it off.
 */
import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Disclosure, Field, Input, Row, Select, Toggle, confirmAsk } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { CATEGORY_ICONS } from '../../components/menu/icons.tsx';
import { MENU_READS } from './types.ts';
import type { Category, MenuState } from './types.ts';

export function CategoryDialog({ state, category, onClose, onMade }: { state: MenuState; category: Category | null; onClose: () => void; onMade?: ((id: string) => void) | undefined }): React.JSX.Element {
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(category?.icon || 'utensils');
  const [station, setStation] = useState(category?.station_here ?? '');
  const [course, setCourse] = useState(category?.course ?? '');
  const [active, setActive] = useState(category?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const defaultStation = state.stations.find((s) => s.id === state.default_station);
  const stations = state.stations.filter((s) => s.active);
  const items = category !== null ? category.counts.live + category.counts.draft + category.counts.archived : 0;

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const fields = { name: name.trim(), icon, station, course, outlet: state.outlet.id };
      if (category === null) {
        const r = await op<{ id: string }>('categories.add', fields, { quiet: true });
        changed(...MENU_READS);
        onMade?.(r.id);
      } else {
        await op('categories.update', { category: category.id, ...fields, ...(active !== category.active ? { active } : {}) }, { quiet: true });
        changed(...MENU_READS);
        toast.success(t('ui.saved'));
      }
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (category === null) return;
    if (!(await confirmAsk(t('menu.category.delete_q', { name: category.name }), t('menu.delete')))) return;
    try {
      await op('categories.delete', { category: category.id });
      changed(...MENU_READS);
      onClose();
    } catch {
      /* the toast says why */
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={category === null ? t('menu.add_category') : category.name}
      width={520}
      footer={
        <>
          {category !== null && items === 0 && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
              {t('menu.delete')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={category === null ? Plus : Check} busy={busy} disabled={name.trim() === ''} onClick={() => void save()}>
            {category === null ? t('menu.add_category') : t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('menu.field.name')} error={error}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label={t('menu.field.name')} onKeyDown={(e) => e.key === 'Enter' && name.trim() !== '' && void save()} />
        </Field>
        <Field label={t('menu.field.icon')}>
          <div role="radiogroup" aria-label={t('menu.field.icon')} className="grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1">
            {Object.entries(CATEGORY_ICONS).map(([key, Icon]) => (
              <button key={key} type="button" role="radio" aria-checked={icon === key} aria-label={key} title={key} onClick={() => setIcon(key)} className={cn('ro-focus ro-tap-sq flex size-9 items-center justify-center rounded-[var(--ro-radius-sm)] border transition-colors', icon === key ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-transparent text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}>
                <Icon size={16} strokeWidth={1.8} aria-hidden />
              </button>
            ))}
          </div>
        </Field>
        <Disclosure>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('menu.field.station')} help={t('menu.help.station')}>
                <Select value={station} onChange={(e) => setStation(e.target.value)} aria-label={t('menu.field.station')}>
                  <option value="">{defaultStation !== undefined ? t('menu.default_of', { name: defaultStation.name }) : t('menu.none')}</option>
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('menu.field.course')}>
                <Select value={course} onChange={(e) => setCourse(e.target.value)} aria-label={t('menu.field.course')}>
                  <option value="">{t('menu.none')}</option>
                  {state.courses.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {category !== null && (
              <Row label={t('menu.field.category_on')}>
                <Toggle checked={active} onChange={setActive} label={t('menu.field.category_on')} />
              </Row>
            )}
          </div>
        </Disclosure>
      </div>
    </Dialog>
  );
}
