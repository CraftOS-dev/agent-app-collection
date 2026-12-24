/**
 * Restaurant OS: the whole restaurant in one place (floor, register, kitchen,
 * bookings, guests, menu, stock, team, channels, reports), with your AI agent
 * working through the same operations (agent-app CLI) under the same rules.
 *
 * Before the app: first-run Setup, then the first screen ("Sign in" or "Use
 * as a device"), pairing by code or by the #/pair/<code> link.
 * After:
 *   a member (owner, manager): the back office frame (sidebar, page, phone
 *     bottom bar);
 *   a paired device: the device frame (a slim top bar and the device's job,
 *     full screen, with the PIN switch).
 * '#/print/...' routes render alone on paper. A module's public route (a
 * booking page) renders alone in any session state once the business is set
 * up.
 */
import './theme.css';
import { Fragment, useEffect, useMemo } from 'react';
import { CloudOff, UtensilsCrossed } from 'lucide-react';
import { getPbClient } from '../kit/index.ts';
import { ApprovalHost } from './components/device/Approval.tsx';
import { DeviceFrame } from './components/device/DeviceFrame.tsx';
import { Frame, resolve, type Resolved } from './components/shell/Frame.tsx';
import { Button, ConfirmHost, Empty, PinHost, Spinner, Toasts, toast } from './components/ui.tsx';
import { onPinNotSet } from './lib/api.ts';
import { allowed, boot, sessionLanguage, useSession } from './lib/auth.tsx';
import { language, setLanguage, t } from './lib/i18n.ts';
import { startLive } from './lib/live.ts';
import { navigate, useRoute } from './lib/router.ts';
import { startThemeColors } from './lib/themeColors.ts';
import { WelcomePage } from './pages/auth/index.tsx';
import { PairPage } from './pages/pair/index.tsx';
import { PrintFrame } from './pages/print/index.tsx';
import { SetupPage } from './pages/setup/index.tsx';
import { allRoutes, publicRoutes } from './routes.tsx';

// Screens legitimately load the same operation twice; the SDK's auto-cancel would blank one.
getPbClient().pb.autoCancellation(false);
// Colours follow the host theme with contrast checks (see themeColors.ts).
startThemeColors();
// One realtime hub, subscribed in one tick before any view mounts (see live.ts).
startLive();
// A confirm operation by a member without a PIN: offer the way to set one.
onPinNotSet(() => toast.info(t('pin.not_set'), { label: t('pin.set_now'), run: () => navigate('/settings/account') }));

function Splash(): React.JSX.Element {
  return (
    <div className="flex h-[100dvh] items-center justify-center gap-2 bg-[var(--ro-page)] text-[var(--ro-muted)]">
      <UtensilsCrossed size={18} aria-hidden />
      <Spinner />
    </div>
  );
}

function Offline(): React.JSX.Element {
  return (
    <div className="flex h-[100dvh] items-center justify-center bg-[var(--ro-page)]">
      <Empty icon={CloudOff} title={t('app.offline')} action={<Button onClick={() => void boot()}>{t('ui.try_again')}</Button>} />
    </div>
  );
}

/** A print route, alone on paper, when the person in may open it. */
function usePrint(): Resolved | null {
  const route = useRoute();
  const routes = useMemo(() => allRoutes(), []);
  const found = resolve(route.path, routes);
  return found !== null && found.route.frame === 'print' ? found : null;
}

function Signed(): React.JSX.Element {
  const s = useSession();
  const route = useRoute();
  const print = usePrint();
  if (print !== null && s.shell !== null && allowed(s.shell.who, print.route.perm)) {
    const Page = print.route.page;
    return (
      <PrintFrame title={print.route.title} paper={print.route.paper}>
        <Page params={print.params} query={route.query} />
      </PrintFrame>
    );
  }
  return s.phase === 'device' ? <DeviceFrame /> : <Frame />;
}

const PUBLIC = publicRoutes();

/** A page that opens before sign-in (a booking page), alone: no shell, no session. */
function PublicPage({ found }: { found: Resolved }): React.JSX.Element {
  const route = useRoute();
  const Page = found.route.page;
  useEffect(() => {
    document.title = `${found.route.title} · ${t('app.name')}`;
  }, [found.route.title]);
  return (
    <main id="ro-main" className="min-h-[100dvh] bg-[var(--ro-page)]">
      <Page key={JSON.stringify(found.params)} params={found.params} query={route.query} />
    </main>
  );
}

function Screen(): React.JSX.Element {
  const s = useSession();
  const route = useRoute();
  const open = s.phase === 'loading' || s.phase === 'offline' || s.phase === 'setup' ? null : resolve(route.path, PUBLIC);
  // A guest page reads in its outlet's language (it sets it while it renders); every other screen in the session's.
  if (open !== null) return <PublicPage found={open} />;
  setLanguage(sessionLanguage());
  return <Fragment key={language()}>{staffScreen(s, route)}</Fragment>;
}

function staffScreen(s: ReturnType<typeof useSession>, route: ReturnType<typeof useRoute>): React.JSX.Element {
  if (s.phase === 'loading') return <Splash />;
  if (s.phase === 'offline') return <Offline />;
  if (s.phase === 'setup') return <SetupPage />;
  // A pairing link opens its confirm screen in any state (a member's browser becomes a device only on a click).
  if (route.segments[0] === 'pair' && s.phase !== 'device') return <PairPage code={route.segments[1] ?? ''} />;
  if (s.phase === 'welcome') return <WelcomePage notice={s.notice} business={s.business} />;
  return <Signed />;
}

export function App(): React.JSX.Element {
  useEffect(() => {
    void boot();
  }, []);
  return (
    <>
      <Screen />
      <Toasts />
      <PinHost />
      <ApprovalHost />
      <ConfirmHost />
    </>
  );
}
