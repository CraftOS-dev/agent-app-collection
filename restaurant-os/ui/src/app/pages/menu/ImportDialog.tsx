/**
 * Import: two ways in.
 *   Read a menu   a photo, a PDF or a spreadsheet of any layout: your AI agent
 *                 reads it into draft items (one ask per file); the review page
 *                 follows it.
 *   CSV file      this app's columns: checked first (each row says add,
 *                 update, unchanged or skip, with its problems), then imported.
 */
import { useState } from 'react';
import { FileSpreadsheet, FileUp, Sparkle, Upload } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, ChoiceTiles, Dialog, Field, FileDrop, Input, Money, Notice, Tag } from '../../components/ui.tsx';
import { download, errMessage, op, opForm } from '../../lib/api.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { MENU_READS } from './types.ts';
import type { CsvCheck, MenuState } from './types.ts';

type Way = 'agent' | 'csv';

const ACTION_TONE = { add: 'good', update: 'rh', unchanged: 'faint', skip: 'bad' } as const;

export function ImportDialog({ state, onClose }: { state: MenuState; onClose: () => void }): React.JSX.Element {
  const [way, setWay] = useState<Way | ''>('');
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const [csv, setCsv] = useState('');
  const [check, setCheck] = useState<CsvCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const outlet = state.outlet.id;

  const send = async (): Promise<void> => {
    if (file === null) return;
    setBusy(true);
    setError(null);
    try {
      const r = await opForm<{ id: string }>('menu-imports.add', { outlet, note: note.trim() }, { file }, { quiet: true });
      changed('menu_imports');
      onClose();
      navigate('/menu/imports/' + r.id);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const readCsv = async (f: File): Promise<void> => {
    setBusy(true);
    setError(null);
    setCheck(null);
    try {
      const text = await f.text();
      setCsv(text);
      setFile(f);
      setCheck(await op<CsvCheck>('menu.import-check', { csv: text, outlet }, { quiet: true }));
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const apply = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<CsvCheck>('menu.import-csv', { csv, outlet }, { quiet: true });
      changed(...MENU_READS);
      toast.success(t('menu.csv.done', { add: r.counts.add, update: r.counts.update }));
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const doing = check !== null ? check.counts.add + check.counts.update : 0;

  return (
    <Dialog
      open
      onClose={onClose}
      title={way === 'csv' ? t('menu.csv.title') : way === 'agent' ? t('menu.import.read_title') : t('menu.import')}
      width={way === 'csv' && check !== null ? 760 : 560}
      footer={
        <>
          {way !== '' && (
            <Button
              variant="ghost"
              onClick={() => {
                setWay('');
                setFile(null);
                setCheck(null);
                setError(null);
              }}
              className="me-auto"
            >
              {t('ui.back')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          {way === 'agent' && (
            <Button variant="primary" icon={Sparkle} busy={busy} disabled={file === null} onClick={() => void send()}>
              {t('menu.import.send')}
            </Button>
          )}
          {way === 'csv' && (
            <Button variant="primary" icon={Upload} busy={busy} disabled={check === null || doing === 0} onClick={() => void apply()}>
              {tn('menu.csv.import_n', doing)}
            </Button>
          )}
        </>
      }
    >
      {way === '' ? (
        <ChoiceTiles<Way>
          value=""
          onChange={setWay}
          columns={2}
          label={t('menu.import')}
          options={[
            { value: 'agent', label: t('menu.import.read'), icon: Sparkle },
            { value: 'csv', label: t('menu.csv.title'), icon: FileSpreadsheet },
          ]}
        />
      ) : way === 'agent' ? (
        <div className="flex flex-col gap-4">
          <FileDrop onFiles={(fs) => setFile(fs[0] ?? null)} accept="image/*,.pdf,.csv,.xlsx,.xls,.ods" label={file === null ? t('menu.import.choose') : t('menu.import.choose_other')}>
            <FileUp size={20} aria-hidden className="text-[var(--ro-muted)]" />
            {file !== null && <span className="ro-wrap text-[13px] font-medium">{file.name}</span>}
          </FileDrop>
          <Field label={t('menu.import.note')} optional>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('menu.import.note_example')} aria-label={t('menu.import.note')} maxLength={1000} />
          </Field>
          {error !== null && <Notice tone="bad">{error}</Notice>}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {check === null && (
            <>
              <FileDrop onFiles={(fs) => fs[0] !== undefined && void readCsv(fs[0])} accept=".csv,text/csv" label={t('menu.csv.choose')}>
                <FileSpreadsheet size={20} aria-hidden className="text-[var(--ro-muted)]" />
              </FileDrop>
              <button type="button" className="ro-link ro-focus self-start text-[12px] text-[var(--ro-ink-2)]" onClick={() => void download('menu.export', { outlet }, 'save', 'menu.csv')}>
                {t('menu.csv.template')}
              </button>
            </>
          )}
          {check !== null && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {file !== null && <span className="ro-wrap me-2 text-[13px] font-medium">{file.name}</span>}
                {(['add', 'update', 'unchanged', 'skip'] as const).map((k) => (check.counts[k] > 0 ? <Tag key={k} tone={ACTION_TONE[k]}>{t('menu.csv.count.' + k, { n: check.counts[k] })}</Tag> : null))}
                {check.categories_new.length > 0 && <Tag>{tn('menu.csv.new_categories', check.categories_new.length)}</Tag>}
              </div>
              {check.unknown_columns.length > 0 && <Notice tone="warn">{t('menu.csv.unknown', { cols: check.unknown_columns.join(', ') })}</Notice>}
              <div className="ro-scroll max-h-[50vh] overflow-auto rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)]">
                <table className="w-full border-collapse text-[12px]">
                  <thead className="sticky top-0 bg-[var(--ro-panel)]">
                    <tr className="text-start">
                      <th className="ro-label px-2 py-1.5 text-start">{t('menu.csv.line')}</th>
                      <th className="ro-label px-2 py-1.5 text-start">{t('menu.csv.action')}</th>
                      <th className="ro-label px-2 py-1.5 text-start">{t('menu.field.name')}</th>
                      <th className="ro-label hidden px-2 py-1.5 text-start sm:table-cell">{t('menu.category')}</th>
                      <th className="ro-label hidden px-2 py-1.5 text-end sm:table-cell">{t('menu.field.price')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {check.rows.map((r) => (
                      <tr key={r.line} className={cn('border-t border-[var(--ro-hair)] align-top', r.action === 'unchanged' && 'text-[var(--ro-muted)]')}>
                        <td className="ro-mono ro-num px-2 py-1.5 text-[var(--ro-muted)]">{r.line}</td>
                        <td className="px-2 py-1.5">
                          <Tag tone={ACTION_TONE[r.action]}>{t('menu.csv.action.' + r.action)}</Tag>
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="ro-wrap block">{r.name}</span>
                          <span className="ro-wrap flex flex-wrap items-center gap-x-2 text-[var(--ro-muted)] sm:hidden">
                            {r.category}
                            {r.price_minor !== null && <Money minor={r.price_minor} currency={state.currency} className="ro-mono ro-num" />}
                          </span>
                          {r.problems.map((p, i) => (
                            <span key={i} className="ro-wrap block text-[var(--ro-bad)]">
                              {p}
                            </span>
                          ))}
                          {r.action === 'update' && r.changes !== undefined && <span className="ro-wrap block text-[var(--ro-muted)]">{r.changes.join(', ')}</span>}
                        </td>
                        <td className="ro-wrap hidden px-2 py-1.5 sm:table-cell">
                          {r.category}
                          {r.category_new && <Tag className="ms-1.5">{t('menu.csv.new')}</Tag>}
                        </td>
                        <td className="hidden px-2 py-1.5 text-end sm:table-cell">
                          <Money minor={r.price_minor} currency={state.currency} className="ro-mono ro-num" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {error !== null && <Notice tone="bad">{error}</Notice>}
        </div>
      )}
    </Dialog>
  );
}
