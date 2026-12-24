/**
 * Home's lead panel, FLOOR: the live floor of the outlet, the whole room at a
 * glance (every table in its state's colour, covers, minutes seated, totals,
 * the server's badge, a green bell when food is ready) and the Floor's own
 * tools in place: a tap on a table opens its facts and actions beside the
 * floor (a sheet on a narrow screen), a drag moves a party, and "Seat
 * walk-in" seats one. People who serve get the actions; the kitchen reads the
 * same floor without them. Only for outlets that serve at tables and have
 * drawn some: Home asks useFloorShown first, so a counter outlet's Home has
 * no floor panel.
 */
import { useState } from 'react';
import { ArrowRight, UserPlus } from 'lucide-react';
import { FloorView } from '../../components/floor/FloorView.tsx';
import { Button, Panel } from '../../components/ui.tsx';
import { can, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';

/** Home shows the floor where tables are served and drawn: not counter-only, and the outlet's setup step "Floor" (a table drawn) is done. */
export function useFloorShown(): boolean {
  const shell = useShell();
  if (shell.business.service_style === 'counter') return false;
  return shell.business.setup.steps.some((s) => s.key === 'floor' && s.done);
}

export function FloorWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const { id, outlet } = useOutlet();
  const who = useWho();
  const [walkIn, setWalkIn] = useState(false);
  const sell = can(who, 'service', 'edit') || can(who, 'register', 'edit');
  const page = can(who, 'service', 'view');
  return (
    <Panel
      index={index}
      label={t('service.widget')}
      flush
      aside={
        <>
          {sell && (
            <Button size="sm" variant="primary" icon={UserPlus} onClick={() => setWalkIn(true)}>
              {t('service.seat_walkin')}
            </Button>
          )}
          {page && (
            <Button size="sm" variant="ghost" iconRight={ArrowRight} onClick={() => navigate('/service')} className="[&_svg]:rtl:-scale-x-100">
              {t('service.open_floor')}
            </Button>
          )}
        </>
      }
    >
      {/* A fixed stage: the whole room fits it (fit), the rail beside it from 1000 px. */}
      <div data-home-floor="" className="h-[clamp(440px,64vh,700px)] border-t border-[var(--ro-hair)]">
        <FloorView
          key={id}
          outlet={id}
          currency={outlet.currency}
          mode="manage"
          fit
          onTable={sell ? (tap) => navigate('/register', tap.check !== undefined ? { check: tap.check } : { table: tap.table }) : undefined}
          walkIn={walkIn}
          onWalkInClose={() => setWalkIn(false)}
        />
      </div>
    </Panel>
  );
}
