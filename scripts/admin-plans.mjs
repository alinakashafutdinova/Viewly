// Operator-only CLI. Stop the HTTP process before changing production data.
import {openDatabase} from '../db.mjs';
import {plans} from '../plans.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir} from 'node:fs/promises';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const data=path.resolve(process.env.VIEWLY_DATA||path.join(root,'data'));
const [cmd,email,plan,days,...extra]=process.argv.slice(2);
if(extra.length||!['list','grant','revoke'].includes(cmd)||cmd==='list'&&email||cmd==='revoke'&&plan||cmd!=='list'&&!email||cmd==='grant'&&(!['pro','business'].includes(plan)||!/^\d+$/.test(days||'')||Number(days)<1||Number(days)>366)){
  console.error('Usage: npm run admin:plans -- list | grant EMAIL pro|business DAYS | revoke EMAIL');process.exit(1);
}
await mkdir(data,{recursive:true,mode:0o700});
const db=await openDatabase(data);
try{
  if(cmd==='list'){
    const rows=await db.all('SELECT u.email,r.plan,r.created FROM plan_requests r JOIN users u ON u.id=r.owner ORDER BY r.created ASC LIMIT 500');
    console.table(rows.map(x=>({...x,created:new Date(Number(x.created)).toISOString()})));
  }else{
    const u=await db.query('SELECT id FROM users WHERE email=?',email.trim().toLowerCase());if(!u)throw Error('Account not found');
    const chosen=cmd==='grant'?plan:'free',expires=cmd==='grant'?Date.now()+Number(days)*86400000:0;
    await db.transaction([
      ['DELETE FROM subscriptions WHERE owner=?',u.id],
      ...(cmd==='grant'?[['INSERT INTO subscriptions(owner,plan,expires) VALUES(?,?,?)',u.id,chosen,expires]]:[]),
      ['DELETE FROM plan_requests WHERE owner=?',u.id],
      ['INSERT INTO subscription_events(id,owner,plan,expires,created) VALUES(?,?,?,?,?)',randomUUID(),u.id,chosen,expires,Date.now()],
      ['INSERT INTO admin_audit(id,actor,target,action,detail,created) VALUES(?,?,?,?,?,?)',randomUUID(),'CLI',email.trim().toLowerCase(),'plan_changed',chosen+(expires?' до '+new Date(expires).toISOString():''),Date.now()]
    ]);
    console.log(JSON.stringify({email:email.trim().toLowerCase(),plan:chosen,expires:expires?new Date(expires).toISOString():null}));
  }
}catch(e){console.error(e.message);process.exitCode=1;}finally{await db.close();}
