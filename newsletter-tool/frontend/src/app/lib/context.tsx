/** App-wide state: the status line (channel, AI, agent, counts) and the phone menu. */
import { Fragment, createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from './api.ts';
import { setZone, zone } from './format.ts';
import { setNewsletterName } from './text.ts';
import { useLive } from './live.ts';
import type { Status } from './types.ts';

interface AppState {
  status: Status | null;
  reloadStatus: () => void;
  menu: boolean;
  setMenu: (v: boolean) => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const status = useLive(() => api.status(), [], { minGap: 3000 });
  const [menu, setMenu] = useState(false);
  // A new newsletter starts in this computer's time zone (changeable in Settings, Sender).
  const asked = useRef(false);
  const tz = status.data?.timezone;
  useEffect(() => {
    if (tz !== '' || asked.current) return;
    asked.current = true;
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (here) void api.saveSettings({ timezone: here }, true).then(() => status.reload()).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tz]);
  // While something is due, any open screen keeps the sending going (the
  // server's own clock runs once a minute); the report page also does this.
  const due = status.data?.send_due === true;
  const reloadStatus = status.reload;
  useEffect(() => {
    if (!due) return;
    let stop = false;
    let t: ReturnType<typeof setTimeout> | null = null;
    const tick = (): void => {
      void api
        .pump()
        .catch(() => undefined)
        .finally(() => {
          if (stop) return;
          reloadStatus();
          t = setTimeout(tick, 4000);
        });
    };
    t = setTimeout(tick, 1000);
    return () => {
      stop = true;
      if (t !== null) clearTimeout(t);
    };
  }, [due, reloadStatus]);
  // While the free web address is on its way, any open screen asks after it
  // (each ask moves it along; Settings, Web address asks more often).
  const tunnelBusy = status.data?.tunnel_busy === true;
  useEffect(() => {
    if (!tunnelBusy) return;
    const id = setInterval(() => {
      void api
        .settings()
        .catch(() => undefined)
        .finally(() => reloadStatus());
    }, 3000);
    return () => clearInterval(id);
  }, [tunnelBusy, reloadStatus]);
  // Dates follow the newsletter's time zone: wait for it before the first
  // screen, and redraw everything when it changes in Settings.
  if (status.data !== null) {
    setZone(status.data.timezone);
    setNewsletterName(status.data.newsletter);
  }
  const settled = status.data !== null || status.error !== null;
  return (
    <Ctx.Provider value={{ status: status.data, reloadStatus: status.reload, menu, setMenu }}>
      {settled ? <Fragment key={zone()}>{children}</Fragment> : null}
    </Ctx.Provider>
  );
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (v === null) throw new Error('useApp outside AppProvider');
  return v;
}
