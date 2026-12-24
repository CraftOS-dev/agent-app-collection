/**
 * The order board (BUILD_SPEC 2.2): what guests read from across the room.
 * Two columns, Preparing and Ready, of large mono numbers (newest ready
 * first); no controls. Ready numbers leave after the outlet's dwell minutes
 * or when collected; the board asks again every 20 seconds so they go even
 * when nothing else changes.
 */
import { useEffect } from 'react';
import { ChefHat, CircleCheckBig } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { LoadError, Loading } from '../ui.tsx';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import type { BoardOrders } from './types.ts';

/** The number size that fits `n` numbers in a column: big for few, smaller for many. */
function sizeFor(n: number, ready: boolean): string {
  if (n <= 4) return ready ? 'clamp(64px, 12vmin, 192px)' : 'clamp(52px, 9.5vmin, 152px)';
  if (n <= 9) return ready ? 'clamp(52px, 9.5vmin, 152px)' : 'clamp(44px, 8vmin, 128px)';
  if (n <= 16) return ready ? 'clamp(40px, 7vmin, 112px)' : 'clamp(36px, 6vmin, 96px)';
  return 'clamp(30px, 5vmin, 80px)';
}

function Column({ ready, numbers }: { ready: boolean; numbers: number[] }): React.JSX.Element {
  const Icon = ready ? CircleCheckBig : ChefHat;
  const size = sizeFor(numbers.length, ready);
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" style={ready ? { background: 'color-mix(in srgb, var(--ro-good) 13%, var(--ro-page))' } : undefined} aria-label={ready ? t('kitchen.board.ready') : t('kitchen.board.preparing')}>
      <header className={cn('flex shrink-0 items-center gap-3 border-b border-[var(--ro-line)] px-[4vmin] py-[2.2vmin]', ready ? 'text-[var(--ro-good)]' : 'text-[var(--ro-ink-2)]')}>
        <Icon strokeWidth={2.2} aria-hidden style={{ width: 'clamp(28px, 5vmin, 72px)', height: 'clamp(28px, 5vmin, 72px)' }} />
        <h2 className="font-semibold uppercase leading-none tracking-[0.04em]" style={{ fontSize: 'clamp(26px, 5vmin, 76px)' }}>
          {ready ? t('kitchen.board.ready') : t('kitchen.board.preparing')}
        </h2>
      </header>
      <ul className="grid min-h-0 flex-1 content-start gap-x-[3vmin] gap-y-[1.5vmin] overflow-hidden px-[4vmin] py-[3vmin]" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(calc(${size} * 2.6), 1fr))` }}>
        {numbers.map((n) => (
          <li key={n} className={cn('ro-mono ro-num leading-[1.15]', ready ? 'font-bold text-[var(--ro-ink)]' : 'font-medium text-[var(--ro-ink-2)]')} style={{ fontSize: size }}>
            {n}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function OrderBoard({ outlet }: { outlet: string }): React.JSX.Element {
  const live = useOp<BoardOrders>('board.orders', { outlet }, ['kitchen_orders', 'kitchen_tickets', 'kitchen_settings', 'checks'], { keep: true, minGap: 1000, name: 'board.orders' });
  const reload = live.reload;
  useEffect(() => {
    const id = window.setInterval(reload, 20000);
    return () => window.clearInterval(id);
  }, [reload]);
  const data = live.data;
  if (data === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading className="h-full" />;
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--ro-page)] md:flex-row">
      <Column ready={false} numbers={data.preparing.map((x) => x.number)} />
      <div className="h-px shrink-0 bg-[var(--ro-line-2)] md:h-auto md:w-px" aria-hidden />
      <Column ready numbers={data.ready.map((x) => x.number)} />
    </div>
  );
}
