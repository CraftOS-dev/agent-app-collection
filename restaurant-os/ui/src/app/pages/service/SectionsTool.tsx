/** The Sections button at the end of the floor's area strip (managers): opens the sections dialog. */
import { useState } from 'react';
import { UsersRound } from 'lucide-react';
import { SectionsDialog } from '../../components/floor/SectionsDialog.tsx';
import type { LiveFloor } from '../../components/floor/types.ts';
import { IconButton } from '../../components/ui.tsx';
import { t } from '../../lib/i18n.ts';

export function SectionsTool({ outlet, floor, touch }: { outlet: string; floor: LiveFloor; touch?: boolean | undefined }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon={UsersRound} label={t('service.sections_title')} size={touch === true ? 48 : 32} onClick={() => setOpen(true)} />
      <SectionsDialog open={open} onClose={() => setOpen(false)} outlet={outlet} floor={floor} touch={touch} />
    </>
  );
}
