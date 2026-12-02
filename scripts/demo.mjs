import {openDatabase} from '../db.mjs';
import {RULES_VERSION} from '../market.mjs';
import {categories} from '../service-catalog.mjs';
import {randomBytes,scryptSync,createHash} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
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
try{
 await account('customer-login','Тестовый заказчик','other','Заказчик','Тестирование',false,'customer@viewly.demo.invalid');
 await account('worker-login','Тестовый исполнитель','design','Дизайнер','Figma, PowerPoint',true,'specialist@viewly.demo.invalid');
 for(const [i,row] of sample.entries()){
  const [specialty,task,name,headline,skills,title,budget,description]=row;
  if(!categories[specialty]?.includes(task))throw Error('Invalid demo category');
  await account('worker-'+i,name,specialty,headline,skills,true,'worker'+i+'@viewly.demo.invalid');
  const owner=await account('customer-'+i,'Демо-клиент '+(i+1),'other','Заказчик','Тестирование',false,'client'+i+'@viewly.demo.invalid');
  const order=id('order-'+i);if(await db.query('SELECT id FROM market_orders WHERE id=?',order))continue;
  const deadline=new Date(now+(i%10+5)*86400000).toISOString().slice(0,10);
  await db.run('INSERT INTO market_orders(id,owner,worker,title,specialty,task,description,deadline,currency,budget,images,status,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',order,owner,null,title+' · DEMO',specialty,task,'Демонстрационный заказ, не реальная заявка. '+description,deadline,'RUB',budget*100,'[]','open',now-i*60000);
 }
}finally{await db.close();}
console.log('DEMO: отдельная локальная база, 15 примеров заказов.\nЗаказчик: customer@viewly.demo.invalid\nИсполнитель: specialist@viewly.demo.invalid\nПароль: ViewlyDemo2026!\nhttp://127.0.0.1:3000');
if(seedOnly)process.exit(0);
const child=spawn(process.execPath,['server.mjs'],{cwd:root,stdio:'inherit',env:{...process.env,DATABASE_URL:'',VIEWLY_DATA:data,HOST:'127.0.0.1',PORT:'3000',NODE_ENV:'development',VIEWLY_DEMO:'1',VIEWLY_MAIL_MODE:'',VIEWLY_ORIGIN:'http://127.0.0.1:3000'}});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>child.kill(signal));
child.on('exit',code=>{process.exitCode=code||0;});
