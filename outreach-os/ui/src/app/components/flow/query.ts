/**
 * Where a lead flow node opens the people list: a step at the column its
 * people are in now, an outcome at its closed tab, Not a fit at its own tab,
 * Meeting at Interested, the total and In progress at every person. A
 * source's id is `src_<key>` (the lead source, an outreach or a group).
 */
export function sourceKey(n: FlowNode): string {
  return n.id.slice('src_'.length);
}
import type { FlowNode } from './LeadFlow.tsx';

const STEP: Record<string, Record<string, string>> = {
  qualified: { col: 'research' },
  contacted: { col: 'sent' },
  replied: { col: 'replied' },
  interested: { col: 'interested' },
  meeting: { col: 'interested' },
};

export function flowQuery(n: FlowNode): Record<string, string> {
  if (n.kind === 'stage') return STEP[n.id] ?? {};
  if (n.id === 'meeting') return { col: 'interested' };
  if (n.kind === 'outcome') return n.id === 'not_a_fit' ? { col: 'not_a_fit' } : { col: 'closed', stage: n.id };
  return {};
}
