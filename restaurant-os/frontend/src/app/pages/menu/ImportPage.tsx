/**
 * One menu file your AI agent reads: its progress (asked, working, done or
 * not done, with Retry once a day passed unanswered), what it found, and
 * the draft items it made, to publish in one go or one by one, open in the
 * editor, or discard.
 */
import { useState } from 'react';
import { Check, FileText, Image as ImageIcon, MoreHorizontal, Pencil, Sheet as SheetIcon, Trash2 } from 'lucide-react';
import { Button, Checkbox, Empty, IconButton, LoadError, Loading, Menu, MenuItem, Money, Notice, PageBody, PageHeader, Panel, Tag, confirmAsk } from '../../components/ui.tsx';
import { AgentAskStatus } from '../../components/agent.tsx';
import { download, op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { ago } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { AgentDot } from './ItemsTab.tsx';
import { ItemSheet } from './ItemSheet.tsx';
import { MENU_READS } from './types.ts';
import type { ImportFull, MenuState } from './types.ts';
import { useOutlet } from '../../lib/auth.tsx';

const READS = ['menu_imports', 'menu_items', 'asks'];
const KIND_ICON = { photo: ImageIcon, pdf: FileText, sheet: SheetIcon } as const;

export function ImportPage({ params }: PageProps): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'menu', 'edit');
  const { id: outlet } = useOutlet();
  const id = params['id'] ?? '';
  const imp = useOp<ImportFull>('menu-imports.get', { import: id }, READS, { minGap: 1000 });
  const state = useOp<MenuState>('menu.state', { outlet }, MENU_READS, { keep: true, name: 'menu.state', minGap: 800 });
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  if (imp.error !== null && imp.data === null)
    return (
      <>
        <PageHeader title={t('menu.import.title')} back="#/menu" />
        <PageBody>
          <LoadError message={imp.error} onRetry={imp.reload} />
        </PageBody>
      </>
    );
  if (imp.data === null)
    return (
      <>
        <PageHeader title={t('menu.import.title')} back="#/menu" />
        <PageBody>
          <Loading />
        </PageBody>
      </>
    );
  const d = imp.data;
  const drafts = d.draft_items.filter((x) => x.status === 'draft');
  const Kind = KIND_ICON[d.kind] ?? FileText;
  const working = d.status === 'waiting' || d.status === 'working';

  const publish = async (ids: string[]): Promise<void> => {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const r = await op<{ count: number }>('items.publish', { items: ids });
      changed(...READS, ...MENU_READS);
      setPicked([]);
      toast.success(tn('menu.import.published', r.count));
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const discardItem = async (itemId: string, name: string): Promise<void> => {
    if (!(await confirmAsk(t('menu.delete_q', { name }), t('menu.delete')))) return;
    try {
      await op('items.delete', { item: itemId });
      changed(...READS, ...MENU_READS);
    } catch {
      /* the toast says why */
    }
  };
  const discardFile = async (): Promise<void> => {
    if (!(await confirmAsk(drafts.length > 0 ? tn('menu.import.discard_q', drafts.length, { name: d.filename }) : t('menu.import.discard_file_q', { name: d.filename }), t('menu.import.discard')))) return;
    try {
      await op('menu-imports.discard', { import: d.id });
      changed(...READS, ...MENU_READS);
      navigate('/menu');
    } catch {
      /* the toast says why */
    }
  };

  return (
    <>
      <PageHeader title={d.filename} back="#/menu">
        {edit && (
          <Menu icon={MoreHorizontal} label={t('ui.more')} width={220}>
            {(close) => (
              <>
                <MenuItem icon={Kind} onClick={() => (close(), void download('menu-imports.file', { import: d.id }, 'open', d.filename))}>
                  {t('menu.import.open_file')}
                </MenuItem>
                <MenuItem icon={Trash2} danger onClick={() => (close(), void discardFile())}>
                  {t('menu.import.discard')}
                </MenuItem>
              </>
            )}
          </Menu>
        )}
        {edit && drafts.length > 0 && (
          <Button variant="primary" icon={Check} busy={busy} onClick={() => void publish(drafts.map((x) => x.id))}>
            {tn('menu.import.publish_all', drafts.length)}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <div className="flex flex-col gap-4">
          <Panel index="01" label={t('menu.import.agent')}>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="inline-flex size-7 items-center justify-center rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] text-[var(--ro-ink-2)]">
                  <Kind size={15} aria-hidden />
                </span>
                {(d.ask === null || d.status === 'failed') && <Tag tone={d.status === 'done' ? 'good' : d.status === 'failed' ? 'bad' : 'agent'}>{t('menu.import.status.' + d.status)}</Tag>}
                <AgentAskStatus ask={d.ask} reads={READS} collection="menu_imports" canRetry={edit} />
                <span className="text-[12px] text-[var(--ro-muted)]">{[d.by_name, ago(d.created)].filter((x) => x !== '').join(' · ')}</span>
              </div>
              {d.note !== '' && <Notice>{d.note}</Notice>}
              {d.result.summary !== undefined && d.result.summary !== '' && <p className="ro-wrap text-[13px]">{d.result.summary}</p>}
              {d.result.reason !== undefined && d.result.reason !== '' && <Notice tone="bad">{d.result.reason}</Notice>}
            </div>
          </Panel>

          <Panel index="02" label={tn('menu.import.drafts', drafts.length)} aside={edit && picked.length > 0 ? <Button size="sm" icon={Check} busy={busy} onClick={() => void publish(picked)}>{tn('menu.import.publish_n', picked.length)}</Button> : undefined} flush>
            {d.draft_items.length === 0 ? (
              <Empty icon={working ? ImageIcon : FileText} title={working ? t('menu.import.reading', { file: d.filename }) : t('menu.import.no_drafts')} />
            ) : (
              <ul className="px-1.5 pb-1.5">
                {d.draft_items.map((x) => (
                  <li key={x.id} className="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--ro-radius-sm)] px-2 py-1.5 transition-colors hover:bg-[var(--ro-hover)]">
                    {edit && x.status === 'draft' && <Checkbox hideLabel checked={picked.includes(x.id)} onChange={(v) => setPicked((p) => (v ? [...p, x.id] : p.filter((y) => y !== x.id)))} label={x.name} />}
                    <span className="min-w-0 flex-1 basis-[12rem]">
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        {x.agent_made && <AgentDot />}
                        <span className="ro-wrap text-[13px] font-medium">{x.name}</span>
                        <span className="ro-wrap text-[12px] text-[var(--ro-muted)]">{x.category_name}</span>
                        {x.status !== 'draft' && <Tag tone={x.status === 'live' ? 'good' : 'faint'}>{t('menu.status.' + x.status)}</Tag>}
                      </span>
                      {(x.description !== '' || x.allergens.length > 0) && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{[x.description, x.allergens.map((a) => allergenName(a, state.data?.allergens.find((z) => z.code === a)?.name)).join(', ')].filter((y) => y !== '').join(' · ')}</span>}
                    </span>
                    <Money minor={x.price_minor} currency={d.currency} className="ro-mono ro-num ms-auto shrink-0 text-[13px]" />
                    {edit && (
                      <>
                        <IconButton icon={Pencil} label={t('menu.edit_item', { name: x.name })} onClick={() => setOpen(x.id)} />
                        {x.status === 'draft' && (
                          <>
                            <Button size="sm" onClick={() => void publish([x.id])}>
                              {t('menu.publish')}
                            </Button>
                            <IconButton icon={Trash2} tone="danger" label={t('menu.discard_item', { name: x.name })} onClick={() => void discardItem(x.id, x.name)} />
                          </>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </PageBody>
      {open !== null && state.data !== null && <ItemSheet key={open} id={open} state={state.data} edit={edit} category="" onClose={() => setOpen(null)} onOpen={(x) => setOpen(x)} />}
    </>
  );
}
