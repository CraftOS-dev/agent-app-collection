/**
 * Catalog: the 86 board. Cooks, servers and bartenders 86 from their
 * device; items come back at their time by plain code. From your AI agent
 * an 86 or a return is a proposal.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_menu_undo.restore';
const WHO = 'menu:edit|kitchen:edit|service:edit|register:edit';

module.exports = [
  {
    name: 'eighty-six.list',
    method: 'GET',
    fn: 'lib_menu_86.listOp',
    perm: 'menu:view|register:view|service:view|kitchen:view',
    device: true,
    effect: 'read',
    desc: 'What is 86 at the outlet now (item or option, until when, why, who) and what came back this trading day; with_items lists what can be 86.',
    params: { outlet: OUTLET, with_items: B('Also list the live items and the options') },
  },
  {
    name: 'eighty-six.set',
    method: 'POST',
    fn: 'lib_menu_86.setOp',
    perm: WHO,
    device: true,
    agent: 'propose',
    kind: 'menu',
    effect: 'write',
    preview: 'lib_menu_86.previewSet',
    guard: 'lib_menu_86.guardSet',
    undo: UNDO,
    desc: '86 an item or a modifier option at the outlet until the end of the trading day (default), for 1 or 4 hours, until a time, or until put back. 86 again to change the return.',
    params: {
      item: S('Item id'),
      option: S('Modifier option id (instead of item)'),
      back: S('When it comes back (default end_of_day)', { enum: ['end_of_day', 'in_1h', 'in_4h', 'at', 'manual'] }),
      at: S('With back at: HH:MM (today, or tomorrow once past) or a timestamp'),
      reason: S('Why, e.g. sold out'),
      outlet: OUTLET,
    },
  },
  {
    name: 'eighty-six.clear',
    method: 'POST',
    fn: 'lib_menu_86.clearOp',
    perm: WHO,
    device: true,
    agent: 'propose',
    kind: 'menu',
    effect: 'write',
    preview: 'lib_menu_86.previewClear',
    undo: UNDO,
    desc: 'Put an 86 item or option back on sale at the outlet now.',
    params: { item: S('Item id'), option: S('Modifier option id (instead of item)'), outlet: OUTLET },
  },
];
