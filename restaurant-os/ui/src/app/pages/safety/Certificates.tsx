/**
 * The certificate register: food handler training, typhoid vaccination,
 * halal, the premises licence and the country's own kinds, each with its
 * expiry as a chip (red past, amber within the reminder days). Staff who
 * lack a certificate the country requires are listed on top. Reminders go
 * out by themselves 30 days ahead (plain code).
 */
import { useEffect, useState } from 'react';
import { Archive, BadgeCheck, ExternalLink, FileBadge, FileText, Paperclip, Plus, UserRound } from 'lucide-react';
import { download, errMessage, op, opForm } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { fmtDay } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { Button, DataTable, DayPicker, Dialog, Disclosure, Empty, Field, IconButton, Input, LoadError, Loading, Notice, PageBody, PageHeader, Panel, Picker, Segmented, Select, Textarea, confirmAsk } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { ExpiryChip } from '../../components/safety/bits.tsx';
import type { PageProps } from '../../lib/contract.ts';
import type { Cert, CertKind, CertsAnswer } from '../../components/safety/types.ts';

const READ = ['certificates', 'staff'];

interface StaffRow {
  id: string;
  name: string;
  display_name: string;
  active: boolean;
}

interface Start {
  cert: Cert | null;
  kind?: string | undefined;
  staff?: string | undefined;
}

function CertDialog({ start, kinds, onClose }: { start: Start; kinds: CertKind[]; onClose: () => void }): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const c = start.cert;
  const staffList = useOp<StaffRow[]>('staff.list', { outlet }, ['staff'], { keep: true, name: 'safety.staff' });
  const [kind, setKind] = useState(c?.kind ?? start.kind ?? kinds[0]?.kind ?? '');
  const [name, setName] = useState(c?.name ?? '');
  const [staff, setStaff] = useState(c?.staff ?? start.staff ?? '');
  const [number, setNumber] = useState(c?.number ?? '');
  const [issuer, setIssuer] = useState(c?.issuer ?? '');
  const [issued, setIssued] = useState(c?.issued ?? '');
  const [expires, setExpires] = useState(c?.expires ?? '');
  const [note, setNote] = useState(c?.note ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const k = kinds.find((x) => x.kind === kind);
  const perStaff = k?.per === 'staff';
  const ok = kind !== '' && (!perStaff || staff !== '') && (kind !== 'other' || name.trim() !== '') && (issued === '' || expires === '' || expires >= issued);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const p = { certificate: c?.id, outlet: c === null ? outlet : undefined, kind, name: kind === 'other' ? name.trim() : undefined, staff: perStaff ? staff : '', number: number.trim(), issuer: issuer.trim(), issued, expires: expires !== '' ? expires : c !== null ? '' : undefined, note };
      if (file !== null) await opForm('certificates.save', p, { file }, { quiet: true });
      else await op('certificates.save', p, { quiet: true });
      changed('certificates');
      toast.success(t('safety.cert.saved'));
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const archive = async (): Promise<void> => {
    if (c === null || !(await confirmAsk(t('safety.cert.archive_q'), t('safety.cert.archive')))) return;
    try {
      await op('certificates.archive', { certificate: c.id });
      changed('certificates');
      onClose();
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={c !== null ? c.name : t('safety.cert.new')}
      width={540}
      footer={
        <>
          {c !== null && (
            <Button variant="danger" icon={Archive} onClick={() => void archive()} className="me-auto">
              {t('safety.cert.archive')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={!ok} onClick={() => void save()}>
            {c !== null ? t('ui.save') : t('safety.cert.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('safety.cert.kind')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t('safety.cert.kind')}>
            {kinds.map((x) => (
              <option key={x.kind} value={x.kind}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        {kind === 'other' && (
          <Field label={t('safety.cert.name')}>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} aria-label={t('safety.cert.name')} />
          </Field>
        )}
        {perStaff && (
          <Field label={t('safety.cert.person')}>
            <Picker value={staff} onChange={(v) => setStaff(v)} label={t('safety.cert.person')} placeholder={t('safety.cert.pick_person')} items={(staffList.data ?? []).filter((s) => s.active).map((s) => ({ value: s.id, label: s.display_name || s.name, sub: s.display_name !== '' && s.display_name !== s.name ? s.name : undefined, person: true }))} />
          </Field>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={t('safety.cert.number')} optional>
            <Input value={number} onChange={(e) => setNumber(e.target.value)} maxLength={80} aria-label={t('safety.cert.number')} className="ro-mono" />
          </Field>
          <Field label={t('safety.cert.issued')} optional>
            <DayPicker value={issued} onChange={setIssued} label={t('safety.cert.issued')} clearable />
          </Field>
          <Field label={t('safety.cert.expires')} help={k?.renew_months ? t('safety.cert.renew_help', { n: k.renew_months }) : undefined}>
            <DayPicker value={expires} onChange={setExpires} label={t('safety.cert.expires')} clearable invalid={issued !== '' && expires !== '' && expires < issued} />
          </Field>
        </div>
        <Field label={t('safety.cert.file')} optional>
          <label className="ro-focus flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--ro-radius)] border border-dashed border-[var(--ro-line-2)] px-3 text-[13px] transition-colors hover:bg-[var(--ro-hover)]">
            <Paperclip size={14} aria-hidden />
            <span className="ro-wrap min-w-0 flex-1">{file !== null ? file.name : c?.has_file === true ? t('safety.cert.replace_file') : t('safety.cert.attach')}</span>
            <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
        </Field>
        <Disclosure>
          <div className="flex flex-col gap-3">
            <Field label={t('safety.cert.issuer')} optional>
              <Input value={issuer} onChange={(e) => setIssuer(e.target.value)} maxLength={120} aria-label={t('safety.cert.issuer')} />
            </Field>
            <Field label={t('safety.cert.note')} optional>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label={t('safety.cert.note')} />
            </Field>
          </div>
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export function CertificatesPage({ query }: PageProps): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const full = can(who, 'safety', 'full');
  const live = useOp<CertsAnswer>('certificates.list', { outlet }, READ, { keep: true });
  const [state, setState] = useState<'all' | 'soon' | 'expired'>('all');
  const [open, setOpen] = useState<Start | null>(null);
  const asked = query.get('certificate') ?? '';
  const d = live.data;
  useEffect(() => {
    if (asked === '' || d === null) return;
    const c = d.certificates.find((x) => x.id === asked);
    if (c !== undefined) setOpen({ cert: c });
  }, [asked, d]);
  const close = (): void => {
    setOpen(null);
    if (asked !== '') setQuery({ certificate: null });
  };
  const rows = (d?.certificates ?? []).filter((c) => state === 'all' || c.state === state);
  const cols: Column<Cert>[] = [
    {
      key: 'name',
      label: t('safety.cert.cert'),
      width: 'minmax(200px,2fr)',
      phone: 'title',
      sort: (c) => c.name,
      render: (c) => (
        <span className="flex min-w-0 items-center gap-2">
          {c.staff !== '' ? <UserRound size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)]" /> : <FileBadge size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />}
          <span className="ro-wrap min-w-0">
            {c.name}
            {c.staff_name !== '' && <span className="text-[var(--ro-muted)]">{` · ${c.staff_name}`}</span>}
          </span>
        </span>
      ),
    },
    { key: 'number', label: t('safety.cert.number'), width: 'minmax(110px,1fr)', mono: true, render: (c) => c.number, hideBelow: 'lg' },
    { key: 'expires', label: t('safety.cert.expires'), width: '120px', render: (c) => (c.expires !== '' ? fmtDay(c.expires) : ''), sort: (c) => c.expires || '9999', phone: 'sub' },
    { key: 'state', label: t('safety.cert.state'), width: '184px', render: (c) => <ExpiryChip state={c.state} days={c.days_left} expires={c.expires} />, phone: 'end', sort: (c) => c.days_left ?? 99999 },
    {
      key: 'file',
      label: t('safety.cert.file'),
      width: '56px',
      align: 'center',
      render: (c) =>
        c.has_file ? (
          <span onClick={(e) => e.stopPropagation()}>
            <IconButton icon={FileText} label={t('safety.cert.open_file')} onClick={() => void download('certificates.file', { certificate: c.id }, 'open', c.name)} />
          </span>
        ) : null,
      phone: 'hide',
    },
  ];
  return (
    <>
      <PageHeader title={t('safety.nav.certs')}>
        {full && d !== null && (
          <Button variant="primary" icon={Plus} onClick={() => setOpen({ cert: null })}>
            {t('safety.cert.new')}
          </Button>
        )}
      </PageHeader>
      <PageBody className="max-w-[1100px]">
        {d === null ? (
          live.error !== null ? (
            <LoadError message={live.error} onRetry={live.reload} />
          ) : (
            <Loading />
          )
        ) : (
          <div className="flex flex-col gap-3">
            {d.missing.length > 0 && (
              <Panel index="01" label={t('safety.cert.missing')} aside={<span className="text-[12px] text-[var(--ro-bad)]">{tn('safety.cert.missing_n', d.missing.length)}</span>} flush>
                <ul>
                  {[...new Set(d.missing.map((m) => m.staff))].map((sid) => {
                    const mine = d.missing.filter((m) => m.staff === sid);
                    return (
                      <li key={sid} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                        <UserRound size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
                        <span className="ro-wrap min-w-[120px] flex-1 text-[13px] font-medium">{mine[0]?.staff_name ?? ''}</span>
                        <span className="flex flex-wrap gap-1.5">
                          {mine.map((m) =>
                            full ? (
                              <Button key={m.kind} size="sm" icon={Plus} onClick={() => setOpen({ cert: null, kind: m.kind, staff: m.staff })}>
                                {m.name}
                              </Button>
                            ) : (
                              <span key={m.kind} className="rounded-full border border-[var(--ro-line)] px-2 py-0.5 text-[12px] text-[var(--ro-ink-2)]">
                                {m.name}
                              </span>
                            ),
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                value={state}
                onChange={setState}
                label={t('safety.cert.filter')}
                options={[
                  { value: 'all', label: t('safety.cert.filter_n', { label: t('safety.cert.all'), n: d.counts.total }) },
                  { value: 'soon', label: t('safety.cert.filter_n', { label: t('safety.cert.soon'), n: d.counts.soon }) },
                  { value: 'expired', label: t('safety.cert.filter_n', { label: t('safety.cert.expired'), n: d.counts.expired }) },
                ]}
              />
            </div>
            <Panel index={d.missing.length > 0 ? '02' : '01'} label={t('safety.cert.register')} flush>
              <DataTable columns={cols} rows={rows} rowKey={(c) => c.id} onRowClick={full ? (c) => setOpen({ cert: c }) : undefined} label={t('safety.cert.register')} initialSort={{ key: 'state', dir: 'asc' }} empty={<Empty icon={BadgeCheck} title={t('safety.cert.none')} className="py-8" />} />
            </Panel>
            {d.sources.length > 0 && (
              <Disclosure label={t('safety.sources')}>
                <ul className="flex flex-col gap-1">
                  {d.sources.map((s) => (
                    <li key={s.key}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="ro-link inline-flex items-center gap-1 text-[12px]">
                        {s.title}
                        <ExternalLink size={11} aria-hidden />
                      </a>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            )}
          </div>
        )}
      </PageBody>
      {open !== null && d !== null && <CertDialog start={open} kinds={d.kinds} onClose={close} />}
    </>
  );
}
