import {contractDocx} from './documents.mjs';
import {randomUUID} from 'node:crypto';
import {normalizePortfolio} from './portfolio.mjs';
export const RULES_VERSION='2026-11-v1';
import {categories,serviceLabels} from './service-catalog.mjs';
export {categories};
export const rules=[
 'Публикуйте только законные заказы и материалы, на которые у вас есть права.',
 'Не размещайте спам, мошеннические предложения, угрозы, дискриминацию и персональные данные третьих лиц без разрешения.',
 'Согласуйте объём работ, сроки, бюджет и условия передачи исходников до начала выполнения.',
 'Отзывы должны описывать реальный завершённый заказ. Запрещены накрутка, шантаж и оскорбления.',
 'При нарушениях администрация может ограничить доступ после рассмотрения обращения. Обжалование — через контакты оператора.',
 'Viewly пока не проводит платежи и не гарантирует оплату. Бюджет является предложением, а не защищённым депозитом.'
];
const uuid=/^[a-f0-9-]{36}$/;
export function marketHandler({query,all,run,transaction,user,input,json,fail,text,lock,limit,send,folder,path,secure,mailer,storeChatImage,realtime}){
 const now=()=>Date.now();
 const optional=(v,max)=>typeof v==='string'&&v.length<=max?v.trim():fail(400,'Проверьте заполнение полей');
 const block=async id=>!!await query('SELECT owner FROM account_blocks WHERE owner=?',id);
 const profile=async id=>query('SELECT owner,name,specialty,bio,rules_version,available,legal_status FROM market_profiles WHERE owner=?',id);
 async function ready(u){const p=await profile(u.id);if(!p||p.rules_version!==RULES_VERSION)fail(409,'Заполните профиль и примите правила площадки');if(secure&&!u.verified_at)fail(403,'Подтвердите электронную почту');return p;}
 const note=(owner,id,kind)=>['INSERT INTO market_notices(id,owner,order_id,kind,created,seen) VALUES(?,?,?,?,?,0)',randomUUID(),owner,id,kind,now()];
 async function card(r,u){const {images,...rest}=r;return {...rest,budget:Number(r.budget),created:Number(r.created),images:JSON.parse(images),mine:r.owner===u.id,assigned:r.worker===u.id};}
 async function getOrder(id){const r=await query('SELECT o.*,p.name AS customer_name,w.name AS worker_name FROM market_orders o JOIN market_profiles p ON p.owner=o.owner LEFT JOIN market_profiles w ON w.owner=o.worker WHERE o.id=?',id);if(!r)fail(404,'Заказ не найден');return r;}
 async function visible(r,u){if(await block(r.owner)||r.worker&&await block(r.worker))fail(404,'Заказ недоступен');if(r.status!=='open'&&r.owner!==u.id&&r.worker!==u.id)fail(404,'Заказ не найден');}
 const defaults={headline:'',skills:[],languages:[],experience:0,rate:0,currency:'RUB',availability:'available',avatar:'',cover:'',views:0};
 async function details(id){const d=await query('SELECT * FROM market_profile_details WHERE owner=?',id);return d?{headline:d.headline,skills:JSON.parse(d.skills),languages:JSON.parse(d.languages),experience:Number(d.experience),rate:Number(d.rate),currency:d.currency,availability:d.availability,avatar:d.avatar,cover:d.cover,views:Number(d.views)}:{...defaults};}
 const languageCodes=['ru','en','de','fr','es','it','pt','zh','ja','ko','tr','ar'];
 async function normalizeDetails(u,b){
  const d=b.details;if(!d||typeof d!=='object'||Array.isArray(d))fail(400,'Некорректные данные профиля');
  if(!Array.isArray(d.skills)||d.skills.length>12||!Array.isArray(d.languages)||d.languages.length>12||d.languages.some(x=>!languageCodes.includes(x))||!Number.isInteger(d.experience)||d.experience<0||d.experience>60||!Number.isSafeInteger(d.rate)||d.rate<0||d.rate>100000000000||!['RUB','USD','EUR'].includes(d.currency)||!['available','busy','offline'].includes(d.availability))fail(400,'Проверьте навыки, опыт, языки и стоимость');
  const skills=[...new Set(d.skills.map(x=>text(x,40)))],languages=[...new Set(d.languages)],avatar=d.avatar||'',cover=d.cover||'';
  for(const id of [avatar,cover])if(id&&(typeof id!=='string'||!uuid.test(id)||!await query('SELECT id FROM portfolio_images WHERE owner=? AND id=?',u.id,id)))fail(400,'Изображение не принадлежит вам');
  return [optional(d.headline??'',160),JSON.stringify(skills),JSON.stringify(languages),d.experience,d.rate,d.currency,d.availability,avatar,cover];
 }
 async function publicDetails(id){const {views,...d}=await details(id);return {...d,avatar:d.avatar?'/api/market/profiles/'+id+'/image/avatar':'',cover:d.cover?'/api/market/profiles/'+id+'/image/cover':''};}
 async function publicProfile(id){const p=await profile(id);if(!p||await block(id))fail(404,'Профиль не найден');const site=await query('SELECT slug,published FROM portfolios WHERE owner=? AND published IS NOT NULL',id);const portfolio=site?normalizePortfolio(JSON.parse(site.published)):null;const reviews=await all("SELECT r.order_id,r.author,r.rating,r.message,r.created,p.name AS author_name,CASE WHEN o.owner=r.author THEN 'customer' ELSE 'worker' END AS author_role FROM market_reviews r JOIN market_profiles p ON p.owner=r.author JOIN market_orders o ON o.id=r.order_id WHERE r.target=? ORDER BY r.created DESC LIMIT 50",id);const ratings=await query("SELECT COUNT(*) n,AVG(r.rating) average,AVG(CASE WHEN o.owner=r.author THEN r.rating END) worker_rating,AVG(CASE WHEN o.worker=r.author THEN r.rating END) customer_rating,SUM(CASE WHEN o.owner=r.author THEN 1 ELSE 0 END) worker_count,SUM(CASE WHEN o.worker=r.author THEN 1 ELSE 0 END) customer_count FROM market_reviews r JOIN market_orders o ON o.id=r.order_id WHERE r.target=?",id);const completed=await query("SELECT COUNT(*) n FROM market_orders WHERE worker=? AND status='completed'",id);return {id,name:p.name,specialty:p.specialty,bio:p.bio,legal_status:p.legal_status,completedCount:Number(completed.n),workerReviewCount:Number(ratings.worker_count||0),customerReviewCount:Number(ratings.customer_count||0),available:!!Number(p.available),details:await publicDetails(id),portfolio:site?'/p/'+site.slug:null,cases:portfolio?portfolio.cases.map(c=>({title:c.title,category:c.category,description:c.description,url:'/p/'+site.slug+'/case/'+c.key,image:c.image?'/p/'+site.slug+'/image/'+c.image:'',gallery:c.gallery.map(i=>'/p/'+site.slug+'/image/'+i)})):[],services:portfolio?portfolio.services:[],packages:(await packages(id)).filter(x=>x.published&&Number(p.available)).map(({published,...x})=>x),reviews,reviewCount:Number(ratings.n),rating:ratings.average===null?null:Number(ratings.average),workerRating:ratings.worker_rating===null?null:Number(ratings.worker_rating),customerRating:ratings.customer_rating===null?null:Number(ratings.customer_rating)};}
 async function thread(order,worker,u){
   if(!uuid.test(worker)||![order.owner,worker].includes(u.id)||!await query('SELECT worker FROM market_offers WHERE order_id=? AND worker=?',order.id,worker))fail(404,'Переписка не найдена');
   if(await block(order.owner)||await block(worker))fail(404,'Переписка недоступна');
   return {writable:order.status==='open'||order.status==='active'&&order.worker===worker};
 }
 function pageOffset(url){const raw=url.searchParams.get('page')||'1';if(!/^\d{1,3}$/.test(raw)||Number(raw)<1||Number(raw)>100)fail(400,'Некорректная страница');return (Number(raw)-1)*30;}
 function searchParts(q,cols,aliases,args){const parts=[];for(const token of q.split(/\s+/u).filter(Boolean)){const low=token.toLowerCase(),variants=[...new Set([token,low,token.toUpperCase(),token.charAt(0).toUpperCase()+token.slice(1).toLowerCase()])],options=[];for(const v of variants)for(const col of cols){options.push(col+" LIKE ? ESCAPE '!'");args.push('%'+v.replace(/[!%_]/g,x=>'!'+x)+'%');}for(const [col,keys] of aliases){const matches=keys.filter(k=>k.toLowerCase().includes(low)||String(serviceLabels[k]||'').toLowerCase().includes(low));if(matches.length){options.push(col+' IN ('+matches.map(()=>'?').join(',')+')');args.push(...matches);}}parts.push('('+options.join(' OR ')+')');}return parts;}
 async function packages(owner){const row=await query('SELECT service_packages FROM users WHERE id=?',owner);return row?.service_packages?JSON.parse(row.service_packages):[];}
 function normalizePackages(rows){
  if(!Array.isArray(rows)||rows.length>20)fail(400,'До 20 пакетов услуг');
  const result=rows.map(x=>{
   if(!x||typeof x!=='object'||typeof x.id!=='string'||!uuid.test(x.id)||!['RUB','USD','EUR'].includes(x.currency)||!Number.isSafeInteger(x.price)||x.price<1||x.price>100000000000||!Number.isInteger(x.days)||x.days<1||x.days>365||!Number.isInteger(x.revisions)||x.revisions<0||x.revisions>100||typeof x.published!=='boolean')fail(400,'Проверьте цену, срок и количество правок');
   if(!Array.isArray(x.includes)||x.includes.length>8)fail(400,'До восьми пунктов состава услуги');
   return {id:x.id,title:text(x.title,100),description:optional(x.description,500),price:x.price,currency:x.currency,days:x.days,revisions:x.revisions,includes:x.includes.map(v=>text(v,120)),published:x.published};
  });
  if(new Set(result.map(x=>x.id)).size!==result.length||Buffer.byteLength(JSON.stringify(result))>60000)fail(400,'Проверьте список услуг');
  return result;
 }
 function snapshot(row){return row?JSON.parse(row):null;}
 async function orderPlan(id){const row=await query('SELECT revision,stages,history FROM market_order_plans WHERE order_id=?',id);return row?{revision:Number(row.revision),stages:JSON.parse(row.stages),history:JSON.parse(row.history)}:{revision:0,stages:[],history:[]};}
 const planDate=(value,max)=>{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value||value<'1900-01-01'||value>max)fail(400,'Срок этапа должен быть действительной датой не позднее срока заказа');return value;};
 const statuses=['unknown','person','npd','ip','ip_npd','company'],requirements=['any','npd','ip','business','company'];
 const matchesLegal=(req,status)=>req==='any'||req==='npd'&&['npd','ip_npd'].includes(status)||req==='ip'&&['ip','ip_npd'].includes(status)||req==='business'&&['npd','ip','ip_npd','company'].includes(status)||req==='company'&&status==='company';
 const reasons=['spam','fraud','abuse','rights','privacy','other'];
 return async function handle(req,res,p,m,url,ip){
  if(p==='/api/market/rules'&&m==='GET'){json(res,{version:RULES_VERSION,rules,categories});return true;}
  if(!p.startsWith('/api/market/'))return false;
  const u=await user(req);
  const docsRoute=/^\/api\/market\/orders\/([a-f0-9-]{36})\/documents$/.exec(p);
  if(docsRoute){
   const id=docsRoute[1],r=await getOrder(id);await visible(r,u);
   if(!r.worker||![r.owner,r.worker].includes(u.id))fail(404,'Документы недоступны');
   const kinds=['services','work','nda','acceptance'];
   if(m==='GET'){json(res,{drafts:await all('SELECT kind,content,updated FROM market_document_drafts WHERE order_id=? AND owner=?',id,u.id)});return true;}
   if(m==='POST'){limit('documents-export:'+u.id,20,60000);const b=await input(req,65536);if(!kinds.includes(b.kind))fail(400,'Неизвестный вид документа');const file=contractDocx(b.content);res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','Content-Disposition':'attachment; filename="talown-'+b.kind+'.docx"','Content-Length':file.length,'Cache-Control':'no-store'});res.end(file);return true;}
   if(m!=='PUT')fail(405,'Метод не поддерживается');
   const release=lock('documents:'+u.id);try{const b=await input(req,65536);if(!kinds.includes(b.kind)||typeof b.content!=='string'||!b.content.trim()||b.content.length>10000||Buffer.byteLength(b.content)>40000)fail(400,'Проверьте вид и объём документа');
    const old=await query('SELECT updated FROM market_document_drafts WHERE order_id=? AND owner=? AND kind=?',id,u.id,b.kind);
    const updated=now();if(old)await run('UPDATE market_document_drafts SET content=?,updated=? WHERE order_id=? AND owner=? AND kind=?',b.content,updated,id,u.id,b.kind);else await run('INSERT INTO market_document_drafts(order_id,owner,kind,content,updated) VALUES(?,?,?,?,?)',id,u.id,b.kind,b.content,updated);json(res,{ok:true,updated});return true;
   }finally{release();}
  }
  const planRoute=/^\/api\/market\/orders\/([a-f0-9-]{36})\/plan$/.exec(p);
  if(planRoute){
   const id=planRoute[1];
   if(m==='GET'){const r=await getOrder(id);await visible(r,u);if(!r.worker||![r.owner,r.worker].includes(u.id))fail(404,'План недоступен');json(res,await orderPlan(id));return true;}
   if(m!=='POST')fail(405,'Метод не поддерживается');
   const release=lock('market:'+id);try{
    const r=await getOrder(id);await visible(r,u);if(!r.worker||![r.owner,r.worker].includes(u.id))fail(404,'План недоступен');
    if(r.status!=='active')fail(409,'План доступен для изменений только в активном заказе');
    await ready(u);limit('market-plan:'+u.id,90,60000);
    const b=await input(req),plan=await orderPlan(id),worker=r.worker===u.id;
    if(b.revision!==plan.revision)fail(409,'План изменился. Обновите заказ и повторите действие');
    const stage=b.action==='create'?null:plan.stages.find(x=>x.id===b.stage_id);let event,title,comment='';
    if(b.action==='create'||b.action==='edit'){
     if(!worker)fail(403,'План составляет исполнитель');
     if(b.action==='create'&&plan.stages.length>=12)fail(400,'До 12 этапов на заказ');
     if(b.action==='edit'&&(!stage||!['pending','changes'].includes(stage.status)))fail(409,'Этот этап нельзя редактировать');
     if(!Array.isArray(b.tasks)||b.tasks.length>8)fail(400,'До 8 пунктов чек-листа');
     const labels=b.tasks.map(x=>text(x,120));if(new Set(labels).size!==labels.length)fail(400,'Пункты чек-листа не должны повторяться');
     const entry={id:stage?.id||randomUUID(),title:text(b.title,100),description:optional(b.description??'',600),deadline:planDate(b.deadline,r.deadline),status:stage?.status||'pending',tasks:labels.map(label=>({id:stage?.tasks.find(x=>x.label===label)?.id||randomUUID(),label,done:stage?.tasks.find(x=>x.label===label)?.done||false})),feedback:stage?.feedback||''};
     if(b.action==='edit')plan.stages[plan.stages.indexOf(stage)]=entry;else plan.stages.push(entry);event=b.action;title=entry.title;
    }else{
     if(!stage)fail(404,'Этап не найден');title=stage.title;
     if(b.action==='delete'){if(!worker||stage.status!=='pending')fail(403,'Удалить можно только этап, который ещё не отправлен на проверку');plan.stages=plan.stages.filter(x=>x.id!==stage.id);}
     else if(b.action==='check'){if(!worker||!['pending','changes'].includes(stage.status))fail(403,'Чек-лист недоступен для изменений');const item=stage.tasks.find(x=>x.id===b.task_id);if(!item||typeof b.done!=='boolean')fail(400,'Некорректный пункт');item.done=b.done;comment=item.label+(item.done?' — выполнено':' — не выполнено');}
     else if(b.action==='submit'){if(!worker||!['pending','changes'].includes(stage.status)||stage.tasks.some(x=>!x.done))fail(409,'Выполните все пункты перед отправкой на проверку');stage.status='review';comment=optional(b.comment??'',600);}
     else if(b.action==='approve'||b.action==='changes'){if(worker||stage.status!=='review')fail(403,'Решение принимает заказчик после отправки этапа');comment=b.action==='changes'?text(b.comment,600):optional(b.comment??'',600);stage.status=b.action==='approve'?'approved':'changes';stage.feedback=comment;}
     else fail(400,'Неизвестное действие');
     event=b.action;
    }
    plan.history.push({id:randomUUID(),event,title,comment,role:worker?'specialist':'customer',created:now()});plan.history=plan.history.slice(-100);
    const revision=plan.revision+1,stages=JSON.stringify(plan.stages),history=JSON.stringify(plan.history);
    if(Buffer.byteLength(stages)>60000||Buffer.byteLength(history)>200000)fail(400,'Превышен размер плана');
    const statement=plan.revision?['UPDATE market_order_plans SET revision=?,stages=?,history=? WHERE order_id=?',revision,stages,history,id]:['INSERT INTO market_order_plans(revision,stages,history,order_id) VALUES(?,?,?,?)',revision,stages,history,id];
    const eventKind={submit:'plan_submitted',approve:'plan_approved',changes:'plan_changes'}[event];await transaction([statement,...(eventKind?[note(worker?r.owner:r.worker,id,eventKind)]:[])]);json(res,{revision,stages:plan.stages,history:plan.history});return true;
   }finally{release();}
  }
  if(p==='/api/market/service-packages'&&m==='GET'){json(res,{packages:await packages(u.id)});return true;}
  if(p==='/api/market/service-packages'&&m==='PUT'){const release=lock('service-packages:'+u.id);try{const b=await input(req,131072),items=normalizePackages(b.packages);await run('UPDATE users SET service_packages=? WHERE id=?',JSON.stringify(items),u.id);json(res,{packages:items});return true;}finally{release();}}
  if(p==='/api/market/offer-templates'&&m==='GET'){const row=await query('SELECT offer_templates FROM users WHERE id=?',u.id);json(res,{templates:row?.offer_templates?JSON.parse(row.offer_templates):[]});return true;}
  if(p==='/api/market/offer-templates'&&m==='PUT'){const release=lock('offer-templates:'+u.id);try{const b=await input(req,131072);if(!Array.isArray(b.templates)||b.templates.length>20)fail(400,'До 20 шаблонов');const templates=b.templates.map(x=>{if(!x||typeof x!=='object'||!['RUB','USD','EUR'].includes(x.currency)||typeof x.price!=='string'||!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(x.price)||Number(x.price.replace(',','.'))<=0||Number(x.price.replace(',','.'))>1000000000)fail(400,'Проверьте цену шаблона');return {name:text(x.name,80),message:text(x.message,2000),price:x.price,currency:x.currency};});if(new Set(templates.map(x=>x.name)).size!==templates.length)fail(400,'Названия шаблонов должны быть уникальными');const serialized=JSON.stringify(templates);if(Buffer.byteLength(serialized)>60000)fail(400,'Слишком большой объём шаблонов');await run('UPDATE users SET offer_templates=? WHERE id=?',serialized,u.id);json(res,{templates});return true;}finally{release();}}
  if(p==='/api/market/reports'&&m==='GET'){json(res,await all('SELECT id,kind,target,reason,status,decision,created,updated FROM market_reports WHERE reporter=? ORDER BY created DESC,id DESC LIMIT 100',u.id));return true;}
  if(p==='/api/market/reports'&&m==='POST'){
   const release=lock(u.id);try{
    await ready(u);limit('market-report:'+u.id,5,3600000);
    const b=await input(req),kind=b.kind,target=b.target,secondary=b.secondary||'';
    if(typeof target!=='string'||!uuid.test(target)||!['order','profile','review','message'].includes(kind)||!reasons.includes(b.reason))fail(400,'Некорректная жалоба');
    if(Number((await query('SELECT COUNT(*) n FROM market_reports WHERE reporter=?',u.id)).n)>=100)fail(409,'Лимит жалоб достигнут');
    let snapshot,subject,secondaryId='';
    if(kind==='order'){const r=await getOrder(target);await visible(r,u);subject=r.owner;snapshot={title:r.title,description:r.description,owner:r.owner};}
    if(kind==='profile'){const r=await publicProfile(target);subject=target;snapshot={name:r.name,bio:r.bio};}
    if(kind==='review'){if(typeof secondary!=='string'||!uuid.test(secondary))fail(400,'Некорректный отзыв');const r=await query('SELECT author,target,rating,message FROM market_reviews WHERE order_id=? AND author=?',target,secondary);if(!r)fail(404,'Отзыв не найден');await publicProfile(r.target);subject=r.author;secondaryId=secondary;snapshot=r;}
    if(kind==='message'){const r=await query('SELECT * FROM market_messages WHERE id=?',target);if(!r)fail(404,'Сообщение не найдено');const order=await getOrder(r.order_id);await thread(order,r.worker,u);subject=r.author;snapshot={order:r.order_id,author:r.author,message:r.message};}
    if(subject===u.id)fail(400,'Нельзя жаловаться на собственный материал');
    if(await query("SELECT id FROM market_reports WHERE reporter=? AND kind=? AND target=? AND secondary_id=? AND status='open'",u.id,kind,target,secondaryId))fail(409,'Жалоба уже рассматривается');
    const id=randomUUID(),created=now();await run('INSERT INTO market_reports(id,reporter,kind,target,secondary_id,reason,detail,snapshot,status,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,u.id,kind,target,secondaryId,b.reason,optional(b.detail??'',2000),JSON.stringify(snapshot),'open',created,created);
    json(res,{id},201);return true;
   }finally{release();}
  }
  if(p==='/api/market/chats'&&m==='GET'){
   const rows=await all("SELECT o.id AS order_id,o.title,o.status,o.owner,o.worker AS assigned_worker,f.worker,p.name AS worker_name,c.name AS customer_name,(SELECT MAX(m.created) FROM market_messages m WHERE m.order_id=o.id AND m.worker=f.worker) AS last_message,(SELECT CASE WHEN mm.deleted_at IS NOT NULL THEN '[Удалено]' ELSE mm.message END FROM market_messages mm WHERE mm.order_id=o.id AND mm.worker=f.worker ORDER BY mm.created DESC,mm.id DESC LIMIT 1) AS last_text,(SELECT COUNT(*) FROM market_messages mm WHERE mm.order_id=o.id AND mm.worker=f.worker AND mm.author<>? AND mm.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM market_message_reads rr WHERE rr.message_id=mm.id AND rr.reader=?)) AS unread FROM market_offers f JOIN market_orders o ON o.id=f.order_id JOIN market_profiles p ON p.owner=f.worker JOIN market_profiles c ON c.owner=o.owner WHERE (o.owner=? OR f.worker=?) AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner OR b.owner=f.worker) ORDER BY COALESCE(last_message,f.created) DESC,o.id,f.worker LIMIT 100",u.id,u.id,u.id,u.id);
   json(res,rows.map(r=>({...r,unread:Number(r.unread),last_message:r.last_message===null?null:Number(r.last_message),peer:r.owner===u.id?r.worker_name:r.customer_name,writable:r.status==='open'||r.status==='active'&&r.worker===r.assigned_worker})));return true;
  }
  const chatPin=/^\/api\/market\/orders\/([a-f0-9-]{36})\/chat\/([a-f0-9-]{36})\/pin$/.exec(p);
  if(chatPin&&m==='POST'){
   const [,id,worker]=chatPin,release=lock(u.id);let unlockOrder;try{
    unlockOrder=lock('market:'+id);await ready(u);limit('market-chat:'+u.id,30,60000);
    const order=await getOrder(id),access=await thread(order,worker,u);if(!access.writable)fail(409,'Переписка доступна только для чтения');
    const b=await input(req),messageId=b.message_id;
    if(messageId!==null&&(typeof messageId!=='string'||!uuid.test(messageId)||!await query('SELECT id FROM market_messages WHERE id=? AND order_id=? AND worker=? AND deleted_at IS NULL',messageId,id,worker)))fail(400,'Сообщение недоступно');
    await transaction([['UPDATE market_messages SET pinned_at=NULL WHERE order_id=? AND worker=? AND pinned_at IS NOT NULL',id,worker],...(messageId?[['UPDATE market_messages SET pinned_at=? WHERE id=?',now(),messageId]]:[])]);
    const recipient=u.id===order.owner?worker:order.owner;void realtime?.publish([realtime.personal(recipient),realtime.personal(u.id)],'chat-changed');json(res,{ok:true});return true;
   }finally{unlockOrder?.();release();}
  }
  const chatEdit=/^\/api\/market\/orders\/([a-f0-9-]{36})\/chat\/([a-f0-9-]{36})\/messages\/([a-f0-9-]{36})$/.exec(p);
  if(chatEdit){
   if(!['PUT','DELETE'].includes(m))fail(405,'Метод не поддерживается');const [,id,worker,messageId]=chatEdit,release=lock(u.id);let unlockOrder;try{
    unlockOrder=lock('market:'+id);await ready(u);limit('market-chat:'+u.id,30,60000);const order=await getOrder(id),access=await thread(order,worker,u);if(!access.writable)fail(409,'Переписка доступна только для чтения');
    const row=await query('SELECT mm.author,mm.deleted_at,ci.message_id AS image_id FROM market_messages mm LEFT JOIN market_chat_images ci ON ci.message_id=mm.id WHERE mm.id=? AND mm.order_id=? AND mm.worker=?',messageId,id,worker);if(!row)fail(404,'Сообщение не найдено');if(row.author!==u.id)fail(403,'Можно изменять только свои сообщения');if(row.deleted_at!=null||row.image_id)fail(409,'Доступно только для текстовых сообщений');
    if(m==='PUT'){const b=await input(req);await run('UPDATE market_messages SET message=?,edited_at=? WHERE id=?',text(b.message,2000),now(),messageId);}else await run("UPDATE market_messages SET message='',deleted_at=?,pinned_at=NULL WHERE id=?",now(),messageId);
    const recipient=u.id===order.owner?worker:order.owner;void realtime?.publish([realtime.personal(recipient),realtime.personal(u.id)],'chat-changed');json(res,{ok:true});return true;
   }finally{unlockOrder?.();release();}
  }
  const chatRead=/^\/api\/market\/orders\/([a-f0-9-]{36})\/chat\/([a-f0-9-]{36})\/read$/.exec(p);
  if(chatRead&&m==='POST'){
   const [,id,worker]=chatRead,release=lock(u.id);try{
    const order=await getOrder(id);await thread(order,worker,u);const b=await input(req,24000),ids=b.ids;
    if(!Array.isArray(ids)||ids.length>500||ids.some(x=>typeof x!=='string'||!uuid.test(x)))fail(400,'Некорректные сообщения');
    const unique=[...new Set(ids)];if(!unique.length){json(res,{ok:true});return true;}
    const rows=await all('SELECT mm.id FROM market_messages mm WHERE mm.order_id=? AND mm.worker=? AND mm.author<>? AND mm.id IN ('+unique.map(()=>'?').join(',')+') AND NOT EXISTS (SELECT 1 FROM market_message_reads rr WHERE rr.message_id=mm.id)',id,worker,u.id,...unique);
    if(rows.length)await transaction(rows.map(row=>['INSERT INTO market_message_reads(message_id,reader,read_at) VALUES(?,?,?)',row.id,u.id,now()]));
    if(rows.length){const recipient=u.id===order.owner?worker:order.owner;void realtime?.publish([realtime.personal(recipient)],'chat-changed');}json(res,{ok:true});return true;
   }finally{release();}
  }
  const chatImage=/^\/api\/market\/orders\/([a-f0-9-]{36})\/chat\/([a-f0-9-]{36})\/image(?:\/([a-f0-9-]{36}))?$/.exec(p);
  if(chatImage){
   const [,id,worker,image]=chatImage;
   if(m==='GET'&&image){const order=await getOrder(id);await thread(order,worker,u);if(!await query('SELECT a.message_id FROM market_chat_images a JOIN market_messages mm ON mm.id=a.message_id WHERE a.message_id=? AND mm.order_id=? AND mm.worker=?',image,id,worker))fail(404,'Изображение не найдено');await send(res,path.join(folder(image),'cover.jpg'),'image/jpeg');return true;}
   if(m!=='POST'||image)fail(405,'Метод не поддерживается');
   const release=lock(u.id);let unlockOrder;try{
    unlockOrder=lock('market:'+id);await ready(u);limit('market-chat:'+u.id,30,60000);
    const order=await getOrder(id),access=await thread(order,worker,u);if(!access.writable)fail(409,'Переписка доступна только для чтения');
    if(Number((await query('SELECT COUNT(*) n FROM market_messages WHERE order_id=? AND worker=?',id,worker)).n)>=500)fail(409,'Лимит сообщений достигнут');
    if(Number((await query('SELECT COUNT(*) n FROM market_chat_images a JOIN market_messages mm ON mm.id=a.message_id WHERE mm.order_id=? AND mm.worker=?',id,worker)).n)>=50)fail(409,'Максимум 50 фотографий на диалог');
    const messageId=randomUUID(),recipient=u.id===order.owner?worker:order.owner;
    await storeChatImage(req,u,messageId,async size=>{
     const pending=await query("SELECT id FROM market_notices WHERE owner=? AND order_id=? AND kind='message' AND seen=0 AND created>? LIMIT 1",recipient,id,now()-60000);
     await transaction([['INSERT INTO market_messages(id,order_id,worker,author,message,created) VALUES(?,?,?,?,?,?)',messageId,id,worker,u.id,'📎 Фото',now()],['INSERT INTO market_chat_images(message_id,owner,bytes) VALUES(?,?,?)',messageId,u.id,size],...(!pending?[note(recipient,id,'message')]:[])]);
    });void realtime?.publish([realtime.personal(recipient),realtime.personal(u.id)],'chat-changed');json(res,{id:messageId},201);return true;
   }finally{unlockOrder?.();release();}
  }
  const chat=/^\/api\/market\/orders\/([a-f0-9-]{36})\/chat\/([a-f0-9-]{36})$/.exec(p);
  if(chat&&['GET','POST'].includes(m)){
   const [,id,worker]=chat;
   if(m==='GET'){
    const order=await getOrder(id),access=await thread(order,worker,u);
    const rows=await all('SELECT mm.id,mm.author,mm.message,mm.created,mm.reply_to,mm.edited_at,mm.deleted_at,mm.pinned_at,rr.read_at,ci.message_id AS image_id FROM market_messages mm LEFT JOIN market_message_reads rr ON rr.message_id=mm.id LEFT JOIN market_chat_images ci ON ci.message_id=mm.id WHERE mm.order_id=? AND mm.worker=? ORDER BY mm.created,mm.id LIMIT 500',id,worker);
    json(res,{title:order.title,peer:(await profile(u.id===order.owner?worker:order.owner)).name,writable:access.writable,messages:rows.map(r=>({...r,mine:r.author===u.id,created:Number(r.created),edited_at:r.edited_at==null?null:Number(r.edited_at),deleted: r.deleted_at!=null,pinned:r.pinned_at!=null,pinned_at:undefined,deleted_at:undefined,read:r.read_at!==null,read_at:undefined,image:r.image_id?'/api/market/orders/'+id+'/chat/'+worker+'/image/'+r.image_id:null,image_id:undefined}))});return true;
   }
   const release=lock(u.id);let unlockOrder;try{
    unlockOrder=lock('market:'+id);await ready(u);limit('market-chat:'+u.id,30,60000);
    const order=await getOrder(id),access=await thread(order,worker,u);if(!access.writable)fail(409,'Переписка доступна только для чтения');
    const b=await input(req),message=text(b.message,2000),reply=b.reply_to??null;if(reply!==null&&(typeof reply!=='string'||!uuid.test(reply)||!await query('SELECT id FROM market_messages WHERE id=? AND order_id=? AND worker=? AND deleted_at IS NULL',reply,id,worker)))fail(400,'Сообщение для ответа недоступно');
    if(Number((await query('SELECT COUNT(*) n FROM market_messages WHERE order_id=? AND worker=?',id,worker)).n)>=500)fail(409,'Лимит сообщений достигнут');
    const recipient=u.id===order.owner?worker:order.owner;
    const pending=await query("SELECT id FROM market_notices WHERE owner=? AND order_id=? AND kind='message' AND seen=0 AND created>? LIMIT 1",recipient,id,now()-60000);
    await transaction([['INSERT INTO market_messages(id,order_id,worker,author,message,created,reply_to) VALUES(?,?,?,?,?,?,?)',randomUUID(),id,worker,u.id,message,now(),reply],...(!pending?[note(recipient,id,'message')]:[])]);
    void realtime?.publish([realtime.personal(recipient),realtime.personal(u.id)],'chat-changed');json(res,{ok:true},201);return true;
   }finally{unlockOrder?.();release();}
  }
  if(p==='/api/market/profile'&&m==='GET'){json(res,{profile:await profile(u.id),details:await details(u.id),version:RULES_VERSION});return true;}
  if(p==='/api/market/profile'&&m==='PUT'){
   const release=lock(u.id);try{const b=await input(req),name=text(b.name,100),bio=optional(b.bio,1500);if(!Object.hasOwn(categories,b.specialty)||b.accept!==true||b.version!==RULES_VERSION)fail(400,'Выберите специализацию и примите актуальные правила');
   const values=b.details===undefined?null:await normalizeDetails(u,b);
   const existing=await profile(u.id),legal=b.legal_status??existing?.legal_status??'unknown';if(!statuses.includes(legal))fail(400,'Некорректный статус');const statements=[];if(existing)statements.push(['UPDATE market_profiles SET name=?,specialty=?,bio=?,rules_version=?,accepted=?,available=?,legal_status=? WHERE owner=?',name,b.specialty,bio,RULES_VERSION,now(),Number(b.available!==false),legal,u.id]);else statements.push(['INSERT INTO market_profiles(owner,name,specialty,bio,rules_version,accepted,available,legal_status) VALUES(?,?,?,?,?,?,?,?)',u.id,name,b.specialty,bio,RULES_VERSION,now(),Number(b.available!==false),legal]);
   if(values){if(await query('SELECT owner FROM market_profile_details WHERE owner=?',u.id))statements.push(['UPDATE market_profile_details SET headline=?,skills=?,languages=?,experience=?,rate=?,currency=?,availability=?,avatar=?,cover=? WHERE owner=?',...values,u.id]);else statements.push(['INSERT INTO market_profile_details(headline,skills,languages,experience,rate,currency,availability,avatar,cover,owner) VALUES(?,?,?,?,?,?,?,?,?,?)',...values,u.id]);}await transaction(statements);json(res,{ok:true});return true;}finally{release();}
  }
  const favorite=/^\/api\/market\/favorites\/([a-f0-9-]{36})$/.exec(p);
  if(favorite&&['PUT','DELETE'].includes(m)){const id=favorite[1],release=lock(u.id);try{if(m==='DELETE'){await run('DELETE FROM market_favorites WHERE owner=? AND target=?',u.id,id);json(res,{ok:true});return true;}if(id===u.id)fail(400,'Нельзя добавить себя в избранное');await publicProfile(id);if(!await query('SELECT target FROM market_favorites WHERE owner=? AND target=?',u.id,id)){if(Number((await query('SELECT COUNT(*) n FROM market_favorites WHERE owner=?',u.id)).n)>=200)fail(409,'Лимит избранного');await run('INSERT INTO market_favorites(owner,target,created) VALUES(?,?,?)',u.id,id,now());}json(res,{ok:true});return true;}finally{release();}}
  const invite=/^\/api\/market\/orders\/([a-f0-9-]{36})\/(invite|decline-invite)$/.exec(p);
  if(invite&&m==='POST'){const [,id,action]=invite,release=lock(u.id);let unlockOrder;try{unlockOrder=lock('market:'+id);await ready(u);limit('market-invite:'+u.id,20,3600000);const r=await getOrder(id);await visible(r,u);if(r.status!=='open')fail(409,'Заказ уже закрыт для откликов');
   if(action==='decline-invite'){const item=await query("SELECT worker FROM market_invitations WHERE order_id=? AND worker=? AND status='pending'",id,u.id);if(!item)fail(404,'Приглашение не найдено');await run("UPDATE market_invitations SET status='declined' WHERE order_id=? AND worker=?",id,u.id);json(res,{ok:true});return true;}
   if(r.owner!==u.id)fail(403,'Недостаточно прав');const b=await input(req),worker=b.worker;if(typeof worker!=='string'||!uuid.test(worker)||worker===u.id)fail(400,'Выберите исполнителя');const target=await profile(worker);if(!target||!Number(target.available)||target.rules_version!==RULES_VERSION||await block(worker)||(await details(worker)).availability!=='available')fail(409,'Исполнитель недоступен');
   if(await query('SELECT worker FROM market_offers WHERE order_id=? AND worker=?',id,worker)||await query('SELECT worker FROM market_invitations WHERE order_id=? AND worker=?',id,worker))fail(409,'Приглашение или отклик уже существует');
   if(Number((await query('SELECT COUNT(*) n FROM market_invitations WHERE order_id=?',id)).n)>=20)fail(409,'Лимит приглашений');
   await transaction([['INSERT INTO market_invitations(order_id,worker,status,created) VALUES(?,?,?,?)',id,worker,'pending',now()],note(worker,id,'invited')]);json(res,{ok:true},201);return true;
  }finally{unlockOrder?.();release();}}
  if(p==='/api/market/invitations'&&m==='GET'){json(res,await all("SELECT i.order_id,i.status,o.title,o.budget,o.currency,o.deadline,p.name AS customer_name FROM market_invitations i JOIN market_orders o ON o.id=i.order_id JOIN market_profiles p ON p.owner=o.owner WHERE i.worker=? AND i.status='pending' AND o.status='open' AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner) ORDER BY i.created DESC LIMIT 100",u.id));return true;}
  if(p==='/api/market/profiles'&&m==='GET'){
   const category=url.searchParams.get('specialty')||'',q=(url.searchParams.get('q')||'').trim();
   if(q.length>100||category&&!Object.hasOwn(categories,category))fail(400,'Некорректный фильтр');
   const args=[],filters=["p.rules_version=?","p.available=1","NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=p.owner)"];args.push(RULES_VERSION);
   if(category){filters.push('p.specialty=?');args.push(category);}filters.push(...searchParts(q,['p.name','p.bio','d.headline','d.skills'],[['p.specialty',Object.keys(categories)]],args));
   const availability=url.searchParams.get('availability')||'';if(availability&&!['available','busy','offline'].includes(availability))fail(400,'Некорректный фильтр');if(availability){filters.push("COALESCE(d.availability,'available')=?");args.push(availability);}
   const legal=url.searchParams.get('legal_status')||'';if(legal){if(!statuses.includes(legal))fail(400,'Некорректный статус');filters.push('p.legal_status=?');args.push(legal);}const portfolioOnly=url.searchParams.get('portfolio')==='1';if(portfolioOnly)filters.push('s.slug IS NOT NULL');if(url.searchParams.get('favorites')==='1'){filters.push('EXISTS (SELECT 1 FROM market_favorites f WHERE f.owner=? AND f.target=p.owner)');args.push(u.id);}
   const rows=await all("SELECT p.owner AS id,p.name,p.specialty,p.bio,p.legal_status,s.slug,s.published AS portfolio_snapshot,(SELECT COUNT(*) FROM market_reviews r JOIN market_orders ro ON ro.id=r.order_id WHERE r.target=p.owner AND ro.owner=r.author) AS reviewCount,(SELECT AVG(r.rating) FROM market_reviews r JOIN market_orders ro ON ro.id=r.order_id WHERE r.target=p.owner AND ro.owner=r.author) AS rating,(SELECT COUNT(*) FROM market_orders ro WHERE ro.worker=p.owner AND ro.status='completed') AS completedCount,CASE WHEN EXISTS (SELECT 1 FROM market_favorites f WHERE f.owner=? AND f.target=p.owner) THEN 1 ELSE 0 END AS favorite FROM market_profiles p LEFT JOIN portfolios s ON s.owner=p.owner AND s.published IS NOT NULL LEFT JOIN market_profile_details d ON d.owner=p.owner WHERE "+filters.join(' AND ')+" ORDER BY p.name,p.owner LIMIT 30 OFFSET "+pageOffset(url),u.id,...args);
   json(res,await Promise.all(rows.map(async ({portfolio_snapshot,...r})=>{
    const published=portfolio_snapshot?normalizePortfolio(JSON.parse(portfolio_snapshot)):null;
    const cases=published?published.cases.slice(0,3).map(c=>({title:c.title,category:c.category,image:c.image?'/p/'+r.slug+'/image/'+c.image:'',url:'/p/'+r.slug+'/case/'+c.key})):[]; 
    const publicPackages=(await packages(r.id)).filter(x=>x.published);return {...r,reviewCount:Number(r.reviewCount),completedCount:Number(r.completedCount),rating:r.rating===null?null:Number(r.rating),portfolio:r.slug?'/p/'+r.slug:null,cases,caseCount:published?published.cases.length:0,packageCount:publicPackages.length,details:await publicDetails(r.id),favorite:!!Number(r.favorite),mine:r.id===u.id};
   })));return true;
  }
  const pr=/^\/api\/market\/profiles\/([a-f0-9-]{36})$/.exec(p);
  const profileImage=/^\/api\/market\/profiles\/([a-f0-9-]{36})\/image\/(avatar|cover)$/.exec(p);if(profileImage&&m==='GET'){const [,id,kind]=profileImage;const owner=await profile(id);if(!owner||await block(id))fail(404,'Профиль не найден');const image=(await details(id))[kind];if(!image||!await query('SELECT id FROM portfolio_images WHERE id=? AND owner=?',image,id))fail(404,'Изображение не найдено');await send(res,path.join(folder(image),'cover.jpg'),'image/jpeg');return true;}
  if(pr&&m==='GET'){const id=pr[1],r=await publicProfile(id);if(id!==u.id)await run('UPDATE market_profile_details SET views=views+1 WHERE owner=?',id);json(res,{...r,mine:id===u.id,favorite:!!await query('SELECT target FROM market_favorites WHERE owner=? AND target=?',u.id,id)});return true;}
  if(p==='/api/market/overview'&&m==='GET'){
   const role=url.searchParams.get('role')||'customer';if(!['customer','specialist'].includes(role))fail(400,'Некорректный режим');
   const own=role==='customer'?'o.owner=?':'o.worker=?';
   const visibleClause=' NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner OR b.owner=o.worker)';
   const counts=await all('SELECT o.status,COUNT(*) n FROM market_orders o WHERE '+own+' AND'+visibleClause+' GROUP BY o.status',u.id);
   const totals={open:0,active:0,completed:0,cancelled:0};for(const row of counts)if(Object.hasOwn(totals,row.status))totals[row.status]=Number(row.n);
   const pending=role==='customer'?await query("SELECT COUNT(*) n FROM market_offers f JOIN market_orders o ON o.id=f.order_id WHERE o.owner=? AND o.status='open' AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=f.worker OR b.owner=o.owner)",u.id):await query("SELECT COUNT(*) n FROM market_offers f JOIN market_orders o ON o.id=f.order_id WHERE f.worker=? AND o.status='open' AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner OR b.owner=f.worker)",u.id);
   const rows=await all("SELECT o.id,o.title,o.status,o.budget,o.currency,o.deadline,o.specialty,o.task FROM market_orders o WHERE "+own+" AND"+visibleClause+" ORDER BY CASE WHEN o.status='active' THEN 0 WHEN o.status='open' THEN 1 ELSE 2 END,o.created DESC LIMIT 5",u.id);
   const profileRow=await profile(u.id);const unread=await query('SELECT COUNT(*) n FROM market_notices WHERE owner=? AND seen=0',u.id);
   json(res,{role,totals,pending:Number(pending.n),unread:Number(unread.n),profileReady:!!profileRow&&profileRow.rules_version===RULES_VERSION,recent:rows.map(row=>({...row,budget:Number(row.budget)}))});return true;
  }
  if(p==='/api/market/orders'&&m==='GET'){
   const own=url.searchParams.get('mine')==='1',category=url.searchParams.get('specialty')||'',q=(url.searchParams.get('q')||'').trim();if(q.length>100||category&&!Object.hasOwn(categories,category))fail(400,'Некорректный фильтр');
   const mode=url.searchParams.get('role')||'both';if(!['customer','specialist','both'].includes(mode))fail(400,'Некорректный режим');
   const args=own?(mode==='both'?[u.id,u.id]:[u.id]):mode==='specialist'?[u.id]:[];
   const where=own?(mode==='customer'?'o.owner=?':mode==='specialist'?'o.worker=?':'(o.owner=? OR o.worker=?)'):mode==='specialist'?"o.status='open' AND o.owner<>?":"o.status='open'";
   let clause=where;const offered=url.searchParams.get('offered')||'';if(offered&&offered!=='1'||offered&&(own||mode!=='specialist'))fail(400,'Некорректный фильтр');if(offered){clause+=' AND EXISTS (SELECT 1 FROM market_offers f WHERE f.order_id=o.id AND f.worker=?)';args.push(u.id);}if(category){clause+=' AND o.specialty=?';args.push(category);}for(const part of searchParts(q,['o.title','o.description'],[['o.specialty',Object.keys(categories)],['o.task',[...new Set(Object.values(categories).flat())]]],args))clause+=' AND '+part;
   const legal=url.searchParams.get('legal_requirement')||'';if(legal){if(!requirements.includes(legal))fail(400,'Некорректное требование');clause+=' AND o.legal_requirement=?';args.push(legal);}const currency=url.searchParams.get('currency')||'',task=url.searchParams.get('task')||'',min=url.searchParams.get('min')||'',max=url.searchParams.get('max')||'',sort=url.searchParams.get('sort')||'new',deadline=url.searchParams.get('deadline')||'',status=url.searchParams.get('status')||'';
   if(currency&&!['RUB','USD','EUR'].includes(currency)||task&&(!category||!categories[category].includes(task))||[min,max].some(v=>v&&(!/^\d{1,12}$/.test(v)||Number(v)>100000000000))||min&&max&&Number(min)>Number(max)||!currency&&(min||max||['budget-high','budget-low'].includes(sort))||deadline&&(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||new Date(deadline).toISOString().slice(0,10)!==deadline)||status&&(!own||!['open','active','completed','cancelled'].includes(status)))fail(400,'Некорректный фильтр');
   const sorts={new:'o.created DESC,o.id DESC','budget-high':'o.budget DESC,o.id','budget-low':'o.budget ASC,o.id',deadline:'o.deadline ASC,o.id'};
   if(!Object.hasOwn(sorts,sort))fail(400,'Некорректная сортировка');
   for(const [value,condition,convert] of [[currency,'o.currency=?',String],[task,'o.task=?',String],[min,'o.budget>=?',Number],[max,'o.budget<=?',Number],[deadline,'o.deadline<=?',String],[status,'o.status=?',String]])if(value){clause+=' AND '+condition;args.push(convert(value));}
   const rows=await all('SELECT o.*,p.name AS customer_name FROM market_orders o JOIN market_profiles p ON p.owner=o.owner WHERE '+clause+' AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner OR b.owner=o.worker) ORDER BY '+sorts[sort]+' LIMIT 30 OFFSET '+pageOffset(url),...args);
   json(res,await Promise.all(rows.map(r=>card(r,u))));return true;
  }
  if(p==='/api/market/orders'&&m==='POST'){
   const release=lock(u.id);try{await ready(u);limit('market-create:'+u.id,10,3600000);const b=await input(req);if(!Object.hasOwn(categories,b.specialty)||!categories[b.specialty].includes(b.task))fail(400,'Выберите специализацию и задачу');
    const title=text(b.title,160),description=text(b.description,4000),deadline=b.deadline;
    if(typeof deadline!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||new Date(deadline).toISOString().slice(0,10)!==deadline||deadline<new Date().toISOString().slice(0,10)||deadline>'2100-12-31')fail(400,'Некорректный срок');
    if(!['RUB','USD','EUR'].includes(b.currency)||!Number.isSafeInteger(b.budget)||b.budget<1||b.budget>100000000000)fail(400,'Некорректный бюджет');
    const images=b.images??[];if(!Array.isArray(images)||images.length>5||new Set(images).size!==images.length||images.some(x=>typeof x!=='string'||!uuid.test(x)))fail(400,'До пяти изображений');
    for(const id of images)if(!await query('SELECT id FROM portfolio_images WHERE id=? AND owner=?',id,u.id))fail(400,'Изображение не принадлежит вам');
    if(Number((await query('SELECT COUNT(*) n FROM market_orders WHERE owner=?',u.id)).n)>=100)fail(409,'Лимит заказов достигнут');
    const legal=b.legal_requirement??'any';if(!requirements.includes(legal))fail(400,'Некорректное требование');const id=randomUUID();await run('INSERT INTO market_orders(id,owner,title,specialty,task,description,deadline,currency,budget,images,status,created,legal_requirement) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,u.id,title,b.specialty,b.task,description,deadline,b.currency,b.budget,JSON.stringify(images),'open',now(),legal);void realtime?.publish([realtime.orders],'order-created');json(res,{id},201);return true;
   }finally{release();}
  }
  if(p==='/api/market/notices'&&m==='GET'){json(res,await all('SELECT id,order_id,kind,created,seen FROM market_notices WHERE owner=? ORDER BY created DESC LIMIT 100',u.id));return true;}
  if(p==='/api/market/notices/read'&&m==='POST'){await run('UPDATE market_notices SET seen=1 WHERE owner=?',u.id);json(res,{ok:true});return true;}
  const route=/^\/api\/market\/orders\/([a-f0-9-]{36})(?:\/(offer|assign|complete|cancel|review|image)(?:\/([a-f0-9-]{36}))?)?$/.exec(p);
  if(!route)fail(404,'Страница не найдена');
  const [,id,action,image]=route;
  if(m==='GET'){
   const r=await getOrder(id);await visible(r,u);
   if(action==='image'&&image){if(!JSON.parse(r.images).includes(image))fail(404,'Изображение не найдено');return await send(res,path.join(folder(image),'cover.jpg'),'image/jpeg'),true;}
   if(action)fail(404,'Страница не найдена');
   const offerRows=r.owner===u.id?await all("SELECT f.worker,f.message,f.created,f.price,f.deadline,f.package_snapshot,p.name,(SELECT AVG(rr.rating) FROM market_reviews rr JOIN market_orders oo ON oo.id=rr.order_id WHERE rr.target=f.worker AND oo.owner=rr.author) AS rating,(SELECT COUNT(*) FROM market_reviews rr JOIN market_orders oo ON oo.id=rr.order_id WHERE rr.target=f.worker AND oo.owner=rr.author) AS review_count FROM market_offers f JOIN market_profiles p ON p.owner=f.worker WHERE f.order_id=? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=f.worker) ORDER BY f.created DESC LIMIT 100",id):[];
   const offers=offerRows.map(({package_snapshot,...o})=>({...o,price:o.price==null?null:Number(o.price),rating:o.rating==null?null:Number(o.rating),review_count:Number(o.review_count),package:snapshot(package_snapshot)}));
   const myOffer=await query('SELECT message,price,deadline,created,package_snapshot FROM market_offers WHERE order_id=? AND worker=?',id,u.id);const offered=!!myOffer;
   const reviewed=!!await query('SELECT author FROM market_reviews WHERE order_id=? AND author=?',id,u.id);
   const workspace=r.worker&&(r.owner===u.id||r.worker===u.id)?await query('SELECT project_id,lead_id,review_enabled FROM market_workspaces WHERE order_id=?',id):null;
   const moderation=r.owner===u.id?await query('SELECT reason,created FROM market_order_moderation WHERE order_id=?',id):null;
   json(res,{...await card(r,u),moderation:moderation?{reason:moderation.reason,created:Number(moderation.created)}:null,workspace:r.worker===u.id?{project_id:workspace?.project_id||null,lead_id:workspace?.lead_id||null,review_enabled:!!workspace?.project_id&&!!Number(workspace.review_enabled)}:r.owner===u.id?{review_enabled:!!workspace?.project_id&&!!Number(workspace.review_enabled)}:null,offers,offered,my_offer:myOffer?{message:myOffer.message,price:myOffer.price==null?null:Number(myOffer.price),deadline:myOffer.deadline,created:Number(myOffer.created),package:snapshot(myOffer.package_snapshot)}:null,reviewed,invited:!!await query("SELECT worker FROM market_invitations WHERE order_id=? AND worker=? AND status='pending'",id,u.id),viewer_id:u.id});return true;
  }
  if(m!=='POST'||!action||image)fail(405,'Метод не поддерживается');
  const releaseOwner=lock(u.id);let releaseOrder;
  try{
   releaseOrder=lock('market:'+id);await ready(u);limit('market-action:'+u.id,40,60000);
   const r=await getOrder(id);await visible(r,u);const b=await input(req);
   if(action==='offer'){
    const candidate=await profile(u.id);if(r.status!=='open'||r.owner===u.id||!Number(candidate?.available))fail(409,'Нельзя откликнуться на этот заказ');if(!matchesLegal(r.legal_requirement,candidate.legal_status))fail(409,'Ваш заявленный статус не соответствует требованиям заказа. Проверьте профиль.');
    if(await query('SELECT worker FROM market_offers WHERE order_id=? AND worker=?',id,u.id))fail(409,'Вы уже откликнулись');
    if(Number((await query('SELECT COUNT(*) n FROM market_offers WHERE order_id=?',id)).n)>=100)fail(409,'Лимит откликов');
    const price=b.price??null,deadline=b.deadline??null;if((price===null)!==(deadline===null)||price!==null&&(!Number.isSafeInteger(price)||price<1||price>100000000000||typeof deadline!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||new Date(deadline).toISOString().slice(0,10)!==deadline||deadline<new Date().toISOString().slice(0,10)||deadline>'2100-12-31'))fail(400,'Проверьте цену и срок предложения');
    let selected=null;if(b.package_id!=null&&b.package_id!==''){if(typeof b.package_id!=='string'||!uuid.test(b.package_id)||price===null)fail(400,'Выберите услугу и условия');const item=(await packages(u.id)).find(x=>x.id===b.package_id);if(!item||item.currency!==r.currency)fail(400,'Услуга недоступна или её валюта отличается от валюты заказа');const {published,...copy}=item;selected=copy;}
    await transaction([['INSERT INTO market_offers(order_id,worker,message,created,price,deadline,package_snapshot) VALUES(?,?,?,?,?,?,?)',id,u.id,text(b.message,2000),now(),price,deadline,selected?JSON.stringify(selected):null],note(r.owner,id,'offer'),["UPDATE market_invitations SET status='accepted' WHERE order_id=? AND worker=? AND status='pending'",id,u.id]]);
   }else if(action==='assign'){
    if(r.owner!==u.id||r.status!=='open')fail(403,'Недостаточно прав');
    const accepted=typeof b.worker==='string'?await query('SELECT worker,price,deadline FROM market_offers WHERE order_id=? AND worker=?',id,b.worker):null;if(!accepted||await block(b.worker))fail(400,'Выберите доступный отклик');if(!matchesLegal(r.legal_requirement,(await profile(b.worker))?.legal_status))fail(409,'Заявленный статус исполнителя больше не соответствует требованиям заказа');
    const terms=accepted.price!=null&&accepted.deadline; if(terms&&accepted.deadline<new Date().toISOString().slice(0,10))fail(409,'Предложенный срок уже прошёл. Согласуйте новый заказ с исполнителем.');
    await transaction([['UPDATE market_orders SET worker=?,status=?,budget=?,deadline=? WHERE id=?',b.worker,'active',terms?Number(accepted.price):Number(r.budget),terms?accepted.deadline:r.deadline,id],note(b.worker,id,'assigned')]);
   }else if(action==='complete'||action==='cancel'){
    if(r.owner!==u.id||action==='complete'&&r.status!=='active'||action==='cancel'&&r.status!=='open')fail(409,'Действие недоступно');
    if(action==='complete'){const plan=await orderPlan(id);if(plan.stages.some(x=>x.status!=='approved'))fail(409,'Сначала согласуйте все этапы заказа');}
    await transaction([['UPDATE market_orders SET status=? WHERE id=?',action==='complete'?'completed':'cancelled',id],...(r.worker?[note(r.worker,id,action)]:[]),...(action==='complete'?[["UPDATE portfolio_leads SET stage='done' WHERE id IN (SELECT lead_id FROM market_workspaces WHERE order_id=?) AND owner=? AND stage='active'",id,r.worker]]:[])]);
   }else if(action==='review'){
    if(r.status!=='completed'||![r.owner,r.worker].includes(u.id))fail(403,'Отзыв доступен после завершения заказа');
    if(!Number.isInteger(b.rating)||b.rating<1||b.rating>5)fail(400,'Оценка от 1 до 5');
    if(await query('SELECT author FROM market_reviews WHERE order_id=? AND author=?',id,u.id))fail(409,'Отзыв уже оставлен');
    const target=r.owner===u.id?r.worker:r.owner;
    await transaction([['INSERT INTO market_reviews(order_id,author,target,rating,message,created) VALUES(?,?,?,?,?,?)',id,u.id,target,b.rating,text(b.message,2000),now()],note(target,id,'review')]);
   }else fail(404,'Страница не найдена');
   json(res,{ok:true});return true;
  }finally{releaseOrder?.();releaseOwner();}
 };
}
