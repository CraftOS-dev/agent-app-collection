/**
 * The editor's properties panel. One layer: its name (or text), and for a
 * table its shape and seats; position, size, turn, the fewest guests, how
 * it is booked and whether it joins others wait under "More options".
 * Several layers: align, space evenly, and the shared actions. Nothing
 * selected: the room (name and size) and the floor's settings.
 * Every change saves as you go (no Apply).
 */
import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, ArrowDownToLine, ArrowUpToLine, Copy, Eye, EyeOff, Lock, LockOpen, Minus, Plus, Trash2 } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import type { Area, Layer, TableShape } from '../../../components/floor/types.ts';
import { isSeating } from '../../../components/floor/types.ts';
import { Button, Disclosure, Field, IconButton, Input, Segmented, Select, Toggle } from '../../../components/ui.tsx';
import { t } from '../../../lib/i18n.ts';
import { kindIcon, layerName } from './Layers.tsx';
import type { Align } from './model.ts';

/** A number field that commits on Enter or when it loses focus. */
function NumberField({ label, value, unit, min, max, onCommit, touch }: { label: string; value: number; unit?: string | undefined; min: number; max: number; onCommit: (v: number) => void; touch: boolean }): React.JSX.Element {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = (): void => {
    const n = Math.round(Number(text));
    if (!Number.isFinite(n) || text.trim() === '') {
      setText(String(value));
      return;
    }
    const v = Math.max(min, Math.min(max, n));
    setText(String(v));
    if (v !== value) onCommit(v);
  };
  return (
    <Field label={label} unit={unit}>
      <Input inputMode="numeric" value={text} aria-label={label} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} className={cn('ro-mono ro-num px-2', touch ? 'h-11' : 'h-8')} />
    </Field>
  );
}

function Stepper({ label, value, min, max, onChange, touch }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; touch: boolean }): React.JSX.Element {
  return (
    <Field label={label}>
      <div className="flex items-center gap-1">
        <IconButton icon={Minus} label={`${label} -1`} size={touch ? 44 : 30} disabled={value <= min} onClick={() => onChange(value - 1)} />
        <span className="ro-mono ro-num min-w-8 text-center text-[15px]">{value}</span>
        <IconButton icon={Plus} label={`${label} +1`} size={touch ? 44 : 30} disabled={value >= max} onClick={() => onChange(value + 1)} />
      </div>
    </Field>
  );
}

function TextField({ label, value, error, onCommit, touch }: { label: string; value: string; error?: string | null | undefined; onCommit: (v: string) => void; touch: boolean }): React.JSX.Element {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <Field label={label} error={error}>
      <Input value={text} maxLength={40} aria-label={label} aria-invalid={error !== null && error !== undefined} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== value && onCommit(text.trim())} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} className={cn('px-2.5', touch ? 'h-11' : 'h-8')} />
    </Field>
  );
}

const ALIGNS: { key: Align; icon: LucideIcon; label: string }[] = [
  { key: 'left', icon: AlignStartVertical, label: 'editor.align_left' },
  { key: 'center', icon: AlignCenterVertical, label: 'editor.align_center' },
  { key: 'right', icon: AlignEndVertical, label: 'editor.align_right' },
  { key: 'top', icon: AlignStartHorizontal, label: 'editor.align_top' },
  { key: 'middle', icon: AlignCenterHorizontal, label: 'editor.align_middle' },
  { key: 'bottom', icon: AlignEndHorizontal, label: 'editor.align_bottom' },
];

export interface InspectorProps {
  layers: Layer[];
  area: Area;
  touch: boolean;
  labelError: string | null;
  dirtyAfterPaid: boolean | null;
  onChange: (l: Layer, patch: Partial<Layer>, key?: string) => void;
  onAlign: (how: Align) => void;
  onDistribute: (dir: 'h' | 'v') => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onFlag: (field: 'hidden' | 'locked', value: boolean) => void;
  onStack: (to: 'front' | 'back') => void;
  onArea: (patch: { name?: string; width?: number; height?: number }) => void;
  onPrefs: (dirtyAfterPaid: boolean) => void;
}

export function Inspector(p: InspectorProps): React.JSX.Element {
  const { layers, touch } = p;
  const size = touch ? 'lg' : 'sm';
  const actions = (
    <div className="flex flex-wrap gap-1.5">
      <Button size={size} icon={Copy} onClick={p.onDuplicate}>
        {t('editor.duplicate')}
      </Button>
      <Button size={size} variant="danger" icon={Trash2} onClick={p.onDelete}>
        {t('editor.delete')}
      </Button>
    </div>
  );
  const allLocked = layers.length > 0 && layers.every((l) => l.locked);
  const allHidden = layers.length > 0 && layers.every((l) => l.hidden);
  const flags = (
    <div className="flex flex-wrap gap-1">
      <IconButton icon={allLocked ? Lock : LockOpen} active={allLocked} label={allLocked ? t('editor.unlock') : t('editor.lock')} size={touch ? 44 : 30} onClick={() => p.onFlag('locked', !allLocked)} />
      <IconButton icon={allHidden ? EyeOff : Eye} active={allHidden} label={allHidden ? t('editor.show') : t('editor.hide')} size={touch ? 44 : 30} onClick={() => p.onFlag('hidden', !allHidden)} />
      <IconButton icon={ArrowUpToLine} label={t('editor.front')} size={touch ? 44 : 30} onClick={() => p.onStack('front')} />
      <IconButton icon={ArrowDownToLine} label={t('editor.back_layer')} size={touch ? 44 : 30} onClick={() => p.onStack('back')} />
    </div>
  );

  if (layers.length === 0)
    return (
      <div className="flex flex-col gap-4">
        <div className="ro-label">{t('editor.room')}</div>
        <TextField label={t('editor.area_name')} value={p.area.name} onCommit={(v) => v !== '' && p.onArea({ name: v })} touch={touch} />
        <Disclosure label={t('ui.more_options')}>
          <div className="grid grid-cols-2 gap-3">
            <NumberField label={t('editor.width')} unit={t('editor.cm')} value={p.area.width} min={200} max={20000} onCommit={(v) => p.onArea({ width: v })} touch={touch} />
            <NumberField label={t('editor.height')} unit={t('editor.cm')} value={p.area.height} min={200} max={20000} onCommit={(v) => p.onArea({ height: v })} touch={touch} />
          </div>
        </Disclosure>
        {p.dirtyAfterPaid !== null && (
          <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[var(--ro-hair)] pt-3 text-[13px]">
            <span className="min-w-0">{t('service.prefs_dirty')}</span>
            <Toggle checked={p.dirtyAfterPaid} onChange={p.onPrefs} label={t('service.prefs_dirty')} />
          </label>
        )}
      </div>
    );

  if (layers.length > 1)
    return (
      <div className="flex flex-col gap-4">
        <div className="ro-label">{t('editor.selected_n', { n: layers.length })}</div>
        <Field label={t('editor.align')}>
          <div className="flex flex-wrap gap-0.5">
            {ALIGNS.map((a) => (
              <IconButton key={a.key} icon={a.icon} label={t(a.label)} size={touch ? 44 : 30} onClick={() => p.onAlign(a.key)} />
            ))}
            <IconButton icon={AlignHorizontalSpaceAround} label={t('editor.distribute_h')} size={touch ? 44 : 30} disabled={layers.length < 3} onClick={() => p.onDistribute('h')} />
            <IconButton icon={AlignVerticalSpaceAround} label={t('editor.distribute_v')} size={touch ? 44 : 30} disabled={layers.length < 3} onClick={() => p.onDistribute('v')} />
          </div>
        </Field>
        {flags}
        {actions}
      </div>
    );

  const l = layers[0] as Layer;
  const Icon = kindIcon(l);
  const seating = isSeating(l);
  const named = seating || l.kind === 'label' || l.kind === 'zone';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Icon size={15} strokeWidth={1.8} aria-hidden className="text-[var(--ro-ink-2)]" />
        <span className="ro-label min-w-0 flex-1 truncate">{t(`editor.kind.${l.kind}`)}</span>
      </div>
      {named && <TextField label={l.kind === 'label' ? t('editor.text') : t('editor.name')} value={l.label} error={seating ? p.labelError : null} onCommit={(v) => p.onChange(l, { label: v })} touch={touch} />}
      {l.kind === 'table' && (
        <Field label={t('editor.shape')}>
          <Segmented<TableShape>
            value={(l.shape || 'square') as TableShape}
            onChange={(v) => p.onChange(l, v === 'round' ? { shape: v, h: Math.max(l.w, l.h), w: Math.max(l.w, l.h) } : v === 'rect' && l.w === l.h ? { shape: v, w: Math.round(l.w * 1.7 / 10) * 10 } : { shape: v })}
            label={t('editor.shape')}
            size={touch ? 'md' : 'sm'}
            options={(['round', 'square', 'rect', 'booth'] as TableShape[]).map((s) => ({ value: s, label: t(`editor.shape.${s}`) }))}
          />
        </Field>
      )}
      {l.kind === 'table' && <Stepper label={t('editor.seats')} value={l.seats} min={1} max={30} onChange={(v) => p.onChange(l, { seats: v, seats_min: Math.min(l.seats_min, v) }, 'seats:' + l.id)} touch={touch} />}
      <Disclosure label={t('ui.more_options')}>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <NumberField label={t('editor.x')} unit={t('editor.cm')} value={l.x} min={-100000} max={100000} onCommit={(v) => p.onChange(l, { x: v })} touch={touch} />
            <NumberField label={t('editor.y')} unit={t('editor.cm')} value={l.y} min={-100000} max={100000} onCommit={(v) => p.onChange(l, { y: v })} touch={touch} />
            <NumberField label={t('editor.width')} unit={t('editor.cm')} value={l.w} min={l.kind === 'wall' ? 4 : 20} max={20000} onCommit={(v) => p.onChange(l, l.shape === 'round' || l.kind === 'bar_seat' ? { w: v, h: v } : { w: v })} touch={touch} />
            <NumberField label={t('editor.height')} unit={t('editor.cm')} value={l.h} min={l.kind === 'wall' ? 4 : 20} max={20000} onCommit={(v) => p.onChange(l, l.shape === 'round' || l.kind === 'bar_seat' ? { w: v, h: v } : { h: v })} touch={touch} />
            <NumberField label={t('editor.rotation')} unit={t('editor.deg')} value={l.rotation} min={0} max={359} onCommit={(v) => p.onChange(l, { rotation: v })} touch={touch} />
            {seating && <NumberField label={t('editor.seats_min')} value={l.seats_min} min={0} max={l.seats} onCommit={(v) => p.onChange(l, { seats_min: v })} touch={touch} />}
          </div>
          {seating && (
            <Field label={t('editor.availability')}>
              <Select value={l.availability} aria-label={t('editor.availability')} onChange={(e) => p.onChange(l, { availability: e.target.value as Layer['availability'] })} className={touch ? 'h-11' : 'h-8'}>
                <option value="">{t('editor.avail_any')}</option>
                <option value="online">{t('editor.avail_online')}</option>
                <option value="in_house">{t('editor.avail_in_house')}</option>
                <option value="walk_in">{t('editor.avail_walk_in')}</option>
              </Select>
            </Field>
          )}
          {l.kind === 'table' && (
            <label className="flex cursor-pointer items-center justify-between gap-3 text-[13px]">
              <span>{t('editor.combinable')}</span>
              <Toggle checked={l.combinable} onChange={(v) => p.onChange(l, { combinable: v })} label={t('editor.combinable')} />
            </label>
          )}
        </div>
      </Disclosure>
      {flags}
      {actions}
      <span className="sr-only">{layerName(l)}</span>
    </div>
  );
}
