/**
 * Catalog: the pipeline as a CRM file.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const COLUMNS = ['added', 'qualify', 'research', 'draft', 'review', 'scheduled', 'sent', 'followup', 'replied', 'interested', 'closed', 'no_reply', 'not_interested', 'later', 'bounced', 'opted_out', 'skipped', 'stopped', 'not_a_fit'];

module.exports = [
  {
    name: 'pipeline.export',
    method: 'GET',
    fn: 'lib_pipeline.exportPipeline',
    effect: 'read',
    desc: 'The pipeline as a CRM file: xlsx (sheets Leads, Emails, Replies, Outreaches) or csv (Leads), with CRM column names (First name, Last name, Email, Company, Job title ...). One outreach or every outreach not archived; optionally one pipeline column. Answers the file path, the file name, the rows and the download url.',
    params: { format: S('xlsx (default) or csv', { enum: ['xlsx', 'csv'] }), outreach: S('One outreach (id or name); default every outreach not archived'), stage: S('Only one pipeline column, closed, or an outcome', { enum: COLUMNS }) },
  },
];
