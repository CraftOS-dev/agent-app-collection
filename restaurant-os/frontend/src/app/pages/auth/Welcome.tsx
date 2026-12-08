/**
 * The frame of the screens before the app (setup, the first screen, sign in,
 * pairing): the app's name next to its icon, and one calm card.
 */
import type { ReactNode } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';

export function Welcome({ children, wide, aside }: { children: ReactNode; wide?: boolean | undefined; aside?: ReactNode }): React.JSX.Element {
  return (
    <div className="ro-scroll flex min-h-[100dvh] flex-col overflow-y-auto bg-[var(--ro-page)] text-[var(--ro-ink)]">
      <header className="flex h-14 shrink-0 items-center gap-2 px-5">
        <UtensilsCrossed size={18} strokeWidth={1.9} aria-hidden />
        <span className="text-[15px] font-semibold tracking-[-0.01em]">{t('app.name')}</span>
        <span className="flex-1" />
        {aside}
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-[3vh] sm:pt-[7vh]">
        <div className={cn('ro-panel ro-in w-full p-5 sm:p-7', wide === true ? 'max-w-[720px]' : 'max-w-[440px]')}>{children}</div>
      </main>
    </div>
  );
}

/** The heading of a Welcome card (15px semibold; nothing under it). */
export function WelcomeTitle({ children }: { children: ReactNode }): React.JSX.Element {
  return <h1 className="ro-wrap text-[15px] font-semibold leading-6">{children}</h1>;
}
