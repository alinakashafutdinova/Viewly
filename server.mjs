import http from 'node:http';
import { openDatabase } from './db.mjs';
import { plans,effectivePlan } from './plans.mjs';
import {createMailer,validMailbox} from './mail.mjs';
import {marketHandler} from './market.mjs';
import {createRealtime} from './realtime.mjs';
import {normalizeSettings,readSettings,filterKey,eventStatement} from './notifications.mjs';
import {localizeHtml,translate,normalizeLanguage} from './i18n.mjs';
import { normalizePortfolio, normalizeLead, publicPage, imageIds } from './portfolio.mjs';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash, createHmac } from 'node:crypto';
import { mkdir, writeFile, readdir, rm, stat, readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const data=path.resolve(process.env.VIEWLY_DATA || path.join(root,'data'));
await mkdir(data,{recursive:true,mode:0o700});
const {query,all,run,transaction,close}=await openDatabase(data);
const now=()=>Date.now();
const token=()=>randomBytes(32).toString('base64url');
const hash=t=>createHash('sha256').update(t).digest('hex');
const MAX=20*1024*1024;
const QUOTA=process.env.VIEWLY_QUOTA_BYTES===undefined?Infinity:Number(process.env.VIEWLY_QUOTA_BYTES);
if(process.env.VIEWLY_QUOTA_BYTES!==undefined&&(!Number.isSafeInteger(QUOTA)||QUOTA<1))throw Error('Invalid VIEWLY_QUOTA_BYTES');
async function entitlement(owner){return effectivePlan(await query('SELECT plan,expires FROM subscriptions WHERE owner=?',owner),now(),QUOTA);}
async function billing(owner){const plan=await entitlement(owner),request=await query('SELECT plan,created FROM plan_requests WHERE owner=?',owner);const projectCount=Number((await query('SELECT COUNT(*) n FROM projects WHERE owner=?',owner)).n),leadCount=Number((await query('SELECT COUNT(*) n FROM portfolio_leads WHERE owner=?',owner)).n);return {plan,request:request?{...request,created:Number(request.created)}:null,usage:{projects:projectCount,leads:leadCount,storageBytes:await usage(owner)},plans:Object.values(plans),billingMode:'manual',trialAvailable:process.env.VIEWLY_TRIALS==='1'&&(!mailer.enabled&&!secure||!!(await query('SELECT verified_at FROM users WHERE id=?',owner))?.verified_at)&&plan.id==='free'&&!await query('SELECT owner FROM trials WHERE owner=?',owner)&&!await query('SELECT id FROM subscription_events WHERE owner=? AND plan<>? LIMIT 1',owner,'free')};}
const busyOwners=new Set();
function lock(owner){if(busyOwners.has(owner))fail(409,'Другая операция с проектом ещё выполняется');busyOwners.add(owner);return ()=>busyOwners.delete(owner);}
async function usage(owner){const r=await query('SELECT COALESCE(SUM(files.stored_bytes),0) n FROM files JOIN projects ON projects.id=files.project WHERE projects.owner=?',owner);const images=await query('SELECT COALESCE(SUM(bytes),0) n FROM portfolio_images WHERE owner=?',owner);const chatImages=await query('SELECT COALESCE(SUM(bytes),0) n FROM market_chat_images WHERE owner=?',owner);return Number(r.n)+Number(images.n)+Number(chatImages.n);}
async function removeFolder(id){try{await rm(folder(id),{recursive:true,force:true});}catch(e){console.error('Storage cleanup failed for',id,e.code);}}
const TTL=7*24*3600*1000;
const secure=process.env.NODE_ENV==='production';
const mailer=createMailer(data);
if(secure && !process.env.VIEWLY_ORIGIN) throw Error('VIEWLY_ORIGIN is required in production');
const execute=promisify(execFile);
const dockerMode=process.env.VIEWLY_RENDER_DOCKER==='1';
const officeMode=dockerMode||process.env.VIEWLY_OFFICE==='1';
function uploadOptions(req,proj,name){
  const quality=req.headers['x-viewly-quality']||'standard',opacity=req.headers['x-viewly-opacity']||'standard';
  if(!['compact','standard','detail'].includes(quality)||!['soft','standard','strong'].includes(opacity))fail(400,'Некорректные настройки превью');
  let label;try{label=decodeURIComponent(String(req.headers['x-viewly-watermark']??encodeURIComponent(proj.client.slice(0,60))));}catch{fail(400,'Некорректный водяной знак');}
  if(label.length>60||/[\x00-\x1f\x7f]/.test(label))fail(400,'Водяной знак: до 60 символов без переносов');
  const extension=path.extname(name).toLowerCase();
  if(!['.pdf','.png','.jpg','.jpeg','.webp','.docx','.pptx'].includes(extension))fail(415,'Формат файла не поддерживается');
  const office=['.docx','.pptx'].includes(extension);
  if(office&&!officeMode)fail(503,'Для Word и PowerPoint включите Docker-конвертер (см. README)');
  return {quality,opacity,label,extension,office};
}
async function renderFile(dir,reference,settings){
  const args=[dir,reference,JSON.stringify(settings)];
  if(!dockerMode&&!settings.office){
    await execute(process.env.PYTHON||path.join(root,'.venv','bin','python'),[path.join(root,'renderer.py'),...args],{timeout:45000,maxBuffer:16384});return;
  }
  const name='viewly-render-'+randomUUID();
  try{
    await execute('docker',['run','--rm','--name',name,'--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','768m','--cpus','1','--pids-limit','128','--tmpfs','/tmp:rw,nosuid,nodev,size=256m','--user',String(process.getuid?.()??1000)+':'+String(process.getgid?.()??1000),'--mount','type=bind,source='+dir+',target=/work','--env','HOME=/tmp','--env','VIEWLY_SANDBOX=1','viewly-renderer:0.4','/work',reference,JSON.stringify(settings)],{timeout:65000,maxBuffer:32768});
  }finally{await execute('docker',['rm','-f',name],{timeout:10000,maxBuffer:4096}).catch(()=>{});}
}
let rendering=0;
const attempts=new Map();
function limit(key,cap,window=60000){
  const t=now();
  if(attempts.size>10000){for(const [k,v] of attempts)if(v.until<t)attempts.delete(k);}
  let a=attempts.get(key);
  if(!a||a.until<t){if(attempts.size>=10000)fail(429,'Попробуйте позже');a={n:0,until:t+window};attempts.set(key,a);}
  if(++a.n>cap)fail(429,'Слишком много запросов. Попробуйте позже.');
}
function fail(status,message){throw Object.assign(new Error(message),{status});}
function text(v,max=160){if(typeof v!=='string'||!v.trim()||v.trim().length>max)fail(400,'Проверьте заполнение полей');return v.trim();}
function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
async function body(req,max=16384){
  if(Number(req.headers['content-length'])>max)fail(413,'Файл или запрос слишком большой');
  const chunks=[];let n=0;
  for await(const chunk of req){n+=chunk.length;if(n>max)fail(413,'Файл или запрос слишком большой');chunks.push(chunk);}
  return Buffer.concat(chunks);
}
async function input(req,max=16384){
  if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'Ожидается JSON');
  try{const b=JSON.parse((await body(req,max)).toString());if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Некорректный запрос');return b;}
  catch(e){if(e.status)throw e;fail(400,'Некорректный JSON');}
}
function password(p,salt=randomBytes(16).toString('hex')){
  return salt+':'+scryptSync(p,salt,64).toString('hex');
}
function matches(p,stored){
  const a=Buffer.from(password(p,stored.split(':')[0])),b=Buffer.from(stored);
  return a.length===b.length&&timingSafeEqual(a,b);
}
function cookie(req){return /(?:^|;\s*)viewly=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie||'')?.[1];}
function deviceLabel(ua){const v=String(ua||'').slice(0,500);const os=/iPhone|iPad|iPod/i.test(v)?'iOS / iPadOS':/Android/i.test(v)?'Android':/Windows/i.test(v)?'Windows':/Macintosh|Mac OS X/i.test(v)?'macOS':/Linux/i.test(v)?'Linux':'Unknown OS';const browser=/Edg(?:A|iOS)?\//i.test(v)?'Edge':/OPR\//i.test(v)?'Opera':/Firefox|FxiOS/i.test(v)?'Firefox':/Chrome|CriOS/i.test(v)?'Chrome':/Safari/i.test(v)?'Safari':'Unknown browser';return os+' · '+browser;}
async function session(res,id,req){
  const t=token(),at=now();
  await run('DELETE FROM sessions WHERE expires<?',now());
  await run('INSERT INTO sessions(hash,user_id,expires,public_id,device,issued_at,last_seen) VALUES(?,?,?,?,?,?,?)',hash(t),id,at+TTL,randomUUID(),deviceLabel(req.headers['user-agent']),at,at);
  res.setHeader('Set-Cookie','viewly='+t+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800'+(secure?'; Secure':''));
}
async function user(req){
  const t=cookie(req);
  if(!t)fail(401,'Войдите в аккаунт');
  const u=await query('SELECT users.id, email, verified_at, sessions.last_seen AS session_seen FROM sessions JOIN users ON users.id=sessions.user_id WHERE hash=? AND expires>?',hash(t),now());
  if(!u)fail(401,'Войдите в аккаунт');if(await query('SELECT owner FROM account_blocks WHERE owner=?',u.id))fail(403,'Аккаунт заблокирован');const at=now();if(!u.session_seen||at-Number(u.session_seen)>300000)await run('UPDATE sessions SET last_seen=? WHERE hash=? AND expires>? AND (last_seen IS NULL OR last_seen<?)',at,hash(t),at,at-300000);delete u.session_seen;return u;
}
async function issueAccountToken(u,kind,lang){
  const raw=token(),expires=now()+(kind==='verify'?86400000:1800000);
  await transaction([['DELETE FROM account_tokens WHERE owner=? AND kind=?',u.id,kind],['INSERT INTO account_tokens(owner,kind,digest,expires) VALUES(?,?,?,?)',u.id,kind,hash(raw),expires]]);
  try{await mailer.send(u.email,kind,raw,lang);}catch{await run('DELETE FROM account_tokens WHERE owner=? AND kind=? AND digest=?',u.id,kind,hash(raw));console.error('Account mail delivery failed');return false;}
  return true;
}
async function accountToken(raw,kind){
  if(typeof raw!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(raw))fail(400,'Ссылка недействительна или устарела');
  const row=await query('SELECT owner FROM account_tokens WHERE digest=? AND kind=? AND expires>?',hash(raw),kind,now());
  if(!row)fail(400,'Ссылка недействительна или устарела');return row;
}
async function isAdmin(id){return !!await query('SELECT owner FROM admins WHERE owner=?',id);}
async function admin(req){
  const u=await user(req);if(!await isAdmin(u.id))fail(403,'Недостаточно прав');return u;
}
async function reauthAdmin(u,pass){
  limit('admin-auth:'+u.id,process.env.NODE_ENV==='test'?30:8,300000);
  const row=await query('SELECT password FROM users WHERE id=?',u.id);
  if(typeof pass!=='string'||pass.length>128||!row||!matches(pass,row.password))fail(403,'Подтвердите пароль администратора');
  if(!await isAdmin(u.id))fail(403,'Недостаточно прав');
}
function audit(actor,target,action,detail){return ['INSERT INTO admin_audit(id,actor,target,action,detail,created) VALUES(?,?,?,?,?,?)',randomUUID(),actor,target,action,detail,now()];}
async function adminOverview(){
  const counts=await query('SELECT COUNT(*) n,COALESCE(SUM(CASE WHEN registered_at>=? THEN 1 ELSE 0 END),0) recent,COALESCE(SUM(CASE WHEN registered_at IS NULL THEN 1 ELSE 0 END),0) legacy FROM users',now()-30*86400000);
  const subscriptions=await all("SELECT plan,COUNT(*) n FROM subscriptions WHERE expires>? AND plan IN ('pro','business') GROUP BY plan",now());
  const paid=Object.fromEntries(subscriptions.map(x=>[x.plan,Number(x.n)]));
  const n=Number(counts.n),pro=paid.pro||0,business=paid.business||0;
  const marketCounts=await all('SELECT status,COUNT(*) n FROM market_orders GROUP BY status'),orders={open:0,active:0,completed:0,cancelled:0};for(const row of marketCounts)if(Object.hasOwn(orders,row.status))orders[row.status]=Number(row.n);
  const moderation={orders,blocked:Number((await query('SELECT COUNT(*) n FROM account_blocks')).n),reports:Number((await query("SELECT COUNT(*) n FROM market_reports WHERE status='open'")).n),support:Number((await query("SELECT COUNT(*) n FROM support_tickets WHERE status='open'")).n),specialists:Number((await query('SELECT COUNT(*) n FROM market_profiles p WHERE p.available=1 AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=p.owner)')).n),portfolios:Number((await query('SELECT COUNT(*) n FROM portfolios p WHERE p.published IS NOT NULL AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=p.owner)')).n)};
  return {moderation,users:n,registered30d:Number(counts.recent),legacyRegistrations:Number(counts.legacy),free:n-pro-business,pro,business,requests:Number((await query('SELECT COUNT(*) n FROM plan_requests')).n),projects:Number((await query('SELECT COUNT(*) n FROM projects')).n),files:Number((await query('SELECT COUNT(*) n FROM files')).n),storageBytes:Number((await query('SELECT COALESCE(SUM(stored_bytes),0) n FROM files')).n)+Number((await query('SELECT COALESCE(SUM(bytes),0) n FROM portfolio_images')).n)+Number((await query('SELECT COALESCE(SUM(bytes),0) n FROM market_chat_images')).n),nominalMonthlyRub:pro*plans.pro.priceRub+business*plans.business.priceRub};
}
async function adminUsers(url){
  const search=(url.searchParams.get('q')||'').trim().toLowerCase(),page=Number(url.searchParams.get('page')||1),requested=url.searchParams.get('requested')==='1';
  if(search.length>254||!Number.isInteger(page)||page<1||page>10000)fail(400,'Некорректный фильтр');
  const state=url.searchParams.get('state')||'';if(!['','blocked','active','admin'].includes(state))fail(400,'Некорректный фильтр');
  const where=" WHERE (u.email LIKE ? OR mp.name LIKE ?)"+(requested?' AND r.owner IS NOT NULL':'')+(state==='blocked'?' AND ab.owner IS NOT NULL':state==='active'?' AND ab.owner IS NULL':state==='admin'?' AND a.owner IS NOT NULL':'');
  const from=' FROM users u LEFT JOIN subscriptions s ON s.owner=u.id LEFT JOIN plan_requests r ON r.owner=u.id LEFT JOIN admins a ON a.owner=u.id LEFT JOIN market_profiles mp ON mp.owner=u.id LEFT JOIN account_blocks ab ON ab.owner=u.id'+where;
  const args=['%'+search+'%','%'+search+'%'];
  const total=Number((await query('SELECT COUNT(*) n'+from,...args)).n);
  const rows=await all('SELECT u.id,u.email,mp.name AS profile_name,mp.specialty,u.registered_at,s.plan,s.expires,r.plan AS requested_plan,a.owner AS admin_id,(SELECT COUNT(*) FROM account_blocks b WHERE b.owner=u.id) AS blocked,(SELECT COUNT(*) FROM projects p WHERE p.owner=u.id) AS projects'+from+' ORDER BY u.email,u.id LIMIT 30 OFFSET '+((page-1)*30),...args);
  return {total,page,items:rows.map(r=>({id:r.id,email:r.email,name:r.profile_name||'',specialty:r.specialty||'',registeredAt:r.registered_at===null?null:Number(r.registered_at),plan:effectivePlan(r,now(),QUOTA),requestedPlan:r.requested_plan||null,isAdmin:!!r.admin_id,blocked:!!Number(r.blocked),projects:Number(r.projects)}))};
}

async function adminOrders(url){
 const q=(url.searchParams.get('q')||'').trim(),state=url.searchParams.get('status')||'',page=Number(url.searchParams.get('page')||1);
 if(q.length>160||!['','open','active','completed','cancelled'].includes(state)||!Number.isInteger(page)||page<1||page>10000)fail(400,'Некорректный фильтр');
 const from=' FROM market_orders o JOIN market_profiles p ON p.owner=o.owner LEFT JOIN market_profiles w ON w.owner=o.worker WHERE (o.title LIKE ? OR p.name LIKE ? OR w.name LIKE ? OR o.id=?)'+(state?' AND o.status=?':'');
 const args=['%'+q+'%','%'+q+'%','%'+q+'%',q,...(state?[state]:[])];
 const total=Number((await query('SELECT COUNT(*) n'+from,...args)).n);
 const items=await all('SELECT o.id,o.title,o.specialty,o.task,o.status,o.budget,o.currency,o.deadline,o.created,p.name AS customer,w.name AS specialist,(SELECT COUNT(*) FROM market_offers f WHERE f.order_id=o.id) AS offers'+from+' ORDER BY o.created DESC,o.id LIMIT 30 OFFSET '+((page-1)*30),...args);
 return {total,page,items:items.map(x=>({...x,budget:Number(x.budget),created:Number(x.created),offers:Number(x.offers)}))};
}
function grantStatements(owner,plan,expires){return [['DELETE FROM subscriptions WHERE owner=?',owner],['INSERT INTO subscriptions(owner,plan,expires) VALUES(?,?,?)',owner,plan,expires],['DELETE FROM plan_requests WHERE owner=?',owner],['INSERT INTO subscription_events(id,owner,plan,expires,created) VALUES(?,?,?,?,?)',randomUUID(),owner,plan,expires,now()]];}
async function promoList(){return all('SELECT p.id,p.label,p.plan,p.days,p.max_uses,p.expires,p.disabled,(SELECT COUNT(*) FROM promo_uses WHERE code_id=p.id) AS used FROM promo_codes p ORDER BY p.expires DESC,p.id LIMIT 200');}
async function supportList(owner=null,closed=false){
  return all('SELECT t.id,t.subject,t.status,t.created,t.updated'+(owner?'':',u.email')+' FROM support_tickets t'+(owner?' WHERE t.owner=?':' JOIN users u ON u.id=t.owner WHERE t.status=?')+' ORDER BY t.updated DESC,t.id DESC LIMIT '+(owner?20:100),owner|| (closed?'closed':'open'));
}
async function supportTicket(id,owner=null){
  const t=await query('SELECT t.id,t.owner,t.subject,t.status,t.created,t.updated,u.email FROM support_tickets t JOIN users u ON u.id=t.owner WHERE t.id=?'+(owner?' AND t.owner=?':''),id,...(owner?[owner]:[]));
  if(!t)fail(404,'Обращение не найдено');return t;
}
async function supportDetail(t){const {owner,...safe}=t;return {...safe,messages:await all('SELECT id,actor,message,created FROM support_messages WHERE ticket_id=? ORDER BY created,id',t.id)};}
async function supportChange(t,b,actor){
  if(b.status!==undefined){
    if(!['open','closed'].includes(b.status))fail(400,'Некорректный статус');
    await run('UPDATE support_tickets SET status=?,updated=? WHERE id=?',b.status,now(),t.id);
  }else{
    if(t.status==='closed')fail(409,'Сначала откройте обращение');
    const message=text(b.message,2000);
    if(Number((await query('SELECT COUNT(*) n FROM support_messages WHERE ticket_id=?',t.id)).n)>=50)fail(409,'Лимит сообщений достигнут');
    await transaction([['INSERT INTO support_messages(id,ticket_id,actor,message,created) VALUES(?,?,?,?,?)',randomUUID(),t.id,actor,message,now()],['UPDATE support_tickets SET updated=? WHERE id=?',now(),t.id]]);
  }
  return supportDetail(await supportTicket(t.id,t.owner));
}
async function owned(req,id){
  const u=await user(req);
  const p=await query('SELECT * FROM projects WHERE id=? AND owner=?',id,u.id);
  if(!p)fail(404,'Проект не найден');return p;
}
const accessKey=randomBytes(32);
function accessSignature(p,expiry){return createHmac('sha256',accessKey).update(p.share_hash+':'+p.share_password+':'+expiry).digest('hex');}

async function orderReviewProject(req){
 const id=req.headers['x-viewly-order-review'];if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))fail(404,'Проект недоступен');
 const u=await user(req);
 const p=await query("SELECT p.* FROM market_workspaces w JOIN market_orders o ON o.id=w.order_id JOIN projects p ON p.id=w.project_id AND p.owner=o.worker WHERE o.id=? AND o.owner=? AND o.status IN ('active','completed') AND w.review_enabled=1 AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.worker)",id,u.id);
 if(!p)fail(404,'Проект недоступен');return p;
}
async function shared(req,unlockOnly=false){
  if(req.headers['x-viewly-order-review']!==undefined){if(unlockOnly||req.headers['x-viewly-share']!==undefined)fail(404,'Проект недоступен');return orderReviewProject(req);}
  const t=req.headers['x-viewly-share'];
  if(typeof t!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(t))fail(404,'Ссылка недействительна');
  const p=await query('SELECT * FROM projects WHERE share_hash=? AND expires>?',hash(t),now());
  if(!p||await query('SELECT owner FROM account_blocks WHERE owner=?',p.owner))fail(404,'Ссылка истекла или отозвана');
  if(p.share_password&&!unlockOnly){
    const value=req.headers['x-viewly-access'];
    const grant=typeof value==='string'&&/^(\d{13})\.([a-f0-9]{64})$/.exec(value);
    if(!grant||Number(grant[1])<=now()||Number(grant[1])>Number(p.expires)||!timingSafeEqual(Buffer.from(grant[2]),Buffer.from(accessSignature(p,grant[1]))))fail(401,'Введите пароль для доступа к проекту');
  }
  return p;
}
async function logActivity(projectId,kind,fileName='',unread=false){
  // Activity is informational, not a financial or security audit log.
  try{
    const activityId=randomUUID();await run('INSERT INTO activity(id,project_id,kind,file_name,created,unread) VALUES(?,?,?,?,?,?)',activityId,projectId,kind,fileName,now(),Number(unread));
    if(unread&&['shared_comment','shared_approved','shared_changes'].includes(kind)){const project=await query('SELECT owner FROM projects WHERE id=?',projectId);if(project)await run(...eventStatement(project.owner,kind,activityId));}
    const old=await all('SELECT id FROM activity WHERE project_id=? ORDER BY created DESC,id DESC LIMIT 100 OFFSET 500',projectId);
    for(const row of old)await run('DELETE FROM activity WHERE id=? AND project_id=?',row.id,projectId);
  }catch(e){console.error('Activity write failed:',e.code||e.message);}
}
async function activityList(owner,projectId){
  const where='p.owner=?'+(projectId?' AND p.id=?':'');
  const args=projectId?[owner,projectId]:[owner];
  const items=await all('SELECT a.id,a.project_id,p.title,a.kind,a.file_name,a.created,a.unread FROM activity a JOIN projects p ON p.id=a.project_id WHERE '+where+' ORDER BY a.created DESC,a.id DESC LIMIT 100',...args);
  const unread=await query('SELECT COUNT(*) n FROM activity a JOIN projects p ON p.id=a.project_id WHERE '+where+' AND a.unread=1',...args);
  return {items:items.map(x=>({...x,unread:!!x.unread,created:Number(x.created)})),unread:Number(unread.n)};
}
const decisionKinds=['approved','changes','pending'];
async function fileFeedback(id){
  const events=await all('SELECT id,page,actor,kind,message,resolved,created,pin_x,pin_y FROM feedback WHERE file_id=? ORDER BY created ASC,id ASC',id);
  return {events:events.map(e=>({...e,resolved:!!e.resolved})),status:events.filter(e=>decisionKinds.includes(e.kind)).at(-1)?.kind||'pending'};
}
async function isLatest(f){const r=await query('SELECT MAX(version_no) n FROM files WHERE project=? AND COALESCE(version_group,id)=?',f.project,f.version_group||f.id);return Number(r.n)===Number(f.version_no);}
async function project(p,owner=true){
  const files=await all(`SELECT f.id,f.name,f.pages,f.bytes,COALESCE(f.version_group,f.id) AS version_group,f.version_no,
  COALESCE((SELECT kind FROM feedback WHERE file_id=f.id AND kind IN ('approved','changes','pending') ORDER BY created DESC,id DESC LIMIT 1),'pending') AS review_status,
  (SELECT COUNT(*) FROM feedback WHERE file_id=f.id AND kind='comment' AND resolved=0) AS open_comments
  FROM files f WHERE f.project=? ORDER BY COALESCE(f.version_group,f.id),f.version_no DESC`,p.id);
  const seen=new Set();
  const workspace=owner?await query('SELECT order_id,lead_id,review_enabled FROM market_workspaces WHERE project_id=?',p.id):null;
  return {id:p.id,title:p.title,client:p.client,expires:p.expires,...(workspace?{marketOrder:workspace.order_id,marketLead:workspace.lead_id,marketReview:!!Number(workspace.review_enabled)}:{}),released:!!p.released,created:p.created,...(owner?{passwordProtected:!!p.share_password,viewCount:Number(p.view_count),lastView:Number(p.last_view)}:{}),files:files.map(f=>{const latest=!seen.has(f.version_group);seen.add(f.version_group);return {...f,version_no:Number(f.version_no),is_latest:latest,open_comments:Number(f.open_comments)};})};
}
async function feedbackAccess(req,mode,id){
  const f=await query('SELECT * FROM files WHERE id=?',id);
  if(!f)fail(404,'Файл не найден');
  const proj=mode==='owner'?await owned(req,f.project):await shared(req);
  if(proj.id!==f.project)fail(404,'Файл не найден');
  return {f,proj};
}
function folder(id){return path.join(data,id);}
async function send(res,file,type,disposition){
  const info=await stat(file).catch(()=>null);
  if(!info?.isFile())fail(404,'Файл не найден');
  res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,...(disposition?{'Content-Disposition':disposition}:{})});
  await pipeline(createReadStream(file),res);
}
const crmStages=['new','discussion','proposal','active','done','lost'];
const crmCurrencies=['RUB','USD','EUR'];
function crmText(v,max){if(typeof v!=='string'||v.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v))fail(400,'Проверьте поля заявки');return v.trim();}
function crmFields(b){
  const name=text(b.name,120),contact=crmText(b.contact,254),message=crmText(b.message,2000),title=crmText(b.deal_title,160),notes=crmText(b.notes,4000);
  if(!crmStages.includes(b.stage)||!crmCurrencies.includes(b.currency))fail(400,'Некорректный статус или валюта');
  const amount=b.amount_minor,paid=b.paid_minor;
  if(!Number.isSafeInteger(amount)||!Number.isSafeInteger(paid)||amount<0||amount>100000000000||paid<0||paid>amount)fail(400,'Проверьте сумму заказа и полученную оплату');
  const deadline=crmText(b.deadline,10);
  if(deadline&&(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||new Date(deadline).toISOString().slice(0,10)!==deadline))fail(400,'Некорректный срок');
  return [name,contact,message,title,b.stage,b.currency,amount,paid,deadline,notes];
}
function crmRow(r){return {...r,amount_minor:Number(r.amount_minor),paid_minor:Number(r.paid_minor),payment_count:Number(r.payment_count||0),created:Number(r.created),notes:r.notes||''};}
async function crmList(owner){return (await all('SELECT l.id,l.name,l.contact,l.message,l.deal_title,l.stage,l.currency,l.amount_minor,l.paid_minor,l.deadline,l.notes,l.source,l.created,(SELECT COUNT(*) FROM crm_payments cp WHERE cp.deal_id=l.id) AS payment_count,p.id AS project_id FROM portfolio_leads l LEFT JOIN projects p ON p.id=l.project_id AND p.owner=l.owner WHERE l.owner=? ORDER BY l.created DESC,l.id DESC LIMIT 200',owner)).map(crmRow);}
function financeDate(v){
  const d=crmText(v,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d||d<'1900-01-01'||d>'2100-12-31')fail(400,'Некорректная дата операции');
  return d;
}
function financeAmount(v){if(!Number.isSafeInteger(v)||v<=0||v>100000000000)fail(400,'Введите положительную сумму');return v;}
function financeRows(rows){return rows.map(r=>({...r,amount_minor:Number(r.amount_minor)}));}
async function financeList(owner){
  const payments=financeRows(await all('SELECT cp.id,cp.deal_id,cp.amount_minor,cp.paid_on,cp.note,l.currency,l.deal_title,l.name FROM crm_payments cp JOIN portfolio_leads l ON l.id=cp.deal_id WHERE l.owner=? ORDER BY cp.paid_on DESC,cp.id DESC',owner));
  const expenses=financeRows(await all('SELECT id,currency,amount_minor,spent_on,category,note FROM crm_expenses WHERE owner=? ORDER BY spent_on DESC,id DESC',owner));
  const opening=await all('SELECT l.currency,SUM(l.paid_minor-COALESCE((SELECT SUM(cp.amount_minor) FROM crm_payments cp WHERE cp.deal_id=l.id),0)) AS amount_minor FROM portfolio_leads l WHERE l.owner=? GROUP BY l.currency',owner);
  return {payments,expenses,opening:financeRows(opening)};
}

async function storeChatImage(req,u,id,commit){
 if(!String(req.headers['content-type']||'').startsWith('application/octet-stream'))fail(415,'Ожидается изображение');
 if(rendering>=2)fail(503,'Обработка занята. Повторите позже.');
 const dir=folder(id);rendering++;
 try{
  const bytes=await body(req,5*1024*1024);if(!bytes.length)fail(400,'Пустой файл');
  await mkdir(dir,{mode:0o700});await writeFile(path.join(dir,'source'),bytes,{mode:0o600});
  try{await execute(process.env.PYTHON||path.join(root,'.venv','bin','python'),[path.join(root,'portfolio-image.py'),dir],{timeout:20000,maxBuffer:16384});}catch{fail(422,'Выберите статичное изображение PNG, JPEG или WebP');}
  await rm(path.join(dir,'source'),{force:true});
  const size=(await stat(path.join(dir,'cover.jpg'))).size;
  if(await usage(u.id)+size>(await entitlement(u.id)).storageBytes)fail(413,'Недостаточно места в хранилище');
  await commit(size);
 }catch(e){await removeFolder(id);throw e;}finally{rendering--;}
}
const realtime=createRealtime();
const marketTransaction=async statements=>{const result=await transaction(statements);const targets=statements.filter(row=>String(row[0]).startsWith('INSERT INTO market_notices(')).map(row=>realtime.personal(row[2]));if(targets.length)void realtime.publish(targets,'account-changed');return result;};
const handleMarket=marketHandler({query,all,run,transaction:marketTransaction,user,input,json,fail,text,lock,limit,send,folder,path,secure,mailer,storeChatImage,realtime});
const app=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"+(realtime.enabled?"; connect-src 'self' wss://ws-"+realtime.config.cluster+".pusher.com":""));
  let unlock,lang='ru';
  try{
    const url=new URL(req.url,'http://localhost'),p=url.pathname,m=req.method;
    const selectedLang=req.headers['x-viewly-language']||url.searchParams.get('lang')||(/(?:^|;\s*)viewly_lang=([a-z]{2})(?:;|$)/.exec(req.headers.cookie||'')?.[1]||'ru');
    lang=normalizeLanguage(selectedLang);
    const ip=req.socket.remoteAddress||'unknown';
    limit('all:'+ip,process.env.NODE_ENV==='test'?3000:300);
    if(!['GET','HEAD'].includes(m)){
      const origin=process.env.VIEWLY_ORIGIN||('http://'+req.headers.host);
      if(req.headers.origin&&req.headers.origin!==origin)fail(403,'Недопустимый источник запроса');
      if(req.headers['sec-fetch-site']==='cross-site')fail(403,'Недопустимый источник запроса');
    }
    if(m==='GET'&&p==='/'){
      const html=localizeHtml((await readFile(path.join(root,'public','index.html'),'utf8')).replace('<!-- DEMO_BANNER -->',process.env.VIEWLY_DEMO==='1'&&!secure?'<div class="demo-banner">Демонстрационная версия. Все примеры вымышлены.</div>':''),lang);
      res.setHeader('Content-Language',lang);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);
    }
    if(m==='GET'&&p==='/languages.mjs')return await send(res,path.join(root,'languages.mjs'),'text/javascript; charset=utf-8');
    if(m==='GET'&&p==='/service-catalog.mjs')return await send(res,path.join(root,'service-catalog.mjs'),'text/javascript; charset=utf-8');
    if(m==='GET'&&p==='/i18n.mjs')return await send(res,path.join(root,'i18n.mjs'),'text/javascript; charset=utf-8');
    if(m==='GET'&&p==='/date-picker.js')return await send(res,path.join(root,'public','date-picker.js'),'text/javascript; charset=utf-8');
    if(m==='GET'&&p==='/pusher-client.js'&&realtime.enabled)return await send(res,path.join(root,'node_modules','pusher-js','dist','web','pusher.min.js'),'text/javascript; charset=utf-8');
    if(m==='GET'&&p==='/api/realtime/config'){await user(req);return json(res,realtime.config);}
    if(m==='POST'&&p==='/api/realtime/auth'){const u=await user(req);limit('realtime-auth:'+u.id,60,60000);const b=await input(req),auth=realtime.authorize(u.id,b.socket_id,b.channel_name);if(!auth)fail(403,'Канал недоступен');return json(res,auth);}
    if(m==='GET'&&p==='/app.js')return await send(res,path.join(root,'public','app.js'),'text/javascript; charset=utf-8');
    if(m==='GET'&&p==='/manifest.webmanifest')return await send(res,path.join(root,'public','manifest.webmanifest'),'application/manifest+json; charset=utf-8');
    if(m==='GET'&&p==='/sw.js')return await send(res,path.join(root,'public','sw.js'),'text/javascript; charset=utf-8');
    if(m==='GET'&&p==='/app-icon.svg')return await send(res,path.join(root,'public','app-icon.svg'),'image/svg+xml');
    if(m==='GET'&&p==='/favicon.svg')return await send(res,path.join(root,'public','favicon.svg'),'image/svg+xml');
    if(m==='GET'&&p==='/style.css')return await send(res,path.join(root,'public','style.css'),'text/css; charset=utf-8');
    if(m==='GET'&&p==='/design-system.css')return await send(res,path.join(root,'public','design-system.css'),'text/css; charset=utf-8');
    if(m==='GET'&&p==='/portfolio.css')return await send(res,path.join(root,'public','portfolio.css'),'text/css; charset=utf-8');
    if(m==='GET'&&p==='/portfolio.js')return await send(res,path.join(root,'public','portfolio.js'),'text/javascript; charset=utf-8');
    const draftRoute=/^\/api\/portfolio\/preview(?:\/case\/([a-z0-9-]{3,48}))?$/.exec(p);
    if(draftRoute&&m==='GET'){
      const u=await user(req),row=await query('SELECT draft FROM portfolios WHERE owner=?',u.id);
      if(!row)fail(404,'Сначала сохраните черновик');
      const html=publicPage(JSON.parse(row.draft),{caseKey:draftRoute[1]||null,preview:true});
      res.setHeader('X-Robots-Tag','noindex, nofollow');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);
    }
    const publicRoute=/^\/p\/([a-z0-9-]{3,48})(?:\/image\/([a-f0-9-]{36})|\/(lead)|\/case\/([a-z0-9-]{3,48}))?$/.exec(p);
    if(publicRoute){
      const [,slug,imageId,lead,caseKey]=publicRoute;
      const row=await query('SELECT owner,published FROM portfolios WHERE slug=? AND published IS NOT NULL',slug);
      if(!row||await query('SELECT owner FROM account_blocks WHERE owner=?',row.owner))fail(404,'Портфолио не опубликовано');
      const profile=JSON.parse(row.published);
      if(imageId&&m==='GET'){
        if(!imageIds(profile).includes(imageId)||!await query('SELECT id FROM portfolio_images WHERE id=? AND owner=?',imageId,row.owner))fail(404,'Изображение не найдено');
        return await send(res,path.join(folder(imageId),'cover.jpg'),'image/jpeg');
      }
      if(lead&&m==='POST'){
        if(!profile.acceptLeads)fail(404,'Приём заявок отключён');
        limit('lead:'+ip,6,600000);
        limit('lead-page:'+row.owner,30,3600000);
        const b=normalizeLead(await input(req));
        unlock=lock(row.owner);
        const latest=await query('SELECT published FROM portfolios WHERE owner=? AND slug=?',row.owner,slug);
        if(!latest?.published||!JSON.parse(latest.published).acceptLeads)fail(404,'Приём заявок отключён');
        if(Number((await query('SELECT COUNT(*) n FROM portfolio_leads WHERE owner=?',row.owner)).n)>=(await entitlement(row.owner)).leads)fail(429,'Приём заявок временно приостановлен');
        const leadId=randomUUID();await transaction([['INSERT INTO portfolio_leads(id,owner,name,contact,message,created) VALUES(?,?,?,?,?,?)',leadId,row.owner,b.name,b.contact,b.message,now()],eventStatement(row.owner,'lead',leadId)]);
        return json(res,{ok:true},201);
      }
      if(!imageId&&!lead&&m==='GET'){const html=publicPage(profile,{caseKey:caseKey||null});res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);}
      fail(405,'Метод не поддерживается');
    }
    if(p==='/api/portfolio'&&['GET','PUT','DELETE'].includes(m)){
      const u=await user(req);
      if(m==='GET'){
        const row=await query('SELECT slug,draft,published FROM portfolios WHERE owner=?',u.id);
        return json(res,{draft:row?normalizePortfolio(JSON.parse(row.draft)):null,published:!!row?.published,images:await all('SELECT id,bytes FROM portfolio_images WHERE owner=? ORDER BY created DESC',u.id)});
      }
      unlock=lock(u.id);
      if(m==='DELETE'){await run('UPDATE portfolios SET published=NULL WHERE owner=?',u.id);return json(res,{ok:true});}
      const b=await input(req,96*1024),profile=normalizePortfolio(b);
      for(const id of imageIds(profile))if(!await query('SELECT id FROM portfolio_images WHERE id=? AND owner=?',id,u.id))fail(400,'Обложка не найдена');
      const current=await query('SELECT slug,published FROM portfolios WHERE owner=?',u.id);
      if(current?.published&&current.slug!==profile.slug)fail(409,'Сначала снимите сайт с публикации для смены адреса');
      if(await query('SELECT owner FROM portfolios WHERE slug=? AND owner<>?',profile.slug,u.id))fail(409,'Этот адрес уже занят');
      const draft=JSON.stringify(profile),published=b.publish===true?draft:current?.published||null;
      try{if(current)await run('UPDATE portfolios SET slug=?,draft=?,published=?,updated=? WHERE owner=?',profile.slug,draft,published,now(),u.id);
      else await run('INSERT INTO portfolios(owner,slug,draft,published,updated) VALUES(?,?,?,?,?)',u.id,profile.slug,draft,published,now());}
      catch(e){if(e.code==='ER_DUP_ENTRY'||String(e.message).includes('UNIQUE constraint failed'))fail(409,'Этот адрес уже занят');throw e;}
      return json(res,{draft:profile,published:!!published});
    }
    if(p==='/api/portfolio/images'&&m==='POST'){
      const u=await user(req);unlock=lock(u.id);
      if(rendering>=2)fail(503,'Обработка занята. Повторите позже.');
      if(Number((await query('SELECT COUNT(*) n FROM portfolio_images WHERE owner=?',u.id)).n)>=24)fail(409,'Максимум 24 обложки');
      const id=randomUUID(),dir=folder(id);rendering++;
      try{
        const bytes=await body(req,5*1024*1024);if(!bytes.length)fail(400,'Пустой файл');
        await mkdir(dir,{mode:0o700});await writeFile(path.join(dir,'source'),bytes,{mode:0o600});
        try{await execute(process.env.PYTHON||path.join(root,'.venv','bin','python'),[path.join(root,'portfolio-image.py'),dir],{timeout:20000,maxBuffer:16384});}catch{fail(422,'Выберите статичное изображение PNG, JPEG или WebP');}
        await rm(path.join(dir,'source'),{force:true});
        const size=(await stat(path.join(dir,'cover.jpg'))).size;
        if(await usage(u.id)+size>(await entitlement(u.id)).storageBytes)fail(413,'Недостаточно места в хранилище');
        await run('INSERT INTO portfolio_images(id,owner,bytes,created) VALUES(?,?,?,?)',id,u.id,size,now());return json(res,{id,bytes:size},201);
      }catch(e){await removeFolder(id);throw e;}finally{rendering--;}
    }
    const coverRoute=/^\/api\/portfolio\/images\/([a-f0-9-]{36})$/.exec(p);
    if(coverRoute&&['GET','DELETE'].includes(m)){
      const u=await user(req),id=coverRoute[1];
      if(m==='DELETE')unlock=lock(u.id);
      if(!await query('SELECT id FROM portfolio_images WHERE id=? AND owner=?',id,u.id))fail(404,'Обложка не найдена');
      if(m==='GET')return await send(res,path.join(folder(id),'cover.jpg'),'image/jpeg');
      if(await query('SELECT owner FROM market_profile_details WHERE owner=? AND (avatar=? OR cover=?)',u.id,id,id))fail(409,'Изображение используется в профиле');
      const orders=await all('SELECT images FROM market_orders WHERE owner=?',u.id);if(orders.some(o=>JSON.parse(o.images).includes(id)))fail(409,'Изображение используется в заказе');
      const row=await query('SELECT draft,published FROM portfolios WHERE owner=?',u.id);
      if(row&&[row.draft,row.published].filter(Boolean).some(value=>imageIds(JSON.parse(value)).includes(id)))fail(409,'Сначала удалите обложку из черновика и опубликованного сайта');
      await run('DELETE FROM portfolio_images WHERE id=? AND owner=?',id,u.id);await removeFolder(id);return json(res,{ok:true});
    }
    if(p==='/api/crm/finance'&&m==='GET'){const u=await user(req);return json(res,await financeList(u.id));}
    if(p==='/api/crm/expenses'&&m==='POST'){
      const u=await user(req);unlock=lock(u.id);
      if(Number((await query('SELECT COUNT(*) n FROM crm_expenses WHERE owner=?',u.id)).n)>=1000)fail(409,'Достигнут лимит расходов');
      const b=await input(req),amount=financeAmount(b.amount_minor),date=financeDate(b.spent_on),category=text(b.category,80),note=crmText(b.note,400);
      if(!crmCurrencies.includes(b.currency))fail(400,'Некорректная валюта');
      const id=randomUUID();await run('INSERT INTO crm_expenses(id,owner,currency,amount_minor,spent_on,category,note) VALUES(?,?,?,?,?,?,?)',id,u.id,b.currency,amount,date,category,note);return json(res,{id},201);
    }
    const expenseRoute=/^\/api\/crm\/expenses\/([a-f0-9-]{36})$/.exec(p);
    if(expenseRoute&&m==='DELETE'){const u=await user(req);unlock=lock(u.id);if(!await query('SELECT id FROM crm_expenses WHERE id=? AND owner=?',expenseRoute[1],u.id))fail(404,'Расход не найден');await run('DELETE FROM crm_expenses WHERE id=? AND owner=?',expenseRoute[1],u.id);return json(res,{ok:true});}
    const paymentRoute=/^\/api\/crm\/([a-f0-9-]{36})\/payments(?:\/([a-f0-9-]{36}))?$/.exec(p);
    if(paymentRoute&&['POST','DELETE'].includes(m)){
      const u=await user(req);unlock=lock(u.id);const [,dealId,paymentId]=paymentRoute;
      const l=await query('SELECT * FROM portfolio_leads WHERE id=? AND owner=?',dealId,u.id);if(!l)fail(404,'Заявка не найдена');
      if(m==='POST'&&!paymentId){
        const b=await input(req),amount=financeAmount(b.amount_minor),date=financeDate(b.paid_on),note=crmText(b.note,400);
        if(Number(l.paid_minor)+amount>Number(l.amount_minor))fail(400,'Оплата превышает остаток заказа');
        if(Number((await query('SELECT COUNT(*) n FROM crm_payments cp JOIN portfolio_leads l ON l.id=cp.deal_id WHERE l.owner=?',u.id)).n)>=2000)fail(409,'Достигнут лимит поступлений');
        const id=randomUUID();
        await transaction([['INSERT INTO crm_payments(id,deal_id,amount_minor,paid_on,note) VALUES(?,?,?,?,?)',id,dealId,amount,date,note],['UPDATE portfolio_leads SET paid_minor=paid_minor+? WHERE id=? AND owner=?',amount,dealId,u.id]]);
        return json(res,{id},201);
      }
      if(m==='DELETE'&&paymentId){
        const payment=await query('SELECT amount_minor FROM crm_payments WHERE id=? AND deal_id=?',paymentId,dealId);if(!payment)fail(404,'Поступление не найдено');
        await transaction([['DELETE FROM crm_payments WHERE id=? AND deal_id=?',paymentId,dealId],['UPDATE portfolio_leads SET paid_minor=paid_minor-? WHERE id=? AND owner=?',Number(payment.amount_minor),dealId,u.id]]);
        return json(res,{ok:true});
      }
      fail(405,'Метод не поддерживается');
    }
    if(p==='/api/crm'&&['GET','POST'].includes(m)){
      const u=await user(req);
      if(m==='GET')return json(res,await crmList(u.id));
      unlock=lock(u.id);
      if(Number((await query('SELECT COUNT(*) n FROM portfolio_leads WHERE owner=?',u.id)).n)>=(await entitlement(u.id)).leads)fail(409,'Достигнут лимит заявок');
      const fields=crmFields(await input(req)),id=randomUUID();
      await run('INSERT INTO portfolio_leads(id,owner,name,contact,message,deal_title,stage,currency,amount_minor,paid_minor,deadline,notes,created,source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,u.id,...fields,now(),'manual');
      return json(res,(await crmList(u.id)).find(l=>l.id===id),201);
    }
    const stageRoute=/^\/api\/crm\/([a-f0-9-]{36})\/stage$/.exec(p);
    if(stageRoute&&m==='PATCH'){
      const u=await user(req);unlock=lock(u.id);
      const id=stageRoute[1];if(!await query('SELECT id FROM portfolio_leads WHERE id=? AND owner=?',id,u.id))fail(404,'Заявка не найдена');
      const b=await input(req);if(!crmStages.includes(b.stage))fail(400,'Некорректный этап');
      await run('UPDATE portfolio_leads SET stage=? WHERE id=? AND owner=?',b.stage,id,u.id);
      return json(res,{ok:true});
    }
    const crmRoute=/^\/api\/crm\/([a-f0-9-]{36})(?:\/(convert))?$/.exec(p);
    if(crmRoute&&['PATCH','POST','DELETE'].includes(m)){
      const u=await user(req);unlock=lock(u.id);
      const [,id,convert]=crmRoute,l=await query('SELECT * FROM portfolio_leads WHERE id=? AND owner=?',id,u.id);
      if(!l)fail(404,'Заявка не найдена');
      if(convert&&m==='POST'){
        const existing=l.project_id&&await query('SELECT id FROM projects WHERE id=? AND owner=?',l.project_id,u.id);
        if(existing)return json(res,{project_id:existing.id});
        if(l.stage==='lost'||l.stage==='done')fail(409,'Сначала верните заявку в работу');
        if(Number((await query('SELECT COUNT(*) n FROM projects WHERE owner=?',u.id)).n)>=(await entitlement(u.id)).projects)fail(409,'Достигнут лимит проектов');
        const b=await input(req),title=text(b.title,160),pid=randomUUID();
        await transaction([
          ['INSERT INTO projects(id,owner,title,client,created) VALUES(?,?,?,?,?)',pid,u.id,title,l.name,now()],
          ["UPDATE portfolio_leads SET project_id=?,stage='active',deal_title=? WHERE id=? AND owner=?",pid,title,id,u.id]
        ]);
        return json(res,{project_id:pid},201);
      }
      if(!convert&&m==='PATCH'){
        const fields=crmFields(await input(req));
        const count=Number((await query('SELECT COUNT(*) n FROM crm_payments WHERE deal_id=?',id)).n);
        if(count&&(fields[5]!==l.currency||fields[7]!==Number(l.paid_minor)))fail(409,'При наличии истории поступлений изменяйте оплату через журнал; валюта зафиксирована');
        await run('UPDATE portfolio_leads SET name=?,contact=?,message=?,deal_title=?,stage=?,currency=?,amount_minor=?,paid_minor=?,deadline=?,notes=? WHERE id=? AND owner=?',...fields,id,u.id);
        return json(res,(await crmList(u.id)).find(x=>x.id===id));
      }
      if(!convert&&m==='DELETE'){await run('DELETE FROM portfolio_leads WHERE id=? AND owner=?',id,u.id);return json(res,{ok:true});}
      fail(405,'Метод не поддерживается');
    }
    if(p==='/api/portfolio/leads'&&m==='GET'){const u=await user(req);return json(res,await all("SELECT id,name,contact,message,created FROM portfolio_leads WHERE owner=? AND source='portfolio' ORDER BY created DESC LIMIT 200",u.id));}
    const leadRoute=/^\/api\/portfolio\/leads\/([a-f0-9-]{36})$/.exec(p);
    if(leadRoute&&m==='DELETE'){const u=await user(req);unlock=lock(u.id);await run('DELETE FROM portfolio_leads WHERE id=? AND owner=?',leadRoute[1],u.id);return json(res,{ok:true});}
    if(m==='GET'&&p==='/api/health'){await query('SELECT 1 AS ok');return json(res,{ok:true});}
    if(m==='GET'&&p==='/api/capabilities')return json(res,{office:officeMode});
    if(m==='POST'&&(p==='/api/register'||p==='/api/login')){
      limit('auth:'+ip,process.env.NODE_ENV==='test'?30:12,300000);
      const b=await input(req),email=text(b.email,254).toLowerCase(),pass=b.password;
      if(typeof pass!=='string'||pass.length>128)fail(400,'Некорректный пароль');
      if(!validMailbox(email)||pass.length<12)fail(400,'Введите email и пароль от 12 символов');
      if(p.endsWith('register')){
        if(await query('SELECT id FROM users WHERE email=?',email))fail(409,'Аккаунт уже существует');
        const role=b.role??'customer';if(!['customer','specialist'].includes(role))fail(400,'Выберите рабочее пространство');
        const id=randomUUID();try{await run('INSERT INTO users(id,email,password,registered_at,preferred_role) VALUES(?,?,?,?,?)',id,email,password(pass),now(),role);}catch(e){if(e.code==='ER_DUP_ENTRY'||String(e.message).includes('UNIQUE constraint failed'))fail(409,'Аккаунт уже существует');throw e;}await session(res,id,req);
      }else{
        const u=await query('SELECT * FROM users WHERE email=?',email);
        const valid=matches(pass,u?.password||('0'.repeat(32)+':'+'0'.repeat(128)));
        if(!u||!valid)fail(401,'Неверный email или пароль');if(await query('SELECT owner FROM account_blocks WHERE owner=?',u.id))fail(403,'Аккаунт заблокирован');unlock=lock(u.id);const fresh=await query('SELECT password FROM users WHERE id=?',u.id);if(!fresh||fresh.password!==u.password)fail(401,'Войдите заново');await session(res,u.id,req);
      }
      return json(res,{email});
    }
    if(m==='POST'&&p==='/api/logout'){
      const t=cookie(req);if(t)await run('DELETE FROM sessions WHERE hash=?',hash(t));
      res.setHeader('Set-Cookie','viewly=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+(secure?'; Secure':''));
      return json(res,{ok:true});
    }
    if(p==='/api/auth/capabilities'&&m==='GET')return json(res,{email:mailer.enabled});
    if(p==='/api/account/verify/request'&&m==='POST'){
      const u=await user(req);if(!mailer.enabled)fail(503,'Отправка писем пока не настроена');
      limit('verify-ip:'+ip,20,3600000);limit('verify:'+u.id,3,3600000);unlock=lock(u.id);
      if(u.verified_at)return json(res,{ok:true});
      if(!await issueAccountToken(u,'verify',lang))fail(503,'Не удалось отправить письмо. Попробуйте позже');
      return json(res,{ok:true});
    }
    if(p==='/api/auth/verify'&&m==='POST'){
      limit('verify-token:'+ip,30,300000);const b=await input(req),row=await accountToken(b.token,'verify');unlock=lock(row.owner);await accountToken(b.token,'verify');
      await transaction([['UPDATE users SET verified_at=? WHERE id=?',now(),row.owner],['DELETE FROM account_tokens WHERE owner=? AND kind=?',row.owner,'verify']]);return json(res,{ok:true});
    }
    if(p==='/api/auth/recovery'&&m==='POST'){
      if(!mailer.enabled)fail(503,'Восстановление по email пока не настроено');
      limit('recovery-ip:'+ip,12,3600000);const b=await input(req),email=typeof b.email==='string'?b.email.trim().toLowerCase():'';
      if(!validMailbox(email))fail(400,'Введите корректный email');
      limit('recovery:'+hash(email),3,3600000);
      const u=await query('SELECT id,email,verified_at FROM users WHERE email=?',email);
      // Uniform public response; email recovery requires proven mailbox ownership.
      // Admin credentials are recovered by the server operator, never by email alone.
      if(u?.verified_at&&!await isAdmin(u.id)&&!busyOwners.has(u.id)){
        unlock=lock(u.id);await issueAccountToken(u,'reset',lang);
      }
      return json(res,{ok:true});
    }
    if(p==='/api/auth/reset'&&m==='POST'){
      limit('reset-token:'+ip,20,300000);const b=await input(req);
      if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)fail(400,'Новый пароль: 12–128 символов');
      const row=await accountToken(b.token,'reset');unlock=lock(row.owner);await accountToken(b.token,'reset');
      if(await isAdmin(row.owner))fail(400,'Ссылка недействительна или устарела');
      await transaction([['UPDATE users SET password=? WHERE id=?',password(b.password),row.owner],['DELETE FROM sessions WHERE user_id=?',row.owner],['DELETE FROM account_tokens WHERE owner=?',row.owner]]);
      return json(res,{ok:true});
    }
    if(p==='/api/account/sessions'&&['GET','DELETE'].includes(m)){
      const u=await user(req);
      if(m==='DELETE'){unlock=lock(u.id);await run('DELETE FROM sessions WHERE user_id=? AND hash<>?',u.id,hash(cookie(req)));return json(res,{ok:true});}
      const rows=await all('SELECT hash,public_id,device,issued_at,last_seen,expires FROM sessions WHERE user_id=? AND expires>? ORDER BY last_seen DESC,expires DESC',u.id,now());const current=hash(cookie(req));return json(res,{count:rows.length,sessions:rows.map(r=>({id:r.public_id||null,device:r.device||null,issued_at:r.issued_at==null?null:Number(r.issued_at),last_seen:r.last_seen==null?null:Number(r.last_seen),expires:Number(r.expires),current:r.hash===current}))});
    }
    const sessionRoute=/^\/api\/account\/sessions\/([a-f0-9-]{36})$/.exec(p);
    if(sessionRoute&&m==='DELETE'){const u=await user(req);unlock=lock(u.id);limit('session-revoke:'+u.id,30,60000);const row=await query('SELECT hash FROM sessions WHERE public_id=? AND user_id=? AND expires>?',sessionRoute[1],u.id,now());if(!row)fail(404,'Сеанс не найден');if(row.hash===hash(cookie(req)))fail(409,'Для завершения текущего сеанса используйте выход');await run('DELETE FROM sessions WHERE hash=? AND user_id=?',row.hash,u.id);return json(res,{ok:true});}
    if(p==='/api/account/password'&&m==='POST'){
      const u=await user(req);unlock=lock(u.id);limit('password-change:'+u.id,5,300000);
      const b=await input(req),row=await query('SELECT password FROM users WHERE id=?',u.id);
      if(typeof b.current!=='string'||b.current.length>128||!matches(b.current,row.password))fail(403,'Неверный текущий пароль');
      if(typeof b.next!=='string'||b.next.length<12||b.next.length>128||b.next===b.current)fail(400,'Новый пароль: 12–128 символов, отличается от текущего');
      await transaction([['UPDATE users SET password=? WHERE id=?',password(b.next),u.id],['DELETE FROM sessions WHERE user_id=?',u.id],['DELETE FROM account_tokens WHERE owner=? AND kind=?',u.id,'reset']]);
      res.setHeader('Set-Cookie','viewly=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+(secure?'; Secure':''));return json(res,{ok:true});
    }
    if(m==='GET'&&p==='/api/me'){const u=await user(req);const plan=await entitlement(u.id),pref=await query('SELECT preferred_role FROM users WHERE id=?',u.id);return json(res,{...u,preferred_role:pref?.preferred_role??null,usedBytes:await usage(u.id),quotaBytes:plan.storageBytes,plan,isAdmin:await isAdmin(u.id)});}
    if(m==='PUT'&&p==='/api/account/workspace'){const u=await user(req);unlock=lock('workspace-pref:'+u.id);const b=await input(req);if(!['customer','specialist'].includes(b.role))fail(400,'Некорректное рабочее пространство');await run('UPDATE users SET preferred_role=? WHERE id=?',b.role,u.id);return json(res,{role:b.role});}
    if(p==='/api/account/notifications'&&['GET','PUT'].includes(m)){
      const u=await user(req);
      if(m==='GET')return json(res,readSettings(await query('SELECT settings FROM notification_prefs WHERE owner=?',u.id)));
      unlock=lock(u.id);const b=normalizeSettings(await input(req)),old=await query('SELECT settings,since_at FROM notification_prefs WHERE owner=?',u.id);
      const since=old&&filterKey(readSettings(old))===filterKey(b)?Number(old.since_at):now();
      if(old)await run('UPDATE notification_prefs SET settings=?,since_at=? WHERE owner=?',JSON.stringify(b),since,u.id);
      else await run('INSERT INTO notification_prefs(owner,settings,since_at) VALUES(?,?,?)',u.id,JSON.stringify(b),since);
      return json(res,b);
    }
    if(p==='/api/notifications'&&m==='GET'){
      const u=await user(req);const rows=await all('SELECT id,kind,ref,quantity,created,seen FROM notification_events WHERE owner=? ORDER BY created DESC,id DESC LIMIT 100',u.id);
      const count=await query('SELECT COUNT(*) n FROM notification_events WHERE owner=? AND seen=0',u.id);
      return json(res,{items:rows.map(r=>({...r,quantity:Number(r.quantity),created:Number(r.created),seen:!!Number(r.seen)})),unread:Number(count.n)});
    }
    if(p==='/api/notifications/read'&&m==='POST'){const u=await user(req);await run('UPDATE notification_events SET seen=1 WHERE owner=?',u.id);return json(res,{ok:true});}
    if(p==='/api/account/telegram'&&['GET','POST','DELETE'].includes(m)){
      const u=await user(req),bot=process.env.VIEWLY_TELEGRAM_BOT||'',enabled=/^[A-Za-z0-9_]{5,32}$/.test(bot)&&bot.toLowerCase().endsWith('bot')&&/^\d+:[A-Za-z0-9_-]+$/.test(process.env.VIEWLY_TELEGRAM_TOKEN||'');
      if(m==='GET')return json(res,{enabled,linked:!!await query('SELECT owner FROM telegram_links WHERE owner=?',u.id)});
      unlock=lock(u.id);
      if(m==='DELETE'){await transaction([['DELETE FROM telegram_pairs WHERE owner=?',u.id],['DELETE FROM telegram_links WHERE owner=?',u.id]]);return json(res,{ok:true});}
      if(!enabled)fail(503,'Telegram-бот пока не настроен');
      if(secure&&!u.verified_at)fail(403,'Подтвердите электронную почту');
      if(await query('SELECT owner FROM telegram_links WHERE owner=?',u.id))fail(409,'Сначала отключите прежнюю привязку');
      limit('telegram-pair:'+u.id,5,3600000);
      const raw=token();await transaction([['DELETE FROM telegram_pairs WHERE owner=?',u.id],['INSERT INTO telegram_pairs(owner,digest,expires,lang) VALUES(?,?,?,?)',u.id,hash(raw),now()+600000,lang]]);
      return json(res,{link:'https://t.me/'+bot+'?start='+raw},201);
    }

    const workspaceRoute=/^\/api\/market\/orders\/([a-f0-9-]{36})\/workspace$/.exec(p);
    if(workspaceRoute&&m==='POST'){
      const u=await user(req);unlock=lock(u.id);
      const id=workspaceRoute[1],releaseOrder=lock('market:'+id),releaseOwner=unlock;unlock=()=>{releaseOrder();releaseOwner();};const b=await input(req),o=await query("SELECT o.*,c.name AS customer_name FROM market_orders o JOIN market_profiles c ON c.owner=o.owner WHERE o.id=? AND o.worker=? AND o.status IN ('active','completed') AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner)",id,u.id);
      if(!o)fail(404,'Заказ недоступен');
      const existing=await query('SELECT * FROM market_workspaces WHERE order_id=?',id);
      if(b.action==='review'){
        if(!existing?.project_id||typeof b.enabled!=='boolean')fail(400,'Сначала создайте рабочий проект');
        if(!!Number(existing.review_enabled)===b.enabled)return json(res,{ok:true});
        await transaction([['UPDATE market_workspaces SET review_enabled=? WHERE order_id=?',Number(b.enabled),id],['UPDATE projects SET released=0 WHERE id=?',existing.project_id],...(b.enabled?[['INSERT INTO market_notices(id,owner,order_id,kind,created,seen) VALUES(?,?,?,?,?,0)',randomUUID(),o.owner,id,'workspace_review',now()]]:[])]);
        return json(res,{ok:true});
      }
      if(b.action!=='create')fail(400,'Некорректное действие');
      if(existing?.project_id&&existing?.lead_id)return json(res,{project_id:existing.project_id,lead_id:existing.lead_id});
      const plan=await entitlement(u.id),pid=existing?.project_id||randomUUID(),lid=existing?.lead_id||randomUUID(),statements=[];
      if(!existing?.project_id){
        if(Number((await query('SELECT COUNT(*) n FROM projects WHERE owner=?',u.id)).n)>=plan.projects)fail(409,'Достигнут лимит проектов');
        statements.push(['INSERT INTO projects(id,owner,title,client,created) VALUES(?,?,?,?,?)',pid,u.id,o.title,o.customer_name,now()]);
      }
      if(!existing?.lead_id){
        if(Number((await query('SELECT COUNT(*) n FROM portfolio_leads WHERE owner=?',u.id)).n)>=plan.leads)fail(409,'Достигнут лимит заявок');
        statements.push(['INSERT INTO portfolio_leads(id,owner,name,contact,message,deal_title,stage,currency,amount_minor,paid_minor,deadline,notes,created,source,project_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',lid,u.id,o.customer_name,'',o.description.slice(0,1000),o.title,o.status==='completed'?'done':'active',o.currency,Number(o.budget),0,o.deadline,'',now(),'market',pid]);
      }else if(!existing?.project_id)statements.push(['UPDATE portfolio_leads SET project_id=? WHERE id=? AND owner=?',pid,lid,u.id]);
      if(existing)statements.push(['UPDATE market_workspaces SET project_id=?,lead_id=?,review_enabled=? WHERE order_id=?',pid,lid,existing.project_id?Number(existing.review_enabled):0,id]);
      else statements.push(['INSERT INTO market_workspaces(order_id,project_id,lead_id,review_enabled) VALUES(?,?,?,0)',id,pid,lid]);
      await transaction(statements);return json(res,{project_id:pid,lead_id:lid},201);
    }
    if(await handleMarket(req,res,p,m,url,ip))return;
    if(p.startsWith('/api/admin/')){
      const u=await admin(req);
      if(m==='GET'&&p==='/api/admin/overview')return json(res,await adminOverview());
      if(m==='GET'&&p==='/api/admin/users')return json(res,await adminUsers(url));
      if(m==='GET'&&p==='/api/admin/orders')return json(res,await adminOrders(url));
      const adminOrder=/^\/api\/admin\/orders\/([a-f0-9-]{36})(?:\/(withdraw))?$/.exec(p);
      if(adminOrder){
        const [,id,action]=adminOrder;
        if(m==='GET'&&!action){
          const order=await query('SELECT o.id,o.title,o.description,o.status,o.specialty,o.task,o.budget,o.currency,o.deadline,p.name AS customer,w.name AS specialist FROM market_orders o JOIN market_profiles p ON p.owner=o.owner LEFT JOIN market_profiles w ON w.owner=o.worker WHERE o.id=?',id);
          if(!order)fail(404,'Заказ не найден');
          const reports=await all("SELECT id,reason,status,created FROM market_reports WHERE kind='order' AND target=? ORDER BY created DESC LIMIT 20",id);
          return json(res,{...order,budget:Number(order.budget),reports});
        }
        if(m==='POST'&&action==='withdraw'){
          const b=await input(req);await reauthAdmin(u,b.password);unlock=lock('market:'+id);
          const order=await query('SELECT id,owner,status,title FROM market_orders WHERE id=?',id);
          if(!order)fail(404,'Заказ не найден');if(order.status!=='open')fail(409,'Можно снять только открытый заказ');
          const reason=text(b.reason,400);
          await transaction([["UPDATE market_orders SET status='cancelled' WHERE id=? AND status='open'",id],['INSERT INTO market_order_moderation(order_id,reason,created) VALUES(?,?,?)',id,reason,now()],['INSERT INTO market_notices(id,owner,order_id,kind,created,seen) VALUES(?,?,?,?,?,0)',randomUUID(),order.owner,id,'moderation_withdrawn',now()],audit(u.email,id,'order_withdrawn',reason)]);
          return json(res,{ok:true});
        }
        fail(405,'Метод не поддерживается');
      }

      if(m==='GET'&&p==='/api/admin/reports'){
        const state=url.searchParams.get('status')||'open';if(!['open','resolved','dismissed'].includes(state))fail(400,'Некорректный статус');
        return json(res,await all('SELECT r.*,u.email AS reporter_email FROM market_reports r JOIN users u ON u.id=r.reporter WHERE r.status=? ORDER BY r.created DESC,r.id LIMIT 100',state));
      }
      const reportRoute=/^\/api\/admin\/reports\/([a-f0-9-]{36})$/.exec(p);
      if(reportRoute&&m==='POST'){
        const b=await input(req);await reauthAdmin(u,b.password);unlock=lock('report:'+reportRoute[1]);
        const r=await query('SELECT id,status FROM market_reports WHERE id=?',reportRoute[1]);if(!r)fail(404,'Жалоба не найдена');if(r.status!=='open')fail(409,'Жалоба уже рассмотрена');
        if(!['resolved','dismissed'].includes(b.status))fail(400,'Некорректное решение');const decision=text(b.decision,400);
        await transaction([['UPDATE market_reports SET status=?,decision=?,updated=? WHERE id=?',b.status,decision,now(),r.id],audit(u.email,r.id,'report_'+b.status,decision)]);
        return json(res,{ok:true});
      }
      if(m==='GET'&&p==='/api/admin/audit')return json(res,await all('SELECT actor,target,action,detail,created FROM admin_audit ORDER BY created DESC,id DESC LIMIT 100'));
      if(p==='/api/admin/promos'&&m==='GET')return json(res,await promoList());
      if(p==='/api/admin/promos'&&m==='POST'){
        const b=await input(req);await reauthAdmin(u,b.password);
        unlock=lock('promo-admin');
        if(!['pro','business'].includes(b.plan)||!Number.isInteger(b.days)||b.days<1||b.days>30||!Number.isInteger(b.maxUses)||b.maxUses<1||b.maxUses>100||!Number.isInteger(b.validDays)||b.validDays<1||b.validDays>90)fail(400,'Проверьте параметры промокода');
        if(Number((await query('SELECT COUNT(*) n FROM promo_codes')).n)>=200)fail(409,'Лимит промокодов достигнут');
        const label=text(b.label,100),code=randomBytes(16).toString('hex').toUpperCase(),id=randomUUID(),expires=now()+b.validDays*86400000;
        await transaction([['INSERT INTO promo_codes(id,digest,label,plan,days,max_uses,expires) VALUES(?,?,?,?,?,?,?)',id,hash(code),label,b.plan,b.days,b.maxUses,expires],audit(u.email,label,'promo_created',b.plan+' / '+b.days+' дней')]);return json(res,{code,id},201);
      }
      const promoRoute=/^\/api\/admin\/promos\/([a-f0-9-]{36})\/disable$/.exec(p);
      if(promoRoute&&m==='POST'){
        const b=await input(req);await reauthAdmin(u,b.password);unlock=lock('promo:'+promoRoute[1]);
        const c=await query('SELECT label FROM promo_codes WHERE id=?',promoRoute[1]);if(!c)fail(404,'Промокод не найден');
        await transaction([['UPDATE promo_codes SET disabled=1 WHERE id=?',promoRoute[1]],audit(u.email,c.label,'promo_disabled','Новые активации отключены')]);return json(res,{ok:true});
      }
      if(p==='/api/admin/support'&&m==='GET')return json(res,await supportList(null,url.searchParams.get('closed')==='1'));
      const supportAdmin=/^\/api\/admin\/support\/([a-f0-9-]{36})$/.exec(p);
      if(supportAdmin&&['GET','POST'].includes(m)){
        const id=supportAdmin[1];if(m==='GET')return json(res,await supportDetail(await supportTicket(id)));
        unlock=lock('support:'+id);const t=await supportTicket(id),b=await input(req);limit('support:'+u.id,30,60000);return json(res,await supportChange(t,b,'support'));
      }
      const targetRoute=/^\/api\/admin\/users\/([a-f0-9-]{36})\/(plan|sessions|block)$/.exec(p);
      if(targetRoute&&m==='POST'){
        const [,id,action]=targetRoute,b=await input(req);await reauthAdmin(u,b.password);
        const target=await query('SELECT id,email FROM users WHERE id=?',id);if(!target)fail(404,'Аккаунт не найден');
        unlock=lock(id);
        if(action==='block'){
          if(id===u.id||await isAdmin(id))fail(403,'Нельзя блокировать администратора');
          if(typeof b.blocked!=='boolean')fail(400,'Некорректный статус');
          const reason=text(b.reason,400);
          await transaction([['DELETE FROM account_blocks WHERE owner=?',id],...(b.blocked?[['INSERT INTO account_blocks(owner,reason,created) VALUES(?,?,?)',id,reason,now()],['DELETE FROM sessions WHERE user_id=?',id],['DELETE FROM account_tokens WHERE owner=?',id],['DELETE FROM telegram_pairs WHERE owner=?',id],['DELETE FROM telegram_links WHERE owner=?',id]]:[]),audit(u.email,target.email,b.blocked?'account_blocked':'account_unblocked',reason)]);
          return json(res,{ok:true});
        }
        if(action==='sessions'){
          if(id===u.id)fail(400,'Для выхода из своего аккаунта используйте обычный выход');
          if(await isAdmin(id))fail(403,'Сессиями администратора управляет оператор сервера');
          await transaction([['DELETE FROM sessions WHERE user_id=?',id],audit(u.email,target.email,'sessions_revoked','Все сеансы завершены')]);return json(res,{ok:true});
        }
        if(!['free','pro','business'].includes(b.plan)||b.plan!=='free'&&(!Number.isInteger(b.days)||b.days<1||b.days>366))fail(400,'Некорректный тариф или срок');
        const expires=b.plan==='free'?0:now()+b.days*86400000;
        await transaction([
          ['DELETE FROM subscriptions WHERE owner=?',id],
          ...(expires?[['INSERT INTO subscriptions(owner,plan,expires) VALUES(?,?,?)',id,b.plan,expires]]:[]),
          ['DELETE FROM plan_requests WHERE owner=?',id],
          ['INSERT INTO subscription_events(id,owner,plan,expires,created) VALUES(?,?,?,?,?)',randomUUID(),id,b.plan,expires,now()],
          audit(u.email,target.email,'plan_changed',b.plan+(expires?' до '+new Date(expires).toISOString():''))
        ]);return json(res,{ok:true});
      }
      fail(404,'Страница не найдена');
    }
    if(m==='GET'&&p==='/api/plans')return json(res,Object.values(plans));
    if(p==='/api/billing'&&m==='GET'){const u=await user(req);return json(res,await billing(u.id));}
    if(p==='/api/billing/history'&&m==='GET'){const u=await user(req);return json(res,await all('SELECT plan,expires,created FROM subscription_events WHERE owner=? ORDER BY created DESC,id DESC LIMIT 100',u.id));}
    if(p==='/api/billing/trial'&&m==='POST'){
      const u=await user(req);unlock=lock(u.id);
      if(process.env.VIEWLY_TRIALS!=='1')fail(403,'Пробный период пока отключён');
      if(!(await billing(u.id)).trialAvailable)fail(409,'Пробный период недоступен');
      const expires=now()+7*86400000;
      await transaction([['INSERT INTO trials(owner,created) VALUES(?,?)',u.id,now()],...grantStatements(u.id,'pro',expires)]);
      return json(res,await billing(u.id),201);
    }
    if(p==='/api/billing/redeem'&&m==='POST'){
      const u=await user(req);unlock=lock(u.id);limit('promo:'+u.id,8,300000);
      const b=await input(req),code=typeof b.code==='string'?b.code.trim().toUpperCase():'';
      if(!/^[A-F0-9]{32}$/.test(code))fail(400,'Промокод недействителен');
      const c=await query('SELECT * FROM promo_codes WHERE digest=?',hash(code));if(!c)fail(400,'Промокод недействителен');
      const release=lock('promo:'+c.id),ownerRelease=unlock;unlock=()=>{release();ownerRelease();};
      const current=await query('SELECT * FROM promo_codes WHERE id=?',c.id);
      if(current.disabled||Number(current.expires)<=now()||Number((await query('SELECT COUNT(*) n FROM promo_uses WHERE code_id=?',c.id)).n)>=Number(current.max_uses))fail(409,'Промокод недоступен');
      if((await entitlement(u.id)).id!=='free'||await query('SELECT owner FROM promo_uses WHERE code_id=? AND owner=?',c.id,u.id))fail(409,'Код доступен только на Free и один раз на аккаунт');
      const expires=now()+Number(current.days)*86400000;
      await transaction([['INSERT INTO promo_uses(code_id,owner,created) VALUES(?,?,?)',c.id,u.id,now()],...grantStatements(u.id,current.plan,expires)]);
      return json(res,await billing(u.id),201);
    }
    if(p==='/api/support'&&['GET','POST'].includes(m)){
      const u=await user(req);
      if(m==='GET')return json(res,await supportList(u.id));
      unlock=lock(u.id);limit('support-create:'+u.id,10,3600000);
      if(Number((await query('SELECT COUNT(*) n FROM support_tickets WHERE owner=?',u.id)).n)>=20)fail(409,'Достигнут лимит обращений');
      const b=await input(req),subject=text(b.subject,160),message=text(b.message,2000),id=randomUUID(),created=now();
      await transaction([['INSERT INTO support_tickets(id,owner,subject,status,created,updated) VALUES(?,?,?,?,?,?)',id,u.id,subject,'open',created,created],['INSERT INTO support_messages(id,ticket_id,actor,message,created) VALUES(?,?,?,?,?)',randomUUID(),id,'user',message,created]]);
      return json(res,await supportDetail(await supportTicket(id,u.id)),201);
    }
    const supportRoute=/^\/api\/support\/([a-f0-9-]{36})$/.exec(p);
    if(supportRoute&&['GET','POST'].includes(m)){
      const u=await user(req),id=supportRoute[1];if(m==='GET')return json(res,await supportDetail(await supportTicket(id,u.id)));
      unlock=lock('support:'+id);const t=await supportTicket(id,u.id),b=await input(req);limit('support:'+u.id,30,60000);return json(res,await supportChange(t,b,'user'));
    }
    if(p==='/api/billing/request'&&['POST','DELETE'].includes(m)){
      const u=await user(req);unlock=lock(u.id);
      if(m==='DELETE'){await run('DELETE FROM plan_requests WHERE owner=?',u.id);return json(res,{ok:true});}
      const b=await input(req);
      if(!['pro','business'].includes(b.plan))fail(400,'Выберите платный тариф');
      limit('billing:'+u.id,10,3600000);
      await transaction([['DELETE FROM plan_requests WHERE owner=?',u.id],['INSERT INTO plan_requests(owner,plan,created) VALUES(?,?,?)',u.id,b.plan,now()]]);
      return json(res,await billing(u.id),201);
    }
    if(p==='/api/activity'&&m==='GET'){
      const u=await user(req),id=url.searchParams.get('project');
      if(id)await owned(req,id);
      return json(res,await activityList(u.id,id));
    }
    if(p==='/api/activity/read'&&m==='POST'){
      const u=await user(req),b=await input(req);
      if(!Array.isArray(b.ids)||b.ids.length<1||b.ids.length>100||b.ids.some(id=>typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)))fail(400,'Некорректный список уведомлений');
      for(const id of new Set(b.ids))await run('UPDATE activity SET unread=0 WHERE id=? AND project_id IN (SELECT id FROM projects WHERE owner=?)',id,u.id);
      return json(res,{ok:true});
    }
    if(p==='/api/projects'){
      const u=await user(req);
      if(m==='GET')return json(res,await Promise.all((await all('SELECT * FROM projects WHERE owner=? ORDER BY created DESC',u.id)).map(p=>project(p,true))));
      if(m==='POST'){
        unlock=lock(u.id);
        const b=await input(req),id=randomUUID(),title=text(b.title),client=text(b.client);
        if(Number((await query('SELECT count(*) n FROM projects WHERE owner=?',u.id)).n)>=(await entitlement(u.id)).projects)fail(409,'Достигнут лимит проектов');
        await run('INSERT INTO projects(id,owner,title,client,created) VALUES(?,?,?,?,?)',id,u.id,title,client,now());
        return json(res,await project(await owned(req,id)),201);
      }
    }
    let edit=/^\/api\/projects\/([a-f0-9-]{36})$/.exec(p);
    if(edit&&['PATCH','DELETE'].includes(m)){
      const u=await user(req);unlock=lock(u.id);
      const proj=await owned(req,edit[1]);
      if(m==='PATCH'){
        const b=await input(req);
        await run('UPDATE projects SET title=?,client=? WHERE id=?',text(b.title),text(b.client),proj.id);
        return json(res,await project(await owned(req,proj.id)));
      }
      const files=await all('SELECT id FROM files WHERE project=?',proj.id);
      await run('DELETE FROM projects WHERE id=?',proj.id);
      for(const f of files)await removeFolder(f.id);
      return json(res,{ok:true});
    }
    edit=/^\/api\/owner\/files\/([a-f0-9-]{36})$/.exec(p);
    if(edit&&m==='DELETE'){
      const u=await user(req);unlock=lock(u.id);
      const f=await query('SELECT * FROM files WHERE id=?',edit[1]);if(!f)fail(404,'Файл не найден');
      await owned(req,f.project);
      await run('UPDATE projects SET released=0 WHERE id=?',f.project);
      await run('DELETE FROM files WHERE id=?',f.id);
      await removeFolder(f.id);await logActivity(f.project,'file_deleted',f.name);return json(res,{ok:true});
    }
    let a=/^\/api\/projects\/([a-f0-9-]{36})\/(share|release|revoke|files)$/.exec(p);
    if(a&&m==='POST'){
      const u=await user(req);unlock=lock(u.id);
      const proj=await owned(req,a[1]),action=a[2];
      if(action==='share'){
        const b=await input(req),hours=b.hours;
        if(!Number.isInteger(hours)||hours<1||hours>168)fail(400,'Срок ссылки: от 1 до 168 часов');
        const pass=b.password??'';
        if(typeof pass!=='string'||pass.length>128||(pass!==''&&pass.length<8))fail(400,'Пароль ссылки: от 8 до 128 символов или пустое поле');
        const t=token(),expires=now()+hours*3600000;
        await run('UPDATE projects SET share_hash=?,expires=?,released=0,share_password=? WHERE id=?',hash(t),expires,pass?password(pass):null,proj.id);
        await logActivity(proj.id,'link_created');return json(res,{token:t,expires});
      }
      if(action==='revoke'){await run('UPDATE projects SET share_hash=NULL,expires=0,released=0,share_password=NULL WHERE id=?',proj.id);await logActivity(proj.id,'link_revoked');return json(res,{ok:true});}
      if(action==='release'){
        const b=await input(req);if(typeof b.released!=='boolean')fail(400,'Некорректный статус');
        await run('UPDATE projects SET released=? WHERE id=?',Number(b.released),proj.id);
        await logActivity(proj.id,b.released?'released':'locked');return json(res,{ok:true});
      }
      if(rendering>=2)fail(503,'Обработка занята. Повторите позже.');
      if(Number((await query('SELECT count(*) n FROM files WHERE project=?',proj.id)).n)>=(await entitlement(proj.owner)).filesPerProject)fail(409,'Достигнут лимит файлов тарифа');
      let name;try{name=text(decodeURIComponent(String(req.headers['x-file-name']||'')),200);}catch(e){if(e.status)throw e;fail(400,'Некорректное имя файла');}
      if(/[\x00-\x1f\/\\]/.test(name))fail(400,'Недопустимое имя файла');
      const settings=uploadOptions(req,proj,name);
      const id=randomUUID(),dir=folder(id);
      let group=id,version=1;
      const previous=req.headers['x-viewly-version-of'];
      if(previous!==undefined){
        if(typeof previous!=='string'||!/^[a-f0-9-]{36}$/.test(previous))fail(400,'Некорректная версия');
        const f=await query('SELECT * FROM files WHERE id=? AND project=?',previous,proj.id);
        if(!f)fail(404,'Исходная работа не найдена');
        if(!await isLatest(f))fail(409,'Выберите последнюю версию работы');
        group=f.version_group||f.id;version=Number(f.version_no)+1;
      }
      rendering++;
      try{
        const bytes=await body(req,MAX);if(!bytes.length)fail(400,'Пустой файл');
        if(await usage(proj.owner)+bytes.length>(await entitlement(proj.owner)).storageBytes)fail(413,'Недостаточно места в хранилище');
        await mkdir(dir,{mode:0o700});
        await writeFile(path.join(dir,'original'),bytes,{mode:0o600});
        let pages;
        try{
          await renderFile(dir,proj.id.slice(0,8),settings);
          const rendered=(await readdir(dir)).filter(n=>/^[1-9][0-9]*\.jpg$/.test(n));
          pages=rendered.length;
          if(!Array.from({length:pages},(_,i)=>String(i+1)+'.jpg').every(n=>rendered.includes(n)))throw Error('Missing pages');
        }catch{fail(422,'Не удалось обработать файл: формат, ограничения документа или ошибка конвертера.');}
        if(!Number.isInteger(pages)||pages<1||pages>30)fail(422,'Некорректное количество страниц');
        if(Number((await query('SELECT count(*) n FROM files WHERE project=?',proj.id)).n)>=(await entitlement(proj.owner)).filesPerProject)fail(409,'Достигнут лимит файлов тарифа');
        let stored=0;for(const entry of await readdir(dir))stored+=(await stat(path.join(dir,entry))).size;
        if(await usage(proj.owner)+stored>(await entitlement(proj.owner)).storageBytes)fail(413,'Недостаточно места для оригинала и превью');
        await run('UPDATE projects SET released=0 WHERE id=?',proj.id);
        await run('INSERT INTO files(id,project,name,pages,bytes,stored_bytes,version_group,version_no) VALUES(?,?,?,?,?,?,?,?)',id,proj.id,name,pages,bytes.length,stored,group,version);
        await logActivity(proj.id,version>1?'version_added':'file_added',name);
        return json(res,{id,name,pages,bytes:bytes.length,version_group:group,version_no:version,is_latest:true},201);
      }catch(e){await rm(dir,{recursive:true,force:true});throw e;}finally{rendering--;}
    }
    const feedbackRoute=/^\/api\/(owner|shared)\/files\/([a-f0-9-]{36})\/feedback(?:\/([a-f0-9-]{36}))?$/.exec(p);
    if(feedbackRoute){
      const [,mode,id,eventId]=feedbackRoute;
      let {f,proj}=await feedbackAccess(req,mode,id);
      if(m==='GET'&&!eventId)return json(res,await fileFeedback(id));
      if(!['POST','PATCH'].includes(m))fail(405,'Метод не поддерживается');
      limit('feedback:'+ip,60);
      const b=await input(req);
      unlock=lock(proj.owner);
      ({f,proj}=await feedbackAccess(req,mode,id));
      if(mode==='shared'&&!await isLatest(f))fail(409,'Архивная версия доступна только для просмотра');
      if(m==='POST'&&!eventId){
        const kind=b.kind;
        if(!['comment',...decisionKinds].includes(kind))fail(400,'Некорректное действие');
        let page=0,message='',pinX=null,pinY=null;
        if(b.pin!==undefined){if(kind!=='comment'||!b.pin||!Number.isInteger(b.pin.x)||!Number.isInteger(b.pin.y)||b.pin.x<0||b.pin.x>10000||b.pin.y<0||b.pin.y>10000)fail(400,'Некорректная точка замечания');pinX=b.pin.x;pinY=b.pin.y;}
        if(kind==='comment'){
          page=b.page;if(!Number.isInteger(page)||page<1||page>f.pages)fail(400,'Страница не найдена');
          message=text(b.message,2000);
        }else{
          if(mode==='owner'&&kind!=='pending'||mode==='shared'&&kind==='pending')fail(403,'Недостаточно прав');
          if(kind==='changes')message=text(b.message,2000);
          else if(b.message!==undefined&&b.message!=='')message=text(b.message,2000);
          if(kind==='approved'&&(await query("SELECT COUNT(*) n FROM feedback WHERE file_id=? AND kind='comment' AND resolved=0 AND actor='shared'",id)).n>0)fail(409,'Сначала закройте открытые замечания клиента');
        }
        const count=await query('SELECT COUNT(*) n FROM feedback WHERE file_id=?',id);
        if(Number(count.n)>=300)fail(409,'Достигнут лимит истории работы');
        const prev=await query('SELECT MAX(created) n FROM feedback WHERE file_id=?',id);
        const created=Math.max(now(),Number(prev.n||0)+1);
        await run('INSERT INTO feedback(id,file_id,page,actor,kind,message,resolved,created,pin_x,pin_y) VALUES(?,?,?,?,?,?,?,?,?,?)',randomUUID(),id,page,mode,kind,message,0,created,pinX,pinY);
        await logActivity(proj.id,mode+'_'+kind,f.name,mode==='shared');
        return json(res,await fileFeedback(id),201);
      }
      if(m==='PATCH'&&eventId){
        if(mode!=='owner')fail(403,'Только исполнитель может закрыть замечание');
        if(typeof b.resolved!=='boolean')fail(400,'Некорректный статус');
        const event=await query("SELECT id FROM feedback WHERE id=? AND file_id=? AND kind='comment'",eventId,id);
        if(!event)fail(404,'Комментарий не найден');
        await run('UPDATE feedback SET resolved=? WHERE id=? AND file_id=?',Number(b.resolved),eventId,id);
        await logActivity(proj.id,b.resolved?'resolved':'reopened',f.name);
        return json(res,await fileFeedback(id));
      }
      fail(405,'Метод не поддерживается');
    }
    if(m==='POST'&&p==='/api/shared/unlock'){
      limit('unlock:'+ip,12,300000);
      const proj=await shared(req,true);
      limit('unlock-project:'+proj.id,30,300000);
      const b=await input(req),pass=b.password;
      if(typeof pass!=='string'||pass.length>128||!proj.share_password||!matches(pass,proj.share_password))fail(401,'Неверный пароль ссылки');
      const expiry=String(Math.min(Number(proj.expires),now()+24*3600000));
      return json(res,{access:expiry+'.'+accessSignature(proj,expiry)});
    }
    if(m==='GET'&&p==='/api/shared'){
      const proj=await shared(req);
      const result=await project(proj,false);
      if(req.headers['x-viewly-order-review']!==undefined)await run('UPDATE projects SET view_count=view_count+1,last_view=? WHERE id=?',now(),proj.id);else await run('UPDATE projects SET view_count=view_count+1,last_view=? WHERE id=? AND share_hash=?',now(),proj.id,proj.share_hash);
      await logActivity(proj.id,'viewed');
      return json(res,result);
    }
    a=/^\/api\/(owner|shared)\/files\/([a-f0-9-]{36})\/(preview\/(\d+)|original)$/.exec(p);
    if(m==='GET'&&a){
      const f=await query('SELECT * FROM files WHERE id=?',a[2]);if(!f)fail(404,'Файл не найден');
      const proj=a[1]==='owner'?await owned(req,f.project):await shared(req);
      if(proj.id!==f.project)fail(404,'Файл не найден');
      if(a[3]==='original'){
        if(a[1]==='shared'&&(!proj.released||!await isLatest(f)))fail(403,'Исходник недоступен');
        return await send(res,path.join(folder(f.id),'original'),'application/octet-stream',"attachment; filename*=UTF-8''"+encodeURIComponent(f.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)));
      }
      const page=Number(a[4]);if(!Number.isInteger(page)||page<1||page>f.pages)fail(404,'Страница не найдена');
      return await send(res,path.join(folder(f.id),page+'.jpg'),'image/jpeg');
    }
    fail(404,'Страница не найдена');
  }catch(e){
    if(res.headersSent){res.destroy();return;}
    if(!e.status)console.error('Request error:',e.message);
    json(res,{error:translate(e.status?e.message:'Внутренняя ошибка',lang)},e.status||500);
  }finally{unlock?.();}
});
app.requestTimeout=90000;
app.headersTimeout=15000;
app.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Talown started'));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.close(async()=>{await close();process.exit(0);}));
