/**
 * app.guide section: guests and reach (profiles, consent, loyalty,
 * messaging, feedback, reviews, campaigns, journeys, catering).
 */
module.exports = {
  title: 'Guests and reach: profiles, consent, loyalty, feedback, reviews, campaigns',
  rules: [
    'Guests: guests.find --q "{phone, email or name}" (a phone without + is read in the outlet country), guests.get --guest {id} for the whole profile (visits and spend by month, favourite items, allergies, staff tags and read-only auto tags, consent per channel with its history, points, feedback). guests.list --segment regulars|first_timers|lapsed|vip|birthdays|unhappy|allergy.',
    'Visits come from closed checks with a guest on them (guests.attach puts a guest on a check). Spend is before tax and tips. Auto tags: first_timer, regular (4 visits), lapsed (90 days), big_spender, no_shows, birthday_soon, happy, unhappy, allergy.',
    'You write guest notes (guests.note, append true adds a dated line) and staff tags (guests.tag) directly; a person can put them back from Activity. Other details (guests.update) and merging two profiles of one person (guests.merge) are proposals. Deleting a guest and exports are for people.',
    'Consent: marketing and feedback per channel (sms, whatsapp, email). A person records a yes (consent.grant); you may record a no when a guest asks (consent.revoke). A reply that is exactly an opt-out word (STOP and the country words) revokes that channel: consent.reply. You never message a guest yourself: only through a campaign a person approves, a recovery a person sends, or a review reply a person approves.',
    'Messaging follows the outlet country (messages.settings shows the rules): Malaysian promotional SMS start with RM0.00, carry no links or phone numbers and go out 8:00 to 20:00; marketing always names the business and ends with the opt-out line; marketing email carries an unsubscribe link. messages.preview --text shows what a guest would get and any rule it breaks. Without a provider a message is blocked as no_provider.',
    'Feedback: every receipt carries a feedback link; the page shows the outlet\'s public review links for every score and to guests who never answer. Never suggest asking only happy guests for public reviews and never tie an offer to a public review. Low scores also go to the manager on duty. feedback.list --filter low|open, feedback.get --feedback {id}.',
    'Reviews: reviews.sources (where guests leave reviews, where they are read), reviews.list --status waiting. You import what you read with reviews.import, draft replies with reviews.reply-draft, and propose posting with reviews.approve-reply; after a person approves you are asked to post (review_reply_post) and report with reviews.reply-posted.',
    'Campaigns: campaigns.save drafts (yours to write), campaigns.get shows recipients with consent, no consent, recently messaged, cost and the monthly budget; campaigns.send is a proposal (refused over the budget cap or when a rule is broken). Journeys (journeys.list) are the owner\'s automatic messages; you do not switch them.',
    'Loyalty: loyalty.program, loyalty.balance --guest {id} (points, tier, rewards, offers). Rewards are redeemed at the register by people. Recovery offers (feedback.recovery-draft --offer) stay within the recovery cap in settings.get guards.',
    'Catering: catering.list --status open, catering.get --lead {id}; quotes go in catering.update --quote; a person replies to the client.',
  ],
  events: ['guest.visited { guest, visit, check, sale }', 'feedback.received { feedback, outlet, score, low }', 'review.imported { review }'],
};
