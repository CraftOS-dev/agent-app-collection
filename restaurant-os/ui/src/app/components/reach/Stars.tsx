/** A rating out of five as stars drawn from the number (filled up to it), with the figure for screen readers. */
import { Star } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';

export function Stars({ rating, size = 13, className }: { rating: number; size?: number | undefined; className?: string | undefined }): React.JSX.Element {
  const r = Math.round(rating * 2) / 2;
  return (
    <span role="img" aria-label={t('re.stars', { n: r })} className={cn('inline-flex shrink-0 items-center gap-0.5', className)}>
      {[1, 2, 3, 4, 5].map((i) => {
        const full = r >= i;
        const half = !full && r >= i - 0.5;
        return (
          <span key={i} className="relative inline-flex" style={{ width: size, height: size }}>
            <Star size={size} strokeWidth={1.6} aria-hidden className="absolute inset-0 text-[var(--ro-line-2)]" />
            {(full || half) && (
              <span className="absolute inset-y-0 start-0 overflow-hidden" style={{ width: full ? size : size / 2 }}>
                <Star size={size} strokeWidth={1.6} aria-hidden fill="currentColor" className="text-[var(--ro-ink)]" />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export const PLATFORM_NAMES: Record<string, string> = {
  google: 'Google',
  tripadvisor: 'Tripadvisor',
  yelp: 'Yelp',
  thefork: 'TheFork',
  opentable: 'OpenTable',
  facebook: 'Facebook',
  tabelog: 'Tabelog',
  dianping: 'Dianping',
  naver: 'Naver',
  zomato: 'Zomato',
};

export function platformName(p: string, fallback?: string | undefined): string {
  return PLATFORM_NAMES[p] ?? fallback ?? t('re.rev.other');
}
