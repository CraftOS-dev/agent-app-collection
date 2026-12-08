import { open } from './common.mjs';
const { api } = await open(process.argv[2], Number(process.argv[3] || 3249));
await api.setup();
console.log('set up');
