import {isLanguage,languages} from './languages.mjs';
import {translate} from './i18n.mjs';
// Public portfolio content is deliberately independent of private projects.
const uuid=/^[a-f0-9-]{36}$/;
const slugPattern=/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
const themes=['editorial','studio','noir','gallery','type','minimal','contrast','atelier'];
const fonts=['system','serif','mono'];
const sections=['work','services','reviews','contact'];
export function imageIds(p){return [...new Set([p.avatar,...p.cases.flatMap(c=>[c.image,...(c.gallery||[])])].filter(Boolean))];}
function imageId(v){const id=field(v??'',36);if(id&&!uuid.test(id))invalid('Некорректное изображение');return id;}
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
  obj.language=b.language??'ru';if(!isLanguage(obj.language))invalid('Некорректный язык сайта');
  obj.avatar=imageId(b.avatar);obj.font=b.font??'system';if(!fonts.includes(obj.font))invalid('Выберите шрифт');
  obj.seoTitle=field(b.seoTitle??'',120);obj.seoDescription=field(b.seoDescription??'',160);
  obj.sections=b.sections??sections;
  if(!Array.isArray(obj.sections)||obj.sections.length!==sections.length||new Set(obj.sections).size!==sections.length||obj.sections.some(x=>!sections.includes(x)))invalid('Некорректный порядок разделов');
  obj.reviews=array(b.reviews??[],8).map(r=>{if(!r||typeof r!=='object')invalid('Некорректный отзыв');return {name:field(r.name,100,true),quote:field(r.quote,800,true)};});
  obj.cases=array(b.cases,12).map((c,i)=>{
    if(!c||typeof c!=='object')invalid('Некорректный кейс');
    const image=field(c.image,36);
    if(image&&!uuid.test(image))invalid('Некорректная обложка');
    const key=field(c.key??('case-'+(i+1)),48,true).toLowerCase();
    if(!slugPattern.test(key))invalid('Адрес кейса: 3–48 латинских букв, цифр и дефисов');
    const gallery=[...new Set(array(c.gallery??[],6).map(imageId).filter(Boolean))];
    return {key,title:field(c.title,120,true),category:field(c.category,80),description:field(c.description,1800),image,gallery,seoTitle:field(c.seoTitle??'',120),seoDescription:field(c.seoDescription??'',160)};
  });
  if(new Set(obj.cases.map(c=>c.key)).size!==obj.cases.length)invalid('Адреса кейсов должны различаться');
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
export function publicPage(raw,{caseKey=null,preview=false}={}){
  // Normalize older stored snapshots using backwards-compatible defaults.
  const p=normalizePortfolio(raw),base=preview?'/api/portfolio/preview':'/p/'+safe(p.slug);
  const t=v=>translate(v,p.language);
  const image=(id,alt='',cls='')=>'<img class="'+cls+'" loading="lazy" src="'+(preview?'/api/portfolio/images/':base+'/image/')+safe(id)+'" alt="'+safe(alt)+'">';
  const links=p.links.map(l=>'<a href="'+safe(l.url)+'" rel="noopener noreferrer nofollow">'+safe(l.label)+' ↗</a>').join('');
  const selected=caseKey?p.cases.find(c=>c.key===caseKey):null;
  if(caseKey&&!selected)throw Object.assign(Error('Кейс не найден'),{status:404});
  const title=safe(selected?(selected.seoTitle||selected.title+' — '+p.name):(p.seoTitle||p.name+' — '+p.role));
  const desc=safe(selected?(selected.seoDescription||selected.description.slice(0,160)||selected.title):(p.seoDescription||p.bio.slice(0,160)||p.role));
  const categories=[...new Set(p.cases.map(c=>c.category).filter(Boolean))];
  const categoryFilters=categories.length>1?'<div class="case-filters" role="group" aria-label="'+safe(t("Категории работ"))+'"><button type="button" data-case-filter="" aria-pressed="true">'+safe(t("Все работы"))+'</button>'+categories.map(category=>'<button type="button" data-case-filter="'+safe(category)+'" aria-pressed="false">'+safe(category)+'</button>').join('')+'</div>':'';
  const cases=p.cases.map((c,i)=>'<article class="case" data-case-category="'+safe(c.category)+'"><a class="case-link" href="'+base+'/case/'+safe(c.key)+'"><div class="case-cover">'+(c.image?image(c.image,c.title):'<span>'+String(i+1).padStart(2,'0')+'</span>')+'</div><small>'+safe(c.category)+'</small><h3>'+safe(c.title)+'</h3><span class="case-arrow">'+t("Смотреть кейс ↗")+'</span></a><p>'+safe(c.description)+'</p></article>').join('');
  const services=p.services.map(c=>'<article><div><h3>'+safe(c.title)+'</h3><p>'+safe(c.description)+'</p></div><strong>'+safe(c.price)+'</strong></article>').join('');
  const reviews=p.reviews.map(r=>'<blockquote><p>'+safe(r.quote)+'</p><cite>'+safe(r.name)+'</cite></blockquote>').join('');
  const lead=p.acceptLeads?'<section id="contact"><div><span class="overline">'+t("КОНТАКТЫ")+'</span><h2>'+t("Обсудим ваш проект?")+'</h2><p>'+t("Оставьте заявку владельцу этого портфолио.")+'</p></div>'+(preview?'<p>'+t("Форма отправки отключена в предпросмотре.")+'</p>':'<form id="leadForm"><label>'+t("Имя")+'<input name="name" maxlength="120" required></label><label>'+t("Контакт для ответа")+'<input name="contact" maxlength="254" required placeholder="'+t("Email или мессенджер")+'"></label><label>'+t("Расскажите о проекте")+'<textarea name="message" rows="4" maxlength="2000" required></textarea></label><label class="consent"><input name="consent" type="checkbox" required> '+t("Согласен(на) передать эти данные владельцу портфолио для ответа на заявку.")+'</label><button type="submit">'+t("Отправить заявку")+'</button><p id="leadResult" role="status"></p></form>')+'</section>':'';
  const blocks={work:cases?'<section id="work"><span class="overline">SELECTED PROJECTS</span><h2>'+t("Избранные работы")+'</h2>'+categoryFilters+'<div class="cases">'+cases+'</div></section>':'',services:services?'<section id="services"><span class="overline">SERVICES</span><h2>'+t("Чем я могу помочь")+'</h2><div class="services">'+services+'</div></section>':'',reviews:reviews?'<section id="reviews"><span class="overline">FEEDBACK</span><h2>'+t("Отзывы")+'</h2><div class="reviews">'+reviews+'</div></section>':'',contact:lead};
  const nav=p.sections.filter(k=>blocks[k]).map(k=>'<a href="'+base+'#'+k+'">'+({work:t('Работы'),services:t('Услуги'),reviews:t('Отзывы'),contact:t('Связаться')}[k])+'</a>').join('');
  const selectedIndex=selected?p.cases.indexOf(selected):-1;
  const nextCase=selected&&p.cases.length>1?p.cases[(selectedIndex+1)%p.cases.length]:null;
  const galleryIds=selected?[...new Set([selected.image,...selected.gallery].filter(Boolean))]:[];
  const gallery=galleryIds.map((id,i)=>'<button type="button" class="gallery-image" data-gallery-index="'+i+'" aria-label="'+safe(t("Открыть изображение"))+' '+(i+1)+'">'+image(id,selected.title)+'</button>').join('');
  const lightbox=galleryIds.length?'<dialog id="portfolioLightbox" aria-label="'+safe(t("Просмотр изображения"))+'"><div class="lightbox-head"><span id="lightboxCount" role="status"></span><button type="button" id="lightboxClose" aria-label="'+safe(t("Закрыть"))+'">×</button></div><div class="lightbox-body"><button type="button" id="lightboxPrev" aria-label="'+safe(t("Предыдущее изображение"))+'">←</button><img id="lightboxImage" alt=""><button type="button" id="lightboxNext" aria-label="'+safe(t("Следующее изображение"))+'">→</button></div></dialog>':'';
  const main=selected?'<section class="case-detail"><a href="'+base+'#work">'+t("← Все работы")+'</a><p class="overline">'+safe(selected.category)+'</p><h1>'+safe(selected.title)+'</h1><p class="case-description">'+safe(selected.description)+'</p><div class="case-gallery">'+gallery+'</div>'+(p.acceptLeads?'<a class="cta" href="'+base+'#contact">'+t("Обсудить похожий проект ↗")+'</a>':'')+(nextCase?'<a class="next-case" href="'+base+'/case/'+safe(nextCase.key)+'"><span>'+safe(t("Следующая работа"))+'</span><strong>'+safe(nextCase.title)+' ↗</strong></a>':'')+'</section>':'<section class="intro'+(p.avatar?' has-avatar':'')+'"><div><span class="overline">'+t("ПОРТФОЛИО / SELECTED WORK")+'</span><h1>'+safe(p.name)+'<span>.</span></h1><h2>'+safe(p.role)+'</h2><p>'+safe(p.bio)+'</p><div class="links">'+links+'</div>'+(p.acceptLeads?'<a class="cta" href="#contact">'+t("Обсудить проект ↗")+'</a>':'')+'</div>'+(p.avatar?image(p.avatar,p.name,'portrait'):'')+'</section>'+p.sections.map(k=>blocks[k]).join('');
  return '<!doctype html><html lang="'+p.language+'"'+(languages[p.language].dir?' dir="rtl"':'')+' data-theme="'+safe(p.theme)+'" data-accent="'+safe(p.accent)+'" data-font="'+safe(p.font)+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title><meta name="description" content="'+desc+'"><meta name="robots" content="'+(preview?'noindex,nofollow':'index,follow')+'"><link rel="stylesheet" href="/portfolio.css"><script type="module" src="/portfolio.js"></script></head><body data-slug="'+safe(p.slug)+'">'+(preview?'<div class="preview-banner">'+t("Предпросмотр сохранённого черновика · не опубликовано автоматически")+'</div>':'')+'<header><a class="wordmark" href="'+base+'">'+safe(p.name)+'</a><nav>'+nav+'</nav></header><main id="top">'+main+'</main>'+lightbox+'<footer><span>'+safe(p.name)+'</span><a href="/">'+t("Создано на Talown")+'</a></footer></body></html>';
}
