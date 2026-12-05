import {translate} from '/i18n.mjs';
const t=v=>translate(v,document.documentElement.lang);
const form=document.querySelector('#leadForm');
if(form)form.onsubmit=async e=>{
  e.preventDefault();const button=e.submitter,status=document.querySelector('#leadResult');button.disabled=true;status.textContent=t('Отправка…');
  try{const fields=Object.fromEntries(new FormData(form));const r=await fetch('/p/'+document.body.dataset.slug+'/lead',{method:'POST',headers:{'Content-Type':'application/json','X-Viewly-Language':document.documentElement.lang},body:JSON.stringify({...fields,consent:form.elements.consent.checked})});const result=await r.json();if(!r.ok)throw Error(result.error||t('Не удалось отправить заявку'));form.reset();status.textContent=t('Заявка отправлена. Владелец сайта сможет связаться с вами.');}catch(e){status.textContent=e.message;}finally{button.disabled=false;}
};

const filters=[...document.querySelectorAll('[data-case-filter]')];
const cases=[...document.querySelectorAll('[data-case-category]')];
for(const button of filters)button.addEventListener('click',()=>{
 const category=button.dataset.caseFilter;
 for(const item of cases)item.hidden=!!category&&item.dataset.caseCategory!==category;
 for(const item of filters)item.setAttribute('aria-pressed',String(item===button));
});
const lightbox=document.querySelector('#portfolioLightbox');
if(lightbox){
 const images=[...document.querySelectorAll('[data-gallery-index]')];
 const picture=document.querySelector('#lightboxImage'),count=document.querySelector('#lightboxCount'),prev=document.querySelector('#lightboxPrev'),next=document.querySelector('#lightboxNext');
 let current=0;
 function show(index){current=Math.max(0,Math.min(images.length-1,index));const source=images[current].querySelector('img');picture.src=source.src;picture.alt=source.alt;count.textContent=(current+1)+' / '+images.length;prev.disabled=current===0;next.disabled=current===images.length-1;}
 for(const item of images)item.onclick=()=>{show(Number(item.dataset.galleryIndex));lightbox.showModal();};
 prev.onclick=()=>show(current-1);next.onclick=()=>show(current+1);document.querySelector('#lightboxClose').onclick=()=>lightbox.close();
 lightbox.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(current+(e.key==='ArrowRight'?1:-1));}});
 lightbox.addEventListener('click',e=>{if(e.target===lightbox)lightbox.close();});
 lightbox.addEventListener('close',()=>picture.removeAttribute('src'));
}
