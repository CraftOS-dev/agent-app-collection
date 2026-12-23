/**
 * A saved segment: a name, match all or any, rule rows in words, and a live
 * count with a few of the people it matches.
 */
import { useEffect, useMemo, useState } from 'react';
import { Filter, Plus, Trash2, X } from 'lucide-react';
import { toast } from '../../../kit/index.ts';
import { api, errMessage } from '../../lib/api.ts';
import { count, SOURCE_WORD, STATUS_WORD } from '../../lib/format.ts';
import type { Segment, SegmentRule } from '../../lib/types.ts';
import { Button, Dialog, Field, IconButton, Input, Segmented, Select, Skeleton, useConfirm } from '../ui.tsx';
import { StatusChip, useDebounced } from './shared.tsx';

const FIELD_WORD: Record<SegmentRule['field'], string> = {
  tag: 'Tag',
  status: 'Status',
  joined: 'Joined',
  source: 'Came from',
  opened: 'Opened an email',
  clicked: 'Clicked a link',
  email: 'Email',
  name: 'Name',
  field: 'Custom field',
};

const FIELD_ORDER: SegmentRule['field'][] = ['tag', 'status', 'joined', 'source', 'opened', 'clicked', 'email', 'name', 'field'];

const OP_WORD: Record<string, Record<string, string>> = {
  tag: { has: 'has', has_not: 'does not have' },
  status: { is: 'is', is_not: 'is not' },
  joined: { within_days: 'in the last', before: 'before', after: 'on or after' },
  source: { is: 'is', is_not: 'is not' },
  opened: { within_days: 'in the last', not_within_days: 'not in the last', never: 'never' },
  clicked: { within_days: 'in the last', not_within_days: 'not in the last', never: 'never' },
  email: { contains: 'contains', ends_with: 'ends with' },
  name: { contains: 'contains', empty: 'is empty', not_empty: 'is not empty' },
  field: { is: 'is', contains: 'contains', empty: 'is empty', not_empty: 'is not empty' },
};

const NO_VALUE = ['empty', 'not_empty', 'never'];
const DAYS = ['within_days', 'not_within_days'];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function blankRule(field: SegmentRule['field'], ops: Record<string, string[]>, tags: string[], keys: string[]): SegmentRule {
  const op = ops[field]?.[0] ?? 'is';
  const r: SegmentRule = { field, op, value: '' };
  if (field === 'tag') r.value = tags[0] ?? '';
  if (field === 'status') r.value = 'subscribed';
  if (field === 'source') r.value = 'form';
  if (DAYS.includes(op)) r.value = '30';
  if (field === 'joined' && op === 'within_days') r.value = '30';
  if (field === 'field') r.key = keys[0] ?? '';
  return r;
}

/** What the server would refuse, said briefly ('' when the rule is fine). */
function problem(r: SegmentRule): string {
  if (NO_VALUE.includes(r.op)) return r.field === 'field' && (r.key ?? '').trim() === '' ? 'Name the field' : '';
  if (r.value.trim() === '') return 'Fill in a value';
  if ((DAYS.includes(r.op) || (r.field === 'joined' && r.op === 'within_days')) && !(Number(r.value) > 0)) return 'A number of days';
  if ((r.op === 'before' || r.op === 'after') && !isFinite(Date.parse(r.value))) return 'A date';
  if (r.field === 'field' && (r.key ?? '').trim() === '') return 'Name the field';
  return '';
}

export function SegmentDialog({
  open,
  segment,
  ops,
  tags,
  fieldNames,
  onClose,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  segment: Segment | null;
  ops: Record<string, string[]>;
  tags: string[];
  fieldNames: string[];
  onClose: () => void;
  onSaved: (s: Segment) => void;
  onDeleted: (id: string) => void;
}): React.JSX.Element | null {
  const [name, setName] = useState('');
  const [match, setMatch] = useState<'all' | 'any'>('all');
  const [rules, setRules] = useState<SegmentRule[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ count: number; subscribed: number; sample: { id: string; email: string; name: string; status: string }[] } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [confirmEl, confirm] = useConfirm();

  useEffect(() => {
    if (!open) return;
    setName(segment?.name ?? '');
    setMatch(segment?.match ?? 'all');
    setRules(segment !== null ? segment.rules.map((r) => ({ ...r })) : [blankRule('tag', ops, tags, fieldNames)]);
    setError('');
    setPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, segment?.id]);

  const sig = useDebounced(JSON.stringify({ match, rules }), 350);
  const valid = useMemo(() => rules.length > 0 && rules.every((r) => problem(r) === ''), [rules]);
  useEffect(() => {
    if (!open) return;
    const { match: m, rules: rs } = JSON.parse(sig) as { match: 'all' | 'any'; rules: SegmentRule[] };
    if (rs.length === 0 || !rs.every((r) => problem(r) === '')) return;
    let stale = false;
    setPreviewing(true);
    api
      .previewSegment({ match: m, rules: rs })
      .then((p) => !stale && setPreview(p))
      .catch(() => !stale && setPreview(null))
      .finally(() => !stale && setPreviewing(false));
    return () => {
      stale = true;
    };
  }, [sig, open]);

  const setRule = (i: number, patch: Partial<SegmentRule>): void => setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = (): void => {
    if (name.trim() === '') {
      setError('Give the segment a name.');
      return;
    }
    setBusy(true);
    setError('');
    api
      .saveSegment({ ...(segment !== null ? { segment: segment.id } : {}), name: name.trim(), match, rules: rules.map((r) => (r.field === 'field' ? r : { field: r.field, op: r.op, value: NO_VALUE.includes(r.op) ? '' : r.value })) })
      .then((r) => {
        toast.success(segment !== null ? `Saved “${r.segment.name}”` : `Made the segment “${r.segment.name}”`);
        onSaved(r.segment);
      })
      .catch((e: unknown) => setError(errMessage(e)))
      .finally(() => setBusy(false));
  };

  const remove = async (): Promise<void> => {
    if (segment === null) return;
    const ok = await confirm('The people stay on the list. Drafts aimed at this segment go back to everyone.', `Delete the segment “${segment.name}”?`);
    if (!ok) return;
    api
      .deleteSegment(segment.id)
      .then(() => {
        toast.success(`Deleted “${segment.name}”`);
        onDeleted(segment.id);
      })
      .catch(() => undefined);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={segment !== null ? 'Edit segment' : 'New segment'}
      width={680}
      footer={
        <>
          {segment !== null && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="mr-auto">
              Delete
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid} busy={busy} onClick={save}>
            {segment !== null ? 'Save' : 'Save segment'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Name" className="min-w-[220px] flex-1">
            <Input autoFocus={segment === null} value={name} placeholder="e.g. Engaged balcony growers" onChange={(e) => {
              setName(e.target.value);
              if (error === 'Give the segment a name.') setError('');
            }} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">People who match</span>
            <Segmented
              label="Match"
              value={match}
              onChange={setMatch}
              options={[
                { value: 'all', label: 'Every rule' },
                { value: 'any', label: 'Any rule' },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {rules.map((r, i) => {
            const fieldOps = ops[r.field] ?? [];
            const days = DAYS.includes(r.op) || (r.field === 'joined' && r.op === 'within_days');
            const p = problem(r);
            return (
              <div key={i} className="nl-in flex items-start gap-1 rounded-[var(--nl-radius-sm)] bg-[var(--nl-panel)] p-2 ring-1 ring-inset ring-[var(--nl-hair)]">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span className="w-9 shrink-0 text-center text-[12px] font-medium text-[var(--nl-muted)]">{i === 0 ? 'Where' : match === 'all' ? 'and' : 'or'}</span>
                <Select aria-label="Field" className="w-[150px]" value={r.field} onChange={(e) => setRules((rs) => rs.map((x, j) => (j === i ? blankRule(e.target.value as SegmentRule['field'], ops, tags, fieldNames) : x)))}>
                  {FIELD_ORDER.filter((f) => ops[f] !== undefined).map((f) => (
                    <option key={f} value={f}>
                      {FIELD_WORD[f]}
                    </option>
                  ))}
                </Select>
                {r.field === 'field' && (
                  <>
                    <Input aria-label="Custom field name" list="nl-seg-keys" className="w-[130px]" value={r.key ?? ''} placeholder="Field name" onChange={(e) => setRule(i, { key: e.target.value })} />
                    <datalist id="nl-seg-keys">
                      {fieldNames.map((k) => (
                        <option key={k} value={k} />
                      ))}
                    </datalist>
                  </>
                )}
                <Select
                  aria-label="Condition"
                  className="w-[150px]"
                  value={r.op}
                  onChange={(e) => {
                    const op = e.target.value;
                    const nowDays = DAYS.includes(op) || (r.field === 'joined' && op === 'within_days');
                    setRule(i, { op, value: nowDays ? (Number(r.value) > 0 ? r.value : '30') : op === 'before' || op === 'after' ? (isFinite(Date.parse(r.value)) && !/^\d+$/.test(r.value) ? r.value : today()) : NO_VALUE.includes(op) ? '' : days ? '' : r.value });
                  }}
                >
                  {fieldOps.map((o) => (
                    <option key={o} value={o}>
                      {OP_WORD[r.field]?.[o] ?? o}
                    </option>
                  ))}
                </Select>
                {!NO_VALUE.includes(r.op) && (
                  <div className="flex min-w-[140px] flex-1 items-center gap-2">
                    {r.field === 'tag' ? (
                      <Select aria-label="Tag" value={r.value} onChange={(e) => setRule(i, { value: e.target.value })}>
                        {r.value !== '' && !tags.includes(r.value) && <option value={r.value}>{r.value}</option>}
                        {tags.length === 0 && r.value === '' && <option value="">No tags yet</option>}
                        {tags.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </Select>
                    ) : r.field === 'status' ? (
                      <Select aria-label="Status" value={r.value} onChange={(e) => setRule(i, { value: e.target.value })}>
                        {['subscribed', 'pending', 'unsubscribed', 'bounced', 'complained'].map((st) => (
                          <option key={st} value={st}>
                            {STATUS_WORD[st]}
                          </option>
                        ))}
                      </Select>
                    ) : r.field === 'source' ? (
                      <Select aria-label="Source" value={r.value} onChange={(e) => setRule(i, { value: e.target.value })}>
                        {Object.entries(SOURCE_WORD).map(([k, w]) => (
                          <option key={k} value={k}>
                            {w}
                          </option>
                        ))}
                      </Select>
                    ) : days ? (
                      <>
                        <Input aria-label="Days" type="number" min={1} className="w-20" value={r.value} onChange={(e) => setRule(i, { value: e.target.value })} />
                        <span className="text-[13px] text-[var(--nl-muted)]">days</span>
                      </>
                    ) : r.op === 'before' || r.op === 'after' ? (
                      <Input aria-label="Date" type="date" value={r.value} onChange={(e) => setRule(i, { value: e.target.value })} />
                    ) : (
                      <Input aria-label="Value" value={r.value} placeholder={r.field === 'email' ? (r.op === 'ends_with' ? '@example.com' : 'text') : 'text'} onChange={(e) => setRule(i, { value: e.target.value })} />
                    )}
                  </div>
                )}
                {NO_VALUE.includes(r.op) && <div className="flex-1" />}
                {p !== '' && <span className="text-[12px] text-[var(--nl-amber)]">{p}</span>}
                </div>
                <IconButton icon={X} label="Remove this rule" disabled={rules.length === 1} onClick={() => setRules((rs) => rs.filter((_x, j) => j !== i))} className="mt-0.5" />
              </div>
            );
          })}
          <Button variant="ghost" size="sm" icon={Plus} className="w-fit" onClick={() => setRules((rs) => [...rs, blankRule('tag', ops, tags, fieldNames)])}>
            Add rule
          </Button>
        </div>

        <div className="rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)]">
          <div className="flex items-center gap-2 border-b border-[var(--nl-hair)] px-3 py-2 text-[13px]">
            <Filter size={14} aria-hidden className="text-[var(--nl-muted)]" />
            {preview === null ? (
              <span className="text-[var(--nl-muted)]">{valid ? 'Counting' : 'Finish the rules to see who matches'}</span>
            ) : (
              <span className={previewing ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
                <span className="nl-num font-semibold">{count(preview.count, 'person', 'people')}</span> match
                <span className="text-[var(--nl-muted)]"> · {count(preview.subscribed, 'subscriber')} would get issues</span>
              </span>
            )}
          </div>
          <ul className="flex flex-col px-1 py-1">
            {preview === null && valid && <Skeleton rows={3} className="p-2" />}
            {preview !== null && preview.sample.length === 0 && <li className="px-2 py-2 text-[13px] text-[var(--nl-muted)]">Nobody matches yet</li>}
            {preview?.sample.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-2 py-1.5 text-[13px]">
                <span className="min-w-0 flex-1 truncate">
                  {p.name !== '' ? (
                    <>
                      {p.name} <span className="text-[var(--nl-muted)]">{p.email}</span>
                    </>
                  ) : (
                    p.email
                  )}
                </span>
                <StatusChip status={p.status} />
              </li>
            ))}
          </ul>
        </div>
        {error !== '' && <div className="text-[12.5px] text-[var(--nl-red)]">{error}</div>}
      </div>
      {confirmEl}
    </Dialog>
  );
}
