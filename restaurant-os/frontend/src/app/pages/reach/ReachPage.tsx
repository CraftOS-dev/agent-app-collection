/**
 * Reach: what guests say and what the restaurant sends them, in tabs:
 * Feedback, Reviews, Campaigns, Journeys, Loyalty, Catering, Messaging.
 * Each tab has at most one primary action in the header.
 */
import { useState } from 'react';
import { ChefHat, Gift, Link2, Megaphone, MessageSquareText, Plus, Send, Star, ThumbsUp, Workflow } from 'lucide-react';
import { Button, PageBody, PageHeader, Tabs } from '../../components/ui.tsx';
import type { TabDef } from '../../components/ui.tsx';
import { can, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';
import { FeedbackTab } from './FeedbackTab.tsx';
import { ReviewsTab } from './ReviewsTab.tsx';
import { CampaignsTab } from './CampaignsTab.tsx';
import { JourneysTab } from './JourneysTab.tsx';
import { LoyaltyTab } from './LoyaltyTab.tsx';
import { CateringTab } from './CateringTab.tsx';
import { MessagingTab } from './MessagingTab.tsx';

export type ReachTab = 'feedback' | 'reviews' | 'campaigns' | 'journeys' | 'loyalty' | 'catering' | 'messaging';
const TABS: ReachTab[] = ['feedback', 'reviews', 'campaigns', 'journeys', 'loyalty', 'catering', 'messaging'];

export function ReachPage({ params, query }: PageProps): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'reach', 'edit');
  const tq = params['tab'] ?? query.get('tab') ?? 'feedback';
  const tab: ReachTab = (TABS as string[]).includes(tq) ? (tq as ReachTab) : 'feedback';
  const [adding, setAdding] = useState(0);
  const tabs: TabDef<ReachTab>[] = [
    { value: 'feedback', label: t('re.tab.feedback'), icon: ThumbsUp },
    { value: 'reviews', label: t('re.tab.reviews'), icon: Star },
    { value: 'campaigns', label: t('re.tab.campaigns'), icon: Megaphone },
    { value: 'journeys', label: t('re.tab.journeys'), icon: Workflow },
    { value: 'loyalty', label: t('re.tab.loyalty'), icon: Gift },
    { value: 'catering', label: t('re.tab.catering'), icon: ChefHat },
    { value: 'messaging', label: t('re.tab.messaging'), icon: MessageSquareText },
  ];
  const go = (v: ReachTab): void => {
    setAdding(0);
    navigate('/reach/' + v);
  };
  const primary =
    !edit ? null : tab === 'campaigns' ? (
      <Button variant="primary" icon={Send} onClick={() => setAdding((n) => n + 1)}>
        {t('re.camp.new')}
      </Button>
    ) : tab === 'reviews' ? (
      <Button variant="primary" icon={Link2} onClick={() => setAdding((n) => n + 1)}>
        {t('re.rev.add_link')}
      </Button>
    ) : tab === 'catering' ? (
      <Button variant="primary" icon={Plus} onClick={() => setAdding((n) => n + 1)}>
        {t('re.cat.new')}
      </Button>
    ) : null;
  return (
    <>
      <PageHeader title={t('re.title')}>{primary}</PageHeader>
      <PageBody>
        <Tabs value={tab} onChange={go} tabs={tabs} label={t('re.title')} className="mb-4" />
        {tab === 'feedback' && <FeedbackTab query={query} />}
        {tab === 'reviews' && <ReviewsTab adding={adding} />}
        {tab === 'campaigns' && <CampaignsTab adding={adding} query={query} />}
        {tab === 'journeys' && <JourneysTab />}
        {tab === 'loyalty' && <LoyaltyTab />}
        {tab === 'catering' && <CateringTab adding={adding} query={query} />}
        {tab === 'messaging' && <MessagingTab />}
      </PageBody>
    </>
  );
}
