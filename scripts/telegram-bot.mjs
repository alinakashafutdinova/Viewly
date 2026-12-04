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
const commands=[{command:'start',description:'Подключить аккаунт'},{command:'help',description:'Меню TALOWN'},{command:'orders',description:'Мои заказы и проекты'},{command:'new',description:'Подходящие открытые заказы'},{command:'unread',description:'Непрочитанные уведомления'},{command:'read',description:'Отметить уведомления прочитанными'},{command:'settings',description:'Настройки уведомлений'},{command:'site',description:'Открыть TALOWN'},{command:'stop',description:'Отключить Telegram'}];
async function linkedCommand(chat,cmd){
 const link=await db.query('SELECT l.owner,l.lang FROM telegram_links l WHERE l.chat_id=? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=l.owner)',chat);
 if(!link){await send(chat,'Откройте настройки аккаунта TALOWN и создайте ссылку подключения. / Connect in your TALOWN account settings.');return;}
 const id=link.owner,ru=link.lang==='ru',site=origin.origin+'/?lang='+normalizeLanguage(link.lang);
 const say=(r,en)=>send(chat,(ru?r:en)+'\n'+site);
 if(cmd==='/start'||cmd==='/help'){await say('TALOWN · Меню\n/orders — мои заказы и проекты\n/new — открытые заказы по вашим фильтрам\n/unread — уведомления\n/read — отметить уведомления прочитанными\n/settings — настройки\n/site — открыть сайт\n/stop — отключить бота','TALOWN · Menu\n/orders — your orders and projects\n/new — matching open orders\n/unread — notifications\n/read — mark notifications read\n/settings — preferences\n/site — open website\n/stop — disconnect');return;}
 if(cmd==='/site'){await say('Открыть TALOWN','Open TALOWN');return;}
 if(cmd==='/orders'){
  const row=await db.query("SELECT SUM(CASE WHEN o.owner=? AND o.status='open' THEN 1 ELSE 0 END) AS published,SUM(CASE WHEN o.owner=? AND o.status='active' THEN 1 ELSE 0 END) AS customer_active,SUM(CASE WHEN o.worker=? AND o.status='active' THEN 1 ELSE 0 END) AS worker_active FROM market_orders o WHERE (o.owner=? OR o.worker=?) AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner OR b.owner=o.worker)",id,id,id,id,id);
  await say('Мои заказы\nОпубликовано: '+Number(row.published||0)+'\nВ работе как заказчик: '+Number(row.customer_active||0)+'\nВ работе как исполнитель: '+Number(row.worker_active||0),'My orders\nPublished: '+Number(row.published||0)+'\nActive as customer: '+Number(row.customer_active||0)+'\nActive as specialist: '+Number(row.worker_active||0));return;
 }
 if(cmd==='/new'||cmd==='/settings'){
  const prefs=readSettings(await db.query('SELECT settings FROM notification_prefs WHERE owner=?',id));
  if(cmd==='/settings'){await say('Telegram: '+(prefs.telegram?'включён':'выключен')+'\nПодборка заказов: '+({off:'выключена',instant:'по мере появления',daily:'ежедневно'}[prefs.match])+'\nИзменить фильтры и события можно в настройках аккаунта на сайте.','Telegram: '+(prefs.telegram?'on':'off')+'\nOrder digest: '+prefs.match+'\nChange filters and events in your account settings.');return;}
  const profile=await db.query('SELECT legal_status FROM market_profiles WHERE owner=?',id),status=profile?.legal_status||'unknown',allowed=['any',...(['npd','ip_npd'].includes(status)?['npd']:[]),...(['ip','ip_npd'].includes(status)?['ip']:[]),...(['npd','ip','ip_npd','company'].includes(status)?['business']:[]),...(status==='company'?['company']:[])];
  const args=[id,...allowed],where=["o.status='open'","o.owner<>?","o.legal_requirement IN ("+allowed.map(()=>'?').join(',')+")","NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner)"];
  if(prefs.match!=='off'){for(const [v,c] of [[prefs.currency,'o.currency=?'],[prefs.specialty,'o.specialty=?'],[prefs.task,'o.task=?'],[prefs.minimum,'o.budget>=?'],[prefs.maximum,'o.budget<=?']])if(v){where.push(c);args.push(v);}}
  const count=Number((await db.query('SELECT COUNT(*) n FROM market_orders o WHERE '+where.join(' AND '),...args)).n);
  await say('Доступные открытые заказы: '+count+(prefs.match==='off'?'\nПерсональная подборка выключена.':'\nУчтены ваши фильтры подборки и заявленный статус.'),'Available open orders: '+count+(prefs.match==='off'?'\nPersonal matching is disabled.':'\nYour matching filters and declared status are applied.'));return;
 }
 if(cmd==='/read'){await db.transaction([['UPDATE market_notices SET seen=1 WHERE owner=? AND EXISTS (SELECT 1 FROM telegram_links l WHERE l.owner=? AND l.chat_id=?)',id,id,chat],['UPDATE notification_events SET seen=1 WHERE owner=? AND EXISTS (SELECT 1 FROM telegram_links l WHERE l.owner=? AND l.chat_id=?)',id,id,chat]]);await say('Уведомления отмечены прочитанными. Сообщения в чатах не изменены.','Notifications marked read. Chat messages are unchanged.');return;}
 if(cmd==='/unread'){const [market,smart]=await Promise.all([db.query('SELECT COUNT(*) n FROM market_notices WHERE owner=? AND seen=0',id),db.query('SELECT COUNT(*) n FROM notification_events WHERE owner=? AND seen=0',id)]);await say('Уведомления: '+Number(market.n)+'\nПодборки и напоминания: '+Number(smart.n),'Notifications: '+Number(market.n)+'\nMatches and reminders: '+Number(smart.n));return;}
 await say('Команды доступны в /help.','See /help for commands.');
}
async function update(u){
 const m=u.message;if(!m||m.chat?.type!=='private'||!m.from||m.from.id!==m.chat.id||typeof m.text!=='string')return;
 const chat=String(m.chat.id);if(!/^\d{1,20}$/.test(chat))return;
 if(m.text.trim()==='/stop'){await db.run('DELETE FROM telegram_links WHERE chat_id=?',chat);await send(chat,'Уведомления отключены / Notifications disabled.');return;}
 const start=/^\/start ([A-Za-z0-9_-]{43})$/.exec(m.text.trim());
 if(!start){if(/^\/[a-z]+$/.test(m.text.trim()))await linkedCommand(chat,m.text.trim());return;}
 const digest=hash(start[1]),pair=await db.query('SELECT owner,lang FROM telegram_pairs WHERE digest=? AND expires>?',digest,Date.now());
 if(!pair){await send(chat,'Ссылка устарела. / Link expired.');return;}
 if(await db.query('SELECT owner FROM telegram_links WHERE chat_id=? OR owner=?',chat,pair.owner)){await send(chat,'Сначала отключите прежнюю привязку. / Disconnect the existing link first.');return;}
 try{await db.transaction([
 ['INSERT INTO telegram_links(owner,chat_id,created,lang) SELECT p.owner,?,?,p.lang FROM telegram_pairs p WHERE p.digest=? AND p.expires>? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=p.owner)',chat,Date.now(),digest,Date.now()],
 ['DELETE FROM telegram_pairs WHERE digest=?',digest]
 ]);}catch{await send(chat,'Не удалось подключить. / Could not connect.');return;}
 const linked=await db.query('SELECT owner FROM telegram_links WHERE chat_id=?',chat);
 await send(chat,linked?.owner===pair.owner?'TALOWN подключён. / TALOWN connected. /help — меню, /stop — отключить.':'Ссылка недоступна. / Link unavailable.');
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
 try{await tg('setMyCommands',{commands});}catch{console.warn('TALOWN Telegram command menu unavailable');}
 console.log('Talown Telegram worker started');
 while(running){try{const updates=await tg('getUpdates',{offset,timeout:10,allowed_updates:['message']},15000);for(const u of updates){try{await update(u);}catch{console.error('Telegram update processing failed');}offset=u.update_id+1;}await deliver();}catch(e){console.error('Telegram worker request failed');await delay(Math.max(3,e.retry||0)*1000);}}
}catch{console.error('Telegram worker initialization failed');process.exitCode=1;}finally{await db.close();}
