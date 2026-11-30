// Public portfolio content is deliberately independent of private projects.
const uuid=/^[a-f0-9-]{36}$/;
const slugPattern=/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
const themes=['editorial','studio','noir'];
const accents=['violet','rose','sage','blue'];
const safe=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function invalid(message){throw Object.assign(Error(message),{status:400});}
function field(v,max,required=false){
  if(typeof v!=='string'||v.length>max||required&&!v.trim()||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v))invalid('Проверьте текстовые поля портфолио');
  return v.trim();
}
function array(v,max){if(!Array.isArray(v)||v.length>max)invalid('Слишком много элементов портфолио');return v;}
export function normalizePortfolio(b){
  if(!b||typeof b!=='object'||Array.isArray(b))invalid('Некорректное портфолио');
  const slug=field(b.slug,48,true).toLowerCase();
  if(!slugPattern.test(slug))invalid('Адрес: 3–48 латинских букв, цифр и дефисов');
  if(!themes.includes(b.theme)||!accents.includes(b.accent))invalid('Выберите оформление');
  const obj={slug,name:field(b.name,100,true),role:field(b.role,160,true),bio:field(b.bio,1500),theme:b.theme,accent:b.accent,acceptLeads:b.acceptLeads===true,cases:[],services:[],links:[]};
  obj.cases=array(b.cases,12).map(c=>{
    if(!c||typeof c!=='object')invalid('Некорректный кейс');
    const image=field(c.image,36);
    if(image&&!uuid.test(image))invalid('Некорректная обложка');
    return {title:field(c.title,120,true),category:field(c.category,80),description:field(c.description,1800),image};
  });
  obj.services=array(b.services,8).map(c=>{
    if(!c||typeof c!=='object')invalid('Некорректная услуга');
    return {title:field(c.title,100,true),price:field(c.price,80),description:field(c.description,400)};
  });
  obj.links=array(b.links,5).map(c=>{
    if(!c||typeof c!=='object')invalid('Некорректная ссылка');
    const url=field(c.url,500,true);let parsed;
    try{parsed=new URL(url);}catch{invalid('Укажите полную ссылку HTTPS');}
    if(parsed.protocol!=='https:'||parsed.username||parsed.password)invalid('Разрешены только ссылки HTTPS');
    return {label:field(c.label,60,true),url:parsed.href};
  });
  return obj;
}
export function normalizeLead(b){
  if(b.consent!==true)invalid('Нужно согласие на передачу данных владельцу сайта');
  return {name:field(b.name,120,true),contact:field(b.contact,254,true),message:field(b.message,2000,true)};
}
export function publicPage(p){
  const title=safe(p.name+' — '+p.role),desc=safe(p.bio.slice(0,160)||p.role);
  const links=p.links.map(l=>'<a href="'+safe(l.url)+'" rel="noopener noreferrer nofollow">'+safe(l.label)+' ↗</a>').join('');
  const cases=p.cases.map((c,i)=>'<article class="case"><div class="case-cover">'+(c.image?'<img loading="lazy" src="/p/'+safe(p.slug)+'/image/'+safe(c.image)+'" alt="'+safe(c.title)+'">':'<span>'+String(i+1).padStart(2,'0')+'</span>')+'</div><small>'+safe(c.category)+'</small><h3>'+safe(c.title)+'</h3><p>'+safe(c.description)+'</p></article>').join('');
  const services=p.services.map(c=>'<article><div><h3>'+safe(c.title)+'</h3><p>'+safe(c.description)+'</p></div><strong>'+safe(c.price)+'</strong></article>').join('');
  const lead=p.acceptLeads?'<section id="contact"><div><span class="overline">КОНТАКТЫ</span><h2>Обсудим ваш проект?</h2><p>Оставьте заявку владельцу этого портфолио.</p></div><form id="leadForm"><label>Имя<input name="name" maxlength="120" required></label><label>Контакт для ответа<input name="contact" maxlength="254" required placeholder="Email или мессенджер"></label><label>Расскажите о проекте<textarea name="message" rows="4" maxlength="2000" required></textarea></label><label class="consent"><input name="consent" type="checkbox" required> Согласен(на) передать эти данные владельцу портфолио для ответа на заявку.</label><button type="submit">Отправить заявку</button><p id="leadResult" role="status"></p></form></section>':'';
  return '<!doctype html><html lang="ru" data-theme="'+safe(p.theme)+'" data-accent="'+safe(p.accent)+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title><meta name="description" content="'+desc+'"><meta name="robots" content="index,follow"><link rel="stylesheet" href="/portfolio.css"><script src="/portfolio.js" defer></script></head><body data-slug="'+safe(p.slug)+'"><header><a class="wordmark" href="#top">'+safe(p.name)+'</a><nav>'+(cases?'<a href="#work">Работы</a>':'')+(services?'<a href="#services">Услуги</a>':'')+(p.acceptLeads?'<a href="#contact">Связаться</a>':'')+'</nav></header><main id="top"><section class="intro"><span class="overline">ПОРТФОЛИО / SELECTED WORK</span><h1>'+safe(p.name)+'<span>.</span></h1><h2>'+safe(p.role)+'</h2><p>'+safe(p.bio)+'</p><div class="links">'+links+'</div>'+(p.acceptLeads?'<a class="cta" href="#contact">Обсудить проект ↗</a>':'')+'</section>'+(cases?'<section id="work"><span class="overline">SELECTED PROJECTS</span><h2>Избранные работы</h2><div class="cases">'+cases+'</div></section>':'')+(services?'<section id="services"><span class="overline">SERVICES</span><h2>Чем я могу помочь</h2><div class="services">'+services+'</div></section>':'')+lead+'</main><footer><span>'+safe(p.name)+'</span><a href="/">Создано на Viewly</a></footer></body></html>';
}
