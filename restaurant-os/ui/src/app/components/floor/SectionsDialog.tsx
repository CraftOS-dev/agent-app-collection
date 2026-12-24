/**
 * Server sections: which server owns which tables tonight. A list of the
 * sections with their server and tables; a section opens in the same
 * dialog to rename it, pick its server and tap its tables (a table belongs
 * to one section, so taking it here takes it from another).
 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { errMessage, op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { act, changed } from '../../lib/live.ts';
import { Avatar, Button, Dialog, Empty, Field, IconButton, Input, Picker, RowCue, confirmAsk } from '../ui.tsx';
import type { PickItem } from '../ui.tsx';
import type { LiveFloor, Section } from './types.ts';
import { isSeating } from './types.ts';

const READS = ['sections', 'floor_items'];

export function SectionsDialog({ open, onClose, outlet, floor, touch }: { open: boolean; onClose: () => void; outlet: string; floor: LiveFloor; touch?: boolean | undefined }): React.JSX.Element | null {
  const [editing, setEditing] = useState<Section | 'new' | null>(null);
  const [name, setName] = useState('');
  const [staff, setStaff] = useState('');
  const [tables, setTables] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) setEditing(null);
  }, [open]);
  useEffect(() => {
    if (editing === null) return;
    setName(editing === 'new' ? '' : editing.name);
    setStaff(editing === 'new' ? '' : editing.staff);
    setTables(editing === 'new' ? [] : editing.tables);
    setErr(null);
  }, [editing]);
  const people: PickItem[] = useMemo(() => [{ value: '', label: t('service.no_server') }, ...floor.servers.map((s) => ({ value: s.id, label: s.display_name, sub: s.role.name, colour: s.colour, person: true }))], [floor.servers]);
  const byArea = useMemo(
    () =>
      floor.areas.map((a) => ({
        area: a,
        tables: floor.items.filter((l) => l.area === a.id && isSeating(l)).sort((x, y) => x.label.localeCompare(y.label, undefined, { numeric: true })),
      })),
    [floor.areas, floor.items],
  );
  const label = (id: string): string => floor.items.find((l) => l.id === id)?.label ?? '';
  const ownerOf = (id: string): Section | undefined => floor.sections.find((s) => s.tables.includes(id) && (editing === null || editing === 'new' || s.id !== editing.id));

  const save = async (): Promise<void> => {
    if (name.trim() === '') {
      setErr(t('service.section_name'));
      return;
    }
    setBusy(true);
    try {
      if (editing === 'new') await op('sections.add', { outlet, name: name.trim(), staff, tables }, { quiet: true });
      else await op('sections.update', { section: (editing as Section).id, name: name.trim(), staff, tables }, { quiet: true });
      changed(...READS);
      setEditing(null);
    } catch (e) {
      setErr(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (s: Section): Promise<void> => {
    if (!(await confirmAsk(t('service.section_delete_ask', { name: s.name }), t('editor.delete')))) return;
    await act([], () => op('sections.delete', { section: s.id }), READS);
    setEditing(null);
  };

  if (editing !== null)
    return (
      <Dialog
        open={open}
        onClose={onClose}
        width={560}
        title={
          <span className="flex items-center gap-1.5">
            <IconButton icon={ArrowLeft} label={t('ui.back')} size={28} onClick={() => setEditing(null)} className="-ms-1.5" />
            {editing === 'new' ? t('service.section_add') : t('service.section_edit')}
          </span>
        }
        footer={
          <>
            {editing !== 'new' && (
              <Button variant="danger" icon={Trash2} className="me-auto" onClick={() => void remove(editing)}>
                {t('service.section_delete')}
              </Button>
            )}
            <Button onClick={() => setEditing(null)}>{t('ui.cancel')}</Button>
            <Button variant="primary" busy={busy} onClick={() => void save()}>
              {t('ui.save')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('service.section_name')} error={err}>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label={t('service.section_name')} className="h-8 px-2.5" autoFocus />
            </Field>
            <Field label={t('service.section_server')}>
              <Picker value={staff} onChange={(v) => setStaff(v)} items={people} label={t('service.section_server')} />
            </Field>
          </div>
          <Field label={t('service.section_tables')}>
            <div className="flex flex-col gap-3">
              {byArea.map(({ area, tables: list }) =>
                list.length === 0 ? null : (
                  <div key={area.id}>
                    <div className="ro-label mb-1.5">{area.name}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {list.map((l) => {
                        const on = tables.includes(l.id);
                        const other = ownerOf(l.id);
                        return (
                          <button
                            key={l.id}
                            type="button"
                            aria-pressed={on}
                            title={other !== undefined && !on ? other.name : undefined}
                            onClick={() => setTables((v) => (on ? v.filter((x) => x !== l.id) : [...v, l.id]))}
                            className={cn('ro-focus ro-tap min-w-11 rounded-[var(--ro-radius-sm)] border px-2.5 text-[13px] font-medium transition-colors', touch === true ? 'h-12' : 'h-8', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : other !== undefined ? 'border-dashed border-[var(--ro-line-2)] bg-[var(--ro-sunk)] text-[var(--ro-muted)] hover:bg-[var(--ro-hover)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}
                          >
                            {l.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ),
              )}
            </div>
          </Field>
        </div>
      </Dialog>
    );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      width={520}
      title={t('service.sections_title')}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.close')}</Button>
          <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>
            {t('service.section_add')}
          </Button>
        </>
      }
    >
      {floor.sections.length === 0 ? (
        <Empty icon={Plus} title={t('service.section_none')} />
      ) : (
        <ul className="-mx-2 flex flex-col">
          {floor.sections.map((s) => {
            const who = s.staff !== '' ? floor.staff[s.staff] : undefined;
            return (
              <li key={s.id}>
                <button type="button" onClick={() => setEditing(s)} className={cn('ro-focus ro-row ro-tap group flex w-full items-center gap-3 rounded-[var(--ro-radius-sm)] px-2 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]', !s.active && 'opacity-60')}>
                  {who !== undefined ? <Avatar name={who.display_name} colour={who.colour} size={30} /> : <Avatar name="?" size={30} />}
                  <span className="min-w-0 flex-1">
                    <span className="ro-wrap block text-[13px] font-medium">{s.name}</span>
                    <span className="ro-mono block truncate text-[12px] text-[var(--ro-muted)]">
                      {who !== undefined ? who.display_name + ' · ' : ''}
                      {s.tables.map(label).filter((x) => x !== '').join(', ')}
                    </span>
                  </span>
                  <RowCue edit />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
