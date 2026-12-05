import {openDatabase} from '../db.mjs';
import {RULES_VERSION} from '../market.mjs';
import {categories} from '../service-catalog.mjs';
import {randomBytes,scryptSync,createHash} from 'node:crypto';
import {mkdir,stat} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {normalizePortfolio} from '../portfolio.mjs';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
if(process.env.NODE_ENV==='production')throw Error('Demo is local only');
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),seedOnly=process.argv.includes('--seed-only'),data=seedOnly&&process.env.NODE_ENV==='test'&&process.env.VIEWLY_DEMO_TEST_DIR?path.resolve(process.env.VIEWLY_DEMO_TEST_DIR):path.join(root,'data','demo');
delete process.env.DATABASE_URL;
await mkdir(data,{recursive:true,mode:0o700});
const db=await openDatabase(data);
const id=key=>{const x=createHash('sha256').update('viewly-demo-v1:'+key).digest('hex').slice(0,32);return x.slice(0,8)+'-'+x.slice(8,12)+'-4'+x.slice(13,16)+'-8'+x.slice(17,20)+'-'+x.slice(20);};
const password=known=>{const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(known?'ViewlyDemo2026!':randomBytes(32).toString('base64url'),salt,64).toString('hex');};
const now=Date.now(),accounts=[];
const sample=[
['design','presentation','Анна','Дизайнер презентаций','Figma, PowerPoint, айдентика','Редизайн презентации кофейни, 12 слайдов',6500,'Есть готовые тексты и логотип. Нужен аккуратный редизайн и PowerPoint.'],
['design','logo','Михаил','Бренд-дизайнер','Логотипы, айдентика, упаковка','Логотип для студии керамики',12000,'Нужен новый логотип, светлая спокойная палитра и два варианта.'],
['development','website','Алексей','Веб-разработчик','React, Node.js, HTML','Лендинг для студии йоги',35000,'Адаптивная страница с расписанием и формой заявки.'],
['development','bot','Кира','Разработчик ботов','Python, Telegram, API','Telegram-бот для записи клиентов',18000,'Запись на услуги и напоминания.'],
['photo','retouch','София','Фотограф и ретушёр','Lightroom, Photoshop','Ретушь 25 фотографий',7500,'Естественная цветокоррекция и базовая ретушь.'],
['video','editing','Даниил','Видеомонтажёр','Монтаж, цветокоррекция','Монтаж ролика о путешествии',8500,'Исходники 40 минут, результат 3 минуты.'],
['writing','translation','Мария','Переводчик и редактор','Русский, английский, редактура','Перевести описание приложения',5000,'Английский — русский, 5 страниц.'],
['marketing','smm','Ева','SMM-специалист','Контент, аналитика, VK','Контент-план для магазина',14000,'План постов и идей на месяц.'],
['three_d','modeling','Илья','3D-художник','Blender, моделирование','Три модели мебели',21000,'Подготовить модели для каталога в OBJ.'],
['audio','voiceover','Полина','Диктор','Озвучка, монтаж аудио','Озвучка короткой рекламы',4500,'Русский язык, спокойная подача, 30 секунд.'],
['education','tutoring','Артём','Преподаватель программирования','JavaScript, HTML, обучение','Консультация по JavaScript',2000,'Одна онлайн-встреча на 60 минут.'],
['business','spreadsheet','Виктория','Специалист по таблицам','Excel, отчёты, формулы','Таблица учёта заказов',6500,'Учёт продаж, расходов и итоговой суммы.'],
['architecture','interior','Никита','Дизайнер интерьеров','Планировки, визуализация','Концепция спальни 16 м²',15000,'Минимализм, подбор цветов и мебели.'],
['fashion','styling','Дарья','Персональный стилист','Гардероб, капсулы','Подбор весенней капсулы',6000,'10 сочетаемых вещей, бюджет отдельно.'],
['other','other','Ольга','Помощник по проектам','Организация, поиск информации','Систематизировать материалы проекта',4000,'Разложить документы по понятным категориям.']
];
async function account(key,name,specialty,headline,skills,available,email){
 const owner=id(key);if(await db.query('SELECT id FROM users WHERE id=?',owner))return owner;
 await db.transaction([
 ['INSERT INTO users(id,email,password,registered_at,verified_at) VALUES(?,?,?,?,?)',owner,email,password(key.endsWith('-login')),now,now],
 ['INSERT INTO market_profiles(owner,name,specialty,bio,rules_version,accepted,available) VALUES(?,?,?,?,?,?,?)',owner,name+' · DEMO',specialty,'Вымышленный тестовый профиль. '+headline+'. Навыки: '+skills,RULES_VERSION,now,Number(available)],
 ['INSERT INTO market_profile_details(owner,headline,skills,languages,experience,rate,currency,availability,avatar,cover) VALUES(?,?,?,?,?,?,?,?,?,?)',owner,headline+' · DEMO',JSON.stringify(skills.split(', ')),JSON.stringify(['ru']),3,250000,'RUB','available','','']
 ]);return owner;
}

async function demoPortfolio(worker,i,row){
 if(await db.query('SELECT owner FROM portfolios WHERE owner=?',worker))return;
 const [specialty,task,name,headline,skills,title,budget,description]=row,images=[];
 for(let variant=0;variant<2;variant++){
  const image=id('portfolio-art-'+i+'-'+variant),dest=path.join(data,image,'cover.jpg');
  if(!await db.query('SELECT id FROM portfolio_images WHERE id=?',image)){
   const python=process.env.PYTHON||path.join(root,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
   execFileSync(python,[path.join(root,'scripts','demo-art.py'),String(i),String(variant),dest]);
   const bytes=(await stat(dest)).size;
   await db.run('INSERT INTO portfolio_images(id,owner,bytes,created) VALUES(?,?,?,?)',image,worker,bytes,now+variant);
  }
  images.push(image);
 }
 const portfolio=normalizePortfolio({slug:'demo-specialist-'+i,name:name+' · DEMO',role:headline,bio:'Вымышленное демонстрационное портфолио. Все работы — условные иллюстрации для тестирования интерфейса.',theme:['editorial','studio','noir','gallery','type'][i%5],accent:['violet','rose','sage','blue'][i%4],acceptLeads:false,language:'ru',avatar:'',cases:[{key:'concept-one',title:title+' · Концепция',category:headline,description:'Демонстрационная концепция: '+description,image:images[0],gallery:[images[1]]},{key:'concept-two',title:'Второй вариант · DEMO',category:headline,description:'Альтернативное визуальное направление. Не является реальной клиентской работой.',image:images[1],gallery:[]}],services:[{title:headline,price:'от '+budget+' ₽',description:'Пример услуги для демонстрации каталога.'}],links:[]});
 const json=JSON.stringify(portfolio);
 await db.transaction([['INSERT INTO portfolios(owner,slug,draft,published,updated) VALUES(?,?,?,?,?)',worker,portfolio.slug,json,json,now],['UPDATE market_profile_details SET rate=?,experience=? WHERE owner=?',budget*100,1+i%9,worker]]);
}
async function exampleOrder(key,owner,worker,row,status){
 const order=id(key);if(await db.query('SELECT id FROM market_orders WHERE id=?',order))return;
 const [specialty,task,name,headline,skills,title,budget,description]=row;
 const date=new Date(now+(status==='completed'?-7:10)*86400000).toISOString().slice(0,10),created=now-(status==='completed'?12:1)*86400000;
 const stm=[['INSERT INTO market_orders(id,owner,worker,title,specialty,task,description,deadline,currency,budget,images,status,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',order,owner,status==='open'?null:worker,title+' · DEMO',specialty,task,'Вымышленный сценарий. '+description,date,'RUB',budget*100,'[]',status,created],['INSERT INTO market_offers(order_id,worker,message,created) VALUES(?,?,?,?)',order,worker,'Здравствуйте! Готов обсудить задачу. Это демонстрационный отклик.',created+1000],['INSERT INTO market_messages(id,order_id,worker,author,message,created) VALUES(?,?,?,?,?,?)',id(key+'-message'),order,worker,worker,'Добрый день! Можем уточнить детали проекта? (DEMO)',created+2000]];
 if(status==='completed'){
  stm.push(['INSERT INTO market_reviews(order_id,author,target,rating,message,created) VALUES(?,?,?,?,?,?)',order,owner,worker,4+Number(key.length%2===0),'DEMO: Задача выполнена, результат согласован. Пример вымышленного отзыва.',now-6*86400000]);
  stm.push(['INSERT INTO market_reviews(order_id,author,target,rating,message,created) VALUES(?,?,?,?,?,?)',order,worker,owner,5,'DEMO: Понятное задание и своевременная обратная связь.',now-6*86400000]);
 }
 await db.transaction(stm);
}

try{
 const demoCustomer=await account('customer-login','Тестовый заказчик','other','Заказчик','Тестирование',false,'customer@viewly.demo.invalid');
 const demoWorker=await account('worker-login','Тестовый исполнитель','design','Дизайнер','Figma, PowerPoint',true,'specialist@viewly.demo.invalid');
 for(const [i,row] of sample.entries()){
  const [specialty,task,name,headline,skills,title,budget,description]=row;
  if(!categories[specialty]?.includes(task))throw Error('Invalid demo category');
  const worker=await account('worker-'+i,name,specialty,headline,skills,true,'worker'+i+'@viewly.demo.invalid');
  await demoPortfolio(worker,i,row);
  const owner=await account('customer-'+i,'Демо-клиент '+(i+1),'other','Заказчик','Тестирование',false,'client'+i+'@viewly.demo.invalid');
  await exampleOrder('history-'+i,owner,worker,row,'completed');
  const order=id('order-'+i);if(await db.query('SELECT id FROM market_orders WHERE id=?',order))continue;
  const deadline=new Date(now+(i%10+5)*86400000).toISOString().slice(0,10);
  await db.run('INSERT INTO market_orders(id,owner,worker,title,specialty,task,description,deadline,currency,budget,images,status,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',order,owner,null,title+' · DEMO',specialty,task,'Демонстрационный заказ, не реальная заявка. '+description,deadline,'RUB',budget*100,'[]','open',now-i*60000);
 }
 await demoPortfolio(demoWorker,15,['design','presentation','Тестовый исполнитель',...sample[0].slice(3)]);
 await exampleOrder('customer-open',demoCustomer,id('worker-0'),sample[0],'open');
 await exampleOrder('customer-active',demoCustomer,id('worker-1'),sample[1],'active');
 await exampleOrder('worker-active',id('customer-2'),demoWorker,sample[2],'active');
 await exampleOrder('worker-complete',id('customer-3'),demoWorker,sample[3],'completed');

 // Fictional catalogue and proposals: seed only missing entries, never overwrite a user's saved catalogue.
 const demoPackages=[
  {id:id('demo-package-basic'),title:'Презентация / Start · DEMO',description:'Редизайн до 12 слайдов с сохранением структуры.',price:550000,currency:'RUB',days:4,revisions:1,includes:['12 слайдов','PDF','Исходный PowerPoint'],published:true},
  {id:id('demo-package-pro'),title:'Презентация / Pro · DEMO',description:'Индивидуальный визуальный стиль и подготовка материалов.',price:850000,currency:'RUB',days:7,revisions:3,includes:['12 слайдов','2 концепции','PDF и PowerPoint'],published:true},
  {id:id('demo-package-brand'),title:'Айдентика / Brand · DEMO',description:'Фирменная графика и рекомендации по использованию.',price:1500000,currency:'RUB',days:10,revisions:2,includes:['Логотип','Палитра','Исходники'],published:false}
 ];
 for(const [owner,items] of [[demoWorker,demoPackages],[id('worker-1'),[{...demoPackages[1],id:id('demo-package-other'),price:720000,days:5}]]]){
  await db.run('UPDATE users SET service_packages=? WHERE id=? AND service_packages IS NULL',JSON.stringify(items),owner);
 }
 const comparisonOrder=id('customer-open'),comparison=await db.query('SELECT status,owner FROM market_orders WHERE id=?',comparisonOrder);
 if(comparison?.status==='open'&&comparison.owner===demoCustomer){
  for(const [owner,item] of [[demoWorker,demoPackages[0]],[id('worker-1'),{...demoPackages[1],id:id('demo-package-other'),price:720000,days:5}]]){
   if(await db.query('SELECT worker FROM market_offers WHERE order_id=? AND worker=?',comparisonOrder,owner))continue;
   const {published,...copy}=item;
   await db.run('INSERT INTO market_offers(order_id,worker,message,created,price,deadline,package_snapshot) VALUES(?,?,?,?,?,?,?)',comparisonOrder,owner,'DEMO: Предлагаю этот пакет для вашей презентации.',now,item.price,new Date(now+item.days*86400000).toISOString().slice(0,10),JSON.stringify(copy));
  }
 }

 // Add a few fictional conversations without duplicating them or modifying user messages.
 async function demoReply(key,orderKey,worker,author,message){
  const messageId=id(key);if(await db.query('SELECT id FROM market_messages WHERE id=?',messageId))return;
  await db.run('INSERT INTO market_messages(id,order_id,worker,author,message,created) VALUES(?,?,?,?,?,?)',messageId,id(orderKey),worker,author,message,now);
 }
 await demoReply('demo-reply-customer','customer-active',id('worker-1'),demoCustomer,'Спасибо! Нравится минимализм. Пришлите, пожалуйста, пример направления. (DEMO)');
 await demoReply('demo-reply-worker','worker-active',demoWorker,id('customer-2'),'Здравствуйте! На сайте нужны расписание и форма записи. (DEMO)');
 const demoImage=id('demo-chat-reference'),demoThread=id('customer-active'),demoAuthor=id('worker-1');
 if(!await db.query('SELECT id FROM market_messages WHERE id=?',demoImage)){
  const dest=path.join(data,demoImage,'cover.jpg'),python=process.env.PYTHON||path.join(root,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  execFileSync(python,[path.join(root,'scripts','demo-art.py'),'1','0',dest]);
  const bytes=(await stat(dest)).size;
  await db.transaction([['INSERT INTO market_messages(id,order_id,worker,author,message,created) VALUES(?,?,?,?,?,?)',demoImage,demoThread,demoAuthor,demoAuthor,'📎 Фото',now+1],['INSERT INTO market_chat_images(message_id,owner,bytes) VALUES(?,?,?)',demoImage,demoAuthor,bytes]]);
 }

 // A shared example between both login accounts, with a genuine marked preview.
 await exampleOrder('paired-workspace',demoCustomer,demoWorker,sample[0],'active');
 const pairedOrder=id('paired-workspace'),pairedProject=id('paired-project'),pairedLead=id('paired-lead'),pairedFile=id('paired-file');
 // Shared fictional workflow: never overwrite an existing plan or seed a finished order.
 const paired=await db.query('SELECT status,deadline FROM market_orders WHERE id=?',pairedOrder);
 if(paired?.status==='active'&&!await db.query('SELECT order_id FROM market_order_plans WHERE order_id=?',pairedOrder)){
  const stages=[
   {id:id('plan-brief'),title:'Бриф и концепция · DEMO',description:'Согласовать направление и референсы.',deadline:paired.deadline,status:'approved',tasks:[{id:id('plan-brief-task'),label:'Собрать пожелания заказчика',done:true}],feedback:'DEMO: Направление согласовано.'},
   {id:id('plan-design'),title:'Визуальная часть · DEMO',description:'Подготовить первые слайды и варианты оформления.',deadline:paired.deadline,status:'review',tasks:[{id:id('plan-design-task'),label:'Подготовить визуальную концепцию',done:true}],feedback:''},
   {id:id('plan-final'),title:'Финальные материалы · DEMO',description:'Внести согласованные правки и подготовить файлы.',deadline:paired.deadline,status:'pending',tasks:[{id:id('plan-final-task'),label:'Экспорт финальных материалов',done:false}],feedback:''}
  ];
  const history=[{id:id('plan-demo-event-1'),event:'approve',title:stages[0].title,comment:stages[0].feedback,role:'customer',created:now-86400000},{id:id('plan-demo-event-2'),event:'submit',title:stages[1].title,comment:'DEMO: Готово к проверке.',role:'specialist',created:now}];
  await db.run('INSERT INTO market_order_plans(order_id,revision,stages,history) VALUES(?,?,?,?)',pairedOrder,1,JSON.stringify(stages),JSON.stringify(history));
 }
 if(!await db.query('SELECT order_id FROM market_workspaces WHERE order_id=?',pairedOrder)){
  const dir=path.join(data,pairedFile),python=process.env.PYTHON||path.join(root,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  execFileSync(python,[path.join(root,'scripts','demo-art.py'),'0','1',path.join(dir,'original')]);
  execFileSync(python,[path.join(root,'renderer.py'),dir,pairedProject.slice(0,8),JSON.stringify({quality:'standard',opacity:'strong',extension:'.jpg',label:'DEMO / CUSTOMER'})]);
  const bytes=(await stat(path.join(dir,'original'))).size,stored=bytes+(await stat(path.join(dir,'1.jpg'))).size;
  const title='Редизайн презентации · общий DEMO';
  await db.transaction([
   ['INSERT INTO projects(id,owner,title,client,created) VALUES(?,?,?,?,?)',pairedProject,demoWorker,title,'Тестовый заказчик · DEMO',now],
   ['INSERT INTO files(id,project,name,pages,bytes,stored_bytes,version_group,version_no) VALUES(?,?,?,?,?,?,?,?)',pairedFile,pairedProject,'presentation-demo.jpg',1,bytes,stored,pairedFile,1],
   ['INSERT INTO portfolio_leads(id,owner,name,contact,message,deal_title,stage,currency,amount_minor,paid_minor,deadline,notes,created,source,project_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',pairedLead,demoWorker,'Тестовый заказчик · DEMO','','Вымышленная демонстрация согласования',title,'active','RUB',650000,0,new Date(now+10*86400000).toISOString().slice(0,10),'',now,'market',pairedProject],
   ['INSERT INTO market_workspaces(order_id,project_id,lead_id,review_enabled) VALUES(?,?,?,1)',pairedOrder,pairedProject,pairedLead]
  ]);
 }

 // Local administration is opt-in. The password rotates on each explicit launch.
 const adminId=id('demo-admin'),adminEmail='admin@viewly.demo.invalid';
 if(process.argv.includes('--admin')){
  const secret=randomBytes(18).toString('base64url'),salt=randomBytes(16).toString('hex'),hash=salt+':'+scryptSync(secret,salt,64).toString('hex');
  if(await db.query('SELECT id FROM users WHERE id=?',adminId))await db.run('UPDATE users SET password=? WHERE id=?',hash,adminId);
  else await db.run('INSERT INTO users(id,email,password,registered_at,verified_at) VALUES(?,?,?,?,?)',adminId,adminEmail,hash,now,now);
  await db.transaction([['DELETE FROM sessions WHERE user_id=?',adminId],['DELETE FROM admins WHERE owner=?',adminId],['INSERT INTO admins(owner) VALUES(?)',adminId]]);
  console.log('DEMO ADMIN: '+adminEmail+' / '+secret);
 }else if(await db.query('SELECT id FROM users WHERE id=?',adminId)){
  await db.transaction([['DELETE FROM sessions WHERE user_id=?',adminId],['DELETE FROM admins WHERE owner=?',adminId]]);
 }
 // Fictional support ticket and report, intentionally tied to demo accounts only.
 const ticket=id('demo-support-ticket'),report=id('demo-report'),target=id('order-0');
 if(!await db.query('SELECT id FROM support_tickets WHERE id=?',ticket))await db.transaction([['INSERT INTO support_tickets(id,owner,subject,status,created,updated) VALUES(?,?,?,?,?,?)',ticket,demoCustomer,'DEMO: Как открыть согласование?','open',now,now],['INSERT INTO support_messages(id,ticket_id,actor,message,created) VALUES(?,?,?,?,?)',id('demo-support-message'),ticket,'user','DEMO: Где найти защищённые превью?',now]]);
 if(!await db.query('SELECT id FROM market_reports WHERE id=?',report))await db.run('INSERT INTO market_reports(id,reporter,kind,target,secondary_id,reason,detail,snapshot,status,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)',report,demoCustomer,'order',target,'','other','DEMO: Учебная жалоба, реального нарушения нет.',JSON.stringify({title:sample[0][5]+' · DEMO',description:'Демонстрационное объявление.'}),'open',now,now);

}finally{await db.close();}
console.log('DEMO: отдельная локальная база, 35 примеров заказов, 16 портфолио, общий проект двух тестовых аккаунтов.\nЗаказчик: customer@viewly.demo.invalid\nИсполнитель: specialist@viewly.demo.invalid\nПароль: ViewlyDemo2026!\nhttp://127.0.0.1:3000');
if(seedOnly)process.exit(0);
const child=spawn(process.execPath,['server.mjs'],{cwd:root,stdio:'inherit',env:{...process.env,DATABASE_URL:'',VIEWLY_DATA:data,HOST:'127.0.0.1',PORT:'3000',NODE_ENV:'development',VIEWLY_DEMO:'1',VIEWLY_MAIL_MODE:'',VIEWLY_ORIGIN:'http://127.0.0.1:3000'}});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>child.kill(signal));
child.on('exit',code=>{process.exitCode=code||0;});
