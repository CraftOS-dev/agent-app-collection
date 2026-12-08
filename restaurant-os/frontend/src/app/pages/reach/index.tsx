/**
 * The reach module (BUILD_SPEC 2.3): the Reach page under Guests (feedback,
 * reviews, campaigns, journeys, loyalty, catering, messaging), the public
 * pages guests open (feedback, unsubscribe, catering request), Home's
 * FEEDBACK panel and the Inbox rows of low scores still to answer.
 */
import type { HomeWidget, InboxItem, InboxSection, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { FeedbackWidget, useFeedbackShown } from '../../components/reach/FeedbackWidget.tsx';
import type { FeedbackList } from '../../components/reach/types.ts';
import { ReachPage } from './ReachPage.tsx';
import { CateringFormPage, FeedbackPage, UnsubscribePage } from './PublicPages.tsx';

export const routes: RouteDef[] = [
  { path: '/reach', page: ReachPage, get title() { return t('re.title'); }, perm: 'reach:view' },
  { path: '/reach/:tab', page: ReachPage, get title() { return t('re.title'); }, perm: 'reach:view' },
];

export const publicRoutes: RouteDef[] = [
  { path: '/p/feedback/:token', page: FeedbackPage, get title() { return t('re.pub.feedback_title'); } },
  { path: '/p/unsubscribe/:token', page: UnsubscribePage, get title() { return t('re.pub.unsub_title'); } },
  { path: '/p/catering/:slug', page: CateringFormPage, get title() { return t('re.pub.catering'); } },
];

/** Low scores nobody answered yet (one tap opens the feedback with its recovery). */
function useLowScores(): InboxItem[] | null {
  const live = useOp<FeedbackList>('feedback.list', { filter: 'open', from: '2000-01-01', limit: 20 }, ['feedback'], { minGap: 3000, keep: true, name: 'feedback.open' });
  if (live.data === null) return null;
  return live.data.rows.map((f) => ({
    id: 'feedback:' + f.id,
    title: t('re.inbox.low', { name: f.guest_name !== '' ? f.guest_name : t('re.fb.guest'), n: f.score }),
    sub: f.comment !== '' ? f.comment.slice(0, 80) : f.outlet_name,
    link: '#/reach/feedback?feedback=' + f.id,
  }));
}

export const inboxSections: InboxSection[] = [{ key: 'feedback_low', get label() { return t('re.inbox.section'); }, useItems: useLowScores, order: 40, perm: 'reach:edit' }];

// Declared as a value (not a literal in the list) so Home's optional useShow is read where the kernel has it.
const feedbackWidget = { key: 'feedback', component: FeedbackWidget, order: 85, size: 'narrow' as const, perm: 'reach:view|reports:view', useShow: useFeedbackShown };
export const homeWidgets: HomeWidget[] = [feedbackWidget];
