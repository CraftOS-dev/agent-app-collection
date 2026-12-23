/**
 * One rule pack version: its status and readiness, its values by domain
 * (each with its sources), its vectors run now, what is still unknown, its
 * gaps, sources and versions; a draft also shows what changed against the
 * active version. One primary action: Fill in (a draft with unknowns) or
 * Activate (a ready draft, with the PIN). "Check for changes" asks your AI
 * agent to read the sources again; it drafts, a person activates.
 */
import { useState } from 'react';
import { Archive, Ellipsis, FilePenLine, ShieldCheck, Sparkle, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AgentAskStatus } from '../../components/agent.tsx';
import { Button, Checkbox, DayPicker, Dialog, Empty, FactStrip, Field, Input, LoadError, Loading, Menu, MenuItem, MoneyInput, Notice, PageBody, PageHeader, Panel, PercentInput, Section, Tag, confirmAsk } from '../../components/ui.tsx';
import { BanRow, PACK_READS, SrcRefs, StatusTag, TaxRows, VectorTally, WageText, day, labourWords, rate } from '../../components/packs/parts.tsx';
import type { InfoItem, PackDetail, Source, Unknown } from '../../components/packs/types.ts';
import { op } from '../../lib/api.ts';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDateTime, today } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { formatMoney } from '../../lib/money.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';

function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const k of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

function InfoList({ items, sources }: { items: InfoItem[] | undefined; sources: Source[] }): React.JSX.Element | null {
  if (items === undefined || items.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((x, i) => (
        <li key={i} className="ro-wrap grid grid-cols-[10px_minmax(0,1fr)] gap-1.5 text-[13px] leading-[18px] text-[var(--ro-ink-2)]">
          <span aria-hidden className="mt-[7px] size-1 rounded-full bg-[var(--ro-line-2)]" />
          <span>
            {x.text}
            <SrcRefs src={x.src} sources={sources} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Pair({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="grid grid-cols-[minmax(0,160px)_minmax(0,1fr)] items-baseline gap-3 py-1 text-[13px]">
      <span className="text-[var(--ro-ink-2)]">{label}</span>
      <span className="ro-wrap min-w-0">{children}</span>
    </div>
  );
}

function Values({ d }: { d: PackDetail }): React.JSX.Element {
  const data = d.pack.data;
  const S = d.pack.sources;
  const now = today();
  const blocks: React.ReactNode[] = [];
  if (data.tax) {
    blocks.push(
      <Section key="tax" title={t('packs.dom.tax')}>
        <div className="flex flex-col gap-2">
          {data.tax.mode && (
            <Pair label={t('packs.prices')}>
              {t(`packs.taxmode.${data.tax.mode.value}`)}
              <SrcRefs src={data.tax.mode.src} sources={S} />
            </Pair>
          )}
          {data.tax.service_taxable && (
            <Pair label={t('packs.field.service_charge.taxable')}>
              {data.tax.service_taxable.value ? t('packs.svc_taxed') : t('packs.svc_untaxed')}
              <SrcRefs src={data.tax.service_taxable.src} sources={S} />
            </Pair>
          )}
          <TaxRows rows={data.tax.rows ?? []} sources={S} />
          <InfoList items={data.tax.info} sources={S} />
        </div>
      </Section>,
    );
  }
  if (data.fees) {
    blocks.push(
      <Section key="fees" title={t('packs.dom.fees')}>
        <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
          {(data.fees.forbidden ?? []).map((f, i) => {
            const st = f.from && f.from > now ? 'pending' : f.scope && f.scope.length > 0 ? 'partial' : 'forbidden';
            const src = S[(Array.isArray(f.src) ? f.src[0] : f.src) ?? -1];
            return <BanRow key={i} state={st} option={f.option} reason={f.reason + (f.allow_if ? ' ' + t(`packs.allow_if.${f.allow_if}`) : '')} scope={f.scope} from={f.from} srcTitle={src?.title} srcUrl={src?.url} />;
          })}
        </ul>
        <InfoList items={data.fees.info} sources={S} />
      </Section>,
    );
  }
  if (data.labour) {
    const lab = data.labour;
    blocks.push(
      <Section key="labour" title={t('packs.dom.labour')}>
        {lab.jurisdiction !== undefined && (
          <Pair label={t('packs.jurisdiction')}>
            <span>{lab.jurisdiction || d.country_name}</span>
            <SrcRefs src={lab.src} sources={S} />
          </Pair>
        )}
        {Object.keys(lab.rules ?? {}).map((k) => (
          <Pair key={k} label={t(`packs.lab.k.${k}`)}>
            {labourWords(k, (lab.rules ?? {})[k])}
          </Pair>
        ))}
        {lab.min_wage && (
          <Pair label={lab.min_wage.label}>
            <WageText amount={lab.min_wage.amount_minor} currency={lab.min_wage.currency} per={lab.min_wage.per} /> <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{t('packs.since', { d: day(lab.min_wage.from) })}</span>
            <SrcRefs src={lab.min_wage.src} sources={S} />
          </Pair>
        )}
        <InfoList items={lab.info} sources={S} />
      </Section>,
    );
  }
  if (data.consent) {
    const c = data.consent;
    blocks.push(
      <Section key="consent" title={t('packs.dom.consent')}>
        {Object.keys(c)
          .filter((k) => k !== 'info' && k !== 'src')
          .map((k) => (
            <Pair key={k} label={t(`packs.k.${k}`)}>
              <span className="ro-mono">{Array.isArray(c[k]) ? (c[k] as unknown[]).join(', ') : String(c[k])}</span>
              <SrcRefs src={c['src'] as number | number[] | undefined} sources={S} />
            </Pair>
          ))}
        <InfoList items={c.info} sources={S} />
      </Section>,
    );
  }
  if (data.food) {
    blocks.push(
      <Section key="food" title={t('packs.dom.food')}>
        {data.food.allergen_list && (
          <Pair label={t('packs.k.allergen_list')}>
            {t(`packs.allergens.${data.food.allergen_list}`)}
            <SrcRefs src={data.food.src} sources={S} />
          </Pair>
        )}
        <InfoList items={data.food.info} sources={S} />
      </Section>,
    );
  }
  if (data.payments) {
    const p = data.payments;
    blocks.push(
      <Section key="payments" title={t('packs.dom.payments')}>
        {p.rounding && (
          <Pair label={t('packs.field.rounding')}>
            {p.rounding.cash_step_minor <= 0 ? t('packs.rounding_none') : d.currency !== '' ? t('packs.rounding_to', { step: formatMoney(p.rounding.cash_step_minor, d.currency) }) : tn('packs.rounding_units', p.rounding.cash_step_minor)}
            <SrcRefs src={p.rounding.src} sources={S} />
          </Pair>
        )}
        {(p.tenders ?? []).map((x) => (
          <Pair key={x.code} label={t('packs.tender')}>
            {x.name} <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{x.kind}</span>
            <SrcRefs src={x.src} sources={S} />
          </Pair>
        ))}
        <InfoList items={p.info} sources={S} />
      </Section>,
    );
  }
  if (data.documents) {
    blocks.push(
      <Section key="documents" title={t('packs.dom.documents')}>
        {(data.documents.legends ?? []).map((l, i) => (
          <Pair key={i} label={t('packs.legend')}>
            {l.text}
            <SrcRefs src={l.src} sources={S} />
          </Pair>
        ))}
        <InfoList items={data.documents.info} sources={S} />
      </Section>,
    );
  }
  if (data.fiscal) {
    blocks.push(
      <Section key="fiscal" title={t('packs.dom.fiscal')}>
        <Pair label={t('packs.fiscal_required')}>
          {data.fiscal.required ? t('packs.yes') : t('packs.no')} <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{data.fiscal.kind}</span>
          <SrcRefs src={data.fiscal.src} sources={S} />
        </Pair>
        <InfoList items={data.fiscal.info} sources={S} />
      </Section>,
    );
  }
  return <div className="flex flex-col gap-5">{blocks}</div>;
}

function CompleteDialog({ d, onClose }: { d: PackDetail; onClose: () => void }): React.JSX.Element {
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: string, v: unknown): void => setVals((x) => {
    const n = { ...x };
    if (v === null || v === undefined || v === '') delete n[k];
    else n[k] = v;
    return n;
  });
  const okUrl = url.trim() === '' || /^https:\/\/\S+$/.test(url.trim());
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ pack: { id: string }; left: number; readiness: { ok: boolean } }>('packs.complete', { pack: d.pack.id, values: JSON.stringify(vals), source_title: title.trim(), source_url: url.trim() === '' ? undefined : url.trim() }, { quiet: true });
      changed('rule_packs');
      toast.success(r.readiness.ok ? t('packs.filled_ready') : t('packs.filled_left', { n: r.left }));
      onClose();
      if (r.pack.id !== d.pack.id) navigate(`/packs/${r.pack.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const field = (u: Unknown): React.ReactNode => {
    if (u.kind === 'confirm') {
      const cur = getPath(d.pack.data, u.path ?? '');
      return <Checkbox checked={vals[u.key] !== undefined} onChange={(v) => set(u.key, v ? cur : null)} label={t('packs.confirmed')} />;
    }
    if (u.type === 'rate_bp') return <PercentInput value={(vals[u.key] as number | undefined) ?? null} onChange={(v) => set(u.key, v)} label={u.label} className="w-[140px]" />;
    if (u.type === 'minor') return <MoneyInput value={(vals[u.key] as number | undefined) ?? null} onChange={(v) => set(u.key, v)} currency={d.currency || 'USD'} label={u.label} className="w-[160px]" />;
    if (u.type === 'bool') return <Checkbox checked={vals[u.key] === true} onChange={(v) => set(u.key, v)} label={u.label} />;
    if (u.type === 'day') return <DayPicker value={(vals[u.key] as string | undefined) ?? ''} onChange={(v) => set(u.key, v)} label={u.label} />;
    return <Input value={(vals[u.key] as string | undefined) ?? ''} onChange={(e) => set(u.key, e.target.value)} aria-label={u.label} />;
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('packs.fill_title', { name: d.pack.name })}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={Object.keys(vals).length === 0 || title.trim() === '' || !okUrl} onClick={() => void save()}>
            {t('packs.save_values')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {d.pack.unknowns.map((u) => (
          <Field key={u.key} label={u.label} help={u.why}>
            {field(u)}
          </Field>
        ))}
        <div className="grid grid-cols-1 gap-3 border-t border-[var(--ro-hair)] pt-3 sm:grid-cols-2">
          <Field label={t('packs.source_title')}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} aria-label={t('packs.source_title')} />
          </Field>
          <Field label={t('packs.source_url')} optional error={okUrl ? null : t('packs.url_https')}>
            <Input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" aria-label={t('packs.source_url')} />
          </Field>
        </div>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function problemText(p: { what: string; field?: string | undefined; expected?: unknown; actual?: unknown; message?: string | undefined }): string {
  if (p.message) return p.message;
  return t('packs.expected', { field: p.field ?? p.what, want: String(p.expected), got: String(p.actual) });
}

export function PackPage({ params }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const live = useOp<PackDetail>('packs.get', { pack: id }, PACK_READS, { name: 'packs.get' });
  const [filling, setFilling] = useState(false);
  const [busy, setBusy] = useState('');
  const d = live.data;
  if (d === null)
    return (
      <>
        <PageHeader title={t('packs.title')} back="#/packs" />
        <PageBody>{live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />}</PageBody>
      </>
    );
  const p = d.pack;
  const run = async (key: string, f: () => Promise<unknown>, ok: string): Promise<void> => {
    setBusy(key);
    try {
      await f();
      changed('rule_packs', 'asks');
      toast.success(ok);
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const asking = d.ask !== null && d.ask.open;
  const primary = d.can.complete ? (
    <Button variant="primary" icon={FilePenLine} onClick={() => setFilling(true)}>
      {t('packs.fill')}
    </Button>
  ) : d.can.activate ? (
    <Button variant="primary" icon={ShieldCheck} busy={busy === 'activate'} onClick={() => void run('activate', () => op('packs.activate', { pack: p.id }, { pin: { title: t('packs.activate_pin', { name: p.name, version: p.version }) } }), t('packs.activated'))}>
      {t('packs.activate')}
    </Button>
  ) : null;
  return (
    <>
      <PageHeader title={t('packs.name_version', { name: p.name, v: p.version })} back="#/packs">
        {d.can.ask && !asking && (
          <Button icon={Sparkle} busy={busy === 'ask'} onClick={() => void run('ask', () => op('packs.ask-check', { pack: p.id }), t('packs.asked'))}>
            {t('packs.check')}
          </Button>
        )}
        {primary}
        {(d.can.retire || d.can.discard) && (
          <Menu icon={Ellipsis} label={t('ui.more')}>
            {(close) => (
              <>
                {d.can.retire && (
                  <MenuItem icon={Archive} onClick={() => (close(), void run('retire', () => op('packs.retire', { pack: p.id }, { pin: { title: t('packs.retire_pin', { name: p.name, version: p.version }) } }), t('packs.retired')))}>
                    {t('packs.retire')}
                  </MenuItem>
                )}
                {d.can.discard && (
                  <MenuItem
                    icon={Trash2}
                    danger
                    onClick={() => {
                      close();
                      void (async () => {
                        if (!(await confirmAsk(t('packs.discard_q', { name: p.name, version: p.version }), t('packs.discard')))) return;
                        await run('discard', () => op('packs.discard', { pack: p.id }), t('packs.discarded'));
                        navigate('/packs');
                      })();
                    }}
                  >
                    {t('packs.discard')}
                  </MenuItem>
                )}
              </>
            )}
          </Menu>
        )}
      </PageHeader>
      <PageBody>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-w-0 flex-col gap-3">
            {d.ask !== null && <AgentAskStatus ask={d.ask} reads={['rule_packs', 'asks']} collection="rule_packs" />}
            <Panel index="01" label={t('packs.p.status')} bodyClass="flex flex-col gap-3">
              <FactStrip
                items={[
                  { label: t('packs.col.status'), value: <StatusTag status={p.status} /> },
                  { label: t('packs.col.level'), value: `${t(`packs.level.${p.level}`)}${p.region ? ' · ' + p.region : ''}` },
                  { label: t('packs.country'), value: d.country_name },
                  { label: t('packs.col.from'), value: p.effective_from ? day(p.effective_from) : t('packs.open_start'), mono: true },
                  { label: t('packs.col.vectors'), value: <VectorTally v={d.vectors} /> },
                  { label: t('packs.made_by'), value: p.made_by === 'agent' ? t('packs.by_agent') : p.made_by === 'builtin' ? t('packs.by_builtin') : p.made_by_name || t('packs.by_person') },
                  ...(p.activated_at ? [{ label: t('packs.activated_label'), value: `${fmtDateTime(p.activated_at)}${p.activated_by ? ' · ' + p.activated_by : ''}` }] : []),
                ]}
              />
              {p.status !== 'active' && !d.readiness.ok && (
                <Notice tone="warn">
                  <span className="font-medium">{t('packs.not_ready')}</span> {d.readiness.reasons.join('; ')}
                </Notice>
              )}
              {d.problems.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {d.problems.map((x, i) => (
                    <li key={i} className="ro-wrap text-[12px] text-[var(--ro-bad)]">
                      <span className="ro-mono">{x.path}</span> {x.message}
                    </li>
                  ))}
                </ul>
              )}
              {d.in_use.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="ro-label me-1">{t('packs.in_use')}</span>
                  {d.in_use.map((o) => (
                    <a key={o.outlet} href={`#/settings/outlets/${o.outlet}?tab=rules`} className="ro-focus rounded">
                      <Tag tone="neutral">{t('packs.outlet_version', { name: o.name, v: o.version })}</Tag>
                    </a>
                  ))}
                </div>
              )}
            </Panel>

            <Panel index="02" label={t('packs.p.values')}>
              <Values d={d} />
            </Panel>

            <Panel index="03" label={t('packs.p.vectors')} flush>
              {p.vectors.length === 0 ? (
                <Empty icon={ShieldCheck} title={t('packs.no_vectors')} />
              ) : (
                <ul className="flex flex-col">
                  {p.vectors.map((v) => {
                    const st = v.result?.status ?? 'waiting';
                    return (
                      <li key={v.name} className="border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Tag tone={st === 'pass' ? 'good' : st === 'fail' ? 'bad' : 'warn'} className="w-[66px] justify-center">
                            {t(`packs.v.${st}`)}
                          </Tag>
                          <span className="ro-wrap min-w-0 flex-1 text-[13px] font-medium">{v.name}</span>
                          <span className="ro-mono text-[11px] text-[var(--ro-muted)]">
                            {t(`packs.vk.${v.kind}`)}
                            {v.day ? ' · ' + v.day : ''}
                          </span>
                        </div>
                        {v.reference !== '' && <div className="ro-wrap mt-0.5 ps-[74px] text-[12px] text-[var(--ro-ink-2)] max-sm:ps-0">{v.reference}</div>}
                        {st !== 'pass' && (v.result?.problems ?? []).length > 0 && (
                          <ul className={cn('mt-1 flex flex-col gap-0.5 ps-[74px] max-sm:ps-0')}>
                            {(v.result?.problems ?? []).map((x, i) => (
                              <li key={i} className={cn('ro-wrap ro-mono text-[11px]', st === 'fail' ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-warn)]')}>
                                {problemText(x)}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            {d.diff.length > 0 && d.against !== null && (
              <Panel index="04" label={t('packs.p.changes', { version: d.against.version })} flush>
                <ul className="flex flex-col">
                  {d.diff.map((x, i) => (
                    <li key={i} className="grid grid-cols-1 gap-0.5 border-t border-[var(--ro-hair)] px-3.5 py-1.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-3">
                      <span className="ro-mono ro-wrap text-[11px] text-[var(--ro-ink-2)]">{x.path}</span>
                      <span className="ro-mono ro-wrap text-[11px] text-[var(--ro-muted)] line-through">{x.before === null ? '' : JSON.stringify(x.before)}</span>
                      <span className="ro-mono ro-wrap text-[11px]">{x.after === null ? '' : JSON.stringify(x.after)}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            {p.unknowns.length > 0 && (
              <Panel index="05" label={t('packs.p.unknowns')} flush>
                <ul className="flex flex-col">
                  {p.unknowns.map((u) => (
                    <li key={u.key} className="border-t border-[var(--ro-hair)] px-3.5 py-2 first:border-t-0">
                      <div className="flex items-center gap-2">
                        <Tag tone="warn">{t(`packs.uk.${u.kind}`)}</Tag>
                        <span className="ro-wrap min-w-0 flex-1 text-[13px] font-medium">{u.label}</span>
                      </div>
                      {u.why && <p className="ro-wrap mt-0.5 text-[12px] text-[var(--ro-ink-2)]">{u.why}</p>}
                      {u.kind === 'value' && u.type === 'rate_bp' && <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{rate(null)}</span>}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {(p.gaps.length > 0 || p.notes !== '') && (
              <Panel index="06" label={t('packs.p.notes')} bodyClass="flex flex-col gap-3">
                {p.notes !== '' && <p className="ro-wrap text-[13px]">{p.notes}</p>}
                {p.gaps.length > 0 && (
                  <Section title={t('packs.p.gaps')}>
                    <InfoList items={p.gaps.map((g) => ({ text: g }))} sources={[]} />
                  </Section>
                )}
              </Panel>
            )}
            <Panel index="07" label={t('packs.sources')} flush bodyClass="px-3.5 pb-2">
              {p.sources.length === 0 ? <Empty icon={ShieldCheck} title={t('packs.no_sources')} /> : <SourceListWrap sources={p.sources} />}
            </Panel>
            <Panel index="08" label={t('packs.p.versions')} flush>
              <ul className="flex flex-col">
                {d.versions.map((v) => (
                  <li key={v.id} className="border-t border-[var(--ro-hair)] first:border-t-0">
                    <a href={`#/packs/${v.id}`} aria-current={v.id === p.id ? 'page' : undefined} className={cn('ro-focus flex items-center gap-2 px-3.5 py-2 text-[13px] hover:bg-[var(--ro-hover)]', v.id === p.id && 'bg-[var(--ro-active)]')}>
                      <span className="min-w-0 flex-1 truncate">{t('packs.version_n', { v: v.version })}</span>
                      <span className="ro-mono text-[11px] text-[var(--ro-muted)]">{day(v.effective_from)}</span>
                      <StatusTag status={v.status} />
                    </a>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
        {filling && <CompleteDialog d={d} onClose={() => setFilling(false)} />}
      </PageBody>
    </>
  );
}

function SourceListWrap({ sources }: { sources: Source[] }): React.JSX.Element {
  return (
    <ol className="flex flex-col divide-y divide-[var(--ro-hair)]">
      {sources.map((s, i) => (
        <li key={i} className="grid grid-cols-[30px_minmax(0,1fr)] gap-1.5 py-1.5 text-[12px]">
          <span className="ro-mono text-[11px] text-[var(--ro-faint)]">[{i + 1}]</span>
          <span className="min-w-0">
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer" className="ro-focus ro-wrap rounded hover:underline">
                {s.title}
              </a>
            ) : (
              <span className="ro-wrap">{s.title}</span>
            )}
            {s.retrieved !== '' && <span className="ms-1.5 text-[11px] text-[var(--ro-muted)]">{t('packs.retrieved_on', { d: s.retrieved })}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
