import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import path from 'node:path';
import os from 'node:os';

test('device sessions are private and individually revocable',async()=>{
 const data=await mkdtemp(path.join(os.tmpdir(),'talown-sessions-'));
 const sock=net.createServer();sock.listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;await new Promise(r=>sock.close(r));
 const origin='http://127.0.0.1:'+port,child=spawn(process.execPath,['server.mjs'],{env:{...process.env,DATABASE_URL:'',VIEWLY_DATA:data,NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),VIEWLY_ORIGIN:origin},stdio:'inherit'});
 try{
  let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(origin+'/api/health')).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready);
  const credentials={email:randomUUID()+'@example.test',password:randomUUID()};
  async function auth(route,body,ua){const response=await fetch(origin+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','User-Agent':ua},body:JSON.stringify(body)});assert.equal(response.status,200);return response.headers.get('set-cookie').split(';')[0];}
  const owner=await auth('register',credentials,'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15');
  const second=await auth('login',credentials,'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/605.1.15');
  const outsider=await auth('register',{email:randomUUID()+'@example.test',password:randomUUID()},'test');
  const call=(cookie,p,method='GET')=>fetch(origin+p,{method,headers:{Cookie:cookie}});
  const base='/api/account/sessions',list=await(await call(owner,base)).json();assert.equal(list.count,2);
  const current=list.sessions.find(x=>x.current),other=list.sessions.find(x=>!x.current);
  assert.equal(current.device,'macOS · Safari');assert.equal(other.device,'iOS / iPadOS · Safari');assert.ok(other.issued_at>0);assert.ok(other.last_seen>=other.issued_at);
  assert.deepEqual(Object.keys(other).sort(),['current','device','expires','id','issued_at','last_seen'].sort());
  assert.equal((await call(outsider,base+'/'+other.id,'DELETE')).status,404);
  assert.equal((await call(owner,base+'/'+current.id,'DELETE')).status,409);
  assert.equal((await call(owner,base+'/'+other.id,'DELETE')).status,200);
  assert.equal((await call(second,'/api/me')).status,401);assert.equal((await call(owner,'/api/me')).status,200);
  assert.equal((await(await call(owner,base)).json()).count,1);
 }finally{if(child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}await rm(data,{recursive:true,force:true});}
});
