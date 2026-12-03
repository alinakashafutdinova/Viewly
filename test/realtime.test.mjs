import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHmac,createHash,randomUUID} from 'node:crypto';
import {createRealtime} from '../realtime.mjs';
test('realtime disabled by default',async()=>{const r=createRealtime({});assert.deepEqual(r.config,{enabled:false});assert.equal(r.authorize('a','1.2',r.orders),null);assert.equal(await r.publish([r.orders],'order-created'),false);});
test('realtime authorization and payload',async()=>{
 const env={PUSHER_APP_ID:'123',PUSHER_KEY:'fixture-key',PUSHER_SECRET:randomUUID(),PUSHER_CLUSTER:'eu'};
 const calls=[],r=createRealtime(env,async(url,options)=>{calls.push({url,options});return {ok:true};});
 const user=randomUUID(),other=randomUUID(),socket='123.456',channel=r.personal(user);
 assert.equal(r.authorize(user,socket,r.personal(other)),null);assert.equal(r.authorize(user,'invalid',channel),null);
 assert.equal(r.authorize(user,socket,channel).auth,env.PUSHER_KEY+':'+createHmac('sha256',env.PUSHER_SECRET).update(socket+':'+channel).digest('hex'));
 assert.ok(r.authorize(user,socket,r.orders));assert.equal('secret' in r.config,false);
 assert.equal(await r.publish([channel,channel],'chat-changed'),true);
 const {url,options}=calls[0],parsed=new URL(url),sig=parsed.searchParams.get('auth_signature');parsed.searchParams.delete('auth_signature');
 assert.equal(sig,createHmac('sha256',env.PUSHER_SECRET).update('POST\n'+parsed.pathname+'\n'+parsed.searchParams.toString()).digest('hex'));
 assert.equal(parsed.searchParams.get('body_md5'),createHash('md5').update(options.body).digest('hex'));
 assert.deepEqual(JSON.parse(options.body),{name:'chat-changed',channels:[channel],data:'{}'});
});
