/**
 * The shapes to add: drag one onto the floor (it lands where you let go),
 * or tap it to drop it in the middle of the view.
 */
import { cn } from '../../../../kit/index.ts';
import { LayerArt } from '../../../components/floor/LayerArt.tsx';
import type { Layer } from '../../../components/floor/types.ts';
import { t } from '../../../lib/i18n.ts';
import { PALETTE } from './model.ts';
import type { PaletteEntry } from './model.ts';

export function entryName(p: PaletteEntry): string {
  return p.kind === 'table' ? t(`editor.shape.${p.shape}`) : t(`editor.kind.${p.kind}`);
}

/** A small drawing of a palette entry, fitted in a box of `size` pixels. */
export function Thumb({ p, size }: { p: PaletteEntry; size: number }): React.JSX.Element {
  const pad = p.kind === 'table' ? 18 : 4;
  const s = Math.min((size - pad) / p.w, (size - pad) / p.h, 0.5);
  const w = p.w * s;
  const h = Math.max(p.h * s, p.kind === 'wall' ? 4 : 0);
  const layer: Layer = { id: 'thumb', area: '', kind: p.kind, label: p.kind === 'label' ? 'Aa' : '', shape: p.shape, seats: p.seats, seats_min: 0, x: 0, y: 0, w: p.w, h: p.kind === 'wall' ? h / s : p.h, rotation: 0, z: 0, locked: false, hidden: false, combinable: false, availability: '' };
  return (
    <span aria-hidden className="relative block" style={{ width: size, height: size }}>
      <span className="absolute" style={{ left: (size - w) / 2, top: (size - h) / 2, width: w, height: h }}>
        <LayerArt layer={layer} s={s} />
      </span>
    </span>
  );
}

export function Palette({ onStart, horizontal, touch }: { onStart: (p: PaletteEntry, e: React.PointerEvent<HTMLButtonElement>) => void; horizontal: boolean; touch: boolean }): React.JSX.Element {
  return (
    <div role="toolbar" aria-label={t('editor.palette')} className={cn(horizontal ? 'ro-strip flex gap-1.5 px-3 py-2' : 'grid grid-cols-2 gap-1.5 p-3')}>
      {PALETTE.map((p) => (
        <button
          key={p.key}
          type="button"
          aria-label={t('editor.add', { kind: entryName(p) })}
          title={t('editor.add', { kind: entryName(p) })}
          onPointerDown={(e) => onStart(p, e)}
          className={cn('ro-focus flex shrink-0 touch-none flex-col items-center justify-center gap-1 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[12px] font-medium text-[var(--ro-ink-2)] transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)] active:cursor-grabbing', horizontal ? (touch ? 'h-[76px] w-[76px]' : 'h-16 w-16') : 'h-[78px]', 'cursor-grab')}
        >
          <Thumb p={p} size={horizontal ? 34 : 40} />
          <span className="max-w-full truncate px-1">{entryName(p)}</span>
        </button>
      ))}
    </div>
  );
}
