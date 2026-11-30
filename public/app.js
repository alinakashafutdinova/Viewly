const $=s=>document.querySelector(s);
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const share=new URLSearchParams(location.hash.slice(1)).get('share');
const urls=new Set();
function notice(t=''){ $('#notice').textContent=t; }
function cleanup(){for(const url of urls)URL.revokeObjectURL(url);urls.clear();}
function button(label,fn,cls='ghost'){const b=el('button',label,cls);b.type='button';b.onclick=async()=>{b.disabled=true;notice();try{await fn();}catch(e){notice(e.message);}finally{b.disabled=false;}};return b;}
async function request(path,opts={}){
  const r=await fetch(path,{...opts,headers:{...(share?{'X-Viewly-Share':share}:{}),...opts.headers}});
  if(!r.ok){let msg='Ошибка запроса: '+r.status;try{msg=(await r.json()).error||msg;}catch{}throw Error(msg);}
  return r;
}
async function api(path,method='GET',data){return (await request(path,{method,...(data!==undefined?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})})).json();}
async function blob(path){const b=await(await request(path)).blob();const u=URL.createObjectURL(b);urls.add(u);return u;}
function show(id){for(const x of ['welcome','auth','dashboard','review'])$('#'+x).hidden=x!==id;$('#logout').hidden=id!=='dashboard';}
function fileCard(f,mode,released){
  const n=el('div',undefined,'file'),actions=el('div',undefined,'actions'),preview=el('div',undefined,'preview');
  n.append(el('strong',f.name),el('p',f.pages+' стр. · '+Math.ceil(f.bytes/1024)+' КБ'),actions,preview);
  let page=1,loaded=false;
  const count=el('span','');
  async function display(){const u=await blob('/api/'+mode+'/files/'+f.id+'/preview/'+page);const img=el('img');img.alt='Страница '+page;img.src=u;for(const old of preview.querySelectorAll('img')){URL.revokeObjectURL(old.src);urls.delete(old.src);}preview.replaceChildren(img);count.textContent=page+' / '+f.pages;}
  actions.append(button('Просмотр',async()=>{await display();loaded=true;}));
  if(f.pages>1){actions.append(button('←',async()=>{if(loaded&&page>1){page--;await display();}}),count,button('→',async()=>{if(loaded&&page<f.pages){page++;await display();}}));}
  if(released||mode==='owner')actions.append(button('Скачать оригинал',async()=>{const u=await blob('/api/'+mode+'/files/'+f.id+'/original');const a=el('a');a.href=u;a.download=f.name;a.click();setTimeout(()=>{URL.revokeObjectURL(u);urls.delete(u);},30000);}));
  if(mode==='owner')actions.append(button('Удалить файл',async()=>{if(confirm('Удалить этот файл без возможности восстановления?')){await api('/api/owner/files/'+f.id,'DELETE');await dashboard();}}));
  return n;
}
async function dashboard(){
  const u=await api('/api/me');show('dashboard');$('#account').textContent=u.email+' · Хранилище: '+(u.usedBytes/1048576).toFixed(2)+' / '+(u.quotaBytes/1048576).toFixed(0)+' МБ';
  const projects=await api('/api/projects');cleanup();const list=$('#projects');list.replaceChildren();
  if(!projects.length)list.append(el('p','Создайте первый проект, чтобы поделиться работой.'));
  for(const p of projects){
    const c=el('article',undefined,'project'),actions=el('div',undefined,'actions'),files=el('div',undefined,'files');
    c.append(el('h3',p.title),el('p','Клиент: '+p.client),el('span',p.released?'Исходники открыты':'Только превью','status'),el('p',p.expires>Date.now()?'Ссылка активна до '+new Date(p.expires).toLocaleString():'Активной ссылки нет'),actions);
    const base='/api/projects/'+p.id;
    const duration=el('select');duration.setAttribute('aria-label','Срок действия ссылки');for(const h of [1,24,72,168]){const opt=el('option',h===168?'7 дней':h+' ч');opt.value=h;opt.selected=h===24;duration.append(opt);}actions.append(duration);
    actions.append(button('Создать ссылку',async()=>{
      const r=await api(base+'/share','POST',{hours:Number(duration.value)});const url=location.origin+'/#share='+r.token;await dashboard();notice('Ссылка для клиента (предыдущая отозвана):\n'+url);try{await navigator.clipboard.writeText(url);notice('Ссылка скопирована:\n'+url);}catch{}
    }),button('Отозвать ссылку',async()=>{await api(base+'/revoke','POST');await dashboard();}),button(p.released?'Закрыть исходники':'Открыть исходники',async()=>{if(!p.released&&!confirm('Разрешить скачивание оригиналов всем, у кого есть действующая ссылка?'))return;await api(base+'/release','POST',{released:!p.released});await dashboard();}));
    actions.append(button('Редактировать',async()=>{const title=prompt('Название проекта',p.title);if(title===null)return;const client=prompt('Имя заказчика',p.client);if(client===null)return;await api(base,'PATCH',{title,client});await dashboard();}),button('Удалить проект',async()=>{if(confirm('Удалить проект, файлы и ссылку без возможности восстановления?')){await api(base,'DELETE');await dashboard();}}));
    const form=el('form'),label=el('label','PDF, PNG или JPEG · до 20 МБ'),input=el('input');input.type='file';input.accept='.pdf,.png,.jpg,.jpeg';input.required=true;label.append(input);const submit=el('button','Загрузить работу');form.append(label,submit);
    form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;notice('Обработка файла…');try{const f=input.files[0];await request(base+'/files',{method:'POST',headers:{'X-File-Name':encodeURIComponent(f.name),'Content-Type':'application/octet-stream'},body:f});await dashboard();notice('Файл загружен.');}catch(e){notice(e.message);}finally{submit.disabled=false;}};
    c.append(form,files);for(const f of p.files)files.append(fileCard(f,'owner',true));list.append(c);
  }
}
$('#authForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;const fd=new FormData(e.target);b.disabled=true;try{await api('/api/'+b.value,'POST',Object.fromEntries(fd));e.target.reset();notice();await dashboard();}catch(e){notice(e.message);}finally{b.disabled=false;}};
$('#newProject').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api('/api/projects','POST',Object.fromEntries(new FormData(e.target)));e.target.reset();notice();await dashboard();}catch(e){notice(e.message);}finally{b.disabled=false;}};
$('#logout').onclick=async()=>{try{await api('/api/logout','POST');cleanup();location.href='/';}catch(e){notice(e.message);}};
async function init(){
  if(share){show('review');try{const p=await api('/api/shared');$('#reviewTitle').textContent=p.title;$('#reviewInfo').textContent=p.client+' · '+(p.released?'Оригиналы доступны':'Защищённые превью');for(const f of p.files)$('#reviewFiles').append(fileCard(f,'shared',p.released));}catch(e){notice(e.message);}return;}
  try{await dashboard();}catch{ $('#welcome').hidden=false;$('#auth').hidden=false; }
}
init();
