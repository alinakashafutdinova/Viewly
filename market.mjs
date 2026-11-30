import {randomUUID} from 'node:crypto';
export const RULES_VERSION='2026-11-v1';
export const categories={design:['logo','branding','illustration','presentation','uiux','other'],development:['website','webapp','automation','fix','other'],photo:['shoot','retouch','other'],video:['editing','motion','other'],writing:['copy','translation','other'],other:['other']};
export const rules=[
 'Публикуйте только законные заказы и материалы, на которые у вас есть права.',
 'Не размещайте спам, мошеннические предложения, угрозы, дискриминацию и персональные данные третьих лиц без разрешения.',
 'Согласуйте объём работ, сроки, бюджет и условия передачи исходников до начала выполнения.',
 'Отзывы должны описывать реальный завершённый заказ. Запрещены накрутка, шантаж и оскорбления.',
 'При нарушениях администрация может ограничить доступ после рассмотрения обращения. Обжалование — через контакты оператора.',
 'Viewly пока не проводит платежи и не гарантирует оплату. Бюджет является предложением, а не защищённым депозитом.'
];
const uuid=/^[a-f0-9-]{36}$/;
export function marketHandler({query,all,run,transaction,user,input,json,fail,text,lock,limit,send,folder,path,secure,mailer}){
 const now=()=>Date.now();
 const optional=(v,max)=>typeof v==='string'&&v.length<=max?v.trim():fail(400,'Проверьте заполнение полей');
 const block=async id=>!!await query('SELECT owner FROM account_blocks WHERE owner=?',id);
 const profile=async id=>query('SELECT owner,name,specialty,bio,rules_version,available FROM market_profiles WHERE owner=?',id);
 async function ready(u){const p=await profile(u.id);if(!p||p.rules_version!==RULES_VERSION)fail(409,'Заполните профиль и примите правила площадки');if(secure&&!u.verified_at)fail(403,'Подтвердите электронную почту');return p;}
 const note=(owner,id,kind)=>['INSERT INTO market_notices(id,owner,order_id,kind,created,seen) VALUES(?,?,?,?,?,0)',randomUUID(),owner,id,kind,now()];
 async function card(r,u){const {images,...rest}=r;return {...rest,budget:Number(r.budget),created:Number(r.created),images:JSON.parse(images),mine:r.owner===u.id,assigned:r.worker===u.id};}
 async function getOrder(id){const r=await query('SELECT o.*,p.name AS customer_name FROM market_orders o JOIN market_profiles p ON p.owner=o.owner WHERE o.id=?',id);if(!r)fail(404,'Заказ не найден');return r;}
 async function visible(r,u){if(await block(r.owner)||r.worker&&await block(r.worker))fail(404,'Заказ недоступен');if(r.status!=='open'&&r.owner!==u.id&&r.worker!==u.id)fail(404,'Заказ не найден');}
 async function publicProfile(id){const p=await profile(id);if(!p||await block(id))fail(404,'Профиль не найден');const site=await query('SELECT slug FROM portfolios WHERE owner=? AND published IS NOT NULL',id);const reviews=await all("SELECT r.rating,r.message,r.created,p.name AS author_name,CASE WHEN o.owner=r.author THEN 'customer' ELSE 'worker' END AS author_role FROM market_reviews r JOIN market_profiles p ON p.owner=r.author JOIN market_orders o ON o.id=r.order_id WHERE r.target=? ORDER BY r.created DESC LIMIT 50",id);const ratings=await query("SELECT COUNT(*) n,AVG(r.rating) average,AVG(CASE WHEN o.owner=r.author THEN r.rating END) worker_rating,AVG(CASE WHEN o.worker=r.author THEN r.rating END) customer_rating FROM market_reviews r JOIN market_orders o ON o.id=r.order_id WHERE r.target=?",id);return {id,name:p.name,specialty:p.specialty,bio:p.bio,portfolio:site?'/p/'+site.slug:null,reviews,reviewCount:Number(ratings.n),rating:ratings.average===null?null:Number(ratings.average),workerRating:ratings.worker_rating===null?null:Number(ratings.worker_rating),customerRating:ratings.customer_rating===null?null:Number(ratings.customer_rating)};}
 return async function handle(req,res,p,m,url,ip){
  if(p==='/api/market/rules'&&m==='GET'){json(res,{version:RULES_VERSION,rules,categories});return true;}
  if(!p.startsWith('/api/market/'))return false;
  const u=await user(req);
  if(p==='/api/market/profile'&&m==='GET'){json(res,{profile:await profile(u.id),version:RULES_VERSION});return true;}
  if(p==='/api/market/profile'&&m==='PUT'){
   const release=lock(u.id);try{const b=await input(req),name=text(b.name,100),bio=optional(b.bio,1500);if(!Object.hasOwn(categories,b.specialty)||b.accept!==true||b.version!==RULES_VERSION)fail(400,'Выберите специализацию и примите актуальные правила');
   if(await profile(u.id))await run('UPDATE market_profiles SET name=?,specialty=?,bio=?,rules_version=?,accepted=?,available=? WHERE owner=?',name,b.specialty,bio,RULES_VERSION,now(),Number(b.available!==false),u.id);else await run('INSERT INTO market_profiles(owner,name,specialty,bio,rules_version,accepted,available) VALUES(?,?,?,?,?,?,?)',u.id,name,b.specialty,bio,RULES_VERSION,now(),Number(b.available!==false));json(res,{ok:true});return true;}finally{release();}
  }
  if(p==='/api/market/profiles'&&m==='GET'){
   const category=url.searchParams.get('specialty')||'',q=(url.searchParams.get('q')||'').trim();
   if(q.length>100||category&&!Object.hasOwn(categories,category))fail(400,'Некорректный фильтр');
   const args=[],filters=["p.rules_version=?","p.available=1","NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=p.owner)"];args.push(RULES_VERSION);
   if(category){filters.push('p.specialty=?');args.push(category);}if(q){filters.push('(p.name LIKE ? OR p.bio LIKE ?)');args.push('%'+q+'%','%'+q+'%');}
   const rows=await all("SELECT p.owner AS id,p.name,p.specialty,p.bio,s.slug,(SELECT COUNT(*) FROM market_reviews r WHERE r.target=p.owner) AS reviewCount,(SELECT AVG(rating) FROM market_reviews r WHERE r.target=p.owner) AS rating FROM market_profiles p LEFT JOIN portfolios s ON s.owner=p.owner AND s.published IS NOT NULL WHERE "+filters.join(' AND ')+" ORDER BY p.name,p.owner LIMIT 100",...args);
   json(res,rows.map(r=>({...r,reviewCount:Number(r.reviewCount),rating:r.rating===null?null:Number(r.rating),portfolio:r.slug?'/p/'+r.slug:null})));return true;
  }
  const pr=/^\/api\/market\/profiles\/([a-f0-9-]{36})$/.exec(p);
  if(pr&&m==='GET'){json(res,await publicProfile(pr[1]));return true;}
  if(p==='/api/market/orders'&&m==='GET'){
   const own=url.searchParams.get('mine')==='1',category=url.searchParams.get('specialty')||'',q=(url.searchParams.get('q')||'').trim();if(q.length>100||category&&!Object.hasOwn(categories,category))fail(400,'Некорректный фильтр');
   const args=own?[u.id,u.id]:[],where=own?'(o.owner=? OR o.worker=?)':"o.status='open'";
   let clause=where;if(category){clause+=' AND o.specialty=?';args.push(category);}if(q){clause+=' AND (o.title LIKE ? OR o.description LIKE ?)';args.push('%'+q+'%','%'+q+'%');}
   const rows=await all('SELECT o.*,p.name AS customer_name FROM market_orders o JOIN market_profiles p ON p.owner=o.owner WHERE '+clause+' AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=o.owner OR b.owner=o.worker) ORDER BY o.created DESC,o.id DESC LIMIT 100',...args);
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
    const id=randomUUID();await run('INSERT INTO market_orders(id,owner,title,specialty,task,description,deadline,currency,budget,images,status,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',id,u.id,title,b.specialty,b.task,description,deadline,b.currency,b.budget,JSON.stringify(images),'open',now());json(res,{id},201);return true;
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
   const offers=r.owner===u.id?await all('SELECT f.worker,f.message,f.created,p.name FROM market_offers f JOIN market_profiles p ON p.owner=f.worker WHERE f.order_id=? AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE b.owner=f.worker) ORDER BY f.created DESC LIMIT 100',id):[];
   const offered=!!await query('SELECT worker FROM market_offers WHERE order_id=? AND worker=?',id,u.id);
   const reviewed=!!await query('SELECT author FROM market_reviews WHERE order_id=? AND author=?',id,u.id);
   json(res,{...await card(r,u),offers,offered,reviewed});return true;
  }
  if(m!=='POST'||!action||image)fail(405,'Метод не поддерживается');
  const releaseOwner=lock(u.id);let releaseOrder;
  try{
   releaseOrder=lock('market:'+id);await ready(u);limit('market-action:'+u.id,40,60000);
   const r=await getOrder(id);await visible(r,u);const b=await input(req);
   if(action==='offer'){
    if(r.status!=='open'||r.owner===u.id||!Number((await profile(u.id)).available))fail(409,'Нельзя откликнуться на этот заказ');
    if(await query('SELECT worker FROM market_offers WHERE order_id=? AND worker=?',id,u.id))fail(409,'Вы уже откликнулись');
    if(Number((await query('SELECT COUNT(*) n FROM market_offers WHERE order_id=?',id)).n)>=100)fail(409,'Лимит откликов');
    await transaction([['INSERT INTO market_offers(order_id,worker,message,created) VALUES(?,?,?,?)',id,u.id,text(b.message,2000),now()],note(r.owner,id,'offer')]);
   }else if(action==='assign'){
    if(r.owner!==u.id||r.status!=='open')fail(403,'Недостаточно прав');
    if(typeof b.worker!=='string'||!await query('SELECT worker FROM market_offers WHERE order_id=? AND worker=?',id,b.worker)||await block(b.worker))fail(400,'Выберите доступный отклик');
    await transaction([['UPDATE market_orders SET worker=?,status=? WHERE id=?',b.worker,'active',id],note(b.worker,id,'assigned')]);
   }else if(action==='complete'||action==='cancel'){
    if(r.owner!==u.id||action==='complete'&&r.status!=='active'||action==='cancel'&&r.status!=='open')fail(409,'Действие недоступно');
    await transaction([['UPDATE market_orders SET status=? WHERE id=?',action==='complete'?'completed':'cancelled',id],...(r.worker?[note(r.worker,id,action)]:[])]);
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
