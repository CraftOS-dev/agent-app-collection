/**
 * The Layers list: every layer of the area, top of the stack first. Click
 * selects (shift adds), double-click renames, the eye hides, the lock
 * locks. Drag a row by its grip to restack it: the row lifts, the rows
 * between make room, and it settles into its new place.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { BrickWall, Circle, DoorOpen, Eye, EyeOff, GripVertical, Lock, LockOpen, RectangleHorizontal, Square, SquareDashed, Type } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import type { Layer } from '../../../components/floor/types.ts';
import { t } from '../../../lib/i18n.ts';

export function kindIcon(l: Pick<Layer, 'kind' | 'shape'>): LucideIcon {
  if (l.kind === 'wall') return BrickWall;
  if (l.kind === 'label') return Type;
  if (l.kind === 'zone') return SquareDashed;
  if (l.kind === 'door') return DoorOpen;
  if (l.kind === 'bar_seat' || l.shape === 'round') return Circle;
  if (l.shape === 'rect' || l.shape === 'booth') return RectangleHorizontal;
  return Square;
}

export function layerName(l: Layer): string {
  if (l.label !== '') return l.label;
  return t(`editor.kind.${l.kind}`);
}

export function Layers({ list, selection, touch, onSelect, onToggle, onRename, onRestack }: { list: Layer[]; selection: string[]; touch: boolean; onSelect: (id: string, additive: boolean) => void; onToggle: (l: Layer, field: 'hidden' | 'locked') => void; onRename: (l: Layer, label: string) => void; onRestack: (order: Layer[], moved: string) => void }): React.JSX.Element {
  const H = touch ? 48 : 34;
  const ul = useRef<HTMLUListElement | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [text, setText] = useState('');
  const drag = useRef<{ id: string; from: number; to: number; sy: number; pointer: number } | null>(null);
  const settle = useRef<{ id: string; offset: number } | null>(null);

  // The row that was dropped settles from where it was let go into its slot.
  useLayoutEffect(() => {
    const s = settle.current;
    if (s === null) return;
    settle.current = null;
    const el = ul.current?.querySelector<HTMLElement>(`[data-row="${s.id}"]`);
    if (el === null || el === undefined) return;
    el.animate([{ transform: `translateY(${s.offset}px) scale(1.02)`, boxShadow: 'var(--ro-shadow-lg)' }, { transform: 'none', boxShadow: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  });

  const rows = (): HTMLElement[] => [...(ul.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];

  const down = (e: React.PointerEvent, id: string, index: number): void => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id, from: index, to: index, sy: e.clientY, pointer: e.pointerId };
    const el = rows()[index];
    if (el !== undefined) {
      el.style.zIndex = '2';
      el.style.boxShadow = 'var(--ro-shadow-lg)';
      el.style.scale = '1.02';
      el.style.background = 'var(--ro-raised)';
    }
    for (const r of rows()) if (r !== el) r.style.transition = 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)';
  };

  const move = (e: React.PointerEvent): void => {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointer) return;
    const dy = e.clientY - d.sy;
    const to = Math.max(0, Math.min(list.length - 1, d.from + Math.round(dy / H)));
    d.to = to;
    const all = rows();
    all.forEach((r, i) => {
      if (i === d.from) r.style.transform = `translateY(${dy}px)`;
      else if (d.from < i && i <= to) r.style.transform = `translateY(${-H}px)`;
      else if (to <= i && i < d.from) r.style.transform = `translateY(${H}px)`;
      else r.style.transform = '';
    });
  };

  const up = (e: React.PointerEvent): void => {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointer) return;
    drag.current = null;
    const dy = e.clientY - d.sy;
    for (const r of rows()) {
      r.style.transition = '';
      r.style.transform = '';
      r.style.zIndex = '';
      r.style.boxShadow = '';
      r.style.scale = '';
      r.style.background = '';
    }
    if (d.to === d.from) {
      const el = rows()[d.from];
      el?.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      return;
    }
    const order = [...list];
    const [moved] = order.splice(d.from, 1);
    if (moved === undefined) return;
    order.splice(d.to, 0, moved);
    settle.current = { id: d.id, offset: dy - (d.to - d.from) * H };
    onRestack(order, d.id);
  };

  const finish = (l: Layer): void => {
    setRenaming(null);
    if (text.trim() !== l.label) onRename(l, text.trim());
  };

  return (
    <ul ref={ul} role="listbox" aria-label={t('editor.layers')} aria-multiselectable className="relative flex flex-col">
      {list.map((l, i) => {
        const Icon = kindIcon(l);
        const on = selection.includes(l.id);
        return (
          <li
            key={l.id}
            data-row={l.id}
            role="option"
            aria-selected={on}
            onClick={(e) => onSelect(l.id, e.shiftKey || e.metaKey || e.ctrlKey)}
            onDoubleClick={() => {
              setRenaming(l.id);
              setText(l.label);
            }}
            className={cn('group relative flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--ro-radius-sm)] pe-1 transition-colors', on ? 'bg-[var(--ro-active)]' : 'hover:bg-[var(--ro-hover)]', l.hidden && 'text-[var(--ro-muted)]')}
            style={{ height: H }}
          >
            <span
              role="button"
              tabIndex={-1}
              aria-label={t('editor.drag_layer')}
              title={t('editor.drag_layer')}
              onPointerDown={(e) => down(e, l.id, i)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-6 shrink-0 cursor-grab touch-none items-center justify-center text-[var(--ro-faint)] hover:text-[var(--ro-ink)] active:cursor-grabbing"
            >
              <GripVertical size={14} aria-hidden />
            </span>
            <Icon size={14} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
            {renaming === l.id ? (
              <input
                autoFocus
                value={text}
                maxLength={40}
                aria-label={t('editor.rename')}
                onChange={(e) => setText(e.target.value)}
                onBlur={() => finish(l)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') finish(l);
                  if (e.key === 'Escape') setRenaming(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="h-7 min-w-0 flex-1 rounded-[3px] border border-[var(--ro-ink-2)] bg-[var(--ro-raised)] px-1.5 text-[13px] outline-none"
              />
            ) : (
              <span className={cn('min-w-0 flex-1 truncate text-[13px]', on && 'font-medium')}>{layerName(l)}</span>
            )}
            <button
              type="button"
              aria-label={l.hidden ? t('editor.show') : t('editor.hide')}
              title={l.hidden ? t('editor.show') : t('editor.hide')}
              aria-pressed={l.hidden}
              onClick={(e) => {
                e.stopPropagation();
                onToggle(l, 'hidden');
              }}
              className={cn('ro-focus flex shrink-0 items-center justify-center rounded-[3px] text-[var(--ro-muted)] transition-opacity hover:bg-[var(--ro-active)] hover:text-[var(--ro-ink)]', touch ? 'size-11' : 'size-7', !l.hidden && !on && 'hover-only opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}
            >
              {l.hidden ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
            </button>
            <button
              type="button"
              aria-label={l.locked ? t('editor.unlock') : t('editor.lock')}
              title={l.locked ? t('editor.unlock') : t('editor.lock')}
              aria-pressed={l.locked}
              onClick={(e) => {
                e.stopPropagation();
                onToggle(l, 'locked');
              }}
              className={cn('ro-focus flex shrink-0 items-center justify-center rounded-[3px] text-[var(--ro-muted)] transition-opacity hover:bg-[var(--ro-active)] hover:text-[var(--ro-ink)]', touch ? 'size-11' : 'size-7', !l.locked && !on && 'hover-only opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}
            >
              {l.locked ? <Lock size={14} aria-hidden /> : <LockOpen size={14} aria-hidden />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
