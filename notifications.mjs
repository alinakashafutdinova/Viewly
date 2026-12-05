import {randomUUID} from 'node:crypto';
import {categories} from './market.mjs';
export const defaultSettings=Object.freeze({telegram:true,orders:true,messages:true,feedback:true,leads:true,reminders:false,match:'off',specialty:'',task:'',currency:'RUB',minimum:0,maximum:0});
export function normalizeSettings(b){
 const bad=()=>{throw Object.assign(Error('Проверьте настройки уведомлений'),{status:400});};
 if(!b||typeof b!=='object'||Array.isArray(b))bad();
 const s={};for(const k of ['telegram','orders','messages','feedback','leads','reminders']){if(typeof b[k]!=='boolean')bad();s[k]=b[k];}
 if(!['off','instant','daily'].includes(b.match)||typeof b.specialty!=='string'||b.specialty&&!Object.hasOwn(categories,b.specialty)||typeof b.task!=='string'||b.task&&(!b.specialty||!categories[b.specialty].includes(b.task))||!['RUB','USD','EUR'].includes(b.currency))bad();
 if([b.minimum,b.maximum].some(x=>!Number.isSafeInteger(x)||x<0||x>100000000000)||b.maximum&&b.minimum>b.maximum)bad();
 return {...s,match:b.match,specialty:b.specialty,task:b.task,currency:b.currency,minimum:b.minimum,maximum:b.maximum};
}
export function filterKey(s){return JSON.stringify([s.match,s.specialty,s.task,s.currency,s.minimum,s.maximum]);}
export function readSettings(row){return row?normalizeSettings(JSON.parse(row.settings)):{...defaultSettings};}
export function allowTelegram(s,kind){
 if(!s.telegram)return false;
 if(kind==='message')return s.messages;
 if(['shared_comment','shared_approved','shared_changes'].includes(kind))return s.feedback;
 if(kind==='lead')return s.leads;
 if(kind==='deadline')return s.reminders;
 if(kind==='match')return s.match==='instant';
 if(kind==='digest')return s.match==='daily';
 return s.orders;
}
export function eventStatement(owner,kind,ref,at=Date.now(),quantity=1){return ['INSERT INTO notification_events(id,owner,kind,ref,quantity,created,seen,telegram_done) VALUES(?,?,?,?,?,?,0,0)',randomUUID(),owner,kind,ref,quantity,at];}
async function add(db,owner,kind,ref,at,quantity=1){
 if(await db.query('SELECT id FROM notification_events WHERE owner=? AND kind=? AND ref=?',owner,kind,ref))return false;
 try{await db.run(...eventStatement(owner,kind,ref,at,quantity));return true;}catch(e){if(!['ER_DUP_ENTRY','SQLITE_CONSTRAINT_UNIQUE'].includes(e.code))throw e;return false;}
}
export async function schedulePage(db,{after='',at=Date.now(),onEvent=()=>{}}={}){
 const rows=await db.all('SELECT p.owner,p.settings,p.since_at FROM notification_prefs p WHERE p.owner>? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=p.owner) ORDER BY p.owner LIMIT 50',after);
 const today=new Date(at).toISOString().slice(0,10),tomorrow=new Date(at+86400000).toISOString().slice(0,10);
 const midnight=Date.parse(today+'T00:00:00Z');
 for(const row of rows){
  const s=readSettings(row),id=row.owner;
  if(s.match!=='off'){
   const start=Math.max(Number(row.since_at),s.match==='daily'?midnight-86400000:at-48*3600000),end=s.match==='daily'?midnight:at;
   const profile=await db.query('SELECT legal_status FROM market_profiles WHERE owner=?',id),status=profile?.legal_status||'unknown',allowed=['any',...(['npd','ip_npd'].includes(status)?['npd']:[]),...(['ip','ip_npd'].includes(status)?['ip']:[]),...(['npd','ip','ip_npd','company'].includes(status)?['business']:[]),...(status==='company'?['company']:[])];
   const args=[id,start,end,s.currency,...allowed],conditions=["o.owner<>?","o.created>=?","o.created<?","o.currency=?","o.legal_requirement IN ("+allowed.map(()=>'?').join(',')+")","o.status='open'","NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner)"];
   for(const [v,c] of [[s.specialty,'o.specialty=?'],[s.task,'o.task=?'],[s.minimum,'o.budget>=?'],[s.maximum,'o.budget<=?']])if(v){conditions.push(c);args.push(v);}
   if(end>start){
    if(s.match==='daily'){
      const key=new Date(midnight-86400000).toISOString().slice(0,10);
      if(!await db.query("SELECT id FROM notification_events WHERE owner=? AND kind='digest' AND ref=?",id,key)){
       const count=Number((await db.query('SELECT COUNT(*) n FROM market_orders o WHERE '+conditions.join(' AND '),...args)).n);
       if(count&&await add(db,id,'digest',key,at,count))onEvent(id,'digest');
      }
    }else{
      const matches=await db.all("SELECT o.id FROM market_orders o WHERE "+conditions.join(' AND ')+" AND NOT EXISTS (SELECT 1 FROM notification_events n WHERE n.owner=? AND n.kind='match' AND n.ref=o.id) ORDER BY o.created DESC,o.id LIMIT 20",...args,id);
      for(const match of matches)if(await add(db,id,'match',match.id,at))onEvent(id,'match');
    }
   }
  }
  if(s.reminders){
    const deadlines=await db.all("SELECT o.id FROM market_orders o WHERE (o.owner=? OR o.worker=?) AND o.status='active' AND o.deadline>=? AND o.deadline<=? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner OR b.owner=o.worker) AND NOT EXISTS (SELECT 1 FROM notification_events n WHERE n.owner=? AND n.kind='deadline' AND n.ref=o.id) ORDER BY o.deadline,o.id LIMIT 30",id,id,today,tomorrow,id);
    for(const order of deadlines)if(await add(db,id,'deadline',order.id,at))onEvent(id,'deadline');
  }
 }
 return rows.length===50?rows.at(-1).owner:'';
}
