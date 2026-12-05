// TALOWN — accessible branded calendar, retaining native date input.
export function installDatePickers(locale,t){
 const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const ymd=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 const parse=s=>{const parts=s.split('-').map(Number);return parts.length===3&&parts.every(Number.isFinite)?new Date(parts[0],parts[1]-1,parts[2],12):new Date();};
 const fmt=new Intl.DateTimeFormat(locale,{month:'long',year:'numeric'}),full=new Intl.DateTimeFormat(locale,{dateStyle:'full'}),weekday=new Intl.DateTimeFormat(locale,{weekday:'short'});
 const dialog=make('dialog',undefined,'tal-calendar');dialog.setAttribute('aria-label',t('Выберите дату'));
 const header=make('div',undefined,'tal-calendar-header'),title=make('h2'),close=make('button','×','ghost close');
 close.type='button';close.setAttribute('aria-label',t('Закрыть'));close.onclick=()=>dialog.close();header.append(title,close);
 const nav=make('div',undefined,'tal-calendar-nav'),prev=make('button','‹','ghost'),next=make('button','›','ghost'),month=make('input');month.type='month';month.setAttribute('aria-label',t('Месяц и год'));prev.type=next.type='button';prev.setAttribute('aria-label',t('Предыдущий месяц'));next.setAttribute('aria-label',t('Следующий месяц'));nav.append(prev,month,next);
 const grid=make('div',undefined,'tal-calendar-grid'),foot=make('div',undefined,'actions'),today=make('button',t('Сегодня'),'ghost'),clear=make('button',t('Очистить'),'ghost');today.type=clear.type='button';foot.append(today,clear);dialog.append(header,nav,grid,foot);document.body.append(dialog);
 let target=null,trigger=null,view=new Date();
 function allowed(s){return target&&(!target.min||s>=target.min)&&(!target.max||s<=target.max);}
 function choose(s){if(s&&!allowed(s)||!s&&target.required)return;target.value=s;target.dispatchEvent(new Event('input',{bubbles:true}));target.dispatchEvent(new Event('change',{bubbles:true}));dialog.close();}
 function render(){
  const y=view.getFullYear(),m=view.getMonth(),first=new Date(y,m,1,12),days=new Date(y,m+1,0,12).getDate(),offset=(first.getDay()+6)%7;
  title.textContent=fmt.format(first);month.value=ymd(first).slice(0,7);month.min=target.min?.slice(0,7)||'1900-01';month.max=target.max?.slice(0,7)||'2100-12';
  prev.disabled=month.value<=month.min;next.disabled=month.value>=month.max;grid.replaceChildren();
  for(let i=0;i<7;i++)grid.append(make('span',weekday.format(new Date(2024,0,1+i,12)),'tal-calendar-weekday'));
  for(let i=0;i<offset;i++){const blank=make('span');blank.setAttribute('aria-hidden','true');grid.append(blank);}
  for(let i=1;i<=days;i++){const d=new Date(y,m,i,12),s=ymd(d),b=make('button',String(i),'tal-calendar-day');b.type='button';b.disabled=!allowed(s);b.setAttribute('aria-label',full.format(d));b.setAttribute('aria-pressed',String(s===target.value));if(s===ymd(new Date()))b.dataset.today='true';b.onclick=()=>choose(s);grid.append(b);}
  today.disabled=!allowed(ymd(new Date()));clear.hidden=target.required;
 }
 function shift(delta){view=new Date(view.getFullYear(),view.getMonth()+delta,1,12);render();}
 prev.onclick=()=>shift(-1);next.onclick=()=>shift(1);month.onchange=()=>{if(!/^\d{4}-\d{2}$/.test(month.value)||month.value<month.min||month.value>month.max)return;view=parse(month.value+'-01');render();};
 today.onclick=()=>choose(ymd(new Date()));clear.onclick=()=>choose('');dialog.addEventListener('close',()=>{if(trigger?.isConnected)trigger.focus();target=trigger=null;});
 function enhance(input){
  if(input.dataset.talCalendar||input.disabled||!input.closest('#marketSearch,#marketOrderForm,.offer-composer,.tal-plan-editor,#crmForm,#financeForm'))return;
  input.dataset.talCalendar='true';const b=make('button',t('Календарь'),'ghost tal-calendar-open');b.type='button';b.setAttribute('aria-haspopup','dialog');b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(dialog.open)return;target=input;trigger=b;let base=input.value||ymd(new Date());if(input.min&&base<input.min)base=input.min;if(input.max&&base>input.max)base=input.max;view=parse(base);render();dialog.showModal();});const label=input.closest('label');if(label){const wrap=make('div',undefined,'tal-date-field');label.before(wrap);wrap.append(label,b);}else input.after(b);
 }
 function scan(){document.querySelectorAll('input[type=date]').forEach(enhance);}
 scan();new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1){if(n.matches('input[type=date]'))enhance(n);n.querySelectorAll('input[type=date]').forEach(enhance);}}).observe(document.body,{childList:true,subtree:true});
}
