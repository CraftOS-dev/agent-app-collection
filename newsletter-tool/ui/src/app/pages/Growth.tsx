/**
 * Growth: the signup page and its embed code (with the form's words edited
 * beside a live preview), confirm by email, the welcome email, where
 * subscribers come from, and the web archive.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, ExternalLink, Globe, Hand, PenLine } from 'lucide-react';
import { cn } from '../../kit/index.ts';
import { HBars } from '../components/charts.tsx';
import { CopyButton } from '../components/growth/Copy.tsx';
import { FONT_STACK } from '../components/settings/look.ts';
import { MenuButton } from '../components/Sidebar.tsx';
import { TagField } from '../components/subscribers/shared.tsx';
import { Button, Chip, Field, IconButton, Input, Notice, PageHeader, Panel, Row, Segmented, Skeleton, Textarea, Toggle } from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import { count, SOURCE_WORD, when } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { href, navigate } from '../lib/router.ts';
import { subjectOf } from '../lib/text.ts';
import type { Design, FormSettings, Growth, Settings } from '../lib/types.ts';

function SavedMark({ at }: { at: number }): React.JSX.Element {
  return (
    <span aria-live="polite" className={cn('flex items-center gap-1 text-[12px] font-normal normal-case tracking-normal text-[var(--nl-muted)] transition-opacity duration-300', at > 0 ? 'opacity-100' : 'opacity-0')}>
      <Check size={12} aria-hidden />
      Saved
    </span>
  );
}

/** Saves after a pause in typing; shows "Saved" for a moment. */
function useSaved(): [number, () => void] {
  const [at, setAt] = useState(0);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (t.current !== null) clearTimeout(t.current);
  }, []);
  return [
    at,
    () => {
      setAt(Date.now());
      if (t.current !== null) clearTimeout(t.current);
      t.current = setTimeout(() => setAt(0), 1800);
    },
  ];
}

export function GrowthPage(): React.JSX.Element {
  const g = useLive(() => api.growth(), [], { minGap: 1500 });
  const st = useLive(() => api.settings(), [], { minGap: 1500 });
  const tags = useLive(() => api.tags(), [], { minGap: 3000 });
  const data = g.data;
  const settings = st.data?.settings ?? null;

  const save = (p: Parameters<typeof api.saveSettings>[0]): void => {
    void api
      .saveSettings(p)
      .then(() => g.reload())
      .catch(() => g.reload());
  };

  return (
    <div className="flex flex-col">
      <PageHeader title="Growth" back={<MenuButton />} />
      <div className="px-6 pb-8 max-md:px-4">
        {data === null || settings === null ? (
          <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-1">
            <div className="nl-panel col-span-2 h-[420px] p-4 max-lg:col-span-1">
              <Skeleton rows={8} />
            </div>
            <div className="flex flex-col gap-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="nl-panel p-4">
                  <Skeleton rows={3} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 items-start gap-4 max-lg:grid-cols-1">
            <SignupPanel data={data} settings={settings} tags={tags.data?.tags ?? []} onSaved={() => g.reload()} />
            <div className="flex flex-col gap-4">
              <Panel title="Confirm by email">
                <Row label="Ask new signups to confirm" help="People must click a link in an email before they get issues. Stops fake and mistyped signups.">
                  <Toggle checked={data.double_opt_in && data.can_confirm} disabled={!data.can_confirm} label="Ask new signups to confirm" onChange={(v) => save({ double_opt_in: v })} />
                </Row>
                {!data.can_confirm && (
                  <a href={href('settings', { tab: !data.public_ok ? 'public' : 'sending' })} className="-mt-0.5 block pb-1 text-[12.5px] font-medium text-[var(--nl-ink-2)] underline-offset-2 hover:underline">
                    {!data.public_ok ? 'Needs a web address' : 'Needs the app to send itself'}
                  </a>
                )}
                <div className="mt-1 border-t border-[var(--nl-hair)] pt-2.5 text-[13px]">
                  {data.pending > 0 ? (
                    <a href={href('subscribers', { status: 'pending' })} className="font-medium hover:underline">
                      {count(data.pending, 'person', 'people')} waiting to confirm
                    </a>
                  ) : (
                    <span className="text-[var(--nl-muted)]">Nobody waiting to confirm</span>
                  )}
                </div>
              </Panel>

              <Panel title="Welcome email">
                <Row label="Send to new subscribers">
                  <Toggle checked={data.welcome_on} label="Send the welcome email to new subscribers" onChange={(v) => save({ welcome_on: v })} />
                </Row>
                <div className="mt-1 flex items-center gap-3 border-t border-[var(--nl-hair)] pt-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--nl-radius-sm)] bg-[var(--nl-sunken)] text-[var(--nl-muted)]">
                    <Hand size={15} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{data.welcome !== null ? subjectOf(data.welcome.subject.replace(/\{newsletter\}/g, settings.newsletter_name || 'your newsletter')) : 'Not written yet'}</div>
                    <div className="truncate text-[12px] text-[var(--nl-muted)]">{data.welcome !== null ? `Sent to ${count(data.welcome.sent, 'person', 'people')}` : 'Not sent yet'}</div>
                  </div>
                  <Button
                    size="sm"
                    icon={PenLine}
                    onClick={() => {
                      void api
                        .welcome()
                        .then((r) => navigate('issue', { id: r.issue.id }))
                        .catch(() => undefined);
                    }}
                  >
                    Edit
                  </Button>
                </div>
              </Panel>

              <Panel title="Where subscribers came from, all time">
                {data.sources.filter((s) => s.people > 0).length === 0 ? (
                  <div className="text-[13px] text-[var(--nl-muted)]">Nobody on the list yet</div>
                ) : (
                  <HBars items={data.sources.filter((s) => s.people > 0).map((s) => ({ label: SOURCE_WORD[s.source] ?? s.source, value: s.people }))} noun={['person', 'people']} />
                )}
                <div className="mt-3 border-t border-[var(--nl-hair)] pt-2.5 text-[12.5px] text-[var(--nl-ink-2)]">
                  New from the signup form, 30 days: <span className="nl-num font-semibold text-[var(--nl-ink)]">{count(data.signups_30d, 'person', 'people')}</span>
                </div>
              </Panel>

              {data.public_ok && (
                <Panel title="Web archive">
                  <LinkRow url={data.archive_url} />
                </Panel>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LinkRow({ url }: { url: string }): React.JSX.Element {
  return (
    <div className="flex items-center gap-1 rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] bg-[var(--nl-page)] py-0.5 pl-2.5 pr-1">
      <Globe size={14} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
      <a href={url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate px-1 text-[13px] hover:underline">
        {url.replace(/^https:\/\//, '')}
      </a>
      <CopyButton text={url} label="Copy the link" icon />
      <IconButton icon={ExternalLink} label="Open" onClick={() => window.open(url, '_blank', 'noopener')} />
    </div>
  );
}

function SignupPanel({ data, settings, tags, onSaved }: { data: Growth; settings: Settings; tags: { name: string; count: number }[]; onSaved: () => void }): React.JSX.Element {
  const [form, setForm] = useState<FormSettings>(data.form);
  const dirty = useRef(false);
  const [savedAt, mark] = useSaved();
  const [showCode, setShowCode] = useState(false);
  const sig = JSON.stringify(data.form);
  useEffect(() => {
    if (!dirty.current) setForm(JSON.parse(sig) as FormSettings);
  }, [sig]);
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => {
      dirty.current = false;
      void api
        .saveSettings({ form })
        .then(() => {
          mark();
          onSaved();
        })
        .catch(() => undefined);
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);
  const change = (p: Partial<FormSettings>): void => {
    dirty.current = true;
    setForm((f) => ({ ...f, ...p }));
  };
  const name = settings.newsletter_name || settings.sender_name;
  return (
    <Panel title="Signup page" action={<SavedMark at={savedAt} />} className="col-span-2 max-lg:col-span-1">
      <div className="flex flex-col gap-4">
        {data.public_ok ? (
          <div className="flex flex-col gap-3">
            {data.address_changed_at !== '' && (
              <Notice
                tone="amber"
                icon={CircleAlert}
                action={
                  <Button size="sm" onClick={() => void api.addressChangeSeen().then(onSaved)}>
                    OK
                  </Button>
                }
              >
                New address since {when(data.address_changed_at)}. Share the new page link.
              </Notice>
            )}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Page link</span>
                {data.public_temporary && <Chip title="A free address from Cloudflare. It changes when this computer restarts.">Temporary</Chip>}
              </div>
              <LinkRow url={data.signup_url} />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="flex-1 text-[12px] font-medium text-[var(--nl-ink-2)]">Form for your website</span>
                <button type="button" onClick={() => setShowCode((v) => !v)} aria-expanded={showCode} className="nl-focus text-[12.5px] font-medium text-[var(--nl-ink-2)] underline-offset-2 hover:text-[var(--nl-ink)] hover:underline">
                  {showCode ? 'Hide code' : 'Show code'}
                </button>
                <CopyButton text={data.embed} label="Copy code" />
              </div>
              {showCode && <pre className="nl-in nl-scroll max-h-[124px] overflow-auto whitespace-pre-wrap break-all rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] bg-[var(--nl-sunken)] px-3 py-2 font-mono text-[11.5px] leading-[17px] text-[var(--nl-ink-2)]">{data.embed}</pre>}
            </div>
          </div>
        ) : (
          <Notice
            tone="neutral"
            icon={Globe}
            action={
              <a href={href('settings', { tab: 'public' })} className="shrink-0 text-[12.5px] font-semibold underline">
                Set it up
              </a>
            }
          >
            The signup page needs a web address
          </Notice>
        )}

        <div className="grid grid-cols-2 gap-5 border-t border-[var(--nl-hair)] pt-4 max-md:grid-cols-1">
          <div className="flex flex-col gap-3">
            <Field label="Heading">
              <Input value={form.heading} placeholder={`Subscribe to ${name || 'our newsletter'}`} onChange={(e) => change({ heading: e.target.value })} />
            </Field>
            <Field label="Intro text">
              <Textarea minRows={2} value={form.text} placeholder={settings.about || 'A line about what they will get'} onChange={(e) => change({ text: e.target.value })} />
            </Field>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
              <Field label="Button label">
                <Input value={form.button} placeholder="Subscribe" onChange={(e) => change({ button: e.target.value })} />
              </Field>
              <label className="flex h-8 cursor-pointer items-center gap-2 text-[13px]">
                <Toggle checked={form.ask_name} label="Ask for first name" onChange={(v) => change({ ask_name: v })} />
                Ask for first name
              </label>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Tags new signups get</span>
              <TagField value={form.tags} onChange={(v) => change({ tags: v })} suggestions={tags} label="Tags new signups get" placeholder="Optional" />
            </div>
            <Field label="Thank-you message, confirm by email on">
              <Input value={form.success} onChange={(e) => change({ success: e.target.value })} />
            </Field>
            <Field label="Thank-you message, confirm by email off">
              <Input value={form.success_direct} onChange={(e) => change({ success_direct: e.target.value })} />
            </Field>
          </div>
          <FormPreview form={form} brand={settings.brand} name={name} about={settings.about} confirm={data.double_opt_in && data.can_confirm} />
        </div>
      </div>
    </Panel>
  );
}

function FormPreview({ form, brand, name, about, confirm }: { form: FormSettings; brand: Design; name: string; about: string; confirm: boolean }): React.JSX.Element {
  const [view, setView] = useState<'form' | 'thanks'>('form');
  const font = FONT_STACK[brand.font] ?? FONT_STACK.sans;
  const inputStyle: React.CSSProperties = { width: '100%', padding: '8px 10px', border: '1px solid rgba(0,0,0,.18)', borderRadius: Math.min(brand.radius, 10), background: '#fff', color: '#111', font: 'inherit', fontSize: 13 };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[12px] font-medium text-[var(--nl-ink-2)]">Preview</span>
        <Segmented
          size="sm"
          label="Preview"
          value={view}
          onChange={setView}
          options={[
            { value: 'form', label: 'Form' },
            { value: 'thanks', label: 'Thank you' },
          ]}
        />
      </div>
      <div className="flex flex-1 flex-col justify-center overflow-hidden rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] px-5 py-6" style={{ background: brand.background, color: brand.text, fontFamily: font, fontSize: 14, lineHeight: 1.55 }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: brand.heading, textAlign: 'center', marginBottom: 12 }}>{name || 'Newsletter'}</div>
        <div key={view} className="nl-in" style={{ background: brand.content, borderRadius: brand.radius, padding: 20, boxShadow: '0 1px 2px rgba(0,0,0,.06)' }}>
          {view === 'form' ? (
            <>
              <div style={{ fontSize: 18, lineHeight: 1.25, fontWeight: 700, color: brand.heading, margin: '0 0 8px', overflowWrap: 'anywhere' }}>{form.heading || `Subscribe to ${name || 'our newsletter'}`}</div>
              {(form.text || about) !== '' && <div style={{ margin: '0 0 10px', overflowWrap: 'anywhere' }}>{form.text || about}</div>}
              <div style={{ fontSize: 12.5, fontWeight: 600, margin: '10px 0 4px' }}>Email</div>
              <div style={inputStyle}>&nbsp;</div>
              {form.ask_name && (
                <>
                  <div style={{ fontSize: 12.5, fontWeight: 600, margin: '10px 0 4px' }}>First name</div>
                  <div style={inputStyle}>&nbsp;</div>
                </>
              )}
              <div style={{ display: 'inline-block', marginTop: 14, padding: '9px 18px', borderRadius: Math.min(brand.radius, 24), background: brand.button, color: brand.button_text, fontWeight: 600, fontSize: 13.5 }}>{form.button || 'Subscribe'}</div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 18, lineHeight: 1.25, fontWeight: 700, color: brand.heading, margin: '0 0 8px' }}>{confirm ? 'Check your inbox' : 'You are subscribed'}</div>
              <div style={{ overflowWrap: 'anywhere' }}>{confirm ? form.success : form.success_direct}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
