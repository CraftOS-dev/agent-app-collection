/**
 * Outreach OS: set a group of people, then outreach, and track follow-ups
 * and status. Your AI agent researches each person, writes the emails and
 * reads the replies; the app sends, follows up and watches the mailbox.
 *
 * One user, no sign-in: the frame and the page of the current route.
 */
import './theme.css';
import { getPbClient } from '../kit/index.ts';
import { Frame } from './components/shell/Frame.tsx';
import { ConfirmHost, Toasts } from './components/ui.tsx';
import { startLive } from './lib/live.ts';
import { startThemeColors } from './lib/themeColors.ts';

// Screens legitimately load the same operation twice; the SDK's auto-cancel would blank one.
getPbClient().pb.autoCancellation(false);
// Colours follow the host theme with contrast checks (themeColors.ts).
startThemeColors();
// One realtime hub, subscribed in one tick before any view mounts (live.ts).
startLive();

export function App(): React.JSX.Element {
  return (
    <>
      <Frame />
      <Toasts />
      <ConfirmHost />
    </>
  );
}
