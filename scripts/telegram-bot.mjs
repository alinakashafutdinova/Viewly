import {normalizeLanguage} from '../languages.mjs';
// Run exactly one worker. No token, chat content or private order details are logged.
import {openDatabase} from '../db.mjs';
import {readSettings,allowTelegram} from '../notifications.mjs';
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
const labels={moderation_withdrawn:['Заказ снят с публикации модератором','Order withdrawn by moderation'],workspace_review:['Работы доступны для согласования','Work ready for review'],plan_submitted:['Этап отправлен на проверку','Stage submitted for review'],plan_approved:['Этап согласован','Stage approved'],plan_changes:['Запрошены правки этапа','Stage changes requested'],offer:['Новый отклик на заказ','New offer on your order'],assigned:['Вы выбраны исполнителем','You were selected for an order'],complete:['Заказ завершён','Order completed'],review:['Новый отзыв','New review'],message:['Новое сообщение по заказу','New order message'],invited:['Вас пригласили в заказ','You were invited to an order'],lead:['Новая заявка из портфолио','New portfolio enquiry'],shared_comment:['Новое замечание к работе','New feedback on your work'],shared_approved:['Работа согласована','Work approved'],shared_changes:['Запрошены правки','Changes requested'],deadline:['Приближается срок заказа','Order deadline approaching'],match:['Новый подходящий заказ','New matching order'],digest:['Ежедневная подборка заказов','Daily order digest']};
async function update(u){
 const m=u.message;if(!m||m.chat?.type!=='private'||!m.from||m.from.id!==m.chat.id||typeof m.text!=='string')return;
 const chat=String(m.chat.id);if(!/^\d{1,20}$/.test(chat))return;
 if(m.text.trim()==='/stop'){await db.run('DELETE FROM telegram_links WHERE chat_id=?',chat);await send(chat,'Уведомления отключены / Notifications disabled.');return;}
 const start=/^\/start ([A-Za-z0-9_-]{43})$/.exec(m.text.trim());
 if(!start){if(m.text.trim()==='/start')await send(chat,'Откройте настройки аккаунта Talown и создайте ссылку подключения. / Open your Talown account settings to connect.');return;}
 const digest=hash(start[1]),pair=await db.query('SELECT owner,lang FROM telegram_pairs WHERE digest=? AND expires>?',digest,Date.now());
 if(!pair){await send(chat,'Ссылка устарела. / Link expired.');return;}
 if(await db.query('SELECT owner FROM telegram_links WHERE chat_id=? OR owner=?',chat,pair.owner)){await send(chat,'Сначала отключите прежнюю привязку. / Disconnect the existing link first.');return;}
 try{await db.transaction([
 ['INSERT INTO telegram_links(owner,chat_id,created,lang) SELECT p.owner,?,?,p.lang FROM telegram_pairs p WHERE p.digest=? AND p.expires>? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=p.owner)',chat,Date.now(),digest,Date.now()],
 ['DELETE FROM telegram_pairs WHERE digest=?',digest]
 ]);}catch{await send(chat,'Не удалось подключить. / Could not connect.');return;}
 const linked=await db.query('SELECT owner FROM telegram_links WHERE chat_id=?',chat);
 await send(chat,linked?.owner===pair.owner?'Talown подключён. / Talown connected. /stop — отключить.':'Ссылка недоступна. / Link unavailable.');
}
async function deliver(){
 const cutoff=Date.now()-48*3600000;
 const legacy=await db.all('SELECT n.id,n.owner,n.kind,n.created,1 AS quantity,l.chat_id,l.lang,l.created AS linked_at FROM market_notices n JOIN telegram_links l ON l.owner=n.owner LEFT JOIN telegram_sent s ON s.notice_id=n.id WHERE s.notice_id IS NULL AND n.created>=l.created AND n.created>=? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=n.owner) ORDER BY n.created,n.id LIMIT 30',cutoff);
 const extra=await db.all('SELECT n.id,n.owner,n.kind,n.ref,n.created,n.quantity,l.chat_id,l.lang,l.created AS linked_at FROM notification_events n JOIN telegram_links l ON l.owner=n.owner WHERE n.telegram_done=0 AND n.created>=l.created AND n.created>=? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=n.owner) ORDER BY n.created,n.id LIMIT 30',cutoff);
 for(const n of [...legacy.map(x=>({...x,legacy:true})),...extra].sort((a,b)=>Number(a.created)-Number(b.created)).slice(0,30)){
  if(!running)return;
  // Recheck identity, not merely chat_id: a disconnected chat may now belong to another account.
  const link=await db.query('SELECT l.owner,l.chat_id,l.created,l.lang FROM telegram_links l WHERE l.owner=? AND l.chat_id=? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=l.owner)',n.owner,n.chat_id);
  if(!link||Number(link.created)!==Number(n.linked_at))continue;
  const row=await db.query('SELECT settings,since_at FROM notification_prefs WHERE owner=?',n.owner),prefs=readSettings(row);
  const mark=()=>n.legacy?db.run('INSERT INTO telegram_sent(notice_id,created) VALUES(?,?)',n.id,Date.now()):db.run('UPDATE notification_events SET telegram_done=1 WHERE id=? AND owner=?',n.id,n.owner);
  if(!allowTelegram(prefs,n.kind)||['match','digest'].includes(n.kind)&&Number(n.created)<Number(row?.since_at||0)){await mark();continue;}
  if(['match','deadline'].includes(n.kind)){const order=await db.query('SELECT o.status,o.owner,o.worker FROM market_orders o WHERE o.id=? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner OR b.owner=o.worker)',n.ref);
    if(!order||n.kind==='match'&&order.status!=='open'||n.kind==='deadline'&&(order.status!=='active'||![order.owner,order.worker].includes(n.owner))){await mark();continue;}}
  try{const label=(labels[n.kind]||['Новое событие','New activity'])[link.lang==='ru'?0:1];await send(link.chat_id,'Talown · '+label+(n.kind==='digest'?': '+Number(n.quantity):'')+'\n'+origin.origin+'/?lang='+normalizeLanguage(link.lang));await mark();}
  catch(e){if(e.code===403){await db.run('DELETE FROM telegram_links WHERE owner=? AND chat_id=? AND created=?',n.owner,n.chat_id,n.linked_at);continue;}if(e.retry)await delay(e.retry*1000);break;}
  await delay(100);
 }
}

try{
 const me=await tg('getMe',{});if(me.username?.toLowerCase()!==username.toLowerCase())throw Error('Bot username does not match token');
 console.log('Talown Telegram worker started');
 while(running){try{const updates=await tg('getUpdates',{offset,timeout:10,allowed_updates:['message']},15000);for(const u of updates){try{await update(u);}catch{console.error('Telegram update processing failed');}offset=u.update_id+1;}await deliver();}catch(e){console.error('Telegram worker request failed');await delay(Math.max(3,e.retry||0)*1000);}}
}catch{console.error('Telegram worker initialization failed');process.exitCode=1;}finally{await db.close();}
