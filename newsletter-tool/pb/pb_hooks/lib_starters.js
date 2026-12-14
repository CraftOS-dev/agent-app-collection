/// <reference path="../pb_data/types.d.ts" />
/**
 * The starter templates every install begins with (built-ins: editable and
 * deletable like any template; `templates.restore` brings back any that were
 * deleted). Text in [square brackets] marks what to replace; the pre-send
 * check warns about any left in an issue. Designs are left empty so each
 * starter takes the newsletter's own brand (Settings > Brand).
 */

function t(html) {
  return { type: 'text', html: html };
}

function h(text, level) {
  return { type: 'heading', text: text, level: level || 1 };
}

const STARTERS = [
  {
    key: 'classic',
    name: 'Classic issue',
    about: 'A lead story with a picture, two shorter stories and a sign-off.',
    subject: '[Issue title]',
    preheader: '[One line that makes people open it]',
    design: { header: 'logo_name' },
    blocks: [
      h('[Issue title]', 1),
      t('Hi {first_name|there},<br><br>[Two or three sentences on what this issue is about and why it matters this week.]'),
      { type: 'image', alt: '[Describe the picture]', width: 'full', align: 'center' },
      h('[Lead story]', 2),
      t('[The story in a short paragraph. Keep it to what a reader needs to decide whether to read on.]'),
      { type: 'button', label: 'Read the full story', url: '', align: 'left' },
      { type: 'divider', style: 'line' },
      h('[Second story]', 3),
      t('[A short paragraph.] <a href="https://example.com">Read more</a>'),
      h('[Third story]', 3),
      t('[A short paragraph.] <a href="https://example.com">Read more</a>'),
      { type: 'divider', style: 'line' },
      t('Until next time,<br>[Your name]'),
    ],
  },
  {
    key: 'letter',
    name: 'Personal letter',
    about: 'Plain words from you, like an email to a friend.',
    subject: '[A subject you would write to a friend]',
    preheader: '',
    design: { header: 'none', font: 'serif' },
    blocks: [
      t('Hi {first_name|there},'),
      t('[Start with the one thing you want to say.]'),
      t('[Say more about it: what happened, what you learned, what you are working on next.]'),
      t('[Ask a question readers can answer by replying.]'),
      t('Talk soon,<br>[Your name]'),
    ],
  },
  {
    key: 'links',
    name: 'Link roundup',
    about: 'Your best finds of the week, one line each.',
    subject: '[Five things worth your time this week]',
    preheader: '[The best of them in a few words]',
    design: { header: 'name' },
    blocks: [
      h('[This week’s best reads]', 1),
      t('[A sentence or two to set up this week’s picks.]'),
      {
        type: 'list',
        ordered: false,
        items: [
          '<b><a href="https://example.com">[Title]</a></b>: [why it is worth reading]',
          '<b><a href="https://example.com">[Title]</a></b>: [why it is worth reading]',
          '<b><a href="https://example.com">[Title]</a></b>: [why it is worth reading]',
          '<b><a href="https://example.com">[Title]</a></b>: [why it is worth reading]',
          '<b><a href="https://example.com">[Title]</a></b>: [why it is worth reading]',
        ],
      },
      { type: 'quote', html: '[A line worth remembering]', cite: '[Who said it]' },
      t('Found something good? Reply and send it my way.<br><br>[Your name]'),
    ],
  },
  {
    key: 'announcement',
    name: 'Announcement',
    about: 'One big piece of news with a picture and a button.',
    subject: '[Introducing ...]',
    preheader: '[What it is in one line]',
    design: { header: 'logo' },
    blocks: [
      { type: 'image', alt: '[Describe the picture]', width: 'full', align: 'center' },
      h('[Something new is here]', 1),
      t('[What it is, who it is for, and the one thing it changes for them.]'),
      {
        type: 'list',
        ordered: false,
        items: ['[What it does]', '[What it does]', '[What it does]'],
      },
      { type: 'button', label: '[See what’s new]', url: '', align: 'center' },
      t('[Questions? Just reply to this email.]'),
    ],
  },
  {
    key: 'event',
    name: 'Event invitation',
    about: 'When, where and a button to say yes.',
    subject: 'You’re invited: [event name]',
    preheader: '[Date] · [Place]',
    design: { header: 'name' },
    blocks: [
      h('You’re invited', 1),
      t('<b>[Event name]</b><br>[Day, date and time]<br>[Place or online link]'),
      t('[What the event is and why it is worth coming.]'),
      h('What to expect', 3),
      { type: 'list', ordered: false, items: ['[Talk, workshop or meet-up]', '[Who will be there]', '[Food, drinks, anything else]'] },
      { type: 'button', label: 'Save my seat', url: '', align: 'center' },
      t('[Places are limited. Reply if you have a question.]'),
    ],
  },
  {
    key: 'welcome',
    name: 'Welcome email',
    about: 'The first email new subscribers get.',
    subject: 'Welcome to {newsletter}',
    preheader: 'Here is what to expect.',
    design: { header: 'logo_name' },
    blocks: [
      h('Welcome, {first_name|friend}!', 1),
      t('Thanks for subscribing to {newsletter}. [What the newsletter is about in one sentence.]'),
      h('What to expect', 3),
      { type: 'list', ordered: false, items: ['[How often you write]', '[What each issue covers]', '[Anything readers get that others do not]'] },
      t('Reply to this email and tell me what you would like to read about. I read every reply.'),
      t('[Your name]'),
    ],
  },
  {
    key: 'digest',
    name: 'Monthly digest',
    about: 'Two highlights side by side, then what is coming up.',
    subject: '[Month] in review',
    preheader: '[The highlight of the month]',
    design: { header: 'logo_name' },
    blocks: [
      h('[Month] in review', 1),
      t('Hi {first_name|there}, here is what happened this month.'),
      {
        type: 'columns',
        left: { heading: '[First highlight]', html: '[Two sentences about it.]', button_label: 'Read more', button_url: '' },
        right: { heading: '[Second highlight]', html: '[Two sentences about it.]', button_label: 'Read more', button_url: '' },
      },
      { type: 'divider', style: 'line' },
      h('Coming up', 2),
      { type: 'list', ordered: false, items: ['[Date]: [what happens]', '[Date]: [what happens]'] },
      t('See you next month,<br>[Your name]'),
    ],
  },
];

module.exports = { STARTERS: STARTERS };
