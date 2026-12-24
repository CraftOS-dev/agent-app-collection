/**
 * How a table's state looks (BUILD_SPEC 11.3): the fill shows the state,
 * always with an icon and, where there is room, a word; the owner's colour
 * stays on the initials badge only, so the two signals never share a channel.
 *
 *   free      neutral surface
 *   reserved  blue dashed outline (a booking holds it)
 *   seated    blue (guests in, nothing sent yet)
 *   ordered   teal (the order is with the kitchen or on the table)
 *   printed   amber (the bill is out, awaiting payment)
 *   dirty     hatched
 *   blocked   striped
 *
 * The live states are a soft fill of their colour with a solid edge of it, so
 * a glance over the room reads them, and the table's words stay in ink.
 */
import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Armchair, Ban, CalendarClock, ChefHat, Receipt, SprayCan, Users } from 'lucide-react';
import { t } from '../../lib/i18n.ts';
import type { TableState } from './types.ts';

export const STATE_ICON: Record<TableState, LucideIcon> = {
  free: Armchair,
  reserved: CalendarClock,
  seated: Users,
  ordered: ChefHat,
  printed: Receipt,
  dirty: SprayCan,
  blocked: Ban,
};

/** A state's colour: the edge of its table, its swatch, its share of a bar. */
export const STATE_COLOUR: Record<TableState, string> = {
  free: 'var(--ro-line-2)',
  reserved: 'var(--ro-rh)',
  seated: 'var(--ro-rh)',
  ordered: 'var(--ro-lh)',
  printed: 'var(--ro-warn)',
  dirty: 'color-mix(in srgb, var(--ro-ink-2), transparent 35%)',
  blocked: 'var(--ro-faint)',
};

/** A live state's fill: a soft step of its colour over the raised surface (both themes). */
function fill(colour: string): string {
  return `color-mix(in srgb, ${colour} 24%, var(--ro-raised))`;
}

export const STATES: TableState[] = ['free', 'reserved', 'seated', 'ordered', 'printed', 'dirty', 'blocked'];

export function stateWord(s: TableState): string {
  return t(`service.state.${s}`);
}

/** The fill, ink and edge of a table top in a state. */
export function stateStyle(s: TableState): CSSProperties {
  switch (s) {
    case 'reserved':
      return { background: 'var(--ro-rh-soft)', color: 'var(--ro-ink)', border: '2px dashed var(--ro-rh)' };
    case 'seated':
    case 'ordered':
    case 'printed':
      return { background: fill(STATE_COLOUR[s]), color: 'var(--ro-ink)', border: `2px solid ${STATE_COLOUR[s]}` };
    case 'dirty':
      return {
        background: 'repeating-linear-gradient(45deg, var(--ro-sunk) 0 5px, color-mix(in srgb, var(--ro-ink), transparent 80%) 5px 7px)',
        color: 'var(--ro-ink)',
        border: '1.5px solid var(--ro-line-2)',
      };
    case 'blocked':
      return {
        background: 'repeating-linear-gradient(-45deg, var(--ro-active) 0 8px, var(--ro-raised) 8px 16px)',
        color: 'var(--ro-ink-2)',
        border: '1.5px dashed var(--ro-line-2)',
      };
    default:
      return { background: 'var(--ro-raised)', color: 'var(--ro-ink)', border: '1.5px solid var(--ro-line-2)' };
  }
}

/** The swatch shown beside a state's word in counts and legends. */
export function swatchStyle(s: TableState): CSSProperties {
  const st = stateStyle(s);
  return { background: st.background, border: st.border, borderWidth: s === 'reserved' ? 1.5 : 1 };
}

/** "42 min", "1 h 5 min" since an instant (server clock). */
export function elapsed(fromMs: number, nowMs: number): string {
  if (fromMs <= 0) return '';
  const m = Math.max(0, Math.floor((nowMs - fromMs) / 60000));
  if (m < 60) return t('service.minutes', { m });
  return t('service.hours', { h: Math.floor(m / 60), m: m % 60 });
}
