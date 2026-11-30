const form=document.querySelector('#leadForm');
if(form)form.onsubmit=async e=>{
  e.preventDefault();const button=e.submitter,status=document.querySelector('#leadResult');button.disabled=true;status.textContent='Отправка…';
  try{const fields=Object.fromEntries(new FormData(form));const r=await fetch('/p/'+document.body.dataset.slug+'/lead',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,consent:form.elements.consent.checked})});const result=await r.json();if(!r.ok)throw Error(result.error||'Не удалось отправить заявку');form.reset();status.textContent='Заявка отправлена. Владелец сайта сможет связаться с вами.';}catch(e){status.textContent=e.message;}finally{button.disabled=false;}
};
