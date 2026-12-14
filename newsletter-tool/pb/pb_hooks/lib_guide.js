/// <reference path="../pb_data/types.d.ts" />
/**
 * app.guide: the agent's manual, short enough to read at the start of every
 * session. The long form (every operation, recipes, caveats) is AGENT_APP.md.
 */

function guide(app) {
  const B = require(`${__hooks}/lib_blocks.js`);
  const status = require(`${__hooks}/lib_app.js`).status(app);
  return {
    app: 'Newsletter Tool: one person’s email newsletter. Subscribers, issues written in blocks, templates, real sending (Gmail, any SMTP mailbox, email services, or you), reports.',
    now: status,
    start: [
      'home.get: how the newsletter is doing and what needs doing (setup steps, drafts, sending, your open jobs).',
      'jobs.list: work the person asked you for. Open one with jobs.start --job {id} (or --request {the task payload.request}), do it, close it with jobs.done --note or jobs.fail --note.',
      'app.context: what the person has open right now.',
      'app.help --op {name}: any operation’s parameters (app.help alone lists every operation). There are no raw records: everything goes through the operations.',
      'Work the person asks you for also arrives as a task: claim it (a2app tasks next), keep it with a2app tasks progress {task id} (it is held about a minute at a time), and after jobs.done run a2app tasks complete {task id}.',
    ],
    rules: [
      'You write drafts freely. Sending to people (send.now, send.retry-failed), deleting and the web address (settings.tunnel-start, settings.tunnel-stop) are destructive: ask the person and wait for a clear yes before each call. Called with the app’s .agent-token they run at once; with an agent credential the person approved at sign-in they answer approval_required with a link, and you run the same call again once the person approved it there.',
      'Never add or import people who did not agree to get the newsletter. subscribers.import needs consent=true: only when the person confirmed it.',
      'Someone who unsubscribed, bounced or complained stays off the list; only the person can subscribe them again.',
      'Write in the person’s voice. Never invent facts, numbers or links: leave [placeholders] in square brackets; issues.checks lists every one left (a template’s own placeholder stops the send).',
      'If the person has the issue open in the editor (app.context), your edits show up on their screen; tell them what you changed.',
    ],
    issues: {
      flow: 'issues.create (blank, --template, or --from_issue) -> issues.update (subject, preheader, blocks, design, audience) or blocks.edit (one block) -> issues.checks -> send.test (to the person) -> send.now or send.schedule --at. Statuses: draft, scheduled, sending, paused, sent, stopped.',
      audience: 'audience is {"mode":"all"} (everyone subscribed), {"mode":"tags","tags":["vip"]} (any of the tags) or {"mode":"segment","segment":"{segment id}"}; add "exclude_tags":[...] to leave people out.',
      tags: 'Personal tags in subject and text: {first_name}, {first_name|there} (fallback after the bar), {last_name}, {name}, {email}, {newsletter}, any custom field like {company}.',
      blocks: {
        heading: 'text, level 1-3, align',
        text: 'html: inline markup only (b, i, u, s, a with href, br, span with style color:#rrggbb); size small|normal|large; align',
        list: 'items: [inline html], ordered true|false',
        quote: 'html, cite',
        image: 'asset (an uploaded image id from assets.upload) or src (https URL), alt, link, width full|wide|half, align, caption',
        button: 'label, url, align, color, text_color, full',
        columns: 'left and right: { asset|src, alt, link, heading, html, button_label, button_url }',
        social: 'links: [{ network: ' + B.NETWORKS.join('|') + ', url }]',
        divider: 'style line|dots|space',
        spacer: 'height 8-96',
        html: 'html: raw email HTML (tables and inline styles)',
      },
      design: 'background, content, text, heading, link, button, button_text (#rrggbb), font and heading_font (' + B.FONTS.join('|') + '), radius 0-24, width 480-720, header none|logo|name|logo_name, logo (asset id). An issue’s design overrides the brand (settings.update --brand).',
    },
    sending: 'channel.get shows the channel; channel.presets lists Gmail, iCloud, Yahoo, Zoho, Fastmail, Microsoft 365, Resend, Postmark, Brevo, Mailgun, Amazon SES, SMTP2GO, Mailjet, SendGrid, custom SMTP, and "agent" (you send with your own email tool). channel.setup --preset gmail --username you@gmail.com --password "app password" --test true (sends a test first and saves only if it arrives). With preset agent: you get a test_send job (send result.message as given, then jobs.done); when an issue sends you get a delivery job: delivery.next, send each email as given, delivery.report.',
    replies: 'Unsubscribe replies carry "Unsubscribe {token}" in the subject: subscribers.unsubscribe --token {token}. Bounces: subscribers.mark-bounced --email. Spam complaints: subscribers.mark-complained --email.',
  };
}

module.exports = { guide: guide };
