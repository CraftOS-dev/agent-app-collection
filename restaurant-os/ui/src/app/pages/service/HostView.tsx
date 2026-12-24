/**
 * The host stand (device kind `host`, until bookings ships its own): the
 * live floor in manage mode at touch size, filling the screen under the
 * device's bar. Seat a walk-in (the one primary action, at the end of the
 * area strip), mark tables dirty or clean, block them, move a party, and
 * see who owns which table (the sections switch colours every badge by its
 * section's server).
 */
import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { FloorView } from '../../components/floor/FloorView.tsx';
import { Button } from '../../components/ui.tsx';
import { can, useWho } from '../../lib/auth.tsx';
import type { DeviceViewProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { SectionsTool } from './SectionsTool.tsx';

export function HostView({ outlet }: DeviceViewProps): React.JSX.Element {
  const who = useWho();
  const [walkIn, setWalkIn] = useState(false);
  const sell = can(who, 'service', 'edit') || can(who, 'register', 'edit');
  const full = can(who, 'service', 'full');
  return (
    <FloorView
      className="h-full"
      outlet={outlet.id}
      currency={outlet.currency}
      mode="manage"
      touch
      walkIn={walkIn}
      onWalkInClose={() => setWalkIn(false)}
      tools={(floor) => (
        <>
          {full && <SectionsTool outlet={outlet.id} floor={floor} touch />}
          {sell && (
            <Button size="lg" variant="primary" icon={UserPlus} className="my-1.5 h-12 shrink-0 px-4 text-[15px]" onClick={() => setWalkIn(true)}>
              {t('service.seat_walkin')}
            </Button>
          )}
        </>
      )}
    />
  );
}
