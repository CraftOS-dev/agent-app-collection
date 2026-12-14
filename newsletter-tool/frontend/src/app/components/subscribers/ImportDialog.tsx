/**
 * Import a CSV in three steps: the file (drop, choose or paste), the columns
 * (which field each one fills, tags for everyone, the consent box), then the
 * counts the import will make, in words. The whole file stays in memory;
 * the server reads every row.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CircleAlert, ClipboardPaste, FileSpreadsheet, Upload } from 'lucide-react';
import { cn, toast } from '../../../kit/index.ts';
import { api, errMessage } from '../../lib/api.ts';
import { bytes, count, num } from '../../lib/format.ts';
import type { ImportPreview } from '../../lib/types.ts';
import { Button, Checkbox, Dialog, Notice, Select, Spinner, Textarea, Toggle } from '../ui.tsx';
import { TagField } from './shared.tsx';

/** The first rows of a CSV (quoted cells with commas and line breaks; , ; or tab). */
function firstRows(text: string, want: number): string[][] {
  const s = text.replace(/^﻿/, '');
  const firstLine = s.split(/\r?\n/, 1)[0] ?? '';
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let q = false;
  for (const ch of firstLine) {
    if (ch === '"') q = !q;
    else if (!q && counts[ch] !== undefined) counts[ch] = (counts[ch] ?? 0) + 1;
  }
  const c = (k: string): number => counts[k] ?? 0;
  const sep = c('\t') > c(',') && c('\t') >= c(';') ? '\t' : c(';') > c(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length && rows.length < want; i++) {
    const ch = s.charAt(i);
    if (quoted) {
      if (ch === '"') {
        if (s.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s.charAt(i + 1) === '\n') i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (rows.length < want && (cell !== '' || row.length > 0)) {
    row.push(cell);
    if (row.some((x) => x.trim() !== '')) rows.push(row);
  }
  return rows;
}

const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

function fieldKey(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

const SINGLE = ['email', 'first_name', 'last_name', 'name', 'tags', 'joined', 'status'];

type Step = 'file' | 'columns' | 'check' | 'done';

interface Result {
  added: number;
  updated: number;
  kept_out: number;
  invalid: number;
  duplicates: number;
  already_left: number;
}

export function ImportDialog({ open, onClose, tags }: { open: boolean; onClose: () => void; tags: { name: string; count: number }[] }): React.JSX.Element | null {
  const [step, setStep] = useState<Step>('file');
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [paste, setPaste] = useState(false);
  const [pasted, setPasted] = useState('');
  const [drag, setDrag] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [header, setHeader] = useState<string[]>([]);
  const [samples, setSamples] = useState<string[][]>([]);
  const [hasHeader, setHasHeader] = useState(true);
  const [mapping, setMapping] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('file');
    setCsv('');
    setFileName('');
    setPaste(false);
    setPasted('');
    setError('');
    setPreview(null);
    setResult(null);
    setAllTags([]);
    setUpdateExisting(true);
    setConsent(false);
  }, [open]);

  /** Read the columns of a file: header, a few sample values each, and the guessed fields. */
  const load = (text: string, name: string, headerRow?: boolean): void => {
    if (text.trim() === '') {
      setError('The file is empty.');
      return;
    }
    const rows = firstRows(text, 6);
    if (rows.length === 0) {
      setError('The file has no rows.');
      return;
    }
    const first = rows[0] ?? [];
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const looksHeader = !first.some((c) => isEmail(c));
    const hh = headerRow ?? looksHeader;
    const head = hh ? first.map((c) => c.trim()) : first.map((_c, i) => `Column ${i + 1}`);
    while (head.length < width) head.push(`Column ${head.length + 1}`);
    const body = hh ? rows.slice(1) : rows;
    setCsv(text);
    setFileName(name);
    setHeader(head);
    setSamples(head.map((_h, i) => body.map((r) => (r[i] ?? '').trim()).filter((v) => v !== '').slice(0, 3)));
    setHasHeader(hh);
    setError('');
    const fallback = head.map((h) => (h.trim() === '' || /^Column \d+$/.test(h) ? 'skip' : `field:${fieldKey(h)}`));
    // No column holds an email address: let the person choose, without asking the server to guess.
    if (!head.some((h) => /^(e-?mail( address)?|mail|address)$/i.test(h.trim())) && !body.some((r) => r.some((c) => isEmail(c)))) {
      setMapping(fallback);
      setStep('columns');
      return;
    }
    setReading(true);
    api
      .importPreview({ csv: text, has_header: hh })
      .then((p) => {
        setMapping(p.mapping.length === head.length ? p.mapping : head.map((_h, i) => p.mapping[i] ?? 'skip'));
        setStep('columns');
      })
      .catch(() => {
        // No email column guessed: let the person choose.
        setMapping(fallback);
        setStep('columns');
      })
      .finally(() => setReading(false));
  };

  const readFile = (f: File): void => {
    setReading(true);
    f.text()
      .then((t) => load(t, f.name))
      .catch((e: unknown) => {
        setReading(false);
        setError(`Could not read ${f.name}: ${errMessage(e)}`);
      });
  };

  const setField = (i: number, to: string): void => {
    setMapping((m) => m.map((x, j) => (j === i ? to : SINGLE.includes(to) && x === to ? 'skip' : x)));
  };

  const emailMapped = mapping.includes('email');

  const check = (): void => {
    setBusy(true);
    setError('');
    api
      .importPreview({ csv, mapping, has_header: hasHeader })
      .then((p) => {
        setPreview(p);
        setStep('check');
      })
      .catch((e: unknown) => setError(errMessage(e)))
      .finally(() => setBusy(false));
  };

  const run = (): void => {
    setBusy(true);
    api
      .importRun({ csv, mapping, has_header: hasHeader, tags: allTags, consent: true, update_existing: updateExisting, file_name: fileName || 'pasted list' })
      .then((r) => {
        setResult(r);
        setStep('done');
        toast.success(`Imported ${count(r.added + r.updated, 'person', 'people')}`);
      })
      .catch(() => undefined)
      .finally(() => setBusy(false));
  };

  const willImport = preview === null ? 0 : preview.counts.new + preview.counts.left + (updateExisting ? preview.counts.update : 0);
  const stepNo = step === 'file' ? 1 : step === 'columns' ? 2 : 3;

  let footer: React.JSX.Element;
  if (step === 'file') {
    footer = (
      <>
        <Button onClick={onClose}>Cancel</Button>
        {paste && (
          <Button variant="primary" disabled={pasted.trim() === ''} busy={reading} onClick={() => load(pasted, 'pasted list')}>
            Next
          </Button>
        )}
      </>
    );
  } else if (step === 'columns') {
    footer = (
      <>
        <Button icon={ArrowLeft} onClick={() => setStep('file')} className="mr-auto">
          Back
        </Button>
        {!emailMapped && <span className="text-[12.5px] text-[var(--nl-amber)] max-sm:hidden">Choose the email column</span>}
        {emailMapped && !consent && <span className="text-[12.5px] text-[var(--nl-muted)] max-sm:hidden">Tick the consent box</span>}
        <Button variant="primary" disabled={!emailMapped || !consent} busy={busy} onClick={check}>
          Next
        </Button>
      </>
    );
  } else if (step === 'check') {
    footer = (
      <>
        <Button icon={ArrowLeft} onClick={() => setStep('columns')} className="mr-auto">
          Back
        </Button>
        <Button variant="primary" icon={Upload} disabled={willImport === 0} busy={busy} onClick={run}>
          {willImport === 0 ? 'Nobody to import' : `Import ${count(willImport, 'person', 'people')}`}
        </Button>
      </>
    );
  } else {
    footer = (
      <Button variant="primary" onClick={onClose}>
        Done
      </Button>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} title="Import subscribers" width={step === 'columns' ? 720 : 560} footer={footer}>
      {step !== 'done' && (
        <ol className="mb-4 flex items-center gap-2 text-[12px] font-medium">
          {['File', 'Columns', 'Check'].map((label, i) => (
            <li key={label} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden className={cn('h-px w-6 transition-colors', stepNo > i ? 'bg-[var(--nl-ink-2)]' : 'bg-[var(--nl-line)]')} />}
              <span className={cn('flex size-5 items-center justify-center rounded-full text-[11px] transition-colors', stepNo > i + 1 ? 'bg-[var(--nl-green-soft)] text-[var(--nl-green)]' : stepNo === i + 1 ? 'bg-[var(--nl-ink)] text-[var(--nl-page)]' : 'bg-[var(--nl-sunken)] text-[var(--nl-muted)]')}>
                {stepNo > i + 1 ? <Check size={11} strokeWidth={3} aria-hidden /> : i + 1}
              </span>
              <span className={stepNo === i + 1 ? 'text-[var(--nl-ink)]' : 'text-[var(--nl-muted)]'}>{label}</span>
            </li>
          ))}
        </ol>
      )}

      {step === 'file' && (
        <div className="flex flex-col gap-3">
          {!paste ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files[0];
                if (f !== undefined) readFile(f);
              }}
              className={cn(
                'flex flex-col items-center justify-center gap-3 rounded-[var(--nl-radius)] border border-dashed px-6 py-10 text-center transition-all duration-150',
                drag ? 'scale-[1.01] border-[var(--nl-accent)] bg-[var(--nl-accent-soft)]' : 'border-[var(--nl-line)] bg-[var(--nl-panel)]',
              )}
            >
              <span className={cn('flex size-11 items-center justify-center rounded-full transition-colors', drag ? 'bg-[var(--nl-accent)] text-[var(--nl-accent-ink)]' : 'bg-[var(--nl-sunken)] text-[var(--nl-muted)]')}>
                {reading ? <Spinner size={18} /> : <FileSpreadsheet size={19} strokeWidth={1.8} aria-hidden />}
              </span>
              <span className="text-[14px] font-semibold">{reading ? 'Reading the file' : drag ? 'Drop it' : 'Drop a CSV file here'}</span>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button icon={Upload} onClick={() => fileInput.current?.click()} disabled={reading}>
                  Choose file
                </Button>
                <Button variant="ghost" icon={ClipboardPaste} onClick={() => setPaste(true)} disabled={reading}>
                  Paste instead
                </Button>
              </div>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f !== undefined) readFile(f);
                }}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Textarea autoFocus minRows={8} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={'email,first_name,last_name\nada@example.com,Ada,Lovelace'} className="font-mono text-[12px]" />
              <button type="button" onClick={() => setPaste(false)} className="w-fit text-[12.5px] font-medium text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)] hover:underline">
                Choose a file instead
              </button>
            </div>
          )}
          {error !== '' && (
            <Notice tone="red" icon={CircleAlert}>
              {error}
            </Notice>
          )}
        </div>
      )}

      {step === 'columns' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--nl-muted)]">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--nl-ink)]">
              <FileSpreadsheet size={14} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
              <span className="truncate">{fileName}</span>
            </span>
            <span>{bytes(new Blob([csv]).size)}</span>
            <label className="ml-auto flex cursor-pointer items-center gap-2 text-[12.5px] text-[var(--nl-ink-2)]">
              <Toggle checked={hasHeader} label="First row has column names" onChange={(v) => load(csv, fileName, v)} />
              First row has column names
            </label>
          </div>
          <div className="nl-scroll max-h-[340px] overflow-auto rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)]">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 z-[1] bg-[var(--nl-panel)] text-left text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Column</th>
                  <th className="px-3 py-2 font-semibold max-sm:hidden">In the file</th>
                  <th className="w-[236px] px-3 py-2 font-semibold">Goes to</th>
                </tr>
              </thead>
              <tbody>
                {header.map((h, i) => {
                  const m = mapping[i] ?? 'skip';
                  const custom = `field:${fieldKey(h) || `column_${i + 1}`}`;
                  return (
                    <tr key={i} className={cn('border-t border-[var(--nl-hair)] align-top', m === 'skip' && 'text-[var(--nl-muted)]')}>
                      <td className="px-3 py-2 font-medium">{h || `Column ${i + 1}`}</td>
                      <td className="max-w-[260px] px-3 py-2 max-sm:hidden">
                        {(samples[i] ?? []).length === 0 ? (
                          <span className="text-[var(--nl-faint)]">Empty</span>
                        ) : (
                          (samples[i] ?? []).map((v, k) => (
                            <span key={k} className="block truncate text-[12.5px] text-[var(--nl-ink-2)]">
                              {v}
                            </span>
                          ))
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        <Select aria-label={`Field for ${h}`} value={m} onChange={(e) => setField(i, e.target.value)}>
                          <option value="email">Email</option>
                          <option value="first_name">First name</option>
                          <option value="last_name">Last name</option>
                          <option value="name">Full name</option>
                          <option value="tags">Tags</option>
                          <option value="joined">Joined date</option>
                          <option value="status">Status</option>
                          <option value={custom}>Custom field “{h || `Column ${i + 1}`}”</option>
                          {m.startsWith('field:') && m !== custom && <option value={m}>Custom field “{m.slice(6)}”</option>}
                          <option value="skip">Skip</option>
                        </Select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 max-sm:grid-cols-1">
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Tags for everyone in the file</span>
              <TagField value={allTags} onChange={setAllTags} suggestions={tags} label="Tags for everyone in the file" placeholder="Optional" />
            </div>
            <label className="flex cursor-pointer items-center gap-2 self-end pb-1.5 text-[13px]">
              <Toggle checked={updateExisting} label="Update people already on the list" onChange={setUpdateExisting} />
              Update people already on the list
            </label>
          </div>
          <label className={cn('flex cursor-pointer items-center gap-2.5 rounded-[var(--nl-radius-sm)] px-3 py-2.5 text-[13px] font-medium transition-colors', consent ? 'bg-[var(--nl-green-soft)]' : 'bg-[var(--nl-sunken)]')}>
            <Checkbox checked={consent} onChange={setConsent} label="Everyone on this list agreed to get my emails" />
            <span>Everyone on this list agreed to get my emails</span>
          </label>
          {error !== '' && (
            <Notice tone="red" icon={CircleAlert}>
              {error}
            </Notice>
          )}
        </div>
      )}

      {step === 'check' && preview !== null && (
        <div className="flex flex-col gap-3">
          <div className="text-[13px] text-[var(--nl-muted)]">
            {fileName} · {count(preview.rows, 'row')}
          </div>
          <ul className="flex flex-col divide-y divide-[var(--nl-hair)] rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)]">
            <Outcome tone="green" label="New" value={count(preview.counts.new, 'person', 'people')} />
            {preview.counts.update > 0 && <Outcome tone="blue" label={updateExisting ? 'Updated' : 'Already on the list, left as they are'} value={count(preview.counts.update, 'person', 'people')} />}
            {preview.counts.left > 0 && <Outcome tone="neutral" label="Added as unsubscribed (the file says they left)" value={count(preview.counts.left, 'person', 'people')} />}
            {preview.counts.kept_out > 0 && <Outcome tone="amber" label="Kept off the list (they left earlier)" value={count(preview.counts.kept_out, 'person', 'people')} />}
            {preview.counts.invalid > 0 && (
              <Outcome tone="red" label="Not an email address" value={count(preview.counts.invalid, 'row')}>
                <ul className="mt-1.5 flex flex-col gap-0.5 text-[12px] text-[var(--nl-muted)]">
                  {preview.problems.map((p) => (
                    <li key={p.line} className="truncate">
                      Line {num(p.line)}: <span className="font-mono">{p.value === '' ? '(empty)' : p.value}</span>
                    </li>
                  ))}
                  {preview.counts.invalid > preview.problems.length && <li>and {count(preview.counts.invalid - preview.problems.length, 'more row')}</li>}
                </ul>
              </Outcome>
            )}
            {preview.counts.duplicate > 0 && <Outcome tone="neutral" label="Duplicates in the file" value={count(preview.counts.duplicate, 'row')} />}
          </ul>
          {allTags.length > 0 && <div className="text-[12.5px] text-[var(--nl-muted)]">Everyone imported gets {allTags.map((t) => `“${t}”`).join(', ')}.</div>}
        </div>
      )}

      {step === 'done' && result !== null && (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <span className="nl-in flex size-11 items-center justify-center rounded-full bg-[var(--nl-green-soft)] text-[var(--nl-green)]">
            <Check size={20} strokeWidth={2.5} aria-hidden />
          </span>
          <div className="text-[15px] font-semibold">{result.added + result.updated === 0 ? 'Nobody was added' : `Imported ${count(result.added + result.updated, 'person', 'people')}`}</div>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] text-[var(--nl-ink-2)]">
            <span>New: {count(result.added, 'person', 'people')}</span>
            {result.updated > 0 && <span>Updated: {count(result.updated, 'person', 'people')}</span>}
            {result.kept_out > 0 && <span>Kept off: {count(result.kept_out, 'person', 'people')}</span>}
            {result.invalid > 0 && <span>Skipped: {count(result.invalid, 'bad address', 'bad addresses')}</span>}
            {result.duplicates > 0 && <span>Duplicates: {count(result.duplicates, 'row')}</span>}
          </div>
        </div>
      )}
    </Dialog>
  );
}

function Outcome({ tone, label, value, children }: { tone: 'green' | 'blue' | 'amber' | 'red' | 'neutral'; label: string; value: string; children?: React.ReactNode }): React.JSX.Element {
  const dot = { green: 'var(--nl-green)', blue: 'var(--nl-blue)', amber: 'var(--nl-amber)', red: 'var(--nl-red)', neutral: 'var(--nl-faint)' }[tone];
  return (
    <li className="nl-in px-3 py-2.5">
      <div className="flex items-center gap-2.5 text-[13px]">
        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: dot }} />
        <span className="min-w-0 flex-1">{label}</span>
        <span className="nl-num shrink-0 font-semibold">{value}</span>
      </div>
      {children}
    </li>
  );
}
