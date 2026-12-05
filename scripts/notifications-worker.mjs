// Single scheduler process; same database as Viewly, no Telegram credentials required.
import {openDatabase} from '../db.mjs';
import {schedulePage} from '../notifications.mjs';
import {createRealtime} from '../realtime.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const db=await openDatabase(path.resolve(process.env.VIEWLY_DATA||path.join(root,'data')));
const realtime=createRealtime();
let running=true,after='';
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{running=false;});
try{
 do{try{const changed=new Set(),matched=new Set();after=await schedulePage(db,{after,onEvent:(id,kind)=>(kind==='match'?matched:changed).add(realtime.personal(id))});if(realtime.enabled){await Promise.all([realtime.publish([...changed],'account-changed'),realtime.publish([...matched],'matching-orders')]);}}catch{console.error('Notification schedule failed');after='';if(process.argv.includes('--once')){process.exitCode=1;break;}}
 if(process.argv.includes('--once')&&!after)break;
 if(running)await delay(after?1000:60000);
 }while(running);
}finally{await db.close();}
