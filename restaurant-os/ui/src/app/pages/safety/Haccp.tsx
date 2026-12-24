/**
 * The HACCP plan: the process steps of this kitchen with their hazards and,
 * for each critical control point, the limit, monitoring, corrective action,
 * verification and records. "Draft with agent" asks your AI agent once for a
 * draft (it reads the country rules, recipes and storage); the standard
 * steps are a plain-code start. A manager reads the draft, fills what is
 * missing and activates it with their approval PIN.
 */
import { useState } from 'react';
import { BookCheck, Ellipsis, ListRestart, Pencil, Plus, Printer, ShieldCheck, Sparkle, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { fmtDateTime } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { AgentAskStatus } from '../../components/agent.tsx';
import type { AgentAsk } from '../../components/agent.tsx';
import { Button, Checkbox, Dialog, Empty, Field, IconButton, Input, LoadError, Loading, Menu, MenuItem, Notice, PageBody, PageHeader, Panel, Segmented, Select, Tag, Textarea, confirmAsk } from '../../components/ui.tsx';
import type { Hazard, Plan, Step } from '../../components/safety/types.ts';

const READ = ['haccp_plans', 'safety_outlets'];
const HAZARDS: Hazard['kind'][] = ['biological', 'chemical', 'physical', 'allergen'];
const FIELDS: (keyof Pick<Step, 'limit' | 'monitoring' | 'corrective' | 'verification' | 'records'>)[] = ['limit', 'monitoring', 'corrective', 'verification', 'records'];

interface HaccpAnswer {
  outlet: string;
  outlet_name: string;
  active: Plan | null;
  draft: Plan | null;
  ask: AgentAsk | null;
  versions: number;
}

function StepEditor({ step, onSave, onClose }: { step: Step; onSave: (s: Step) => Promise<void>; onClose: () => void }): React.JSX.Element {
  const [s, setS] = useState<Step>(step);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<Step>): void => setS((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onClose={onClose}
      title={step.step !== '' ? step.step : t('safety.haccp.new_step')}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={s.step.trim() === '' || s.hazards.some((h) => h.text.trim() === '')}
            onClick={() => {
              setBusy(true);
              setError(null);
              onSave(s)
                .then(onClose)
                .catch((err: unknown) => setError(errMessage(err)))
                .finally(() => setBusy(false));
            }}
          >
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('safety.haccp.step')} className="min-w-0 flex-1">
            <Input value={s.step} onChange={(e) => set({ step: e.target.value })} maxLength={120} aria-label={t('safety.haccp.step')} />
          </Field>
          <Checkbox checked={s.ccp} onChange={(v) => set({ ccp: v })} label={t('safety.haccp.ccp_long')} />
        </div>
        <Field label={t('safety.haccp.hazards')}>
          <ul className="flex flex-col gap-2">
            {s.hazards.map((h, i) => (
              <li key={i} className="flex items-center gap-2">
                <Select value={h.kind} onChange={(e) => set({ hazards: s.hazards.map((x, j) => (j === i ? { ...x, kind: e.target.value as Hazard['kind'] } : x)) })} aria-label={t('safety.haccp.hazard_kind')} className="w-36 shrink-0">
                  {HAZARDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`safety.hz.${k}`)}
                    </option>
                  ))}
                </Select>
                <Input value={h.text} onChange={(e) => set({ hazards: s.hazards.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} maxLength={300} aria-label={t('safety.haccp.hazard')} className="min-w-0 flex-1" />
                <IconButton icon={Trash2} label={t('safety.cl.remove')} tone="danger" onClick={() => set({ hazards: s.hazards.filter((_, j) => j !== i) })} />
              </li>
            ))}
          </ul>
          <div>
            <Button size="sm" icon={Plus} onClick={() => set({ hazards: [...s.hazards, { kind: 'biological', text: '' }] })}>
              {t('safety.haccp.add_hazard')}
            </Button>
          </div>
        </Field>
        {FIELDS.map((f) => (
          <Field key={f} label={t(`safety.haccp.f.${f}`)} error={s.ccp && (f === 'limit' || f === 'monitoring' || f === 'corrective') && s[f].trim() === '' ? t('safety.haccp.needed') : undefined}>
            <Textarea value={s[f]} onChange={(e) => set({ [f]: e.target.value } as Partial<Step>)} maxLength={1000} minRows={f === 'limit' ? 1 : 2} aria-label={t(`safety.haccp.f.${f}`)} />
          </Field>
        ))}
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function StepCard({ s, n, gap, onEdit }: { s: Step; n: number; gap: string[]; onEdit?: (() => void) | undefined }): React.JSX.Element {
  return (
    <li className={cn('border-t border-[var(--ro-hair)] px-3.5 py-3 first:border-t-0', gap.length > 0 && 'bg-[var(--ro-bad-soft)]')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="ro-mono text-[12px] text-[var(--ro-faint)]">{String(n).padStart(2, '0')}</span>
        <span className="ro-wrap min-w-0 flex-1 text-[15px] font-semibold">{s.step}</span>
        {s.ccp && <Tag tone="warn">{t('safety.haccp.ccp_long')}</Tag>}
        {onEdit !== undefined && <IconButton icon={Pencil} label={t('safety.haccp.edit_step')} onClick={onEdit} />}
      </div>
      {s.hazards.length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {s.hazards.map((h, i) => (
            <li key={i} className="ro-wrap rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2 py-0.5 text-[12px]">
              <span className="ro-label me-1.5">{t(`safety.hz.${h.kind}`)}</span>
              {h.text}
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 md:grid-cols-2">
        {FIELDS.map((f) =>
          s[f] === '' && !(s.ccp && gap.includes(f)) ? null : (
            <div key={f} className="min-w-0">
              <dt className="ro-label">{t(`safety.haccp.f.${f}`)}</dt>
              <dd className={cn('ro-wrap text-[13px]', s[f] === '' && 'flex items-center gap-1 text-[var(--ro-bad)]')}>
                {s[f] === '' ? (
                  <>
                    <TriangleAlert size={12} aria-hidden />
                    {t('safety.haccp.needed')}
                  </>
                ) : (
                  s[f]
                )}
              </dd>
            </div>
          ),
        )}
      </dl>
    </li>
  );
}

export function HaccpPage(): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const full = can(who, 'safety', 'full');
  const live = useOp<HaccpAnswer>('haccp.get', { outlet }, READ, { keep: true });
  const [tab, setTab] = useState<'active' | 'draft' | ''>('');
  const [edit, setEdit] = useState<{ i: number; s: Step } | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const d = live.data;
  const view: 'active' | 'draft' = tab !== '' ? tab : d !== null && d.draft !== null && (d.active === null || full) ? 'draft' : 'active';
  const plan = d === null ? null : view === 'draft' ? d.draft : d.active;
  const saveDraft = async (points: Step[]): Promise<void> => {
    await op('haccp.save', { outlet, points }, { quiet: true });
    changed('haccp_plans');
  };
  const standard = async (): Promise<void> => {
    if (d?.draft !== null && d?.draft !== undefined && !(await confirmAsk(t('safety.haccp.replace_q'), t('safety.haccp.standard'), 'primary'))) return;
    setBusy('standard');
    try {
      await op('haccp.save', { outlet, standard: true });
      changed('haccp_plans');
      setTab('draft');
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const ask = async (): Promise<void> => {
    setBusy('ask');
    try {
      await op('haccp.draft', { outlet, note: note.trim() || undefined });
      changed('safety_outlets');
      setAsking(false);
      setNote('');
      toast.success(t('safety.haccp.asked'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const activate = async (): Promise<void> => {
    setBusy('activate');
    try {
      await op('haccp.activate', { outlet }, { pin: { title: t('safety.haccp.activate_q') } });
      changed('haccp_plans');
      setTab('active');
      toast.success(t('safety.haccp.activated'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  const discard = async (): Promise<void> => {
    if (!(await confirmAsk(t('safety.haccp.discard_q'), t('safety.haccp.discard')))) return;
    try {
      await op('haccp.discard', { outlet });
      changed('haccp_plans');
      setTab('');
    } catch {
      /* the toast says why */
    }
  };
  const draftReady = d !== null && d.draft !== null && d.draft.gaps.length === 0;
  const agentBusy = d?.ask?.open === true;
  return (
    <>
      <PageHeader title={t('safety.nav.haccp')}>
        {plan !== null && <IconButton icon={Printer} label={t('safety.haccp.print')} onClick={() => navigate('/print/safety/haccp', { plan: plan.id })} />}
        {full && d !== null && (
          <Menu icon={Ellipsis} label={t('ui.more')}>
            {(close) => (
              <>
                <MenuItem icon={ListRestart} onClick={() => (close(), void standard())}>
                  {t('safety.haccp.standard')}
                </MenuItem>
                {d.draft !== null && (
                  <MenuItem icon={Trash2} danger onClick={() => (close(), void discard())}>
                    {t('safety.haccp.discard')}
                  </MenuItem>
                )}
              </>
            )}
          </Menu>
        )}
        {full && d !== null && d.draft !== null ? (
          <Button variant="primary" icon={BookCheck} busy={busy === 'activate'} disabled={!draftReady} onClick={() => void activate()}>
            {t('safety.haccp.activate')}
          </Button>
        ) : full && d !== null ? (
          <Button variant="agent" icon={Sparkle} busy={busy === 'ask'} disabled={agentBusy} onClick={() => setAsking(true)}>
            {t('safety.haccp.draft_agent')}
          </Button>
        ) : null}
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
            {d.ask !== null && (d.ask.open || d.ask.unanswered) && <AgentAskStatus ask={d.ask} reads={READ} collection="safety_outlets" />}
            {d.active !== null && d.draft !== null && (
              <Segmented
                value={view}
                onChange={(v) => setTab(v)}
                label={t('safety.haccp.which')}
                options={[
                  { value: 'active', label: t('safety.haccp.active_v', { n: d.active.version }) },
                  { value: 'draft', label: t('safety.haccp.draft_v', { n: d.draft.version }) },
                ]}
              />
            )}
            {plan === null ? (
              <Panel>
                <Empty
                  icon={ShieldCheck}
                  title={t('safety.haccp.none')}
                  action={
                    full ? (
                      <Button icon={ListRestart} busy={busy === 'standard'} onClick={() => void standard()}>
                        {t('safety.haccp.standard')}
                      </Button>
                    ) : undefined
                  }
                />
              </Panel>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Tag tone={plan.status === 'active' ? 'good' : 'warn'}>{plan.status === 'active' ? t('safety.haccp.is_active') : t('safety.haccp.is_draft')}</Tag>
                  {plan.made_kind === 'agent' && (
                    <Tag tone="agent">
                      <Sparkle size={10} aria-hidden className="me-1" />
                      {t('safety.agent')}
                    </Tag>
                  )}
                  <span className="text-[12px] text-[var(--ro-muted)]">
                    {plan.status === 'active' ? t('safety.haccp.activated_by', { name: plan.activated_by, when: fmtDateTime(plan.activated_at) }) : t('safety.haccp.made_by', { name: plan.made_by, when: fmtDateTime(plan.updated) })}
                  </span>
                  <span className="ms-auto text-[12px] text-[var(--ro-muted)]">{[tn('safety.haccp.steps', plan.points.length), tn('safety.haccp.ccps', plan.points.filter((s) => s.ccp).length)].join(' · ')}</span>
                </div>
                {plan.note !== '' && <Notice tone={plan.made_kind === 'agent' ? 'agent' : 'neutral'}>{plan.note}</Notice>}
                {plan.status === 'draft' && plan.gaps.length > 0 && <Notice tone="bad">{tn('safety.haccp.gaps', plan.gaps.length)}</Notice>}
                <Panel flush>
                  <ol>
                    {plan.points.map((s, i) => (
                      <StepCard key={s.id} s={s} n={i + 1} gap={plan.gaps.find((g) => g.id === s.id)?.missing ?? []} onEdit={plan.status === 'draft' && full ? () => setEdit({ i, s }) : undefined} />
                    ))}
                  </ol>
                </Panel>
                {plan.status === 'draft' && full && (
                  <div>
                    <Button icon={Plus} onClick={() => setEdit({ i: plan.points.length, s: { id: '', step: '', ccp: false, hazards: [], limit: '', monitoring: '', corrective: '', verification: '', records: '' } })}>
                      {t('safety.haccp.add_step')}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </PageBody>
      {edit !== null && d !== null && d.draft !== null && (
        <StepEditor
          step={edit.s}
          onClose={() => setEdit(null)}
          onSave={(s) => {
            const pts = d.draft === null ? [] : d.draft.points.slice();
            if (edit.i >= pts.length) pts.push(s);
            else pts[edit.i] = s;
            return saveDraft(pts);
          }}
        />
      )}
      {asking && (
        <Dialog
          open
          onClose={() => setAsking(false)}
          title={t('safety.haccp.draft_agent')}
          width={480}
          footer={
            <>
              <Button onClick={() => setAsking(false)}>{t('ui.cancel')}</Button>
              <Button variant="agent" icon={Sparkle} busy={busy === 'ask'} onClick={() => void ask()}>
                {t('safety.haccp.ask')}
              </Button>
            </>
          }
        >
          <Field label={t('safety.haccp.ask_note')} optional>
            <Textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} minRows={3} aria-label={t('safety.haccp.ask_note')} placeholder={t('safety.haccp.ask_ph')} />
          </Field>
        </Dialog>
      )}
    </>
  );
}

