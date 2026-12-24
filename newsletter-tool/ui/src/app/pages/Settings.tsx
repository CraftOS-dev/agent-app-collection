/**
 * Settings: Sending (the channel), Sender (names, address, footer, time
 * zone), Brand (the look every issue starts from), Web address, Agent.
 * Everything saves as it changes.
 */
import { useMemo } from 'react';
import { AgentTab } from '../components/settings/Agent.tsx';
import { SavedMark, useAutosave } from '../components/settings/autosave.tsx';
import { BrandTab } from '../components/settings/Brand.tsx';
import { PublicTab } from '../components/settings/Public.tsx';
import { SendingTab } from '../components/settings/Sending.tsx';
import { MenuButton } from '../components/Sidebar.tsx';
import { Field, Help, Input, PageHeader, Panel, Select, Skeleton, Tabs, Textarea } from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import { zoneLabel } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { setQuery, useRoute } from '../lib/router.ts';
import type { Settings } from '../lib/types.ts';

type Tab = 'sending' | 'sender' | 'brand' | 'public' | 'agent';
const TABS: { value: Tab; label: string }[] = [
  { value: 'sending', label: 'Sending' },
  { value: 'sender', label: 'Sender' },
  { value: 'brand', label: 'Brand' },
  { value: 'public', label: 'Web address' },
  { value: 'agent', label: 'Agent' },
];

export function SettingsPage(): React.JSX.Element {
  const { query } = useRoute();
  const raw = query.get('tab') ?? 'sending';
  const tab: Tab = (TABS.some((t) => t.value === raw) ? raw : 'sending') as Tab;
  const st = useLive(() => api.settings(), [], { minGap: 1200 });
  const settings = st.data?.settings ?? null;
  return (
    <div className="flex flex-col">
      <PageHeader title="Settings" back={<MenuButton />}>
        <Tabs value={tab} onChange={(v) => setQuery('settings', { tab: v })} options={TABS} className="nl-tabs-scroll" />
      </PageHeader>
      <div className="px-6 pb-10 max-md:px-4">
        {settings === null ? (
          <div className="nl-panel max-w-[760px] p-4">
            <Skeleton rows={6} />
          </div>
        ) : tab === 'sending' ? (
          <div className="max-w-[760px]">
            <SendingTab senderEmail={settings.sender_email} />
          </div>
        ) : tab === 'sender' ? (
          <SenderTab settings={settings} onSaved={st.reload} />
        ) : tab === 'brand' ? (
          <BrandTab settings={settings} onSaved={st.reload} />
        ) : tab === 'public' ? (
          <PublicTab settings={settings} onSaved={st.reload} />
        ) : (
          <AgentTab settings={settings} onSaved={st.reload} />
        )}
      </div>
    </div>
  );
}

interface SenderFields {
  newsletter_name: string;
  sender_name: string;
  reply_to: string;
  org_name: string;
  org_address: string;
  footer_note: string;
  timezone: string;
}

const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

function zones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'];
  }
}

function SenderTab({ settings, onSaved }: { settings: Settings; onSaved: () => void }): React.JSX.Element {
  const browserZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', []);
  const server: SenderFields = {
    newsletter_name: settings.newsletter_name,
    sender_name: settings.sender_name,
    reply_to: settings.reply_to,
    org_name: settings.org_name,
    org_address: settings.org_address,
    footer_note: settings.footer_note,
    timezone: settings.timezone,
  };
  const auto = useAutosave<SenderFields>(server, (changes) => api.saveSettings({ ...changes, ...(changes.reply_to !== undefined ? { reply_to: changes.reply_to.trim() } : {}) }).then(onSaved), {
    invalid: (v) => (v.reply_to.trim() !== '' && !isEmail(v.reply_to) ? { reply_to: 'Not an email address yet' } : {}),
  });
  const v = auto.value ?? server;
  const allZones = useMemo(() => {
    const z = zones();
    const cur = v.timezone || browserZone;
    const list = z.includes(cur) ? z : [cur, ...z];
    // "Los Angeles · Pacific Time", sorted by city.
    return list.map((id) => ({ id, label: `${id.split('/').pop()?.replace(/_/g, ' ') ?? id} · ${zoneLabel(id)}` })).sort((a, b) => a.label.localeCompare(b.label));
  }, [v.timezone, browserZone]);
  return (
    <div className="max-w-[760px]">
      <Panel title="Sender and footer" action={<SavedMark at={auto.savedAt} />}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-sm:grid-cols-1">
          <Field label="Newsletter name">
            <Input value={v.newsletter_name} onChange={(e) => auto.set({ newsletter_name: e.target.value })} />
          </Field>
          <Field label="From name">
            <Input value={v.sender_name} placeholder="Your name" onChange={(e) => auto.set({ sender_name: e.target.value })} />
          </Field>
          <Field label="Reply-to" hint={auto.problems.reply_to}>
            <Input type="email" value={v.reply_to} placeholder={settings.sender_email || 'you@example.com'} onChange={(e) => auto.set({ reply_to: e.target.value })} />
          </Field>
          <Field label="Time zone">
            <Select value={v.timezone || browserZone} onChange={(e) => auto.set({ timezone: e.target.value })}>
              {allZones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name in the footer">
            <Input value={v.org_name} onChange={(e) => auto.set({ org_name: e.target.value })} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--nl-ink-2)]">
              Postal address
              <Help>The law in many countries (the US CAN-SPAM Act, among others) asks for a postal address in every newsletter. It goes in the footer.</Help>
            </span>
            <Textarea minRows={1} aria-label="Postal address" value={v.org_address} placeholder="Street, city, postcode, country" onChange={(e) => auto.set({ org_address: e.target.value })} />
          </div>
          <div className="col-span-2 flex flex-col gap-1.5 max-sm:col-span-1">
            <span className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--nl-ink-2)]">
              Footer line
              <Help>Shown above your name and address in every email. {'{newsletter}'} becomes the newsletter's name.</Help>
            </span>
            <Input aria-label="Footer line" value={v.footer_note} onChange={(e) => auto.set({ footer_note: e.target.value })} />
          </div>
        </div>
      </Panel>
    </div>
  );
}
