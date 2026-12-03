/**
 * Payouts: what each platform took and paid, as a chart (gross, commission
 * and net by channel over a period) over the statements imported. Import a
 * statement (CSV, its columns matched once), see each line against its order
 * and the commission the channel's rate expects, dispute a line, and ask your
 * AI agent to reconcile the rest.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Flag, Sparkle, Wallet } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AgentAskStatus } from '../../components/agent.tsx';
import { Bars, C, Legend } from '../../components/reports/charts.tsx';
import { Button, DateRange, Dialog, Empty, Field, FileDrop, Input, Loading, Money, Panel, Select, Sheet, SheetHeader, Tag } from '../../components/ui.tsx';
import type { ChannelList, Payout, PayoutLine, PayoutSummary } from '../../components/channels/types.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { addDays, fmtDay, fmtRange, today } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { setQuery } from '../../lib/router.ts';

const READS = ['channel_payouts', 'channel_orders', 'channels'];
const FIELDS = ['order', 'day', 'gross', 'commission', 'fees', 'net'] as const;

interface Preview {
  channel: string;
  header: string[];
  sample: string[][];
  lines: number;
  mapping: Record<string, string>;
}

function ImportDialog({ data, onClose }: { data: ChannelList; onClose: () => void }): React.JSX.Element {
  const chans = data.channels.filter((c) => c.kind !== 'qr');
  const [channel, setChannel] = useState(chans[0]?.id ?? '');
  const [csv, setCsv] = useState('');
  const [file, setFile] = useState('');
  const [prev, setPrev] = useState<Preview | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [fmt, setFmt] = useState('ymd');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async (text: string, name: string): Promise<void> => {
    setError('');
    setCsv(text);
    setFile(name);
    try {
      const p = await op<Preview>('payouts.preview', { channel, csv: text }, { quiet: true });
      setPrev(p);
      setMap(p.mapping);
    } catch (err) {
      setPrev(null);
      setError(errMessage(err));
    }
  };
  const submit = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      const mapping: Record<string, string> = { date_format: fmt };
      for (const f of FIELDS) if ((map[f] ?? '') !== '') mapping[f] = map[f] ?? '';
      const r = await op<Payout>('payouts.import', { channel, csv, mapping, filename: file }, { quiet: true });
      changed(...READS);
      onClose();
      setQuery({ payout: r.id });
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('ch.pay.import')}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>{t('ch.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={prev === null || (map['order'] ?? '') === '' || ((map['gross'] ?? '') === '' && (map['net'] ?? '') === '')} onClick={() => void submit()}>
            {prev !== null ? t('ch.pay.import_n', { n: prev.lines }) : t('ch.pay.import')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('ch.keyin.channel')}>
          <Select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label={t('ch.keyin.channel')}>
            {chans.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <FileDrop accept=".csv,text/csv,text/plain" label={file !== '' ? file : t('ch.pay.drop')} onFiles={(fs) => void (fs[0] ? fs[0].text().then((x) => load(x, fs[0]?.name ?? 'statement.csv')) : Promise.resolve())} />
        {prev !== null && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {FIELDS.map((f) => (
                <Field key={f} label={t('ch.pay.col.' + f)} optional={f !== 'order'}>
                  <Select value={map[f] ?? ''} onChange={(e) => setMap({ ...map, [f]: e.target.value })} aria-label={t('ch.pay.col.' + f)}>
                    <option value="">{t('ch.pay.none')}</option>
                    {prev.header.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
              <Field label={t('ch.pay.date_format')}>
                <Select value={fmt} onChange={(e) => setFmt(e.target.value)} aria-label={t('ch.pay.date_format')}>
                  <option value="ymd">{t('ch.pay.ymd')}</option>
                  <option value="dmy">{t('ch.pay.dmy')}</option>
                  <option value="mdy">{t('ch.pay.mdy')}</option>
                </Select>
              </Field>
            </div>
            <div className="ro-scroll overflow-x-auto rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)]">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="bg-[var(--ro-sunk)]">
                    {prev.header.map((h) => (
                      <th key={h} className="ro-label whitespace-nowrap px-2 py-1.5 text-start">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {prev.sample.map((r, i) => (
                    <tr key={i} className="border-t border-[var(--ro-hair)]">
                      {r.map((c, j) => (
                        <td key={j} className="ro-mono whitespace-nowrap px-2 py-1">
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {error !== '' && (
          <p role="alert" className="ro-wrap text-[12px] text-[var(--ro-bad)]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function DisputeDialog({ payout, line, onClose }: { payout: Payout; line: PayoutLine; onClose: () => void }): React.JSX.Element {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('ch.pay.dispute_title', { ref: line.order_ref })}
      footer={
        <>
          <Button onClick={onClose}>{t('ch.cancel')}</Button>
          <Button
            variant="primary"
            icon={Flag}
            busy={busy}
            disabled={reason.trim() === ''}
            onClick={() => {
              setBusy(true);
              void op('payouts.dispute', { payout: payout.id, line: line.i, reason: reason.trim() })
                .then(() => {
                  changed(...READS);
                  onClose();
                })
                .finally(() => setBusy(false));
            }}
          >
            {t('ch.pay.dispute')}
          </Button>
        </>
      }
    >
      <Field label={t('ch.pay.reason')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus aria-label={t('ch.pay.reason')} />
      </Field>
    </Dialog>
  );
}

function PayoutSheet({ id, onClose }: { id: string; onClose: () => void }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'channels', 'edit');
  const live = useOp<Payout>('payouts.get', { payout: id }, READS, { minGap: 1000 });
  const p = live.data;
  const [dispute, setDispute] = useState<PayoutLine | null>(null);
  const [only, setOnly] = useState(true);
  const lines = (p?.lines ?? []).filter((l) => !only || l.flag !== '' || (p?.disputes ?? []).some((d) => d.line === l.i));
  return (
    <Sheet open onClose={onClose} width={760} label={t('ch.pay.title')}>
      <SheetHeader
        title={p !== null ? p.channel_name + ' . ' + fmtRange(p.period_from, p.period_to) : t('ch.pay.title')}
        onClose={onClose}
        actions={
          p !== null && edit && p.status === 'imported' ? (
            <>
              <Button variant="agent" icon={Sparkle} disabled={p.agent !== null && p.agent.open} onClick={() => void op('payouts.reconcile', { payout: p.id }).then(() => changed(...READS))}>
                {t('ch.pay.reconcile')}
              </Button>
              <Button icon={Check} onClick={() => void op('payouts.finish', { payout: p.id }).then(() => changed(...READS))}>
                {t('ch.pay.finish')}
              </Button>
            </>
          ) : undefined
        }
      />
      <div className="ro-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {p === null ? (
          <Loading />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['gross', p.gross_minor],
                ['commission', p.commission_minor + p.fees_minor],
                ['expected', p.expected_commission_minor],
                ['net', p.net_minor],
              ].map(([k, v]) => (
                <div key={k as string} className="ro-panel flex flex-col gap-1 p-3">
                  <span className="ro-label">{t('ch.pay.k.' + (k as string))}</span>
                  <Money minor={v as number} currency={p.currency} className={cn('text-[18px] font-semibold', k === 'commission' && p.diff_minor > 0 && 'text-[var(--ro-bad)]')} />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <Tag tone={p.status === 'reconciled' ? 'good' : p.status === 'disputed' ? 'bad' : 'neutral'}>{t('ch.pay.status.' + p.status)}</Tag>
              <span className="text-[var(--ro-ink-2)]">{t('ch.pay.matched', { n: p.matched, total: p.lines_count })}</span>
              {p.flagged > 0 && <span className="text-[var(--ro-bad)]">{t('ch.pay.flagged', { n: p.flagged })}</span>}
              <AgentAskStatus ask={p.agent} reads={READS} collection="channel_payouts" canRetry={edit} />
              <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setOnly((v) => !v)}>
                {only ? t('ch.pay.show_all') : t('ch.pay.show_flagged')}
              </Button>
            </div>
            {p.note !== '' && <p className="ro-wrap text-[13px] text-[var(--ro-ink-2)]">{p.note}</p>}
            {lines.length === 0 ? (
              <Empty icon={Check} title={t('ch.pay.all_clear')} />
            ) : (
              <div className="ro-scroll overflow-x-auto">
                <table className="w-full min-w-[620px] text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--ro-line)]">
                      {['order', 'day', 'gross', 'commission', 'expected', 'net', ''].map((h) => (
                        <th key={h} className={cn('ro-label px-2 py-2 text-start', ['gross', 'commission', 'expected', 'net'].includes(h) && 'text-end')}>
                          {h !== '' ? t('ch.pay.k.' + h) : ''}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => {
                      const d = p.disputes.find((x) => x.line === l.i);
                      return (
                        <tr key={l.i} className="border-b border-[var(--ro-hair)] align-top">
                          <td className="px-2 py-2">
                            <span className="ro-mono">{l.order_ref}</span>
                            {l.flag !== '' && (
                              <span className="ms-2 inline-flex items-center gap-1 text-[12px] text-[var(--ro-bad)]">
                                <AlertTriangle size={12} aria-hidden />
                                {t('ch.pay.flag.' + l.flag)}
                              </span>
                            )}
                            {d !== undefined && <span className="ro-wrap block text-[12px] text-[var(--ro-warn)]">{t('ch.pay.disputed', { reason: d.reason })}</span>}
                            {l.note !== '' && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{l.note}</span>}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2">{l.day !== '' ? fmtDay(l.day) : ''}</td>
                          <td className="px-2 py-2 text-end">
                            <Money minor={l.gross_minor} currency={p.currency} />
                          </td>
                          <td className="px-2 py-2 text-end">
                            <Money minor={l.commission_minor + l.fees_minor} currency={p.currency} />
                          </td>
                          <td className={cn('px-2 py-2 text-end', (l.diff_minor ?? 0) !== 0 && l.flag === 'commission' && 'text-[var(--ro-bad)]')}>
                            <Money minor={l.expected_commission_minor ?? 0} currency={p.currency} />
                          </td>
                          <td className="px-2 py-2 text-end">
                            <Money minor={l.net_minor} currency={p.currency} />
                          </td>
                          <td className="px-2 py-2 text-end">
                            {edit && d === undefined && (
                              <Button size="sm" icon={Flag} onClick={() => setDispute(l)}>
                                {t('ch.pay.dispute')}
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      {dispute !== null && p !== null && <DisputeDialog payout={p} line={dispute} onClose={() => setDispute(null)} />}
    </Sheet>
  );
}

export function PayoutsTab({ data, importing, query }: { data: ChannelList; importing: number; query: URLSearchParams }): React.JSX.Element {
  const [range, setRange] = useState(() => ({ from: addDays(today(), -29), to: today() }));
  const [dialog, setDialog] = useState(false);
  const sum = useOp<PayoutSummary>('payouts.summary', { outlet: data.outlet.id, from: range.from, to: range.to }, READS, { keep: true });
  const list = useOp<{ payouts: Payout[]; currency: string }>('payouts.list', { outlet: data.outlet.id }, READS, { keep: true });
  const open = query.get('payout') ?? '';
  useEffect(() => {
    if (importing > 0) setDialog(true);
  }, [importing]);
  const s = sum.data;
  const cur = data.outlet.currency;
  const rows = useMemo(() => (s?.channels ?? []).filter((c) => c.gross_minor > 0), [s]);
  return (
    <div className="flex flex-col gap-4">
      <Panel
        index="01"
        label={t('ch.pay.by_channel')}
        aside={<DateRange from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} label={t('ch.pay.period')} />}
      >
        {s === null ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty icon={Wallet} title={t('ch.pay.no_data')} />
        ) : (
          <div className="flex flex-col gap-2">
            <Legend
              items={[
                { label: t('ch.pay.k.net'), color: C.lh },
                { label: t('ch.pay.k.commission'), color: C.ink2 },
                { label: t('ch.pay.k.expected_net'), color: C.ink, line: true, dashed: true },
              ]}
            />
            <Bars
              labels={rows.map((r) => r.name)}
              series={[
                { key: 'net', label: t('ch.pay.k.net'), color: C.lh, values: rows.map((r) => Math.max(0, r.gross_minor - r.commission_minor - r.fees_minor)) },
                { key: 'commission', label: t('ch.pay.k.commission'), color: C.ink2, values: rows.map((r) => r.commission_minor + r.fees_minor) },
              ]}
              line={{ key: 'expected', label: t('ch.pay.k.expected_net'), color: C.ink, dashed: true, values: rows.map((r) => r.gross_minor - Math.round((r.gross_minor * r.commission_bp) / 10000)) }}
              tipTitle={(i) => {
                const r = rows[i];
                if (r === undefined) return '';
                const parts = [r.name, t('ch.pay.k.gross') + ' ' + formatMoney(r.gross_minor, cur)];
                if (r.orders > 0) parts.push(t('ch.pay.k.platform_paid') + ' ' + formatMoney(r.platform_paid_minor, cur));
                if (r.paid_here_minor > 0) parts.push(t('ch.pay.k.paid_here') + ' ' + formatMoney(r.paid_here_minor, cur));
                return parts.join(' . ');
              }}
              format={(v) => formatMoney(v, cur)}
              tickFormat={(v) => formatMoney(v, cur, { compact: true })}
              label={t('ch.pay.by_channel')}
              height={220}
            />
          </div>
        )}
      </Panel>
      <Panel index="02" label={t('ch.pay.statements')} flush>
        {list.data === null ? (
          <Loading />
        ) : list.data.payouts.length === 0 ? (
          <Empty icon={Wallet} title={t('ch.pay.none')} />
        ) : (
          <ul className="flex flex-col">
            {list.data.payouts.map((p) => (
              <li key={p.id} className="border-t border-[var(--ro-hair)] first:border-t-0">
                <button type="button" onClick={() => setQuery({ payout: p.id })} className="ro-focus grid w-full min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3.5 py-3 text-start transition-colors hover:bg-[var(--ro-hover)] md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto_auto_auto]">
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">{p.channel_name}</span>
                    <span className="block truncate text-[12px] text-[var(--ro-muted)]">{fmtRange(p.period_from, p.period_to)}</span>
                  </span>
                  <span className="text-[12px] text-[var(--ro-ink-2)] max-md:col-start-1">
                    {t('ch.pay.matched', { n: p.matched, total: p.lines_count })}
                    {p.flagged > 0 && <span className="ms-2 text-[var(--ro-bad)]">{t('ch.pay.flagged', { n: p.flagged })}</span>}
                  </span>
                  <span className="ro-num text-[12px] text-[var(--ro-muted)] max-md:hidden">{t('ch.pay.gross_v', { v: formatMoney(p.gross_minor, p.currency) })}</span>
                  <span className="ro-num text-[13px] font-semibold max-md:col-start-2 max-md:row-start-1">{t('ch.pay.net_v', { v: formatMoney(p.net_minor, p.currency) })}</span>
                  <Tag tone={p.status === 'reconciled' ? 'good' : p.status === 'disputed' ? 'bad' : 'neutral'} className="max-md:col-start-2 max-md:row-start-2 max-md:justify-self-end">
                    {t('ch.pay.status.' + p.status)}
                  </Tag>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {dialog && <ImportDialog data={data} onClose={() => setDialog(false)} />}
      {open !== '' && <PayoutSheet id={open} onClose={() => setQuery({ payout: null })} />}
    </div>
  );
}
