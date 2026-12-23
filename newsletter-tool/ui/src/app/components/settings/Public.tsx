/**
 * Settings > Web address. One click gets a free address (a Cloudflare quick
 * tunnel the app downloads and runs, lib_tunnel.js); or the person gives
 * their own https address. Below: open and click counting, which only work
 * through a web address (clicks only through a lasting one).
 */
import { useEffect, useState } from 'react';
import { Check, ChevronRight, CircleAlert, Globe, RefreshCw } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { api } from '../../lib/api.ts';
import { ago, when } from '../../lib/format.ts';
import type { Settings, Tunnel } from '../../lib/types.ts';
import { CopyButton } from '../growth/Copy.tsx';
import { Bar, Button, Chip, Help, Input, Notice, Panel, Row, Spinner, Toggle, useConfirm } from '../ui.tsx';

const BUSY: Tunnel['phase'][] = ['downloading', 'starting', 'checking', 'retrying'];
const TEMPORARY_HELP = 'A free address from Cloudflare. It changes when this computer restarts, so emails keep their images inside and their links are not counted.';
const mb = (n: number): number => Math.round(n / 1048576);
const hostOf = (url: string): string => url.replace(/^https?:\/\//, '').replace(/\/+$/, '');

export function PublicTab({ settings, onSaved }: { settings: Settings; onSaved: () => void }): React.JSX.Element {
  const t = settings.tunnel;
  const own = settings.public_url !== '' && !t.on;
  const counting = settings.public_ok;
  const clicksOk = settings.public_ok && !settings.public_temporary;

  return (
    <div className="flex max-w-[760px] flex-col gap-4">
      <Panel
        title="Web address"
        action={<Help>An https address where readers reach this app: one-click unsubscribe, the signup page, confirm by email, web copies of issues and open counts.</Help>}
      >
        {t.on ? <FreeAddress settings={settings} onSaved={onSaved} /> : own ? <OwnAddress settings={settings} onSaved={onSaved} /> : <NoAddress settings={settings} onSaved={onSaved} />}
      </Panel>

      <Panel title="Counting">
        <Row label="Count opens (estimated)" help="Counted when the email's images load. Apple Mail and some others load images on their own, and some readers block them, so the open count is a rough guide. Needs a web address.">
          <Toggle checked={settings.track_opens && counting} disabled={!counting} label="Count opens (estimated)" onChange={(v) => void api.saveSettings({ track_opens: v }).then(onSaved)} />
        </Row>
        <Row label="Count clicks" help={settings.public_temporary ? 'Needs your own web address. Counted links lead through the address, so they would stop working when a temporary one changes.' : "Links go through this app's web address first, so each click is counted before the reader lands on the page. Needs a web address."}>
          <Toggle checked={settings.track_clicks && clicksOk} disabled={!clicksOk} label="Count clicks" onChange={(v) => void api.saveSettings({ track_clicks: v }).then(onSaved)} />
        </Row>
      </Panel>
    </div>
  );
}

/** No address yet: the one-click button, and room for one's own. */
function NoAddress({ settings, onSaved }: { settings: Settings; onSaved: () => void }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const [ownOpen, setOwnOpen] = useState(false);
  const start = (): void => {
    setBusy(true);
    api
      .tunnelStart()
      .then(() => onSaved())
      .catch(() => undefined)
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={Globe} busy={busy} onClick={start}>
          Get a web address
        </Button>
        <Help>{TEMPORARY_HELP}</Help>
      </div>
      <div className="border-t border-[var(--nl-hair)] pt-2.5">
        <button type="button" onClick={() => setOwnOpen((v) => !v)} aria-expanded={ownOpen} className="nl-focus flex cursor-pointer items-center gap-1 text-[13px] font-medium text-[var(--nl-ink-2)] hover:text-[var(--nl-ink)]">
          <ChevronRight size={14} aria-hidden className={cn('transition-transform', ownOpen && 'rotate-90')} />
          Use your own address
        </button>
        {ownOpen && (
          <div className="nl-in mt-2.5">
            <AddressForm settings={settings} onSaved={onSaved} />
          </div>
        )}
      </div>
    </div>
  );
}

/** The person's own address: edit, check, remove. */
function OwnAddress({ settings, onSaved }: { settings: Settings; onSaved: () => void }): React.JSX.Element {
  return <AddressForm settings={settings} onSaved={onSaved} />;
}

function AddressForm({ settings, onSaved }: { settings: Settings; onSaved: () => void }): React.JSX.Element {
  const [url, setUrl] = useState(settings.public_url);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState('');
  useEffect(() => setUrl(settings.public_url), [settings.public_url]);
  const clean = url.trim().replace(/\/+$/, '');
  const changed = clean !== settings.public_url;
  const state = settings.public_url === '' ? null : settings.public_ok ? 'ok' : settings.public_error !== '' ? 'error' : 'unchecked';
  const check = (): void => {
    if (clean !== '' && !/^https:\/\/[a-z0-9.-]+(:\d+)?(\/\S*)?$/i.test(clean)) {
      setLocal('The address must start with https://, like https://news.example.com');
      return;
    }
    setLocal('');
    setBusy(true);
    const first = changed ? api.saveSettings({ public_url: clean }) : Promise.resolve(null);
    first
      .then(() => (clean === '' ? null : api.checkPublic()))
      .then(() => onSaved())
      .catch(() => onSaved())
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2 max-sm:flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <Input aria-label="Web address" value={url} placeholder="https://news.example.com" onChange={(e) => setUrl(e.target.value)} className="flex-1" />
        <Button type="submit" variant={state === 'ok' && !changed ? 'default' : 'primary'} busy={busy} disabled={clean === '' && settings.public_url === ''}>
          {clean === '' && settings.public_url !== '' ? 'Remove' : 'Check'}
        </Button>
      </form>
      {local !== '' ? (
        <Notice tone="amber" icon={CircleAlert}>
          {local}
        </Notice>
      ) : !changed && state === 'ok' ? (
        <Notice tone="green" icon={Check}>
          Working{settings.public_checked_at !== '' ? ` · checked ${ago(settings.public_checked_at)}` : ''}
        </Notice>
      ) : !changed && state === 'error' ? (
        <Notice tone="red" icon={CircleAlert}>
          {settings.public_error}
        </Notice>
      ) : null}
    </div>
  );
}

/** The free address: its way there, then the address with Turn off. */
function FreeAddress({ settings, onSaved }: { settings: Settings; onSaved: () => void }): React.JSX.Element {
  const t = settings.tunnel;
  const [confirmEl, confirm] = useConfirm();
  const [busy, setBusy] = useState<'' | 'stop' | 'start' | 'check'>('');
  const [now, setNow] = useState(Date.now());
  const waiting = BUSY.includes(t.phase);
  // While it is on its way, ask again (each ask moves it along on the server).
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(onSaved, t.phase === 'retrying' ? 3000 : 1200);
    return () => clearInterval(id);
  }, [waiting, t.phase, onSaved]);
  useEffect(() => {
    if (t.phase !== 'retrying') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [t.phase]);

  const run = (what: 'stop' | 'start' | 'check', p: Promise<unknown>): void => {
    setBusy(what);
    p.then(() => onSaved())
      .catch(() => onSaved())
      .finally(() => setBusy(''));
  };
  const stop = async (ask: boolean): Promise<void> => {
    if (ask && !(await confirm('The signup page and the links in emails you already sent stop working.', 'Turn off the web address?', 'Turn off'))) return;
    run('stop', api.tunnelStop());
  };
  const cancel = (
    <Button size="sm" busy={busy === 'stop'} onClick={() => void stop(false)}>
      Cancel
    </Button>
  );

  if (t.phase === 'failed') {
    return (
      <div className="flex flex-col gap-3">
        <Notice
          tone="red"
          icon={CircleAlert}
          action={
            <div className="flex shrink-0 gap-1.5">
              {cancel}
              <Button size="sm" variant="primary" icon={RefreshCw} busy={busy === 'start'} onClick={() => run('start', api.tunnelStart())}>
                Try again
              </Button>
            </div>
          }
        >
          <span>{t.error}</span>
          {t.detail !== '' && (
            <span className="ml-1 inline-flex align-middle">
              <Help>{t.detail}</Help>
            </span>
          )}
        </Notice>
      </div>
    );
  }

  if (waiting) {
    const secs = t.retry_at !== '' ? Math.max(0, Math.round((Date.parse(t.retry_at) - now) / 1000)) : 0;
    return (
      <div className="flex flex-col gap-3">
        {t.phase === 'retrying' ? (
          <Notice tone="amber" icon={CircleAlert} action={cancel}>
            {t.error} {secs > 0 ? `Trying again in ${secs} s` : 'Trying again'}
          </Notice>
        ) : (
          <div className="flex items-center gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex items-center gap-2 text-[13px] text-[var(--nl-ink-2)]">
                <Spinner />
                <span className="truncate">{t.phase === 'downloading' ? `Downloading · ${mb(t.bytes)} of ${Math.max(1, mb(t.total))} MB` : t.phase === 'checking' ? 'Checking the address' : 'Starting'}</span>
              </div>
              {t.phase === 'downloading' && <Bar value={t.bytes} total={t.total} />}
            </div>
            {cancel}
          </div>
        )}
      </div>
    );
  }

  // on, or on but not reachable
  return (
    <div className="flex flex-col gap-3">
      {confirmEl}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Globe size={15} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
          <a href={t.url} target="_blank" rel="noreferrer" title={t.url} className="min-w-0 truncate text-[13.5px] font-medium text-[var(--nl-ink)] underline-offset-2 hover:underline">
            {hostOf(t.url)}
          </a>
          <Chip title={TEMPORARY_HELP}>Temporary</Chip>
          <CopyButton text={t.url} label="Copy the address" icon />
        </div>
        <Button size="sm" busy={busy === 'stop'} onClick={() => void stop(true)}>
          Turn off
        </Button>
      </div>
      {t.phase === 'unreachable' ? (
        <Notice
          tone="red"
          icon={CircleAlert}
          action={
            <Button size="sm" busy={busy === 'check'} onClick={() => run('check', api.checkPublic())}>
              Check again
            </Button>
          }
        >
          {t.error || settings.public_error}
        </Notice>
      ) : !t.connected ? (
        <Notice tone="amber" icon={RefreshCw}>
          Reconnecting
        </Notice>
      ) : (
        <Notice tone="green" icon={Check}>
          Working{settings.public_checked_at !== '' ? ` · checked ${ago(settings.public_checked_at)}` : ''}
        </Notice>
      )}
      {t.changed_at !== '' && (
        <Notice
          tone="amber"
          icon={CircleAlert}
          action={
            <Button size="sm" onClick={() => void api.addressChangeSeen().then(onSaved)}>
              OK
            </Button>
          }
        >
          New address since {when(t.changed_at)}. Share the new signup link.
        </Notice>
      )}
    </div>
  );
}
