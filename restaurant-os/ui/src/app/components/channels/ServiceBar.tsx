/**
 * Channels in service: the channel strip (pause, delay) and Incoming (new
 * orders ring and open the sheet to accept or reject) for the top bars of
 * the register and a kitchen station. Nothing at all when the outlet has no
 * active channel, so a restaurant without online or delivery orders never
 * sees them.
 *
 *   <ServiceChannels outlet={id} currency="MYR" fill />
 *     fill: the pills take the bar's free space (one line that scrolls
 *     sideways) and, without channels, the bar keeps a spacer there.
 *     Without fill the pills sit at their own width (at most a third of the
 *     bar) and nothing renders without channels.
 */
import { cn } from '../../../kit/index.ts';
import { StripPills, useStrip } from './ChannelStrip.tsx';
import { IncomingOrders } from './IncomingOrders.tsx';

export function ServiceChannels({ outlet, currency, fill = false, buttonClassName }: { outlet: string; currency: string; fill?: boolean | undefined; buttonClassName?: string | undefined }): React.JSX.Element | null {
  const strip = useStrip(outlet);
  const list = strip?.channels ?? [];
  if (list.length === 0) return fill ? <span className="flex-1" /> : null;
  return (
    <>
      <div className={cn('flex min-w-0 items-center', fill ? 'flex-1' : 'max-w-[34%] shrink')}>
        <StripPills list={list} compact className="min-w-0 max-w-full" />
      </div>
      <IncomingOrders outlet={outlet} currency={currency} className={buttonClassName} />
    </>
  );
}
