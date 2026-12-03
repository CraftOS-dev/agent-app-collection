/** Set up the business with no menu (for the empty-state screenshots). */
import { api } from './harness.mjs';

const s = await api.op('app.status', {}, { as: 'anon' });
if (s.setup_needed) await api.setup();
console.log('set up');
