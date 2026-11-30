// Run exactly one worker. No token, chat content or private order details are logged.
import {openDatabase} from '../db.mjs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const token=process.env.VIEWLY_TELEGRAM_TOKEN||'',username=process.env.VIEWLY_TELEGRAM_BOT||'';
if(!/^\d+:[A-Za-z0-9_-]+$/.test(token)||!username.toLowerCase().endsWith('bot'))throw Error('Configure VIEWLY_TELEGRAM_TOKEN and VIEWLY_TELEGRAM_BOT');
const origin=new URL(process.env.VIEWLY_ORIGIN||'http://127.0.0.1:3000');
if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password)throw Error('Invalid VIEWLY_ORIGIN');
const db=await openDatabase(path.resolve(process.env.VIEWLY_DATA||path.join(root,'data')));
const hash=v=>createHash('sha256').update(v).digest('hex');
let running=true,offset=0;
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{running=false;});
async function tg(method,body,timeout=15000){
 const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
 const result=await response.json();if(!response.ok||!result.ok)throw Object.assign(Error('Telegram API request failed'),{code:Number(result.error_code||response.status),retry:Math.min(60,Number(result.parameters?.retry_after)||0)});return result.result;
}
const send=(chat,text)=>tg('sendMessage',{chat_id:chat,text,link_preview_options:{is_disabled:true}});
const labels={offer:['Новый отклик на заказ','New offer on your order'],assigned:['Вы выбраны исполнителем','You were selected for an order'],complete:['Заказ завершён','Order completed'],review:['Новый отзыв','New review'],message:['Новое сообщение по заказу','New order message'],invited:['Вас пригласили в заказ','You were invited to an order']};
async function update(u){
 const m=u.message;if(!m||m.chat?.type!=='private'||!m.from||m.from.id!==m.chat.id||typeof m.text!=='string')return;
 const chat=String(m.chat.id);if(!/^\d{1,20}$/.test(chat))return;
 if(m.text.trim()==='/stop'){await db.run('DELETE FROM telegram_links WHERE chat_id=?',chat);await send(chat,'Уведомления отключены / Notifications disabled.');return;}
 const start=/^\/start ([A-Za-z0-9_-]{43})$/.exec(m.text.trim());
 if(!start){if(m.text.trim()==='/start')await send(chat,'Откройте настройки аккаунта Viewly и создайте ссылку подключения. / Open your Viewly account settings to connect.');return;}
 const digest=hash(start[1]),pair=await db.query('SELECT owner,lang FROM telegram_pairs WHERE digest=? AND expires>?',digest,Date.now());
 if(!pair){await send(chat,'Ссылка устарела. / Link expired.');return;}
 if(await db.query('SELECT owner FROM telegram_links WHERE chat_id=? OR owner=?',chat,pair.owner)){await send(chat,'Сначала отключите прежнюю привязку. / Disconnect the existing link first.');return;}
 try{await db.transaction([
 ['INSERT INTO telegram_links(owner,chat_id,created,lang) SELECT p.owner,?,?,p.lang FROM telegram_pairs p WHERE p.digest=? AND p.expires>? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=p.owner)',chat,Date.now(),digest,Date.now()],
 ['DELETE FROM telegram_pairs WHERE digest=?',digest]
 ]);}catch{await send(chat,'Не удалось подключить. / Could not connect.');return;}
 const linked=await db.query('SELECT owner FROM telegram_links WHERE chat_id=?',chat);
 await send(chat,linked?.owner===pair.owner?'Viewly подключён. / Viewly connected. /stop — отключить.':'Ссылка недоступна. / Link unavailable.');
}
async function deliver(){
 const rows=await db.all('SELECT n.id,n.kind,l.chat_id,l.lang FROM market_notices n JOIN telegram_links l ON l.owner=n.owner LEFT JOIN telegram_sent s ON s.notice_id=n.id WHERE s.notice_id IS NULL AND n.created>=l.created AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=n.owner) ORDER BY n.created,n.id LIMIT 30');
 for(const n of rows){if(!running)return;const pair=await db.query('SELECT chat_id FROM telegram_links WHERE chat_id=?',n.chat_id);if(!pair)continue;
  try{const label=(labels[n.kind]||['Новое событие','New activity'])[n.lang==='en'?1:0];await send(n.chat_id,'Viewly · '+label+'\n'+origin.origin+'/?lang='+(n.lang==='en'?'en':'ru'));await db.run('INSERT INTO telegram_sent(notice_id,created) VALUES(?,?)',n.id,Date.now());}
  catch(e){if(e.code===403){await db.run('DELETE FROM telegram_links WHERE chat_id=?',n.chat_id);continue;}if(e.retry)await delay(e.retry*1000);break;}
  await delay(100);
 }
}
try{
 const me=await tg('getMe',{});if(me.username?.toLowerCase()!==username.toLowerCase())throw Error('Bot username does not match token');
 console.log('Viewly Telegram worker started');
 while(running){try{const updates=await tg('getUpdates',{offset,timeout:10,allowed_updates:['message']},15000);for(const u of updates){try{await update(u);}catch{console.error('Telegram update processing failed');}offset=u.update_id+1;}await deliver();}catch(e){console.error('Telegram worker request failed');await delay(Math.max(3,e.retry||0)*1000);}}
}catch{console.error('Telegram worker initialization failed');process.exitCode=1;}finally{await db.close();}
