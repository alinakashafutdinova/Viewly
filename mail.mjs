import {normalizeLanguage} from './languages.mjs';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
// Deliberately narrow mailbox syntax: no header controls, display names or options.
export const validMailbox=v=>typeof v==='string'&&v.length<=254&&/^[A-Za-z0-9._%+!#$&'*=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(v)&&!v.startsWith('-');
export function createMailer(data,env=process.env){
  const mode=env.VIEWLY_MAIL_MODE||'off',production=env.NODE_ENV==='production';
  if(!['off','spool','sendmail'].includes(mode)||production&&mode==='spool')throw Error('Invalid VIEWLY_MAIL_MODE');
  const origin=new URL(env.VIEWLY_ORIGIN||'http://127.0.0.1:'+(env.PORT||3000));
  if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||production&&origin.protocol!=='https:')throw Error('Invalid VIEWLY_ORIGIN');
  const from=env.VIEWLY_MAIL_FROM,command=env.VIEWLY_SENDMAIL||'/usr/sbin/sendmail';
  if(mode==='sendmail'&&(!validMailbox(from)||!path.isAbsolute(command)))throw Error('Configure VIEWLY_MAIL_FROM and an absolute VIEWLY_SENDMAIL path');
  return {enabled:mode!=='off',async send(email,kind,token,lang='ru'){
    if(mode==='off'||!validMailbox(email))throw Error('Mail unavailable');
    const link=origin.origin+'/?lang='+normalizeLanguage(lang)+'#'+kind+'='+token;
    const subject=kind==='verify'?'Confirm your Viewly email':'Reset your Viewly password';
    const message=lang!=='ru'?(kind==='verify'?'Verify your email address. This link expires in 24 hours.':'Choose a new password. This link expires in 30 minutes.'):kind==='verify'?'Подтвердите электронную почту. Ссылка действует 24 часа.':'Установите новый пароль. Ссылка действует 30 минут.';
    const body=message+'\n\n'+link+'\n\n'+(lang!=='ru'?'If you did not request this, ignore this email.':'Если вы не отправляли запрос, проигнорируйте это письмо.')+'\nViewly';
    if(mode==='spool'){
      const dir=path.join(data,'mail-outbox');await mkdir(dir,{recursive:true,mode:0o700});
      await writeFile(path.join(dir,randomUUID()+'.json'),JSON.stringify({to:email,kind,subject,link,body},null,2),{mode:0o600,flag:'wx'});return;
    }
    const encoded=Buffer.from(body).toString('base64').match(/.{1,76}/g).join('\r\n');
    const raw=['From: Viewly <'+from+'>','To: '+email,'Subject: '+subject,'Date: '+new Date().toUTCString(),'Message-ID: <'+randomUUID()+'@'+from.split('@')[1]+'>','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',encoded,''].join('\r\n');
    await new Promise((resolve,reject)=>{
      const child=spawn(command,['-i','-t'],{stdio:['pipe','ignore','ignore']});
      const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Mail timeout'));},10000);
      child.on('error',()=>{clearTimeout(timer);reject(Error('Mail transport error'));});
      child.stdin.on('error',()=>{clearTimeout(timer);reject(Error('Mail transport error'));});
      child.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Mail transport rejected message'));});
      child.stdin.end(raw);
    });
  }};
}
