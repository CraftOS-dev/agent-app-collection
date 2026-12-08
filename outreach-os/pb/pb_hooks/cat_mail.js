/**
 * Catalog: Gmail (state, check now).
 */
module.exports = [
  { name: 'mail.status', method: 'GET', fn: 'lib_mail.opStatus', effect: 'read', desc: 'Gmail: connected or not, the address, when the mailbox was last checked, the last error; checked with Gmail now. Outside CraftBot it answers "Connect Gmail in CraftBot".' },
  { name: 'mail.sweep', method: 'POST', fn: 'lib_watch.opSweep', effect: 'write', track: false, desc: 'Check the mailbox now: new replies, bounces and auto-replies in every watched thread and from every contacted address; people whose last wait passed become no reply.' },
];
