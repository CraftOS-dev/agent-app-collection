/**
 * One menu item as the register's grid shows it, and as the Menu place
 * previews it: the name (wrapping, never cut mid-word), the price at the
 * order's level, the photo when there is one (the Menu place shows its
 * category's icon on a placeholder when there is none; the register's grid
 * stays photo-or-nothing for speed), a mark when a choice is
 * required, and the sold-out state (struck, with its return time) in red with
 * the words, never colour alone. The register's grid renders its tiles with this
 * component so the Menu place's preview is exactly what staff see.
 */
import { ListChecks } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Money } from '../ui.tsx';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useItemPhoto } from './photo.ts';

export interface TileItem {
  id: string;
  name: string;
  /** The price at the order's level (after an open price window), minor units; null when not priced. */
  price_minor: number | null;
  /** The stored photo file name ('' or undefined: none). */
  photo?: string | undefined;
  eighty_six?: { until: string } | null | undefined;
  /** A modifier group with min 1 or more: the register asks before adding. */
  required?: boolean | undefined;
  /** The price before an open price window (shown struck through when different). */
  base_minor?: number | null | undefined;
}

/** No photo yet: the category's icon on a quiet ground, the photo's shape kept so tiles line up. */
function Placeholder({ icon: Icon }: { icon: LucideIcon }): React.JSX.Element {
  return (
    <span aria-hidden className="flex aspect-[16/9] w-full items-center justify-center border-b border-[var(--ro-hair)] bg-[var(--ro-sunk)] text-[var(--ro-faint)]">
      <Icon size={24} strokeWidth={1.5} />
    </span>
  );
}

export function ItemTile({ item, currency, onClick, photos = true, photoUrl, placeholder, badge, className, size = 'md' }: { item: TileItem; currency: string; onClick?: (() => void) | undefined; photos?: boolean | undefined; photoUrl?: string | undefined; placeholder?: LucideIcon | undefined; badge?: React.ReactNode; className?: string | undefined; size?: 'md' | 'lg' | undefined }): React.JSX.Element {
  const stored = useItemPhoto(item.id, photos && photoUrl === undefined ? item.photo : '');
  const url = photos ? (photoUrl ?? stored) : undefined;
  const off = item.eighty_six !== null && item.eighty_six !== undefined;
  const until = off && item.eighty_six !== null && item.eighty_six !== undefined && item.eighty_six.until !== '' ? time(item.eighty_six.until) : '';
  const deal = item.base_minor !== null && item.base_minor !== undefined && item.price_minor !== null && item.base_minor > item.price_minor;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-disabled={off}
      aria-label={off ? `${item.name}, ${t('menu.tile.off')}` : item.name}
      className={cn(
        'ro-focus ro-press group relative flex w-full min-w-0 flex-col overflow-hidden rounded-[var(--ro-radius)] border text-start transition-colors duration-150',
        size === 'lg' ? 'min-h-[112px]' : 'min-h-[92px]',
        off ? 'border-[var(--ro-line)] bg-[var(--ro-sunk)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]',
        className,
      )}
    >
      {url !== undefined ? (
        <img src={url} alt="" className={cn('aspect-[16/9] w-full object-cover', off && 'opacity-40 grayscale')} draggable={false} />
      ) : (
        placeholder !== undefined && <Placeholder icon={placeholder} />
      )}
      {/* A status (draft, archived) sits on the picture's corner, so it never changes the tile's height. */}
      {badge !== undefined && badge !== null && <span className="absolute start-2 top-2 flex items-center gap-1 rounded-full bg-[var(--ro-raised)] shadow-[var(--ro-shadow)]">{badge}</span>}
      <span className="flex min-w-0 flex-1 flex-col justify-between gap-2 px-2.5 py-2">
        <span className={cn('ro-wrap line-clamp-3 font-medium leading-[18px]', size === 'lg' ? 'text-[14px]' : 'text-[13px]', off ? 'text-[var(--ro-muted)] line-through decoration-[var(--ro-line-2)]' : 'text-[var(--ro-ink)]')}>{item.name}</span>
        {off && <span className="ro-mono -mt-1 block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ro-bad)]">{until !== '' ? t('menu.tile.off') + ' · ' + t('menu.tile.back', { time: until }) : t('menu.tile.off')}</span>}
        <span className="flex min-w-0 items-end gap-1.5">
          {!off && item.required === true && <ListChecks size={13} strokeWidth={1.9} aria-label={t('menu.tile.choices')} className="mb-0.5 shrink-0 text-[var(--ro-muted)]" />}
          <span className="ms-auto flex shrink-0 flex-col items-end leading-4">
            {deal && !off && <Money minor={item.base_minor ?? null} currency={currency} className="ro-mono ro-num text-[10.5px] text-[var(--ro-muted)] line-through" />}
            {item.price_minor !== null && <Money minor={item.price_minor} currency={currency} className={cn('ro-mono ro-num text-[12px]', off ? 'text-[var(--ro-muted)]' : 'text-[var(--ro-ink-2)]')} />}
          </span>
        </span>
      </span>
    </button>
  );
}
