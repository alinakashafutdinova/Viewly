import {installDatePickers} from '/date-picker.js';
import {translate,languages,normalizeLanguage} from '/i18n.mjs';
import {serviceLabels,briefQuestions} from '/service-catalog.mjs';
const language=normalizeLanguage(document.documentElement.lang),locale=languages[language].locale;
const t=value=>translate(value,language);
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const share=new URLSearchParams(location.hash.slice(1)).get('share');
const switcher=$('#languageSwitch');switcher.textContent=language.toUpperCase();switcher.onclick=()=>$('#languageDialog').showModal();
function chooseLanguage(next){
  if(next===language){$('#languageDialog').close();return;}
  if(!$('#portfolioEditor').hidden&&portfolioDirty&&!confirm(t('Несохранённые изменения будут потеряны.')))return;
  const url=new URL(location.href);url.searchParams.set('lang',next);
  if(recoveryToken)url.hash=recoveryKind+'='+recoveryToken;
  document.cookie='viewly_lang='+next+'; Path=/; Max-Age=31536000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');location.href=url.href;
}
for(const [code,info] of Object.entries(languages)){const b=button(info.name,()=>chooseLanguage(code));b.dataset.lang=code;b.lang=code;b.setAttribute('aria-pressed',String(code===language));$('#languageChoices').append(b);}
// Explicit URLs also establish the preference for subsequent navigation.
if(new URLSearchParams(location.search).has('lang'))document.cookie='viewly_lang='+language+'; Path=/; Max-Age=31536000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
let accessGrant='',orderReview='';
const expanded=new Set();
let capabilities={office:false};
let thumbUrls=[],thumbObserver,thumbController;
let projects=[],filter='all',authMode='login',editing=null,sharing=null,toastTimer,view=null,viewSequence=0,viewUrl=null;
const filters={all:t('Все проекты'),active:t('Активные ссылки'),released:t('Открытые исходники'),locked:t('Закрытые исходники')};
const active=p=>Number(p.expires)>Date.now();
function notice(t=''){const n=$('#notice');clearTimeout(toastTimer);n.textContent=t;n.hidden=!t;if(t)toastTimer=setTimeout(()=>{n.hidden=true;},6500);}
function button(label,fn,cls='ghost'){const b=el('button',label,cls);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){notice(e.message);}finally{b.disabled=false;}};return b;}
async function request(path,opts={}){
  const r=await fetch(path,{...opts,headers:{'X-Viewly-Language':language,...(share?{'X-Viewly-Share':share}:{}),...(orderReview&&path.startsWith('/api/shared')?{'X-Viewly-Order-Review':orderReview}:{}),...(accessGrant?{'X-Viewly-Access':accessGrant}:{}),...opts.headers}});
  if(!r.ok){let msg='Ошибка запроса: '+r.status;try{msg=(await r.json()).error||msg;}catch{}throw Object.assign(Error(msg),{status:r.status});}return r;
}
async function api(path,method='GET',data){return(await request(path,{method,...(data!==undefined?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})})).json();}
let adminAllowed=false,currentScreen='',accountEmail='',emailVerified=false,emailEnabled=false;
const accountLink=new URLSearchParams(location.hash.slice(1));let recoveryToken=accountLink.get('reset')||accountLink.get('verify'),recoveryKind=accountLink.has('reset')?'reset':'verify';
if(!share&&recoveryToken)history.replaceState(null,'',location.pathname+location.search);
function show(id){if(id!=='marketPanel'&&chatCurrent?.inline)closeInlineChat();const workspace=['dashboard','portfolioEditor','crm','adminPanel','marketPanel'].includes(id);$('#adminButton').hidden=!workspace||!adminAllowed;for(const x of ['supportButton','billingButton','crmButton','portfolioButton','activityButton','logout','accountButton'])$('#'+x).hidden=!workspace;for(const x of ['welcome','auth','dashboard','review','portfolioEditor','crm','adminPanel','marketPanel'])$('#'+x).hidden=x!==id;$('#headerAuth').hidden=id!=='welcome';$('#headerRegister').hidden=id!=='welcome';$('#landingNav').hidden=id!=='welcome';$('#workspaceNav').hidden=!workspace;document.body.dataset.workspace=workspace?'yes':'no';$('#mobileMenu').hidden=!workspace;if(!workspace||currentScreen!==id)closeMobileMenu();$('#footerSupport').hidden=!workspace;document.body.dataset.screen=id;for(const [key,screen] of [['marketButton','marketPanel'],['workspaceHome','dashboard'],['portfolioButton','portfolioEditor'],['crmButton','crm'],['adminButton','adminPanel']]){const n=$('#'+key);n.classList.toggle('nav-current',screen===id);if(screen===id)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');}if(currentScreen!==id){currentScreen=id;window.scrollTo(0,0);}$('#mobileMessages').classList.toggle('nav-current',id==='marketPanel'&&marketView==='chats');if(id!=='marketPanel')$('#mobileMessages').removeAttribute('aria-current');$('#headerLabel').textContent=id==='marketPanel'?t(marketView==='chats'?'Сообщения':'Биржа заказов'):id==='adminPanel'?'Управление платформой':id==='crm'?'Клиенты и сделки':id==='portfolioEditor'?'Конструктор портфолио':id==='dashboard'?t('Рабочее пространство'):id==='review'?t('Приватный просмотр'):t('Пространство для творчества');drawMode();}
function closeMobileMenu(){document.body.dataset.menu='closed';$('#mobileMenu').setAttribute('aria-expanded','false');}
$('#mobileMenu').onclick=()=>{const open=$('#mobileMenu').getAttribute('aria-expanded')!=='true';document.body.dataset.menu=open?'open':'closed';$('#mobileMenu').setAttribute('aria-expanded',String(open));};
$('#headerActions').addEventListener('click',e=>{if(e.target.closest('button'))closeMobileMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#mobileMenu').getAttribute('aria-expanded')==='true'){closeMobileMenu();$('#mobileMenu').focus();}});
document.addEventListener('pointerdown',e=>{if($('#mobileMenu').getAttribute('aria-expanded')==='true'&&!e.target.closest('.topbar'))closeMobileMenu();});
matchMedia('(max-width:1150px)').addEventListener('change',closeMobileMenu);
function theme(mode){document.documentElement.dataset.theme=mode;$('#theme').textContent=mode==='dark'?t('Светлая тема'):t('Тёмная тема');try{localStorage.setItem('viewly-theme',mode);}catch{}}
let saved;try{saved=localStorage.getItem('viewly-theme');}catch{}theme(saved==='dark'||saved!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
$('#theme').onclick=()=>theme(document.documentElement.dataset.theme==='dark'?'light':'dark');
function auth(mode){authMode=mode;show('auth');$('#authRoleChoice').hidden=mode!=='register'&&!entryMode;drawMode();$('#authBenefits').hidden=mode!=='register';$('#forgotPassword').hidden=mode!=='login'||!emailEnabled;$('#loginTab').setAttribute('aria-pressed',String(mode==='login'));$('#registerTab').setAttribute('aria-pressed',String(mode==='register'));$('#authTitle').textContent=mode==='login'?t('С возвращением!'):t('Создайте аккаунт');$('#authDescription').textContent=mode==='login'?t('Войдите в своё рабочее пространство.'):t('Начните с первого проекта — это бесплатно в демо-версии.');$('#authSubmit').textContent=mode==='login'?t('Войти'):t('Зарегистрироваться');$('#authForm').elements.password.autocomplete=mode==='login'?'current-password':'new-password';$('#authError').textContent='';}
$('#headerAuth').onclick=()=>auth('login');$('#headerRegister').onclick=()=>auth('register');for(const b of document.querySelectorAll('[data-register]'))b.onclick=()=>auth('register');$('#heroStart').onclick=()=>auth('register');$('#heroDemo').onclick=()=>$('#discover').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});$('#backHome').onclick=()=>{entryMode=null;entryView='';entryCategory='';show('welcome');};$('#loginTab').onclick=()=>auth('login');$('#registerTab').onclick=()=>auth('register');$('#showPassword').onchange=e=>$('#authForm').elements.password.type=e.target.checked?'text':'password';
for(const b of $$('[data-close]'))b.onclick=()=>$('#'+b.dataset.close).close();
function ask(title,message){const d=$('#confirmDialog');d.returnValue='no';$('#confirmTitle').textContent=title;$('#confirmText').textContent=message;return new Promise(resolve=>{d.addEventListener('close',()=>resolve(d.returnValue==='yes'),{once:true});d.showModal();});}
$('#cancelConfirm').onclick=()=>$('#confirmDialog').close('no');$('#acceptConfirm').onclick=()=>$('#confirmDialog').close('yes');$('#confirmDialog').addEventListener('cancel',e=>{e.preventDefault();$('#confirmDialog').close('no');});
function projectDialog(p=null){editing=p;const f=$('#projectForm');f.reset();f.elements.title.value=p?.title||'';f.elements.client.value=p?.client||'';$('#projectTitle').textContent=p?t('Редактировать проект'):t('Новый проект');$('#projectError').textContent='';$('#projectDialog').showModal();}
$('#newButton').onclick=()=>projectDialog();$('#onboardingStart').onclick=()=>projectDialog();
$('#projectForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api(editing?'/api/projects/'+editing.id:'/api/projects',editing?'PATCH':'POST',Object.fromEntries(new FormData(e.target)));$('#projectDialog').close();await dashboard();notice('Проект сохранён');}catch(e){$('#projectError').textContent=e.message;}finally{b.disabled=false;}};
function shareDialog(p){sharing=p;$('#shareForm').reset();$('#shareForm').hidden=false;$('#shareResult').hidden=true;$('#shareError').textContent='';$('#shareUrl').value='';$('#shareDialog').showModal();}
$('#shareForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const r=await api('/api/projects/'+sharing.id+'/share','POST',{hours:Number(e.target.elements.hours.value),password:e.target.elements.password.value});e.target.elements.password.value='';$('#shareUrl').value=location.origin+'/#share='+r.token;$('#shareForm').hidden=true;$('#shareResult').hidden=false;await dashboard();}catch(e){$('#shareError').textContent=e.message;}finally{b.disabled=false;}};
$('#copyLink').onclick=async()=>{try{await navigator.clipboard.writeText($('#shareUrl').value);$('#shareError').textContent='Ссылка скопирована';}catch{$('#shareUrl').focus();$('#shareUrl').select();$('#shareError').textContent='Скопируйте выделенную ссылку вручную.';}};
$('#shareDialog').addEventListener('close',()=>{$('#shareUrl').value='';$('#shareForm').reset();sharing=null;});
function clearThumbs(){thumbObserver?.disconnect();thumbController?.abort();for(const u of thumbUrls)URL.revokeObjectURL(u);thumbUrls=[];$('#viewerThumbs').replaceChildren();}
function buildThumbs(f,mode){
  clearThumbs();const rail=$('#viewerThumbs');rail.hidden=f.pages===1;if(f.pages===1)return;
  const controller=new AbortController();thumbController=controller;
  thumbObserver=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;const b=entry.target;thumbObserver.unobserve(b);const page=Number(b.dataset.page);(async()=>{try{const r=await request('/api/'+mode+'/files/'+f.id+'/preview/'+page,{signal:controller.signal});const data=await r.blob();if(controller.signal.aborted)return;const u=URL.createObjectURL(data);thumbUrls.push(u);const img=el('img');img.alt='';img.src=u;b.prepend(img);}catch{}})();}},{root:rail,rootMargin:'100px'});
  for(let n=1;n<=f.pages;n++){const b=button('Стр. '+n,()=>loadPage(n));b.dataset.page=String(n);b.setAttribute('aria-label','Страница '+n);rail.append(b);thumbObserver.observe(b);}
}
const activityLabels={shared_comment:'Новое замечание клиента',shared_approved:'Работа согласована',shared_changes:t('Запрошены правки'),owner_comment:'Комментарий исполнителя',owner_pending:'Запрошено согласование',resolved:'Замечание закрыто',reopened:'Замечание открыто снова',link_created:'Создана ссылка',link_revoked:'Ссылка отозвана',released:'Оригиналы открыты',locked:'Оригиналы закрыты',file_added:'Работа загружена',version_added:'Добавлена версия',file_deleted:'Файл удалён',viewed:'Проект открыт'};
let activityProject=null,activityOnlyUnread=false,activityData=null,activitySeq=0;
function drawActivity(){
  if(!activityData)return;const root=$('#activityItems');root.replaceChildren();
  const items=activityData.items.filter(x=>!activityOnlyUnread||x.unread);
  $('#activityRead').disabled=!items.some(x=>x.unread);
  $('#activityAll').setAttribute('aria-pressed',String(!activityOnlyUnread));$('#activityUnread').setAttribute('aria-pressed',String(activityOnlyUnread));
  if(!items.length)root.append(el('p','Нет событий для отображения.'));
  for(const item of items){const card=el('article',undefined,'activity-item');if(item.unread)card.classList.add('unread');card.append(el('strong',activityLabels[item.kind]||item.kind),el('p',item.title+(item.file_name?' · '+item.file_name:'')),el('small',new Date(item.created).toLocaleString(locale)));if(item.unread)card.append(button('Прочитано',()=>markActivity([item.id])));root.append(card);}
}
async function refreshActivity(){
  const seq=++activitySeq;
  const isOpen=$('#activityDialog').open,projectId=isOpen?activityProject:null;
  try{
    const global=await api('/api/activity');
    const data=projectId?await api('/api/activity?project='+encodeURIComponent(projectId)):global;
    if(seq!==activitySeq)return;
    $('#unreadCount').textContent=global.unread?'('+global.unread+')':'';
    if(isOpen&&$('#activityDialog').open){const changed=JSON.stringify(activityData)!==JSON.stringify(data);activityData=data;$('#activityError').textContent='';if(changed)drawActivity();}
  }catch(e){if(seq===activitySeq&&$('#activityDialog').open)$('#activityError').textContent=e.message;}
}
function openActivity(p=null){activityProject=p?.id||null;activityOnlyUnread=false;activityData=null;$('#activityTitle').textContent=p?'Активность проекта':'Уведомления и активность';$('#activityItems').replaceChildren(el('p','Загрузка…'));$('#activityError').textContent='';$('#activityRead').disabled=true;$('#activityDialog').showModal();refreshActivity();}
async function markActivity(ids){if(!ids.length)return;try{await api('/api/activity/read','POST',{ids});await refreshActivity();}catch(e){$('#activityError').textContent=e.message;}}
$('#activityButton').onclick=()=>openActivity();
$('#activityAll').onclick=()=>{activityOnlyUnread=false;drawActivity();};$('#activityUnread').onclick=()=>{activityOnlyUnread=true;drawActivity();};
$('#activityRead').onclick=()=>markActivity((activityData?.items||[]).filter(x=>x.unread).map(x=>x.id));
$('#activityDialog').addEventListener('close',()=>{activitySeq++;activityProject=null;refreshActivity();});
const reviewLabels={pending:t('На согласовании'),approved:t('Согласовано'),changes:t('Нужны правки')};
let feedbackSeq=0,feedbackDirty=false,feedbackData=null,feedbackBusy=false;
function feedbackPath(v){return '/api/'+v.mode+'/files/'+v.f.id+'/feedback';}
let pendingPin=null,pinMode=false;
const svgNS='http://www.w3.org/2000/svg';
function pinNumber(e){return feedbackData?.events.filter(x=>x.kind==='comment'&&x.page===e.page&&x.pin_x!==null&&x.pin_x!==undefined).findIndex(x=>x.id===e.id)+1;}
function drawPins(){const layer=$('#pinLayer');layer.replaceChildren();if(!view||$('#feedbackPanel').hidden)return;const pins=(feedbackData?.events||[]).filter(x=>x.kind==='comment'&&x.page===view.page&&x.pin_x!==null&&x.pin_x!==undefined);for(const e of pins){const g=document.createElementNS(svgNS,'g');const circle=document.createElementNS(svgNS,'circle');circle.setAttribute('cx',String(e.pin_x));circle.setAttribute('cy',String(e.pin_y));circle.setAttribute('r','190');circle.setAttribute('class',e.resolved?'pin-resolved':'pin-open');const t=document.createElementNS(svgNS,'text');t.setAttribute('x',String(e.pin_x));t.setAttribute('y',String(e.pin_y));t.setAttribute('class','pin-text');t.textContent=String(pinNumber(e));g.append(circle,t);layer.append(g);}if(pendingPin){const c=document.createElementNS(svgNS,'circle');c.setAttribute('cx',String(pendingPin.x));c.setAttribute('cy',String(pendingPin.y));c.setAttribute('r','220');c.setAttribute('class','pin-draft');layer.append(c);}}
function setPinMode(on){pinMode=on;$('#choosePin').setAttribute('aria-pressed',String(on));$('#imageStage').classList.toggle('pin-mode',on);$('#pinHint').textContent=on?t('Нажмите на нужное место на изображении.'):pendingPin?t('Точка добавлена к комментарию.'):'';$('#clearPin').hidden=!pendingPin;drawPins();}
function resetPin(){pendingPin=null;setPinMode(false);}
$('#choosePin').onclick=()=>{if(!view||$('#viewerImage').hidden)return;setPinMode(!pinMode);};$('#clearPin').onclick=resetPin;
$('#viewerImage').onclick=e=>{if(!view||!pinMode)return;const r=e.currentTarget.getBoundingClientRect();if(!r.width||!r.height)return;pendingPin={x:Math.max(0,Math.min(10000,Math.round((e.clientX-r.left)/r.width*10000))),y:Math.max(0,Math.min(10000,Math.round((e.clientY-r.top)/r.height*10000)))};setPinMode(false);$('#feedbackForm textarea').focus();};
function drawFeedback(){
  if(!view||!feedbackData)return;
  $('#feedbackStatus').textContent=reviewLabels[feedbackData.status]||reviewLabels.pending;$('#viewerReviewBadge').textContent=$('#feedbackStatus').textContent;
  $('#feedbackPage').textContent=language!=='ru'?'Comments on page '+view.page+' and decision history':'Комментарии к странице '+view.page+' и история решений';
  const list=$('#feedbackEvents');list.replaceChildren();
  const events=feedbackData.events.filter(e=>e.kind!=='comment'||e.page===view.page);
  if(!events.length)list.append(el('p',t('Пока нет комментариев.')));
  for(const e of events){
    const c=el('article',undefined,'feedback-event');
    c.append(el('strong',e.actor==='owner'?t('Исполнитель'):t('Заказчик по ссылке')),el('small',new Date(Number(e.created)).toLocaleString(locale)));
    if(e.kind==='comment'){if(e.pin_x!==null&&e.pin_x!==undefined)c.append(el('span',(language!=='ru'?'Pin #':'Метка №')+pinNumber(e),'status'));c.append(el('p',e.message),el('small',e.resolved?t('Замечание закрыто'):t('Открыто')));if(view.mode==='owner')c.append(button(e.resolved?t('Открыть снова'):t('Закрыть замечание'),()=>mutateFeedback({resolved:!e.resolved},e.id)));}
    else{c.append(el('p',reviewLabels[e.kind]||e.kind));if(e.message)c.append(el('p',e.message));}
    list.append(c);
  }
  drawPins();const actions=$('#feedbackActions');actions.replaceChildren();
  const archived=view.mode==='shared'&&view.f.is_latest===false;
  $('#feedbackForm').hidden=archived;if(archived){actions.append(el('p',t('Архивная версия: обсуждение доступно только для чтения.')));return;}
  if(view.mode==='owner')actions.append(button(t('Запросить согласование'),()=>mutateFeedback({kind:'pending'})));
  else{
    actions.append(button(t('Согласовать работу'),()=>mutateFeedback({kind:'approved'})));
    actions.append(button(t('Запросить правки'),async()=>{const m=$('#feedbackForm').elements.message.value.trim();if(!m){$('#feedbackError').textContent=t('Опишите нужные правки в поле комментария.');$('#feedbackForm').elements.message.focus();return;}await mutateFeedback({kind:'changes',message:m});}));
  }
}
async function refreshFeedback(){
  const v=view;if(!v)return;const seq=++feedbackSeq;$('#feedbackError').textContent='';try{const result=await api(feedbackPath(v));if(view!==v||seq!==feedbackSeq)return;const changed=JSON.stringify(feedbackData)!==JSON.stringify(result);if(feedbackData&&changed)feedbackDirty=true;feedbackData=result;if(changed)drawFeedback();}catch(e){if(view===v&&seq===feedbackSeq)$('#feedbackError').textContent=e.message;}
}
async function mutateFeedback(data,eventId){
  const v=view;if(!v||feedbackBusy)return;feedbackBusy=true;$('#feedbackError').textContent='';const submit=$('#feedbackForm button[type=submit]');submit.disabled=true;
  try{const result=await api(feedbackPath(v)+(eventId?'/'+eventId:''),eventId?'PATCH':'POST',data);if(view!==v)return;feedbackSeq++;feedbackData=result;feedbackDirty=true;$('#feedbackForm').reset();resetPin();drawFeedback();}
  catch(e){if(view===v)$('#feedbackError').textContent=e.message;}
  finally{feedbackBusy=false;submit.disabled=false;}
}
$('#feedbackForm').onsubmit=e=>{e.preventDefault();if(view)mutateFeedback({kind:'comment',page:view.page,message:e.target.elements.message.value,...(pendingPin?{pin:pendingPin}:{})});};
$('#toggleFeedback').onclick=()=>{const panel=$('#feedbackPanel');panel.hidden=!panel.hidden;$('#toggleFeedback').setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden){refreshFeedback();drawPins();}else{resetPin();drawPins();}};
function clearImage(){if(viewUrl)URL.revokeObjectURL(viewUrl);viewUrl=null;$('#viewerImage').removeAttribute('src');$('#viewerImage').hidden=true;$('#imageStage').hidden=true;}
function zoom(n){if(!view)return;view.zoom=Math.max(50,Math.min(200,n));$('#imageStage').dataset.zoom=String(view.zoom);$('#zoomReset').textContent=view.zoom+'%';$('#zoomIn').disabled=view.zoom===200;$('#zoomOut').disabled=view.zoom===50;}
async function loadPage(n){if(!view||n<1||n>view.f.pages)return;const seq=++viewSequence;view.page=n;resetPin();if(!$('#feedbackPanel').hidden)drawFeedback();for(const b of $('#viewerThumbs').children)b.setAttribute('aria-current',Number(b.dataset.page)===n?'page':'false');clearImage();$('#viewerRetry').hidden=true;$('#viewerState').textContent=t('Загрузка страницы…');$('#pageCount').textContent=n+' / '+view.f.pages;$('#prevPage').disabled=n===1;$('#nextPage').disabled=n===view.f.pages;try{const r=await request('/api/'+view.mode+'/files/'+view.f.id+'/preview/'+n);const blob=await r.blob();if(seq!==viewSequence||!view)return;viewUrl=URL.createObjectURL(blob);$('#viewerImage').src=viewUrl;$('#viewerImage').hidden=false;$('#imageStage').hidden=false;drawPins();$('#viewerState').textContent='';}catch(e){if(seq===viewSequence){$('#viewerState').textContent=e.message;$('#viewerRetry').hidden=false;}}}
function openViewer(f,mode,discussion=false){view={f,mode,page:1,zoom:100};$('#viewerReviewBadge').textContent=reviewLabels[f.review_status]||reviewLabels.pending;$('#viewerTogglePages').hidden=f.pages<=1;$('#viewerTogglePages').setAttribute('aria-pressed','true');resetPin();feedbackData=null;feedbackDirty=false;$('#feedbackPanel').hidden=true;$('#toggleFeedback').setAttribute('aria-expanded','false');$('#feedbackEvents').replaceChildren();$('#feedbackActions').replaceChildren();$('#feedbackStatus').textContent='';$('#feedbackError').textContent='';$('#feedbackForm').reset();$('#feedbackForm').hidden=false;$('#viewerName').textContent=f.name+' · V'+(f.version_no||1);$('#viewer').showModal();buildThumbs(f,mode);zoom(100);loadPage(1);if(discussion)$('#toggleFeedback').click();}
$('#viewer').addEventListener('close',()=>{const mode=view?.mode,dirty=feedbackDirty;feedbackSeq++;viewSequence++;view=null;feedbackData=null;resetPin();clearImage();if(dirty){(mode==='owner'?dashboard():refreshReview()).catch(e=>notice(e.message));}clearThumbs();$('#viewer').classList.remove('full-view');$('#fullScreen').setAttribute('aria-pressed','false');});$('#fullScreen').onclick=()=>{const on=$('#viewer').classList.toggle('full-view');$('#fullScreen').setAttribute('aria-pressed',String(on));};$('#viewerRetry').onclick=()=>{if(view)loadPage(view.page);};$('#viewerTogglePages').onclick=()=>{if(!view||view.f.pages<=1)return;const rail=$('#viewerThumbs');rail.hidden=!rail.hidden;$('#viewerTogglePages').setAttribute('aria-pressed',String(!rail.hidden));};$('#prevPage').onclick=()=>loadPage(view?.page-1);$('#nextPage').onclick=()=>loadPage(view?.page+1);$('#zoomOut').onclick=()=>zoom(view?.zoom-25);$('#zoomIn').onclick=()=>zoom(view?.zoom+25);$('#zoomReset').onclick=()=>zoom(100);$('#viewer').addEventListener('keydown',e=>{if(e.target.matches('input,textarea,select'))return;if(e.key==='ArrowLeft'){e.preventDefault();loadPage(view?.page-1);}if(e.key==='ArrowRight'){e.preventDefault();loadPage(view?.page+1);}});
async function download(f,mode){const r=await request('/api/'+mode+'/files/'+f.id+'/original');const u=URL.createObjectURL(await r.blob());const a=el('a');a.href=u;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
function fileCard(f,mode,released){const n=el('div',undefined,'file'),actions=el('div',undefined,'actions');n.append(el('strong',f.name),el('span','V'+(f.version_no||1)+(f.is_latest===false?(language!=='ru'?' · Archive':' · Архив'):(language!=='ru'?' · Current':' · Актуальная')),'status version-status'),el('p',f.pages+(language!=='ru'?' pages · ':' стр. · ')+Math.ceil(f.bytes/1024)+(language!=='ru'?' KB':' КБ')),el('span',reviewLabels[f.review_status]||reviewLabels.pending,'status review-status'),el('p',(language!=='ru'?'Open comments: ':'Открытых замечаний: ')+(f.open_comments||0)),actions);actions.append(button(t('Просмотр'),()=>openViewer(f,mode),'project-primary'));if(mode==='shared')actions.append(button(t('Согласование'),()=>openViewer(f,mode,true)));if(mode==='owner'||released&&f.is_latest!==false)actions.append(button(t('Скачать'),()=>download(f,mode)));if(mode==='owner')actions.append(button('Удалить',async()=>{if(await ask('Удалить файл?','Файл будет удалён из проекта без возможности восстановления.')){await api('/api/owner/files/'+f.id,'DELETE');await dashboard();notice('Файл удалён');}},'ghost danger'));return n;}
let comparison=null,compareRequest=null,compareUrls=[];
function clearCompare(){
  compareRequest?.abort();compareRequest=null;
  for(const u of compareUrls)URL.revokeObjectURL(u);compareUrls=[];
  for(const side of ['Left','Right']){const img=$('#compareImage'+side);img.hidden=true;img.removeAttribute('src');}
}
function openComparison(versions,mode){
  comparison={versions,mode,page:1};
  for(const [side,index] of [['Left',1],['Right',0]]){
    const select=$('#compare'+side);select.replaceChildren();
    versions.forEach((f,i)=>{const o=el('option','V'+f.version_no+' · '+f.name);o.value=f.id;o.selected=i===index;select.append(o);});
  }
  $('#compareDialog').showModal();loadComparison();
}
async function loadComparison(){
  if(!comparison)return;clearCompare();
  const state=comparison,controller=new AbortController();compareRequest=controller;
  const left=state.versions.find(f=>f.id===$('#compareLeft').value),right=state.versions.find(f=>f.id===$('#compareRight').value);
  if(!left||!right)return;
  const max=Math.max(left.pages,right.pages);state.page=Math.max(1,Math.min(state.page,max));
  $('#comparePage').textContent=state.page+' / '+max;$('#comparePrev').disabled=state.page===1;$('#compareNext').disabled=state.page===max;
  await Promise.all([[left,'Left'],[right,'Right']].map(async([f,side])=>{
    const msg=$('#compareState'+side),img=$('#compareImage'+side);
    if(state.page>f.pages){msg.textContent=t('В этой версии нет такой страницы.');return;}
    msg.textContent=t('Загрузка…');
    try{const r=await request('/api/'+state.mode+'/files/'+f.id+'/preview/'+state.page,{signal:controller.signal});const data=await r.blob();if(controller.signal.aborted)return;const u=URL.createObjectURL(data);compareUrls.push(u);img.src=u;img.hidden=false;msg.textContent='';}
    catch(e){if(!controller.signal.aborted)msg.textContent=e.message;}
  }));
}
$('#compareDialog').addEventListener('close',()=>{clearCompare();comparison=null;});
$('#compareLeft').onchange=$('#compareRight').onchange=()=>{if(comparison){comparison.page=1;loadComparison();}};
$('#comparePrev').onclick=()=>{if(comparison){comparison.page--;loadComparison();}};
$('#compareNext').onclick=()=>{if(comparison){comparison.page++;loadComparison();}};
function appendVersions(target,files,mode,released){
  const groups=new Map();
  for(const f of files){const group=f.version_group||f.id;if(!groups.has(group))groups.set(group,[]);groups.get(group).push(f);}
  for(const versions of groups.values()){
    const current=versions.find(f=>f.is_latest!==false)||versions[0];
    const section=el('div',undefined,'version-group');section.append(fileCard(current,mode,released));
    const old=versions.filter(f=>f.id!==current.id);
    if(old.length){section.append(button(t('Сравнить версии'),()=>openComparison([current,...old],mode)));const history=el('details',undefined,'version-history');history.append(el('summary',(language!=='ru'?'Previous versions (':'Предыдущие версии (')+old.length+')'));for(const f of old)history.append(fileCard(f,mode,released));section.append(history);}
    target.append(section);
  }
}
function uploader(p){const form=el('form',undefined,'dropzone'),label=el('label','Перетащите файл или выберите его'),input=el('input');input.type='file';input.accept='.pdf,.png,.jpg,.jpeg,.webp'+(capabilities.office?',.docx,.pptx':'');input.required=true;label.append(input);const submit=el('button','Загрузить'),progress=el('progress'),status=el('small',(capabilities.office?'PDF, PNG, JPEG, WebP, DOCX, PPTX':'PDF, PNG, JPEG, WebP · Office требует Docker')+' · до 20 МБ');progress.hidden=true;progress.setAttribute('aria-label','Загрузка файла');const settings=el('details',undefined,'upload-settings'),heading=el('summary','Настройки защиты и качества'),waterLabel=el('label','Текст водяного знака (до 60 символов)'),water=el('input');water.maxLength=60;water.value=p.client.slice(0,60);waterLabel.append(water);const select=(title,choices)=>{const label=el('label',title),s=el('select');for(const [v,t] of choices){const o=el('option',t);o.value=v;o.selected=v==='standard';s.append(o);}label.append(s);settings.append(label);return s;};settings.append(heading,waterLabel);const quality=select('Качество превью',[['compact','Компактное · до 1000 px'],['standard','Стандартное · до 1400 px'],['detail','Детальное · до 1800 px']]);const opacity=select('Интенсивность водяных знаков',[['soft','Мягкая'],['standard','Стандартная'],['strong','Выраженная']]);settings.append(el('small','Talown и идентификатор проекта остаются на превью. Настройки действуют на новую загрузку.'));const versionLabel=el('label','Тип загрузки'),versionSelect=el('select');versionSelect.className='version-select';const fresh=el('option','Новая работа (V1)');fresh.value='';versionSelect.append(fresh);for(const f of p.files.filter(f=>f.is_latest!==false)){const option=el('option','Новая версия: '+f.name+' (V'+(f.version_no+1)+')');option.value=f.id;versionSelect.append(option);}versionLabel.append(versionSelect);form.append(label,versionLabel,settings,status,progress,submit);let dropped=null;input.onchange=()=>{dropped=null;input.required=true;status.textContent=input.files[0]?.name||'Выберите файл';};form.ondragover=e=>{e.preventDefault();form.classList.add('drag');};form.ondragleave=()=>form.classList.remove('drag');form.ondrop=e=>{e.preventDefault();form.classList.remove('drag');if(submit.disabled)return;dropped=e.dataTransfer.files[0];if(dropped){input.required=false;status.textContent=dropped.name;}};form.onsubmit=async e=>{e.preventDefault();const f=dropped||input.files[0];if(!f)return;if(f.size>20*1024*1024){status.textContent='Файл больше 20 МБ';return;}submit.disabled=true;input.disabled=true;progress.hidden=false;progress.max=100;progress.value=0;try{await new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('POST','/api/projects/'+p.id+'/files');x.timeout=90000;x.setRequestHeader('X-File-Name',encodeURIComponent(f.name));x.setRequestHeader('Content-Type','application/octet-stream');x.setRequestHeader('X-Viewly-Watermark',encodeURIComponent(water.value));x.setRequestHeader('X-Viewly-Quality',quality.value);if(versionSelect.value)x.setRequestHeader('X-Viewly-Version-Of',versionSelect.value);x.setRequestHeader('X-Viewly-Opacity',opacity.value);x.upload.onprogress=e=>{if(e.lengthComputable){progress.value=Math.round(e.loaded/e.total*100);status.textContent=progress.value===100?'Обработка на сервере…':'Загрузка '+progress.value+'%';}};x.onload=()=>{if(x.status>=200&&x.status<300)resolve();else{let msg='Ошибка загрузки';try{msg=JSON.parse(x.responseText).error||msg;}catch{}reject(Error(msg));}};x.onerror=x.ontimeout=()=>reject(Error('Не удалось загрузить файл'));x.send(f);});await dashboard();notice('Работа загружена');}catch(e){status.textContent=e.message;}finally{submit.disabled=false;input.disabled=false;progress.hidden=true;}};return form;}
function card(p){const c=el('article',undefined,'project');c.dataset.projectId=p.id;const cover=el('div',undefined,'project-cover');cover.dataset.tone=String(parseInt(p.id[0],16)%4);cover.append(el('strong',p.title.slice(0,2).toUpperCase()),el('small','TALOWN / PROJECT'));const actions=el('div',undefined,'actions');const latest=p.files.filter(f=>f.is_latest!==false),approved=latest.filter(f=>f.review_status==='approved').length,comments=latest.reduce((n,f)=>n+Number(f.open_comments||0),0),head=el('div',undefined,'project-card-head'),meta=el('div',undefined,'project-card-meta'),progress=el('progress');progress.max=Math.max(1,latest.length);progress.value=approved;progress.setAttribute('aria-label','Согласовано актуальных работ');head.append(el('h3',p.title),el('p',p.client+' · '+p.files.length+(language!=='ru'?' files':' файл(ов)')));const state=el('span',p.released?t('Исходники открыты'):'Только превью','status');state.dataset.release=p.released?'yes':'no';cover.append(state);const review=el('div',undefined,'project-review-summary');review.append(el('small',(language!=='ru'?'Approved: ':'Согласовано: ')+approved+' / '+latest.length),progress,el('small',comments+(language!=='ru'?' open comments':' открытых замечаний')));meta.append(el('p',active(p)?(language!=='ru'?'Link until ':'Ссылка до ')+new Date(Number(p.expires)).toLocaleString(locale)+(p.passwordProtected?(language!=='ru'?' · Password protected':' · С паролем'):''):t('Нет активной ссылки')),el('p',(language!=='ru'?'Views: ':'Открытий: ')+(p.viewCount||0)+(p.lastView?(language!=='ru'?' · Last: ':' · Последнее: ')+new Date(p.lastView).toLocaleString(locale):'')));c.append(cover,head,review,meta,actions);const base='/api/projects/'+p.id;if(p.marketOrder){head.append(el('span',t('Заказ Talown'),'status'));actions.append(button(t('К заказу'),async()=>{await homeAction('mine');await marketDetail(p.marketOrder);}),button(t(p.marketReview?'Закрыть доступ заказчику':'Открыть доступ заказчику'),async()=>{if(!p.marketReview&&!await ask(t('Открыть доступ заказчику?'),t('Заказчик увидит защищённые превью всех файлов этого проекта. Исходники доступны только при отдельном разрешении.')))return;await api('/api/market/orders/'+p.marketOrder+'/workspace','POST',{action:'review',enabled:!p.marketReview});await dashboard();}));}actions.append(button(t('Поделиться'),()=>shareDialog(p),'project-primary'),button(t('Редактировать'),()=>projectDialog(p)),button(t('Активность'),()=>openActivity(p)));const details=el('details'),summary=el('summary',t('Файлы и настройки')),manage=el('div',undefined,'actions'),files=el('div',undefined,'files');manage.append(button(t('Отозвать ссылку'),async()=>{if(await ask('Отозвать ссылку?','Клиент больше не сможет делать новые запросы по этой ссылке.')){await api(base+'/revoke','POST');await dashboard();notice('Ссылка отозвана');}}),button(p.released?t('Закрыть исходники'):t('Открыть исходники'),async()=>{if(!p.released&&!await ask('Открыть оригиналы?','Любой обладатель действующей ссылки сможет скачать оригиналы. Это не подтверждение оплаты.'))return;await api(base+'/release','POST',{released:!p.released});await dashboard();}),button(t('Удалить проект'),async()=>{if(await ask('Удалить проект?','Все файлы и ссылка будут удалены без возможности восстановления.')){await api(base,'DELETE');await dashboard();notice('Проект удалён');}},'ghost danger'));appendVersions(files,p.files,'owner',true);if(!p.files.length)files.append(el('p',t('В проекте ещё нет файлов.')));details.open=expanded.has(p.id);details.addEventListener('toggle',()=>{if(details.open)expanded.add(p.id);else expanded.delete(p.id);});details.append(summary,manage,uploader(p),files);c.append(details);return c;}
function render(){const q=$('#search').value.trim().toLocaleLowerCase('ru'),sort=$('#sort').value;let list=projects.filter(p=>(filter==='all'||filter==='active'&&active(p)||filter==='released'&&p.released||filter==='locked'&&!p.released)&&(!q||(p.title+' '+p.client).toLocaleLowerCase('ru').includes(q)));list.sort((a,b)=>sort==='name'?a.title.localeCompare(b.title,'ru'):sort==='old'?Number(a.created)-Number(b.created):Number(b.created)-Number(a.created));const grid=$('#projects');grid.replaceChildren();$('#listTitle').textContent=filters[filter];if(!list.length){const empty=el('div',undefined,'empty');empty.append(el('h3',projects.length?t('Ничего не найдено'):t('Ваш первый проект')),el('p',projects.length?t('Измените поиск или фильтр.'):t('Добавьте работу и создайте приватную ссылку для заказчика.')));empty.append(button(projects.length?t('Сбросить фильтры'):t('Создать проект'),()=>{if(projects.length){$('#search').value='';setFilter('all');}else projectDialog();}));grid.append(empty);}else for(const p of list)grid.append(card(p));}
function setFilter(f){filter=f;for(const b of $$('[data-filter]')){const on=b.dataset.filter===f;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));}render();}
for(const b of $$('[data-filter]'))b.onclick=()=>setFilter(b.dataset.filter);$('#search').oninput=render;$('#sort').onchange=render;
async function dashboard(){const [u,p]=await Promise.all([api('/api/me'),api('/api/projects')]);projects=p;accountEmail=u.email;restoreMode(u);emailVerified=!!u.verified_at;updateEmailState();adminAllowed=!!u.isAdmin;$('#projectOnboarding').hidden=!!p.length;show('dashboard');$('#account').textContent=u.email;$('#avatar').textContent=u.email[0].toUpperCase();$('#storageText').textContent=formatStorage(u.usedBytes)+' / '+formatStorage(u.quotaBytes);$('#currentPlanLabel').textContent=(language!=='ru'?'Plan ':'Тариф ')+u.plan.name;$('#projectQuota').textContent=p.length+' / '+u.plan.projects+(language!=='ru'?' projects':' проектов');$('#storageBar').max=u.quotaBytes;$('#storageBar').value=u.usedBytes;$('#statProjects').textContent=p.length;$('#statLinks').textContent=p.filter(active).length;$('#statFiles').textContent=p.reduce((s,x)=>s+x.files.length,0);render();refreshActivity();refreshRoleHome();refreshChatInbox();connectRealtime(u.id);}
$('#authForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('#authError').textContent='';try{await api('/api/'+authMode,'POST',{...Object.fromEntries(new FormData(e.target)),...(authMode==='register'?{role:entryMode||'customer'}:{})});e.target.reset();e.target.elements.password.type='password';await dashboard();await enterWorkflow();}catch(e){$('#authError').textContent=e.message;}finally{b.disabled=false;}};
$('#logout').onclick=async()=>{try{await roleSave;await api('/api/logout','POST');disconnectRealtime();projects=[];$('#projects').replaceChildren();location.href='/';}catch(e){notice(e.message);}};
async function refreshReview(){
  try{const p=await api('/api/shared');$('#unlockForm').hidden=true;$('#unlockError').textContent='';$('#reviewTitle').textContent=p.title;$('#reviewInfo').textContent=p.client+' · '+(p.released?t('Оригиналы доступны'):t('Защищённые превью'));$('#reviewExpiry').textContent=orderReview?t('Доступ через ваш заказ'):(language!=='ru'?'Access until ':'Доступ до ')+new Date(Number(p.expires)).toLocaleString(locale);$('#reviewFiles').replaceChildren();const latest=p.files.filter(f=>f.is_latest!==false);$('#reviewSummary').hidden=false;$('#reviewGuide').hidden=false;$('#reviewFileCount').textContent=latest.length;$('#reviewApproved').textContent=latest.filter(f=>f.review_status==='approved').length;$('#reviewComments').textContent=latest.reduce((n,f)=>n+Number(f.open_comments||0),0);$('#reviewAccess').textContent=p.released?t('Оригиналы открыты'):t('Только превью');appendVersions($('#reviewFiles'),p.files,'shared',p.released);if(!p.files.length)$('#reviewFiles').append(el('p',t('Файлы ещё не добавлены.')));}
  catch(e){$('#reviewSummary').hidden=true;$('#reviewGuide').hidden=true;$('#reviewTitle').textContent=e.status===401&&!orderReview?t('Требуется пароль'):t('Проект недоступен');$('#unlockForm').hidden=!!orderReview||e.status!==401;$('#reviewInfo').textContent=e.status===401&&!orderReview?t('Доступ ограничен исполнителем.'):e.message;$('#reviewExpiry').textContent='';$('#reviewFiles').replaceChildren();if(e.status===401)accessGrant='';}
}
$('#unlockForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('#unlockError').textContent='';try{const r=await api('/api/shared/unlock','POST',{password:e.target.elements.password.value});accessGrant=r.access;e.target.reset();await refreshReview();}catch(e){$('#unlockError').textContent=e.message;}finally{b.disabled=false;}};
async function init(){if(share){show('review');$('#reviewTitle').textContent=t('Загрузка проекта…');await refreshReview();return;}try{capabilities=await api('/api/capabilities');await dashboard();await enterWorkflow();}catch(e){show('welcome');if(e.status!==401)notice('Не удалось загрузить рабочее пространство: '+e.message);}}
setInterval(()=>{if(!document.hidden&&view&&!$('#feedbackPanel').hidden&&!feedbackBusy)refreshFeedback();},15000);
setInterval(()=>{if(!document.hidden&&(!$('#dashboard').hidden||!$('#portfolioEditor').hidden||!$('#crm').hidden))refreshActivity();},30000);
let portfolioImages=[],portfolioPublished=false,publishedSlug='',portfolioDirty=false,hasDraft=false;
const sectionNames={work:'Работы',services:'Услуги',reviews:'Отзывы',contact:'Контакты'};
let sectionOrder=Object.keys(sectionNames);
const pf=$('#portfolioForm');
function updateEditorState(){$('#editorSaveStatus').textContent=portfolioDirty?t('Есть несохранённые изменения'):hasDraft?t('Черновик сохранён'):t('Новый сайт · ещё не сохранён');$('#editorSaveStatus').classList.toggle('unsaved',portfolioDirty);}
// Native validation must reveal a collapsed advanced section before focusing its field.
pf.addEventListener('invalid',e=>{for(let node=e.target.parentElement;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;},true);
function newPortfolio(){return {language,slug:'',name:'',role:'',bio:'',theme:'editorial',accent:'violet',acceptLeads:true,cases:[],services:[],links:[],reviews:[],avatar:'',font:'system',seoTitle:'',seoDescription:'',sections:Object.keys(sectionNames)};}
const definitions={case:[['title','Название',120],['category','Категория',80],['description','Описание кейса',1800],['seoTitle','SEO-заголовок кейса',120],['seoDescription','SEO-описание кейса',160]],review:[['name','Автор отзыва',100],['quote','Текст отзыва',800]],service:[['title','Услуга',100],['price','Цена / от',80],['description','Описание услуги',400]],link:[['label','Подпись',60],['url','HTTPS-ссылка',500]]};
function updateImageSelect(select,value){select.replaceChildren();const blank=el('option','Без обложки');blank.value='';select.append(blank);portfolioImages.forEach((f,i)=>{const o=el('option','Обложка '+(portfolioImages.length-i));o.value=f.id;select.append(o);});select.value=value||'';}
function markPortfolioDirty(){portfolioDirty=true;updateEditorState();previewPortfolio();}
function fieldGroup(kind,value={},expand=false){
 const root=$('#'+kind+'Fields'),max={case:12,service:8,link:5,review:8}[kind];if(root.children.length>=max){notice(t('Достигнут лимит элементов'));return null;}
 const group=el('div',undefined,'portfolio-field'+(kind==='case'?' case-editor-card':''));const header=el('div',undefined,'field-head');
 const caption=el('strong',t({case:'Кейс',service:'Услуга',link:'Ссылка',review:'Отзыв'}[kind]));caption.dataset.fieldCaption='';header.append(caption);
 const remove=button(t('Удалить'),async()=>{if(kind==='case'&&!await ask(t('Удалить кейс?'),t('Кейс будет удалён из черновика. Опубликованный сайт изменится только после публикации.')))return;group.remove();markPortfolioDirty();},'ghost danger');header.append(remove);
 for(const [sign,delta,aria] of [['↑',-1,'Переместить выше'],['↓',1,'Переместить ниже']]){const move=button(sign,()=>{if(delta<0&&group.previousElementSibling)root.insertBefore(group,group.previousElementSibling);if(delta>0&&group.nextElementSibling)root.insertBefore(group.nextElementSibling,group);markPortfolioDirty();});move.setAttribute('aria-label',t(aria));header.append(move);}
 group.append(header);
 let body=group,advanced=null;
 if(kind==='case'){
  const key=el('input');key.type='hidden';key.dataset.key='key';key.value=value.key||'case-'+crypto.randomUUID().slice(0,12);group.append(key);
  const detail=el('details',undefined,'case-editor-details');detail.open=expand;const summary=el('summary',undefined,'case-editor-summary'),thumb=el('span',undefined,'case-editor-thumb');thumb.dataset.caseThumb='';const info=el('span',undefined,'case-editor-summary-text');const name=el('strong',value.title||t('Новый кейс'));name.dataset.caseTitle='';const meta=el('small');meta.dataset.caseMeta='';info.append(name,meta);summary.append(thumb,info);detail.append(summary);body=el('div',undefined,'case-editor-body');detail.append(body);group.append(detail);
  advanced=el('details',undefined,'editor-advanced');advanced.append(el('summary',t('SEO и дополнительные параметры')));
 }
 for(const [key,label,maxLength] of definitions[kind]){
  const wrap=el('label',t(label)),input=el(['description','quote','seoDescription'].includes(key)?'textarea':'input');input.dataset.key=key;input.maxLength=maxLength;input.required=key==='title'||kind==='link'||kind==='review';if(['description','quote','seoDescription'].includes(key))input.rows=3;input.value=value[key]||'';wrap.append(input);(advanced&&key.startsWith('seo')?advanced:body).append(wrap);
 }
 if(kind==='case'){
  const hidden=el('div');hidden.hidden=true;const select=el('select');select.dataset.key='image';select.dataset.imageSelect='';updateImageSelect(select,value.image);hidden.append(select);
  for(let i=0;i<6;i++){const sel=el('select');sel.dataset.gallery='';sel.dataset.imageSelect='';updateImageSelect(sel,value.gallery?.[i]);hidden.append(sel);}body.append(hidden);
  const media=el('div',undefined,'case-editor-media'),cover=el('div',undefined,'case-editor-cover'),gallery=el('div',undefined,'case-editor-gallery');
  const coverImages=el('div',undefined,'case-media-preview');coverImages.dataset.caseCover='';cover.append(el('strong',t('Обложка')),coverImages,button(t('Выбрать обложку'),()=>openPortfolioMedia('single',[select.value],ids=>{select.value=ids[0]||'';markPortfolioDirty();})));
  const galleryImages=el('div',undefined,'case-media-preview gallery-preview');galleryImages.dataset.caseGallery='';gallery.append(el('strong',t('Галерея')),galleryImages,button(t('Выбрать фотографии'),()=>openPortfolioMedia('gallery',[...group.querySelectorAll('[data-gallery]')].map(x=>x.value).filter(Boolean),ids=>{[...group.querySelectorAll('[data-gallery]')].forEach((x,i)=>x.value=ids[i]||'');markPortfolioDirty();})));
  media.append(cover,gallery);body.append(media,advanced);
 }
 root.append(group);return group;
}
function renderMediaImages(root,ids,empty){const key=ids.join(',')+'|'+empty;if(root.dataset.mediaRendered===key)return;root.dataset.mediaRendered=key;root.replaceChildren();if(!ids.length)root.append(el('span',t(empty),'media-empty'));for(const id of ids){const img=el('img');img.src='/api/portfolio/images/'+id;img.alt='';img.loading='lazy';root.append(img);}}
function refreshCaseCards(){
 const groups=$$('#caseFields > .case-editor-card');$('#caseCounter').textContent=groups.length+' / 12 '+t('кейсов');
 for(const [i,g] of groups.entries()){const title=g.querySelector('[data-key=title]').value,cover=g.querySelector('[data-key=image]').value,gallery=[...g.querySelectorAll('[data-gallery]')].map(x=>x.value).filter(Boolean);g.querySelector('[data-field-caption]').textContent=t('Кейс')+' '+(i+1);g.querySelector('[data-case-title]').textContent=title||t('Новый кейс');g.querySelector('[data-case-meta]').textContent=gallery.length+' / 6 '+t('фото')+(cover?' · '+t('Есть обложка'):'');renderMediaImages(g.querySelector('[data-case-thumb]'),cover?[cover]:[],'Без обложки');renderMediaImages(g.querySelector('[data-case-cover]'),cover?[cover]:[],'Без обложки');renderMediaImages(g.querySelector('[data-case-gallery]'),gallery,'Нет фотографий');}
 const avatar=pf.elements.avatar.value;renderMediaImages($('#avatarPickerPreview'),avatar?[avatar]:[],'Без фото');
}
let mediaState=null,mediaUploading=false;
function openPortfolioMedia(mode,ids,apply){
 mediaState={mode,ids:[...new Set(ids.filter(Boolean))],apply};$('#portfolioMediaTitle').textContent=t(mode==='gallery'?'Выберите фотографии':'Выберите изображение');$('#portfolioMediaHint').textContent=t(mode==='gallery'?'До 6 фотографий. Порядок выбора определяет порядок галереи.':'Выберите одну фотографию или оставьте поле пустым.');$('#portfolioMediaError').textContent='';$('#portfolioMediaInput').value='';drawPortfolioMedia();$('#portfolioMediaDialog').showModal();
}
function drawPortfolioMedia(){
 if(!mediaState)return;const state=mediaState,root=$('#portfolioMediaGrid');root.replaceChildren();
 if(!portfolioImages.length)root.append(el('p',t('Библиотека пуста. Загрузите изображения ниже.'),'media-empty'));
 for(const [i,img] of portfolioImages.entries()){const b=el('button',undefined,'ghost portfolio-media-tile');b.type='button';b.dataset.mediaId=img.id;const order=state.ids.indexOf(img.id);b.setAttribute('aria-pressed',String(order>=0));b.setAttribute('aria-label',t('Изображение')+' '+(portfolioImages.length-i));const photo=el('img');photo.src='/api/portfolio/images/'+img.id;photo.alt='';photo.loading='lazy';b.append(photo,el('span',order>=0?String(order+1):'+','media-selection'));b.onclick=()=>{const at=state.ids.indexOf(img.id);if(at>=0)state.ids.splice(at,1);else if(state.mode==='single')state.ids=[img.id];else if(state.ids.length<6)state.ids.push(img.id);else {$('#portfolioMediaError').textContent=t('Максимум 6 фотографий');return;}$('#portfolioMediaError').textContent='';drawPortfolioMedia();root.querySelector('[data-media-id="'+img.id+'"]')?.focus();};root.append(b);}
 $('#portfolioMediaCount').textContent=t('Выбрано')+': '+state.ids.length+' / '+(state.mode==='gallery'?6:1);
}
$('#choosePortfolioAvatar').onclick=()=>openPortfolioMedia('single',[pf.elements.avatar.value],ids=>{pf.elements.avatar.value=ids[0]||'';markPortfolioDirty();});
$('#portfolioMediaApply').onclick=()=>{if(!mediaState||mediaUploading)return;mediaState.apply(mediaState.ids);$('#portfolioMediaDialog').close();};
$('#portfolioMediaDialog').addEventListener('cancel',e=>{if(mediaUploading)e.preventDefault();});
$('#portfolioMediaDialog').addEventListener('close',()=>{mediaState=null;});
$('#portfolioMediaInput').onchange=async e=>{
 const state=mediaState,files=[...e.target.files];if(!state||!files.length||mediaUploading)return;
 if(files.length+portfolioImages.length>24||files.some(f=>f.size>5*1024*1024)){$('#portfolioMediaError').textContent=t('До 24 изображений в библиотеке, до 5 МБ каждое');e.target.value='';return;}
 mediaUploading=true;const progress=$('#portfolioMediaProgress');progress.hidden=false;progress.max=files.length;progress.value=0;$('#portfolioMediaApply').disabled=true;e.target.disabled=true;const close=$('#portfolioMediaDialog .close');close.disabled=true;const failures=[];
 try{for(const file of files){try{const response=await request('/api/portfolio/images',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});const image=await response.json();portfolioImages.unshift(image);if(state.mode==='single')state.ids=[image.id];else if(state.ids.length<6)state.ids.push(image.id);}catch(err){failures.push(file.name+': '+err.message);}progress.value++;}refreshCoverChoices();renderCovers();drawPortfolioMedia();$('#portfolioMediaError').textContent=failures.join(' · ');}
 finally{mediaUploading=false;progress.hidden=true;$('#portfolioMediaApply').disabled=false;e.target.disabled=false;e.target.value='';close.disabled=false;}
};
$('#collapseCases').onclick=()=>{for(const node of $$('#caseFields .case-editor-details'))node.open=false;};
for(const btn of $$('[data-portfolio-theme]'))btn.onclick=()=>{pf.elements.theme.value=btn.dataset.portfolioTheme;markPortfolioDirty();};
for(const btn of $$('[data-preview-device]'))btn.onclick=()=>{for(const b of $$('[data-preview-device]'))b.setAttribute('aria-pressed',String(b===btn));$('#miniPortfolio').dataset.device=btn.dataset.previewDevice;};
function getGroups(kind){return [...$('#'+kind+'Fields').children].map(g=>({...Object.fromEntries([...g.querySelectorAll('[data-key]')].map(n=>[n.dataset.key,n.value])),...(kind==='case'?{gallery:[...g.querySelectorAll('[data-gallery]')].map(n=>n.value).filter(Boolean)}:{})}));}
function collectPortfolio(){return {language:pf.elements.language.value,slug:pf.elements.slug.value.trim(),name:pf.elements.name.value,role:pf.elements.role.value,bio:pf.elements.bio.value,theme:pf.elements.theme.value,accent:pf.elements.accent.value,acceptLeads:pf.elements.acceptLeads.checked,cases:getGroups('case'),services:getGroups('service'),links:getGroups('link'),reviews:getGroups('review'),avatar:pf.elements.avatar.value,font:pf.elements.font.value,seoTitle:pf.elements.seoTitle.value,seoDescription:pf.elements.seoDescription.value,sections:[...sectionOrder]};}
function previewPortfolio(){
  const p=collectPortfolio(),mini=$('#miniPortfolio');mini.dataset.theme=p.theme;mini.dataset.accent=p.accent;mini.dataset.font=p.font;for(const btn of $$('[data-portfolio-theme]'))btn.setAttribute('aria-pressed',String(btn.dataset.portfolioTheme===p.theme));const avatar=$('#miniAvatar');avatar.hidden=!p.avatar;if(p.avatar)avatar.src='/api/portfolio/images/'+p.avatar;else avatar.removeAttribute('src');$('#miniName').textContent=(p.name||'Ваше имя')+'.';$('#miniRole').textContent=p.role||'Ваша специализация';$('#miniBio').textContent=p.bio;const grid=$('#miniCases');grid.replaceChildren();
  for(const c of p.cases.slice(0,4)){const item=el('div',undefined,'mini-case');if(c.image){const img=el('img');img.src='/api/portfolio/images/'+c.image;img.alt='';item.append(img);}item.append(el('strong',c.title||'Новый кейс'));grid.append(item);}
  if(!p.cases.length)grid.append(el('p',t('Здесь будут ваши работы.')));refreshCaseCards();
}
function publicationState(){$('#draftPreview').hidden=!hasDraft;const link=$('#portfolioLink');$('#portfolioStatus').textContent=portfolioPublished?'Сайт опубликован. Черновик можно изменить отдельно.':'Сайт не опубликован';link.hidden=!portfolioPublished;link.href=portfolioPublished?'/p/'+publishedSlug:'#';$('#unpublish').hidden=!portfolioPublished;}
function renderSectionOrder(){const root=$('#sectionOrder');root.replaceChildren();sectionOrder.forEach((key,i)=>{const row=el('div',undefined,'section-order-item');row.append(el('strong',sectionNames[key]),button('↑',()=>moveSection(i,-1)),button('↓',()=>moveSection(i,1)));root.append(row);});}
function moveSection(i,delta){const j=i+delta;if(j<0||j>=sectionOrder.length)return;[sectionOrder[i],sectionOrder[j]]=[sectionOrder[j],sectionOrder[i]];portfolioDirty=true;updateEditorState();renderSectionOrder();}
function loadFields(p){for(const key of ['slug','name','role','bio','theme','accent','font','seoTitle','seoDescription','language'])pf.elements[key].value=p[key]||(key==='language'?'ru':'');updateImageSelect(pf.elements.avatar,p.avatar);sectionOrder=[...(p.sections||Object.keys(sectionNames))];renderSectionOrder();pf.elements.acceptLeads.checked=p.acceptLeads;for(const [kind,values] of [['case',p.cases],['service',p.services],['link',p.links],['review',p.reviews||[]]]){$('#'+kind+'Fields').replaceChildren();for(const v of values)fieldGroup(kind,v);}previewPortfolio();}
function renderCovers(){const root=$('#coverList');root.replaceChildren();if(!portfolioImages.length)root.append(el('p','Обложек пока нет.'));portfolioImages.forEach((f,i)=>{const card=el('div',undefined,'cover-item'),img=el('img');img.src='/api/portfolio/images/'+f.id;img.alt='Обложка '+(portfolioImages.length-i);card.append(img,el('small','Обложка '+(portfolioImages.length-i)),button('Удалить',async()=>{if(!await ask('Удалить обложку?','Она будет удалена, если не используется в сохранённом сайте.'))return;if(pf.elements.avatar.value===f.id||getGroups('case').some(c=>c.image===f.id||c.gallery.includes(f.id))){notice('Сначала уберите обложку из кейсов.');return;}await api('/api/portfolio/images/'+f.id,'DELETE');portfolioImages=portfolioImages.filter(x=>x.id!==f.id);refreshCoverChoices();renderCovers();},'ghost danger'));root.append(card);});}
function refreshCoverChoices(){for(const select of document.querySelectorAll('[data-image-select]'))updateImageSelect(select,select.value);}
async function refreshLeads(){const root=$('#leadList');try{const leads=await api('/api/portfolio/leads');root.replaceChildren();if(!leads.length)root.append(el('p','Пока нет заявок.'));for(const l of leads){const c=el('article',undefined,'activity-item');c.append(el('strong',l.name),el('p',l.contact),el('p',l.message),el('small',new Date(Number(l.created)).toLocaleString(locale)),button('Удалить заявку',async()=>{if(await ask('Удалить заявку?','Заявка, контакты и история её поступлений будут удалены без возможности восстановления. Связанный проект останется.')){await api('/api/portfolio/leads/'+l.id,'DELETE');await refreshLeads();}},'ghost danger'));root.append(c);}}catch(e){root.replaceChildren(el('p',e.message));}}
async function openPortfolio(){try{const p=await api('/api/portfolio');portfolioImages=p.images;portfolioPublished=p.published;hasDraft=!!p.draft;publishedSlug=p.draft?.slug||'';loadFields(p.draft||newPortfolio());publicationState();renderCovers();portfolioDirty=false;updateEditorState();$('#portfolioError').textContent='';show('portfolioEditor');await refreshLeads();}catch(e){notice(e.message);}}
$('#portfolioButton').onclick=()=>{if($('#portfolioEditor').hidden)openPortfolio();};
$('#portfolioBack').onclick=async()=>{if(portfolioDirty&&!await ask('Вернуться к проектам?','Несохранённые изменения черновика будут потеряны.'))return;await dashboard();};
$('#refreshLeads').onclick=refreshLeads;
for(const kind of ['case','service','link','review'])$('#add'+kind[0].toUpperCase()+kind.slice(1)).onclick=()=>{const group=fieldGroup(kind,{},true);if(group){markPortfolioDirty();group.querySelector('input:not([type=hidden])')?.focus();}};
pf.oninput=()=>{portfolioDirty=true;updateEditorState();previewPortfolio();};
pf.onsubmit=async e=>{e.preventDefault();const publish=e.submitter?.value==='publish';if(publish&&!await ask('Опубликовать сайт?','Имя, описание, кейсы, обложки, услуги и ссылки станут доступны всем посетителям. Публикуйте только разрешённые материалы.'))return;const buttons=[...pf.querySelectorAll('button[type=submit]')];buttons.forEach(b=>b.disabled=true);$('#portfolioError').textContent='';try{const result=await api('/api/portfolio','PUT',{...collectPortfolio(),publish});portfolioPublished=result.published;hasDraft=true;publishedSlug=result.draft.slug;loadFields(result.draft);portfolioDirty=false;updateEditorState();publicationState();notice(publish?'Сайт опубликован':'Черновик сохранён');}catch(e){$('#portfolioError').textContent=e.message;}finally{buttons.forEach(b=>b.disabled=false);}};
$('#unpublish').onclick=async()=>{if(!await ask('Снять сайт с публикации?','Публичная страница и обложки перестанут быть доступны. Черновик сохранится.'))return;try{await api('/api/portfolio','DELETE');portfolioPublished=false;publicationState();notice('Сайт снят с публикации');}catch(e){notice(e.message);}};
let coverQueue=[];
function coverChoose(files){coverQueue=[...files];$('#coverSelection').textContent=coverQueue.length?'Выбрано: '+coverQueue.length+' · '+coverQueue.map(f=>f.name).join(', '):'До 5 МБ на изображение';}
$('#coverInput').onchange=e=>coverChoose(e.target.files);
$('#coverDrop').ondragover=e=>{e.preventDefault();e.currentTarget.classList.add('drag');};
$('#coverDrop').ondragleave=e=>e.currentTarget.classList.remove('drag');
$('#coverDrop').ondrop=e=>{e.preventDefault();e.currentTarget.classList.remove('drag');if(!$('#coverUpload').disabled)coverChoose(e.dataTransfer.files);};
$('#coverUpload').onclick=async()=>{const files=coverQueue.length?coverQueue:[...$('#coverInput').files],b=$('#coverUpload'),progress=$('#coverProgress');if(!files.length)return;
 if(files.length+portfolioImages.length>24||files.some(f=>f.size>5*1024*1024)){ $('#coverError').textContent='До 24 изображений в библиотеке, до 5 МБ каждое';return;}
 b.disabled=true;$('#coverInput').disabled=true;progress.hidden=false;progress.max=files.length;progress.value=0;let done=0;const failures=[];
 try{for(const f of files){try{const r=await request('/api/portfolio/images',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:f});portfolioImages.unshift(await r.json());done++;}catch(e){failures.push(f.name+': '+e.message);}progress.value++;$('#coverError').textContent='Загружено '+done+' из '+files.length;refreshCoverChoices();renderCovers();}$('#coverInput').value='';coverChoose([]);$('#coverError').textContent=failures.join(' · ');if(done)notice('Загружено изображений: '+done);}finally{b.disabled=false;$('#coverInput').disabled=false;progress.hidden=true;}
};
const crmStages={new:'Новые',discussion:t('Обсуждение'),proposal:t('Предложение'),active:t('В работе'),done:t('Завершены'),lost:t('Отказ')};
let crmDeals=[],crmEditing=null,crmSequence=0,financeData={payments:[],expenses:[],opening:[]},financeMode='payment';
const money=(n,c)=>new Intl.NumberFormat(locale,{style:'currency',currency:c,maximumFractionDigits:2}).format(n/100);
function minor(v){const x=v.trim().replace(',','.');if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(x))throw Error('Введите сумму цифрами, до двух знаков после запятой');const [whole,fraction='']=x.split('.');const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n>100000000000)throw Error('Сумма превышает лимит');return n;}
function localDay(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function isOpenDeal(d){return !['done','lost'].includes(d.stage);}
let crmView='deals',dragDealId='';
function setCrmView(view){crmView=view;for(const [v,id] of [['deals','crmDealView'],['clients','crmClientsView'],['finance','crmFinanceView'],['calendar','crmCalendarView']])$('#'+id).hidden=v!==view;for(const b of document.querySelectorAll('[data-crm-view]'))b.setAttribute('aria-pressed',String(b.dataset.crmView===view));$('#crmNew').hidden=view!=='deals';}
for(const b of document.querySelectorAll('[data-crm-view]'))b.onclick=()=>setCrmView(b.dataset.crmView);
function crmRender(){
  const c=$('#crmCurrency').value,all=crmDeals.filter(d=>d.currency===c),active=all.filter(d=>d.stage==='active'||d.stage==='done'),potential=all.filter(d=>['new','discussion','proposal'].includes(d.stage)),today=localDay(),future=new Date();future.setDate(future.getDate()+7);const next=localDay(future);
  const sum=(rows,key)=>rows.reduce((n,d)=>n+d[key],0);
  const stats=$('#crmStats');stats.replaceChildren();
  for(const [label,value,detail] of [['В воронке',money(sum(potential,'amount_minor'),c),'Новые, обсуждение, предложение'],['Заказы',money(sum(active,'amount_minor'),c),'В работе и завершены'],['Получено',money(sum(all,'paid_minor'),c),'Все этапы, включая отказ'],['Осталось получить',money(sum(active,'amount_minor')-sum(active,'paid_minor'),c),'По активным и завершённым']]){const card=el('article',undefined,'crm-stat');card.append(el('small',label),el('strong',value),el('p',detail));stats.append(card);}
  const q=$('#crmSearch').value.toLowerCase().trim(),deadline=$('#crmDeadline').value;
  const rows=all.filter(d=>(!q||[d.name,d.contact,d.deal_title,d.message].join(' ').toLowerCase().includes(q))&&(deadline==='all'||isOpenDeal(d)&&d.deadline&&(deadline==='overdue'?d.deadline<today:d.deadline>=today&&d.deadline<=next)));
  $('#crmResultCount').textContent='Найдено: '+rows.length+' / '+all.length;const board=$('#crmBoard');board.replaceChildren();
  for(const [stage,label] of Object.entries(crmStages)){
    const col=el('section',undefined,'crm-column'),items=rows.filter(d=>d.stage===stage);col.dataset.stage=stage;col.ondragover=e=>{if(dragDealId){e.preventDefault();e.dataTransfer.dropEffect='move';col.classList.add('drop-target');}};col.ondragleave=e=>{if(!col.contains(e.relatedTarget))col.classList.remove('drop-target');};col.ondrop=async e=>{e.preventDefault();col.classList.remove('drop-target');const id=dragDealId;dragDealId='';const d=crmDeals.find(x=>x.id===id);if(!d||d.stage===stage)return;try{await api('/api/crm/'+id+'/stage','PATCH',{stage});await loadCrm();notice('Этап изменён');}catch(e){notice(e.message);}};
    const h=el('div',undefined,'crm-column-head');h.append(el('h3',label),el('span',String(items.length),'status'));col.append(h,el('small',money(sum(items,'amount_minor'),c)));
    if(!items.length)col.append(el('p','Нет заявок','crm-empty'));
    for(const d of items){const card=el('article',undefined,'crm-deal');card.draggable=true;card.ondragstart=e=>{if(e.target.closest('button')){e.preventDefault();return;}dragDealId=d.id;e.dataTransfer.setData('text/plain',d.id);e.dataTransfer.effectAllowed='move';card.classList.add('dragging');};card.ondragend=()=>{dragDealId='';card.classList.remove('dragging');for(const n of document.querySelectorAll('.drop-target'))n.classList.remove('drop-target');};card.append(el('small',d.source==='portfolio'?'С сайта':d.source==='market'?t('Заказ Talown'):'Вручную'),el('h3',d.deal_title||d.name),el('p',d.name),el('strong',money(d.amount_minor,c)),el('p','Получено: '+money(d.paid_minor,c)));
      if(d.deadline){const due=el('p','Срок: '+d.deadline+(isOpenDeal(d)&&d.deadline<today?' · Просрочено':''));if(isOpenDeal(d)&&d.deadline<today)due.className='error';card.append(due);}
      if(d.project_id)card.append(el('span','Проект создан','status'));
      const actions=el('div',undefined,'actions');actions.append(button('Открыть',()=>crmEdit(d)));if(d.paid_minor<d.amount_minor)actions.append(button('Поступление',()=>openFinance('payment',d.id)));
      if(!d.project_id&&isOpenDeal(d))actions.append(button('Создать проект',()=>crmConvert(d)));
      card.append(actions);col.append(card);}
    board.append(col);
  }
  renderFinance();renderCalendar();renderClients();
}
async function loadCrm(){const seq=++crmSequence;try{const [rows,finance]=await Promise.all([api('/api/crm'),api('/api/crm/finance')]);if(seq!==crmSequence)return;crmDeals=rows;financeData=finance;$('#crmError').textContent='';crmRender();}catch(e){if(seq===crmSequence)$('#crmError').textContent=e.message;}}
async function openCrm(){if(!$('#portfolioEditor').hidden&&portfolioDirty&&!await ask('Открыть CRM?','Несохранённые изменения портфолио будут потеряны.'))return;show('crm');setCrmView('deals');await loadCrm();}
$('#crmButton').onclick=openCrm;$('#crmBack').onclick=()=>dashboard().catch(e=>notice(e.message));$('#crmRefresh').onclick=loadCrm;$('#crmSearch').oninput=crmRender;$('#crmCurrency').onchange=crmRender;$('#crmDeadline').onchange=crmRender;
function crmEdit(d=null){
  crmEditing=d;const f=$('#crmForm');f.reset();$('#crmDialogTitle').textContent=d?'Карточка заявки':'Новая заявка';$('#crmFormError').textContent='';
  for(const key of ['name','contact','deal_title','message','deadline','notes'])f.elements[key].value=d?.[key]||'';
  f.elements.stage.value=d?.stage||'new';f.elements.currency.value=d?.currency||$('#crmCurrency').value;f.elements.amount.value=((d?.amount_minor||0)/100).toFixed(2);f.elements.paid.value=((d?.paid_minor||0)/100).toFixed(2);f.elements.paid.readOnly=!!d?.payment_count;f.elements.currency.disabled=!!d?.payment_count;
  $('#crmDelete')?.remove();if(d){const del=button('Удалить заявку',async()=>{if(await ask('Удалить заявку?','Данные сделки и история поступлений будут удалены. Связанный проект останется.')){await api('/api/crm/'+d.id,'DELETE');$('#crmDialog').close();await loadCrm();}},'ghost danger');del.id='crmDelete';f.append(del);}
  $('#crmDialog').showModal();
}
$('#crmNew').onclick=()=>crmEdit();
$('#crmForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('#crmFormError').textContent='';try{const values=Object.fromEntries(new FormData(e.target));const data={...values,currency:values.currency||crmEditing?.currency,amount_minor:minor(values.amount),paid_minor:minor(values.paid)};if(data.paid_minor>data.amount_minor)throw Error('Полученная оплата не может превышать стоимость');await api('/api/crm'+(crmEditing?'/'+crmEditing.id:''),crmEditing?'PATCH':'POST',data);$('#crmCurrency').value=data.currency;$('#crmDialog').close();await loadCrm();notice('Заявка сохранена');}catch(e){$('#crmFormError').textContent=e.message;}finally{b.disabled=false;}};
async function crmConvert(d){const title=d.deal_title||('Заказ: '+d.name).slice(0,160);if(!await ask('Создать проект?','Будет создан приватный проект «'+title+'». Клиентская ссылка не создаётся автоматически.'))return;await api('/api/crm/'+d.id+'/convert','POST',{title});await loadCrm();notice('Проект создан. Он доступен в разделе проектов.');}
function monthValue(id){const input=$('#'+id);if(!input.value)input.value=localDay().slice(0,7);return input.value;}
function financeRowsFor(currency){return [...financeData.payments.filter(x=>x.currency===currency).map(x=>({...x,kind:'payment',date:x.paid_on,title:x.deal_title||x.name})),...financeData.expenses.filter(x=>x.currency===currency).map(x=>({...x,kind:'expense',date:x.spent_on,title:x.category}))].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));}
function totals(rows){const received=rows.filter(x=>x.kind==='payment').reduce((n,x)=>n+x.amount_minor,0),spent=rows.filter(x=>x.kind==='expense').reduce((n,x)=>n+x.amount_minor,0);return {received,spent,net:received-spent};}
function renderFinance(){
  const c=$('#crmCurrency').value,month=monthValue('financeMonth'),rows=financeRowsFor(c),selected=rows.filter(x=>x.date.startsWith(month+'-')),t=totals(selected);
  const stats=$('#financeStats');stats.replaceChildren();for(const [label,n] of [['Поступления',t.received],['Расходы',t.spent],['Разница',t.net]]){const card=el('article',undefined,'crm-stat');card.append(el('small',label),el('strong',money(n,c)));stats.append(card);}
  const opening=financeData.opening.find(x=>x.currency===c)?.amount_minor||0;$('#financeOpening').textContent='Ранее учтённые поступления без даты: '+money(opening,c)+'. Не включены в статистику по месяцам.';
  const graph=$('#financeChart');graph.replaceChildren();const [y,m]=month.split('-').map(Number);const months=[];for(let i=5;i>=0;i--){const d=new Date(y,m-1-i,1),key=localDay(d).slice(0,7);months.push({key,...totals(rows.filter(x=>x.date.startsWith(key+'-')))});}const max=Math.max(1,...months.flatMap(x=>[x.received,x.spent]));
  for(const entry of months){const row=el('div',undefined,'finance-chart-row'),label=el('strong',entry.key),bars=el('div',undefined,'finance-bars');for(const [kind,v] of [['received',entry.received],['spent',entry.spent]]){const bar=el('progress');bar.max=max;bar.value=v;bar.className=kind;bar.setAttribute('aria-label',(kind==='received'?'Поступления ':'Расходы ')+entry.key);bars.append(bar,el('small',money(v,c)));}row.append(label,bars);graph.append(row);}
  const list=$('#financeRows');list.replaceChildren();if(!selected.length)list.append(el('p','За этот месяц операций нет.'));
  for(const x of selected){const item=el('article',undefined,'finance-row'),info=el('div');info.append(el('strong',x.title),el('p',x.date+(x.note?' · '+x.note:'')));item.append(info,el('strong',(x.kind==='expense'?'−':'+')+money(x.amount_minor,c),x.kind==='expense'?'finance-out':'finance-in'),button('Удалить',async()=>{if(!await ask('Удалить операцию?','Суммы и статистика будут пересчитаны.'))return;await api(x.kind==='expense'?'/api/crm/expenses/'+x.id:'/api/crm/'+x.deal_id+'/payments/'+x.id,'DELETE');await loadCrm();},'ghost danger'));list.append(item);}
}
function openFinance(mode,dealId){
  financeMode=mode;const f=$('#financeForm');f.reset();$('#financeFormError').textContent='';$('#financeTitle').textContent=mode==='payment'?'Новое поступление':'Новый расход';const pay=mode==='payment';
  $('#financeDealLabel').hidden=!pay;$('#financeCategoryLabel').hidden=pay;f.elements.deal.required=pay;f.elements.category.required=!pay;
  const eligible=crmDeals.filter(d=>d.currency===$('#crmCurrency').value&&d.paid_minor<d.amount_minor);f.elements.deal.replaceChildren();for(const d of eligible){const o=el('option',(d.deal_title||d.name)+' · остаток '+money(d.amount_minor-d.paid_minor,d.currency));o.value=d.id;f.elements.deal.append(o);}
  if(pay&&!eligible.length){notice('Нет заказов с остатком оплаты в этой валюте');return;}if(dealId)f.elements.deal.value=dealId;f.elements.date.value=localDay();$('#financeDialog').showModal();
}
$('#financePayment').onclick=()=>openFinance('payment');$('#financeExpense').onclick=()=>openFinance('expense');
$('#financeForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('#financeFormError').textContent='';try{const f=e.target.elements,amount=minor(f.amount.value);if(!amount)throw Error('Введите положительную сумму');if(financeMode==='payment')await api('/api/crm/'+f.deal.value+'/payments','POST',{amount_minor:amount,paid_on:f.date.value,note:f.note.value});else await api('/api/crm/expenses','POST',{currency:$('#crmCurrency').value,amount_minor:amount,spent_on:f.date.value,category:f.category.value,note:f.note.value});$('#financeMonth').value=f.date.value.slice(0,7);$('#financeDialog').close();setCrmView('finance');await loadCrm();notice('Операция сохранена');}catch(e){$('#financeFormError').textContent=e.message;}finally{b.disabled=false;}};
$('#financeMonth').onchange=renderFinance;$('#calendarMonth').onchange=renderCalendar;
function renderCalendar(){
  const month=monthValue('calendarMonth'),[y,m]=month.split('-').map(Number),first=new Date(y,m-1,1),days=new Date(y,m,0).getDate(),offset=(first.getDay()+6)%7,root=$('#crmCalendar'),today=localDay(),currency=$('#crmCurrency').value;
  const rows=crmDeals.filter(d=>d.currency===currency&&isOpenDeal(d)&&d.deadline?.startsWith(month+'-')).sort((a,b)=>a.deadline.localeCompare(b.deadline));const summary=$('#crmCalendarSummary'),agenda=$('#crmCalendarAgenda');summary.replaceChildren();agenda.replaceChildren();for(const [label,value] of [['Дедлайны месяца',rows.length],['Просрочено',rows.filter(d=>d.deadline<today).length],['Дни с заказами',new Set(rows.map(d=>d.deadline)).size]]){const card=el('article',undefined,'crm-stat');card.append(el('small',t(label)),el('strong',String(value)));summary.append(card);}agenda.append(el('h3',t('Ближайшие задачи месяца')));for(const d of rows){const row=el('div',undefined,'tal-client-deal');row.append(el('strong',d.deadline),el('span',d.deal_title||d.name),button(t('Открыть'),()=>crmEdit(d),'ghost'));agenda.append(row);}if(!rows.length)agenda.append(el('p',t('Нет дедлайнов в этом месяце'),'crm-note'));root.replaceChildren();for(const label of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'])root.append(el('strong',label,'calendar-weekday'));
  for(let i=0;i<offset;i++)root.append(el('div',undefined,'calendar-blank'));
  for(let n=1;n<=days;n++){const date=month+'-'+String(n).padStart(2,'0'),cell=el('div',undefined,'calendar-day');if(date===today)cell.classList.add('today');cell.append(el('strong',String(n)));for(const d of crmDeals.filter(d=>d.currency===currency&&isOpenDeal(d)&&d.deadline===date)){const b=button(d.deal_title||d.name,()=>crmEdit(d),'calendar-deal');if(date<today)b.classList.add('overdue');cell.append(b);}root.append(cell);}
}
function saveBlob(blob,name){const address=URL.createObjectURL(blob),link=el('a');link.href=address;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(address),30000);}
function clientGroups(){
 const currency=$('#crmCurrency').value,groups=new Map();
 for(const d of crmDeals.filter(x=>x.currency===currency)){const contact=(d.contact||'').trim().toLowerCase(),key=contact?'contact:'+contact:'deal:'+d.id;let g=groups.get(key);if(!g){g={key,name:d.name,contact:d.contact,rows:[],paid:0,balance:0,active:0,latest:0};groups.set(key,g);}g.rows.push(d);g.paid+=Number(d.paid_minor);if(['active','done'].includes(d.stage))g.balance+=Math.max(0,Number(d.amount_minor)-Number(d.paid_minor));if(isOpenDeal(d))g.active++;if(Number(d.created)>=g.latest){g.latest=Number(d.created);g.name=d.name;g.contact=d.contact;}}
 const q=$('#crmClientSearch').value.trim().toLowerCase(),sort=$('#crmClientSort').value;
 return [...groups.values()].filter(g=>!q||[g.name,g.contact,...g.rows.map(d=>d.name)].join(' ').toLowerCase().includes(q)).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name,locale):sort==='paid'?b.paid-a.paid:sort==='balance'?b.balance-a.balance:b.latest-a.latest);
}
function renderClients(){
 const groups=clientGroups(),currency=$('#crmCurrency').value,list=$('#crmClientList'),stats=$('#crmClientStats');stats.replaceChildren();list.replaceChildren();
 for(const [label,value] of [['Клиенты',groups.length],['Активные сделки',groups.reduce((n,g)=>n+g.active,0)],['Получено',money(groups.reduce((n,g)=>n+g.paid,0),currency)],['Остаток оплаты',money(groups.reduce((n,g)=>n+g.balance,0),currency)]]){const card=el('article',undefined,'crm-stat');card.append(el('small',t(label)),el('strong',String(value)));stats.append(card);}
 for(const g of groups){const card=el('details',undefined,'tal-client-card'),head=el('summary'),avatar=el('span',g.name.trim().slice(0,2).toUpperCase(),'tal-client-avatar'),identity=el('div'),metrics=el('div',undefined,'tal-client-metrics');identity.append(el('strong',g.name),el('small',g.contact||t('Контакт не указан')));metrics.append(el('strong',money(g.paid,currency)),el('small',g.rows.length+' '+t('сделок')+' · '+t('Остаток')+' '+money(g.balance,currency)));head.append(avatar,identity,metrics);card.append(head);const body=el('div',undefined,'tal-client-history');for(const d of [...g.rows].sort((a,b)=>Number(b.created)-Number(a.created))){const row=el('div',undefined,'tal-client-deal'),info=el('div');info.append(el('strong',d.deal_title||d.name),el('small',(crmStages[d.stage]||d.stage)+' · '+money(d.amount_minor,d.currency)+(d.deadline?' · '+d.deadline:'')));row.append(info,button(t('Открыть'),()=>crmEdit(d),'ghost'));body.append(row);}card.append(body);list.append(card);}
 if(!groups.length)list.append(el('p',t('Клиенты не найдены. Добавьте сделку или измените фильтр.'),'crm-note'));
}
$('#crmClientSearch').oninput=renderClients;$('#crmClientSort').onchange=renderClients;
$('#crmClientsExport').onclick=()=>{const currency=$('#crmCurrency').value,rows=[['Клиент','Контакт','Сделок','Активных','Валюта','Получено','Остаток'],...clientGroups().map(g=>[g.name,g.contact,g.rows.length,g.active,currency,(g.paid/100).toFixed(2),(g.balance/100).toFixed(2)])];saveBlob(new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'talown-clients-'+currency+'.csv');};
function shiftCrmMonth(delta){const [y,m]=monthValue('calendarMonth').split('-').map(Number);$('#calendarMonth').value=localDay(new Date(y,m-1+delta,1)).slice(0,7);renderCalendar();}
$('#crmCalendarPrev').onclick=()=>shiftCrmMonth(-1);$('#crmCalendarNext').onclick=()=>shiftCrmMonth(1);$('#crmCalendarToday').onclick=()=>{$('#calendarMonth').value=localDay().slice(0,7);renderCalendar();};
function csvCell(value){let v=String(value??'');if(/^[\s]*[=+@-]/.test(v)||/^[\t\r\n]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"';}
$('#financeExport').onclick=()=>{const c=$('#crmCurrency').value,month=monthValue('financeMonth'),rows=financeRowsFor(c).filter(x=>x.date.startsWith(month+'-'));const values=[['Дата','Тип','Заказ или категория','Валюта','Сумма','Комментарий'],...rows.map(x=>[x.date,x.kind==='payment'?'Поступление':'Расход',x.title,c,(x.amount_minor/100).toFixed(2),x.note])];const blob=new Blob(['\ufeff'+values.map(row=>row.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='talown-'+c+'-'+month+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
function formatStorage(n){return n>=1024**3?(n/1024**3).toLocaleString(locale,{maximumFractionDigits:2})+(language!=='ru'?' GiB':' ГиБ'):(n/1024**2).toLocaleString(locale,{maximumFractionDigits:2})+(language!=='ru'?' MiB':' МиБ');}
let billingSeq=0;
function drawBilling(b){
  const trial=$('#trialOffer');trial.replaceChildren();if(b.trialAvailable)trial.append(button('Попробовать Pro на 7 дней',async()=>{if(!await ask('Активировать пробный период?','Бесплатный доступ на 7 дней, без автоматического списания.'))return;await api('/api/billing/trial','POST');await refreshBilling();}));
  const current=$('#billingCurrent');current.replaceChildren(el('strong','Текущий тариф: '+b.plan.name),el('p',b.plan.expires?'Действует до '+new Date(b.plan.expires).toLocaleString(locale):'Бесплатный тариф без срока действия'));
  const usage=$('#billingUsage');usage.replaceChildren();
  for(const [label,used,max,format] of [['Хранилище',b.usage.storageBytes,b.plan.storageBytes,formatStorage],['Проекты',b.usage.projects,b.plan.projects,String],['Заявки',b.usage.leads,b.plan.leads,String]]){
    const row=el('div',undefined,'billing-meter'),p=el('progress');p.max=max;p.value=Math.min(used,max);p.setAttribute('aria-label',label);row.append(el('strong',label),el('small',format(used)+' / '+format(max)),p);if(used>=max)row.append(el('small','Лимит достигнут. Существующие данные сохранены.','error'));usage.append(row);
  }
  const req=$('#billingRequest');req.replaceChildren();
  if(b.request){const plan=b.plans.find(p=>p.id===b.request.plan);req.append(el('p','Запрошен тариф '+(plan?.name||b.request.plan)+' · ожидает ручного рассмотрения.'),button('Отменить запрос',async()=>{await api('/api/billing/request','DELETE');await refreshBilling();}));}
  const grid=$('#billingPlans');grid.replaceChildren();
  for(const p of b.plans){
    const c=el('article',undefined,'billing-plan');if(p.id===b.plan.id)c.classList.add('current');
    c.append(el('h3',p.name),el('strong',p.priceRub.toLocaleString(locale)+' ₽ / мес.'),el('p',p.projects+' проектов'),el('p',formatStorage(p.storageBytes)+' хранилища'),el('p',p.filesPerProject+' файлов на проект'),el('p',p.leads+' заявок'),el('small','Портфолио, согласование, CRM и финансы'));
    if(p.id===b.plan.id)c.append(el('span','Ваш тариф','status'));
    else if(p.id==='free')c.append(el('small','Доступен после окончания платного тарифа'));
    else if(b.request?.plan===p.id)c.append(el('span','Запрос отправлен','status'));
    else c.append(button('Запросить '+p.name,async()=>{if(!await ask('Запросить '+p.name+'?','Оплата не списывается. Оператор сможет активировать тариф вручную.'))return;await api('/api/billing/request','POST',{plan:p.id});await refreshBilling();}));
    grid.append(c);
  }
}
async function refreshBilling(){const seq=++billingSeq;try{const [b,history]=await Promise.all([api('/api/billing'),api('/api/billing/history')]);if(seq!==billingSeq)return;$('#billingError').textContent='';drawBilling(b);const root=$('#billingHistory');root.replaceChildren();if(!history.length)root.append(el('p','Истории пока нет.'));for(const h of history){const row=el('article',undefined,'activity-item');row.append(el('strong',h.plan),el('small',new Date(Number(h.created)).toLocaleString(locale)),el('p',Number(h.expires)?'До '+new Date(Number(h.expires)).toLocaleString(locale):'Возврат на Free'));root.append(row);}}catch(e){if(seq===billingSeq)$('#billingError').textContent=e.message;}}
$('#billingButton').onclick=()=>{$('#billingError').textContent='';$('#billingCurrent').replaceChildren(el('p','Загрузка…'));$('#billingUsage').replaceChildren();$('#billingPlans').replaceChildren();$('#billingRequest').replaceChildren();$('#billingDialog').showModal();refreshBilling();};
$('#billingDialog').addEventListener('close',()=>{billingSeq++;});
let adminPage=1,adminSeq=0,adminSearch='',adminRequested=false,adminAction=null;
const adminLabels={plan_changed:'Изменение тарифа',sessions_revoked:'Завершение сеансов',role_grant:'Назначение администратора',role_revoke:'Отзыв роли',order_withdrawn:t('Заказ снят с публикации'),report_resolved:t('Жалоба удовлетворена'),report_dismissed:t('Жалоба отклонена'),account_blocked:t('Аккаунт заблокирован'),account_unblocked:t('Аккаунт разблокирован')};
function adminCards(stats){
  const root=$('#adminStats');root.replaceChildren();
  const m=stats.moderation,queue=$('#adminQueue'),market=$('#adminMarketStats');queue.replaceChildren();market.replaceChildren();
  for(const [label,n,fn] of [['Жалобы на рассмотрении',m.reports,()=>$('#adminReportsButton').click()],['Открытые обращения',m.support,()=>$('#adminSupportButton').click()],['Запросы тарифа',stats.requests,()=>{$('#adminRequested').checked=true;$('#adminSearchForm').requestSubmit();$('#adminAccounts').scrollIntoView();}]]){const card=button('',fn,'ghost admin-queue-card');card.append(el('small',t(label)),el('strong',String(n)),el('span',t('Открыть')+' ↗'));queue.append(card);}
  for(const [label,n] of [['Открытые заказы',m.orders.open],['В работе',m.orders.active],['Завершённые',m.orders.completed],['Отменённые',m.orders.cancelled],['Доступные специалисты',m.specialists],['Публичные портфолио',m.portfolios],['Заблокированные аккаунты',m.blocked]]){const card=el('article',undefined,'crm-stat');card.append(el('small',t(label)),el('strong',String(n)));market.append(card);}
  for(const [label,value,detail] of [['Аккаунты',stats.users,'Всего'],['Регистрации',stats.registered30d,'За последние 30 дней'],['Free',stats.free,'Аккаунты'],['Pro',stats.pro,'Активные тарифы'],['Business',stats.business,'Активные тарифы'],['Запросы',stats.requests,'Ожидают рассмотрения'],['Проекты',stats.projects,'Всего'],['Файлы',stats.files,'С версиями'],['Хранилище',formatStorage(stats.storageBytes),'Учтённые файлы и обложки'],['Стоимость подписок',stats.nominalMonthlyRub.toLocaleString(locale)+' ₽','По месячным ценам; не выручка']]){
    const card=el('article',undefined,'crm-stat');card.append(el('small',label),el('strong',String(value)),el('p',detail));root.append(card);
  }
  $('#adminLegacy').textContent=stats.legacyRegistrations?'Аккаунтов без сохранённой даты регистрации: '+stats.legacyRegistrations+'. Они не включены в показатель за 30 дней.':'';
}
function adminRenderUsers(data){
  $('#adminTotal').textContent='Найдено: '+data.total;$('#adminPage').textContent='Страница '+data.page+' из '+Math.max(1,Math.ceil(data.total/30));$('#adminPrev').disabled=data.page<=1;$('#adminNext').disabled=data.page*30>=data.total;
  const root=$('#adminUsers');root.replaceChildren();if(!data.items.length)root.append(el('p','Нет пользователей по этому запросу.'));
  for(const u of data.items){
    const row=el('article',undefined,'admin-user'),who=el('div'),plan=el('div'),actions=el('div',undefined,'actions');
    who.append(el('strong',u.email),el('small',u.registeredAt?'Регистрация: '+new Date(u.registeredAt).toLocaleDateString(locale):'Дата регистрации неизвестна'));
    if(u.name)who.append(el('small',u.name+(u.specialty?' · '+marketLabel(u.specialty):'')));if(u.blocked)who.append(el('span',t('Заблокирован'),'status'));if(u.isAdmin)who.append(el('span','Администратор','status'));
    plan.append(el('strong',u.plan.name),el('small',u.plan.expires?'До '+new Date(u.plan.expires).toLocaleString(locale):'Без срока'),el('small','Проектов: '+u.projects));
    if(u.requestedPlan)plan.append(el('span','Запрос: '+u.requestedPlan,'status'));
    actions.append(button(t('Изменить тариф'),()=>openAdminAction(u,'plan')));
    if(!u.isAdmin)actions.append(button(u.blocked?'Разблокировать':'Заблокировать',()=>openAdminAction(u,'block')),button('Завершить сеансы',()=>openAdminAction(u,'sessions')));
    row.append(who,plan,actions);root.append(row);
  }
}
function adminRenderAudit(items){const root=$('#adminAudit');root.replaceChildren();if(!items.length)root.append(el('p','Действий пока нет.'));for(const item of items){const row=el('article',undefined,'activity-item');row.append(el('strong',adminLabels[item.action]||item.action),el('p',item.actor+' → '+item.target),el('p',item.detail),el('small',new Date(Number(item.created)).toLocaleString(locale)));root.append(row);}}
async function loadAdmin(){
  const seq=++adminSeq;
  try{const [stats,users,events,promos]=await Promise.all([api('/api/admin/overview'),api('/api/admin/users?q='+encodeURIComponent(adminSearch)+'&page='+adminPage+'&requested='+(adminRequested?'1':'0')+'&state='+encodeURIComponent($('#adminUserState').value)),api('/api/admin/audit'),api('/api/admin/promos')]);if(seq!==adminSeq)return;renderPromos(promos);adminCards(stats);adminRenderUsers(users);adminRenderAudit(events);$('#adminError').textContent='';loadAdminOrders();}
  catch(e){if(seq!==adminSeq)return;$('#adminError').textContent=e.message;$('#adminUsers').replaceChildren();$('#adminAudit').replaceChildren();$('#adminStats').replaceChildren();$('#adminPromos').replaceChildren();if(e.status===403||e.status===401){adminAllowed=false;$('#adminButton').hidden=true;}}
}

let adminOrderPage=1,adminOrderSeq=0,adminOrderId=null;
async function loadAdminOrders(){
 const seq=++adminOrderSeq,f=$('#adminOrderSearch').elements;
 try{const data=await api('/api/admin/orders?'+new URLSearchParams({q:f.q.value.trim(),status:f.status.value,page:String(adminOrderPage)}));if(seq!==adminOrderSeq||currentScreen!=='adminPanel')return;
 const root=$('#adminOrders');root.replaceChildren();$('#adminOrderError').textContent='';$('#adminOrderTotal').textContent=t('Найдено')+': '+data.total;$('#adminOrderPage').textContent=t('Страница')+' '+data.page+' / '+Math.max(1,Math.ceil(data.total/30));$('#adminOrderPrev').disabled=data.page<=1;$('#adminOrderNext').disabled=data.page*30>=data.total;
 for(const o of data.items){const row=el('article',undefined,'admin-order-row'),info=el('div'),meta=el('div');info.append(el('strong',o.title),el('small',marketLabel(o.specialty)+' · '+marketLabel(o.task)),el('small',o.customer+(o.specialist?' → '+o.specialist:'')));meta.append(orderStatus(o.status),el('strong',money(o.budget,o.currency)),el('small',t('Отклики')+': '+o.offers));row.append(info,meta,button(t('Подробнее'),()=>openAdminOrder(o.id)));root.append(row);}
 if(!data.items.length)root.append(el('p',t('Заказы не найдены.')));
 }catch(e){if(seq===adminOrderSeq){$('#adminOrderError').textContent=e.message;$('#adminOrders').replaceChildren();}}
}
async function openAdminOrder(id){
 const data=await api('/api/admin/orders/'+id);adminOrderId=id;const root=$('#adminOrderDetail');root.replaceChildren(orderStatus(data.status),el('p',data.customer+(data.specialist?' → '+data.specialist:'')),el('strong',money(data.budget,data.currency)),el('p',data.description,'market-description'),el('small',t('Жалобы')+': '+data.reports.length));$('#adminOrderTitle').textContent=data.title;$('#adminWithdrawForm').reset();$('#adminWithdrawForm').hidden=data.status!=='open';$('#adminOrderDetailError').textContent='';if(!$('#adminOrderDialog').open)$('#adminOrderDialog').showModal();
}
$('#adminOrderSearch').onsubmit=e=>{e.preventDefault();adminOrderPage=1;loadAdminOrders();};
$('#adminOrderPrev').onclick=()=>{adminOrderPage=Math.max(1,adminOrderPage-1);loadAdminOrders();};
$('#adminOrderNext').onclick=()=>{adminOrderPage++;loadAdminOrders();};
$('#adminOrderDialog').addEventListener('close',()=>{$('#adminWithdrawForm').reset();adminOrderId=null;});
$('#adminWithdrawForm').onsubmit=async e=>{e.preventDefault();const id=adminOrderId;if(!id)return;const f=e.target.elements,b=e.submitter;b.disabled=true;try{await api('/api/admin/orders/'+id+'/withdraw','POST',{reason:f.reason.value,password:f.password.value});$('#adminOrderDialog').close();await loadAdmin();notice(t('Заказ снят с публикации'));}catch(e){$('#adminOrderDetailError').textContent=e.message;}finally{f.password.value='';b.disabled=false;}};
$('#adminButton').onclick=async()=>{if(!$('#portfolioEditor').hidden&&portfolioDirty&&!await ask('Открыть администрирование?','Несохранённые изменения портфолио будут потеряны.'))return;show('adminPanel');await loadAdmin();};
$('#adminBack').onclick=()=>dashboard().catch(e=>notice(e.message));$('#adminRefresh').onclick=loadAdmin;
$('#adminSearchForm').onsubmit=e=>{e.preventDefault();adminSearch=$('#adminSearch').value.trim();adminRequested=$('#adminRequested').checked;adminPage=1;loadAdmin();};
$('#adminPrev').onclick=()=>{adminPage=Math.max(1,adminPage-1);loadAdmin();};$('#adminNext').onclick=()=>{adminPage++;loadAdmin();};
function updateAdminDays(){const f=$('#adminActionForm'),active=adminAction?.kind==='plan'&&f.elements.plan.value!=='free';$('#adminDaysLabel').hidden=!active;f.elements.days.disabled=!active;f.elements.days.required=active;}
function openAdminAction(u,kind){adminAction={u,kind};const f=$('#adminActionForm');f.reset();$('#adminActionTitle').textContent=kind==='plan'?'Изменить тариф':kind==='block'?(u.blocked?'Разблокировать аккаунт':'Заблокировать аккаунт'):'Завершить все сеансы';$('#adminTarget').textContent=u.email;$('#adminPlanFields').hidden=kind!=='plan';$('#adminBlockReason').hidden=kind!=='block';f.elements.reason.required=kind==='block';f.elements.plan.value=u.requestedPlan||u.plan.id;$('#adminActionHint').textContent=kind==='plan'?'Срок заменяется новым сроком от текущей даты. Оплата не списывается.':kind==='block'?'Доступ, объявления, портфолио и ссылки будут скрыты при блокировке. Данные сохраняются.':'Все текущие входы будут завершены. Пользователь сможет войти снова; клиентские ссылки не отзываются.';$('#adminActionError').textContent='';updateAdminDays();$('#adminActionDialog').showModal();}
$('#adminActionForm').elements.plan.onchange=updateAdminDays;
$('#adminActionDialog').addEventListener('close',()=>{$('#adminActionForm').elements.password.value='';adminAction=null;});
$('#adminActionForm').onsubmit=async e=>{e.preventDefault();const action=adminAction;if(!action)return;const b=e.submitter,f=e.target.elements;b.disabled=true;$('#adminActionError').textContent='';try{await api('/api/admin/users/'+action.u.id+'/'+action.kind,'POST',{password:f.password.value,plan:f.plan.value,days:Number(f.days.value),blocked:!action.u.blocked,reason:f.reason.value});$('#adminActionDialog').close();await loadAdmin();notice('Действие выполнено');}catch(e){$('#adminActionError').textContent=e.message;}finally{f.password.value='';b.disabled=false;}};
$('#promoRedeem').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api('/api/billing/redeem','POST',{code:e.target.elements.code.value});e.target.reset();await refreshBilling();notice('Тариф активирован');}catch(e){$('#billingError').textContent=e.message;}finally{b.disabled=false;}};
let promoDisable=null;
function renderPromos(items){const root=$('#adminPromos');root.replaceChildren();if(!items.length)root.append(el('p','Промокодов пока нет.'));for(const c of items){const row=el('article',undefined,'admin-user'),a=el('div'),b=el('div');a.append(el('strong',c.label),el('small',c.plan+' · '+c.days+' дней'));b.append(el('strong',c.used+' / '+c.max_uses),el('small','До '+new Date(Number(c.expires)).toLocaleDateString(locale)));row.append(a,b,Number(c.disabled)?el('span','Отключён','status'):button('Отключить',()=>openPromo(c)));root.append(row);}}
function openPromo(c=null){promoDisable=c;const f=$('#promoForm');f.reset();f.hidden=false;$('#promoResult').hidden=true;$('#promoSecret').value='';$('#promoFields').hidden=!!c;for(const n of $('#promoFields').querySelectorAll('input,select'))n.disabled=!!c;$('#promoTitle').textContent=c?'Отключить '+c.label:'Создать промокод';$('#promoError').textContent='';$('#promoDialog').showModal();}
$('#newPromo').onclick=()=>openPromo();
$('#promoForm').onsubmit=async e=>{e.preventDefault();const f=e.target.elements,b=e.submitter;b.disabled=true;try{const result=await api(promoDisable?'/api/admin/promos/'+promoDisable.id+'/disable':'/api/admin/promos','POST',{password:f.password.value,label:f.label.value,plan:f.plan.value,days:Number(f.days.value),maxUses:Number(f.maxUses.value),validDays:Number(f.validDays.value)});if(promoDisable)$('#promoDialog').close();else{e.target.hidden=true;$('#promoSecret').value=result.code;$('#promoResult').hidden=false;}await loadAdmin();}catch(e){$('#promoError').textContent=e.message;}finally{f.password.value='';b.disabled=false;}};
$('#promoDialog').addEventListener('close',()=>{$('#promoSecret').value='';$('#promoForm').elements.password.value='';});
$('#copyPromo').onclick=async()=>{try{await navigator.clipboard.writeText($('#promoSecret').value);notice('Код скопирован');}catch{ $('#promoSecret').select();notice('Скопируйте выделенный код вручную');}};
let supportAdminMode=false,supportCurrent=null,supportSeq=0;
function supportPath(){return supportAdminMode?'/api/admin/support':'/api/support';}
async function loadSupport(){const seq=++supportSeq;try{const items=await api(supportPath()+(supportAdminMode&&$('#supportClosed').checked?'?closed=1':''));if(seq!==supportSeq)return;const root=$('#supportList');root.replaceChildren();if(!items.length)root.append(el('p','Обращений нет.'));for(const t of items){const card=el('article',undefined,'activity-item');card.append(el('strong',t.subject),el('small',(t.email?t.email+' · ':'')+(t.status==='open'?'Открыто':'Закрыто')),button('Открыть',()=>loadThread(t.id)));root.append(card);}$('#supportError').textContent='';}catch(e){if(seq===supportSeq)$('#supportError').textContent=e.message;}}
async function loadThread(id){try{const t=await api(supportPath()+'/'+id);if(!$('#supportDialog').open)return;drawThread(t);}catch(e){$('#supportError').textContent=e.message;}}
function drawThread(t){supportCurrent=t;$('#supportThread').hidden=false;$('#supportSubject').textContent=t.subject;$('#supportStatus').textContent=t.status==='open'?'Открыто':'Закрыто';const root=$('#supportMessages');root.replaceChildren();for(const m of t.messages){const card=el('article',undefined,'activity-item');card.append(el('strong',m.actor==='support'?'Поддержка':'Пользователь'),el('p',m.message),el('small',new Date(Number(m.created)).toLocaleString(locale)));root.append(card);}$('#supportReply').hidden=t.status==='closed';$('#supportToggle').textContent=t.status==='open'?'Закрыть обращение':'Открыть снова';}
function openSupport(mode){supportAdminMode=mode;supportCurrent=null;$('#supportTitle').textContent=mode?'Обращения пользователей':'Поддержка';$('#supportClosedLabel').hidden=!mode;$('#supportClosed').checked=false;$('#supportCreate').hidden=mode;$('#supportCreate').reset();$('#supportReply').reset();$('#supportThread').hidden=true;$('#supportMessages').replaceChildren();$('#supportList').replaceChildren();$('#supportError').textContent='';$('#supportDialog').showModal();loadSupport();}
$('#supportButton').onclick=()=>openSupport(false);$('#adminSupportButton').onclick=()=>openSupport(true);
$('#supportReload').onclick=async()=>{await loadSupport();if(supportCurrent)await loadThread(supportCurrent.id);};$('#supportClosed').onchange=()=>{supportCurrent=null;$('#supportThread').hidden=true;loadSupport();};
$('#supportCreate').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const t=await api('/api/support','POST',Object.fromEntries(new FormData(e.target)));e.target.reset();drawThread(t);await loadSupport();}catch(e){$('#supportError').textContent=e.message;}finally{b.disabled=false;}};
$('#supportReply').onsubmit=async e=>{e.preventDefault();if(!supportCurrent)return;const b=e.submitter;b.disabled=true;try{const t=await api(supportPath()+'/'+supportCurrent.id,'POST',{message:e.target.elements.message.value});e.target.reset();drawThread(t);await loadSupport();}catch(e){$('#supportError').textContent=e.message;}finally{b.disabled=false;}};
$('#supportToggle').onclick=async()=>{if(!supportCurrent)return;try{drawThread(await api(supportPath()+'/'+supportCurrent.id,'POST',{status:supportCurrent.status==='open'?'closed':'open'}));await loadSupport();}catch(e){$('#supportError').textContent=e.message;}};
$('#supportDialog').addEventListener('close',()=>{supportSeq++;supportCurrent=null;$('#supportMessages').replaceChildren();});
$('#workspaceHome').onclick=async()=>{if(currentScreen==='dashboard'){refreshRoleHome();return;}if(!$('#portfolioEditor').hidden&&portfolioDirty&&!await ask('Вернуться к проектам?','Несохранённые изменения будут потеряны.'))return;await dashboard().catch(e=>notice(e.message));};
$('#footerSupport').onclick=()=>openSupport(false);
async function landingPricing(){const root=$('#landingPlans');try{const plans=await api('/api/plans');root.replaceChildren();for(const p of plans){const card=el('article',undefined,'landing-price');card.dataset.plan=p.id;card.append(el('span',p.id==='free'?t('ДЛЯ НАЧАЛА'):p.id==='pro'?t('ДЛЯ ФРИЛАНСЕРОВ'):t('ДЛЯ ПРОФЕССИОНАЛОВ'),'eyebrow'),el('h3',p.name),el('strong',p.priceRub.toLocaleString(locale)+' ₽'),el('small',t('в месяц')));const list=el('ul');for(const text of [p.projects+(language!=='ru'?' projects':' проектов'),formatStorage(p.storageBytes)+(language!=='ru'?' storage':' хранилища'),p.filesPerProject+(language!=='ru'?' files per project':' файлов на проект'),p.leads+(language!=='ru'?' leads':' заявок'),t('Портфолио, CRM и согласование')])list.append(el('li',text));card.append(list,button(p.id==='free'?t('Начать бесплатно'):t('Создать аккаунт'),()=>auth('register'),p.id==='pro'?'':'ghost'));root.append(card);}}catch(e){root.replaceChildren(el('p',t('Тарифы временно недоступны.')));}}
const smartLabels={match:t('Подходящий заказ'),digest:t('Ежедневная подборка'),deadline:t('Приближается дедлайн'),lead:t('Заявка из портфолио'),shared_comment:t('Новое замечание'),shared_approved:'Работа согласована',shared_changes:t('Запрошены правки')};
async function renderSmartNotices(seq){const data=await api('/api/notifications');if(seq!==marketSeq)return;$('#smartUnread').textContent=data.unread||'';const n=$('#smartNotices');n.replaceChildren(button(t('Настроить подборку и уведомления'),openNotificationSettings),button(t('Отметить прочитанными'),async()=>{await api('/api/notifications/read','POST');await loadMarket();}));for(const r of data.items){const c=el('article',undefined,'activity-item');c.append(el('strong',smartLabels[r.kind]||r.kind),el('small',new Date(r.created).toLocaleString(locale)));if(!r.seen)c.append(el('span','Новое','status'));if(r.kind==='digest'){c.append(el('p','Подходящих открытых заказов: '+r.quantity),button(t('К заказам'),()=>marketSetView('all')));}else if(['match','deadline'].includes(r.kind))c.append(button(t('Открыть заказ'),()=>marketDetail(r.ref).catch(e=>notice(e.message))));else if(r.kind==='lead')c.append(button(t('Открыть CRM'),()=>openCrm().catch(e=>notice(e.message))));else c.append(button(t('К проектам'),()=>dashboard().catch(e=>notice(e.message))));n.append(c);}if(!data.items.length)n.append(el('p',t('Новых подборок и событий пока нет.')));}
let notificationMeta=null;
function notificationTasks(){const f=$('#notificationSettingsForm').elements;marketSelect(f.task,notificationMeta?.categories[f.specialty.value]||[],true);f.task.options[0].textContent=t('Все задачи');}
$('#notificationSettingsForm').elements.specialty.onchange=notificationTasks;
$('#notificationSettingsForm').elements.match.onchange=e=>{$('#notificationFilters').hidden=e.target.value==='off';};
async function openNotificationSettings(){try{const [s,meta]=await Promise.all([api('/api/account/notifications'),api('/api/market/rules')]);notificationMeta=meta;const f=$('#notificationSettingsForm').elements;marketSelect(f.specialty,Object.keys(meta.categories),true);f.specialty.value=s.specialty;notificationTasks();f.task.value=s.task;for(const k of ['telegram','orders','messages','feedback','leads','reminders'])f[k].checked=s[k];for(const k of ['match','currency'])f[k].value=s[k];for(const k of ['minimum','maximum'])f[k].value=s[k]/100;$('#notificationFilters').hidden=s.match==='off';$('#notificationSettingsError').textContent='';$('#notificationSettingsDialog').showModal();}catch(e){notice(e.message);}}
$('#notificationSettingsButton').onclick=openNotificationSettings;
$('#notificationSettingsForm').onsubmit=async e=>{e.preventDefault();const f=e.target.elements,b=e.submitter;b.disabled=true;try{const s={};for(const k of ['telegram','orders','messages','feedback','leads','reminders'])s[k]=f[k].checked;for(const k of ['match','specialty','task','currency'])s[k]=f[k].value;for(const k of ['minimum','maximum'])s[k]=minor(f[k].value);await api('/api/account/notifications','PUT',s);$('#notificationSettingsDialog').close();notice(t('Настройки уведомлений сохранены'));}catch(e){$('#notificationSettingsError').textContent=e.message;}finally{b.disabled=false;}};
async function refreshSmartCount(){if($('#marketPanel').hidden||document.hidden)return;try{const r=await api('/api/notifications');$('#smartUnread').textContent=r.unread||'';}catch{}}
setInterval(refreshSmartCount,30000);
async function refreshTelegram(){try{const r=await api('/api/account/telegram');$('#telegramStatus').textContent=r.linked?'Telegram подключён':r.enabled?'Telegram не подключён':'Бот пока не настроен';$('#telegramConnect').hidden=!r.enabled||r.linked;$('#telegramDisconnect').hidden=!r.linked;if(r.linked){$('#telegramLink').hidden=true;$('#telegramLink').removeAttribute('href');}}catch(e){$('#telegramStatus').textContent=e.message;}}
$('#telegramConnect').onclick=async()=>{try{const r=await api('/api/account/telegram','POST');$('#telegramLink').href=r.link;$('#telegramLink').hidden=false;$('#telegramStatus').textContent='Откройте ссылку и нажмите Start. Она действует 10 минут.';}catch(e){$('#telegramStatus').textContent=e.message;}};
$('#telegramDisconnect').onclick=async()=>{try{await api('/api/account/telegram','DELETE');$('#telegramLink').hidden=true;$('#telegramLink').removeAttribute('href');await refreshTelegram();}catch(e){$('#telegramStatus').textContent=e.message;}};
async function refreshAccount(){refreshTelegram();try{const b=await api('/api/account/sessions');$('#sessionCount').textContent='Активных сеансов: '+b.count;$('#logoutOthers').disabled=b.count<=1;$('#accountError').textContent='';}catch(e){$('#accountError').textContent=e.message;}}
$('#accountButton').onclick=()=>{$('#accountEmail').textContent=accountEmail;updateEmailState();$('#verifyStatus').textContent='';$('#passwordForm').reset();$('#passwordError').textContent='';$('#accountDialog').showModal();refreshAccount();};
$('#accountDialog').addEventListener('close',()=>{$('#passwordForm').reset();$('#telegramLink').hidden=true;$('#telegramLink').removeAttribute('href');});
$('#passwordForm').onsubmit=async e=>{e.preventDefault();const f=e.target.elements,b=e.submitter;b.disabled=true;$('#passwordError').textContent='';try{if(f.next.value!==f.confirm.value)throw Error(t('Новые пароли не совпадают'));await api('/api/account/password','POST',{current:f.current.value,next:f.next.value});e.target.reset();location.href='/';}catch(e){$('#passwordError').textContent=e.message;}finally{f.current.value='';b.disabled=false;}};
$('#logoutOthers').onclick=async()=>{if(!await ask('Завершить остальные сеансы?','Вы останетесь в текущем аккаунте, на других устройствах потребуется войти заново.'))return;try{await api('/api/account/sessions','DELETE');await refreshAccount();notice('Остальные сеансы завершены');}catch(e){$('#accountError').textContent=e.message;}};
function updateEmailState(){
  $('#verifyBanner').hidden=!emailEnabled||emailVerified;
  $('#verifyEmail').hidden=!emailEnabled||emailVerified;
  $('#emailStatus').textContent=emailVerified?t('✓ Электронная почта подтверждена'):emailEnabled?t('Электронная почта не подтверждена'):t('Подтверждение email пока не настроено');
  $('#emailStatus').classList.toggle('email-verified',emailVerified);
  $('#forgotPassword').hidden=authMode!=='login'||!emailEnabled;
}
async function requestVerify(b){b.disabled=true;try{await api('/api/account/verify/request','POST');$('#verifyStatus').textContent=t('Письмо отправлено. Проверьте почту и папку «Спам».');notice(t('Письмо подтверждения отправлено'));}catch(e){$('#verifyStatus').textContent=e.message;notice(e.message);}finally{b.disabled=false;}}
$('#verifyBannerSend').onclick=e=>requestVerify(e.currentTarget);$('#verifyEmail').onclick=e=>requestVerify(e.currentTarget);
function openRecovery(mode){
  const d=$('#recoveryDialog');$('#recoveryForm').hidden=mode!=='request';$('#resetForm').hidden=mode!=='reset';$('#confirmEmailLink').hidden=mode!=='verify';$('#recoveryLogin').hidden=true;$('#recoveryResult').textContent='';$('#recoveryError').textContent='';
  $('#recoveryTitle').textContent=mode==='verify'?t('Подтверждение email'):mode==='reset'?t('Новый пароль'):t('Восстановление доступа');
  $('#recoveryDescription').textContent=mode==='verify'?t('Подтвердите, что эта почта принадлежит вам.'):mode==='reset'?t('Придумайте новый пароль из 12–128 символов. Старые сеансы будут завершены.'):t('Укажите подтверждённый email аккаунта. Если восстановление доступно, вы получите письмо.');
  $('#recoveryForm').reset();$('#resetForm').reset();if(mode==='request')$('#recoveryForm').elements.email.value=$('#authForm').elements.email.value;if(!d.open)d.showModal();
}
$('#forgotPassword').onclick=()=>openRecovery('request');
$('#recoveryForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('#recoveryError').textContent='';try{await api('/api/auth/recovery','POST',{email:e.target.elements.email.value});e.target.hidden=true;$('#recoveryResult').textContent=t('Если адрес подтверждён и восстановление доступно, письмо будет отправлено. Проверьте почту и папку «Спам».');$('#recoveryLogin').hidden=false;}catch(e){$('#recoveryError').textContent=e.message;}finally{b.disabled=false;}};
$('#resetForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter,f=e.target.elements;b.disabled=true;$('#recoveryError').textContent='';try{if(f.password.value!==f.confirm.value)throw Error(t('Пароли не совпадают'));await api('/api/auth/reset','POST',{token:recoveryToken,password:f.password.value});recoveryToken=null;e.target.reset();e.target.hidden=true;$('#recoveryResult').textContent=t('Пароль изменён. Войдите с новым паролем.');$('#recoveryLogin').hidden=false;}catch(e){$('#recoveryError').textContent=e.message;}finally{b.disabled=false;}};
$('#confirmEmailLink').onclick=async e=>{const b=e.currentTarget;b.disabled=true;$('#recoveryError').textContent='';try{await api('/api/auth/verify','POST',{token:recoveryToken});recoveryToken=null;b.hidden=true;$('#recoveryResult').textContent=t('Почта подтверждена. Теперь можно пользоваться восстановлением доступа.');$('#recoveryLogin').hidden=false;}catch(e){$('#recoveryError').textContent=e.message;}finally{b.disabled=false;}};
$('#recoveryLogin').onclick=()=>{location.href='/';};
$('#recoveryDialog').addEventListener('close',()=>{$('#resetForm').reset();if(recoveryToken){recoveryToken=null;}if(!$('#recoveryLogin').hidden&&currentScreen==='dashboard')dashboard().catch(e=>notice(e.message));});

// Marketplace UI uses only explicit labels and textContent for user content.
let profileLibrary=[],inviteWorker=null;
const profileLanguageNames={ru:'Русский',en:'English',de:'Deutsch',fr:'Français',es:'Español',it:'Italiano',pt:'Português',zh:'中文',ja:'日本語',ko:'한국어',tr:'Türkçe',ar:'العربية'},availabilityNames={available:t('Принимает заказы'),busy:t('Занят(а)'),offline:t('Не принимает заказы')};
let marketMeta=null,marketView='all',marketSeq=0,marketPhotoIds=[],marketBusy=false,marketPage=1,chatCurrent=null,chatSeq=0,chatBusy=false,reportTarget=null,adminReportId=null;
const marketNames={design:t('Дизайн'),development:t('Разработка'),photo:t('Фото'),video:t('Видео'),writing:t('Тексты'),other:t('Другое'),logo:t('Логотип'),branding:t('Брендинг'),illustration:t('Иллюстрация'),presentation:t('Презентация'),uiux:'UI/UX',website:t('Сайт'),webapp:t('Веб-приложение'),automation:t('Автоматизация'),fix:t('Доработка'),shoot:t('Фотосъёмка'),retouch:t('Ретушь'),editing:t('Монтаж'),motion:t('Моушн-дизайн'),copy:t('Копирайтинг'),translation:t('Перевод'),open:t('Открыт'),active:t('В работе'),completed:t('Завершён'),cancelled:t('Отменён'),offer:t('Новый отклик'),assigned:t('Вы выбраны исполнителем'),complete:t('Заказ завершён'),review:t('Новый отзыв'),message:t('Новое сообщение'),invited:t('Приглашение в заказ'),workspace_review:t('Работы доступны для согласования'),plan_submitted:t('Этап отправлен на проверку'),plan_approved:t('Этап согласован'),plan_changes:t('Запрошены правки этапа'),moderation_withdrawn:t('Заказ снят с публикации модератором')};
const marketLabel=k=>Object.hasOwn(serviceLabels,k)?t(serviceLabels[k]):marketNames[k]||k;
function orderStatus(value){const node=el('span',marketLabel(value),'status');node.dataset.status=value;return node;}
function marketSelect(s,keys,blank=false){s.replaceChildren();if(blank){const o=el('option',t('Все специализации'));o.value='';s.append(o);}for(const k of keys){const o=el('option',marketLabel(k));o.value=k;s.append(o);}}
async function marketInit(){if(!marketMeta)marketMeta=await api('/api/market/rules');const keys=Object.keys(marketMeta.categories);marketSelect($('#marketSearch').elements.specialty,keys,true);marketSelect($('#marketProfileForm').elements.specialty,keys);marketSelect($('#marketOrderForm').elements.specialty,keys,true);$('#marketOrderForm').elements.specialty.options[0].textContent=t('Выберите вариант');marketTasks();marketFilterTasks();}
function marketFilterTasks(){const f=$('#marketSearch').elements;marketSelect(f.task,marketMeta?.categories[f.specialty.value]||[],true);f.task.options[0].textContent=t('Все задачи');}
$('#marketSearch').elements.specialty.onchange=marketFilterTasks;
function marketTasks(){const f=$('#marketOrderForm').elements;marketSelect(f.task,marketMeta.categories[f.specialty.value]||[],true);f.task.options[0].textContent=t('Выберите вариант');}
$('#marketOrderForm').elements.specialty.onchange=marketTasks;

let orderStep=0, briefTask='', briefIndex=0;
const orderHeadings=['С чем вам помочь?','Какая услуга нужна?','Уточним детали','Расскажите о задаче','Когда и за сколько?','Проверьте заказ'];
const orderForm=$('#marketOrderForm');
function orderChoices(root,select,keys,onSelect){
 root.replaceChildren();
 for(const key of keys){
  const b=el('button',marketLabel(key),'ghost wizard-choice');b.type='button';b.setAttribute('aria-pressed',String(select.value===key));
  b.onclick=()=>{const changed=select.value!==key;select.value=key;onSelect(changed);};root.append(b);
 }
}
function drawOrderChoices(){
 const f=orderForm.elements;
 orderChoices($('#orderCategories'),f.specialty,Object.keys(marketMeta.categories),changed=>{if(changed){marketTasks();briefTask='';briefIndex=0;}drawOrderChoices();orderMove(1);});
 orderChoices($('#orderTasks'),f.task,marketMeta.categories[f.specialty.value]||[],()=>{if(briefTask!==f.task.value){briefTask='';briefIndex=0;}drawOrderChoices();orderMove(2,0);});
}
function drawOrderBrief(){
 const task=orderForm.elements.task.value;if(briefTask===task)return;briefTask=task;
 const root=$('#orderBrief');root.replaceChildren();
 for(const [index,spec] of (briefQuestions[task]||briefQuestions.other).entries()){
  const label=el('label',t(spec.label),'brief-question');label.dataset.briefIndex=String(index);let input;
  if(spec.options){input=el('select');const opt=el('option',t('Пока не определились'));opt.value='';input.append(opt);for(const option of spec.options){const o=el('option',t(option));o.value=option;input.append(o);}}
  else {input=el('input');input.type=spec.number?'number':'text';if(spec.number){input.min=String(spec.min);input.max=String(spec.max);input.step='1';}else{input.maxLength=180;input.placeholder=t(spec.placeholder);}}
  input.name='brief_'+index;input.dataset.briefLabel=spec.label;label.append(input);root.append(label);
 }
}
function briefLines(){return $$('#orderBrief [data-brief-label]').filter(x=>x.value.trim()).map(x=>t(x.dataset.briefLabel)+': '+(x.tagName==='SELECT'?t(x.value.trim()):x.value.trim()));}
function orderDescription(){const detail=briefLines();return orderForm.elements.description.value.trim()+(detail.length?'\n\n'+t('Детали задачи')+':\n'+detail.join('\n'):'');}
const legalLabels={unknown:'Не указан',person:'Физлицо',npd:'Самозанятый',ip:'ИП',ip_npd:'ИП на НПД',company:'Компания',any:'Не имеет значения',business:'ИП, самозанятый или компания'};
function legalLabel(key){return t(legalLabels[key]||legalLabels.unknown);}
function orderSummary(){
 const f=orderForm.elements,root=$('#orderSummary');root.replaceChildren();
 root.append(el('strong',f.title.value),el('p',marketLabel(f.specialty.value)+' / '+marketLabel(f.task.value)),el('p',f.description.value));
 for(const line of briefLines())root.append(el('small',line));
 root.append(el('strong',f.budget.value+' '+f.currency.value+' · '+f.deadline.value),el('small',t('Статус исполнителя')+': '+legalLabel(f.legal_requirement.value)));
}
function orderMove(next,question=0){
 orderStep=Math.max(0,Math.min(5,next));$('#marketOrderError').textContent='';
 const specs=briefQuestions[orderForm.elements.task.value]||briefQuestions.other;
 if(orderStep===2){drawOrderBrief();briefIndex=Math.max(0,Math.min(specs.length-1,question));for(const label of $$('#orderBrief .brief-question'))label.hidden=Number(label.dataset.briefIndex)!==briefIndex;}if(orderStep===5)orderSummary();
 for(const section of $$('[data-order-step]'))section.hidden=Number(section.dataset.orderStep)!==orderStep;
 $('#orderWizardTitle').textContent=t(orderStep===2?specs[briefIndex].label:orderHeadings[orderStep]);const total=5+specs.length,position=orderStep<2?orderStep+1:orderStep===2?3+briefIndex:orderStep+specs.length;$('#orderProgress').max=total;$('#orderProgress').value=position;$('#orderStepLabel').textContent=position+' / '+total;
 $('#orderBack').hidden=orderStep===0;$('#orderNext').hidden=orderStep===5;$('#orderPublish').hidden=orderStep!==5;
 const dialog=$('#marketOrderDialog');dialog.scrollTop=0;
 if(dialog.open){$('#orderWizardTitle').tabIndex=-1;$('#orderWizardTitle').focus({preventScroll:true});}
}
function validOrderStep(step,allQuestions=false){
 const section=$('[data-order-step="'+step+'"]');
 for(const field of section.querySelectorAll('input,select,textarea'))if((step!==2||allQuestions||Number(field.closest('.brief-question')?.dataset.briefIndex)===briefIndex)&&!field.checkValidity()){if(field.offsetWidth)field.reportValidity();else $('#marketOrderError').textContent=t('Выберите вариант');return false;}
 if(step===3&&(!orderForm.elements.title.value.trim()||!orderForm.elements.description.value.trim())){$('#marketOrderError').textContent=t('Заполните название и описание');return false;}
 if(step===4){try{if(minor(orderForm.elements.budget.value)<1)throw Error();}catch{$('#marketOrderError').textContent=t('Укажите корректный бюджет');return false;}}
 return true;
}
$('#orderNext').onclick=()=>{if(!validOrderStep(orderStep))return;const count=(briefQuestions[orderForm.elements.task.value]||briefQuestions.other).length;if(orderStep===2&&briefIndex<count-1)orderMove(2,briefIndex+1);else orderMove(orderStep+1);};
$('#orderBack').onclick=()=>{if(orderStep===2&&briefIndex>0)orderMove(2,briefIndex-1);else if(orderStep===3)orderMove(2,(briefQuestions[orderForm.elements.task.value]||briefQuestions.other).length-1);else orderMove(orderStep-1);};
orderForm.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input:not([type=file])')&&orderStep<5){e.preventDefault();$('#orderNext').click();}});
function resetOrderWizard(){briefTask='';briefIndex=0;orderForm.elements.specialty.value='';marketTasks();$('#orderBrief').replaceChildren();drawOrderChoices();orderMove(0);}

function marketRules(){const n=$('#marketRulesList');n.replaceChildren();for(const r of marketMeta.rules)n.append(el('li',t(r)));$('#marketRulesVersion').textContent='Версия: '+marketMeta.version;$('#marketRulesDialog').showModal();}
$('#marketRulesButton').onclick=()=>{$('#marketMore').open=false;marketRules();};$('#profileRules').onclick=marketRules;
function drawProfileMedia(){const f=$('#marketProfileForm').elements;for(const [key,root] of [['avatar',$('#marketAvatarPreview')],['cover',$('#marketCoverPreview')]]){root.replaceChildren();if(f[key].value){const img=el('img');img.src='/api/portfolio/images/'+encodeURIComponent(f[key].value);img.alt=t(key==='avatar'?'Предпросмотр аватара':'Предпросмотр обложки');root.append(img);}else root.append(el('span',t(key==='avatar'?'Аватар не выбран':'Обложка не выбрана')));}}
for(const key of ['avatar','cover'])$('#marketProfileForm').elements[key].addEventListener('change',drawProfileMedia);
for(const b of $$('[data-profile-media]'))b.onclick=()=>{const key=b.dataset.profileMedia,f=$('#marketProfileForm').elements;portfolioImages=[...profileLibrary];openPortfolioMedia('single',[f[key].value],ids=>{profileLibrary=[...portfolioImages];profileImageChoices();f[key].value=ids[0]||'';drawProfileMedia();});};
$('#portfolioMediaDialog').addEventListener('close',()=>{if($('#marketProfileDialog').open){profileLibrary=[...portfolioImages];profileImageChoices();}});
function profileImageChoices(){const f=$('#marketProfileForm').elements;for(const key of ['avatar','cover']){const select=f[key],value=select.value;select.replaceChildren();const blank=el('option','Без изображения');blank.value='';select.append(blank);for(const [i,img] of profileLibrary.entries()){const o=el('option','Изображение '+(profileLibrary.length-i));o.value=img.id;select.append(o);}select.value=value;}drawProfileMedia();}
async function marketProfile(){const [r,library]=await Promise.all([api('/api/market/profile'),api('/api/portfolio')]),f=$('#marketProfileForm');f.reset();profileLibrary=library.images;portfolioImages=[...profileLibrary];profileImageChoices();if(!r.profile&&workMode==='customer'){f.elements.specialty.value='other';f.elements.available.checked=false;}if(r.profile){f.elements.name.value=r.profile.name;f.elements.specialty.value=r.profile.specialty;f.elements.bio.value=r.profile.bio;f.elements.accept.checked=r.profile.rules_version===r.version;f.elements.available.checked=!!Number(r.profile.available);f.elements.legal_status.value=r.profile.legal_status||'unknown';}const d=r.details;for(const key of ['headline','experience','availability','currency','avatar','cover'])f.elements[key].value=d[key];f.elements.rate.value=d.rate/100;f.elements.skills.value=d.skills.join(', ');for(const o of f.elements.languages.options)o.selected=d.languages.includes(o.value);drawProfileMedia();$('#marketProfileStats').textContent='Открытий профиля: '+d.views+' (не уникальные посетители)';$('#marketProfileError').textContent='';$('#marketProfileDialog').dataset.profileMode=workMode;$('#marketProfileDialog').showModal();}
$('#marketProfileButton').onclick=()=>{resumeOrder=false;return marketProfile().catch(e=>notice(e.message));};
$('#marketProfilePreview').onclick=async()=>{try{const u=await api('/api/me'),r=await api('/api/market/profile');if(!r.profile){await marketProfile();return;}await marketPerson(u.id);}catch(e){notice(e.message);}};
$('#marketProfileDialog').addEventListener('close',()=>{resumeOrder=false;});
$('#marketProfileUpload').onclick=async()=>{const file=$('#marketProfilePhoto').files[0],b=$('#marketProfileUpload'),submit=$('#marketProfileForm button[type=submit]');if(!file)return;b.disabled=true;submit.disabled=true;try{if(file.size>5*1024**2)throw Error('Фото больше 5 МБ');const r=await request('/api/portfolio/images',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});profileLibrary.unshift(await r.json());portfolioImages=[...profileLibrary];profileImageChoices();$('#marketProfilePhoto').value='';notice('Фото добавлено в библиотеку');}catch(e){$('#marketProfileError').textContent=e.message;}finally{b.disabled=false;submit.disabled=false;}};
$('#marketProfileForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter,f=e.target.elements;b.disabled=true;try{await api('/api/market/profile','PUT',{name:f.name.value,specialty:f.specialty.value,bio:f.bio.value,accept:f.accept.checked,available:f.available.checked,...(workMode==='specialist'?{legal_status:f.legal_status.value}:{}),version:marketMeta.version,details:{headline:f.headline.value,skills:f.skills.value.split(',').map(s=>s.trim()).filter(Boolean),languages:[...f.languages.selectedOptions].map(o=>o.value),experience:Number(f.experience.value),rate:minor(f.rate.value),currency:f.currency.value,availability:f.availability.value,avatar:f.avatar.value,cover:f.cover.value}});const resume=resumeOrder;resumeOrder=false;$('#marketProfileDialog').close();notice(t('Профиль сохранён'));if(resume)await $('#marketNew').onclick();else await loadMarket();}catch(e){$('#marketProfileError').textContent=e.message;}finally{b.disabled=false;}};
function marketSetView(v){if(marketView!==v){$('#marketSearch').reset();if(marketMeta)marketFilterTasks();}if(v!=='chats'&&chatCurrent?.inline)closeInlineChat();marketView=v;$('#headerLabel').textContent=t(v==='chats'?'Сообщения':'Биржа заказов');const msg=$('#mobileMessages'),market=$('#marketButton');msg.classList.toggle('nav-current',v==='chats');market.classList.toggle('nav-current',v!=='chats');if(v==='chats'){msg.setAttribute('aria-current','page');market.removeAttribute('aria-current');}else{msg.removeAttribute('aria-current');market.setAttribute('aria-current','page');}marketPage=1;$('#marketMore').classList.toggle('is-current',['reports','notices'].includes(v));for(const b of $$('[data-market-shortcut]'))b.setAttribute('aria-pressed',String(b.dataset.marketShortcut===v));for(const b of document.querySelectorAll('[data-market-view]'))b.setAttribute('aria-pressed',String(b.dataset.marketView===v));const catalog=['all','mine','people','favorites','offers'].includes(v);$('#marketSearch').hidden=!catalog;$('#marketOrders').hidden=!catalog;$('#marketResultBar').hidden=!catalog;$('#marketOrders').classList.toggle('specialist-results',['people','favorites'].includes(v));$('#marketPages').hidden=!catalog;$('#marketNotices').hidden=v!=='notices';$('#marketChats').hidden=v!=='chats';$('#marketReports').hidden=v!=='reports';$('#marketInvitations').hidden=v!=='invitations';$('#smartNotices').hidden=v!=='smart';$('#marketOrderFilters').hidden=['people','favorites'].includes(v);$('#marketPeopleFilters').hidden=!['people','favorites'].includes(v);$('#marketStatusFilter').hidden=v!=='mine';loadMarket();}
for(const b of document.querySelectorAll('[data-market-view]'))b.onclick=()=>{marketSetView(b.dataset.marketView);$('#marketMore').open=false;};
$('#marketSearch').onsubmit=e=>{e.preventDefault();clearTimeout(marketSearchTimer);marketPage=1;loadMarket();};
let marketSearchTimer;
$('#marketSearch').elements.q.addEventListener('input',()=>{clearTimeout(marketSearchTimer);marketSearchTimer=setTimeout(()=>{marketPage=1;loadMarket();},350);});
$('#marketSearch').addEventListener('change',e=>{if(e.target.matches('select,input[type=checkbox],input[type=date]')){clearTimeout(marketSearchTimer);marketPage=1;loadMarket();}});
$('#marketReset').onclick=()=>{$('#marketSearch').reset();marketFilterTasks();marketPage=1;loadMarket();};
$('#marketClearFilters').onclick=()=>$('#marketReset').click();
$('#marketPrev').onclick=()=>{if(marketPage>1){marketPage--;loadMarket();}};
$('#marketNext').onclick=()=>{if(marketPage<100){marketPage++;loadMarket();}};
function marketPagination(rows){$('#marketPage').textContent=t('Страница')+' '+marketPage;$('#marketPrev').disabled=marketPage<=1;$('#marketNext').disabled=rows.length<30||marketPage>=100;$('#marketPages').hidden=marketPage===1&&rows.length<30;const f=$('#marketSearch').elements;const people=['people','favorites'].includes(marketView);const filtered=!!(f.q.value||f.specialty.value||(people?(f.portfolio.checked||f.availability.checked||f.legal_status.value):(f.legal_requirement.value||f.task.value||f.currency.value||f.min.value||f.max.value||f.deadline.value||f.status.value||f.sort.value!=='new')));$('#marketClearFilters').hidden=!filtered;$('#marketResultCount').textContent=t('На этой странице')+': '+rows.length;}
const reportKinds={order:t('Заказ'),profile:'Профиль',review:'Отзыв',message:t('Сообщение')},reportStates={open:t('На рассмотрении'),resolved:t('Рассмотрена'),dismissed:t('Отклонена')},reportReasons={spam:t('Спам'),fraud:t('Мошенничество'),abuse:t('Оскорбления или угрозы'),rights:t('Авторские права'),privacy:t('Приватность'),other:t('Другое')};

function specialistCard(r){
 const d=r.details,c=el('article',undefined,'market-card specialist-card'),head=el('div',undefined,'specialist-card-head');
 const avatar=el('div',undefined,'specialist-card-avatar');if(d.avatar){const img=el('img');img.src=d.avatar;img.alt='';img.loading='lazy';avatar.append(img);}else avatar.textContent=r.name.slice(0,2).toUpperCase();
 const intro=el('div',undefined,'specialist-card-intro');intro.append(el('span',marketLabel(r.specialty),'eyebrow'),el('h3',r.name),el('p',d.headline||marketLabel(r.specialty)));
 head.append(avatar,intro);
 if(!r.mine){const fav=button(r.favorite?'♥':'♡',async()=>{await api('/api/market/favorites/'+r.id,r.favorite?'DELETE':'PUT');await loadMarket();},'ghost specialist-fav');fav.setAttribute('aria-label',t(r.favorite?'Убрать из избранного':'Добавить в избранное'));fav.setAttribute('aria-pressed',String(r.favorite));head.append(fav);}
 c.append(head);
 const facts=el('div',undefined,'specialist-card-facts');if(d.availability==='available'){const state=el('span',t('Принимает заказы'),'availability-chip');state.dataset.availability='available';facts.append(state);}
 if(d.experience)facts.append(el('span',t('Опыт')+': '+d.experience+' '+t('лет')));if(r.completedCount)facts.append(el('span',t('Завершено')+': '+r.completedCount));
 if(r.rating!==null)facts.append(el('span','★ '+r.rating.toFixed(1)+' · '+r.reviewCount+' '+t('отзывов')));else facts.append(el('span',t('Нет отзывов')));
 if(r.legal_status&&r.legal_status!=='unknown')facts.append(el('span',legalLabel(r.legal_status)+' · '+t('не проверено')));c.append(facts);if(r.packageCount||r.caseCount){const proof=el('div',undefined,'tal-card-proof');if(r.caseCount)proof.append(el('span',t('Работы')+' · '+r.caseCount));if(r.packageCount)proof.append(el('span',t('Услуги')+' · '+r.packageCount));c.append(proof);}
 if(r.bio)c.append(el('p',r.bio,'specialist-card-bio'));
 if(d.skills.length)c.append(skillTags(d.skills.slice(0,4)));
 if(r.cases?.length){const gallery=el('div',undefined,'specialist-preview-strip');for(const item of r.cases){const a=el('a',undefined,'specialist-preview');a.href=item.url;a.target='_blank';a.rel='noopener';a.title=item.title;if(item.image){const img=el('img');img.src=item.image;img.alt=item.title;img.loading='lazy';a.append(img);}else a.append(el('span',item.title));gallery.append(a);}c.append(gallery);}
 const foot=el('div',undefined,'specialist-card-footer'),price=el('div');price.append(el('small',t('Стоимость от')),el('strong',d.rate?money(d.rate,d.currency):t('По договорённости')));foot.append(price,button(t('Посмотреть профиль'),()=>marketPerson(r.id),'project-primary'));c.append(foot);
 return c;
}

async function loadMarket(){const seq=++marketSeq;try{const notices=await api('/api/market/notices');if(seq!==marketSeq)return;$('#marketError').textContent='';$('#marketUnread').textContent=notices.filter(x=>!Number(x.seen)).length||'';if(marketView==='notices'){const n=$('#marketNotices');n.replaceChildren(button(t('Отметить прочитанными'),async()=>{await api('/api/market/notices/read','POST');await loadMarket();}));for(const x of notices){const c=el('article',undefined,'activity-item');c.append(el('strong',marketLabel(x.kind)),el('small',new Date(Number(x.created)).toLocaleString(locale)),button(t(x.kind==='message'?'К перепискам':x.kind==='workspace_review'?'Перейти к согласованию':'Открыть заказ'),()=>x.kind==='message'?marketSetView('chats'):x.kind==='workspace_review'?openOrderReview(x.order_id):marketDetail(x.order_id)));n.append(c);}if(!notices.length)n.append(el('p',t('Уведомлений пока нет.')));return;}
 if(marketView==='smart'){await renderSmartNotices(seq);return;}
 if(marketView==='invitations'){const rows=await api('/api/market/invitations');if(seq!==marketSeq)return;const n=$('#marketInvitations');n.replaceChildren();for(const r of rows){const c=el('article',undefined,'market-card');c.append(el('span','ПРИГЛАШЕНИЕ','eyebrow'),el('h3',r.title),el('p',r.customer_name),el('strong',money(Number(r.budget),r.currency)),button(t('Посмотреть заказ'),()=>marketDetail(r.order_id),'project-primary'),button(t('Отклонить'),async()=>{await api('/api/market/orders/'+r.order_id+'/decline-invite','POST');await loadMarket();}));n.append(c);}if(!rows.length)n.append(el('p',t('Новых приглашений нет.')));return;}
 if(marketView==='chats'){await refreshChatInbox();return;}
 if(marketView==='reports'){const rows=await api('/api/market/reports');if(seq!==marketSeq)return;const n=$('#marketReports');n.replaceChildren();for(const r of rows){const c=el('article',undefined,'activity-item');c.append(el('strong',reportKinds[r.kind]+' · '+reportReasons[r.reason]),el('span',reportStates[r.status],'status'),el('small',new Date(Number(r.created)).toLocaleString(locale)));if(r.decision)c.append(el('p',r.decision));n.append(c);}if(!rows.length)n.append(el('p',t('Жалоб пока нет.')));return;}
 const f=$('#marketSearch').elements,params=new URLSearchParams({q:f.q.value,specialty:f.specialty.value,page:String(marketPage)});
 if(['people','favorites'].includes(marketView)){params.set('favorites',marketView==='favorites'?'1':'0');params.set('legal_status',f.legal_status.value);params.set('portfolio',f.portfolio.checked?'1':'0');params.set('availability',f.availability.checked?'available':'');const rows=await api('/api/market/profiles?'+params);if(seq!==marketSeq)return;marketPagination(rows);const n=$('#marketOrders');n.replaceChildren();for(const r of rows)n.append(specialistCard(r));if(!rows.length)n.append(el('p',t('Специалисты не найдены.'),'catalog-empty'));return;}
 for(const [k,v] of Object.entries({mine:marketView==='mine'?'1':'0',role:marketView==='offers'?'specialist':workMode,offered:marketView==='offers'?'1':'',legal_requirement:f.legal_requirement.value,task:f.task.value,currency:f.currency.value,min:f.min.value.trim()?String(minor(f.min.value)):'',max:f.max.value.trim()?String(minor(f.max.value)):'',deadline:f.deadline.value,sort:f.sort.value,status:marketView==='mine'?f.status.value:''}))params.set(k,v);
 const rows=await api('/api/market/orders?'+params);if(seq!==marketSeq)return;marketPagination(rows);const n=$('#marketOrders');n.replaceChildren();for(const r of rows){const c=el('article',undefined,'market-card');const head=el('div',undefined,'market-card-head');head.append(el('span',marketLabel(r.specialty)+' / '+marketLabel(r.task),'eyebrow'),orderStatus(r.status));c.append(head,el('h3',r.title),el('p',r.description),el('strong',money(r.budget,r.currency)),el('small','До '+r.deadline+' · '+r.customer_name),el('small',t('Статус исполнителя')+': '+legalLabel(r.legal_requirement)),button(t('Подробнее'),()=>marketDetail(r.id),'project-primary'));n.append(c);}if(!rows.length)n.append(el('p',t('Заказы не найдены.')));}catch(e){if(seq===marketSeq)$('#marketError').textContent=e.message;}}
$('#mobileMessages').onclick=async()=>{if(!$('#portfolioEditor').hidden&&portfolioDirty&&!await ask(t('Перейти на биржу?'),t('Несохранённые изменения будут потеряны.')))return;show('marketPanel');try{await marketInit();marketSetView('chats');}catch(e){$('#marketError').textContent=e.message;}};
$('#marketButton').onclick=async()=>{if(!$('#portfolioEditor').hidden&&portfolioDirty&&!await ask('Перейти на биржу?','Несохранённые изменения будут потеряны.'))return;show('marketPanel');try{await marketInit();marketSetView(defaultMarketView());}catch(e){$('#marketError').textContent=e.message;}};
$('#marketNew').onclick=async()=>{try{const r=await api('/api/market/profile');if(!r.profile||r.profile.rules_version!==r.version){resumeOrder=true;try{await marketProfile();}catch(e){resumeOrder=false;notice(e.message);}return;}const f=$('#marketOrderForm');f.reset();marketTasks();f.elements.deadline.min=localDay();f.elements.deadline.value=localDay();marketPhotoIds=[];$('#marketPhotoList').replaceChildren();$('#marketOrderError').textContent='';resetOrderWizard();$('#marketOrderDialog').showModal();}catch(e){notice(e.message);}};
$('#marketPhotos').onchange=async e=>{if(marketBusy)return;const files=[...e.target.files];e.target.value='';if(files.length+marketPhotoIds.length>5){$('#marketOrderError').textContent='Можно прикрепить до пяти фото';return;}marketBusy=true;const b=$('#orderPublish');b.disabled=true;try{for(const f of files){if(f.size>5*1024**2)throw Error('Фото больше 5 МБ');const r=await request('/api/portfolio/images',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:f});const x=await r.json();marketPhotoIds.push(x.id);const c=el('div',undefined,'market-photo-item'),img=el('img');img.src='/api/portfolio/images/'+x.id;img.alt=f.name;c.append(img,el('small',f.name),button('Убрать',async()=>{await api('/api/portfolio/images/'+x.id,'DELETE');marketPhotoIds=marketPhotoIds.filter(id=>id!==x.id);c.remove();}));$('#marketPhotoList').append(c);}}catch(e){$('#marketOrderError').textContent=e.message;}finally{marketBusy=false;b.disabled=false;}};
$('#marketOrderForm').onsubmit=async e=>{e.preventDefault();if(orderStep!==5){$('#orderNext').click();return;}for(let step=0;step<5;step++){if(!validOrderStep(step,true)){const invalid=step===2?$$('#orderBrief [data-brief-label]').findIndex(x=>!x.checkValidity()):0;orderMove(step,invalid);validOrderStep(step);return;}}const b=$('#orderPublish'),f=e.target.elements;b.disabled=true;try{await api('/api/market/orders','POST',{title:f.title.value,specialty:f.specialty.value,task:f.task.value,description:orderDescription(),deadline:f.deadline.value,currency:f.currency.value,budget:minor(f.budget.value),legal_requirement:f.legal_requirement.value,images:marketPhotoIds});marketPhotoIds=[];$('#marketOrderDialog').close();setWorkMode('customer');$('#marketSearch').reset();marketFilterTasks();marketSetView('mine');notice(t('Заказ опубликован'));}catch(e){$('#marketOrderError').textContent=e.message;}finally{b.disabled=false;}};
function skillTags(skills){const root=el('div',undefined,'skill-tags');for(const s of skills)root.append(el('span',s));return root;}
function profileHero(p){const hero=el('div',undefined,'specialist-hero');if(p.details.cover){const cover=el('img',undefined,'specialist-cover');cover.src=p.details.cover;cover.alt='';hero.append(cover);}const avatar=el('div',undefined,'specialist-avatar');if(p.details.avatar){const img=el('img');img.src=p.details.avatar;img.alt='';avatar.append(img);}else avatar.textContent=p.name.slice(0,2).toUpperCase();hero.append(avatar);return hero;}
let caseImages=[],caseIndex=0,caseName='';
function drawCaseGallery(){const root=$('#marketCaseGallery'),thumbs=$('#marketCaseThumbs');root.replaceChildren();thumbs.replaceChildren();$('#marketCaseControls').hidden=caseImages.length<2;$('#marketCaseCount').textContent=(caseIndex+1)+' / '+caseImages.length;$('#marketCasePrev').disabled=caseIndex===0;$('#marketCaseNext').disabled=caseIndex>=caseImages.length-1;if(!caseImages.length){root.append(el('p',t('В этом кейсе пока нет изображений.')));return;}const img=el('img');img.src=caseImages[caseIndex];img.alt=caseName+' · '+(caseIndex+1);root.append(img);for(const [i,url] of caseImages.entries()){const b=el('button',undefined,'tal-case-thumb'),im=el('img');b.type='button';b.setAttribute('aria-label',t('Фото')+' '+(i+1));b.setAttribute('aria-pressed',String(i===caseIndex));im.src=url;im.alt='';im.loading='lazy';b.append(im);b.onclick=()=>{caseIndex=i;drawCaseGallery();thumbs.children[i]?.focus();};thumbs.append(b);}}
function openMarketCase(c){caseName=c.title;caseImages=[...new Set([c.image,...(c.gallery||[])].filter(Boolean))];caseIndex=0;$('#marketCaseTitle').textContent=c.title;$('#marketCaseDescription').textContent=c.description;$('#marketCaseLink').href=c.url;drawCaseGallery();$('#marketCaseDialog').showModal();}
$('#marketCasePrev').onclick=()=>{if(caseIndex>0){caseIndex--;drawCaseGallery();}};$('#marketCaseNext').onclick=()=>{if(caseIndex<caseImages.length-1){caseIndex++;drawCaseGallery();}};$('#marketCaseDialog').addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();(e.key==='ArrowLeft'?$('#marketCasePrev'):$('#marketCaseNext')).click();}});
async function openMarketInvite(id){inviteWorker=id;const rows=await api('/api/market/orders?mine=1&status=open'),f=$('#marketInviteForm');f.elements.order.replaceChildren();for(const r of rows.filter(r=>r.mine)){const o=el('option',r.title);o.value=r.id;f.elements.order.append(o);}$('#marketInviteError').textContent=f.elements.order.options.length?'':'Сначала опубликуйте собственный заказ';f.querySelector('button[type=submit]').disabled=!f.elements.order.options.length;$('#marketInviteDialog').showModal();}
$('#marketInviteForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api('/api/market/orders/'+e.target.elements.order.value+'/invite','POST',{worker:inviteWorker});$('#marketInviteDialog').close();notice(t('Приглашение отправлено'));}catch(e){$('#marketInviteError').textContent=e.message;}finally{b.disabled=false;}};
async function marketPerson(id,selectedTab='overview'){
 const p=await api('/api/market/profiles/'+id),n=$('#marketPerson'),d=p.details;n.replaceChildren();
 const header=el('div',undefined,'specialist-profile-header');header.append(profileHero(p),el('h2',p.name),el('p',d.headline||marketLabel(p.specialty)));
 if(d.availability==='available'){const state=el('span',t('Принимает заказы'),'availability-chip');state.dataset.availability='available';header.append(state);}
 const facts=el('div',undefined,'profile-facts');for(const [label,value] of [['Выполнено заказов',String(p.completedCount||0)],['Оценка исполнителя',p.workerRating==null?t('Нет оценок'):p.workerRating.toFixed(1)+' / 5 · '+p.workerReviewCount],['Опыт',d.experience?d.experience+' '+t('лет'):t('Не указан')],['Стоимость от',d.rate?money(d.rate,d.currency):t('По договорённости')],['Языки',d.languages.map(x=>profileLanguageNames[x]||x).join(', ')||t('Не указаны')]]){const c=el('div');c.append(el('small',t(label)),el('strong',value));facts.append(c);}header.append(facts,el('small',t('Статус (со слов участника)')+': '+legalLabel(p.legal_status)));n.append(header);
 const actions=el('div',undefined,'actions specialist-profile-actions');if(p.mine){actions.append(button(t('Редактировать профиль'),async()=>{$('#marketPersonDialog').close();await marketProfile();}));if(workMode==='specialist')actions.append(button(t('Мой прайс-лист'),openPackages));}if(!p.mine){if(workMode==='customer'&&p.available&&d.availability==='available')actions.append(button(t('Пригласить в заказ'),()=>openMarketInvite(id),'project-primary'));actions.append(button(p.favorite?'♥ Убрать из избранного':'♡ В избранное',async()=>{await api('/api/market/favorites/'+id,p.favorite?'DELETE':'PUT');await marketPerson(id,selectedTab);await loadMarket();}));}if(p.portfolio){const a=el('a',t('Открыть сайт ↗'),'profile-site-link');a.href=p.portfolio;a.target='_blank';a.rel='noopener';actions.append(a);}if(actions.childElementCount)n.append(actions);
 const tabBar=el('div',undefined,'module-tabs profile-tabs'),sections=el('div',undefined,'profile-sections');tabBar.setAttribute('role','group');tabBar.setAttribute('aria-label',t('Разделы профиля'));
 const tabs=[['overview','О специалисте'],['work','Работы'],['services','Услуги'],['reviews','Отзывы']];
 const panes=new Map();const controls=new Map();function activate(key){selectedTab=key;for(const [k,pane] of panes)pane.hidden=k!==key;for(const [k,b] of controls)b.setAttribute('aria-pressed',String(k===key));}
 for(const [key,label] of tabs){const tab=el('button',t(label)+(key==='reviews'?' · '+p.reviewCount:key==='work'?' · '+p.cases.length:key==='services'?' · '+((p.packages?.length||0)+p.services.length):''),'ghost');tab.type='button';tab.onclick=()=>activate(key);tab.dataset.profileTab=key;tabBar.append(tab);controls.set(key,tab);const pane=el('section',undefined,'profile-pane');pane.dataset.profilePane=key;panes.set(key,pane);sections.append(pane);}
 const about=panes.get('overview');about.append(el('h3',t('О специалисте')),el('p',p.bio||t('Описание пока не добавлено.')));if(d.skills.length)about.append(skillTags(d.skills));
 const work=panes.get('work');if(p.cases.length){const tools=el('div',undefined,'tal-work-tools'),q=el('input'),cat=el('select'),grid=el('div',undefined,'market-case-grid');q.type='search';q.placeholder=t('Поиск по работам');q.setAttribute('aria-label',t('Поиск по работам'));cat.setAttribute('aria-label',t('Категория работы'));const all=el('option',t('Все категории'));all.value='';cat.append(all);for(const k of new Set(p.cases.map(x=>x.category).filter(Boolean))){const opt=el('option',k);opt.value=k;cat.append(opt);}function draw(){grid.replaceChildren();const rows=p.cases.filter(x=>(!cat.value||x.category===cat.value)&&[x.title,x.category,x.description].join(' ').toLocaleLowerCase(locale).includes(q.value.trim().toLocaleLowerCase(locale)));for(const item of rows){const card=el('article',undefined,'market-case-card'),cover=el('button',undefined,'tal-case-cover');cover.type='button';cover.setAttribute('aria-label',t('Смотреть кейс')+': '+item.title);cover.onclick=()=>openMarketCase(item);if(item.image){const img=el('img');img.src=item.image;img.alt=item.title;img.loading='lazy';cover.append(img);}else cover.append(el('span',item.title));card.append(cover,el('strong',item.title),el('small',item.category),button(t('Смотреть кейс'),()=>openMarketCase(item)));grid.append(card);}if(!rows.length)grid.append(el('p',t('Работы не найдены.')));}q.oninput=cat.onchange=draw;tools.append(q,cat);work.append(tools,grid);draw();}else work.append(el('p',t('Опубликованных работ пока нет.')));
 const services=panes.get('services'),serviceGrid=el('div',undefined,'tal-packages-grid');if(p.packages?.length){for(const item of p.packages)serviceGrid.append(packageCard(item));services.append(serviceGrid);}if(p.mine&&workMode==='specialist')services.append(button(t('Управлять прайс-листом'),openPackages));for(const service of p.services){const item=el('article',undefined,'activity-item');item.append(el('strong',service.title),el('p',service.description),el('small',service.price));services.append(item);}if(!p.services.length&&!p.packages?.length)services.append(el('p',t('Список услуг пока не заполнен.')));
 const reviews=panes.get('reviews'),scores=el('div',undefined,'profile-facts');for(const [label,value] of [['Как исполнитель',p.workerRating],['Как заказчик',p.customerRating]]){const item=el('div');item.append(el('small',t(label)),el('strong',value===null?t('Нет оценок'):value.toFixed(1)+' / 5'));scores.append(item);}reviews.append(scores);
 const reviewFilter=el('select');reviewFilter.setAttribute('aria-label',t('Фильтр отзывов'));for(const [v,label] of [['all','Все отзывы'],['customer','Об исполнителе'],['worker','О заказчике']]){const opt=el('option',t(label));opt.value=v;reviewFilter.append(opt);}reviewFilter.value=workMode==='customer'?'customer':'all';const reviewList=el('div',undefined,'tal-review-list');function drawReviews(){reviewList.replaceChildren();const rows=p.reviews.filter(x=>reviewFilter.value==='all'||x.author_role===reviewFilter.value);for(const review of rows){const item=el('article',undefined,'activity-item tal-review-card');item.append(el('strong','★ '+review.rating+' / 5 · '+review.author_name),el('small',t(review.author_role==='customer'?'От заказчика':'От исполнителя')+' · '+new Date(Number(review.created)).toLocaleDateString(locale)),el('p',review.message,'market-description'));if(!p.mine)item.append(button(t('Пожаловаться на отзыв'),()=>openMarketReport('review',review.order_id,review.author),'text-btn'));reviewList.append(item);}if(!rows.length)reviewList.append(el('p',t('Пока нет отзывов о завершённых заказах.')));}reviewFilter.onchange=drawReviews;reviews.append(reviewFilter,reviewList);drawReviews();
 n.append(tabBar,sections);activate(selectedTab);if(!p.mine)n.append(button(t('Пожаловаться на профиль'),()=>openMarketReport('profile',id),'text-btn'));if(!$('#marketPersonDialog').open)$('#marketPersonDialog').showModal();
}

async function openOrderReview(id){
 for(const dialog of $$('dialog[open]'))dialog.close();
 orderReview=id;$('#orderReviewBack').hidden=false;show('review');$('#reviewTitle').textContent=t('Загрузка проекта…');await refreshReview();
}
$('#orderReviewBack').onclick=async()=>{const id=orderReview;orderReview='';$('#orderReviewBack').hidden=true;await homeAction('mine');if(id)await marketDetail(id);};
async function openLinkedProject(id){
 for(const dialog of $$('dialog[open]'))dialog.close();
 if(workMode==='customer')setWorkMode('specialist');
 expanded.add(id);await dashboard();$('#search').value='';setFilter('all');const node=$('#projects [data-project-id="'+id+'"]');node?.scrollIntoView({block:'start'});node?.querySelector('summary')?.focus();
}

const planStates={pending:'В работе',review:'На проверке',changes:'Нужны правки',approved:'Согласован'};
const planEvents={create:'Добавлен этап',edit:'Изменён этап',delete:'Удалён этап',check:'Обновлён чек-лист',submit:'Отправлен на проверку',approve:'Этап согласован',changes:'Запрошены правки'};
async function orderPlanPanel(r){
 const root=el('section',undefined,'order-detail-section tal-plan'),url='/api/market/orders/'+r.id+'/plan',worker=r.assigned,active=r.status==='active';
 let plan=await api(url),busy=false,editing=null;
 const head=el('div',undefined,'tal-plan-head'),title=el('div'),count=el('strong'),bar=el('progress'),list=el('div',undefined,'tal-plan-list'),form=el('form',undefined,'tal-plan-editor'),error=el('p',undefined,'error'),history=el('details',undefined,'tal-plan-history'),historyList=el('div');
 error.setAttribute('role','alert');title.append(el('span','TALOWN / WORKFLOW','eyebrow'),el('h3',t('План работы')));head.append(title,count);bar.max=100;bar.setAttribute('aria-label',t('Согласовано этапов'));history.append(el('summary',t('История изменений')),historyList);
 const add=button(t('＋ Добавить этап'),()=>edit(null),'project-primary');
 function field(label,tag,name,max){const lab=el('label',t(label)),input=el(tag);input.name=name;if(max)input.maxLength=max;lab.append(input);form.append(lab);return input;}
 const formTitle=el('h4');form.append(formTitle);
 const name=field('Название этапа','input','title',100);name.required=true;
 const description=field('Описание результата','textarea','description',600);description.rows=3;
 const deadline=field('Срок этапа','input','deadline');deadline.type='date';deadline.required=true;deadline.max=r.deadline;deadline.min='1900-01-01';
 const tasks=field('Чек-лист (одна задача на строку, до 8)','textarea','tasks',968);tasks.rows=4;
 const actions=el('div',undefined,'actions'),save=el('button',t('Сохранить этап')),cancel=button(t('Отмена'),()=>{form.hidden=true;editing=null;});save.type='submit';actions.append(save,cancel);form.append(actions);form.hidden=true;
 function edit(stage){editing=stage?.id||null;formTitle.textContent=t(stage?'Редактировать этап':'Новый этап');name.value=stage?.title||'';description.value=stage?.description||'';deadline.value=stage?.deadline||r.deadline;tasks.value=(stage?.tasks||[]).map(x=>x.label).join('\n');form.hidden=false;name.focus();}
 async function mutate(payload){if(busy)return false;busy=true;root.setAttribute('aria-busy','true');error.textContent='';try{plan=await api(url,'POST',{...payload,revision:plan.revision});draw();return true;}catch(e){error.textContent=e.message;try{plan=await api(url);draw();}catch{}return false;}finally{busy=false;root.removeAttribute('aria-busy');}}
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{if(await mutate({action:editing?'edit':'create',stage_id:editing,title:name.value,description:description.value,deadline:deadline.value,tasks:tasks.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)})){form.hidden=true;editing=null;}}finally{save.disabled=false;}};
 function draw(){
  const approved=plan.stages.filter(x=>x.status==='approved').length;count.textContent=approved+' / '+plan.stages.length;bar.value=plan.stages.length?Math.round(approved/plan.stages.length*100):0;
  add.disabled=plan.stages.length>=12;list.replaceChildren();if(!plan.stages.length)list.append(el('p',t(worker?'Разбейте заказ на понятные этапы, чтобы согласовывать результат постепенно.':'Исполнитель может составить план работы и отправлять этапы на согласование.'),'crm-note'));
  for(const [i,s] of plan.stages.entries()){
   const card=el('article',undefined,'tal-plan-card'),heading=el('div',undefined,'tal-plan-card-head'),number=el('span',String(i+1).padStart(2,'0'),'tal-plan-number'),info=el('div'),status=el('span',t(planStates[s.status]),'tal-plan-status');status.dataset.state=s.status;
   info.append(el('h4',s.title),el('small',t('До')+' '+s.deadline));heading.append(number,info,status);card.append(heading);
   if(active&&s.status!=='approved'&&s.deadline<localDay())card.append(el('small',t('Срок этапа прошёл'),'tal-plan-overdue'));
   if(s.description)card.append(el('p',s.description,'market-description'));
   if(s.feedback)card.append(el('p',t('Комментарий заказчика')+': '+s.feedback,'tal-plan-feedback'));
   const editable=active&&worker&&['pending','changes'].includes(s.status);
   if(s.tasks.length){const checks=el('div',undefined,'tal-plan-checks');for(const task of s.tasks){const label=el('label',undefined,'tal-plan-check'),check=el('input');check.type='checkbox';check.checked=task.done;check.disabled=!editable;check.onchange=async()=>{const value=check.checked;check.disabled=true;if(!await mutate({action:'check',stage_id:s.id,task_id:task.id,done:value})){check.checked=task.done;check.disabled=!editable;}};label.append(check,el('span',task.label));checks.append(label);}card.append(checks);}
   const buttons=el('div',undefined,'actions');
   if(editable){buttons.append(button(t('Изменить'),()=>edit(s)));if(s.status==='pending')buttons.append(button(t('Удалить'),async()=>{if(await ask(t('Удалить этап?'),t('Этап и его чек-лист будут удалены. Запись об изменении сохранится.')))await mutate({action:'delete',stage_id:s.id});},'ghost danger'));const submit=button(t('Отправить на проверку'),()=>mutate({action:'submit',stage_id:s.id}),'project-primary');submit.disabled=s.tasks.some(x=>!x.done);buttons.append(submit);}
   if(active&&!worker&&s.status==='review'){
    const review=el('div',undefined,'tal-plan-review'),label=el('label',t('Комментарий к этапу')),comment=el('textarea');comment.rows=3;comment.maxLength=600;label.append(comment);review.append(label);
    buttons.append(button(t('Согласовать этап'),async()=>{if(await ask(t('Согласовать этап?'),t('Этап будет отмечен как согласованный. Это не подтверждает оплату.')))await mutate({action:'approve',stage_id:s.id,comment:comment.value});},'project-primary'),button(t('Запросить правки'),async()=>{if(!comment.value.trim()){error.textContent=t('Укажите, какие правки нужны');comment.focus();return;}await mutate({action:'changes',stage_id:s.id,comment:comment.value});}));card.append(review);
   }
   if(buttons.children.length)card.append(buttons);list.append(card);
  }
  historyList.replaceChildren();for(const e of [...plan.history].reverse()){const row=el('div',undefined,'tal-plan-history-row');row.append(el('strong',t(planEvents[e.event]||e.event)+' · '+e.title),el('small',t(e.role==='specialist'?'Исполнитель':'Заказчик')+' · '+new Date(e.created).toLocaleString(locale)));if(e.comment)row.append(el('p',e.comment));historyList.append(row);}if(!plan.history.length)historyList.append(el('p',t('Изменений пока нет.')));
 }
 root.append(head,bar,list);if(worker&&active)root.append(add,form);root.append(error,history);draw();return root;
}


const docTypes={services:'Договор оказания услуг',work:'Договор подряда / разработки',nda:'Соглашение о конфиденциальности',acceptance:'Акт приёма-передачи результата'};
function documentTemplate(kind,r){
 const parties='Заказчик: [полное имя / наименование, реквизиты]\nИсполнитель: [полное имя / наименование, реквизиты]\n';
 const top=docTypes[kind].toUpperCase()+'\n№ [номер] · [город] · [дата]\n\n'+parties+'\nЗаказ TALOWN: '+r.title+'\n';
 const terms='Стоимость по заказу: '+money(r.budget,r.currency)+'\nСрок выполнения: '+r.deadline+'\n';
 const end='\nПрименимое право и порядок разрешения споров: [согласовать]\nРеквизиты и подписи сторон: [заполнить]\n';
 if(kind==='nda')return top+'\n1. Цель раскрытия информации: [описать].\n2. Перечень конфиденциальной информации и исключения: [согласовать].\n3. Допустимое использование, получатели и меры защиты: [согласовать].\n4. Срок обязательств и порядок возврата или удаления информации: [согласовать].\n5. Ответственность и обязательное раскрытие по закону: [согласовать].\n'+end;
 if(kind==='acceptance')return top+'\nОснование: [номер и дата договора].\nПереданные работы / услуги: [перечислить фактически переданное].\n'+terms+'Дата фактической передачи: [дата].\nЗамечания, результаты проверки и дальнейшие действия: [заполнить].\nСумма к оплате / сведения об оплате: [подтвердить отдельно].\n'+end;
 return top+'\n1. Предмет: '+(kind==='work'?'Исполнитель выполняет согласованную работу и передаёт результат.':'Исполнитель оказывает согласованные услуги.')+'\nОбъём: [уточнить описание заказа, исключения и ожидаемый результат].\n\n2. Цена и сроки\n'+terms+'График оплаты, налоги, чеки и документы: [согласовать с учётом статуса сторон].\n\n3. Порядок работы и приёмки\n[Этапы, сроки проверки, число правок, передача исходников].\n\n4. Интеллектуальные права\n[Отдельно определить результат, объём передаваемых прав, вознаграждение, момент перехода, материалы третьих лиц].\n\n5. Конфиденциальность, ответственность и прекращение\n[Согласовать условия с учётом применимого законодательства и права сторон на отказ].\n'+end;
}
async function orderDocumentsPanel(r){
 const root=el('section',undefined,'order-detail-section tal-documents'),url='/api/market/orders/'+r.id+'/documents',select=el('select'),editor=el('textarea'),error=el('p',undefined,'error'),meta=el('p',undefined,'crm-note'),actions=el('div',undefined,'actions');let drafts=(await api(url)).drafts,dirty=false;
 root.append(el('span','TALOWN / DOCUMENTS','eyebrow'),el('h3',t('Документы заказа')),el('p',t('Личные черновики для сотрудничества в РФ. Они не подписаны, не отправляются другой стороне и требуют проверки перед использованием.'),'crm-note'));
 select.setAttribute('aria-label',t('Вид документа'));for(const [kind,label] of Object.entries(docTypes)){const option=el('option',t(label));option.value=kind;select.append(option);}editor.rows=12;editor.maxLength=10000;editor.setAttribute('aria-label',t('Текст черновика'));let selected=select.value;
 function draw(){const draft=drafts.find(x=>x.kind===selected);editor.value=draft?.content||documentTemplate(selected,r);meta.textContent=t(draft?'Сохранённый личный черновик':'Новый черновик · проверьте все поля');dirty=false;}
 select.onchange=async()=>{const next=select.value;if(dirty&&!await ask(t('Сменить шаблон?'),t('Несохранённые изменения будут потеряны.'))){select.value=selected;return;}selected=next;draw();};editor.oninput=()=>{dirty=true;meta.textContent=t('Есть несохранённые изменения');};
 const save=button(t('Сохранить черновик'),async()=>{const kind=selected,content=editor.value;try{const result=await api(url,'PUT',{kind,content});drafts=[...drafts.filter(x=>x.kind!==kind),{kind,content,updated:result.updated}];if(selected===kind&&editor.value===content){dirty=false;meta.textContent=t('Черновик сохранён');}error.textContent='';}catch(e){error.textContent=e.message;}},'project-primary');
 const download=button(t('Скачать TXT'),()=>{const blob=new Blob(['\ufeff',editor.value],{type:'text/plain;charset=utf-8'}),link=el('a'),address=URL.createObjectURL(blob);link.href=address;link.download='talown-'+selected+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(address),30000);});
 const word=button(t('Скачать Word'),async()=>{try{const result=await request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:selected,content:editor.value})});saveBlob(await result.blob(),'talown-'+selected+'.docx');}catch(e){error.textContent=e.message;}});const print=button(t('Печать / PDF'),()=>{const preview=window.open('','_blank');if(!preview){error.textContent=t('Разрешите открытие окна печати');return;}preview.opener=null;preview.document.title='TALOWN — '+docTypes[selected];const main=preview.document.createElement('main');for(const [i,line] of editor.value.split('\n').entries()){const row=preview.document.createElement(i===0?'h2':'p');row.textContent=line||' ';main.append(row);}preview.document.body.replaceChildren(main);preview.focus();preview.print();});actions.append(save,word,print,download);root.append(select,editor,meta,actions,error);draw();return root;
}

function orderWorkspacePanel(r){
 const root=el('section',undefined,'order-workspace-panel');root.append(el('h3',t('Рабочее пространство')));
 const w=r.workspace||{};
 if(r.assigned){
  root.append(el('p',t(w.project_id?'Проект связан с заказом. Загрузите работы, затем откройте доступ заказчику.':'Создайте приватный проект и сделку CRM из этого заказа. Бюджет не считается оплатой.')));
  if(!w.project_id||!w.lead_id)root.append(button(t('Создать рабочий проект'),async()=>{const result=await api('/api/market/orders/'+r.id+'/workspace','POST',{action:'create'});await openLinkedProject(result.project_id);},'project-primary'));
  if(w.project_id){root.append(button(t('Открыть рабочий проект'),()=>openLinkedProject(w.project_id),'project-primary'),button(t(w.review_enabled?'Закрыть доступ заказчику':'Открыть доступ заказчику'),async()=>{if(!w.review_enabled&&!await ask(t('Открыть доступ заказчику?'),t('Заказчик увидит защищённые превью всех файлов этого проекта. Исходники доступны только при отдельном разрешении.')))return;await api('/api/market/orders/'+r.id+'/workspace','POST',{action:'review',enabled:!w.review_enabled});await marketDetail(r.id);}));}
 }else if(r.mine){root.append(el('p',t(w.review_enabled?'Исполнитель открыл доступ к защищённому проекту.':'Исполнитель ещё не открыл доступ к работам.')));if(w.review_enabled)root.append(button(t('Перейти к согласованию'),()=>openOrderReview(r.id),'project-primary'));}
 return root;
}

// Personal service catalogue and immutable offer snapshots.
function packageCard(item){
 const card=el('article',undefined,'tal-package-card'),top=el('div',undefined,'tal-package-top');
 top.append(el('strong',item.title),el('b',money(item.price,item.currency)));card.append(top,el('small',item.days+' '+t('дн.')+' · '+t('Правки')+': '+item.revisions));
 if(item.description)card.append(el('p',item.description,'market-description'));
 if(item.includes.length){const list=el('ul');for(const line of item.includes)list.append(el('li',line));card.append(list);}
 return card;
}
function offerPackageCard(item){const card=packageCard(item);card.prepend(el('span',t('Пакет услуги · базовый прайс'),'eyebrow'));return card;}
let ownPackages=[],editingPackage=null,packagesBusy=false;
function editPackage(item=null){
 editingPackage=item?.id||null;const f=$('#marketPackageForm');f.reset();$('#marketPackageFormTitle').textContent=t(item?'Редактировать услугу':'Новая услуга');
 if(item){for(const k of ['title','description','currency','days','revisions'])f.elements[k].value=item[k];f.elements.price.value=String(item.price/100);f.elements.includes.value=item.includes.join('\n');f.elements.published.checked=item.published;}
 f.hidden=false;f.elements.title.focus();
}
function renderPackages(){
 const list=$('#marketPackagesList');list.replaceChildren();$('#marketPackageNew').disabled=packagesBusy||ownPackages.length>=20;
 if(!ownPackages.length)list.append(el('p',t('Пока нет услуг. Создайте первый пакет, чтобы быстрее откликаться на заказы.'),'crm-note'));
 for(const item of ownPackages){const card=packageCard(item),actions=el('div',undefined,'actions');card.prepend(el('span',t(item.published?'Опубликовано':'Черновик'),'eyebrow'));
 actions.append(button(t('Изменить'),()=>{if(!packagesBusy)editPackage(item);}),button(t('Удалить'),async()=>{if(packagesBusy)return;if(!await ask(t('Удалить услугу?'),t('Ранее отправленные предложения не изменятся.')))return;packagesBusy=true;try{ownPackages=(await api('/api/market/service-packages','PUT',{packages:ownPackages.filter(x=>x.id!==item.id)})).packages;$('#marketPackageForm').hidden=true;renderPackages();}finally{packagesBusy=false;$('#marketPackageNew').disabled=ownPackages.length>=20;}},'ghost danger'));card.append(actions);list.append(card);}
}
async function openPackages(){
 if(workMode!=='specialist')return;
 const dialog=$('#marketPackagesDialog');if(dialog.open)return;$('#marketPackagesError').textContent='';$('#marketPackageForm').hidden=true;$('#marketPackagesList').replaceChildren(el('p',t('Загрузка…')));$('#marketPackageNew').disabled=true;dialog.showModal();
 try{ownPackages=(await api('/api/market/service-packages')).packages;renderPackages();}catch(e){$('#marketPackagesError').textContent=e.message;$('#marketPackagesList').replaceChildren();}
}
for(const b of $$('[data-open-packages]'))b.onclick=()=>openPackages().catch(e=>notice(e.message));
$('#marketPackageNew').onclick=()=>editPackage();
$('#marketPackageCancel').onclick=()=>{$('#marketPackageForm').hidden=true;$('#marketPackagesError').textContent='';};
$('#marketPackageForm').onsubmit=async e=>{
 e.preventDefault();if(packagesBusy)return;packagesBusy=true;const f=e.target.elements,b=e.submitter;b.disabled=true;$('#marketPackagesError').textContent='';
 try{const item={id:editingPackage||crypto.randomUUID(),title:f.title.value.trim(),description:f.description.value.trim(),price:minor(f.price.value),currency:f.currency.value,days:Number(f.days.value),revisions:Number(f.revisions.value),includes:f.includes.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),published:f.published.checked};
 const next=ownPackages.some(x=>x.id===item.id)?ownPackages.map(x=>x.id===item.id?item:x):[...ownPackages,item];
 ownPackages=(await api('/api/market/service-packages','PUT',{packages:next})).packages;e.target.hidden=true;renderPackages();notice(t('Услуга сохранена'));
 }catch(err){$('#marketPackagesError').textContent=err.message;}finally{packagesBusy=false;b.disabled=false;$('#marketPackageNew').disabled=ownPackages.length>=20;}
};
function offerComparison(rows,currency){
 const root=el('div',undefined,'tal-offer-comparison');root.append(el('h4',t('Сравнение предложений')));
 const selected=new Set(),controls=el('div',undefined,'tal-compare-choices'),grid=el('div',undefined,'tal-compare-grid'),hint=el('p',t('Выберите до трёх исполнителей.'),'crm-note');
 function draw(){grid.replaceChildren();for(const o of rows.filter(x=>selected.has(x.worker))){const card=el('article',undefined,'tal-compare-card');card.append(el('strong',o.name),el('b',o.price==null?t('Не указана'):money(o.price,currency)),el('small',o.deadline?t('Срок')+': '+o.deadline:t('Срок не указан')),el('small',o.rating==null?t('Пока нет оценок'):o.rating.toFixed(1)+' / 5 · '+o.review_count),el('p',o.package?o.package.title:t('Индивидуальное предложение')));if(o.package){card.append(el('small',t('Правки')+': '+o.package.revisions));const list=el('ul');for(const item of o.package.includes)list.append(el('li',item));card.append(list);}card.append(el('p',o.message,'market-description'));grid.append(card);}for(const input of controls.querySelectorAll('input'))input.disabled=selected.size>=3&&!input.checked;}
 for(const o of rows){const label=el('label',undefined,'inline'),input=el('input');input.type='checkbox';input.checked=selected.size<2;if(input.checked)selected.add(o.worker);input.onchange=()=>{if(input.checked&&selected.size<3)selected.add(o.worker);else{selected.delete(o.worker);input.checked=false;}draw();};label.append(input,document.createTextNode(o.name));controls.append(label);}
 root.append(hint,controls,grid);draw();return root;
}

async function marketDetail(id){
 const r=await api('/api/market/orders/'+id),n=$('#marketDetail');n.replaceChildren();$('#marketDetailTitle').textContent=r.title;$('#marketDetailError').textContent='';
 const heading=el('div',undefined,'order-detail-heading');heading.append(el('span',marketLabel(r.specialty)+' · '+marketLabel(r.task),'eyebrow'),orderStatus(r.status));n.append(heading);
 const metrics=el('div',undefined,'order-detail-metrics');
 for(const [label,value] of [['Бюджет',money(r.budget,r.currency)],['Срок выполнения',new Date(r.deadline+'T12:00:00Z').toLocaleDateString(locale,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})]]){const card=el('div');card.append(el('small',t(label)),el('strong',value));metrics.append(card);}n.append(metrics,el('p',t('Требования к статусу исполнителя')+': '+legalLabel(r.legal_requirement),'crm-note'));const steps=el('div',undefined,'tal-order-progress');steps.setAttribute('aria-label',t('Этап заказа'));const stages=r.status==='cancelled'?[['cancelled','Отменён']]:[['open','Опубликован'],['active','В работе'],['completed','Завершён']];const current=stages.findIndex(x=>x[0]===r.status);for(const [i,[key,label]] of stages.entries()){const step=el('div',undefined,'tal-order-step');step.dataset.state=i<current?'done':i===current?'current':'next';if(i===current)step.setAttribute('aria-current','step');step.append(el('span',i<current?'✓':String(i+1)),el('small',t(label)));steps.append(step);}n.append(steps);
 const description=el('section',undefined,'order-detail-section');description.append(el('h3',t('Описание задачи')),el('p',r.description,'market-description'));
 if(r.images.length){const photos=el('div',undefined,'market-photo-list');for(const image of r.images){const img=el('img');img.src='/api/market/orders/'+id+'/image/'+image;img.alt=t('Референс к заказу');img.loading='lazy';photos.append(img);}description.append(photos);}n.append(description);
 const people=el('section',undefined,'order-detail-section order-detail-people');people.append(el('h3',t('Участники заказа')));
 const person=el('div',undefined,'order-person-row'),avatar=el('span',r.customer_name.slice(0,2).toUpperCase(),'chat-peer-avatar'),info=el('div');info.append(el('small',t('Заказчик')),el('strong',r.customer_name));person.append(avatar,info,button(t('Профиль'),()=>marketPerson(r.owner)));people.append(person);
 if(r.worker){const workerRow=el('div',undefined,'order-person-row'),workerInfo=el('div');workerInfo.append(el('small',t('Исполнитель')),el('strong',r.worker_name||t('Назначен исполнитель')));workerRow.append(el('span','✓','chat-peer-avatar'),workerInfo,button(t('Профиль исполнителя'),()=>marketPerson(r.worker)));people.append(workerRow);}
 if(r.worker&&(r.mine||r.assigned))people.append(button(t('Переписка по заказу'),()=>openMarketChat(id,r.worker)));n.append(people);
 if(r.mine&&r.moderation){const box=el('section',undefined,'order-workspace-panel');box.append(el('strong',t('Заказ снят с публикации модератором')),el('p',r.moderation.reason),button(t('Обратиться в поддержку'),()=>openSupport(false)));n.append(box);}

 const action=async(name,data)=>{await api('/api/market/orders/'+id+'/'+name,'POST',data);await marketDetail(id);await loadMarket();};
 const secondary=el('details',undefined,'order-detail-more');secondary.append(el('summary',t('Дополнительные действия')));
 if(!r.mine)secondary.append(button(t('Пожаловаться на заказ'),()=>openMarketReport('order',id),'ghost'));
 if(r.status==='open'&&r.mine){const offers=el('section',undefined,'order-detail-section');offers.append(el('h3',t('Отклики')+' · '+r.offers.length));
  const list=el('div',undefined,'tal-offer-list'),sort=el('select');sort.setAttribute('aria-label',t('Сортировка откликов'));for(const [v,label] of [['new','Сначала новые'],['price','Сначала дешевле'],['deadline','Ближайший срок'],['rating','По оценке исполнителя']]){const opt=el('option',t(label));opt.value=v;sort.append(opt);}if(r.offers.length){offers.append(sort);if(r.offers.length>1)offers.append(offerComparison(r.offers,r.currency));offers.append(list);}
  function drawOffers(){list.replaceChildren();const sorted=[...r.offers].sort((a,b)=>sort.value==='price'?(a.price??Infinity)-(b.price??Infinity):sort.value==='deadline'?(a.deadline||'9999').localeCompare(b.deadline||'9999'):sort.value==='rating'?(b.rating??-1)-(a.rating??-1):Number(b.created)-Number(a.created));for(const o of sorted){const card=el('article',undefined,'order-offer'),head=el('div',undefined,'order-offer-head'),actions=el('div',undefined,'actions');head.append(el('span',o.name.slice(0,2).toUpperCase(),'chat-peer-avatar'),button(o.name,()=>marketPerson(o.worker),'text-btn'));actions.append(button(t('Написать'),()=>openMarketChat(id,o.worker)),button(t('Выбрать исполнителя'),async()=>{if(await ask('Выбрать исполнителя?',o.price!=null&&o.deadline?t('Заказ перейдёт в работу на предложенных условиях:')+' '+money(Number(o.price),r.currency)+' · '+o.deadline+'. '+t('Платёж не производится.'):'Заказ перейдёт в работу. Платёж не производится.'))await action('assign',{worker:o.worker});},'project-primary'));card.append(head);if(o.price!=null&&o.deadline){const terms=el('div',undefined,'offer-terms');terms.append(el('strong',money(Number(o.price),r.currency)),el('span',t('До')+' '+o.deadline));card.append(terms);}if(o.rating!=null)card.append(el('small','★ '+o.rating.toFixed(1)+' · '+o.review_count+' '+t('отзывов')));if(o.package)card.append(offerPackageCard(o.package));card.append(el('p',o.message,'market-description'),actions);list.append(card);}}sort.onchange=drawOffers;drawOffers();
  if(!r.offers.length)offers.append(el('p',t('Пока нет откликов. Они появятся здесь.')));n.append(offers);
  secondary.append(button(t('Отменить заказ'),async()=>{if(await ask('Отменить заказ?','Объявление перестанет быть доступно.'))await action('cancel',{});},'ghost danger'));
 }
 if(r.invited&&r.status==='open'&&!r.mine){n.append(el('p','Вас пригласили в этот заказ. Откликнитесь, если готовы обсудить задачу.'),button(t('Отклонить приглашение'),()=>action('decline-invite',{})));}
 if(workMode==='specialist'&&r.status==='open'&&!r.mine&&!r.offered){const form=el('form'),a=el('textarea');a.required=true;a.maxLength=2000;a.placeholder=t('Расскажите о своём предложении');a.setAttribute('aria-label',t('Предложение исполнителя'));const b=el('button',t('Откликнуться'));b.type='submit';form.className='order-detail-section offer-composer';
const fields=el('div',undefined,'market-two'),price=el('input'),date=el('input');
price.inputMode='decimal';price.required=true;price.value=String(Number(r.budget)/100);date.type='date';date.required=true;date.min=localDay();date.max='2100-12-31';date.value=r.deadline>=date.min?r.deadline:date.min;
const priceLabel=el('label',t('Предлагаемая цена')+' · '+r.currency),dateLabel=el('label',t('Срок выполнения'));priceLabel.append(price);dateLabel.append(date);fields.append(priceLabel,dateLabel);
const msgLabel=el('label',t('Почему стоит выбрать вас'));msgLabel.append(a);
let templates=[];try{templates=(await api('/api/market/offer-templates')).templates;}catch(e){notice(e.message);}
const templateSelect=el('select');templateSelect.setAttribute('aria-label',t('Шаблон отклика'));const templateName=el('input');templateName.maxLength=80;templateName.placeholder=t('Название шаблона');templateName.setAttribute('aria-label',t('Название шаблона'));
function drawTemplates(){templateSelect.replaceChildren();const blank=el('option',t('Выберите шаблон'));blank.value='';templateSelect.append(blank);for(const [i,x] of templates.entries()){const o=el('option',x.name);o.value=String(i);templateSelect.append(o);}}
drawTemplates();templateSelect.onchange=()=>{if(templateSelect.value==='')return;const x=templates[Number(templateSelect.value)];if(x){a.value=x.message;templateName.value=x.name;if(x.currency===r.currency&&x.price)price.value=x.price;}};
const save=button(t('Сохранить шаблон'),async()=>{const name=templateName.value.trim(),message=a.value.trim();if(!name||!message)throw Error(t('Укажите название и текст шаблона'));if(minor(price.value)<=0)throw Error(t('Укажите цену больше нуля'));const x={name,message,price:price.value.trim(),currency:r.currency},next=[...templates];const i=next.findIndex(y=>y.name===name);if(i>=0)next[i]=x;else{if(next.length>=20)throw Error(t('До 20 шаблонов'));next.push(x);}templates=(await api('/api/market/offer-templates','PUT',{templates:next})).templates;drawTemplates();templateSelect.value=String(templates.findIndex(y=>y.name===name));notice(t('Шаблон сохранён'));});
const remove=button(t('Удалить шаблон'),async()=>{if(templateSelect.value==='')return;const next=templates.filter((_,i)=>i!==Number(templateSelect.value));templates=(await api('/api/market/offer-templates','PUT',{templates:next})).templates;drawTemplates();templateName.value='';},'ghost danger');
const templateBox=el('details',undefined,'offer-templates');templateBox.append(el('summary',t('Мои шаблоны откликов')),templateSelect,templateName,save,remove,el('small',t('Шаблоны сохраняются в вашем аккаунте. Перед отправкой можно изменить текст и цену.')));
const packageSelect=el('select'),packageLabel=el('label',t('Прикрепить пакет услуг')),packagePreview=el('div',undefined,'tal-package-preview'),packageHint=el('small',undefined,'crm-note');packageLabel.append(packageSelect);let catalog=[];
const summary=el('div',undefined,'tal-proposal-summary'),summaryPrice=el('strong'),summaryDate=el('span'),summaryNote=el('small');summary.setAttribute('aria-live','polite');summary.append(el('span',t('Ваше предложение'),'eyebrow'),summaryPrice,summaryDate,summaryNote);
function previewTerms(){try{const amount=minor(price.value);summaryPrice.textContent=amount>0?money(amount,r.currency):t('Укажите цену');}catch{summaryPrice.textContent=t('Укажите цену');}summaryDate.textContent=date.value?t('До')+' '+date.value:t('Укажите срок');summaryNote.textContent=date.value>r.deadline?t('Предложенный срок позднее пожелания заказчика.'):'';}
price.addEventListener('input',previewTerms);date.addEventListener('input',previewTerms);date.addEventListener('change',previewTerms);templateSelect.addEventListener('change',previewTerms);previewTerms();
async function refreshPackageChoices(){const previous=packageSelect.value;const rows=(await api('/api/market/service-packages')).packages;catalog=rows.filter(x=>x.currency===r.currency);packageSelect.replaceChildren();const empty=el('option',t('Индивидуальное предложение'));empty.value='';packageSelect.append(empty);for(const item of catalog){const opt=el('option',item.title+' · '+money(item.price,item.currency));opt.value=item.id;packageSelect.append(opt);}const item=catalog.find(x=>x.id===previous);packageSelect.value=item?previous:'';packagePreview.replaceChildren();if(item)packagePreview.append(packageCard(item));packageHint.textContent=catalog.length?t('Выберите пакет или составьте индивидуальное предложение.'):t('Пока нет пакетов в валюте заказа. Добавьте услугу или продолжите без неё.');}
try{await refreshPackageChoices();}catch(e){packageHint.textContent=e.message;}
packageSelect.onchange=()=>{packagePreview.replaceChildren();const item=catalog.find(x=>x.id===packageSelect.value);if(!item)return;price.value=String(item.price/100);const end=new Date();end.setDate(end.getDate()+item.days);date.value=localDay(end);packagePreview.append(packageCard(item));if(!a.value.trim())a.value=item.description||item.title;previewTerms();};
const managePackages=button(t('Управлять прайс-листом ↗'),async()=>{await openPackages();if($('#marketPackagesDialog').open)$('#marketPackagesDialog').addEventListener('close',()=>{if(form.isConnected)refreshPackageChoices().catch(e=>{packageHint.textContent=e.message;});},{once:true});},'text-btn');
form.append(el('h3',t('Предложите свою помощь')),packageLabel,packageHint,managePackages,packagePreview,fields,msgLabel,templateBox,el('small',t('Цена и срок могут отличаться от базового прайса. Проверьте условия перед отправкой.'),'crm-note'),summary,b);form.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{const amount=minor(price.value);if(amount<=0)throw Error(t('Укажите цену больше нуля'));await action('offer',{message:a.value,price:amount,deadline:date.value,package_id:packageSelect.value||null});}catch(e){$('#marketDetailError').textContent=e.message;}finally{b.disabled=false;}};n.append(form);}else if(r.offered&&!r.mine&&r.status==='open'){const sent=el('section',undefined,'order-detail-section');sent.append(el('h3',t('Ваш отклик отправлен')));if(r.my_offer){if(r.my_offer.price!=null&&r.my_offer.deadline){const terms=el('div',undefined,'offer-terms');terms.append(el('strong',money(r.my_offer.price,r.currency)),el('span',t('До')+' '+r.my_offer.deadline));sent.append(terms);}if(r.my_offer.package)sent.append(offerPackageCard(r.my_offer.package));sent.append(el('p',r.my_offer.message,'market-description'));}sent.append(button(t('Переписка с заказчиком'),()=>openMarketChat(id,r.viewer_id)));n.append(sent);}
 if(['active','completed'].includes(r.status)&&(r.mine||r.assigned)){const chosen=r.mine?r.offers.find(x=>x.worker===r.worker):r.my_offer;if(chosen?.package){const terms=el('section',undefined,'order-detail-section');terms.append(el('h3',t('Согласованный пакет услуг')),offerPackageCard(chosen.package));n.append(terms);}n.append(orderWorkspacePanel(r));try{n.append(await orderPlanPanel(r));}catch(e){n.append(el('p',e.message,'error'));}try{n.append(await orderDocumentsPanel(r));}catch(e){n.append(el('p',e.message,'error'));}}
 if(r.status==='active'&&r.mine)n.append(button(t('Завершить заказ'),async()=>{if(await ask('Завершить заказ?','Подтвердите, что работа завершена. Это не подтверждение оплаты.'))await action('complete',{});},'project-primary'));
 if(r.status==='completed'&&(r.mine||r.assigned)&&!r.reviewed){const f=el('form'),rating=el('select'),message=el('textarea'),b=el('button',t('Оставить отзыв'));for(let i=5;i>=1;i--){const o=el('option',i+' / 5');o.value=i;rating.append(o);}message.required=true;message.maxLength=2000;message.placeholder=t('Опишите опыт сотрудничества');rating.setAttribute('aria-label',t('Оценка'));message.setAttribute('aria-label',t('Отзыв'));f.className='order-detail-section';f.append(el('h3',t('Отзыв о сотрудничестве')),rating,message,b);f.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{await action('review',{rating:Number(rating.value),message:message.value});}catch(e){$('#marketDetailError').textContent=e.message;}finally{b.disabled=false;}};n.append(f);}
 if(secondary.children.length>1)n.append(secondary);
 if(!$('#marketDetailDialog').open)$('#marketDetailDialog').showModal();
}



let liveClient=null,liveAccount='',liveAttempt=0,liveScript=null,liveRefresh=null,lastOrderNotice=0;
function liveState(state){const badge=$('#chatLiveStatus');badge.textContent=t(state==='connected'?'В реальном времени':state==='connecting'?'Подключение…':'Периодическое обновление');badge.dataset.state=state;}
function disconnectRealtime(){liveAttempt++;liveAccount='';liveClient?.disconnect();liveClient=null;clearTimeout(liveRefresh);liveState('fallback');}
function queueLiveRefresh(kind){
 if(kind==='match'&&workMode==='specialist'&&!document.hidden&&Date.now()-lastOrderNotice>15000){lastOrderNotice=Date.now();notice(t('Появились новые заказы по вашим настройкам'));}
 clearTimeout(liveRefresh);liveRefresh=setTimeout(()=>{if(document.body.dataset.workspace!=='yes')return;refreshMarketChat();refreshChatInbox(true);refreshSmartCount();if(currentScreen==='marketPanel'&&['all','mine','offers','notices','smart'].includes(marketView))loadMarket();else api('/api/market/notices').then(rows=>{$('#marketUnread').textContent=rows.filter(x=>!Number(x.seen)).length||'';}).catch(()=>{});},350);
}
async function connectRealtime(id){
 if(liveAccount===id)return;disconnectRealtime();liveAccount=id;const attempt=liveAttempt;
 try{const config=await api('/api/realtime/config');if(attempt!==liveAttempt||!config.enabled)return;liveState('connecting');
  if(!window.Pusher){if(!liveScript)liveScript=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/pusher-client.js';script.onload=resolve;script.onerror=()=>{script.remove();liveScript=null;reject(Error('Pusher unavailable'));};document.head.append(script);});await liveScript;}
  if(attempt!==liveAttempt)return;
  const client=new window.Pusher(config.key,{cluster:config.cluster,forceTLS:true,enabledTransports:['ws'],disableStats:true,channelAuthorization:{customHandler:({socketId,channelName},callback)=>{api('/api/realtime/auth','POST',{socket_id:socketId,channel_name:channelName}).then(data=>callback(null,data),err=>callback(err,null));}}});liveClient=client;
  const personal=client.subscribe('private-talown-user-'+id),orders=client.subscribe('private-talown-orders');
  personal.bind('pusher:subscription_succeeded',()=>{if(liveClient===client){liveState('connected');queueLiveRefresh('account');}});
  personal.bind('pusher:subscription_error',()=>{if(liveClient===client)liveState('fallback');});
  client.connection.bind('state_change',({current})=>{if(liveClient===client&&current!=='connected')liveState(current==='connecting'?'connecting':'fallback');});
  for(const name of ['account-changed','chat-changed'])personal.bind(name,()=>queueLiveRefresh('account'));
  personal.bind('matching-orders',()=>queueLiveRefresh('match'));orders.bind('order-created',()=>queueLiveRefresh('order'));
 }catch{if(attempt===liveAttempt)liveState('fallback');}
}
let chatInbox=[],chatInboxSeq=0,chatFilter='all',chatInboxSignature='',chatInboxBusy=false,chatImage=null;
const threadKey=(order,worker)=>order+'/'+worker;
function isChatCenter(){return currentScreen==='marketPanel'&&marketView==='chats'&&!$('#marketChats').hidden;}
function updateChatNav(rows){const count=rows.reduce((n,r)=>n+Number(r.unread||0),0),badge=$('#chatNavUnread');badge.hidden=!count;badge.textContent=count>99?'99+':String(count);$('#chatInboxCount').textContent=count?t('Непрочитанных')+': '+count:'';}
function drawChatInbox(force=false){
 const q=$('#chatSearch').value.trim().toLocaleLowerCase(locale),active=chatCurrent?.inline?threadKey(chatCurrent.order,chatCurrent.worker):'';
 const rows=chatInbox.filter(r=>(chatFilter!=='unread'||r.unread||threadKey(r.order_id,r.worker)===active)&&(!q||[r.peer,r.title,r.last_text||''].join(' ').toLocaleLowerCase(locale).includes(q)));
 const signature=JSON.stringify([rows,active]);if(!force&&signature===chatInboxSignature)return;chatInboxSignature=signature;
 const root=$('#chatInboxList');root.replaceChildren();
 for(const r of rows){const btn=el('button',undefined,'ghost chat-inbox-row');btn.type='button';btn.dataset.thread=threadKey(r.order_id,r.worker);btn.setAttribute('aria-pressed',String(btn.dataset.thread===active));btn.setAttribute('aria-label',t('Открыть переписку')+' — '+r.peer+' — '+r.title);const avatar=el('span',r.peer.slice(0,2).toUpperCase(),'chat-peer-avatar'),text=el('span',undefined,'chat-inbox-text'),head=el('span',undefined,'chat-inbox-row-head');head.append(el('strong',r.peer));if(r.last_message)head.append(el('small',new Date(r.last_message).toLocaleDateString(locale,{day:'numeric',month:'short'})));text.append(head,el('small',r.title,'chat-order-title'),el('span',r.last_text||t('Сообщений пока нет'),'chat-last-text'));btn.append(avatar,text);if(r.unread)btn.append(el('span',r.unread>99?'99+':String(r.unread),'chat-unread-count'));btn.onclick=()=>openMarketChat(r.order_id,r.worker,true);root.append(btn);}
 if(!rows.length)root.append(el('p',t(chatInbox.length?'Ничего не найдено.':'Переписка появится после отклика на заказ.'),'chat-inbox-empty'));
}
async function refreshChatInbox(force=false){
 if(chatInboxBusy&&!force)return;const seq=++chatInboxSeq;chatInboxBusy=true;
 try{const rows=await api('/api/market/chats');if(seq!==chatInboxSeq)return;chatInbox=rows;updateChatNav(rows);if(isChatCenter()){drawChatInbox();$('#chatInboxError').textContent='';}}
 catch(e){if(seq===chatInboxSeq&&isChatCenter())$('#chatInboxError').textContent=e.message;}finally{if(seq===chatInboxSeq)chatInboxBusy=false;}
}
$('#chatSearch').oninput=()=>drawChatInbox(true);
for(const b of $$('[data-chat-filter]'))b.onclick=()=>{chatFilter=b.dataset.chatFilter;for(const x of $$('[data-chat-filter]'))x.setAttribute('aria-pressed',String(x===b));drawChatInbox(true);};
let chatRows=[],chatReply=null,chatEditing=null;
function clearChatAction(){chatReply=null;chatEditing=null;$('#chatReplyPreview').hidden=true;$('#marketChatForm button[type=submit]').textContent=t('Отправить');}
function showChatAction(m,editing=false){clearChatAction();chatReply=editing?null:m.id;chatEditing=editing?m.id:null;$('#chatReplyPreview').hidden=false;$('#chatReplyLabel').textContent=t(editing?'Редактирование':'Ответ на сообщение');$('#chatReplyText').textContent=m.image?t('Фото'):m.message;const field=$('#chatMessageInput');if(editing)field.value=m.message;$('#chatMessageCount').textContent=field.value.length+' / 2000';$('#marketChatForm button[type=submit]').textContent=t(editing?'Сохранить':'Отправить');field.focus();}
$('#chatReplyCancel').onclick=()=>{if(chatEditing)$('#chatMessageInput').value='';clearChatAction();$('#chatMessageCount').textContent=$('#chatMessageInput').value.length+' / 2000';};
function resetChatTools(){chatRows=[];clearChatAction();$('#chatMessageSearch').value='';$('#chatGallery').hidden=true;$('#chatGallery').replaceChildren();$('#chatPinned').hidden=true;$('#chatPinned').replaceChildren();}
function drawPinnedChat(writable){const root=$('#chatPinned'),m=chatRows.find(x=>x.pinned&&!x.deleted),c=chatCurrent;root.replaceChildren();root.hidden=!m;if(!m||!c)return;const jump=button(t('Закреплено')+' · '+(m.image?t('Фото'):m.message.slice(0,140)),async()=>{if($('#chatMessageSearch').value){$('#chatMessageSearch').value='';await refreshMarketChat(true);}document.getElementById('chat-msg-'+m.id)?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});},'text-btn');root.append(jump);if(writable)root.append(button(t('Открепить'),async()=>{await api('/api/market/orders/'+c.order+'/chat/'+c.worker+'/pin','POST',{message_id:null});if(chatCurrent===c)await refreshMarketChat(true);},'ghost'));}
function drawChatGallery(){const root=$('#chatGallery');root.replaceChildren();for(const m of chatRows.filter(x=>x.image&&!x.deleted)){const link=el('a'),img=el('img');link.href=m.image;link.target='_blank';link.rel='noopener noreferrer';img.src=m.image;img.alt=t('Фото в переписке');img.loading='lazy';link.append(img);root.append(link);}if(!root.children.length)root.append(el('p',t('В переписке пока нет фотографий.')));}
$('#chatGalleryButton').onclick=()=>{const root=$('#chatGallery');root.hidden=!root.hidden;if(!root.hidden)drawChatGallery();};
$('#chatMessageSearch').oninput=()=>refreshMarketChat(true);
function resetChat(){
 resetChatTools();
 clearChatImage();chatCurrent=null;chatSeq++;$('#marketChatMessages').replaceChildren();delete $('#marketChatMessages').dataset.signature;$('#marketChatForm').reset();$('#chatMessageCount').textContent='0 / 2000';$('#chatJumpBottom').hidden=true;
}
function closeInlineChat(){if(!chatCurrent?.inline)return;resetChat();$('#chatInline').hidden=true;$('#chatEmpty').hidden=false;$('#marketChats').classList.remove('has-thread');$('#marketChatDialog').append($('#marketChatContent'));drawChatInbox(true);}
$('#chatBack').onclick=closeInlineChat;
async function openMarketChat(order,worker,inline=false){
 if(chatBusy)return;const useInline=inline&&isChatCenter();
 if(chatCurrent?.inline&&chatCurrent.order===order&&chatCurrent.worker===worker&&useInline)return;
 if(chatCurrent?.inline)closeInlineChat();
 chatCurrent={order,worker,inline:useInline};resetChatTools();clearChatImage();chatSeq++;$('#marketChatForm').reset();$('#chatMessageCount').textContent='0 / 2000';$('#marketChatMessages').replaceChildren(el('p',t('Загрузка…'),'chat-day'));delete $('#marketChatMessages').dataset.signature;$('#marketChatError').textContent='';$('#chatRetry').hidden=true;$('#marketChatPeer').textContent=t('Переписка');$('#marketChatTitle').textContent='';$('#chatThreadStatus').textContent='';$('#chatPeerAvatar').textContent='';$('#marketChatForm').hidden=true;$('#marketChatReadOnly').hidden=true;
 if(useInline){$('#chatInline').append($('#marketChatContent'));$('#chatInline').hidden=false;$('#chatEmpty').hidden=true;$('#marketChats').classList.add('has-thread');drawChatInbox(true);}else{if(!$('#marketChatDialog').open)$('#marketChatDialog').showModal();}
 await refreshMarketChat(true);
}
function chatVisible(){return chatCurrent&&(chatCurrent.inline?isChatCenter()&&!$('#chatInline').hidden:$('#marketChatDialog').open);}
async function refreshMarketChat(force=false){
 if(!chatVisible()||chatBusy&&!force)return;const seq=++chatSeq,c=chatCurrent;
 try{const d=await api('/api/market/orders/'+c.order+'/chat/'+c.worker);if(seq!==chatSeq||chatCurrent!==c)return;
 $('#marketChatTitle').textContent=d.title;$('#marketChatPeer').textContent=d.peer;$('#chatPeerAvatar').textContent=d.peer.slice(0,2).toUpperCase();$('#chatThreadStatus').textContent=t(d.writable?'Можно писать':'Только чтение');$('#marketChatForm').hidden=!d.writable;$('#marketChatReadOnly').hidden=d.writable;
 chatRows=d.messages;drawPinnedChat(d.writable);const query=$('#chatMessageSearch').value.trim().toLocaleLowerCase(locale),shown=chatRows.filter(m=>!query||!m.deleted&&m.message.toLocaleLowerCase(locale).includes(query));if(!$('#chatGallery').hidden)drawChatGallery();const root=$('#marketChatMessages'),signature=JSON.stringify([d.messages,query]);
 if(root.dataset.signature!==signature||force){const bottom=force||root.scrollHeight-root.scrollTop-root.clientHeight<70;const oldScroll=root.scrollTop;root.replaceChildren();let lastDay='';
 for(const m of shown){const date=new Date(m.created),day=date.toLocaleDateString(locale,{day:'numeric',month:'long',year:'numeric'});if(day!==lastDay){root.append(el('div',day,'chat-day'));lastDay=day;}const bubble=el('article',undefined,'chat-bubble');bubble.classList.toggle('mine',m.mine);bubble.id='chat-msg-'+m.id;const footer=el('div',undefined,'chat-bubble-meta');footer.append(el('small',date.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})));if(m.mine){const receipt=el('span',m.read?'✓✓':'✓','chat-receipt');receipt.setAttribute('aria-label',t(m.read?'Прочитано':'Отправлено'));receipt.title=t(m.read?'Прочитано':'Отправлено');footer.append(receipt);}else if(!m.deleted)footer.append(button(t('Пожаловаться'),()=>openMarketReport('message',m.id),'text-btn'));if(m.edited_at&&!m.deleted)footer.append(el('small',t('изменено')));if(m.reply_to&&!m.deleted){const parent=chatRows.find(x=>x.id===m.reply_to),quote=el('p',!parent||parent.deleted?t('Сообщение удалено'):parent.image?t('Фото'):parent.message.slice(0,180),'tal-chat-quote');bubble.append(quote);}if(m.deleted){bubble.append(el('p',t('Сообщение удалено'),'tal-chat-deleted'));}else if(m.image){const a=el('a',undefined,'chat-image-link'),img=el('img');a.href=m.image;a.target='_blank';a.rel='noopener noreferrer';a.setAttribute('aria-label',t('Открыть фотографию'));img.src=m.image;img.alt=t('Фото в переписке');a.append(img);bubble.append(a);}else bubble.append(el('p',m.message));if(d.writable&&!m.deleted){footer.append(button(t('Ответить'),()=>showChatAction(m),'text-btn'),button(t(m.pinned?'Открепить':'Закрепить'),async()=>{await api('/api/market/orders/'+c.order+'/chat/'+c.worker+'/pin','POST',{message_id:m.pinned?null:m.id});if(chatCurrent===c)await refreshMarketChat(true);},'text-btn'));if(m.mine&&!m.image){footer.append(button(t('Изменить'),()=>showChatAction(m,true),'text-btn'),button(t('Удалить'),async()=>{if(!await ask(t('Удалить сообщение?'),t('Текст будет удалён из переписки.')))return;await api('/api/market/orders/'+c.order+'/chat/'+c.worker+'/messages/'+m.id,'DELETE');if(chatCurrent===c){clearChatAction();await refreshMarketChat(true);refreshChatInbox(true);}},'text-btn'));}}bubble.append(footer);root.append(bubble);}
 if(!shown.length)root.append(el('p',t(query?'Сообщения не найдены.':'Начните с уточнения деталей заказа.'),'chat-day'));root.dataset.signature=signature;if(bottom)root.scrollTop=root.scrollHeight;else root.scrollTop=oldScroll;$('#chatJumpBottom').hidden=bottom;}
 $('#marketChatError').textContent='';$('#chatRetry').hidden=true;
 const unread=d.messages.filter(m=>!m.mine&&!m.read&&!m.deleted).map(m=>m.id);
 if(unread.length&&!document.hidden&&document.hasFocus()&&chatVisible()&&(!c.inline||!$('dialog[open]'))){
  await api('/api/market/orders/'+c.order+'/chat/'+c.worker+'/read','POST',{ids:unread});if(chatCurrent===c)refreshChatInbox(true);
 }
 }catch(e){if(seq===chatSeq&&chatCurrent===c){$('#marketChatError').textContent=e.message;$('#chatRetry').hidden=false;if(e.status===401||e.status===403||e.status===404){$('#marketChatForm').hidden=true;$('#marketChatMessages').replaceChildren();delete $('#marketChatMessages').dataset.signature;}}}
}
function clearChatImage(){chatImage=null;$('#chatImageInput').value='';$('#chatAttachmentPreview').hidden=true;$('#chatAttachmentName').textContent='';}
$('#chatImageInput').onchange=e=>{const file=e.target.files[0];if(!file)return;if(file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)){clearChatImage();$('#marketChatError').textContent=t('Выберите PNG, JPEG или WebP до 5 МБ');return;}chatImage=file;$('#chatAttachmentName').textContent=file.name;$('#chatAttachmentPreview').hidden=false;$('#marketChatError').textContent='';};
$('#chatCancelImage').onclick=clearChatImage;
$('#chatSendImage').onclick=async()=>{if(!chatImage||!chatCurrent||chatBusy)return;if(chatEditing||chatReply){$('#marketChatError').textContent=t('Сначала завершите ответ или редактирование текста.');return;}const current=chatCurrent,file=chatImage,controls=[$('#chatSendImage'),$('#chatCancelImage'),$('#chatImageInput'),$('#marketChatForm button[type=submit]')];chatBusy=true;controls.forEach(b=>b.disabled=true);try{await request('/api/market/orders/'+current.order+'/chat/'+current.worker+'/image',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});if(chatCurrent===current){clearChatImage();await refreshMarketChat(true);refreshChatInbox(true);}}catch(e){if(chatCurrent===current)$('#marketChatError').textContent=e.message;}finally{chatBusy=false;controls.forEach(b=>b.disabled=false);}};
$('#chatRetry').onclick=()=>refreshMarketChat(true);
$('#chatOrderLink').onclick=async()=>{if(!chatCurrent)return;const id=chatCurrent.order;try{await marketDetail(id);}catch(e){notice(e.message);}};
$('#chatMessageInput').oninput=e=>{$('#chatMessageCount').textContent=e.target.value.length+' / 2000';};
$('#chatMessageInput').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('#marketChatForm').requestSubmit();}};
$('#marketChatMessages').onscroll=e=>{$('#chatJumpBottom').hidden=e.target.scrollHeight-e.target.scrollTop-e.target.clientHeight<70;};
$('#chatJumpBottom').onclick=()=>{$('#marketChatMessages').scrollTop=$('#marketChatMessages').scrollHeight;};
$('#marketChatForm').onsubmit=async e=>{e.preventDefault();if(!chatCurrent||chatBusy)return;const c=chatCurrent,b=e.submitter,field=e.target.elements.message,message=field.value.trim();if(!message)return;chatBusy=true;b.disabled=true;field.disabled=true;try{const base='/api/market/orders/'+c.order+'/chat/'+c.worker;if(chatEditing)await api(base+'/messages/'+chatEditing,'PUT',{message});else await api(base,'POST',{message,reply_to:chatReply});if(chatCurrent!==c)return;clearChatAction();e.target.reset();$('#chatMessageCount').textContent='0 / 2000';await refreshMarketChat(true);refreshChatInbox(true);}catch(e){if(chatCurrent===c)$('#marketChatError').textContent=e.message;}finally{chatBusy=false;b.disabled=false;field.disabled=false;if(chatCurrent===c)field.focus();}};
$('#marketChatDialog').addEventListener('close',()=>{if(chatCurrent&&!chatCurrent.inline)resetChat();});
setInterval(()=>{if(!document.hidden){refreshMarketChat();if(isChatCenter())refreshChatInbox();}},7000);
setInterval(()=>{if(!document.hidden&&document.body.dataset.workspace==='yes'&&!isChatCenter())refreshChatInbox();},20000);
setInterval(()=>{if(!document.hidden&&currentScreen==='marketPanel'&&marketView==='all'&&!$('#marketDetailDialog').open&&(!liveClient||liveClient.connection.state!=='connected'))loadMarket();},30000);
function openMarketReport(kind,target,secondary=''){reportTarget={kind,target,secondary};$('#marketReportForm').reset();$('#marketReportError').textContent='';$('#marketReportDialog').showModal();}
$('#marketReportForm').onsubmit=async e=>{e.preventDefault();const f=e.target.elements,b=e.submitter;b.disabled=true;try{await api('/api/market/reports','POST',{...reportTarget,reason:f.reason.value,detail:f.detail.value});$('#marketReportDialog').close();notice(t('Жалоба отправлена на рассмотрение'));}catch(e){$('#marketReportError').textContent=e.message;}finally{b.disabled=false;}};
async function loadAdminReports(){try{const rows=await api('/api/admin/reports?status='+$('#adminReportStatus').value),n=$('#adminReportList');n.replaceChildren();for(const r of rows){const c=el('article',undefined,'activity-item');c.append(el('strong',reportKinds[r.kind]+' · '+reportReasons[r.reason]),el('small',r.reporter_email),el('p',r.detail),el('pre',JSON.stringify(JSON.parse(r.snapshot),null,2),'report-snapshot'));if(r.decision)c.append(el('p',r.decision));if(r.status==='open')c.append(button('Рассмотреть',()=>{adminReportId=r.id;$('#adminReportDecisionForm').reset();$('#adminReportDecisionError').textContent='';$('#adminReportDecisionDialog').showModal();}));n.append(c);}if(!rows.length)n.append(el('p','Жалоб с таким статусом нет.'));$('#adminReportError').textContent='';}catch(e){$('#adminReportError').textContent=e.message;}}
$('#adminReportsButton').onclick=()=>{$('#adminReportsDialog').showModal();loadAdminReports();};$('#adminReportStatus').onchange=loadAdminReports;
$('#adminReportDecisionForm').onsubmit=async e=>{e.preventDefault();const f=e.target.elements,b=e.submitter;b.disabled=true;try{await api('/api/admin/reports/'+adminReportId,'POST',{status:f.status.value,decision:f.decision.value,password:f.password.value});$('#adminReportDecisionDialog').close();await loadAdminReports();notice(t('Решение сохранено'));}catch(e){$('#adminReportDecisionError').textContent=e.message;}finally{f.password.value='';b.disabled=false;}};

$('#desktopApps').onclick=()=>$('#desktopAppsDialog').showModal();
function discover(mode){
 for(const b of document.querySelectorAll('[data-discover]'))b.setAttribute('aria-pressed',String(b.dataset.discover===mode));
 for(const pane of document.querySelectorAll('[data-discover-pane]'))pane.hidden=pane.dataset.discoverPane!==mode;
}
for(const b of document.querySelectorAll('[data-discover]'))b.onclick=()=>discover(b.dataset.discover);
for(const b of document.querySelectorAll('[data-discover-jump]'))b.onclick=()=>{discover(b.dataset.discoverJump);$('#discover').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});$('#discover').querySelector('[aria-pressed=true]').focus({preventScroll:true});};
for(const b of document.querySelectorAll('[data-go]'))b.onclick=()=>$('#'+b.dataset.go).click();
let installPrompt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('#installApp').hidden=false;});
$('#installApp').onclick=async()=>{if(!installPrompt)return;const event=installPrompt;installPrompt=null;$('#installApp').hidden=true;try{await event.prompt();await event.userChoice;}catch(e){notice(e.message);}};
window.addEventListener('appinstalled',()=>{$('#installApp').hidden=true;installPrompt=null;});
if(!share&&'serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});
async function startApp(){
  if(share){await init();return;}
  landingPricing();
  try{emailEnabled=(await api('/api/auth/capabilities')).email;}catch{}
  updateEmailState();
  if(recoveryToken){auth('login');openRecovery(recoveryKind);return;}
  await init();
}

let workMode='customer', workAccount='', entryMode=null, entryView='', entryCategory='', resumeOrder=false;

let homeSeq=0;
async function refreshRoleHome(){
 const seq=++homeSeq,role=workMode;if(currentScreen!=='dashboard'||!['customer','specialist'].includes(role))return;
 const prefix=role==='customer'?'customer':'specialist',stats=$('#'+prefix+'HomeStats'),orders=$('#'+prefix+'HomeOrders'),error=$('#'+prefix+'HomeError');
 stats.replaceChildren();orders.replaceChildren(el('p',t('Загрузка…')));error.textContent='';
 try{const data=await api('/api/market/overview?role='+role);if(seq!==homeSeq||currentScreen!=='dashboard'||workMode!==role)return;
 const items=role==='customer'?[['Открытые заказы',data.totals.open,'mine'],['Отклики на заказы',data.pending,'mine'],['В работе',data.totals.active,'mine'],['Завершённые',data.totals.completed,'mine']]:[['Мои отклики',data.pending,'offers'],['В работе',data.totals.active,'mine'],['Завершённые',data.totals.completed,'mine'],['Уведомления',data.unread,'notices']];
 for(const [label,value,action] of items){const node=el('button',undefined,'ghost role-stat');node.type='button';node.append(el('small',t(label)),el('strong',value));node.onclick=()=>homeAction(action).catch(e=>notice(e.message));stats.append(node);}
 orders.replaceChildren();for(const row of data.recent){const card=el('article',undefined,'role-order-row'),info=el('div');info.append(el('strong',row.title),el('small',marketLabel(row.specialty)+' · '+marketLabel(row.task)),orderStatus(row.status));const price=el('div',undefined,'role-order-price');price.append(el('strong',money(row.budget,row.currency)),el('small',row.deadline));card.append(info,price,button(t('Открыть'),async()=>{await homeAction('mine');if(currentScreen==='marketPanel')await marketDetail(row.id);}));orders.append(card);}
 if(!data.recent.length){const empty=el('div',undefined,'role-empty');empty.append(el('p',t(role==='customer'?'У вас пока нет заказов.':'У вас пока нет назначенных работ.')),button(t(role==='customer'?'Создать заказ':'Найти заказ'),()=>homeAction(role==='customer'?'create':'all')));orders.append(empty);}
 }catch(e){if(seq===homeSeq&&currentScreen==='dashboard'){orders.replaceChildren();error.textContent=e.message;orders.append(button(t('Повторить'),refreshRoleHome));}}
}
async function homeAction(action){await $('#marketButton').onclick();if(currentScreen!=='marketPanel'||!marketMeta)return;if(action==='create'){await $('#marketNew').onclick();return;}if(action==='profile'){await $('#marketProfileButton').onclick();return;}$('#marketSearch').reset();marketFilterTasks();marketSetView(action);}
for(const b of $$('[data-home-action]'))b.onclick=()=>homeAction(b.dataset.homeAction).catch(e=>notice(e.message));

const validMode=v=>['customer','specialist'].includes(v)?v:'customer';
function modeKey(){return 'viewly-workflow:'+workAccount;}
function restoreMode(u){const key=String(u.id||u.email);if(workAccount!==key){workAccount=key;try{const saved=localStorage.getItem(modeKey());const demoRole=$('.demo-banner')?({'customer@viewly.demo.invalid':'customer','specialist@viewly.demo.invalid':'specialist'})[u.email]:null;workMode=validMode(u.preferred_role||saved||demoRole);}catch{workMode='customer';}}if(entryMode)setWorkMode(entryMode);else drawMode();}
function drawMode(){
 for(const b of $$('[data-work-mode]'))b.setAttribute('aria-pressed',String(b.dataset.workMode===(currentScreen==='auth'?(entryMode||'customer'):workMode)));
 document.body.dataset.workMode=workMode;
 for(const b of $$('[data-role-tab]'))b.hidden=workMode!=='both'&&b.dataset.roleTab!==workMode;
 $('#customerShortcuts').hidden=workMode!=='customer';$('#specialistShortcuts').hidden=workMode!=='specialist';
 const customer=workMode==='customer',specialist=workMode==='specialist';
 $('#marketModeTitle').textContent=t(customer?'Найти специалиста':specialist?'Найти заказ':'Биржа заказов');
 $('[data-market-view=mine]').textContent=specialist?(language==='ru'?'Мои работы':'My assignments'):t('Мои заказы');
 $('#marketModeDescription').textContent=t(customer?'Выбирайте специалистов по работам и отзывам, создавайте заказы и управляйте откликами.':specialist?'Находите подходящие задания, отвечайте на приглашения и развивайте свой профиль.':'Найдите специалиста или следующий проект. Договорённости и платежи пока проходят вне площадки.');
 $('#marketNew').hidden=specialist;$('#marketPackagesButton').hidden=!specialist;$('#marketProfilePreview').hidden=!specialist;
 $('#customerHome').hidden=!customer;$('#specialistHome').hidden=!specialist;$('#studioHome').hidden=customer;$('#dashboard').classList.toggle('customer-workspace',customer);if(document.body.dataset.workspace==='yes'){for(const id of ['portfolioButton','crmButton'])$('#'+id).hidden=customer;$('#workspaceHome').hidden=false;$('#workspaceHome span').textContent=t(customer?'Мои заказы':'Проекты');$('#marketButton span').textContent=t(customer?'Специалисты':'Биржа заказов');}
 $('#marketProfileButton').hidden=false;
}
let roleSave=Promise.resolve();
function setWorkMode(mode){workMode=validMode(mode);if(workAccount){try{localStorage.setItem(modeKey(),workMode);}catch{}const role=workMode,account=workAccount;roleSave=roleSave.catch(()=>{}).then(()=>{if(workAccount===account)return api('/api/account/workspace','PUT',{role});}).catch(e=>notice(e.message));}drawMode();}
function defaultMarketView(){return workMode==='customer'?'people':'all';}
async function enterWorkflow(){
 const mode=entryMode||workMode, target=entryView, category=entryCategory;
 entryMode=null;entryView='';entryCategory='';
 if(mode==='both')return;
 if(target==='portfolio'){await $('#portfolioButton').onclick();return;}
 if(target==='find'||target==='create'){
   await $('#marketButton').onclick();
   if(currentScreen!=='marketPanel'||!marketMeta)return;
   if(category){const f=$('#marketSearch').elements;f.specialty.value=category;marketFilterTasks();marketSetView('people');}
   if(target==='create')await $('#marketNew').onclick();
 }
}
for(const b of $$('[data-entry-mode]'))b.onclick=()=>{entryMode=b.dataset.entryMode;entryView=b.dataset.entryView||'find';entryCategory=b.dataset.entryCategory||'';auth('register');};
for(const b of $$('[data-work-mode]'))b.onclick=async()=>{
 const mode=b.dataset.workMode;
 if(currentScreen==='auth'){entryMode=mode;entryView='';entryCategory='';drawMode();return;}
 setWorkMode(mode);
 if(currentScreen==='dashboard'){refreshRoleHome();return;}
 if(currentScreen==='marketPanel'){$('#marketSearch').reset();if(marketMeta)marketFilterTasks();marketSetView(defaultMarketView());}
};
for(const b of $$('[data-market-shortcut]'))b.onclick=()=>marketSetView(b.dataset.marketShortcut);

installDatePickers(locale,t);
startApp();
