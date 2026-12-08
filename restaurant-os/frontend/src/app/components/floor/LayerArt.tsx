/**
 * The drawing of one floor layer inside its box, at s pixels per centimetre:
 * a table top in its shape with its chairs (or a booth's benches), a bar
 * stool, a wall, a label, a zone, a door. The live floor passes the table's
 * state for the fill; the editor draws every table free.
 */
import type { CSSProperties, ReactNode } from 'react';
import { CHAIR, chairs } from './geometry.ts';
import { stateStyle } from './status.ts';
import type { Layer, TableState } from './types.ts';

/** The positioned, turned box of a layer at scale s (left, top, size, rotation). */
export function boxStyle(l: Pick<Layer, 'x' | 'y' | 'w' | 'h' | 'rotation'>, s: number): CSSProperties {
  return { position: 'absolute', left: l.x * s, top: l.y * s, width: l.w * s, height: l.h * s, transform: l.rotation !== 0 ? `rotate(${l.rotation}deg)` : undefined };
}

function topRadius(l: Pick<Layer, 'shape' | 'kind' | 'w' | 'h'>, s: number): string {
  if (l.shape === 'round' || l.kind === 'bar_seat') return '50%';
  return `${Math.max(3, Math.min(10, Math.min(l.w, l.h) * 0.08) * s)}px`;
}

/**
 * `fluid` (the editor) places chairs by percentages of the box, so a box
 * resized straight in the DOM during a drag keeps its chairs around it.
 * `quiet` (the miniature) leaves out the names of zones.
 */
export function LayerArt({ layer: l, s, state, children, chairsOn = true, faint, fluid, quiet }: { layer: Layer; s: number; state?: TableState | undefined; children?: ReactNode; chairsOn?: boolean | undefined; faint?: boolean | undefined; fluid?: boolean | undefined; quiet?: boolean | undefined }): React.JSX.Element {
  const W = l.w * s;
  const H = l.h * s;
  if (l.kind === 'wall') return <div aria-hidden className="absolute inset-0 rounded-[2px]" style={{ background: 'var(--ro-ink-2)', opacity: faint === true ? 0.55 : 0.9 }} />;
  if (l.kind === 'zone')
    return (
      <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[6px]" style={{ background: 'color-mix(in srgb, var(--ro-ink), transparent 95%)', border: '1.5px dashed color-mix(in srgb, var(--ro-ink-2), transparent 35%)' }}>
        {l.label !== '' && quiet !== true && (
          <span className="ro-label absolute start-0 top-0 max-w-full truncate px-2 py-1" style={{ fontSize: Math.max(10.5, Math.min(14, 11 * s)) }}>
            {l.label}
          </span>
        )}
      </div>
    );
  if (l.kind === 'label')
    return (
      <div aria-hidden className="absolute inset-0 flex items-center justify-center overflow-hidden text-center font-semibold leading-none text-[var(--ro-ink-2)]" style={{ fontSize: Math.max(9, H * 0.52) }}>
        <span className="ro-wrap max-w-full">{l.label}</span>
      </div>
    );
  if (l.kind === 'door') {
    const stroke = 'var(--ro-ink-2)';
    return (
      <svg aria-hidden className="absolute inset-0 overflow-visible" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <line x1={0} y1={H} x2={W} y2={H} stroke="var(--ro-page)" strokeWidth={Math.max(3, 8 * s)} />
        <line x1={0} y1={H} x2={0} y2={0} stroke={stroke} strokeWidth={Math.max(1.5, 3 * s)} strokeLinecap="round" />
        <path d={`M 0 0 A ${W} ${H} 0 0 1 ${W} ${H}`} fill="none" stroke={stroke} strokeWidth={1} strokeDasharray="4 3" />
      </svg>
    );
  }
  // Tables, booths and bar seats.
  const top: CSSProperties = { ...stateStyle(state ?? 'free'), borderRadius: topRadius(l, s) };
  const seats = chairsOn && l.kind === 'table' && s >= 0.3 ? chairs(l.shape, l.w, l.h, l.seats) : [];
  const booth = l.kind === 'table' && l.shape === 'booth';
  const wide = l.w >= l.h;
  const bench = Math.min(l.w, l.h) * 0.24 * s;
  return (
    <>
      {seats.map((c, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute"
          style={{
            left: fluid === true ? `calc(${(c.x / l.w) * 100}% - ${(CHAIR.w * s) / 2}px)` : c.x * s - (CHAIR.w * s) / 2,
            top: fluid === true ? `calc(${(c.y / l.h) * 100}% - ${(CHAIR.d * s) / 2}px)` : c.y * s - (CHAIR.d * s) / 2,
            width: CHAIR.w * s,
            height: CHAIR.d * s,
            transform: `rotate(${c.a}deg)`,
            borderRadius: `${4 * s}px ${4 * s}px ${2 * s}px ${2 * s}px`,
            background: 'color-mix(in srgb, var(--ro-line-2), transparent 25%)',
          }}
        />
      ))}
      {booth && (
        <>
          <span aria-hidden className="absolute rounded-[4px] bg-[var(--ro-active)]" style={wide ? { left: 0, right: 0, top: 0, height: bench, border: '1px solid var(--ro-line-2)' } : { top: 0, bottom: 0, left: 0, width: bench, border: '1px solid var(--ro-line-2)' }} />
          <span aria-hidden className="absolute rounded-[4px] bg-[var(--ro-active)]" style={wide ? { left: 0, right: 0, bottom: 0, height: bench, border: '1px solid var(--ro-line-2)' } : { top: 0, bottom: 0, right: 0, width: bench, border: '1px solid var(--ro-line-2)' }} />
        </>
      )}
      <div className="absolute overflow-hidden transition-[background-color,color,border-color] duration-200" style={{ ...top, ...(booth ? (wide ? { left: 0, right: 0, top: bench + 2, bottom: bench + 2 } : { top: 0, bottom: 0, left: bench + 2, right: bench + 2 }) : { inset: 0 }) }} />
      {children}
    </>
  );
}
