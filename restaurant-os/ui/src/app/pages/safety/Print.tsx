/**
 * Food safety print views (BUILD_SPEC 10): use-by labels for label printers
 * (50 x 30 mm labels, one per page, or a 58 mm roll) with the use-by large;
 * the allergen matrix, the inspector's records and the HACCP plan on A4.
 */
import { useEffect } from 'react';
import { LoadError, Loading, Segmented } from '../../components/ui.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { useShell } from '../../lib/auth.tsx';
import { fmtDateTime, fmtDay, weekday } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { allergenList, allergenWords } from '../../lib/allergens.ts';
import { useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { PrintHead, PrintTable } from '../print/index.tsx';
import { actionText, fmtTemp } from '../../components/safety/bits.tsx';
import type { Label, Matrix, Plan, Records } from '../../components/safety/types.ts';
import { answerText } from './Records.tsx';

/* ------------------------------------------------------------- labels */

const LABEL_CSS: Record<'50x30' | '58', string> = {
  '50x30':
    '@page { size: 50mm 30mm; margin: 0; } @media print { .ro-print-page { width: 50mm !important; padding: 0 !important; border: 0 !important; box-shadow: none !important; } } .ro-label-50 { width: 50mm; height: 30mm; padding: 1.6mm 2mm; box-sizing: border-box; overflow: hidden; break-after: page; page-break-after: always; display: flex; flex-direction: column; }',
  '58': '.ro-label-58 { padding: 2mm 0 3mm; border-bottom: 1px dashed #999; break-inside: avoid; }',
};

function LabelBox({ l, size }: { l: Label; size: '50x30' | '58' }): React.JSX.Element {
  const u = l.use_by_local;
  const big = u !== null ? `${weekday(u.day, 'short').toUpperCase()} ${fmtDay(u.day, { year: 'auto' })}` : '';
  const made = l.made_local !== null ? `${fmtDay(l.made_local.day, { year: 'never' })} ${l.made_local.time}` : '';
  if (size === '50x30')
    return (
      <div className="ro-label-50" style={{ fontFamily: 'var(--ro-font)', color: '#000' }}>
        <div style={{ fontSize: '9pt', fontWeight: 700, lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.name}</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '1.5mm', marginTop: '0.8mm' }}>
          <span style={{ fontSize: '6pt', fontWeight: 700, letterSpacing: '0.06em' }}>{t('safety.lab.use_by').toUpperCase()}</span>
          <span style={{ fontSize: '13pt', fontWeight: 800, lineHeight: 1 }}>{big}</span>
        </div>
        <div style={{ fontSize: '11pt', fontWeight: 800, lineHeight: 1.05 }}>{u?.time ?? ''}</div>
        <div style={{ fontSize: '6pt', lineHeight: 1.2, marginTop: 'auto' }}>{[t('safety.lab.made', { when: made }), l.staff, l.qty, l.storage].filter((x) => x !== '').join(' · ')}</div>
        {l.allergens.length > 0 && <div style={{ fontSize: '6pt', fontWeight: 700, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('safety.lab.contains', { list: allergenWords(l.allergen_codes, l.allergens).join(', ') })}</div>}
      </div>
    );
  return (
    <div className="ro-label-58">
      <div style={{ fontSize: '13pt', fontWeight: 700, lineHeight: 1.15 }}>{l.name}</div>
      <div style={{ fontSize: '8pt', fontWeight: 700, letterSpacing: '0.08em', marginTop: '1.5mm' }}>{t('safety.lab.use_by').toUpperCase()}</div>
      <div style={{ fontSize: '20pt', fontWeight: 800, lineHeight: 1.05 }}>{big}</div>
      <div style={{ fontSize: '18pt', fontWeight: 800, lineHeight: 1.05 }}>{u?.time ?? ''}</div>
      <div style={{ fontSize: '8pt', marginTop: '1.5mm' }}>{t('safety.lab.made', { when: made })}</div>
      <div style={{ fontSize: '8pt' }}>{[l.staff, l.qty, l.storage].filter((x) => x !== '').join(' · ')}</div>
      {l.allergens.length > 0 && <div style={{ fontSize: '9pt', fontWeight: 700, marginTop: '1mm' }}>{t('safety.lab.contains', { list: allergenWords(l.allergen_codes, l.allergens).join(', ') })}</div>}
    </div>
  );
}

export function LabelsPrint({ query }: PageProps): React.JSX.Element {
  const batch = query.get('batch') ?? '';
  const ids = query.get('ids') ?? '';
  const live = useOp<{ outlet_name: string; size: '50x30' | '58'; labels: Label[] }>('labels.get', batch !== '' ? { batch } : { ids }, ['labels']);
  const asked = query.get('size');
  const size: '50x30' | '58' = asked === '58' || asked === '50x30' ? asked : (live.data?.size ?? '50x30');
  useEffect(() => {
    const st = document.createElement('style');
    st.setAttribute('data-ro-label', size);
    st.textContent = LABEL_CSS[size];
    document.head.appendChild(st);
    return () => st.remove();
  }, [size]);
  if (live.data === null) return live.error !== null ? <LoadError message={live.error} /> : <Loading />;
  const all: Label[] = [];
  for (const l of live.data.labels) for (let i = 0; i < Math.max(1, l.copies); i++) all.push(l);
  return (
    <>
      <div className="ro-no-print mb-3 flex justify-center" style={{ fontFamily: 'var(--ro-font)' }}>
        <Segmented size="sm" value={size} onChange={(v) => setQuery({ size: v })} label={t('safety.lab.size')} options={[{ value: '50x30', label: t('safety.lab.size_50') }, { value: '58', label: t('safety.lab.size_58') }]} />
      </div>
      <div className={size === '50x30' ? 'flex flex-col items-center gap-2 print:gap-0' : ''}>
        {all.map((l, i) => (
          <div key={`${l.id}-${i}`} className={size === '50x30' ? 'outline outline-1 outline-dashed outline-[#bbb] print:outline-0' : ''}>
            <LabelBox l={l} size={size} />
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------------------------------------------------- allergens */

export function AllergensPrint(): React.JSX.Element {
  const shell = useShell();
  const live = useOp<Matrix>('allergens.matrix', { outlet: shell.outlet }, ['menu_items', 'recipes', 'allergen_checks']);
  const m = live.data !== null ? { ...live.data, allergens: allergenList(live.data.allergens) } : null;
  if (m === null) return live.error !== null ? <LoadError message={live.error} /> : <Loading />;
  let last = '';
  return (
    <>
      <PrintHead issuer={shell.business.name} address={m.outlet_name} title={t('safety.alg.print_title')} meta={fmtDay(shell.today)} />
      <table className="w-full border-collapse text-[9pt]" style={{ tableLayout: 'fixed' }}>
        <thead>
          <tr>
            <th className="border-b border-[#999] py-1 text-start" style={{ width: '30%' }}>
              {t('safety.alg.item')}
            </th>
            {m.allergens.map((a) => (
              <th key={a.code} className="border-b border-s border-[#ccc] border-b-[#999] px-0.5 align-bottom">
                <span className="block whitespace-nowrap [writing-mode:vertical-rl] rotate-180" style={{ fontSize: '7.5pt', maxHeight: '34mm', overflow: 'hidden' }}>
                  {a.name}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.rows.map((r) => {
            const head = r.category_name !== last;
            last = r.category_name;
            return [
              head ? (
                <tr key={'c' + r.category}>
                  <td colSpan={m.allergens.length + 1} className="pt-2 text-[8pt] font-semibold uppercase tracking-[0.06em] text-[#555]">
                    {r.category_name}
                  </td>
                </tr>
              ) : null,
              <tr key={r.item} style={{ breakInside: 'avoid' }}>
                <td className="border-t border-[#e3e3e3] py-1 pe-2" style={{ overflowWrap: 'anywhere' }}>
                  {r.name}
                </td>
                {m.allergens.map((a) => (
                  <td key={a.code} className="border-s border-t border-[#e3e3e3] text-center font-bold">
                    {r.codes[a.code] !== undefined ? '●' : r.may.includes(a.code) ? '○' : r.options[a.code] !== undefined ? '+' : ''}
                  </td>
                ))}
              </tr>,
            ];
          })}
        </tbody>
      </table>
      <p className="mt-3 text-[8pt] text-[#444]">{`● ${t('safety.alg.contains')}   ○ ${t('safety.alg.may')}   + ${t('safety.alg.option')}`}</p>
    </>
  );
}

/* ------------------------------------------------------------ records */

export function RecordsPrint({ query }: PageProps): React.JSX.Element {
  const shell = useShell();
  const from = query.get('from') ?? '';
  const to = query.get('to') ?? '';
  const live = useOp<Records>('safety.records', { outlet: shell.outlet, from: from || undefined, to: to || undefined }, ['checklist_runs', 'temp_logs']);
  const d = live.data;
  if (d === null) return live.error !== null ? <LoadError message={live.error} /> : <Loading />;
  const s = d.summary;
  return (
    <>
      <PrintHead issuer={shell.business.name} address={d.outlet_name} title={t('safety.rec.print_title')} meta={t('safety.rec.span', { from: fmtDay(d.from), to: fmtDay(d.to) })} />
      <p className="mb-4 text-[10pt]">{[t('safety.rec.p_runs', { done: s.done, n: s.runs }), tn('safety.rec.p_late_n', s.late), tn('safety.rec.p_missed_n', s.missed), tn('safety.rec.p_readings', s.logs), tn('safety.rec.p_out_n', s.out), tn('safety.rec.p_labels_n', s.labels)].join(' · ')}</p>
      <h3 className="mb-1 mt-4 text-[11pt] font-semibold">{t('safety.today.checklists')}</h3>
      {d.runs.map((r) => (
        <div key={r.id} className="mb-3" style={{ breakInside: 'avoid' }}>
          <div className="flex justify-between gap-3 border-b border-[#999] py-1 text-[10pt] font-semibold">
            <span>{`${fmtDay(r.day, { weekday: true })} · ${r.name}`}</span>
            <span>{r.status === 'done' ? t('safety.rec.signed', { name: r.staff, when: fmtDateTime(r.done_at) }) + (r.late ? ` · ${t('safety.state.late')}` : '') : r.status === 'missed' ? t('safety.state.missed') : t('safety.state.open')}</span>
          </div>
          <PrintTable
            head={[{ label: t('safety.rec.item') }, { label: t('safety.rec.answer'), end: true }, { label: t('safety.temps.action') }, { label: t('safety.temps.by') }]}
            rows={r.items.map((it) => {
              const a = r.answers[it.id];
              return [it.text, answerText(r, it.id), a !== undefined && !a.ok ? actionText(a.action_code, a.action) : '', a !== undefined ? `${a.by} ${fmtDateTime(a.at)}` : ''];
            })}
          />
          {r.annotations.map((n, i) => (
            <p key={i} className="mt-1 text-[9pt]">{`${t('safety.rec.note')}: ${n.text} (${n.by}, ${fmtDateTime(n.at)})`}</p>
          ))}
        </div>
      ))}
      <h3 className="mb-1 mt-5 text-[11pt] font-semibold">{t('safety.today.temps')}</h3>
      <PrintTable
        head={[{ label: t('safety.temps.when') }, { label: t('safety.temps.point') }, { label: t('safety.temps.reading'), end: true }, { label: t('safety.temps.action') }, { label: t('safety.temps.by') }]}
        rows={d.logs.map((l) => [fmtDateTime(l.at), l.point_name ?? '', fmtTemp(l.value, l.unit), l.ok ? '' : actionText(l.action_code, l.action) + (l.annotations.length > 0 ? ` (${l.annotations.map((a) => a.text).join('; ')})` : ''), l.staff])}
      />
      <h3 className="mb-1 mt-5 text-[11pt] font-semibold">{t('safety.nav.certs')}</h3>
      <PrintTable head={[{ label: t('safety.cert.cert') }, { label: t('safety.cert.number') }, { label: t('safety.cert.expires') }]} rows={d.certificates.map((c) => [c.name + (c.staff_name !== '' ? ` · ${c.staff_name}` : ''), c.number, c.expires !== '' ? fmtDay(c.expires) : ''])} />
      <h3 className="mb-1 mt-5 text-[11pt] font-semibold">{t('safety.rec.who')}</h3>
      <PrintTable head={[{ label: t('safety.temps.when') }, { label: t('safety.temps.by') }, { label: t('safety.rec.what') }]} rows={d.activity.map((a) => [fmtDateTime(a.created), a.who, a.summary])} />
    </>
  );
}

/* -------------------------------------------------------------- HACCP */

export function HaccpPrint({ query }: PageProps): React.JSX.Element {
  const shell = useShell();
  const live = useOp<{ plan: Plan }>('haccp.get', { plan: query.get('plan') ?? '' }, ['haccp_plans']);
  const p = live.data?.plan ?? null;
  if (p === null) return live.error !== null ? <LoadError message={live.error} /> : <Loading />;
  const fields = ['limit', 'monitoring', 'corrective', 'verification', 'records'] as const;
  return (
    <>
      <PrintHead issuer={shell.business.name} title={t('safety.haccp.print_title', { n: p.version })} meta={p.status === 'active' ? t('safety.haccp.activated_by', { name: p.activated_by, when: fmtDateTime(p.activated_at) }) : t('safety.haccp.is_draft')} />
      {p.points.map((s, i) => (
        <section key={s.id} className="mb-4 border-b border-[#ddd] pb-3" style={{ breakInside: 'avoid' }}>
          <div className="flex items-baseline gap-2 text-[11pt] font-semibold">
            <span className="ro-mono text-[9pt] text-[#777]">{String(i + 1).padStart(2, '0')}</span>
            {s.step}
            {s.ccp && <span className="ms-2 border border-[#555] px-1 text-[8pt] font-semibold">{t('safety.haccp.ccp_long')}</span>}
          </div>
          {s.hazards.length > 0 && <p className="mt-1 text-[9.5pt]">{s.hazards.map((h) => `${t(`safety.hz.${h.kind}`)}: ${h.text}`).join('; ')}</p>}
          <dl className="mt-1 grid grid-cols-2 gap-x-6 gap-y-1 text-[9.5pt]">
            {fields.map((f) =>
              s[f] === '' ? null : (
                <div key={f}>
                  <dt className="text-[8pt] font-semibold uppercase tracking-[0.06em] text-[#555]">{t(`safety.haccp.f.${f}`)}</dt>
                  <dd style={{ overflowWrap: 'anywhere' }}>{s[f]}</dd>
                </div>
              ),
            )}
          </dl>
        </section>
      ))}
    </>
  );
}
