/**
 * Export the pipeline (pipeline.export) as Excel or CSV, to use as a CRM:
 * every outreach (Home, the all-people list), one outreach (its header menu),
 * or one stage tab of it (the People tab). The button is busy while the file
 * is made, then the browser downloads it and a toast names it; errors show
 * in the server's plain words.
 */
import { useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { op, toOpError } from '../lib/api.ts';
import { num } from '../lib/format.ts';
import { Menu, MenuItem, toast } from './ui.tsx';

export type ExportFormat = 'xlsx' | 'csv';

export interface PipelineExport {
  path: string;
  filename: string;
  rows: number;
  format: ExportFormat;
  /** Where the file downloads from (the export's download route). */
  url: string;
}

/** Make the file, download it, and say so. */
export async function exportPipeline(format: ExportFormat, scope: { outreach?: string | undefined; stage?: string | undefined }): Promise<void> {
  try {
    const params: Record<string, string> = { format };
    if (scope.outreach !== undefined) params['outreach'] = scope.outreach;
    if (scope.stage !== undefined) params['stage'] = scope.stage;
    const r = await op<PipelineExport>('pipeline.export', params, { quiet: true });
    const a = document.createElement('a');
    a.href = r.url;
    a.download = r.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success(`Exported ${num(r.rows)} ${r.rows === 1 ? 'lead' : 'leads'}, ${r.filename}`);
  } catch (e) {
    toast.error(toOpError(e).message);
  }
}

/** The Export menu button: Excel (.xlsx) and CSV. */
export function ExportMenu({ outreach, stage, label = 'Export', iconOnPhone = false }: { outreach?: string | undefined; stage?: string | undefined; label?: string | undefined; iconOnPhone?: boolean | undefined }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const run = (format: ExportFormat): void => {
    setBusy(true);
    void exportPipeline(format, { outreach, stage }).finally(() => setBusy(false));
  };
  const items = (close: () => void): React.JSX.Element => (
    <>
      <MenuItem icon={FileSpreadsheet} onClick={() => (close(), run('xlsx'))}>
        Excel (.xlsx)
      </MenuItem>
      <MenuItem icon={FileText} onClick={() => (close(), run('csv'))}>
        CSV
      </MenuItem>
    </>
  );
  const button = (
    <Menu label={label} trigger="button" buttonIcon={Download} busy={busy} width={200}>
      {items}
    </Menu>
  );
  if (!iconOnPhone) return button;
  // A crowded header on a phone: the icon alone, the same menu.
  return (
    <>
      <span className="max-sm:hidden">{button}</span>
      <span className="sm:hidden">
        <Menu label={label} icon={Download} width={200}>
          {items}
        </Menu>
      </span>
    </>
  );
}
