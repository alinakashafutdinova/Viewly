import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings,normalizeSettings,filterKey,allowTelegram,schedulePage} from '../notifications.mjs';
test('notification settings are validated and delivery honors opt-outs',()=>{
 const s=normalizeSettings({...defaultSettings,match:'daily',specialty:'design',task:'branding',minimum:1000,maximum:5000});
 assert.equal(allowTelegram(s,'digest'),true);assert.equal(allowTelegram(s,'match'),false);
 assert.equal(allowTelegram({...s,messages:false},'message'),false);
 assert.equal(allowTelegram({...s,telegram:false},'offer'),false);
 assert.equal(filterKey({...s,telegram:false}),filterKey(s));assert.notEqual(filterKey({...s,minimum:2000}),filterKey(s));
 for(const b of [{...s,task:'website'},{...s,minimum:6000},{...s,minimum:1.5},{...s,orders:'true'}])assert.throws(()=>normalizeSettings(b),{status:400});
});
test('daily digest counts only previous UTC day and is deduplicated',async()=>{
 const at=Date.parse('2026-12-01T10:00:00Z'),owner='test-owner',settings={...defaultSettings,match:'daily',specialty:'design',task:'branding',minimum:1000};
 let added=[],countCalls=0,events=[];
 const db={all:async(sql,...args)=>{assert.match(sql,/notification_prefs/);return [{owner,settings:JSON.stringify(settings),since_at:Date.parse('2026-11-29T00:00:00Z')}];},query:async(sql,...args)=>{
 if(sql.includes('COUNT(*)')){countCalls++;assert.deepEqual(args,[owner,Date.parse('2026-11-30T00:00:00Z'),Date.parse('2026-12-01T00:00:00Z'),'RUB','any','design','branding',1000]);return {n:3};}
 return added.find(x=>x[2]===owner&&x[3]==='digest'&&x[4]==='2026-11-30');
 },run:async(...a)=>{added.push(a);}};
 const onEvent=(id,kind)=>events.push([id,kind]);await schedulePage(db,{at,onEvent});await schedulePage(db,{at:at+60000,onEvent});assert.deepEqual(events,[[owner,'digest']]);
 assert.equal(added.length,1);assert.equal(added[0][5],3);assert.equal(countCalls,1);
});
