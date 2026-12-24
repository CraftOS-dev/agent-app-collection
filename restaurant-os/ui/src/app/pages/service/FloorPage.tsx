/**
 * The Floor (/service): the live floor of the outlet filling the page, the
 * selected table's facts and actions in a slim rail, and one primary action,
 * "Seat walk-in". A table's "Open check" goes to the register
 * (#/register?check=, or ?table= to start one).
 */
import { useState } from 'react';
import { PenLine, UserPlus } from 'lucide-react';
import { FloorView } from '../../components/floor/FloorView.tsx';
import { Button, PageHeader } from '../../components/ui.tsx';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';
import { SectionsTool } from './SectionsTool.tsx';

export function FloorPage({ query }: PageProps): React.JSX.Element {
  const { id, outlet } = useOutlet();
  const who = useWho();
  const [walkIn, setWalkIn] = useState(false);
  const full = can(who, 'service', 'full');
  const sell = can(who, 'service', 'edit') || can(who, 'register', 'edit');
  return (
    <div className="flex h-full min-h-0 flex-col max-md:pb-14">
      <PageHeader title={t('service.title')}>
        {full && (
          <Button icon={PenLine} onClick={() => navigate('/service/edit')}>
            {t('service.edit')}
          </Button>
        )}
        {sell && (
          <Button variant="primary" icon={UserPlus} onClick={() => setWalkIn(true)}>
            {t('service.seat_walkin')}
          </Button>
        )}
      </PageHeader>
      <FloorView
        key={id}
        className="min-h-0 flex-1 border-t border-[var(--ro-line)]"
        outlet={id}
        currency={outlet.currency}
        mode="manage"
        onTable={(tap) => navigate('/register', tap.check !== undefined ? { check: tap.check } : { table: tap.table })}
        walkIn={walkIn}
        onWalkInClose={() => setWalkIn(false)}
        focus={query.get('table')}
        tools={full ? (floor) => <SectionsTool outlet={id} floor={floor} /> : undefined}
      />
    </div>
  );
}
