import {writeFileSync} from 'node:fs';
import {serverOrigin} from './policy.mjs';
const origin=serverOrigin(process.env.VIEWLY_DESKTOP_ORIGIN||'http://127.0.0.1:3000');
writeFileSync(new URL('./server.json',import.meta.url),JSON.stringify({origin},null,2)+'\n');
console.log('Desktop server:',origin);
