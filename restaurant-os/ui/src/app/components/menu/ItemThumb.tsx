/**
 * A menu item's photo in small, for a row of the Menu list: the photo when
 * there is one, else its category's icon on a quiet square (the same
 * placeholder the Menu tiles show), so a list reads as dishes, not lines.
 */
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { useItemPhoto } from './photo.ts';

export function ItemThumb({ item, photo, icon: Icon, size = 36, dim, className }: { item: string; photo: string | null | undefined; icon: LucideIcon; size?: number | undefined; dim?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const url = useItemPhoto(item, photo);
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--ro-radius-sm)] border border-[var(--ro-hair)] bg-[var(--ro-sunk)] text-[var(--ro-faint)]', dim === true && 'opacity-50', className)} style={{ width: size, height: size }}>
      {url !== undefined ? <img src={url} alt="" className="size-full object-cover" draggable={false} /> : <Icon size={Math.round(size * 0.46)} strokeWidth={1.6} />}
    </span>
  );
}
