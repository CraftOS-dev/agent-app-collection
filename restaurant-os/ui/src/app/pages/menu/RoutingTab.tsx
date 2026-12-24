/**
 * Routing: the kitchen stations of this outlet, where each category goes
 * (station and course; an item can override both in its editor), and the
 * courses in serving order. Changes in the category table save at once.
 */
import { useEffect, useState } from 'react';
import { Check, ChefHat, Plus, Printer, Trash2 } from 'lucide-react';
import { Button, Dialog, Empty, Field, IconButton, Input, Panel, Row, Segmented, Select, Tag, Toggle, confirmAsk } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { categoryIcon } from '../../components/menu/icons.tsx';
import { Grip, SortableList } from '../../components/menu/Sortable.tsx';
import { MENU_READS } from './types.ts';
import type { Course, MenuState, Station } from './types.ts';

export function RoutingTab({ state, edit, adding }: { state: MenuState; edit: boolean; adding: number }): React.JSX.Element {
  const [station, setStation] = useState<Station | 'new' | null>(null);
  const [course, setCourse] = useState<Course | 'new' | null>(null);
  useEffect(() => {
    if (adding > 0) setStation('new');
  }, [adding]);
  const active = state.stations.filter((s) => s.active);
  const def = state.stations.find((s) => s.id === state.default_station);
  const routed = (sid: string): number => state.categories.filter((c) => (c.station_here || state.default_station) === sid).length;

  const route = async (category: string, patch: { station?: string; course?: string }): Promise<void> => {
    try {
      await op('categories.update', { category, outlet: state.outlet.id, ...patch });
      changed(...MENU_READS);
    } catch {
      /* the toast says why */
    }
  };
  const reorderCourses = async (codes: string[]): Promise<void> => {
    try {
      for (let i = 0; i < codes.length; i++) {
        const c = state.courses.find((x) => x.code === codes[i]);
        if (c !== undefined && c.sort !== (i + 1) * 10) await op('courses.update', { course: c.code, sort: (i + 1) * 10 });
      }
      changed(...MENU_READS);
    } catch {
      /* the toast says why */
    }
  };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel index="01" label={t('menu.stations')} flush>
        {active.length === 0 ? (
          <Empty icon={ChefHat} title={t('menu.no_stations')} />
        ) : (
          <ul className="px-1.5 pb-1.5">
            {active.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => edit && setStation(s)} className="ro-focus ro-tap flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--ro-radius-sm)] px-2 py-1.5 text-start transition-colors hover:bg-[var(--ro-hover)]">
                  <span className="flex min-w-0 flex-1 basis-[9rem] items-center gap-3">
                    <ChefHat size={15} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
                    <span className="ro-wrap min-w-0 flex-1 text-[13px] font-medium">{s.name}</span>
                  </span>
                  {s.id === state.default_station && <Tag>{t('menu.default')}</Tag>}
                  <Tag tone="faint">{t('menu.kind.' + s.kind)}</Tag>
                  {s.print && <Printer size={14} aria-label={t('menu.field.print')} className="shrink-0 text-[var(--ro-muted)]" />}
                  <span className="ro-mono ro-num w-24 shrink-0 text-end text-[12px] text-[var(--ro-muted)]">{tn('menu.n_categories', routed(s.id))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel index="02" label={t('menu.courses')} aside={edit ? <IconButton icon={Plus} label={t('menu.add_course')} onClick={() => setCourse('new')} /> : undefined} flush>
        <SortableList
          items={state.courses}
          keyOf={(c) => c.code}
          onReorder={reorderCourses}
          disabled={!edit}
          label={t('menu.courses')}
          className="px-1.5 pb-1.5"
          render={(c, handle) => (
            <div className="flex min-h-10 items-center gap-1 rounded-[var(--ro-radius-sm)] pe-2 transition-colors hover:bg-[var(--ro-hover)]">
              {handle !== null ? <Grip handle={handle} /> : <span className="w-1.5" />}
              <button type="button" onClick={() => edit && setCourse(c)} className="ro-focus ro-tap flex min-w-0 flex-1 items-center gap-3 rounded-[var(--ro-radius-sm)] py-1.5 text-start">
                <span className="ro-wrap min-w-0 flex-1 text-[13px]">{c.name}</span>
                <span className="ro-mono text-[11px] text-[var(--ro-faint)]">{c.code}</span>
              </button>
            </div>
          )}
        />
      </Panel>

      <Panel index="03" label={t('menu.category_routes')} className="lg:col-span-2" flush>
        {state.categories.length === 0 ? (
          <Empty icon={ChefHat} title={t('menu.no_categories')} />
        ) : (
          <div className="px-3.5 pb-2">
            <div className="hidden grid-cols-[minmax(0,1fr)_200px_200px] gap-3 border-b border-[var(--ro-hair)] pb-1.5 sm:grid">
              <span className="ro-label">{t('menu.category')}</span>
              <span className="ro-label">{t('menu.field.station')}</span>
              <span className="ro-label">{t('menu.field.course')}</span>
            </div>
            {state.categories.map((c) => {
              const Icon = categoryIcon(c.icon);
              return (
                <div key={c.id} className="ro-row grid grid-cols-1 items-center gap-2 border-b border-[var(--ro-hair)] py-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_200px_200px] sm:gap-3">
                  <span className="flex min-w-0 items-center gap-2 text-[13px]">
                    <Icon size={15} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
                    <span className="ro-wrap min-w-0">{c.name}</span>
                  </span>
                  <Select value={c.station_here} disabled={!edit} onChange={(e) => void route(c.id, { station: e.target.value })} aria-label={t('menu.station_of', { name: c.name })}>
                    <option value="">{def !== undefined ? t('menu.default_of', { name: def.name }) : t('menu.none')}</option>
                    {active.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                  <Select value={c.course} disabled={!edit} onChange={(e) => void route(c.id, { course: e.target.value })} aria-label={t('menu.course_of', { name: c.name })}>
                    <option value="">{t('menu.none')}</option>
                    {state.courses.map((x) => (
                      <option key={x.code} value={x.code}>
                        {x.name}
                      </option>
                    ))}
                  </Select>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      {station !== null && <StationDialog state={state} station={station === 'new' ? null : station} onClose={() => setStation(null)} />}
      {course !== null && <CourseDialog course={course === 'new' ? null : course} onClose={() => setCourse(null)} />}
    </div>
  );
}

function StationDialog({ state, station, onClose }: { state: MenuState; station: Station | null; onClose: () => void }): React.JSX.Element {
  const [name, setName] = useState(station?.name ?? '');
  const [kind, setKind] = useState<Station['kind']>(station?.kind ?? 'prep');
  const [print, setPrint] = useState(station?.print ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      if (station === null) await op('stations.add', { name: name.trim(), kind, print, outlet: state.outlet.id }, { quiet: true });
      else await op('stations.update', { station: station.id, name: name.trim(), kind, print }, { quiet: true });
      changed(...MENU_READS);
      toast.success(t('ui.saved'));
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (station === null || !(await confirmAsk(t('menu.station.remove_q', { name: station.name }), t('menu.remove')))) return;
    try {
      await op('stations.remove', { station: station.id });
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
      title={station === null ? t('menu.new_station') : station.name}
      width={460}
      footer={
        <>
          {station !== null && state.stations.filter((s) => s.active).length > 1 && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
              {t('menu.remove')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={station === null ? Plus : Check} busy={busy} disabled={name.trim() === ''} onClick={() => void save()}>
            {station === null ? t('menu.new_station') : t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('menu.field.name')} error={error}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus={station === null} placeholder={t('menu.station.name_example')} aria-label={t('menu.field.name')} maxLength={60} />
        </Field>
        <Field label={t('menu.field.kind')}>
          <Segmented<Station['kind']> value={kind} onChange={setKind} label={t('menu.field.kind')} options={(['prep', 'bar', 'expo'] as const).map((k) => ({ value: k, label: t('menu.kind.' + k) }))} />
        </Field>
        <div className="ro-panel px-3">
          <Row label={t('menu.field.print')} help={t('menu.help.print')}>
            <Toggle checked={print} onChange={setPrint} label={t('menu.field.print')} />
          </Row>
        </div>
      </div>
    </Dialog>
  );
}

function CourseDialog({ course, onClose }: { course: Course | null; onClose: () => void }): React.JSX.Element {
  const [name, setName] = useState(course?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      if (course === null) await op('courses.add', { name: name.trim() }, { quiet: true });
      else await op('courses.update', { course: course.code, name: name.trim() }, { quiet: true });
      changed(...MENU_READS);
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (course === null || !(await confirmAsk(t('menu.course.delete_q', { name: course.name }), t('menu.delete')))) return;
    try {
      await op('courses.delete', { course: course.code });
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
      title={course === null ? t('menu.add_course') : course.name}
      width={420}
      footer={
        <>
          {course !== null && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
              {t('menu.delete')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={course === null ? Plus : Check} busy={busy} disabled={name.trim() === ''} onClick={() => void save()}>
            {course === null ? t('menu.add_course') : t('ui.save')}
          </Button>
        </>
      }
    >
      <Field label={t('menu.field.name')} error={error}>
        <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={t('menu.course.name_example')} aria-label={t('menu.field.name')} maxLength={60} />
      </Field>
    </Dialog>
  );
}
