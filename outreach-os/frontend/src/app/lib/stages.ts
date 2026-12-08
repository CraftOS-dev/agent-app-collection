/**
 * The pipeline in words and colours (BUILD_SPEC 3.1): the flow columns in
 * order, which column each person stage belongs to, the closed outcomes,
 * and the chip for a stage or a reply label. Decided from enums only.
 */
import type { Tone } from '../components/ui.tsx';
import { when } from './format.ts';
import type { ColumnKey, NextEmail, OutcomeKey, ReplyLabel, Stage } from './types.ts';

export const COLUMNS: ColumnKey[] = ['added', 'qualify', 'research', 'draft', 'review', 'sent', 'followup', 'replied', 'interested'];

export const COLUMN_LABEL: Record<ColumnKey, string> = {
  added: 'Added',
  qualify: 'Qualify',
  research: 'Research',
  draft: 'Draft',
  review: 'Review',
  sent: 'Sent',
  followup: 'Follow-up',
  replied: 'Replied',
  interested: 'Interested',
};

/** Each column's colour: the blue ramp from Added to Replied, green for Interested. */
export const COLUMN_COLOR: Record<ColumnKey, string> = {
  added: 'var(--oo-f0)',
  qualify: 'var(--oo-f0)',
  research: 'var(--oo-f1)',
  draft: 'var(--oo-f2)',
  review: 'var(--oo-f3)',
  sent: 'var(--oo-f4)',
  followup: 'var(--oo-f5)',
  replied: 'var(--oo-f6)',
  interested: 'var(--oo-fwin)',
};

export const OUTCOMES: OutcomeKey[] = ['not_a_fit', 'no_reply', 'not_interested', 'later', 'bounced', 'opted_out', 'skipped', 'stopped'];

export const OUTCOME_LABEL: Record<OutcomeKey, string> = {
  not_a_fit: 'Not a fit',
  no_reply: 'No reply',
  not_interested: 'Not interested',
  later: 'Later',
  bounced: 'Bounced',
  opted_out: 'Opted out',
  skipped: 'Skipped',
  stopped: 'Stopped',
};

export const OUTCOME_COLOR: Record<OutcomeKey, string> = {
  not_a_fit: 'var(--oo-muted)',
  no_reply: 'var(--oo-muted)',
  not_interested: 'var(--oo-muted)',
  later: 'var(--oo-muted)',
  bounced: 'var(--oo-warn)',
  opted_out: 'var(--oo-bad)',
  skipped: 'var(--oo-muted)',
  stopped: 'var(--oo-muted)',
};

/** Where an outcome node sits when nobody reached it yet (the column it usually comes from). */
export const OUTCOME_HOME: Record<OutcomeKey, ColumnKey> = {
  not_a_fit: 'qualify',
  skipped: 'research',
  stopped: 'sent',
  bounced: 'sent',
  no_reply: 'followup',
  later: 'replied',
  not_interested: 'replied',
  opted_out: 'replied',
};

export const STAGE_COLUMN: Record<Stage, ColumnKey | 'closed'> = {
  queued: 'added',
  qualifying: 'qualify',
  qualified: 'qualify',
  not_a_fit: 'closed',
  researching: 'research',
  drafting: 'draft',
  review: 'review',
  scheduled: 'sent',
  contacted: 'sent',
  following_up: 'followup',
  replied: 'replied',
  interested: 'interested',
  meeting: 'interested',
  not_interested: 'closed',
  later: 'closed',
  no_reply: 'closed',
  bounced: 'closed',
  opted_out: 'closed',
  skipped: 'closed',
  stopped: 'closed',
};

/** A stage in the words of its flow column (Scheduled is the waiting part of Sent). */
export const STAGE_LABEL: Record<Stage, string> = {
  queued: 'Added',
  qualifying: 'Checking fit',
  qualified: 'Kept',
  not_a_fit: 'Not a fit',
  researching: 'Research',
  drafting: 'Draft',
  review: 'Review',
  scheduled: 'Scheduled',
  contacted: 'Sent',
  following_up: 'Follow-up',
  replied: 'Replied',
  interested: 'Interested',
  meeting: 'Meeting',
  not_interested: 'Not interested',
  later: 'Later',
  no_reply: 'No reply',
  bounced: 'Bounced',
  opted_out: 'Opted out',
  skipped: 'Skipped',
  stopped: 'Stopped',
};

export function stageTone(s: Stage): Tone {
  if (s === 'interested' || s === 'meeting') return 'good';
  if (s === 'replied') return 'a';
  if (s === 'bounced') return 'warn';
  if (s === 'opted_out') return 'bad';
  if (STAGE_COLUMN[s] === 'closed') return 'faint';
  return 'neutral';
}

export function isClosed(s: Stage): boolean {
  return STAGE_COLUMN[s] === 'closed';
}

export const LABELS: ReplyLabel[] = ['interested', 'question', 'meeting', 'referral', 'not_now', 'not_interested', 'unsubscribe', 'other'];

export const LABEL_TEXT: Record<ReplyLabel, string> = {
  interested: 'Interested',
  question: 'Question',
  meeting: 'Meeting',
  referral: 'Referral',
  not_now: 'Not now',
  not_interested: 'Not interested',
  unsubscribe: 'Unsubscribe',
  other: 'Other',
};

export function labelTone(l: ReplyLabel | ''): Tone {
  if (l === 'interested' || l === 'meeting') return 'good';
  if (l === 'question' || l === 'referral') return 'a';
  if (l === 'unsubscribe') return 'bad';
  if (l === 'other') return 'warn';
  if (l === '') return 'agent';
  return 'neutral';
}

export const OUTREACH_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'faint' },
  running: { label: 'Running', tone: 'good' },
  paused: { label: 'Paused', tone: 'warn' },
  done: { label: 'Done', tone: 'neutral' },
  archived: { label: 'Archived', tone: 'faint' },
};

/** Where a click on the flow goes: the people of that column, or of that closed outcome. */
export function pickQuery(key: string): { col: string; stage?: string | undefined } {
  if ((COLUMNS as string[]).includes(key)) return { col: key };
  return { col: 'closed', stage: key };
}

/** What goes out next, in words: "Follow-up 1, tomorrow 09:00", "First email, waiting for review". */
export function nextText(n: NextEmail | null): string {
  if (n === null) return '';
  const what = n.kind === 'answer' ? 'Answer' : n.step === 0 ? 'First email' : `Follow-up ${n.step}`;
  if (n.status === 'draft') return `${what}, waiting for review`;
  if (n.status === 'failed') return `${what}, failed`;
  if (n.status === 'sending') return `${what}, sending`;
  if (n.at !== '') return `${what}, ${when(n.at)}`;
  return what;
}
